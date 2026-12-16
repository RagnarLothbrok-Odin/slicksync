// GET /api/users/needs: the Dashboard's Needs you tiles in one small answer.
// - only the caller's account is ever read (a second household never leaks in)
// - each person's app is there (the Now Playing banners need it)
// - failing sign-ins, waiting join requests and the Vault fields judgeEntry reads
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const makeUsersRouter = require("../server/routes/users");

const match = (row, where = {}) => Object.entries(where).every(([k, v]) => row[k] === v);
function fakePrisma(tables) {
    const model = (name) => ({
        findMany: async ({ where = {}, select } = {}) =>
            (tables[name] || [])
                .filter((r) => match(r, where))
                .map((r) => {
                    if (!select) {
                        return { ...r };
                    }
                    const out = {};
                    for (const [k, v] of Object.entries(select)) {
                        if (v === true) {
                            out[k] = r[k];
                        } else if (v?.select) {
                            out[k] = r[k]
                                ? Object.fromEntries(Object.keys(v.select).map((c) => [c, r[k][c]]))
                                : null;
                        }
                    }
                    return out;
                }),
    });
    return {
        inviteRequest: model("inviteRequest"),
        user: model("user"),
        vaultEntry: model("vaultEntry"),
    };
}

const DB = {
    inviteRequest: [
        {
            accountId: "A",
            createdAt: new Date(),
            email: "cy@x.test",
            id: "r1",
            invitation: { groupName: "Family" },
            invitationId: "i1",
            status: "pending",
            stremioAuthKey: "SECRET",
            username: "Cy",
        },
        {
            accountId: "A",
            createdAt: new Date(),
            email: "di@x.test",
            id: "r2",
            invitation: { groupName: "Family" },
            invitationId: "i1",
            status: "accepted",
            username: "Di",
        },
        {
            accountId: "B",
            createdAt: new Date(),
            email: "ed@y.test",
            id: "r3",
            invitation: { groupName: "Theirs" },
            invitationId: "i9",
            status: "pending",
            username: "Ed",
        },
    ],
    user: [
        {
            accountId: "A",
            avatarUrl: null,
            colorIndex: 1,
            email: "ann@x.test",
            id: "u1",
            providerConnectionError: null,
            providerType: "nuvio",
            stremioAuthKey: "SECRET",
            useGravatar: false,
            username: "Ann",
        },
        {
            accountId: "A",
            avatarUrl: "/uploads/avatars/b.png",
            colorIndex: 2,
            email: "bo@x.test",
            id: "u2",
            providerConnectionError: "expired",
            providerType: null,
            stremioAuthKey: "SECRET",
            useGravatar: true,
            username: "Bo",
        },
        {
            accountId: "B",
            avatarUrl: null,
            colorIndex: 0,
            email: "o@y.test",
            id: "u3",
            providerConnectionError: "expired",
            providerType: "stremio",
            useGravatar: false,
            username: "Other",
        },
    ],
    vaultEntry: [
        {
            accountId: "A",
            autoRenew: false,
            category: "debrid",
            costCycle: "monthly",
            encryptedSecret: "SECRET",
            expiresAt: null,
            id: "v1",
            isActive: true,
            lastCheckMessage: "bad key",
            lastCheckStatus: "error",
            name: "RD",
            notifyDaysBefore: 7,
            position: 0,
            snoozedUntil: null,
            testType: "real_debrid",
            updatedAt: new Date(),
        },
        {
            accountId: "A",
            autoRenew: false,
            category: "custom",
            costCycle: "monthly",
            expiresAt: null,
            id: "v2",
            isActive: false,
            lastCheckMessage: null,
            lastCheckStatus: null,
            name: "Idle",
            notifyDaysBefore: 7,
            position: 1,
            snoozedUntil: null,
            testType: "manual",
            updatedAt: new Date(),
        },
        {
            accountId: "A",
            autoRenew: false,
            category: "ai",
            costCycle: "free",
            expiresAt: null,
            id: "v3",
            isActive: true,
            lastCheckMessage: null,
            lastCheckStatus: null,
            name: "AI",
            notifyDaysBefore: 7,
            position: 2,
            snoozedUntil: null,
            testType: "manual",
            updatedAt: new Date(),
        },
        {
            accountId: "B",
            autoRenew: false,
            category: "debrid",
            costCycle: "monthly",
            expiresAt: null,
            id: "v4",
            isActive: true,
            lastCheckMessage: "x",
            lastCheckStatus: "error",
            name: "Theirs",
            notifyDaysBefore: 7,
            position: 0,
            snoozedUntil: null,
            testType: "torbox",
            updatedAt: new Date(),
        },
    ],
};

async function get(accountId) {
    const scopedWhere = (req, extra = {}) =>
        req.appAccountId ? { accountId: req.appAccountId, ...extra } : { id: "impossible-match" };
    const router = makeUsersRouter({
        getAccountId: (req) => req.appAccountId || null,
        prisma: fakePrisma(DB),
        scopedWhere,
    });
    const app = express();
    app.use((req, _res, next) => {
        if (accountId) {
            req.appAccountId = accountId;
        }
        next();
    });
    app.use("/users", router);
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
        const res = await fetch(`http://127.0.0.1:${server.address().port}/users/needs`);
        return { body: await res.json(), status: res.status };
    } finally {
        server.close();
    }
}

test("needs answers with only what the tiles use, for the caller account", async () => {
    const { status, body } = await get("A");
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body).sort(), ["failing", "people", "requests", "vault"]);
    // every person's app, defaulting to stremio like the Users list does
    assert.deepEqual(body.people, [
        { id: "u1", providerType: "nuvio" },
        { id: "u2", providerType: "stremio" },
    ]);
    // the failing sign-in carries what its tile shows and nothing secret
    assert.equal(body.failing.length, 1);
    assert.deepEqual(body.failing[0], {
        avatarUrl: "/uploads/avatars/b.png",
        colorIndex: 2,
        email: "bo@x.test",
        id: "u2",
        providerConnectionError: "expired",
        providerType: "stremio",
        useGravatar: true,
        username: "Bo",
    });
    // only the waiting request, with its invitation's group
    assert.deepEqual(
        body.requests.map((r) => [r.id, r.invitationId, r.groupName, r.status]),
        [["r1", "i1", "Family", "pending"]]
    );
    // active entries only, with the fields judgeEntry reads; the AI entry's check type is read like the Vault list does
    assert.deepEqual(
        body.vault.map((e) => e.id),
        ["v1", "v3"]
    );
    assert.equal(body.vault[0].lastCheckStatus, "error");
    assert.equal(body.vault[0].lastCheckMessage, "bad key");
    assert.equal(body.vault[1].testType, "openai_compatible");
    const wanted = [
        "id",
        "name",
        "category",
        "costCycle",
        "expiresAt",
        "autoRenew",
        "snoozedUntil",
        "notifyDaysBefore",
        "lastCheckStatus",
        "lastCheckMessage",
        "isActive",
        "testType",
    ];
    assert.deepEqual(Object.keys(body.vault[0]).sort(), [...wanted].sort());
    assert.ok(!JSON.stringify(body).includes("SECRET"));
});

test("one household never sees another in the answer", async () => {
    const a = JSON.stringify((await get("A")).body);
    const b = (await get("B")).body;
    for (const theirs of ["u3", "Other", "r3", "Ed", "v4", "Theirs"]) {
        assert.ok(!a.includes(theirs), `A sees ${theirs}`);
    }
    assert.deepEqual(
        b.people.map((p) => p.id),
        ["u3"]
    );
    assert.deepEqual(
        b.requests.map((r) => r.id),
        ["r3"]
    );
    assert.deepEqual(
        b.vault.map((e) => e.id),
        ["v4"]
    );
});

test("no account means no answer", async () => {
    const { status } = await get(null);
    assert.equal(status, 401);
});
