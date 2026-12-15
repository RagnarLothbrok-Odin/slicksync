// Which Stremio profile a play came from, on Now Playing, Continue Watching
// and Activity. The other profiles' plays carry their own names
// (stremioProfiles.labelLibrary); the main profile's are named only when its
// account has more than one profile, and Now Playing takes the profile whose
// library saved the title last.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stremio-profile-names-"));
process.env.LIBRARIES_CACHE_DIR = dir;
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || "test-encryption-key-32-chars-long";
// Runtime and poster lookups would go to the network.
require("../server/utils/notify").fetchMetadata = async () => null;

const { setCachedLibrary, clearCache } = require("../server/utils/libraryCache");
const { mainProfileNames, labelLibrary } = require("../server/utils/stremioProfiles");
const { buildNowPlaying, buildMetricsForAccount } = require("../server/utils/metricsBuilder");

test.after(() => fs.rmSync(dir, { force: true, recursive: true }));

const ACC = "default";
const MIN = 60 * 1000;
const STREMIO_ACCOUNT = "stremio-account-1";
const THE_KID = "tt0012349";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const sam = {
    accountId: ACC,
    createdAt: new Date(0),
    email: "sam@example.com",
    id: "u-sam",
    isActive: true,
    nuvioProfileId: 1,
    providerType: "stremio",
    stremioAccountId: STREMIO_ACCOUNT,
    stremioAuthKey: "enc-main",
    stremioProfileId: null,
    username: "Sam",
};
const solo = {
    accountId: ACC,
    createdAt: new Date(0),
    email: "robin@example.com",
    id: "u-solo",
    isActive: true,
    nuvioProfileId: 1,
    providerType: "stremio",
    stremioAccountId: "stremio-account-2",
    stremioAuthKey: "enc-solo",
    stremioProfileId: null,
    username: "Robin",
};
const alex = {
    accountId: ACC,
    createdAt: new Date(0),
    email: "alex@example.com",
    id: "u-alex",
    isActive: true,
    providerType: "nuvio",
    username: "Alex",
};

const PROFILES = [
    {
        accountId: ACC,
        authKey: null,
        id: "r1",
        name: "Master Profile",
        profileId: STREMIO_ACCOUNT,
        slot: 1,
        stremioAccountId: STREMIO_ACCOUNT,
    },
    {
        accountId: ACC,
        authKey: "enc-kids",
        id: "r2",
        name: "Kids",
        profileId: "kids",
        slot: 2,
        stremioAccountId: STREMIO_ACCOUNT,
    },
    {
        accountId: ACC,
        authKey: null,
        id: "r9",
        name: "Robin",
        profileId: "stremio-account-2",
        slot: 1,
        stremioAccountId: "stremio-account-2",
    },
];

/** Enough of prisma for these paths; every other table answers empty. */
function world({
    users = [sam, solo, alex],
    profiles = PROFILES,
    sessions = [],
    activity = [],
    movies = [],
} = {}) {
    const matches = (row, where = {}) =>
        Object.entries(where).every(([k, v]) => {
            if (v && typeof v === "object" && !(v instanceof Date)) {
                if ("in" in v && !v.in.includes(row[k])) {
                    return false;
                }
                if ("notIn" in v && v.notIn.includes(row[k])) {
                    return false;
                }
                if ("not" in v && (row[k] ?? null) === v.not) {
                    return false;
                }
                if ("gt" in v && !(row[k] > v.gt)) {
                    return false;
                }
                if ("gte" in v && !(row[k] >= v.gte)) {
                    return false;
                }
                return true;
            }
            return (row[k] ?? null) === (v ?? null);
        });
    const val = (v) => (v instanceof Date ? v.getTime() : v);
    const table = (rows) => ({
        aggregate: async () => ({ _count: {}, _max: {}, _min: {}, _sum: {} }),
        count: async ({ where } = {}) => rows.filter((r) => matches(r, where)).length,
        findFirst: async ({ where } = {}) => rows.find((r) => matches(r, where)) || null,
        findMany: async ({ where, distinct, orderBy, cursor, skip, take } = {}) => {
            let out = rows.filter((r) => matches(r, where));
            for (const o of [].concat(orderBy || []).reverse()) {
                const [k, direction] = Object.entries(o)[0];
                out = [...out].sort(
                    (a, b) =>
                        (val(a[k]) < val(b[k]) ? -1 : val(a[k]) > val(b[k]) ? 1 : 0) *
                        (direction === "desc" ? -1 : 1)
                );
            }
            if (distinct?.includes("userId")) {
                out = out.filter((r, i) => out.findIndex((o) => o.userId === r.userId) === i);
            }
            if (cursor) {
                out = out.slice(out.findIndex((r) => r.id === cursor.id) + (skip || 0));
            }
            if (take != null) {
                out = out.slice(0, take);
            }
            return out;
        },
        findUnique: async ({ where } = {}) => rows.find((r) => matches(r, where)) || null,
        groupBy: async () => [],
    });
    const base = {
        movieWatchHistory: table(movies),
        nuvioProfileRoute: table([]),
        stremioProfile: table(profiles),
        user: table(users),
        watchActivity: table(activity),
        watchSession: table(sessions),
    };
    return new Proxy(base, {
        get: (target, name) =>
            name in target ? target[name] : new Proxy({}, { get: () => async () => [] }),
    });
}

const playingTheKid = (userId = sam.id) => ({
    accountId: ACC,
    episode: null,
    id: `ws-${userId}`,
    isActive: true,
    itemId: THE_KID,
    itemName: "The Kid",
    itemType: "movie",
    lastPosition: 3 * MIN,
    poster: null,
    season: null,
    startTime: new Date(Date.now() - 4 * MIN),
    totalDuration: 68 * MIN,
    updatedAt: new Date(),
    userId,
    videoId: null,
});

const kidsLogin = { id: "sp-r2" };
const at = (minsAgo) => new Date(Date.now() - minsAgo * MIN).toISOString();

test("mainProfileNames: the main profile is named only when its account has other profiles", async () => {
    const names = await mainProfileNames(world(), ACC, [sam.id, solo.id, alex.id]);
    assert.equal(names.get(sam.id), "Master Profile");
    assert.equal(names.has(solo.id), false, "one profile alone has nothing to tell apart");
    assert.equal(names.has(alex.id), false, "Nuvio names its own profiles");
});

test("mainProfileNames: a person made for another profile is not the main one, and an unnamed main profile still gets a name", async () => {
    const maya = { ...sam, id: "u-maya", nuvioProfileId: 2, stremioProfileId: "kids" };
    const profiles = PROFILES.map((p) => (p.id === "r1" ? { ...p, name: null } : p));
    const names = await mainProfileNames(world({ profiles, users: [sam, maya] }), ACC, [
        sam.id,
        maya.id,
    ]);
    assert.equal(names.get(sam.id), "Profile 1");
    assert.equal(names.has("u-maya"), false);
    assert.equal((await mainProfileNames(world(), ACC, [])).size, 0);
});

test("Now Playing names the profile whose library saved the title last", async () => {
    setCachedLibrary(ACC, sam, [
        { _id: THE_KID, name: "The Kid", state: { lastWatched: at(90) }, type: "movie" },
    ]);
    setCachedLibrary(
        ACC,
        kidsLogin,
        labelLibrary(
            [{ _id: THE_KID, name: "The Kid", state: { lastWatched: at(1) }, type: "movie" }],
            "Kids"
        )
    );
    await wait(100);
    const rows = await buildNowPlaying(world({ sessions: [playingTheKid()] }), ACC, [
        sam,
        solo,
        alex,
    ]);
    const card = rows.find((r) => r.user.id === sam.id);
    assert.ok(card, "the card shows");
    assert.equal(card.profileLabel, "Kids");
    clearCache(ACC, sam);
    clearCache(ACC, kidsLogin);
});

test("Now Playing names the main profile when its own library saved the title last", async () => {
    setCachedLibrary(ACC, sam, [
        { _id: THE_KID, name: "The Kid", state: { lastWatched: at(1) }, type: "movie" },
    ]);
    setCachedLibrary(
        ACC,
        kidsLogin,
        labelLibrary(
            [{ _id: THE_KID, name: "The Kid", state: { lastWatched: at(300) }, type: "movie" }],
            "Kids"
        )
    );
    await wait(100);
    const rows = await buildNowPlaying(world({ sessions: [playingTheKid()] }), ACC, [
        sam,
        solo,
        alex,
    ]);
    assert.equal(rows.find((r) => r.user.id === sam.id)?.profileLabel, "Master Profile");
    clearCache(ACC, sam);
    clearCache(ACC, kidsLogin);
});

test("Now Playing leaves the name out rather than guess from history when no library has the title yet", async () => {
    // History's newest label is another profile's: naming it here would be wrong.
    const activity = [
        {
            accountId: ACC,
            createdAt: new Date(Date.now() - 5 * MIN),
            id: "a1",
            profileLabel: "Kids",
            userId: sam.id,
        },
    ];
    const rows = await buildNowPlaying(world({ activity, sessions: [playingTheKid()] }), ACC, [
        sam,
        solo,
        alex,
    ]);
    const card = rows.find((r) => r.user.id === sam.id);
    assert.ok(card, "the card shows");
    assert.equal(card.profileLabel, undefined);
});

test("Now Playing for a Stremio account with one profile is unchanged", async () => {
    setCachedLibrary(ACC, solo, [
        { _id: THE_KID, name: "The Kid", state: { lastWatched: at(1) }, type: "movie" },
    ]);
    await wait(100);
    const rows = await buildNowPlaying(world({ sessions: [playingTheKid(solo.id)] }), ACC, [
        sam,
        solo,
        alex,
    ]);
    const card = rows.find((r) => r.user.id === solo.id);
    assert.ok(card, "the card shows");
    assert.equal(card.profileLabel, undefined);
    clearCache(ACC, solo);
});

test("Continue Watching names the Stremio profile, and the main one only when there are others", async (t) => {
    const originalFetch = global.fetch;
    global.fetch = async () => ({ json: async () => ({}), ok: false, status: 404 });
    t.after(() => {
        global.fetch = originalFetch;
    });
    const { getContinueWatching } = require("../server/utils/continueWatching");
    const movie = (id, userId, itemId, minsAgo, profileLabel = null) => ({
        accountId: "acc-cw-names",
        id,
        itemId,
        itemName: itemId,
        poster: null,
        profileLabel,
        userId,
        watchedAt: new Date(Date.now() - minsAgo * MIN),
    });
    const halfway = (userId, itemId) => ({
        accountId: "acc-cw-names",
        id: `ws-${userId}-${itemId}`,
        itemId,
        lastPosition: 30 * MIN,
        totalDuration: 100 * MIN,
        userId,
        videoId: null,
    });
    const people = [sam, solo].map((u) => ({ ...u, accountId: "acc-cw-names" }));
    const profiles = PROFILES.map((p) => ({ ...p, accountId: "acc-cw-names" }));
    const prisma = world({
        movies: [
            movie("m1", sam.id, "tt0000001", 10, "Kids"),
            movie("m2", sam.id, "tt0000002", 20),
            movie("m3", solo.id, "tt0000003", 30),
        ],
        profiles,
        sessions: [
            halfway(sam.id, "tt0000001"),
            halfway(sam.id, "tt0000002"),
            halfway(solo.id, "tt0000003"),
        ],
        users: people,
    });
    const rows = await getContinueWatching(prisma, "acc-cw-names", 8);
    const label = (itemId) => rows.find((r) => r.showId === itemId)?.profileLabel;
    assert.equal(rows.length, 3);
    assert.equal(label("tt0000001"), "Kids");
    assert.equal(label("tt0000002"), "Master Profile");
    assert.equal(label("tt0000003"), undefined, "one profile alone stays as it was");
});

test("Activity names the main profile's plays when the account has other profiles, and leaves a one-profile account as it was", async () => {
    const day = new Date(Date.now() - 2 * 24 * 60 * MIN);
    const movie = (id, userId, itemId, profileLabel = null) => ({
        accountId: ACC,
        completed: true,
        durationSeconds: 600,
        id,
        itemId,
        itemName: itemId,
        poster: null,
        profileLabel,
        userId,
        watchedAt: day,
    });
    const m = await buildMetricsForAccount({
        accountId: ACC,
        decrypt: () => null,
        period: "all",
        prisma: world({
            movies: [
                movie("m1", sam.id, "tt0000001", "Kids"),
                movie("m2", sam.id, "tt0000002"),
                movie("m3", solo.id, "tt0000003"),
                movie("m4", alex.id, "tt0000004", "Main Profile"),
            ],
        }),
    });
    const label = (itemId) =>
        m.recentActivity.find((a) => a.item.id === itemId && !a.dateOnly)?.profileLabel;
    assert.equal(label("tt0000001"), "Kids");
    assert.equal(label("tt0000002"), "Master Profile");
    assert.equal(label("tt0000003"), null);
    assert.equal(label("tt0000004"), "Main Profile");
});
