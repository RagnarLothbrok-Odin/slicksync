// Stremio profiles: each one a sign-in of its own, read for the person it
// counts for. server/utils/stremioProfiles.js, with the shared rules in
// server/utils/nuvioProfiles.js.
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "test-encryption-key-32-chars-long";
const sp = require("../server/utils/stremioProfiles");
const np = require("../server/utils/nuvioProfiles");
const { encrypt, decrypt } = require("../server/utils/encryption");

const ACC = "acc";
const req = { appAccountId: ACC };
const MAIN_ID = "stremio-main-id";

/** Stremio's API, answered rather than called. */
function fakeStremio({ profiles = {}, pins = {}, parentOf = {} } = {}) {
    const calls = [];
    const original = global.fetch;
    global.fetch = async (url, opts = {}) => {
        const method = String(url).split("/api/")[1];
        const body = JSON.parse(opts.body);
        calls.push({ body, method });
        const json = (result, error) => ({
            json: async () => (error ? { error } : { result }),
            ok: true,
            status: 200,
        });
        if (method === "getUser") {
            if (body.authKey === "dead") {
                return json(null, { code: 1, message: "Session does not exist" });
            }
            if (parentOf[body.authKey]) {
                return json({ _id: parentOf[body.authKey].id, parent_id: MAIN_ID });
            }
            return json({
                _id: MAIN_ID,
                features: { profiles: 3 },
                premiumPrefs: { userProfiles: profiles },
            });
        }
        if (method === "premiumPrefs/authenticateProfile") {
            const want = pins[body.profileId];
            if (want && body.pin !== want) {
                return json(null, { code: 2, message: "Invalid profile PIN" });
            }
            return json({
                authKey: `key-${body.profileId}`,
                user: { _id: body.profileId, parent_id: MAIN_ID },
            });
        }
        return json(null, { code: 0, message: `unexpected ${method}` });
    };
    return {
        calls,
        restore: () => {
            global.fetch = original;
        },
    };
}

function fakePrisma({ users = [], rows = [], routes = [] } = {}) {
    let n = 0;
    const matches = (row, where) =>
        Object.entries(where).every(([k, v]) => {
            if (v && typeof v === "object" && !(v instanceof Date)) {
                if ("gt" in v) {
                    return row[k] > v.gt;
                }
                if ("not" in v) {
                    return row[k] !== v.not;
                }
                if ("in" in v) {
                    return v.in.includes(row[k]);
                }
            }
            return (row[k] ?? null) === (v ?? null);
        });
    return {
        _rows: rows,
        _users: users,
        nuvioProfileRoute: {
            findMany: async ({ where }) => routes.filter((r) => matches(r, where)),
        },
        stremioProfile: {
            create: async ({ data }) => {
                const row = { authKey: null, id: `row${++n}`, pin: null, ...data };
                rows.push(row);
                return row;
            },
            delete: async ({ where }) => {
                rows.splice(
                    rows.findIndex((r) => r.id === where.id),
                    1
                );
            },
            findFirst: async ({ where }) => rows.find((r) => matches(r, where)) || null,
            findMany: async ({ where }) => rows.filter((r) => matches(r, where)),
            update: async ({ where, data }) =>
                Object.assign(
                    rows.find((r) => r.id === where.id),
                    data
                ),
        },
        user: {
            findMany: async ({ where }) => users.filter((u) => matches(u, where)),
            update: async ({ where, data }) =>
                Object.assign(
                    users.find((u) => u.id === where.id),
                    data
                ),
        },
    };
}

const mainUser = (extra = {}) => ({
    accountId: ACC,
    createdAt: new Date(0),
    email: "sam@example.com",
    id: "u-main",
    isActive: true,
    nuvioProfileId: 1,
    providerType: "stremio",
    stremioAccountId: null,
    stremioAuthKey: encrypt("main-key", req),
    stremioProfileId: null,
    username: "Sam",
    ...extra,
});

test("readAccount: the main profile comes first, and an account with no list still has its main one", async () => {
    const api = fakeStremio({
        profiles: {
            kid: { hasPin: false, name: "Kids" },
            [MAIN_ID]: { hasPin: false, name: "Sam" },
        },
    });
    try {
        const account = await sp.readAccount("main-key");
        assert.equal(account.id, MAIN_ID);
        assert.deepEqual(
            account.profiles.map((p) => [p.profileId, p.isMain]),
            [
                [MAIN_ID, true],
                ["kid", false],
            ]
        );
        assert.equal(account.limit, 3);
    } finally {
        api.restore();
    }

    const bare = fakeStremio({ profiles: {} });
    try {
        const account = await sp.readAccount("main-key");
        assert.deepEqual(
            account.profiles.map((p) => p.profileId),
            [MAIN_ID]
        );
    } finally {
        bare.restore();
    }
});

test("readAccount: a profile's own key says it is a profile, and a dead key throws Stremio's words", async () => {
    const api = fakeStremio({ parentOf: { "key-kid": { id: "kid" } } });
    try {
        const account = await sp.readAccount("key-kid");
        assert.equal(account.isProfileKey, true);
        assert.equal(account.id, MAIN_ID);
        await assert.rejects(() => sp.readAccount("dead"), /Session does not exist/);
    } finally {
        api.restore();
    }
});

test("syncProfiles: gives every profile a slot, opens the ones without a PIN, leaves a PIN profile closed", async () => {
    const api = fakeStremio({
        pins: { guest: "4321" },
        profiles: {
            [MAIN_ID]: { name: "Sam" },
            ...{ kid: { hasPin: false, name: "Kids" } },
            guest: { hasPin: true, name: "Guest" },
        },
    });
    const user = mainUser();
    const prisma = fakePrisma({ users: [user] });
    try {
        const { rows } = await sp.syncProfiles(prisma, {
            accountId: ACC,
            authKey: "main-key",
            mainUser: user,
        });
        assert.equal(user.stremioAccountId, MAIN_ID);
        assert.deepEqual(
            rows.map((r) => [r.name, r.slot]),
            [
                ["Sam", 1],
                ["Kids", 2],
                ["Guest", 3],
            ]
        );
        assert.equal(rows[0].authKey, null, "the main profile is the account's own sign-in");
        assert.equal(decrypt(rows[1].authKey, req), "key-kid");
        assert.equal(rows[2].authKey, null, "a PIN nobody gave stays closed");
        assert.equal(
            api.calls.filter((c) => c.method === "premiumPrefs/authenticateProfile").length,
            1,
            "never guesses at a PIN"
        );

        // A second look asks for nothing it already has, and keeps the slots.
        const again = await sp.syncProfiles(prisma, {
            accountId: ACC,
            authKey: "main-key",
            mainUser: user,
        });
        assert.deepEqual(
            again.rows.map((r) => r.slot),
            [1, 2, 3]
        );
        assert.equal(
            api.calls.filter((c) => c.method === "premiumPrefs/authenticateProfile").length,
            1
        );
    } finally {
        api.restore();
    }
});

test("syncProfiles: a profile deleted in Stremio is forgotten, unless a person here was made for it", async () => {
    const user = mainUser({ stremioAccountId: MAIN_ID });
    const maya = mainUser({
        id: "u-maya",
        nuvioProfileId: 3,
        stremioAccountId: MAIN_ID,
        stremioProfileId: "maya",
        username: "Maya",
    });
    const prisma = fakePrisma({
        rows: [
            {
                accountId: ACC,
                authKey: null,
                canManageAddons: true,
                hasPin: false,
                id: "r1",
                name: "Sam",
                pin: null,
                profileId: MAIN_ID,
                slot: 1,
                stremioAccountId: MAIN_ID,
            },
            {
                accountId: ACC,
                authKey: "x",
                canManageAddons: true,
                hasPin: false,
                id: "r2",
                name: "Old",
                pin: null,
                profileId: "gone",
                slot: 2,
                stremioAccountId: MAIN_ID,
            },
            {
                accountId: ACC,
                authKey: "x",
                canManageAddons: true,
                hasPin: false,
                id: "r3",
                name: "Maya",
                pin: null,
                profileId: "maya",
                slot: 3,
                stremioAccountId: MAIN_ID,
            },
        ],
        users: [user, maya],
    });
    const api = fakeStremio({ profiles: { [MAIN_ID]: { name: "Sam" }, fresh: { name: "New" } } });
    try {
        const { rows } = await sp.syncProfiles(prisma, {
            accountId: ACC,
            authKey: "main-key",
            mainUser: user,
        });
        assert.deepEqual(
            prisma._rows.map((r) => r.profileId).sort(),
            [MAIN_ID, "fresh", "maya"].sort()
        );
        // Slot 3 belongs to Maya's person, so the new profile takes the free one.
        assert.equal(rows.find((r) => r.profileId === "fresh").slot, 2);
    } finally {
        api.restore();
    }
});

test("unlockProfile: the right PIN keeps the key and the PIN, a wrong one says so plainly", async () => {
    const row = {
        accountId: ACC,
        authKey: null,
        hasPin: true,
        id: "r9",
        name: "Guest",
        pin: null,
        profileId: "guest",
        slot: 3,
        stremioAccountId: MAIN_ID,
    };
    const prisma = fakePrisma({ rows: [row] });
    const api = fakeStremio({ pins: { guest: "4321" } });
    try {
        await assert.rejects(
            () =>
                sp.unlockProfile(prisma, { accountId: ACC, authKey: "main-key", pin: "0000", row }),
            (e) => e.status === 400 && /PIN/.test(e.message)
        );
        assert.equal(row.authKey, null);
        await sp.unlockProfile(prisma, { accountId: ACC, authKey: "main-key", pin: "4321", row });
        assert.equal(decrypt(row.authKey, req), "key-guest");
        assert.equal(decrypt(row.pin, req), "4321");
    } finally {
        api.restore();
    }
});

test("trackedLogins: a merged profile is read for the main person, under its own id and name", async () => {
    const user = mainUser({ stremioAccountId: MAIN_ID });
    const prisma = fakePrisma({
        rows: [
            {
                accountId: ACC,
                authKey: null,
                id: "r1",
                name: "Sam",
                profileId: MAIN_ID,
                slot: 1,
                stremioAccountId: MAIN_ID,
            },
            {
                accountId: ACC,
                authKey: "enc-kid",
                id: "r2",
                name: "Kids",
                profileId: "kid",
                slot: 2,
                stremioAccountId: MAIN_ID,
            },
            {
                accountId: ACC,
                authKey: null,
                id: "r3",
                name: "Guest",
                profileId: "guest",
                slot: 3,
                stremioAccountId: MAIN_ID,
            },
        ],
        users: [user],
    });
    const logins = await sp.trackedLogins(prisma, ACC, [user]);
    assert.equal(logins.length, 1, "the main profile is the person; the locked one cannot be read");
    assert.equal(logins[0].id, "sp-r2");
    assert.equal(logins[0].stremioAuthKey, "enc-kid");
    assert.equal(logins[0].__recordAs, "u-main");
    assert.equal(logins[0].__profileLabel, "Kids");
});

test("trackedLogins: a separated profile is its own person, and a profile that is not tracked is left alone", async () => {
    const user = mainUser({ stremioAccountId: MAIN_ID });
    const maya = mainUser({
        createdAt: new Date(5),
        id: "u-maya",
        nuvioProfileId: 2,
        stremioAccountId: MAIN_ID,
        stremioProfileId: "maya",
        username: "Maya",
    });
    const rows = [
        {
            accountId: ACC,
            authKey: "enc-maya",
            id: "r2",
            name: "Maya",
            profileId: "maya",
            slot: 2,
            stremioAccountId: MAIN_ID,
        },
        {
            accountId: ACC,
            authKey: "enc-kid",
            id: "r3",
            name: "Kids",
            profileId: "kid",
            slot: 3,
            stremioAccountId: MAIN_ID,
        },
        {
            accountId: ACC,
            authKey: "enc-tv",
            id: "r4",
            name: "TV",
            profileId: "tv",
            slot: 4,
            stremioAccountId: MAIN_ID,
        },
    ];
    const key = sp.groupKey(MAIN_ID);
    const prisma = fakePrisma({
        routes: [
            { accountId: ACC, nuvioUserId: key, profileIndex: 3, skip: true, targetUserId: null },
            {
                accountId: ACC,
                nuvioUserId: key,
                profileIndex: 4,
                skip: false,
                targetUserId: "u-maya",
            },
        ],
        rows,
        users: [user, maya],
    });
    const logins = await sp.trackedLogins(prisma, ACC, [user, maya]);
    assert.deepEqual(
        logins.map((l) => [l.__profileLabel, l.__recordAs]),
        [["TV", "u-maya"]]
    );
});

test("the shared rules: people on one Stremio account are found by its group key", async () => {
    const user = mainUser({ stremioAccountId: MAIN_ID });
    const maya = mainUser({
        id: "u-maya",
        nuvioProfileId: 2,
        stremioAccountId: MAIN_ID,
        stremioProfileId: "maya",
    });
    const other = mainUser({ id: "u-other", stremioAccountId: "someone-else" });
    const nuvio = {
        accountId: ACC,
        createdAt: new Date(0),
        id: "u-nuvio",
        nuvioProfileId: 1,
        nuvioUserId: "n1",
        providerType: "nuvio",
    };
    const prisma = fakePrisma({ users: [maya, user, other, nuvio] });
    assert.equal(np.groupKeyOf(user), sp.groupKey(MAIN_ID));
    assert.equal(np.groupKeyOf(nuvio), "n1");
    assert.equal(np.groupKeyOf(mainUser()), null, "an account never read has no group yet");
    const siblings = await np.loadSiblings(prisma, ACC, sp.groupKey(MAIN_ID));
    assert.deepEqual(
        siblings.map((s) => s.id),
        ["u-main", "u-maya"]
    );
    assert.deepEqual(
        (await np.loadSiblings(prisma, ACC, "n1")).map((s) => s.id),
        ["u-nuvio"]
    );
});

test("labelLibrary: every title carries the profile's name and nothing else changes", () => {
    const library = [{ _id: "tt1", state: { timeWatched: 5 } }, { _id: "tt2" }];
    const labelled = sp.labelLibrary(library, "Kids");
    assert.deepEqual(labelled, [
        { _id: "tt1", state: { profileLabel: "Kids", timeWatched: 5 } },
        { _id: "tt2", state: { profileLabel: "Kids" } },
    ]);
    assert.equal(
        library[0].state.profileLabel,
        undefined,
        "the library read is not changed in place"
    );
    assert.equal(sp.labelLibrary(library, null), library);
});

test("freeSlot and colors: the lowest free slot from 2, and a color for every slot", () => {
    assert.equal(sp.freeSlot(new Set([1])), 2);
    assert.equal(sp.freeSlot(new Set([1, 2, 3, 5])), 4);
    for (const slot of [1, 2, 7, 40]) {
        assert.match(sp.colorForSlot(slot), /^#[0-9a-f]{6}$/);
    }
});
