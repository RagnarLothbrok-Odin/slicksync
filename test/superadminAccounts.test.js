// The Superadmin panel's account list: each account's coarse counts of its
// setup, worked out with one grouped count per table rather than five counts
// per account, so the page stays quick however many accounts sign up. Watch
// history is never counted, and "last used" is a day, never a time.
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const makeSuperadminRouter = require("../server/routes/superadmin");

const SECRET = "test-secret-superadmin";

// Rows by table, each tagged with the account it belongs to. A row with no
// account (left from before accounts existed) belongs to nobody.
const ROWS = {
    addon: ["a", "a", "a"],
    customList: ["a"],
    group: ["a"],
    user: ["a", "a", "b", null],
    vaultEntry: ["a", "a"],
};

function fakePrisma() {
    const queries = [];
    const table = (name) => ({
        count: async () => {
            queries.push(`${name}.count`);
            throw new Error("counted one account at a time");
        },
        groupBy: async ({ by, _count }) => {
            queries.push(`${name}.groupBy`);
            assert.deepEqual(by, ["accountId"]);
            assert.deepEqual(_count, { _all: true });
            const counts = new Map();
            for (const accountId of ROWS[name]) {
                counts.set(accountId, (counts.get(accountId) || 0) + 1);
            }
            return [...counts].map(([accountId, n]) => ({ _count: { _all: n }, accountId }));
        },
    });
    const prisma = Object.fromEntries(Object.keys(ROWS).map((name) => [name, table(name)]));
    prisma.watchSession = {
        count: async () => {
            queries.push("watchSession.count");
            throw new Error("watch history was counted");
        },
        groupBy: async () => {
            queries.push("watchSession.groupBy");
            throw new Error("watch history was counted");
        },
    };
    prisma.appAccount = {
        findMany: async ({ select }) => {
            assert.equal(
                select.lastLoginAt,
                undefined,
                "the sign-in time is not sent to the panel"
            );
            assert.equal(select.lastActiveDay, true);
            return [
                {
                    createdAt: new Date("2026-11-03"),
                    disabled: false,
                    displayName: null,
                    id: "c",
                    lastActiveDay: null,
                    uuid: "uuid-c",
                },
                {
                    createdAt: new Date("2026-11-02"),
                    disabled: false,
                    displayName: "Bee",
                    id: "b",
                    lastActiveDay: "2026-11-10",
                    uuid: "uuid-b",
                },
                {
                    createdAt: new Date("2026-11-01"),
                    disabled: false,
                    displayName: null,
                    id: "a",
                    lastActiveDay: "2026-11-12",
                    uuid: "uuid-a",
                },
            ];
        },
    };
    return { prisma, queries };
}

async function listAccounts(t, prisma) {
    const app = express();
    const parseCookies = (req) =>
        Object.fromEntries(
            String(req.headers.cookie || "")
                .split(";")
                .filter(Boolean)
                .map((c) => c.trim().split("="))
        );
    app.use(
        "/api/superadmin",
        makeSuperadminRouter({ isProdEnv: false, JWT_SECRET: SECRET, parseCookies, prisma })
    );
    const server = app.listen(0);
    t.after(() => server.close());
    const token = jwt.sign({ typ: "superadmin" }, SECRET, { expiresIn: "1h" });
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/superadmin/accounts`, {
        headers: { cookie: `sfm_superadmin=${token}` },
    });
    return { body: await res.json(), status: res.status };
}

test("every account gets its own counts, an empty one zeros", async (t) => {
    const { prisma } = fakePrisma();
    const { status, body } = await listAccounts(t, prisma);
    assert.equal(status, 200);
    assert.equal(body.total, 3);
    assert.match(body.today, /^\d{4}-\d{2}-\d{2}$/);
    const byId = Object.fromEntries(body.accounts.map((a) => [a.id, a]));
    const counts = (a) => ({
        addons: a.addonCount,
        catalogs: a.catalogCount,
        groups: a.groupCount,
        rows: a.resourceRowCount,
        users: a.userCount,
        vault: a.vaultCount,
    });
    assert.deepEqual(counts(byId.a), {
        addons: 3,
        catalogs: 1,
        groups: 1,
        rows: 2 + 1 + 3 + 1 + 2,
        users: 2,
        vault: 2,
    });
    assert.deepEqual(counts(byId.b), {
        addons: 0,
        catalogs: 0,
        groups: 0,
        rows: 1,
        users: 1,
        vault: 0,
    });
    assert.deepEqual(counts(byId.c), {
        addons: 0,
        catalogs: 0,
        groups: 0,
        rows: 0,
        users: 0,
        vault: 0,
    });
    // The list keeps the order it was read in (newest first) and its fields.
    assert.deepEqual(
        body.accounts.map((a) => a.id),
        ["c", "b", "a"]
    );
    assert.equal(byId.b.displayName, "Bee");
    assert.equal(byId.b.lastActiveDay, "2026-11-10");
    assert.equal(byId.c.lastActiveDay, null);
    assert.equal("lastLoginAt" in byId.a, false);
});

test("five queries however many accounts there are, none of them watch history", async (t) => {
    const { prisma, queries } = fakePrisma();
    await listAccounts(t, prisma);
    assert.deepEqual(
        queries.sort(),
        Object.keys(ROWS)
            .map((name) => `${name}.groupBy`)
            .sort()
    );
});

test("the list needs the Superadmin sign-in", async (t) => {
    const { prisma } = fakePrisma();
    const app = express();
    app.use(
        "/api/superadmin",
        makeSuperadminRouter({
            isProdEnv: false,
            JWT_SECRET: SECRET,
            parseCookies: () => ({}),
            prisma,
        })
    );
    const server = app.listen(0);
    t.after(() => server.close());
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/superadmin/accounts`);
    assert.equal(res.status, 401);
});
