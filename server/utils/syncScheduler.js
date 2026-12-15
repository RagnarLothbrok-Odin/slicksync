// Sync scheduler functions
const fs = require("node:fs");
const path = require("node:path");
const { sendSyncNotification } = require("./notify");
const { setAccountSyncKeys } = require("./accountSync");

// Persist sync schedule under data/sync so Docker mount ./data captures it
const SYNC_DIR = path.join(process.cwd(), "data", "sync");
const SYNC_CFG = path.join(SYNC_DIR, "schedule.json");

let syncTimer = null;
// Priority queue (min-heap) of { accountId|null, nextRunAt:number, intervalMs:number }
let scheduleHeap = [];
// Each scheduleSyncs call starts a new generation; a loop from an older one
// notices on its next wake and stops, so a reschedule never leaves two loops
// popping the same heap.
let schedulerGeneration = 0;
// Accounts whose run is still going - a slow account is skipped for one turn
// rather than holding up everyone else's schedule.
const runningAccounts = new Set();
// Track last configured global frequency (private mode)
let globalFrequencyStr = "0";
// De-dup guard: last run timestamp per account
const lastRunAtByAccount = new Map();

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
// setTimeout holds at most 2^31-1 ms (about 24.8 days) and fires at once for
// anything longer, which made Monthly sync run every half a minute. Long waits
// are slept in pieces of this size instead.
const MAX_SLEEP_MS = 6 * 60 * 60 * 1000;
// Public instances run this many accounts' syncs at the same time at most.
const MAX_PARALLEL_RUNS = 3;

function nextMidnight(fromTs = Date.now()) {
    const d = new Date(fromTs);
    d.setHours(24, 0, 0, 0); // next local midnight
    return d.getTime();
}

function ensureSyncDir() {
    try {
        if (!fs.existsSync(SYNC_DIR)) {
            fs.mkdirSync(SYNC_DIR, { recursive: true });
        }
    } catch {
        // Unavailable optional files leave the existing fallback in place.
    }
}

function readSyncFrequencyMinutes() {
    try {
        const raw = fs.readFileSync(SYNC_CFG, "utf8");
        const cfg = JSON.parse(raw);
        const minutes = Number(cfg?.minutes || 0);
        return Number.isFinite(minutes) ? minutes : 0;
    } catch {
        return 0;
    }
}

function writeSyncFrequencyMinutes(minutes) {
    ensureSyncDir();
    try {
        fs.writeFileSync(SYNC_CFG, JSON.stringify({ minutes }), "utf8");
    } catch {
        // Unavailable optional files leave the existing fallback in place.
    }
}

async function performSyncOnce(
    prisma,
    getAccountId,
    scopedWhere,
    decrypt,
    reloadGroupAddons,
    req,
    INSTANCE_TYPE = "private"
) {
    try {
        const QUIET = process.env.QUIET === "true" || process.env.QUIET === "1";
        if (!QUIET) {
            console.log("🔄 Starting scheduled sync of all groups");
        }

        if (INSTANCE_TYPE !== "public") {
            const groups = await prisma.group.findMany({
                select: { id: true },
                where: scopedWhere(req, {}),
            });
            let syncedCount = 0;
            let failedCount = 0;
            for (const g of groups) {
                try {
                    await reloadGroupAddons(prisma, getAccountId, g.id, req, decrypt);
                    syncedCount++;
                } catch {
                    failedCount++;
                }
            }
            if (!QUIET && syncedCount > 0) {
                console.log(
                    `✅ Scheduled sync completed: ${syncedCount} synced, ${failedCount} failed`
                );
            }
            return { failed: failedCount, synced: syncedCount };
        }

        // AUTH: do per-account below (kept for backward compat; heap scheduler is primary)
        return { failed: 0, synced: 0 };
    } catch (e) {
        const QUIET = process.env.QUIET === "true" || process.env.QUIET === "1";
        if (!QUIET) {
            console.warn("Sync failed:", e?.message || e);
        }
        return { failed: 0, synced: 0 };
    }
}

function clearSyncSchedule() {
    if (syncTimer) {
        clearInterval(syncTimer);
        syncTimer = null;
    }
    scheduleHeap = [];
    schedulerGeneration++;
}

function scheduleSyncs(
    frequency,
    prisma,
    getAccountId,
    scopedWhere,
    decrypt,
    _reloadGroupAddons,
    req,
    INSTANCE_TYPE = "private"
) {
    clearSyncSchedule();
    if (!frequency || String(frequency) === "0") {
        return;
    }

    const now = Date.now();
    scheduleHeap = [];
    globalFrequencyStr = String(frequency);

    const pushHeap = (node) => {
        scheduleHeap.push(node);
        let i = scheduleHeap.length - 1;
        while (i > 0) {
            const p = Math.floor((i - 1) / 2);
            if (scheduleHeap[p].nextRunAt <= scheduleHeap[i].nextRunAt) {
                break;
            }
            const t = scheduleHeap[p];
            scheduleHeap[p] = scheduleHeap[i];
            scheduleHeap[i] = t;
            i = p;
        }
    };

    const popHeap = () => {
        if (scheduleHeap.length === 0) {
            return null;
        }
        const top = scheduleHeap[0];
        const last = scheduleHeap.pop();
        if (scheduleHeap.length > 0) {
            scheduleHeap[0] = last;
            let i = 0;
            while (true) {
                const l = 2 * i + 1;
                const r = 2 * i + 2;
                let s = i;
                if (
                    l < scheduleHeap.length &&
                    scheduleHeap[l].nextRunAt < scheduleHeap[s].nextRunAt
                ) {
                    s = l;
                }
                if (
                    r < scheduleHeap.length &&
                    scheduleHeap[r].nextRunAt < scheduleHeap[s].nextRunAt
                ) {
                    s = r;
                }
                if (s === i) {
                    break;
                }
                const t = scheduleHeap[i];
                scheduleHeap[i] = scheduleHeap[s];
                scheduleHeap[s] = t;
                i = s;
            }
        }
        return top;
    };

    const generation = schedulerGeneration;
    const seedHeap = async () => {
        if (INSTANCE_TYPE === "public") {
            {
                const accounts = await prisma.appAccount.findMany({
                    select: { id: true, sync: true },
                });
                for (const acc of accounts) {
                    let syncCfg = acc.sync || null;
                    if (syncCfg && typeof syncCfg === "string") {
                        try {
                            syncCfg = JSON.parse(syncCfg);
                        } catch {
                            syncCfg = null;
                        }
                    }
                    let enabled = false;
                    let freqDays = null;
                    let lastRunAt = null;
                    let minuteMode = false;
                    if (syncCfg && typeof syncCfg === "object") {
                        enabled = syncCfg.enabled !== false;
                        const fRaw = String(syncCfg.frequency || "").trim();
                        if (fRaw.endsWith("m")) {
                            minuteMode = true;
                        } else if (fRaw.endsWith("h")) {
                            minuteMode = true;
                        } // Hours treated as minute mode
                        else if (fRaw.endsWith("d")) {
                            const n = Number.parseInt(fRaw, 10);
                            if (n > 0) {
                                freqDays = n;
                            }
                        }
                        if (syncCfg.lastRunAt) {
                            const d = new Date(syncCfg.lastRunAt).getTime();
                            if (!Number.isNaN(d)) {
                                lastRunAt = d;
                            }
                        }
                    }
                    if (!(enabled && (minuteMode || Number(freqDays) > 0))) {
                        continue;
                    }
                    let firstRunAt;
                    let intervalMs;
                    if (minuteMode) {
                        const fRaw = String(syncCfg?.frequency || "").trim();
                        if (fRaw.endsWith("h")) {
                            const hours = Math.max(1, Number.parseInt(fRaw, 10) || 1);
                            intervalMs = hours * 60 * MINUTE_MS;
                        } else {
                            intervalMs = MINUTE_MS;
                        }
                        firstRunAt = lastRunAt && lastRunAt > now ? lastRunAt : now + intervalMs;
                    } else {
                        intervalMs = Number(freqDays) * DAY_MS;
                        // First run at next midnight from now (ignore lastRunAt for first schedule)
                        firstRunAt = nextMidnight(now);
                    }
                    pushHeap({ accountId: acc.id, intervalMs, nextRunAt: firstRunAt });
                }
            }
        } else {
            // Private mode: parse frequency string (e.g., '1m', '1h', '1d', '3d', '7d')
            let intervalMs;
            let firstRunAt;
            const fRaw = String(globalFrequencyStr).trim();
            if (fRaw.endsWith("m")) {
                intervalMs = MINUTE_MS;
                firstRunAt = now + intervalMs;
            } else if (fRaw.endsWith("h")) {
                const hours = Math.max(1, Number.parseInt(fRaw, 10) || 1);
                intervalMs = hours * 60 * MINUTE_MS;
                firstRunAt = now + intervalMs;
            } else if (fRaw.endsWith("d")) {
                const days = Math.max(1, Number.parseInt(fRaw, 10) || 1);
                intervalMs = days * DAY_MS;
                firstRunAt = nextMidnight(now);
            } else {
                // Fallback: treat as minutes number
                intervalMs = Number(globalFrequencyStr) * MINUTE_MS;
                firstRunAt = now + intervalMs;
            }
            pushHeap({ accountId: null, intervalMs, nextRunAt: firstRunAt });
        }
    };

    const runOnceAccount = async (accountIdOrNull) => {
        const QUIET = process.env.QUIET === "true" || process.env.QUIET === "1";
        try {
            if (accountIdOrNull) {
                const accountReq = { appAccountId: accountIdOrNull, body: {}, headers: {} };
                let syncCfg = null;
                let accountUuid = null;
                try {
                    const acc = await prisma.appAccount.findFirst({
                        select: { sync: true, uuid: true },
                        where: { id: accountIdOrNull },
                    });
                    syncCfg = acc?.sync || null;
                    accountUuid = acc?.uuid || null;
                    if (typeof syncCfg === "string") {
                        syncCfg = JSON.parse(syncCfg);
                    }
                } catch {
                    // Malformed optional data leaves the existing fallback in place.
                }
                const mode = syncCfg && syncCfg.mode === "advanced" ? "advanced" : "normal";
                const unsafe =
                    syncCfg && typeof syncCfg.safe === "boolean"
                        ? !syncCfg.safe
                        : !!syncCfg?.unsafe;
                accountReq.headers = { "x-sync-mode": mode };
                accountReq.body = { unsafe };

                const groups = await prisma.group.findMany({
                    select: { id: true, name: true, userIds: true },
                    where: scopedWhere(accountReq, {}),
                });
                try {
                    let msg = "🗓️ Scheduled ";
                    if (mode === "advanced") {
                        msg += "advanced ";
                    }
                    msg += "sync";
                    const freq = String(syncCfg?.frequency || "").trim();
                    if (freq) {
                        msg += ` (frequency: ${freq})`;
                    }
                    if (!QUIET) {
                        console.log(msg);
                    }
                } catch {
                    // Diagnostic logging must not interrupt the operation it describes.
                }
                // Import syncGroupUsers - it's exported from groups router
                const { syncGroupUsers } = require("../routes/groups");
                let _totalSynced = 0;
                let _totalFailed = 0;
                const syncedGroupIds = [];
                const allReloadDiffs = [];

                for (const g of groups) {
                    try {
                        accountReq.syncSource = "schedule";
                        const result = await syncGroupUsers(
                            prisma,
                            getAccountId,
                            scopedWhere,
                            decrypt,
                            g.id,
                            accountReq
                        );
                        if (result && !result.error) {
                            _totalSynced += result.syncedUsers || 0;
                            _totalFailed += result.failedUsers || 0;
                            syncedGroupIds.push(g.id);
                            // Collect reload diffs if available
                            if (
                                Array.isArray(result.reloadDiffs) &&
                                result.reloadDiffs.length > 0
                            ) {
                                if (!QUIET) {
                                    console.log(
                                        `📊 Collected ${result.reloadDiffs.length} reload diff(s) from group ${g.id}`
                                    );
                                }
                                allReloadDiffs.push(...result.reloadDiffs);
                            } else if (
                                mode === "advanced" &&
                                (!result.reloadDiffs || result.reloadDiffs.length === 0) &&
                                !QUIET
                            ) {
                                console.log(
                                    `⚠️ No reload diffs found for group ${g.id} (advanced mode enabled)`
                                );
                            }
                        } else {
                            _totalFailed++;
                        }
                    } catch (e) {
                        _totalFailed++;
                        if (!QUIET) {
                            console.warn("Group sync failed:", e?.message);
                        }
                    }
                }

                if (!QUIET && mode === "advanced") {
                    console.log(`📊 Total reload diffs collected: ${allReloadDiffs.length}`);
                }

                // Count total users across all attempted groups
                let totalUsers = 0;
                const allUserIds = new Set();
                for (const g of groups) {
                    if (g.userIds) {
                        try {
                            const userIds = Array.isArray(g.userIds)
                                ? g.userIds
                                : JSON.parse(g.userIds || "[]");
                            if (Array.isArray(userIds)) {
                                userIds.forEach((id) => {
                                    allUserIds.add(id);
                                });
                            }
                        } catch {
                            // Malformed optional data leaves the existing fallback in place.
                        }
                    }
                }
                totalUsers = allUserIds.size;

                // Update lastRunAt
                try {
                    if (syncCfg && typeof syncCfg === "object") {
                        await stampLastRun(prisma, accountIdOrNull, new Date().toISOString());
                    }
                } catch {
                    // Unavailable optional records leave the current result in place.
                }

                // Send notifications (Discord + push)
                const webhookUrl = syncCfg?.webhookUrl;
                if (syncCfg?.notifyOnSync === true && groups.length > 0) {
                    try {
                        const { queueIfDigest } = require("./notificationDigest");
                        // Queued regardless of whether Discord is even configured - the
                        // digest poller decides which channels to deliver through. Push +
                        // bell are primary; Discord is secondary. (notifyOnSync was
                        // already checked above.)
                        const digestOn =
                            accountIdOrNull &&
                            (await queueIfDigest(prisma, accountIdOrNull, {
                                category: "sync",
                                summary: `Synced ${groups.length} group${groups.length === 1 ? "" : "s"} (${totalUsers} user${totalUsers === 1 ? "" : "s"})`,
                                switchKey: "notifyOnSync",
                            }));
                        if (!digestOn) {
                            if (webhookUrl) {
                                if (!QUIET && mode === "advanced") {
                                    console.log(
                                        `📤 Sending webhook notification with ${allReloadDiffs.length} diff(s)`
                                    );
                                }
                                await sendSyncNotification(webhookUrl, {
                                    accountUuid: accountUuid || undefined,
                                    diffs: allReloadDiffs,
                                    groupsCount: groups.length,
                                    sourceLabel: "Auto-Sync",
                                    sourceLogo:
                                        "https://raw.githubusercontent.com/iamneur0/slicksync/refs/heads/main/client/public/logo-black.png",
                                    syncMode: mode,
                                    usersCount: totalUsers,
                                });
                            }
                            // Mirror to phone push (self-gates on notifyOnSync; no webhook needed).
                            const { notifyPushForType } = require("./pushNotifications");
                            await notifyPushForType(prisma, accountIdOrNull, "notifyOnSync", {
                                body: `${groups.length} group${groups.length === 1 ? "" : "s"}, ${totalUsers} user${totalUsers === 1 ? "" : "s"} synced`,
                                icon: "/android-chrome-192x192.png",
                                title: "Sync complete",
                                url: "/activity",
                            });
                        }
                    } catch {
                        // Unavailable optional records leave the current result in place.
                    }
                }
            } else {
                const mode = req?.headers?.["x-sync-mode"] === "advanced" ? "advanced" : "normal";
                const unsafe = req?.body?.unsafe === true || req?.body?.safe === false;
                const groups = await prisma.group.findMany({
                    select: { id: true, name: true },
                    where: scopedWhere(req, {}),
                });
                try {
                    let msg = "🗓️ Scheduled ";
                    if (mode === "advanced") {
                        msg += "advanced ";
                    }
                    msg += "sync";
                    if (unsafe) {
                        msg += " (unsafe mode)";
                    }
                    const f = String(globalFrequencyStr || "").trim();
                    if (f) {
                        msg += ` (frequency: ${f})`;
                    }
                    if (!QUIET) {
                        console.log(msg);
                    }
                } catch {
                    // Diagnostic logging must not interrupt the operation it describes.
                }
                const { syncGroupUsers } = require("../routes/groups");
                for (const g of groups) {
                    await syncGroupUsers(prisma, getAccountId, scopedWhere, decrypt, g.id, req, {
                        source: "schedule",
                    });
                }
            }
        } catch (e) {
            if (!QUIET) {
                console.warn("Account sync failed:", e?.message);
            }
            require("./jobStatus").noteRun("scheduledSync", { message: e?.message, ok: false });
            return "failed";
        }
    };

    const current = () => generation === schedulerGeneration;
    const sleepUntil = async (at) => {
        while (current() && Date.now() < at) {
            await new Promise((r) =>
                setTimeout(r, Math.min(MAX_SLEEP_MS, Math.max(0, at - Date.now())))
            );
        }
    };
    const waitForSlot = async () => {
        while (current() && runningAccounts.size >= MAX_PARALLEL_RUNS) {
            await new Promise((r) => setTimeout(r, 1000));
        }
    };

    const schedulerLoop = async () => {
        while (current() && scheduleHeap.length > 0) {
            await sleepUntil(scheduleHeap[0].nextRunAt);
            if (!current()) {
                return;
            }
            const due = popHeap();
            if (!due) {
                continue;
            }
            const accountKey = String(due.accountId || "global");
            const prev = lastRunAtByAccount.get(accountKey) || 0;
            // De-dup guard: avoid accidental double runs within a short window, and
            // skip an account whose previous run hasn't finished.
            if (
                !runningAccounts.has(accountKey) &&
                Date.now() - prev >= Math.min(due.intervalMs / 2, 30_000)
            ) {
                await waitForSlot();
                if (!current()) {
                    return;
                }
                runningAccounts.add(accountKey);
                lastRunAtByAccount.set(accountKey, Date.now());
                runOnceAccount(due.accountId)
                    .then((r) => {
                        if (r !== "failed") {
                            require("./jobStatus").noteRun("scheduledSync", { ok: true });
                        }
                    })
                    .catch(() => undefined)
                    .finally(() => {
                        runningAccounts.delete(accountKey);
                        lastRunAtByAccount.set(accountKey, Date.now());
                    });
            }
            let nextRun;
            if (due.intervalMs >= DAY_MS) {
                // Day-based schedules run at midnight: every N days is the next
                // midnight plus N-1 more days.
                const days = Math.floor(due.intervalMs / DAY_MS);
                nextRun = nextMidnight(Date.now()) + (days - 1) * DAY_MS;
            } else {
                nextRun = Date.now() + due.intervalMs;
            }
            pushHeap({ accountId: due.accountId, intervalMs: due.intervalMs, nextRunAt: nextRun });
        }
    };

    // A database hiccup while reading the accounts used to leave the scheduler
    // empty until the next restart; it now tries again a minute later.
    const start = () => {
        if (!current()) {
            return;
        }
        seedHeap().then(
            () => {
                schedulerLoop();
            },
            (e) => {
                const QUIET = process.env.QUIET === "true" || process.env.QUIET === "1";
                if (!QUIET) {
                    console.warn(
                        "Sync scheduler could not read the accounts, retrying in a minute:",
                        e?.message || e
                    );
                }
                scheduleHeap = [];
                setTimeout(start, MINUTE_MS);
            }
        );
    };
    start();
}

/**
 * Records when a sync run finished - on a fresh read of the settings, not
 * the copy taken when the run began. A run lasts as long as every person's
 * provider takes to answer, and writing that old copy back undid anything
 * saved in the meantime.
 */
async function stampLastRun(prisma, accountId, nowIso) {
    return setAccountSyncKeys(prisma, accountId, { lastRunAt: nowIso });
}

module.exports = {
    clearSyncSchedule,
    ensureSyncDir,
    performSyncOnce,
    readSyncFrequencyMinutes,
    scheduleSyncs,
    stampLastRun,
    writeSyncFrequencyMinutes,
};
