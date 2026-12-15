// Two households on one public instance must never see or touch each other's
// proxy logs, people, addons or groups through ids they send.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");

const LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "slick-xtenant-"));
process.env.LOG_DIR = LOG_DIR;
const { readProxyLogs, PROXY_LOG_FILE } = require("../server/utils/proxyLogger");
const userMerge = require("../server/utils/userMerge");
const makeAddonsRouter = require("../server/routes/addons");
const makeGroupsRouter = require("../server/routes/groups");
const makeSnapshotsRouter = require("../server/routes/snapshots");

async function serve(mount, router, fn) {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        req.appAccountId = "A";
        next();
    });
    app.use(mount, router);
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
        const call = async (method, url, body) => {
            const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
                body: body ? JSON.stringify(body) : undefined,
                headers: { "content-type": "application/json" },
                method,
            });
            return { body: await res.json(), status: res.status };
        };
        return await fn(call);
    } finally {
        server.close();
    }
}

// ---- 1. proxy logs ----

test("the all-logs route returns only the callers account, including old entries without accountId", async () => {
    const lines = [
        { accountId: "A", addonId: "a1", upstreamUrl: "https://a.example/KEYA" },
        { accountId: "B", addonId: "b1", upstreamUrl: "https://b.example/KEYB" },
        { addonId: "a1", upstreamUrl: "https://a.example/old" }, // written before accountId existed
        { addonId: "b1", upstreamUrl: "https://b.example/old" },
        { addonName: "Stream Proxy", upstreamUrl: "https://x.example/s" }, // tied to no account
    ];
    fs.writeFileSync(PROXY_LOG_FILE, `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
    const addons = { A: ["a1"], B: ["b1"] };
    const make = (acc, type) =>
        makeAddonsRouter({
            getAccountId: () => acc,
            INSTANCE_TYPE: type,
            prisma: {
                addon: {
                    findMany: async ({ where }) =>
                        (addons[where.accountId] || []).map((id) => ({ id })),
                },
            },
        });
    const urls = async (acc, type = "public") =>
        serve("/addons", make(acc, type), async (call) => {
            const r = await call("GET", "/addons/proxy-logs/all");
            assert.equal(r.status, 200);
            return r.body.data.logs.map((l) => l.upstreamUrl).sort();
        });
    assert.deepEqual(await urls("A"), ["https://a.example/KEYA", "https://a.example/old"]);
    assert.deepEqual(await urls("B"), ["https://b.example/KEYB", "https://b.example/old"]);
    assert.deepEqual(await urls(null), []);
    // A private instance has one account, so unattributed stream-proxy lines stay visible.
    assert.ok((await urls("A", "private")).includes("https://x.example/s"));
    // The per-addon route filters by addon id alone.
    assert.equal((await readProxyLogs({ addonId: "a1" })).total, 2);
});

// ---- 2. merge ----

function mergeDb(users) {
    return {
        episodeWatchHistory: { count: async () => 0 },
        group: { findFirst: async () => null },
        movieWatchHistory: { count: async () => 0 },
        user: {
            findFirst: async ({ where }) =>
                users.find(
                    (u) =>
                        u.id === where.id && (!where.accountId || u.accountId === where.accountId)
                ) || null,
        },
        userProviderCredential: { findFirst: async () => null, findUnique: async () => null },
        watchSession: { count: async () => 0 },
        watchSnapshot: { count: async () => 0 },
    };
}

test("merge preview, merge, undo info and undo refuse people of another account", async () => {
    const users = [
        { accountId: "A", id: "u1", providerType: "stremio", username: "one" },
        { accountId: "A", id: "u2", providerType: "nuvio", username: "two" },
        { accountId: "B", id: "x1", providerType: "nuvio", username: "other" },
    ];
    const db = mergeDb(users);
    assert.equal((await userMerge.getMergePreview(db, "u1", "u2", "A")).donor.id, "u2");
    await assert.rejects(userMerge.getMergePreview(db, "u1", "x1", "A"), /Donor user not found/);
    await assert.rejects(userMerge.getMergePreview(db, "x1", "u2", "A"), /Survivor user not found/);
    await assert.rejects(userMerge.getMergePreview(db, "u1", "x1", "B"), /Survivor user not found/);
    await assert.rejects(userMerge.getMergePreview(db, "u1", "u2", null), /Account not found/);
    await assert.rejects(userMerge.mergeUsers(db, "u1", "x1", "A"), /Donor user not found/);
    assert.equal(await userMerge.getUndoInfo(db, "x1", "A"), null);
    await assert.rejects(userMerge.undoMerge(db, "x1", "A"), /No merged account/);
});

test("undo refuses an archive that belongs to another account", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "slick-xtenant-merge-"));
    fs.mkdirSync(path.join(dataDir, "backup", "merges"), { recursive: true });
    fs.writeFileSync(
        path.join(dataDir, "backup", "merges", "arc.json"),
        JSON.stringify({ donor: { accountId: "B", id: "d1", username: "d" }, donorId: "d1" })
    );
    const db = mergeDb([{ accountId: "A", id: "u1" }]);
    db.userProviderCredential.findFirst = async () => ({
        donorId: "d1",
        id: "c1",
        mergeArchivePath: "arc.json",
        origin: null,
        userId: "u1",
    });
    await assert.rejects(userMerge.undoMerge(db, "u1", "A", { dataDir }), /another account/);
});

// ---- 3. group / addon references ----

function linkDb() {
    const state = { groupUpdates: 0, links: [] };
    const addons = [
        { accountId: "A", id: "addA" },
        { accountId: "B", id: "addB" },
    ];
    const groups = [
        { accountId: "A", id: "grA" },
        { accountId: "B", id: "grB" },
    ];
    const pick = (rows, where) =>
        rows.filter(
            (r) =>
                (!where.accountId || r.accountId === where.accountId) &&
                (!where.id || (where.id.in ? where.id.in.includes(r.id) : where.id === r.id))
        );
    const prisma = {
        addon: {
            count: async ({ where }) => pick(addons, where).length,
            findFirst: async ({ where }) =>
                pick(addons, where)[0] ? { ...pick(addons, where)[0], groupAddons: [] } : null,
        },
        group: {
            count: async ({ where }) => pick(groups, where).length,
            findFirst: async ({ where }) =>
                pick(groups, where)[0]
                    ? { ...pick(groups, where)[0], addons: [], description: "", name: "g" }
                    : null,
            update: async () => {
                state.groupUpdates++;
                return {};
            },
        },
        groupAddon: {
            create: async ({ data }) => {
                state.links.push(data);
            },
            createMany: async ({ data }) => {
                state.links.push(...data);
            },
            deleteMany: async () => undefined,
        },
    };
    return { prisma, state };
}

test("a group edit cannot link another accounts addon, and writes nothing when it refuses", async () => {
    const { prisma, state } = linkDb();
    const router = makeGroupsRouter({
        decrypt: (v) => v,
        getAccountId: () => "A",
        INSTANCE_TYPE: "public",
        prisma,
        scopedWhere: (_r, e) => ({ accountId: "A", ...e }),
    });
    await serve("/groups", router, async (call) => {
        const bad = await call("PUT", "/groups/grA", { addonIds: ["addA", "addB"] });
        assert.equal(bad.status, 400);
        assert.equal(state.groupUpdates, 0);
        assert.deepEqual(state.links, []);
        const ok = await call("PUT", "/groups/grA", { addonIds: ["addA"] });
        assert.equal(ok.status, 200);
        assert.deepEqual(
            state.links.map((l) => l.addonId),
            ["addA"]
        );
    });
});

test("updating an addon cannot put it in another accounts group", async () => {
    const { prisma, state } = linkDb();
    const router = makeAddonsRouter({ getAccountId: () => "A", INSTANCE_TYPE: "public", prisma });
    await serve("/addons", router, async (call) => {
        const bad = await call("PUT", "/addons/addA", { groupIds: ["grA", "grB"] });
        assert.equal(bad.status, 400);
        assert.deepEqual(state.links, []);
    });
});

test("creating an addon cannot put it in another accounts group", async () => {
    const { prisma, state } = linkDb();
    const router = makeAddonsRouter({ getAccountId: () => "A", INSTANCE_TYPE: "public", prisma });
    await serve("/addons", router, async (call) => {
        const bad = await call("POST", "/addons", {
            groupIds: ["grB"],
            url: "https://example.com/manifest.json",
        });
        assert.equal(bad.status, 400);
        assert.deepEqual(state.links, []);
    });
});

test("a group snapshot ignores links to another accounts addons", async () => {
    let seenWhere = null;
    let saved = null;
    const rows = [
        { addon: { accountId: "A", manifestUrl: "enc", name: "mine" }, position: 0 },
        { addon: { accountId: "B", manifestUrl: "enc", name: "foreign" }, position: 1 },
    ];
    const prisma = {
        addonSnapshot: {
            create: async ({ data }) => {
                saved = data;
                return { id: "s1", ...data };
            },
        },
        group: { findFirst: async () => ({ id: "grA" }) },
        groupAddon: {
            findMany: async ({ where }) => {
                seenWhere = where;
                return rows.filter((r) => r.addon.accountId === where.addon.accountId);
            },
        },
    };
    const router = makeSnapshotsRouter({
        createProvider: () => null,
        decrypt: (v) => v,
        encrypt: (v) => v,
        getAccountId: () => "A",
        prisma,
    });
    await serve("/snapshots", router, async (call) => {
        const r = await call("POST", "/snapshots", {
            name: "n",
            sourceId: "grA",
            sourceType: "group",
        });
        assert.ok(r.status < 300, JSON.stringify(r.body));
        assert.equal(seenWhere.addon.accountId, "A");
        assert.deepEqual(
            JSON.parse(saved.addonsJson).map((a) => a.name),
            ["mine"]
        );
    });
});
