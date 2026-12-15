// The "was streamed but not recorded" alert (server/utils/watchSyncMismatch.js)
// never fired from the day it was written: it asked episode history for an
// itemName field that model doesn't have (episodes are named by showName), the
// query threw, and the check gave up on every pass. The fake database here
// refuses any field the real schema lacks, so a misnamed field fails a test
// instead of a silent catch.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { checkWatchSyncMismatch } = require("../server/utils/watchSyncMismatch");

// Field names per model that both real schemas have (SQLite and Postgres - an
// instance runs on either; prisma/schema.prisma is generated from one of them
// at start-up and isn't in the repo).
const SCHEMAS = ["schema.sqlite.prisma", "schema.postgres.prisma"].map((file) =>
    fs.readFileSync(path.join(import.meta.dirname, "..", "prisma", file), "utf8")
);
function fieldsOf(model) {
    const sets = SCHEMAS.map((schema) => {
        const body = new RegExp(`^model ${model} \\{([\\s\\S]*?)^\\}`, "m").exec(schema);
        assert.ok(body, `model ${model} is in every schema`);
        return new Set(
            body[1]
                .split("\n")
                .map((l) => /^\s+([A-Za-z]\w*)\s/.exec(l)?.[1])
                .filter(Boolean)
        );
    });
    return new Set([...sets[0]].filter((f) => sets.every((s) => s.has(f))));
}

const NOW = Date.now();
const ago = (mins) => new Date(NOW - mins * 60_000);

function fakePrisma(data) {
    const problems = [];
    const notifications = [...(data.notifications || [])];
    const raised = [];
    function table(model, rows) {
        const fields = fieldsOf(model);
        return {
            findMany: async ({ where = {}, select } = {}) => {
                for (const key of Object.keys(select || {})) {
                    if (!fields.has(key)) {
                        problems.push(`${model}.${key} is not in the schema`);
                    }
                }
                return rows
                    .filter((r) =>
                        Object.entries(where).every(([k, v]) =>
                            v?.gte ? r[k] >= v.gte : r[k] === v
                        )
                    )
                    .map((r) =>
                        select
                            ? Object.fromEntries(Object.keys(select).map((k) => [k, r[k] ?? null]))
                            : r
                    );
            },
        };
    }
    const prisma = {
        episodeWatchHistory: table("EpisodeWatchHistory", data.episodes || []),
        movieWatchHistory: table("MovieWatchHistory", data.movies || []),
        notification: {
            deleteMany: async ({ where }) => {
                for (const id of where.id.in) {
                    notifications.splice(
                        notifications.findIndex((n) => n.id === id),
                        1
                    );
                }
            },
            findMany: async ({ where }) =>
                notifications.filter(
                    (n) => n.accountId === where.accountId && n.type === where.type
                ),
            upsert: async ({ where, create }) => {
                raised.push(create);
                const row = {
                    id: `n${notifications.length + 1}`,
                    ...create,
                    dedupeKey: where.accountId_dedupeKey.dedupeKey,
                };
                notifications.push(row);
                return row;
            },
        },
        proxyStreamSession: table("ProxyStreamSession", data.streams || []),
        watchSession: table("WatchSession", data.sessions || []),
    };
    return { notifications, prisma, problems, raised };
}

// A connection that carried data for an hour, ending `endedMinsAgo` ago.
const stream = (displayName, metadataItemId, endedMinsAgo = 60, metadataName = null) => ({
    accountId: "acc",
    displayName,
    lastSeenAt: ago(endedMinsAgo),
    metadataItemId,
    metadataName,
    requestCount: 4,
    startTime: ago(endedMinsAgo + 60),
});

test("every field the check reads exists in the schema", async () => {
    const db = fakePrisma({
        episodes: [
            { accountId: "acc", showId: "tt21952924:1:5", showName: "Phony", watchedAt: ago(30) },
        ],
        movies: [
            { accountId: "acc", itemId: "tt0116778", itemName: "Kingpin", watchedAt: ago(30) },
        ],
        sessions: [
            { accountId: "acc", itemId: "tt0116778", itemName: "Kingpin", startTime: ago(30) },
        ],
        streams: [stream("Carrie S01E05 PHYSICAL EDUCATION", "tt11540908")],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.deepEqual(db.problems, []);
});

test("a played show no connected account recorded raises one warning", async () => {
    const db = fakePrisma({
        streams: [
            stream("Carrie S01E05 PHYSICAL EDUCATION", "tt11540908"),
            stream("Carrie S01E06", "tt11540908", 40),
        ],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 1, "two episodes of one show are one warning");
    assert.equal(db.raised[0].type, "mismatch");
    assert.equal(
        db.raised[0].title,
        "Carrie was streamed but not recorded",
        "the show, not the file"
    );
    assert.equal(db.raised[0].body, "Add the sign-in it was watched on in Users.");
});

test("the alert names the matched title when the stream has one", async () => {
    const db = fakePrisma({
        streams: [
            stream("Avatar The Last Airbender S01E04 The Warriors of Kyoshi", "tt0417299", 60),
            stream(
                "Avatar The Last Airbender S01E05",
                "tt0417299",
                40,
                "Avatar: The Last Airbender"
            ),
        ],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 1);
    assert.equal(db.raised[0].title, "Avatar: The Last Airbender was streamed but not recorded");
});

test("an episode recorded under the show name counts as tracked", async () => {
    const db = fakePrisma({
        episodes: [
            { accountId: "acc", showId: "tt11540908:1:5", showName: "Carrie", watchedAt: ago(30) },
        ],
        streams: [stream("Carrie S01E05 PHYSICAL EDUCATION", "tt11540908")],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
});

test("a title saved under its id only still counts as tracked", async () => {
    const db = fakePrisma({
        movies: [
            { accountId: "acc", itemId: "tt35538033", itemName: "tt35538033", watchedAt: ago(30) },
        ],
        streams: [stream("Resident Evil (2026)", "tt35538033")],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
});

test("a film recorded with an apostrophe the stream left out counts as tracked", async () => {
    const db = fakePrisma({
        movies: [
            {
                accountId: "acc",
                itemId: "tt38515310",
                itemName: "A Dog’s Perfect Christmas",
                watchedAt: ago(30),
            },
        ],
        streams: [stream("A Dogs Perfect Christmas (2026)", null)],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
});

test("a stream that ended within the last half hour is left to settle", async () => {
    const db = fakePrisma({ streams: [stream("Carrie S01E05", "tt11540908", 10)] });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
});

test("another account's recording does not cover this one", async () => {
    const db = fakePrisma({
        episodes: [
            {
                accountId: "other",
                showId: "tt11540908:1:5",
                showName: "Carrie",
                watchedAt: ago(30),
            },
        ],
        streams: [stream("Carrie S01E05", "tt11540908")],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 1);
});

test("a standing warning is not raised again on the next pass", async () => {
    const db = fakePrisma({
        notifications: [
            { accountId: "acc", dedupeKey: "untracked-carrie", id: "n0", type: "mismatch" },
        ],
        streams: [stream("Carrie S01E05", "tt11540908")],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
    assert.equal(db.notifications.length, 1, "and it stays standing");
});

test("a warning goes away once the show is recorded", async () => {
    const db = fakePrisma({
        episodes: [
            { accountId: "acc", showId: "tt11540908:1:5", showName: "Carrie", watchedAt: ago(5) },
        ],
        notifications: [
            { accountId: "acc", dedupeKey: "untracked-carrie", id: "n0", type: "mismatch" },
        ],
        streams: [stream("Carrie S01E05", "tt11540908")],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.notifications.length, 0);
});

// A play shorter than history's own minimum never becomes history on any
// sign-in (5% of the runtime, or 5 minutes with none - AIOStreams gives none),
// so it is no sign of a missing sign-in. Real case Nov 2026: every alert on an
// AIOStreams sign-in was a 2-5 minute play.
const shortStream = (displayName, metadataItemId, startMinsAgo, mins) => ({
    accountId: "acc",
    displayName,
    lastSeenAt: ago(startMinsAgo - mins),
    metadataItemId,
    metadataName: null,
    requestCount: 4,
    startTime: ago(startMinsAgo),
});

test("a play of a few minutes raises nothing", async () => {
    const db = fakePrisma({ streams: [shortStream("Moana (2026)", "tt27419466", 120, 3)] });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
});

test("a player's back-to-back connections are one viewing, and a long one still warns", async () => {
    // Four 3-minute connections a minute apart: one 15-minute viewing.
    const db = fakePrisma({
        streams: [0, 4, 8, 12].map((m) => shortStream("Moana (2026)", "tt27419466", 120 - m, 3)),
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 1);
});

test("short plays hours apart are still short", async () => {
    const db = fakePrisma({
        streams: [
            shortStream("Moana (2026)", "tt27419466", 600, 3),
            shortStream("Moana (2026)", "tt27419466", 120, 4),
        ],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
});

// A stream named in another language matches neither the recorded name nor an
// id. Real case Dec 2026: "Dexter  Vzkříšení S02E06 Panický záchvat" streamed
// with no id while the Nuvio sign-in recorded Dexter: Resurrection S2E6 the
// minute the stream ended - and the bell said it was not recorded.
const czech = (endedMinsAgo = 60) =>
    stream("Dexter  Vzkříšení S02E06 Panický záchvat", null, endedMinsAgo);
const dexter = (episode, watchedAt) => ({
    accountId: "acc",
    episode,
    season: 2,
    showId: "tt33043892",
    showName: "Dexter: Resurrection",
    watchedAt,
});

test("the same episode recorded while it streamed counts as tracked, whatever the name", async () => {
    const db = fakePrisma({
        episodes: [dexter(6, ago(60))],
        notifications: [
            { accountId: "acc", dedupeKey: "untracked-dexter vzk en", id: "n0", type: "mismatch" },
        ],
        streams: [czech(60)],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
    assert.equal(db.notifications.length, 0, "the standing warning goes away");
});

test("another episode recorded at that time does not cover it", async () => {
    const db = fakePrisma({ episodes: [dexter(5, ago(60))], streams: [czech(60)] });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 1);
});

test("the same episode recorded on another day does not cover it", async () => {
    const db = fakePrisma({ episodes: [dexter(6, ago(2 * 24 * 60))], streams: [czech(60)] });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 1);
});

test("a warning cleared from the bell is not raised again", async () => {
    // Clear hides the row (dismissedAt) instead of deleting it - utils/bellState.js.
    const db = fakePrisma({
        notifications: [
            {
                accountId: "acc",
                dedupeKey: "untracked-carrie",
                dismissedAt: ago(5),
                id: "n0",
                type: "mismatch",
            },
        ],
        streams: [stream("Carrie S01E05", "tt11540908")],
    });
    await checkWatchSyncMismatch(db.prisma, "acc", []);
    assert.equal(db.raised.length, 0);
});
