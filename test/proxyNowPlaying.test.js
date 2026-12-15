const test = require("node:test");
const assert = require("node:assert/strict");
const { mergeProxyNowPlaying } = require("../server/utils/proxyNowPlaying");

function makeProxyRow(overrides = {}) {
    return {
        aiostreamsUser: "alice",
        displayName: "The Rock (1996)",
        filename: "The.Rock.1996.mkv",
        id: "proxy-1",
        lastSeenAt: new Date("2026-07-15T20:05:00Z"),
        posterUrl: null,
        startTime: new Date("2026-07-15T20:00:00Z"),
        // The freeze basis for elapsedSeconds - the last poll cycle that
        // reconfirmed this connection with AIOStreams, which is updatedAt rather
        // than lastSeenAt (see the long comment in proxyNowPlaying.js). Omitting
        // it made every fixture blow up on `undefined.getTime()`, because the
        // code has required it since it started freezing elapsed time on poll
        // confirmation instead of request cadence.
        updatedAt: new Date("2026-07-15T20:05:00Z"),
        url: "https://example.com/stream",
        ...overrides,
    };
}

test("mergeProxyNowPlaying: a stale/unrelated active proxy row does not suppress a different-title native entry for the same user (usenet regression)", async () => {
    // This is the exact bug reported: a user streaming a usenet-sourced show
    // (never routed through AIOStreams' proxy) had their legitimate native
    // Now Playing entry silently dropped whenever ANY active proxy row -
    // even a stale/unrelated debrid one - was attributed to them.
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const nativeChernobylEntry = {
        item: { id: "tt123", name: "Chernobyl", type: "series" },
        user: { id: "user-1", username: "alice" },
        videoId: "tt123:1:1",
    };
    const fakePrisma = {
        proxyStreamSession: {
            findMany: async () => [makeProxyRow()], // active proxy row for an unrelated title
        },
    };

    const result = await mergeProxyNowPlaying(fakePrisma, "acct-1", users, [nativeChernobylEntry]);

    const titles = result.map((r) => r.item.name);
    assert.ok(titles.includes("The Rock (1996)"), "proxy-derived entry should be present");
    assert.ok(
        titles.includes("Chernobyl"),
        "unrelated native entry must survive - this is the usenet fix"
    );
});

test("mergeProxyNowPlaying: a matching-title proxy row supersedes the native entry, borrowing its richer metadata", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const nativeEntry = {
        item: { id: "tt999", name: "The Rock", poster: "https://posters/rock.jpg", type: "movie" },
        user: { id: "user-1", username: "alice" },
        videoId: null,
    };
    const fakePrisma = {
        proxyStreamSession: {
            findMany: async () => [makeProxyRow()], // displayName "The Rock (1996)" title-matches "The Rock"
        },
    };

    const result = await mergeProxyNowPlaying(fakePrisma, "acct-1", users, [nativeEntry]);

    assert.equal(result.length, 1, "should be a single merged entry, not a duplicate");
    assert.equal(result[0].source, "aiostreams-proxy");
    assert.equal(
        result[0].item.id,
        "tt999",
        "should borrow the richer native item metadata, not the bare proxy one"
    );
});

test("mergeProxyNowPlaying: returns the native list unchanged when there are no proxy sessions at all", async () => {
    const nativeEntry = { item: { name: "Anything" }, user: { id: "user-1", username: "alice" } };
    const fakePrisma = { proxyStreamSession: { findMany: async () => [] } };
    const result = await mergeProxyNowPlaying(
        fakePrisma,
        "acct-1",
        [{ id: "user-1", username: "alice" }],
        [nativeEntry]
    );
    assert.deepEqual(result, [nativeEntry]);
});

test("mergeProxyNowPlaying: falls back to the native list if the proxy session query fails", async () => {
    const nativeEntry = { item: { name: "Anything" }, user: { id: "user-1", username: "alice" } };
    const fakePrisma = {
        proxyStreamSession: {
            findMany: async () => {
                throw new Error("db down");
            },
        },
    };
    const result = await mergeProxyNowPlaying(
        fakePrisma,
        "acct-1",
        [{ id: "user-1", username: "alice" }],
        [nativeEntry]
    );
    assert.deepEqual(result, [nativeEntry]);
});

// The proxy is authoritative for content it carries; native is the only truth
// for content it doesn't (e.g. usenet via newznab, which bypasses the proxy).

// findMany is called twice: first for active sessions, then for recently-closed.
function makeSplitPrisma(active, recentlyClosed) {
    let call = 0;
    return {
        proxyStreamSession: {
            findMany: async () => (call++ === 0 ? active : recentlyClosed),
        },
    };
}

test("mergeProxyNowPlaying: suppresses the stale native echo of a stream the proxy just finished (no post-exit lingering)", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    // Native still thinks this is playing - its freshness window holds a session
    // "active" ~15min after the provider's stop checkpoint.
    const staleNative = {
        item: { id: "tt1", name: "The Rock" },
        user: { id: "user-1", username: "alice" },
    };
    const closedProxyRow = { ...makeProxyRow(), endTime: new Date(), isActive: false };
    const prisma = makeSplitPrisma([], [closedProxyRow]);

    const result = await mergeProxyNowPlaying(prisma, "acct-1", users, [staleNative]);

    assert.equal(
        result.length,
        0,
        "the proxy knows this stream ended, so the native echo must be dropped"
    );
});

test("mergeProxyNowPlaying: keeps a native entry the proxy never carried (usenet via newznab)", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    // Usenet bypasses the proxy entirely - native is the only signal for it.
    const usenetNative = {
        item: { id: "tt9", name: "Eastbound & Down" },
        user: { id: "user-1", username: "alice" },
    };
    // An unrelated debrid stream the proxy recently finished must not blank it out.
    const closedProxyRow = { ...makeProxyRow(), endTime: new Date(), isActive: false };
    const prisma = makeSplitPrisma([], [closedProxyRow]);

    const result = await mergeProxyNowPlaying(prisma, "acct-1", users, [usenetNative]);

    assert.equal(result.length, 1);
    assert.equal(result[0].item.name, "Eastbound & Down");
});

// --- a live row is only shown while the monitor is still confirming it ------

test("mergeProxyNowPlaying: a live row the monitor has stopped confirming is not shown as playing (the day-old card)", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    // What the database still says days after polling broke: one row, active.
    const stuck = makeProxyRow({
        displayName: "Hercules (1997)",
        filename: "Hercules.1997.mkv",
        isActive: true,
    });
    const native = {
        item: { id: "tt15325794", name: "Fall 2", type: "movie" },
        user: { id: "user-1", username: "alice" },
    };

    const shown = await mergeProxyNowPlaying(
        makeSplitPrisma([stuck], []),
        "acct-1",
        users,
        [native],
        { isConfirming: () => true }
    );
    assert.deepEqual(shown.map((r) => r.item.name).sort(), ["Fall 2", "Hercules (1997)"]);

    const hidden = await mergeProxyNowPlaying(
        makeSplitPrisma([stuck], []),
        "acct-1",
        users,
        [native],
        { isConfirming: () => false }
    );
    assert.deepEqual(
        hidden.map((r) => r.item.name),
        ["Fall 2"],
        "only what is really playing is left"
    );
});

test("mergeProxyNowPlaying: a stream the proxy saw end still clears its native echo while the monitor is not confirming", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const staleNative = {
        item: { id: "tt1", name: "The Rock" },
        user: { id: "user-1", username: "alice" },
    };
    const closedProxyRow = { ...makeProxyRow(), endTime: new Date(), isActive: false };
    const result = await mergeProxyNowPlaying(
        makeSplitPrisma([], [closedProxyRow]),
        "acct-1",
        users,
        [staleNative],
        { isConfirming: () => false }
    );
    assert.equal(result.length, 0);
});

// --- a sequel is not its original -------------------------------------------

test("mergeProxyNowPlaying: a sequel being streamed does not take the name and poster of the original still open in the library", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const sequel = makeProxyRow({ displayName: "Fall 2 (2025)", filename: "Fall.2.2025.mkv" });
    const original = {
        item: { id: "tt15325794", name: "Fall", poster: "https://posters/fall.jpg", type: "movie" },
        user: { id: "user-1", username: "alice" },
        videoId: null,
    };
    const result = await mergeProxyNowPlaying(
        makeSplitPrisma([sequel], []),
        "acct-1",
        users,
        [original],
        { isConfirming: () => true }
    );
    const proxyCard = result.find((r) => r.source === "aiostreams-proxy");
    assert.ok(proxyCard, "the stream has its own card");
    assert.equal(proxyCard.item.name, "Fall 2 (2025)");
    assert.notEqual(proxyCard.item.poster, "https://posters/fall.jpg");
    assert.ok(
        result.some((r) => r.item.name === "Fall"),
        "the original is not hidden by it"
    );
});

test("mergeProxyNowPlaying: ids decide over names - a matched stream never borrows a different title that shares its name", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const remake = makeProxyRow({
        displayName: "It (2017)",
        filename: "It.2017.mkv",
        metadataItemId: "tt1396484",
        metadataName: "It",
    });
    const older = {
        item: { id: "tt0099864", name: "It", type: "series" },
        user: { id: "user-1", username: "alice" },
        videoId: null,
    };
    const result = await mergeProxyNowPlaying(
        makeSplitPrisma([remake], []),
        "acct-1",
        users,
        [older],
        { isConfirming: () => true }
    );
    assert.equal(result.length, 2);
    assert.notEqual(result.find((r) => r.source === "aiostreams-proxy").item.id, "tt0099864");
});

test("mergeProxyNowPlaying: a matched show streamed on its own says which episode, read from the stream name", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const show = makeProxyRow({
        displayName: "Dexter  Vzkříšení S02E06 Panický záchvat",
        filename: "Dexter.Vzkriseni.S02E06.mkv",
        metadataItemId: "tt33043892",
        metadataItemType: "series",
        metadataName: "Dexter: Resurrection",
    });
    const card = (
        await mergeProxyNowPlaying(makeSplitPrisma([show], []), "acct-1", users, [], {
            isConfirming: () => true,
        })
    ).find((r) => r.source === "aiostreams-proxy");
    assert.equal(card.item.name, "Dexter: Resurrection");
    assert.equal(card.item.season, 2);
    assert.equal(card.item.episode, 6);
});

test("mergeProxyNowPlaying: films, unmatched streams and names without SxxExx get no episode", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const cases = [
        makeProxyRow({
            displayName: "Neségry (2026)",
            metadataItemId: "tt14413964",
            metadataItemType: "movie",
            metadataName: "Steps",
        }),
        makeProxyRow({ displayName: "Dexter  Vzkříšení S02E06 Panický záchvat" }),
        makeProxyRow({
            displayName: "Dexter  Vzkříšení",
            metadataItemId: "tt33043892",
            metadataItemType: "series",
            metadataName: "Dexter: Resurrection",
        }),
    ];
    for (const row of cases) {
        const card = (
            await mergeProxyNowPlaying(makeSplitPrisma([row], []), "acct-1", users, [], {
                isConfirming: () => true,
            })
        ).find((r) => r.source === "aiostreams-proxy");
        assert.equal(card.item.season, null, row.displayName);
        assert.equal(card.item.episode, null, row.displayName);
    }
});

// --- when a live row was last reconfirmed (the cards' freshness line) --------

test("mergeProxyNowPlaying: a proxy row says when the poll last reconfirmed it, apart from request cadence", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const reconfirmed = new Date("2026-07-15T20:09:30Z");
    // lastSeenAt froze minutes before (a fast debrid stream); the poll kept confirming.
    const row = makeProxyRow({
        isActive: true,
        lastSeenAt: new Date("2026-07-15T20:01:00Z"),
        updatedAt: reconfirmed,
    });
    const result = await mergeProxyNowPlaying(makeSplitPrisma([row], []), "acct-1", users, [], {
        isConfirming: () => true,
    });
    const card = result.find((r) => r.source === "aiostreams-proxy");
    assert.equal(card.reportedAtTimestamp, reconfirmed.getTime());
});

test("jellyfinLive: a viewing carries the pass that saw it and whether the player said paused", () => {
    const live = require("../server/utils/jellyfinLive");
    const before = Date.now();
    live.recordLive("fresh-user", [
        {
            durationMs: 9000,
            itemId: "tt1",
            itemName: "X",
            itemType: "movie",
            paused: true,
            positionMs: 1000,
            videoId: "tt1",
        },
    ]);
    const [v] = live.liveViewings(["fresh-user"]);
    assert.ok(v.observedAt >= before && v.observedAt <= Date.now());
    assert.equal(v.paused, true);
    live.forgetUser("fresh-user");
});

// --- a stream whose only name is an opaque id --------------------------------

const { isOpaqueStreamName, TITLE_PENDING_NAME } = require("../server/utils/proxyTitle");

test("isOpaqueStreamName: ids are opaque, with or without a media extension", () => {
    assert.equal(isOpaqueStreamName("Qk3vN8rT2pLx9WcYb7HdZf4sGj1mAe5u"), true);
    assert.equal(isOpaqueStreamName("Qk3vN8rT2pLx9WcYb7HdZf4sGj1mAe5u.mkv"), true);
    assert.equal(isOpaqueStreamName("Qk3vN8rT2pLx9WcYb7HdZf4sGj1mAe5u.MP4"), true);
    assert.equal(isOpaqueStreamName("a1b2c3d4_e5f6-a7b8c9d0e1f2"), true);
    assert.equal(isOpaqueStreamName("0123456789abcdef0123456789abcdef"), true); // hex hash
    assert.equal(isOpaqueStreamName("abcdefabcdefabcdefabcdef"), true); // hex, no digit
    assert.equal(isOpaqueStreamName(""), true);
    assert.equal(isOpaqueStreamName(null), true);
});

test("isOpaqueStreamName: real titles and release names are not", () => {
    assert.equal(isOpaqueStreamName("Toy Story (1995)"), false);
    assert.equal(isOpaqueStreamName("Powder.1995.1080p.AMZN.WEB-DL"), false);
    assert.equal(isOpaqueStreamName("Powder.1995.1080p.AMZN.WEB-DL.mkv"), false);
    assert.equal(isOpaqueStreamName("Chernobyl"), false);
    assert.equal(isOpaqueStreamName("Supercalifragilisticexpialidocious"), false); // long single word, no digit
    assert.equal(isOpaqueStreamName("Se7en"), false);
    assert.equal(isOpaqueStreamName("The Rock (1996)"), false);
});

const opaqueRow = (overrides = {}) =>
    makeProxyRow({
        displayName: "Qk3vN8rT2pLx9WcYb7HdZf4sGj1mAe5u",
        filename: "Qk3vN8rT2pLx9WcYb7HdZf4sGj1mAe5u.mkv",
        isActive: true,
        metadataItemId: null,
        metadataName: null,
        startTime: new Date("2026-07-15T20:00:00Z"),
        ...overrides,
    });
const opaqueUsers = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
const mergeOpaque = (natives) =>
    mergeProxyNowPlaying(makeSplitPrisma([opaqueRow()], []), "acct-1", opaqueUsers, natives, {
        isConfirming: () => true,
    });

test("mergeProxyNowPlaying: an opaque stream borrows the one native session that began after it opened", async () => {
    const fresh = {
        item: {
            episode: 2,
            id: "tt777:1:2",
            name: "Some Show",
            poster: "https://posters/show.jpg",
            season: 1,
            type: "series",
        },
        lastPosition: 120_000,
        totalDuration: 2_700_000,
        user: { id: "user-1", username: "alice" },
        videoId: "tt777:1:2",
        watchedAtTimestamp: new Date("2026-07-15T20:00:30Z").getTime(),
    };
    const result = await mergeOpaque([fresh]);
    assert.equal(result.length, 1, "one card, not the proxy card plus the native one");
    assert.equal(result[0].source, "aiostreams-proxy");
    assert.equal(result[0].item.name, "Some Show");
    assert.equal(result[0].item.poster, "https://posters/show.jpg");
    assert.equal(result[0].item.episode, 2);
    assert.equal(result[0].lastPosition, 120_000);
    assert.notEqual(result[0].item.titlePending, true);
});

test("mergeProxyNowPlaying: an opaque stream does not borrow a session from before it (the film they just finished)", async () => {
    const earlier = {
        item: {
            id: "tt1",
            name: "Finished Film",
            poster: "https://posters/film.jpg",
            type: "movie",
        },
        reportedAtTimestamp: new Date("2026-07-15T19:30:00Z").getTime(),
        user: { id: "user-1", username: "alice" },
        videoId: null,
        watchedAtTimestamp: new Date("2026-07-15T18:00:00Z").getTime(),
    };
    const result = await mergeOpaque([earlier]);
    const card = result.find((r) => r.source === "aiostreams-proxy");
    assert.equal(card.item.name, TITLE_PENDING_NAME);
    assert.equal(card.item.titlePending, true);
    assert.equal(card.item.poster, null);
    assert.ok(
        !JSON.stringify(card).includes("Qk3vN8rT2pLx9WcYb7HdZf4sGj1mAe5u"),
        "the id appears nowhere on the card"
    );
    assert.ok(
        result.some((r) => r.item.name === "Finished Film"),
        "their other session is left alone"
    );
});

test("mergeProxyNowPlaying: an opaque stream does not borrow a finished session even if it was written after it opened", async () => {
    const done = {
        item: { id: "tt2", name: "Just Ended", type: "movie" },
        lastPosition: 7_100_000,
        reportedAtTimestamp: new Date("2026-07-15T20:01:00Z").getTime(),
        totalDuration: 7_200_000,
        user: { id: "user-1", username: "alice" },
        videoId: null,
        watchedAtTimestamp: new Date("2026-07-15T19:00:00Z").getTime(),
    };
    const card = (await mergeOpaque([done])).find((r) => r.source === "aiostreams-proxy");
    assert.equal(card.item.titlePending, true);
});

test("mergeProxyNowPlaying: an opaque stream with two candidate native sessions is not guessed", async () => {
    const at = new Date("2026-07-15T20:00:10Z").getTime();
    const a = {
        item: { id: "tt3", name: "First" },
        user: { id: "user-1", username: "alice" },
        videoId: null,
        watchedAtTimestamp: at,
    };
    const b = {
        item: { id: "tt4", name: "Second" },
        user: { id: "user-1", username: "alice" },
        videoId: null,
        watchedAtTimestamp: at,
    };
    const result = await mergeOpaque([a, b]);
    const card = result.find((r) => r.source === "aiostreams-proxy");
    assert.equal(card.item.name, TITLE_PENDING_NAME);
    assert.equal(result.length, 3, "both native entries stay");
});

test("mergeProxyNowPlaying: a session started within 2 minutes before the stream still counts as this viewing", async () => {
    const slightlyBefore = {
        item: { id: "tt5", name: "Close Enough" },
        user: { id: "user-1", username: "alice" },
        videoId: null,
        watchedAtTimestamp: new Date("2026-07-15T19:58:30Z").getTime(),
    };
    const card = (await mergeOpaque([slightlyBefore])).find((r) => r.source === "aiostreams-proxy");
    assert.equal(card.item.name, "Close Enough");
});

test("mergeProxyNowPlaying: an identifiable stream title is unchanged by the opaque rule", async () => {
    const unrelated = {
        item: { id: "tt6", name: "Unrelated", poster: "https://posters/u.jpg" },
        user: { id: "user-1", username: "alice" },
        videoId: null,
        watchedAtTimestamp: new Date("2026-07-15T20:00:30Z").getTime(),
    };
    const result = await mergeProxyNowPlaying(
        makeSplitPrisma([makeProxyRow({ isActive: true })], []),
        "acct-1",
        opaqueUsers,
        [unrelated],
        { isConfirming: () => true }
    );
    const card = result.find((r) => r.source === "aiostreams-proxy");
    assert.equal(card.item.name, "The Rock (1996)");
    assert.notEqual(card.item.titlePending, true);
    assert.ok(result.some((r) => r.item.name === "Unrelated"));
});

test("mergeProxyNowPlaying: the Stremio player events outrank an open proxy stream of the same title", async () => {
    const users = [{ email: "alice@example.com", id: "user-1", username: "alice" }];
    const stremioRow = {
        item: { id: "tt0117500", name: "The Rock", type: "movie", year: "1996" },
        lastPosition: 159_000,
        paused: true,
        source: "stremio",
        totalDuration: 1_395_000,
        user: { id: "user-1", username: "alice" },
        videoId: "tt0117500",
    };
    const open = {
        proxyStreamSession: {
            findMany: async ({ where }) =>
                where.isActive
                    ? [makeProxyRow({ metadataItemId: "tt0117500", metadataName: "The Rock" })]
                    : [],
        },
    };
    const playing = await mergeProxyNowPlaying(open, "acct-1", users, [stremioRow], {
        isConfirming: () => true,
    });
    assert.equal(playing.length, 1, "one card, not one each");
    assert.equal(playing[0].source, "stremio");
    assert.equal(playing[0].paused, true);
    assert.equal(playing[0].lastPosition, 159_000);

    // A pause long enough for the proxy to drop the connection doesn't take it off Now Playing either.
    const closed = {
        proxyStreamSession: {
            findMany: async ({ where }) =>
                where.isActive
                    ? []
                    : [
                          makeProxyRow({
                              isActive: false,
                              metadataItemId: "tt0117500",
                              metadataName: "The Rock",
                          }),
                      ],
        },
    };
    const afterClose = await mergeProxyNowPlaying(closed, "acct-1", users, [stremioRow], {
        isConfirming: () => true,
    });
    assert.deepEqual(
        afterClose.map((r) => r.source),
        ["stremio"]
    );
});
