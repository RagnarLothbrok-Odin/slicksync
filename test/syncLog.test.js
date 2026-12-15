// Sync history (server/utils/syncLog.js): what a sync changed, what is kept,
// and that a failure that keeps happening stays one line.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
    describeSyncChange,
    recordSyncOutcome,
    listSyncHistory,
} = require("../server/utils/syncLog");

const addon = (url, name) => ({ manifest: { name }, transportUrl: url });
const fp = (a) => a.transportUrl;

test("added, removed and updated addons are named", () => {
    const current = [addon("a", "Cinemeta"), addon("b", "Torrentio"), addon("c", "AIOStreams")];
    const desired = [addon("b", "Torrentio"), addon("c", "AIOStreams"), addon("d", "Comet")];
    const c = describeSyncChange(current, desired, fp, ["c"]);
    assert.deepEqual(c.added, ["Comet"]);
    assert.deepEqual(c.removed, ["Cinemeta"]);
    assert.deepEqual(c.updated, ["AIOStreams"]);
    assert.equal(c.reordered, false);
});

test("a new order counts only among the addons kept", () => {
    const current = [addon("a", "A"), addon("b", "B"), addon("c", "C")];
    assert.equal(
        describeSyncChange(current, [addon("b", "B"), addon("a", "A"), addon("c", "C")], fp)
            .reordered,
        true
    );
    // Dropping one and adding one keeps the rest in the same order.
    assert.equal(
        describeSyncChange(current, [addon("a", "A"), addon("c", "C"), addon("x", "X")], fp)
            .reordered,
        false
    );
    // Nothing different at all.
    const same = describeSyncChange(current, current, fp);
    assert.deepEqual([same.added, same.removed, same.updated, same.reordered], [[], [], [], false]);
});

function fakePrisma() {
    const rows = [];
    let n = 0;
    const match = (r, where) =>
        Object.entries(where || {}).every(([k, v]) => {
            if (v && typeof v === "object" && "lt" in v) {
                return r[k] < v.lt;
            }
            return r[k] === v;
        });
    return {
        rows,
        syncLog: {
            create: async ({ data }) => {
                const r = {
                    added: null,
                    at: new Date(),
                    error: null,
                    groupName: null,
                    id: `r${++n}`,
                    lastAt: new Date(),
                    removed: null,
                    reordered: false,
                    repeats: 1,
                    total: null,
                    updated: null,
                    ...data,
                };
                rows.push(r);
                return r;
            },
            deleteMany: async ({ where }) => {
                let count = 0;
                for (let i = rows.length - 1; i >= 0; i--) {
                    if (match(rows[i], where)) {
                        rows.splice(i, 1);
                        count++;
                    }
                }
                return { count };
            },
            // Lines written in the same millisecond tie on lastAt: the later one
            // is the newest (without this the test failed about 1 run in 8).
            findFirst: async ({ where }) =>
                rows
                    .filter((r) => match(r, where))
                    .sort((a, b) => b.lastAt - a.lastAt || rows.indexOf(b) - rows.indexOf(a))[0] ||
                null,
            findMany: async ({ where }) =>
                rows.filter((r) => match(r, where)).sort((a, b) => b.lastAt - a.lastAt),
            update: async ({ where, data }) => {
                const r = rows.find((x) => x.id === where.id);
                if (data.repeats?.increment) {
                    r.repeats += data.repeats.increment;
                }
                if (data.lastAt) {
                    r.lastAt = data.lastAt;
                }
                return r;
            },
        },
    };
}

const ctx = { accountId: "acc", provider: "stremio", source: "schedule", userId: "u1" };

test("a sync that changed nothing is not kept; one that did is", async () => {
    const prisma = fakePrisma();
    await recordSyncOutcome(prisma, {
        ...ctx,
        result: { alreadySynced: true, success: true, total: 4 },
    });
    await recordSyncOutcome(prisma, {
        ...ctx,
        result: {
            change: { added: [], removed: [], reordered: false, updated: [] },
            success: true,
            total: 4,
        },
    });
    await recordSyncOutcome(prisma, { ...ctx, result: { noGroup: true, success: true } });
    assert.equal(prisma.rows.length, 0);
    await recordSyncOutcome(prisma, {
        ...ctx,
        result: {
            change: { added: ["Comet"], removed: [], reordered: false, updated: [] },
            success: true,
            total: 5,
        },
        source: "manual",
    });
    const [entry] = await listSyncHistory(prisma, { accountId: "acc", userId: "u1" });
    assert.equal(entry.ok, true);
    assert.equal(entry.source, "manual");
    assert.deepEqual(entry.added, ["Comet"]);
    assert.equal(entry.total, 5);
});

test("the same failure again is counted on its line, a different one is a new line", async () => {
    const prisma = fakePrisma();
    const fail = (error) =>
        recordSyncOutcome(prisma, { ...ctx, result: { error, success: false } });
    await fail("Stremio did not answer");
    await fail("Stremio did not answer");
    await fail("Stremio did not answer");
    assert.equal(prisma.rows.length, 1);
    assert.equal(prisma.rows[0].repeats, 3);
    await fail("Sign-in expired");
    assert.equal(prisma.rows.length, 2);
    // A success in between starts the count again.
    await recordSyncOutcome(prisma, {
        ...ctx,
        result: {
            change: { added: ["A"], removed: [], reordered: false, updated: [] },
            success: true,
            total: 1,
        },
    });
    await fail("Sign-in expired");
    assert.equal(prisma.rows.length, 4);
});

test("an unknown source is kept as other, and recording never throws", async () => {
    const prisma = fakePrisma();
    await recordSyncOutcome(prisma, {
        ...ctx,
        result: { error: "x", success: false },
        source: "nonsense",
    });
    assert.equal(prisma.rows[0].source, "other");
    await recordSyncOutcome(
        {
            syncLog: {
                findFirst: async () => {
                    throw new Error("db down");
                },
            },
        },
        { ...ctx, result: { error: "x", success: false } }
    );
});
