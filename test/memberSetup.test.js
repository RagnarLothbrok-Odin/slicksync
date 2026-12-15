const test = require("node:test");
const assert = require("node:assert/strict");
const {
    homeStatusOf,
    accessEndingOf,
    checkMySetup,
    forgetForTests,
    ACCESS_WARN_DAYS,
} = require("../server/utils/memberSetup");

test.beforeEach(() => forgetForTests());

const stremio = { accountId: "a1", id: "u1", providerType: "stremio", username: "Maya" };

test("idle never counts: a person with no problem is all good", () => {
    const s = homeStatusOf({ ...stremio, syncErrorMessage: null, syncStatus: "success" });
    assert.equal(s.state, "ok");
    assert.equal(s.reason, null);
});

test("a rejected sign-in says so in words and offers Sign in again for their app", () => {
    const s = homeStatusOf({ ...stremio, providerConnectionError: "Reconnect needed: 401" });
    assert.equal(s.state, "signin");
    assert.equal(s.badge, "Sign-in needed");
    assert.equal(s.signInAgain, true);
    assert.equal(s.app, "stremio");
    assert.match(s.reason, /Your Stremio sign-in stopped working/);
});

test("a sync refused for the sign-in counts as a dead sign-in", () => {
    const s = homeStatusOf({
        ...stremio,
        syncErrorMessage: "Stremio refused the sign-in (401)",
        syncStatus: "error",
    });
    assert.equal(s.state, "signin");
});

test("AIOStreams people sign in again through the jellyfin page", () => {
    const s = homeStatusOf({
        id: "u2",
        jellyfinServerKind: "aiostreams",
        providerConnectionError: "Reconnect needed: refused",
        providerType: "jellyfin",
    });
    assert.equal(s.app, "jellyfin");
    assert.match(s.reason, /AIOStreams sign-in/);
});

test("a server that does not answer is its own cause", () => {
    const s = homeStatusOf({
        id: "u3",
        jellyfinServerKind: "jellyfin",
        providerConnectionError: "Connection issue: timeout",
        providerType: "jellyfin",
    });
    assert.equal(s.state, "server");
    assert.equal(s.signInAgain, false);
    assert.match(s.reason, /Jellyfin server isn’t answering/);
});

test("another failed sync keeps the sync error text", () => {
    const s = homeStatusOf({
        ...stremio,
        syncErrorMessage: "Addon manifest is broken",
        syncStatus: "error",
    });
    assert.equal(s.state, "sync");
    assert.match(s.reason, /Addon manifest is broken/);
});

test("the access line shows only inside the warning window, from the end date", () => {
    const now = Date.parse("2026-12-02T12:00:00Z");
    const inDays = (d) => new Date(now + d * 86_400_000).toISOString();
    assert.equal(accessEndingOf({ expiresAt: null }, now), null);
    assert.equal(accessEndingOf({ expiresAt: inDays(ACCESS_WARN_DAYS + 1) }, now), null);
    assert.equal(
        accessEndingOf({ expiresAt: inDays(ACCESS_WARN_DAYS) }, now).daysLeft,
        ACCESS_WARN_DAYS
    );
    assert.equal(accessEndingOf({ expiresAt: inDays(-1) }, now), null);
});

test("the access line counts calendar days on the account clock, like the warning", () => {
    // Three calendar days away but 3 days 20 hours in hours: the warning goes
    // out today, so the line has to be there today too.
    const now = Date.parse("2026-12-02T01:00:00Z");
    const ends = "2026-12-05T21:00:00Z";
    assert.equal(accessEndingOf({ expiresAt: ends }, now, "UTC").daysLeft, 3);
    // The same instants in New York are Dec 1, 8pm and Dec 5, 4pm: four days.
    assert.equal(accessEndingOf({ expiresAt: ends }, now, "America/New_York"), null);
    // Later the same day: still within the window, never zero.
    assert.equal(accessEndingOf({ expiresAt: "2026-12-02T23:00:00Z" }, now, "UTC").daysLeft, 1);
});

// A prisma stand-in: records the bell rows it is asked for.
function fakePrisma(row = {}) {
    const bell = new Map();
    return {
        appAccount: { findUnique: async () => ({ sync: { notifyOnConnectionHealth: false } }) },
        bell,
        notification: {
            create: async ({ data }) => data,
            findUnique: async ({ where }) => bell.get(where.accountId_dedupeKey.dedupeKey) || null,
            upsert: async ({ where, create }) => {
                bell.set(where.accountId_dedupeKey.dedupeKey, create);
                return create;
            },
        },
        user: { findUnique: async () => ({ providerType: "stremio", ...row }) },
    };
}
const deps = (over = {}) => ({
    runSync: async () => ({ success: true, total: 6 }),
    serverAnswers: async () => true,
    shouldSkip: () => false,
    ...over,
});

test("everything fine: all rows ok, admin not told", async () => {
    const prisma = fakePrisma();
    const r = await checkMySetup(prisma, stremio, deps());
    assert.equal(r.ok, true);
    assert.equal(r.adminTold, false);
    assert.equal(prisma.bell.size, 0);
    assert.match(r.results.find((x) => x.key === "addons").detail, /6 addons in place/);
});

test("a dead sign-in is not retried while the backoff says wait, and the admin gets one bell row per day", async () => {
    const prisma = fakePrisma({ providerConnectionError: "Reconnect needed: 401" });
    let synced = 0;
    const user = { ...stremio, providerConnectionError: "Reconnect needed: 401" };
    const r = await checkMySetup(
        prisma,
        user,
        deps({
            runSync: async () => {
                synced++;
                return { success: true };
            },
            shouldSkip: () => true,
        })
    );
    assert.equal(synced, 0);
    assert.equal(r.ok, false);
    assert.equal(r.results[0].action, "signin");
    assert.equal(r.adminTold, true);
    assert.equal(prisma.bell.size, 1);
    assert.match([...prisma.bell.keys()][0], /^member-check-u1-signin-\d{4}-\d{2}-\d{2}$/);
});

test("a second press inside the cooldown answers with the last result and does not sync again", async () => {
    const prisma = fakePrisma();
    let synced = 0;
    const d = deps({
        runSync: async () => {
            synced++;
            return { success: true, total: 1 };
        },
    });
    const now = Date.now();
    await checkMySetup(prisma, stremio, d, now);
    const again = await checkMySetup(prisma, stremio, d, now + 30_000);
    assert.equal(synced, 1);
    assert.equal(again.cooled, true);
    await checkMySetup(prisma, stremio, d, now + 3 * 60_000);
    assert.equal(synced, 2);
});

test("a Jellyfin server that does not answer is reported and told to the admin", async () => {
    const prisma = fakePrisma({ providerType: "jellyfin" });
    const user = {
        accountId: "a1",
        id: "u3",
        jellyfinServerKind: "jellyfin",
        jellyfinServerUrl: "http://x",
        providerType: "jellyfin",
        username: "Sam",
    };
    const r = await checkMySetup(prisma, user, deps({ serverAnswers: async () => false }));
    const server = r.results.find((x) => x.key === "server");
    assert.equal(server.ok, false);
    assert.equal(r.adminTold, true);
    assert.ok(!r.results.some((x) => x.key === "addons"));
});

test("a sync that keeps failing for another reason keeps its text and tells the admin", async () => {
    const prisma = fakePrisma();
    const r = await checkMySetup(
        prisma,
        stremio,
        deps({ runSync: async () => ({ error: "Addon manifest is broken", success: false }) })
    );
    assert.equal(r.ok, false);
    assert.match(r.results.find((x) => x.key === "sync").detail, /Addon manifest is broken/);
    assert.equal(r.adminTold, true);
});
