// "Remove from Continue Watching" in an AIOStreams app clears that video's
// resume point and nothing else: a film leaves Continue Watching, a show stays
// on the same episode from the start, and AIOStreams is not handed the
// position back - until a viewing of it starts afterwards.
const test = require("node:test");
const assert = require("node:assert/strict");
const { handlePush, buildPull, manifestBlock } = require("../server/utils/watchState");
const { clearedResumes } = require("../server/utils/continueWatching");

const T = new Date("2026-12-03T20:00:00Z").getTime();
const sec = (ms) => Math.floor(ms / 1000);

function fakePrisma({ sessions = [] } = {}) {
    const dismissals = [];
    const events = new Set();
    const matches = (row, where) =>
        Object.entries(where || {}).every(([k, v]) => {
            if (v && typeof v === "object" && !(v instanceof Date)) {
                if (Array.isArray(v.in)) {
                    return v.in.includes(row[k]);
                }
                if (v.lt) {
                    return row[k] < v.lt;
                }
                if (v.gt !== undefined) {
                    return row[k] > v.gt;
                }
                if ("not" in v) {
                    return row[k] !== v.not;
                }
                return true;
            }
            return row[k] === v;
        });
    return {
        appAccount: { findFirst: async () => null, findUnique: async () => null },
        dismissals,
        dismissedContinueWatching: { findMany: async () => [] },
        episodeWatchHistory: { findMany: async () => [] },
        movieWatchHistory: { findMany: async () => [] },
        resumeDismissal: {
            deleteMany: async ({ where }) => {
                for (let i = dismissals.length - 1; i >= 0; i--) {
                    const d = dismissals[i];
                    if (where.id ? where.id.in.includes(d.id) : matches(d, where)) {
                        dismissals.splice(i, 1);
                    }
                }
            },
            findMany: async ({ where }) => dismissals.filter((d) => matches(d, where)),
            upsert: async ({ where, create, update }) => {
                const k = where.accountId_userId_videoId;
                const found = dismissals.find(
                    (d) =>
                        d.accountId === k.accountId &&
                        d.userId === k.userId &&
                        d.videoId === k.videoId
                );
                if (found) {
                    Object.assign(found, update);
                } else {
                    dismissals.push({ id: `d${dismissals.length + 1}`, ...create });
                }
            },
        },
        watchSession: { findMany: async ({ where }) => sessions.filter((s) => matches(s, where)) },
        watchStateCursor: { deleteMany: async () => ({ count: 0 }) },
        watchStateEvent: {
            create: async ({ data }) => {
                if (events.has(data.eventId)) {
                    throw Object.assign(new Error("dup"), { code: "P2002" });
                }
                events.add(data.eventId);
            },
            deleteMany: async () => ({ count: 0 }),
        },
    };
}

const user = { accountId: "default", id: "u1", providerType: "stremio" };
const film = {
    accountId: "default",
    episode: null,
    itemId: "tt0111161",
    itemType: "movie",
    lastPosition: 40 * 60e3,
    season: null,
    startTime: new Date(T - 3600e3),
    totalDuration: 140 * 60e3,
    updatedAt: new Date(T - 1800e3),
    userId: "u1",
    videoId: null,
};
const episode = {
    accountId: "default",
    episode: 7,
    itemId: "tt0903747",
    itemType: "series",
    lastPosition: 20 * 60e3,
    season: 3,
    startTime: new Date(T - 7200e3),
    totalDuration: 47 * 60e3,
    updatedAt: new Date(T - 7000e3),
    userId: "u1",
    videoId: "tt0903747:3:7",
};

test("AIOStreams is asked for dismissals", () => {
    assert.ok(manifestBlock().push.events.includes("dismissed"));
});

test("a dismissed film is cleared: no resume point anywhere, nothing else written", async () => {
    const db = fakePrisma({ sessions: [film] });
    // Before: AIOStreams is handed the film's resume point.
    assert.deepEqual(
        (await buildPull(db, user, null)).items.map((i) => i.metaId),
        ["tt0111161"]
    );
    const status = await handlePush(db, user, "movie", "tt0111161", {
        at: sec(T),
        event: "dismissed",
        id: "e|tt0111161|dismissed|1",
        metaId: "tt0111161",
        scope: "movie",
        videoId: "tt0111161",
    });
    assert.equal(status, 200);
    assert.equal(db.dismissals.length, 1);
    assert.equal(db.dismissals[0].videoId, "tt0111161");
    const cleared = await clearedResumes(db, "default", [film]);
    assert.ok(cleared.has(film));
    const pull = await buildPull(db, user, null);
    assert.deepEqual(pull.items, []);
});

test("a dismissed episode is cleared for that episode only, matched by id or by its numbers", async () => {
    const db = fakePrisma({ sessions: [episode] });
    await handlePush(db, user, "series", "tt0903747:3:7", {
        at: sec(T),
        episode: 7,
        event: "dismissed",
        id: "e|tt0903747:3:7|dismissed|1",
        metaId: "tt0903747",
        scope: "episode",
        season: 3,
        videoId: "tt0903747:3:7",
    });
    assert.ok((await clearedResumes(db, "default", [episode])).has(episode));
    // Another episode of the same show keeps its resume point.
    const later = { ...episode, episode: 8, videoId: "tt0903747:3:8" };
    assert.equal((await clearedResumes(db, "default", [later])).size, 0);
    // The same episode keyed in another id space still matches by its numbers.
    const kitsuKeyed = { ...episode, videoId: "kitsu:1:7" };
    assert.ok((await clearedResumes(db, "default", [kitsuKeyed])).has(kitsuKeyed));
});

test("a viewing that starts after the dismissal brings the resume point back, and the dismissal is forgotten", async () => {
    const db = fakePrisma({ sessions: [film] });
    await handlePush(db, user, "movie", "tt0111161", {
        at: sec(T),
        event: "dismissed",
        id: "e|tt0111161|dismissed|2",
        metaId: "tt0111161",
        scope: "movie",
    });
    const resumed = { ...film, startTime: new Date(T + 600e3) };
    assert.equal((await clearedResumes(db, "default", [resumed])).size, 0);
    await new Promise((r) => setImmediate(r));
    assert.equal(db.dismissals.length, 0);
});

test("playing it again while the earlier viewing is still open brings it back too", async () => {
    // A viewing stays open for a while after it stops, so a film removed by
    // mistake and started again straight away carries on the same row: its
    // start time does not move, only its position does.
    const db = fakePrisma({ sessions: [film] });
    await handlePush(db, user, "movie", "tt0111161", {
        at: sec(T),
        event: "dismissed",
        id: "e|tt0111161|dismissed|5",
        metaId: "tt0111161",
        scope: "movie",
    });
    assert.equal(db.dismissals[0].position, film.lastPosition);
    // The row closing on its own (written again, same position) changes nothing.
    const closed = { ...film, updatedAt: new Date(T + 900e3) };
    assert.ok((await clearedResumes(db, "default", [closed])).has(closed));
    const replayed = { ...film, lastPosition: 3 * 60e3, updatedAt: new Date(T + 300e3) };
    assert.equal((await clearedResumes(db, "default", [replayed])).size, 0);
    await new Promise((r) => setImmediate(r));
    assert.equal(db.dismissals.length, 0);
});

test("a dismissal for someone else, or with no resume point held, clears nothing", async () => {
    const db = fakePrisma({ sessions: [film] });
    await handlePush(db, { ...user, id: "u2" }, "movie", "tt0111161", {
        at: sec(T),
        event: "dismissed",
        id: "e|tt0111161|dismissed|3",
        metaId: "tt0111161",
        scope: "movie",
    });
    assert.equal((await clearedResumes(db, "default", [film])).size, 0);
    assert.equal((await clearedResumes(db, "default", [{ ...film, lastPosition: 0 }])).size, 0);
});

test("a retried delivery of the same dismissal is applied once", async () => {
    const db = fakePrisma({ sessions: [film] });
    const ev = {
        at: sec(T),
        event: "dismissed",
        id: "e|tt0111161|dismissed|4",
        metaId: "tt0111161",
        scope: "movie",
    };
    assert.equal(await handlePush(db, user, "movie", "tt0111161", ev), 200);
    assert.equal(await handlePush(db, user, "movie", "tt0111161", ev), 200);
    assert.equal(db.dismissals.length, 1);
});
