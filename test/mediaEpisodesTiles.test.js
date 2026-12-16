// The details window's episode tiles: the episode list carries each episode's
// picture and summary, the show's usual length and where someone here stopped
// partway through; each episode's own length comes from TMDb only with a key.
// Made-up show id, titles and key.
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const makeUsersRouter = require("../server/routes/users");

const SHOW = "tt0000123";
const MIN = 60 * 1000;
const realFetch = globalThis.fetch;

const meta = {
    meta: {
        id: SHOW,
        name: "Made-up Show",
        runtime: "41 min",
        type: "series",
        videos: [
            {
                episode: 1,
                id: `${SHOW}:0:1`,
                released: "2026-09-01T00:00:00.000Z",
                season: 0,
                title: "A special",
            },
            ...[1, 2, 3, 4, 5].map((n) => ({
                episode: n,
                id: `${SHOW}:3:${n}`,
                overview: `What happens in episode ${n}.`,
                released: `2026-10-0${n}T00:00:00.000Z`,
                season: 3,
                thumbnail: `https://pictures.example/${n}.jpg`,
                title: `Episode title ${n}`,
            })),
        ],
    },
};

function stubFetch(t, answer) {
    const seen = [];
    globalThis.fetch = async (url) => {
        seen.push(String(url));
        return answer(String(url));
    };
    t.after(() => {
        globalThis.fetch = realFetch;
    });
    return seen;
}
const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, status });

async function serve(t, { sync = {}, sessions = [] } = {}) {
    const prisma = {
        appAccount: {
            findFirst: async () => ({ sync: JSON.stringify(sync) }),
            findUnique: async () => ({ sync: JSON.stringify(sync) }),
        },
        episodeWatchHistory: {
            findMany: async () => [
                { episode: 1, season: 3 },
                { episode: 2, season: 3 },
            ],
        },
        watchSession: { findMany: async () => sessions },
    };
    const app = express();
    const pass = (v) => v;
    app.use(
        "/api/users",
        makeUsersRouter({ decrypt: pass, encrypt: pass, getAccountId: () => "acc-1", prisma })
    );
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    t.after(
        () =>
            new Promise((done) => {
                server.closeAllConnections?.();
                server.close(done);
            })
    );
    const base = `http://127.0.0.1:${server.address().port}/api/users`;
    return async (path) => {
        const r = await realFetch(base + path);
        return { body: await r.json(), status: r.status };
    };
}

test("the episode list brings pictures, summaries, the usual length and the resume spot", async (t) => {
    stubFetch(t, (url) => (url.includes("/meta/series/") ? json(meta) : json({}, 404)));
    const get = await serve(t, {
        sessions: [
            // Newest first: episode 2 is watched already, so episode 4 is the spot.
            { lastPosition: 10 * MIN, totalDuration: 41 * MIN, videoId: `${SHOW}:3:2` },
            { lastPosition: 23 * MIN, totalDuration: 41 * MIN, videoId: `${SHOW}:3:4` },
        ],
    });
    const { status, body } = await get(`/media-episodes?itemId=${SHOW}`);
    assert.equal(status, 200);
    assert.equal(body.runtime, 41);
    assert.deepEqual(
        body.seasons.map((s) => s.season),
        [3],
        "specials stay out"
    );
    const e1 = body.seasons[0].episodes[0];
    assert.equal(e1.thumbnail, "https://pictures.example/1.jpg");
    assert.equal(e1.overview, "What happens in episode 1.");
    assert.equal(e1.watched, true);
    assert.deepEqual(body.resume, {
        episode: 4,
        progressPercent: 56,
        remainingMinutes: 18,
        season: 3,
    });
});

test("no resume spot when nobody stopped partway, or only near the end", async (t) => {
    stubFetch(t, (url) => (url.includes("/meta/series/") ? json(meta) : json({}, 404)));
    const get = await serve(t, {
        sessions: [{ lastPosition: 40 * MIN, totalDuration: 41 * MIN, videoId: `${SHOW}:3:4` }],
    });
    const { body } = await get(`/media-episodes?itemId=${SHOW}`);
    assert.equal(body.resume, null);
});

test("each episode's own length needs a TMDb key, and comes from TMDb's season", async (t) => {
    const prevEnv = process.env.TMDB_API_KEY;
    delete process.env.TMDB_API_KEY;
    t.after(() => {
        if (prevEnv === undefined) {
            delete process.env.TMDB_API_KEY;
        } else {
            process.env.TMDB_API_KEY = prevEnv;
        }
    });

    const seen = stubFetch(t, (url) => {
        if (url.includes("/find/")) {
            return json({ tv_results: [{ id: 777 }] });
        }
        if (url.includes("/tv/777/season/3")) {
            return json({
                episodes: [
                    { episode_number: 1, runtime: 43 },
                    { episode_number: 2, runtime: 0 },
                    { episode_number: 3, runtime: 39 },
                ],
            });
        }
        return json({}, 404);
    });
    const without = await (await serve(t))(`/media-episodes/lengths?itemId=${SHOW}&season=3`);
    assert.deepEqual(without.body, { lengths: {} });
    assert.equal(seen.length, 0, "no TMDb call without a key");

    const withKey = await (await serve(t, { sync: { tmdbApiKey: "made-up-key" } }))(
        `/media-episodes/lengths?itemId=${SHOW}&season=3`
    );
    assert.deepEqual(withKey.body, { lengths: { 1: 43, 3: 39 } });

    const bad = await (await serve(t))("/media-episodes/lengths?itemId=nope&season=3");
    assert.equal(bad.status, 400);
});
