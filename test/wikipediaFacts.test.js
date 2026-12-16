const test = require("node:test");
const assert = require("node:assert/strict");

// Made-up people and ids throughout.
const realFetch = global.fetch;
test.afterEach(() => {
    global.fetch = realFetch;
});

process.env.PERSON_FACTS_CACHE_FILE = ""; // never touch the real data folder

const fresh = () => {
    delete require.cache[require.resolve("../server/utils/wikipediaFacts")];
    return require("../server/utils/wikipediaFacts");
};

const row = (o = {}) => ({
    article: { value: "https://en.wikipedia.org/wiki/Jordan_Ellis" },
    birth: { value: "1994-03-12T00:00:00Z" },
    bprec: { value: "11" },
    countryLabel: { value: "Freedonia" },
    placeLabel: { value: "Springfield" },
    ...o,
});

// A fake Wikidata + Wikipedia; remembers every request.
function fakeWiki({
    bindings = [row()],
    extract = "Jordan Ellis is an actress. She began on stage.",
    type = "standard",
} = {}) {
    const calls = [];
    global.fetch = async (url, opts = {}) => {
        const u = new URL(url);
        calls.push({
            headers: opts.headers || {},
            host: u.host,
            path: u.pathname,
            query: u.searchParams.get("query"),
        });
        if (u.host === "query.wikidata.org") {
            return { json: async () => ({ results: { bindings } }), ok: true, status: 200 };
        }
        if (u.host === "en.wikipedia.org") {
            return { json: async () => ({ extract, type }), ok: true, status: 200 };
        }
        return { json: async () => ({}), ok: false, status: 404 };
    };
    return calls;
}

test("TMDb wins: a person TMDb has fully described is never looked up", async () => {
    const { enrichFacts } = fresh();
    const calls = fakeWiki();
    const facts = {
        bio: "TMDb bio.",
        birthday: "1990-01-01",
        placeOfBirth: "Town, Region, Freedonia",
    };
    const out = await enrichFacts({ facts, imdbId: "nm0000001", tmdbId: 11 });
    assert.equal(calls.length, 0);
    assert.deepEqual(out, { facts, factsFilled: [], factsFrom: null });
});

test("what TMDb has is kept; only the missing parts are filled", async () => {
    const { enrichFacts } = fresh();
    fakeWiki();
    const out = await enrichFacts({
        facts: { bio: null, birthday: "1980-05-05", placeOfBirth: "Town, Region, Freedonia" },
        imdbId: "nm0000002",
        tmdbId: 12,
    });
    assert.equal(out.facts.birthday, "1980-05-05");
    assert.equal(out.facts.placeOfBirth, "Town, Region, Freedonia");
    assert.equal(out.facts.bio, "Jordan Ellis is an actress. She began on stage.");
    assert.equal(out.factsFrom, "wikipedia");
    assert.deepEqual(out.factsFilled, ["bio"]);
});

test("missing facts are filled: birthday, birthplace and bio", async () => {
    const { enrichFacts } = fresh();
    fakeWiki();
    const out = await enrichFacts({
        facts: { bio: null, birthday: null, placeOfBirth: null },
        imdbId: "nm0000003",
        tmdbId: 13,
    });
    assert.equal(out.facts.birthday, "1994-03-12");
    assert.equal(out.facts.placeOfBirth, "Springfield, Freedonia");
    assert.deepEqual(out.factsFilled, ["bio", "birthday", "birthplace"]);
});

test("a country-only birthplace is upgraded when Wikidata has a city, and kept when it has none", async () => {
    let { enrichFacts } = fresh();
    fakeWiki();
    let out = await enrichFacts({
        facts: { bio: "x", birthday: "1990-01-01", placeOfBirth: "Freedonia" },
        imdbId: "nm0000004",
        tmdbId: 14,
    });
    // TMDb has a birthday and bio, but the country-only place triggers the look-up.
    assert.equal(out.facts.placeOfBirth, "Springfield, Freedonia");
    assert.deepEqual(out.factsFilled, ["birthplace"]);

    ({ enrichFacts } = fresh());
    fakeWiki({
        bindings: [
            row({ countryLabel: { value: "Freedonia" }, placeLabel: { value: "Freedonia" } }),
        ],
    });
    out = await enrichFacts({
        facts: { bio: "x", birthday: "1990-01-01", placeOfBirth: "Freedonia" },
        imdbId: "nm0000005",
        tmdbId: 15,
    });
    assert.equal(out.facts.placeOfBirth, "Freedonia");
    assert.equal(out.factsFrom, null);
});

test("only a birthday known to the day is taken, and a death date fills too", () => {
    const { _test } = fresh();
    const read = _test.readBindings([
        {
            birth: { value: "1950-01-01T00:00:00Z" },
            bprec: { value: "9" },
            death: { value: "2020-02-03T00:00:00Z" },
            dprec: { value: "11" },
        },
    ]);
    assert.equal(read.birthday, null);
    assert.equal(read.deathday, "2020-02-03");
    const { fillFacts } = fresh();
    const { facts } = fillFacts(
        { bio: "x", birthday: "1950-06-07", deathday: null, placeOfBirth: null },
        { deathday: "2020-02-03" }
    );
    assert.equal(facts.deathday, "2020-02-03");
});

test("the Wikipedia summary goes through shortBiography", async () => {
    const { enrichFacts } = fresh();
    const { shortBiography } = require("../server/utils/personFacts");
    const extract =
        "Jordan Ellis (/ˈdʒɔːrdən/; born March 12, 1994) is an actress. She began on stage. A second line. A third line. A fourth line follows here.";
    fakeWiki({ extract });
    const out = await enrichFacts({ facts: {}, imdbId: "nm0000006", tmdbId: 16 });
    assert.equal(out.facts.bio, shortBiography(extract));
    assert.ok(!out.facts.bio.includes("born"));
});

test("the lookup goes by IMDb id, falls back to the TMDb id, and says who is asking", async () => {
    let { enrichFacts } = fresh();
    let calls = fakeWiki();
    await enrichFacts({ facts: {}, imdbId: "nm0000007", tmdbId: 17 });
    assert.match(calls[0].query, /wdt:P345 "nm0000007"/);
    assert.match(calls[0].headers["User-Agent"], /github\.com\/slicknsliding\/slicksync/);
    assert.ok(!/@/.test(calls[0].headers["User-Agent"]));
    assert.equal(calls[1].host, "en.wikipedia.org");
    assert.equal(calls[1].path, "/api/rest_v1/page/summary/Jordan_Ellis");

    ({ enrichFacts } = fresh());
    calls = fakeWiki();
    await enrichFacts({ facts: {}, imdbId: null, tmdbId: 18 });
    assert.match(calls[0].query, /wdt:P4985 "18"/);
});

test("an answer is remembered, a miss too: the second card makes no request", async () => {
    const { enrichFacts } = fresh();
    let calls = fakeWiki();
    const first = await enrichFacts({ facts: {}, imdbId: "nm0000009", tmdbId: 19 });
    const used = calls.length;
    assert.ok(used > 0);
    const second = await enrichFacts({ facts: {}, imdbId: "nm0000009", tmdbId: 19 });
    assert.equal(calls.length, used);
    assert.deepEqual(second, first);

    calls = fakeWiki({ bindings: [] });
    const miss = await enrichFacts({ facts: {}, imdbId: "nm0000010", tmdbId: 20 });
    assert.equal(miss.factsFrom, null);
    const again = await enrichFacts({ facts: {}, imdbId: "nm0000010", tmdbId: 20 });
    assert.equal(calls.length, 1);
    assert.equal(again.factsFrom, null);
});

test("a slow Wikidata is given up on at the time-box and the card stays as TMDb had it", async () => {
    const { enrichFacts } = fresh();
    global.fetch = (_url, opts) =>
        new Promise((_resolve, reject) => {
            opts.signal.addEventListener("abort", () => reject(new Error("aborted")));
        });
    const facts = { bio: null, birthday: null, placeOfBirth: "Freedonia" };
    const t0 = Date.now();
    const out = await enrichFacts({ facts, imdbId: "nm0000011", tmdbId: 21 }, { timeoutMs: 60 });
    assert.ok(Date.now() - t0 < 1000);
    assert.deepEqual(out, { facts, factsFilled: [], factsFrom: null });
});

test("a failing Wikidata returns the TMDb card, and a failure is not remembered as a miss for a month", async () => {
    const { enrichFacts, _test } = fresh();
    global.fetch = async () => {
        throw new Error("network down");
    };
    const facts = { bio: null, birthday: null, placeOfBirth: null };
    const out = await enrichFacts({ facts, imdbId: "nm0000012", tmdbId: 22 });
    assert.deepEqual(out, { facts, factsFilled: [], factsFrom: null });
    assert.equal(_test.cache.get("tmdb:22").failed, true);

    global.fetch = async () => ({ json: async () => ({}), ok: false, status: 429 });
    const limited = await enrichFacts({ facts, imdbId: "nm0000013", tmdbId: 23 });
    assert.equal(limited.factsFrom, null);

    // A summary that fails still leaves the dates and place.
    global.fetch = async (url) =>
        new URL(url).host === "query.wikidata.org"
            ? { json: async () => ({ results: { bindings: [row()] } }), ok: true, status: 200 }
            : { json: async () => ({}), ok: false, status: 500 };
    const partial = await enrichFacts({ facts, imdbId: "nm0000014", tmdbId: 24 });
    assert.equal(partial.facts.birthday, "1994-03-12");
    assert.equal(partial.facts.bio, null);
});

test("no ids means no lookup", async () => {
    const { enrichFacts } = fresh();
    const calls = fakeWiki();
    const out = await enrichFacts({ facts: {}, imdbId: null, tmdbId: null });
    assert.equal(calls.length, 0);
    assert.equal(out.factsFrom, null);
});
