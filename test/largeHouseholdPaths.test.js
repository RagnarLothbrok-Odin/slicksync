// The slow paths a big household hit (two years of history, dozens of people),
// and that each faster version still answers exactly as before:
// - the Activity feed's deep read comes in steps, and its merges no longer
//   compare every entry with every session (server/utils/metricsBuilder.js)
// - Continue Watching reads where people left off in a few reads, not one
//   OR term per movie (server/utils/continueWatching.js)
// - the Users list sums watch time in the database (routes/users.js GET /)
// - the history export is written a page at a time (GET /history/export)
// - the migration preview counts in the database
// - Year in Review and taste overlap reuse work they repeated per row/pair
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

// A small in-memory stand-in for the Prisma calls these paths make.
function fakeDb(tables, calls = []) {
    const val = (v) => (v instanceof Date ? v.getTime() : v);
    const cmp = (a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0);
    const match = (row, where = {}) =>
        Object.entries(where).every(([k, cond]) => {
            if (k === "AND") {
                return cond.every((w) => match(row, w));
            }
            if (k === "OR") {
                return cond.some((w) => match(row, w));
            }
            if (cond && typeof cond === "object" && !(cond instanceof Date)) {
                if ("in" in cond && !cond.in.includes(row[k])) {
                    return false;
                }
                if ("gte" in cond && !(val(row[k]) >= val(cond.gte))) {
                    return false;
                }
                if ("lte" in cond && !(val(row[k]) <= val(cond.lte))) {
                    return false;
                }
                if ("lt" in cond && !(val(row[k]) < val(cond.lt))) {
                    return false;
                }
                if ("gt" in cond && !(val(row[k]) > val(cond.gt))) {
                    return false;
                }
                if ("not" in cond && row[k] === cond.not) {
                    return false;
                }
                if (
                    Object.keys(cond).every((c) =>
                        ["in", "gte", "lte", "lt", "gt", "not"].includes(c)
                    )
                ) {
                    return true;
                }
                return match(row, cond); // a compound unique key
            }
            return val(row[k]) === val(cond);
        });
    const pick = (row, select) => {
        if (!select) {
            return { ...row };
        }
        const out = {};
        for (const k of Object.keys(select)) {
            if (select[k] === true) {
                out[k] = row[k];
            }
        }
        return out;
    };
    const model = (name) => {
        const rows = () => tables[name] || [];
        const findMany = async (args = {}) => {
            calls.push({ args, model: name, op: "findMany" });
            let list = rows().filter((r) => match(r, args.where));
            const orders = [].concat(args.orderBy || []);
            if (orders.length) {
                list = [...list].sort((a, b) => {
                    for (const o of orders) {
                        const [k, dir] = Object.entries(o)[0];
                        const c = cmp(a[k], b[k]);
                        if (c) {
                            return dir === "desc" ? -c : c;
                        }
                    }
                    return 0;
                });
            }
            if (args.cursor) {
                const at = list.findIndex((r) => r.id === args.cursor.id);
                list = list.slice(at + (args.skip || 0));
            }
            if (args.take != null) {
                list = list.slice(0, args.take);
            }
            return list.map((r) => pick(r, args.select));
        };
        return {
            aggregate: async () => ({ _count: {}, _max: {}, _min: {}, _sum: {} }),
            count: async (args = {}) => rows().filter((r) => match(r, args.where)).length,
            findFirst: async (args = {}) => (await findMany({ ...args, take: 1 }))[0] || null,
            findMany,
            findUnique: async (args = {}) => (await findMany({ ...args, take: 1 }))[0] || null,
            groupBy: async (args = {}) => {
                calls.push({ args, model: name, op: "groupBy" });
                const groups = new Map();
                for (const r of rows().filter((x) => match(x, args.where))) {
                    const key = JSON.stringify(args.by.map((b) => r[b]));
                    if (!groups.has(key)) {
                        groups.set(key, []);
                    }
                    groups.get(key).push(r);
                }
                return [...groups.values()].map((g) => {
                    const out = {};
                    for (const b of args.by) {
                        out[b] = g[0][b];
                    }
                    if (args._count) {
                        out._count = { _all: g.length };
                    }
                    if (args._sum) {
                        out._sum = {};
                        for (const f of Object.keys(args._sum)) {
                            out._sum[f] = g.reduce((s, r) => s + (r[f] || 0), 0);
                        }
                    }
                    if (args._min) {
                        out._min = {};
                        for (const f of Object.keys(args._min)) {
                            out._min[f] = g.map((r) => r[f]).sort(cmp)[0];
                        }
                    }
                    if (args._max) {
                        out._max = {};
                        for (const f of Object.keys(args._max)) {
                            out._max[f] = g
                                .map((r) => r[f])
                                .sort(cmp)
                                .at(-1);
                        }
                    }
                    return out;
                });
            },
        };
    };
    const models = new Map();
    return new Proxy(
        {},
        {
            get: (_t, name) => {
                if (typeof name !== "string" || name === "then") {
                    return;
                }
                if (name.startsWith("$")) {
                    return async () => [];
                }
                if (!models.has(name)) {
                    models.set(name, model(name));
                }
                return models.get(name);
            },
        }
    );
}

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

function person(id, extra = {}) {
    return {
        accountId: "acc",
        colorIndex: 0,
        createdAt: new Date(Date.UTC(2025, 0, 1)),
        email: `${id}@example.invalid`,
        id,
        isActive: true,
        providerType: "stremio",
        username: id,
        ...extra,
    };
}

// --- Activity feed -----------------------------------------------------------

const {
    buildMetricsForAccount,
    deepActivityTake,
    findManyInPages,
} = require("../server/utils/metricsBuilder");

test("the deep Activity read comes in steps up to the old ceiling", () => {
    assert.equal(deepActivityTake(true), 25_000);
    assert.equal(deepActivityTake(1), 25_000);
    assert.equal(deepActivityTake(2), 45_000);
    assert.equal(deepActivityTake(5), 100_000);
    assert.equal(deepActivityTake(50), 100_000);
    assert.equal(deepActivityTake(0), 5000);
    assert.equal(deepActivityTake("nonsense"), 5000);
});

test("a deep step asks each read for that many rows and says when it reached the end", async () => {
    const calls = [];
    const prisma = fakeDb({ user: [person("p1")] }, calls);
    const step2 = await buildMetricsForAccount({
        accountId: "acc",
        decrypt: () => null,
        deepActivity: 2,
        period: "all",
        prisma,
    });
    // Read a page at a time, never all 45,000 in one answer.
    const takes = calls
        .filter(
            (c) =>
                ["watchSession", "episodeWatchHistory", "movieWatchHistory"].includes(c.model) &&
                c.args.take
        )
        .map((c) => c.args.take);
    assert.ok(takes.length >= 3 && takes.every((n) => n === 10_000), JSON.stringify(takes));
    assert.equal(step2.activityDeepLast, false);
    const last = await buildMetricsForAccount({
        accountId: "acc",
        decrypt: () => null,
        deepActivity: 9,
        period: "all",
        prisma,
    });
    assert.equal(last.activityDeepLast, true);
    const ordinary = await buildMetricsForAccount({
        accountId: "acc",
        decrypt: () => null,
        period: "all",
        prisma,
    });
    assert.equal("activityDeepLast" in ordinary, false);
});

test("the big reads come in pages and still return every row once, in order, up to the cap", async () => {
    const rows = [];
    // 23,000 rows over 3,000 distinct times, so page edges land inside ties.
    for (let i = 0; i < 23_000; i++) {
        rows.push({
            accountId: "acc",
            at: new Date(Date.UTC(2026, 0, 1) + (i % 3000) * 60_000),
            id: `r${i}`,
        });
    }
    const calls = [];
    const prisma = fakeDb({ watchSession: rows }, calls);
    const all = await findManyInPages(prisma.watchSession, {
        field: "at",
        where: { accountId: "acc" },
    });
    assert.equal(all.length, 23_000);
    assert.equal(new Set(all.map((r) => r.id)).size, 23_000);
    for (let i = 1; i < all.length; i++) {
        assert.ok(all[i - 1].at >= all[i].at);
    }
    assert.ok(calls.every((c) => !c.args.take || c.args.take <= 10_000));
    const asc = await findManyInPages(prisma.watchSession, {
        dir: "asc",
        field: "at",
        take: 15_001,
        where: { accountId: "acc" },
    });
    assert.equal(asc.length, 15_001);
    for (let i = 1; i < asc.length; i++) {
        assert.ok(asc[i - 1].at <= asc[i].at);
    }
    assert.equal(new Set(asc.map((r) => r.id)).size, 15_001);
    const few = await findManyInPages(prisma.watchSession, {
        field: "at",
        take: 5000,
        where: { accountId: "acc" },
    });
    assert.equal(few.length, 5000);
});

test("the feed still pairs History rows with their sessions and expands other days, as before", async () => {
    const now = Date.now();
    const watched = new Date(now - 10 * DAY);
    const sess = (id, userId, itemId, startMs, updatedMs, dur, options = {}) => ({
        accountId: "acc",
        durationSeconds: dur,
        endTime: new Date(updatedMs),
        episode: null,
        id,
        isActive: false,
        itemId,
        itemName: `Example ${itemId}`,
        itemType: "movie",
        poster: null,
        season: null,
        startTime: new Date(startMs),
        updatedAt: new Date(updatedMs),
        userId,
        videoId: null,
        ...options,
    });
    const tables = {
        movieWatchHistory: [
            {
                accountId: "acc",
                completed: true,
                durationSeconds: 600,
                id: "m1",
                itemId: "tt0000001",
                itemName: "Example One",
                poster: null,
                userId: "p1",
                watchedAt: watched,
            },
        ],
        user: [person("p1"), person("p2")],
        watchActivity: [
            // Another day for the same film becomes its own date-only card.
            {
                accountId: "acc",
                createdAt: new Date(Date.UTC(2025, 5, 1)),
                date: new Date(Date.UTC(2025, 5, 1)),
                id: "a1",
                itemId: "tt0000001",
                itemType: "movie",
                profileLabel: null,
                userId: "p1",
                videoId: null,
                watchTimeSeconds: 1200,
            },
            {
                accountId: "acc",
                createdAt: new Date(Date.UTC(2025, 5, 1)),
                date: new Date(Date.UTC(2025, 5, 1)),
                id: "a2",
                itemId: "tt0000001",
                itemType: "movie",
                profileLabel: null,
                userId: "p1",
                videoId: null,
                watchTimeSeconds: 300,
            },
        ],
        watchSession: [
            // Two of p1's sessions are in reach; the newer one (first in the list) is the match.
            sess(
                "s-new",
                "p1",
                "tt0000001",
                watched.getTime() + 2 * HOUR,
                watched.getTime() + 2 * HOUR,
                3000
            ),
            sess(
                "s-old",
                "p1",
                "tt0000001",
                watched.getTime() - 1 * HOUR,
                watched.getTime() - 1 * HOUR,
                900
            ),
            // The same title for someone else never pairs with p1's entry.
            sess("s-other", "p2", "tt0000001", watched.getTime(), watched.getTime(), 5000),
            // Two days away: out of reach.
            sess(
                "s-far",
                "p1",
                "tt0000001",
                watched.getTime() - 3 * DAY,
                watched.getTime() - 3 * DAY,
                4000
            ),
        ],
    };
    const m = await buildMetricsForAccount({
        accountId: "acc",
        decrypt: () => null,
        period: "all",
        prisma: fakeDb(tables),
    });
    const own = m.recentActivity.find((a) => !a.dateOnly);
    assert.equal(own.durationSeconds, 3000); // max of the History row and the paired session
    const extra = m.recentActivity.filter((a) => a.dateOnly);
    assert.deepEqual(
        extra.map((a) => [a.watchedAt.slice(0, 10), a.durationSeconds]),
        [["2025-06-01", 1500]]
    );
    // The date itself, and midday UTC: the same calendar day for a viewer on either side of it.
    assert.deepEqual(
        extra.map((a) => [a.day, a.watchedAt]),
        [["2025-06-01", "2025-06-01T12:00:00.000Z"]]
    );
    const left = m.watchSessions.map((s) => s.id).sort();
    // s-new was consumed by the History row; s-old starts within three hours
    // of s-new... but s-new is gone by then, so s-old stays, as does everything else.
    assert.deepEqual(left, ["s-far", "s-old", "s-other"]);
});

test("sessions of one person within three hours of each other still fold into one", async () => {
    const t0 = Date.now() - 5 * DAY;
    const s = (id, startMs, dur, name = "Example Film") => ({
        accountId: "acc",
        durationSeconds: dur,
        endTime: null,
        episode: null,
        id,
        isActive: false,
        itemId: `tt${id}`,
        itemName: name,
        itemType: "movie",
        poster: null,
        season: null,
        startTime: new Date(startMs),
        updatedAt: new Date(startMs),
        userId: "p1",
        videoId: null,
    });
    const tables = {
        user: [person("p1")],
        watchSession: [
            s("1", t0, 100),
            s("2", t0 + 2 * HOUR, 700),
            s("3", t0 + 9 * HOUR, 50),
            s("4", t0 + 9.5 * HOUR, 10, "Something Else"),
        ],
    };
    const m = await buildMetricsForAccount({
        accountId: "acc",
        decrypt: () => null,
        period: "all",
        prisma: fakeDb(tables),
    });
    const byId = Object.fromEntries(m.watchSessions.map((x) => [x.id, x.durationSeconds]));
    assert.deepEqual(byId, { 1: 700, 3: 50, 4: 10 });
});

test("a film finished on a later day shows that day's own time, not its running total", async () => {
    // Real case: The Odyssey watched 2h 22m one day and its last 23 minutes the
    // next. The History row (one per film) moved to the second day carrying the
    // most it ever reached, 2h 39m, and the card said 2h 39m for 23 minutes.
    // Its WatchActivity rows carry the film's own id as videoId.
    const { getAccountDayKey } = require("../server/utils/dateUtils");
    const finished = new Date(Date.now() - 2 * HOUR);
    const dayBefore = new Date(finished.getTime() - DAY);
    const asStored = (d) => new Date(`${getAccountDayKey(d)}T00:00:00Z`);
    const row = (id, d, secs) => ({
        accountId: "acc",
        createdAt: d,
        date: asStored(d),
        id,
        itemId: "tt0000009",
        itemType: "movie",
        profileLabel: null,
        userId: "p1",
        videoId: "tt0000009",
        watchTimeSeconds: secs,
    });
    const tables = {
        movieWatchHistory: [
            {
                accountId: "acc",
                completed: true,
                durationSeconds: 9516,
                id: "m9",
                itemId: "tt0000009",
                itemName: "Example Nine",
                poster: null,
                userId: "p1",
                watchedAt: finished,
            },
        ],
        user: [person("p1")],
        watchActivity: [
            row("a1", dayBefore, 6711),
            row("a2", dayBefore, 1807),
            row("a3", finished, 1394),
        ],
    };
    const m = await buildMetricsForAccount({
        accountId: "acc",
        decrypt: () => null,
        period: "all",
        prisma: fakeDb(tables),
    });
    assert.match(m.today, /^\d{4}-\d{2}-\d{2}$/);
    const own = m.recentActivity.find((a) => !a.dateOnly);
    assert.equal(own.durationSeconds, 1394);
    const extra = m.recentActivity.filter((a) => a.dateOnly);
    assert.deepEqual(
        extra.map((a) => [a.watchedAt.slice(0, 10), a.durationSeconds]),
        [[getAccountDayKey(dayBefore), 8518]]
    );
});

test("a film watched across midnight: the later day's card keeps its own time, not the whole sitting", async () => {
    // Real case (Dec 2026): Spider-Man started 10:17 PM, finished 12:41 AM.
    // WatchActivity had 1h 42m on the first day and 41m on the second, but the
    // second day's card paired with the session, whose 2h 23m is the whole
    // sitting, and showed that: the first day's time counted twice.
    const { getAccountDayKey } = require("../server/utils/dateUtils");
    const finished = new Date(Date.now() - 2 * HOUR);
    const dayBefore = new Date(finished.getTime() - DAY);
    const asStored = (d) => new Date(`${getAccountDayKey(d)}T00:00:00Z`);
    const row = (id, d, secs) => ({
        accountId: "acc",
        createdAt: d,
        date: asStored(d),
        id,
        itemId: "tt0000010",
        itemType: "movie",
        profileLabel: null,
        userId: "p1",
        videoId: null,
        watchTimeSeconds: secs,
    });
    const tables = {
        movieWatchHistory: [
            {
                accountId: "acc",
                completed: true,
                durationSeconds: 8580,
                id: "m10",
                itemId: "tt0000010",
                itemName: "Example Ten",
                poster: null,
                userId: "p1",
                watchedAt: finished,
            },
        ],
        user: [person("p1")],
        watchActivity: [row("a1", dayBefore, 6120), row("a2", finished, 2460)],
        watchSession: [
            {
                accountId: "acc",
                durationSeconds: 8580,
                endTime: finished,
                episode: null,
                id: "s10",
                isActive: false,
                itemId: "tt0000010",
                itemName: "Example Ten",
                itemType: "movie",
                poster: null,
                season: null,
                startTime: finished,
                updatedAt: finished,
                userId: "p1",
                videoId: null,
            },
        ],
    };
    const m = await buildMetricsForAccount({
        accountId: "acc",
        decrypt: () => null,
        period: "all",
        prisma: fakeDb(tables),
    });
    const own = m.recentActivity.find((a) => !a.dateOnly);
    assert.equal(own.durationSeconds, 2460);
    const extra = m.recentActivity.filter((a) => a.dateOnly);
    assert.deepEqual(
        extra.map((a) => [a.day, a.durationSeconds]),
        [[getAccountDayKey(dayBefore), 6120]]
    );
    // The session is still the same viewing, so it is not shown again on its own.
    assert.deepEqual(
        m.watchSessions.map((s) => s.id),
        []
    );
});

// --- Continue Watching ---------------------------------------------------------

test("Continue Watching reads where people left off a few hundred titles at a time", async (t) => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({ json: async () => ({}), ok: false, status: 404 });
    t.after(() => {
        global.fetch = originalFetch;
    });
    const { getContinueWatching } = require("../server/utils/continueWatching");
    const now = Date.now();
    const movies = [];
    const sessions = [];
    for (let i = 0; i < 1200; i++) {
        const itemId = `tt${String(1_000_000 + i)}`;
        movies.push({
            accountId: "acc-cw-test",
            id: `mv${i}`,
            itemId,
            itemName: `Example ${i}`,
            poster: null,
            userId: i % 2 ? "p1" : "p2",
            watchedAt: new Date(now - (i + 1) * HOUR),
        });
        // Every 100th film is half watched; the rest are finished.
        sessions.push({
            accountId: "acc-cw-test",
            id: `ws${i}`,
            itemId,
            lastPosition: i % 100 === 0 ? 30 * 60_000 : 100 * 60_000,
            totalDuration: 100 * 60_000,
            userId: i % 2 ? "p1" : "p2",
            videoId: null,
        });
    }
    const calls = [];
    const prisma = fakeDb(
        { movieWatchHistory: movies, user: [person("p1"), person("p2")], watchSession: sessions },
        calls
    );
    const rows = await getContinueWatching(prisma, "acc-cw-test", 8);
    const reads = calls.filter((c) => c.model === "watchSession");
    assert.ok(reads.length <= 4, `expected a few reads, got ${reads.length}`);
    assert.ok(reads.every((c) => c.args.where.itemId.in.length <= 500));
    // The in-progress films, newest first.
    assert.deepEqual(
        rows.map((r) => r.showId),
        Array.from({ length: 12 }, (_, k) => `tt${1_000_000 + k * 100}`).slice(0, 8)
    );
    assert.ok(
        rows.every(
            (r) => r.resume === true && r.progressPercent === 30 && r.remainingMinutes === 70
        )
    );
    // Where they stopped and how long it is, for the card's "Stopped at 30:00 of 1:40:00".
    assert.ok(rows.every((r) => r.positionMs === 30 * 60_000 && r.durationMs === 100 * 60_000));
});

// --- Users routes ------------------------------------------------------------

const makeUsersRouter = require("../server/routes/users");

async function serveUsers(t, tables, calls) {
    const prisma = fakeDb(tables, calls);
    const app = express();
    app.use(express.json());
    const passthrough = (v) => v;
    app.use(
        "/api/users",
        makeUsersRouter({
            createProvider: () => null,
            decrypt: passthrough,
            encrypt: passthrough,
            getAccountId: () => "acc",
            parseAddonIds: () => [],
            parseProtectedAddons: () => [],
            prisma,
            scopedWhere: (_req, w) => ({ ...w, accountId: "acc" }),
        })
    );
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    t.after(
        () =>
            new Promise((done) => {
                server.closeAllConnections?.();
                server.close(done);
            })
    );
    return `http://127.0.0.1:${server.address().port}/api/users`;
}

const activity = (id, userId, itemId, day, seconds, extra = {}) => ({
    accountId: "acc",
    createdAt: new Date(day),
    date: new Date(day),
    id,
    itemId,
    itemType: "movie",
    profileLabel: null,
    userId,
    videoId: null,
    watchTimeSeconds: seconds,
    ...extra,
});

test("the Users list sums watch time in the database and still drops a shared-email copy", async (t) => {
    const calls = [];
    const tables = {
        user: [
            person("solo"),
            person("twinA", { email: "same@example.invalid", position: 1 }),
            person("twinB", { email: "same@example.invalid", position: 2 }),
        ],
        watchActivity: [
            activity("1", "solo", "tt1", "2026-01-01", 600),
            activity("2", "solo", "tt2", "2026-01-02", 1200),
            // One viewing replicated to both sign-ins of the same person: the larger is kept.
            activity("3", "twinA", "tt3", "2026-01-03", 1800),
            activity("4", "twinB", "tt3", "2026-01-03", 600),
            activity("5", "twinB", "tt4", "2026-01-04", 3000),
        ],
    };
    const base = await serveUsers(t, tables, calls);
    const res = await fetch(base);
    assert.equal(res.status, 200);
    const list = await res.json();
    const minutes = Object.fromEntries(list.map((u) => [u.id, u.watchTime]));
    assert.deepEqual(minutes, { solo: 30, twinA: 30, twinB: 50 });
    // Row by row only for the two who share an email.
    const rowReads = calls.filter((c) => c.model === "watchActivity" && c.op === "findMany");
    assert.equal(rowReads.length, 1);
    assert.deepEqual([...rowReads[0].args.where.userId.in].sort(), ["twinA", "twinB"]);
});

test("the history export is the same file as before, written in pages", async (t) => {
    const sessions = [];
    const snapshots = [];
    for (let i = 0; i < 21_001; i++) {
        // Many share a start time, so page boundaries fall inside ties.
        sessions.push({
            accountId: "acc",
            durationSeconds: i,
            id: `s${String(i).padStart(5, "0")}`,
            itemId: `tt${i}`,
            startTime: new Date(Date.UTC(2026, 0, 1) + Math.floor(i / 7) * 60_000),
            userId: "p1",
        });
    }
    for (let i = 0; i < 30; i++) {
        snapshots.push({
            accountId: "acc",
            date: new Date(Date.UTC(2026, 0, 1 + i)),
            id: `n${i}`,
            itemId: `tt${i}`,
            overallTimeWatched: i % 2 ? String(i * 1000) : null,
            timeOffset: "5",
            timeWatched: null,
            userId: "p1",
        });
    }
    const tables = {
        episodeWatchHistory: [],
        user: [person("p1")],
        watchActivity: [activity("a1", "p1", "tt1", "2026-01-01", 60)],
        watchSession: sessions,
        watchSnapshot: snapshots,
    };
    const base = await serveUsers(t, tables);
    const res = await fetch(`${base}/history/export?userId=p1`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /application\/json/);
    const got = await res.text();
    const desc = (field) => (a, b) =>
        b[field].getTime() - a[field].getTime() || (a.id < b.id ? 1 : -1);
    const strip = (x) => ({ ...x, accountId: undefined });
    const expected = JSON.stringify({
        counts: {
            episodeWatchHistory: 0,
            watchActivity: 1,
            watchSessions: 21_001,
            watchSnapshots: 30,
        },
        episodeWatchHistory: [],
        exportedAt: JSON.parse(got).exportedAt,
        userId: "p1",
        watchActivity: tables.watchActivity.map(strip),
        watchSessions: [...sessions].sort(desc("startTime")).map(strip),
        watchSnapshots: [...snapshots].sort(desc("date")).map((s) => ({
            ...s,
            accountId: undefined,
            overallTimeWatched:
                s.overallTimeWatched !== null && s.overallTimeWatched !== undefined
                    ? String(s.overallTimeWatched)
                    : undefined,
            timeOffset:
                s.timeOffset !== null && s.timeOffset !== undefined
                    ? String(s.timeOffset)
                    : undefined,
            timeWatched:
                s.timeWatched !== null && s.timeWatched !== undefined
                    ? String(s.timeWatched)
                    : undefined,
        })),
    });
    assert.deepEqual(JSON.parse(got), JSON.parse(expected));
});

test("the migration preview counts in the database and reports the same figures", async (t) => {
    const calls = [];
    const tables = {
        episodeWatchHistory: [],
        user: [person("p1"), person("p2")],
        watchActivity: [
            activity("1", "p1", "tt1", "2026-03-05", 600),
            activity("2", "p1", "tt2", "2026-01-02", 1200, { itemType: "series" }),
            activity("3", "p1", "tt2", "2026-02-02", 60, { itemType: "series" }),
            activity("4", "p2", "tt9", "2025-12-31", 3600),
        ],
        watchSession: [],
    };
    const base = await serveUsers(t, tables, calls);
    const body = await (await fetch(`${base}/metrics-migration-preview`)).json();
    const byUser = Object.fromEntries(body.users.map((u) => [u.userId, u]));
    assert.deepEqual(byUser.p1, {
        dateRange: { earliest: "2026-01-02", latest: "2026-03-05" },
        movies: 1,
        shows: 2,
        userId: "p1",
        username: "p1",
        watchTimeHours: 0.52,
        watchTimeSeconds: 1860,
    });
    assert.deepEqual(byUser.p2.dateRange, { earliest: "2025-12-31", latest: "2025-12-31" });
    assert.deepEqual(body.totals, {
        movies: 2,
        pendingMigration: true,
        shows: 2,
        users: 2,
        watchTimeHours: 1.52,
        watchTimeSeconds: 5460,
    });
    assert.equal(calls.filter((c) => c.model === "watchActivity" && c.op === "findMany").length, 0);
});

// --- Year in Review and taste overlap -----------------------------------------

test("Year in Review still buckets each moment by the household month", async () => {
    const { buildYearInReview } = require("../server/utils/yearInReview");
    // Los Angeles (the default): 2026-02-01T07:59Z is still January 31 there,
    // and 08:00Z, a quarter-hour later in the same hour, is February 1.
    const tables = {
        appAccount: [
            { id: "acc-yir", sync: JSON.stringify({ accountTimezone: "America/Los_Angeles" }) },
        ],
        episodeWatchHistory: [],
        movieWatchHistory: [],
        user: [],
        watchActivity: [
            activity("1", "p1", "tt1", "2026-02-01T07:59:00Z", 100),
            activity("2", "p1", "tt1", "2026-02-01T07:50:00Z", 10),
            activity("3", "p1", "tt1", "2026-02-01T08:00:00Z", 1000),
            activity("4", "p1", "tt1", "2026-02-01T08:14:00Z", 5000),
            activity("5", "p1", "tt1", "2026-01-01T07:59:00Z", 7), // December 31, 2025 locally: not this year
        ].map((row) => ({ ...row, accountId: "acc-yir" })),
    };
    const r = await buildYearInReview(fakeDb(tables), "acc-yir", 2026, []);
    assert.equal(r.byMonth[0], 110);
    assert.equal(r.byMonth[1], 6000);
    assert.equal(r.totalWatchTimeSeconds, 6110);
});

test("taste overlap gives the same pairs, and reuses them for the same vectors", () => {
    const { computePairwiseOverlap } = require("../server/utils/recommendationEngine");
    const vectors = new Map([
        [
            "a",
            new Map([
                ["movie:1", 100],
                ["movie:2", 50],
                ["series:3", 10],
            ]),
        ],
        [
            "b",
            new Map([
                ["movie:1", 30],
                ["series:3", 80],
            ]),
        ],
        ["c", new Map([["movie:9", 5]])],
    ]);
    const meta = new Map([
        ["movie:1", { name: "One" }],
        ["series:3", { name: "Three" }],
    ]);
    const pairs = computePairwiseOverlap(vectors, meta);
    assert.equal(pairs.length, 1);
    const magA = 100 * 100 + 50 * 50 + 10 * 10;
    const magB = 30 * 30 + 80 * 80;
    assert.equal(pairs[0].similarity, (100 * 30 + 10 * 80) / (Math.sqrt(magA) * Math.sqrt(magB)));
    assert.deepEqual(
        pairs[0].shared.map((s) => [s.key, s.name]),
        [
            ["movie:1", "One"],
            ["series:3", "Three"],
        ]
    );
    assert.equal(computePairwiseOverlap(vectors, meta), pairs);
    assert.equal(computePairwiseOverlap(vectors, meta, { topN: 1 })[0].shared.length, 1);
});
