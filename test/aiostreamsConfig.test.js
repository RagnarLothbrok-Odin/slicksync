const test = require("node:test");
const assert = require("node:assert/strict");
const {
    configAccountFrom,
    instanceBase,
    summarize,
    describeChanges,
} = require("../server/utils/aiostreamsConfig");

const UUID = "0f2b9c1e-5a6d-4e7f-8a9b-0c1d2e3f4a5b";

test("account: named in a picker address, or by the user name on the plain one", () => {
    assert.equal(configAccountFrom("https://aio.example.com/jellyfin/u/family", "Sam"), "family");
    assert.equal(
        configAccountFrom(`https://aio.example.com/jellyfin/${UUID}/c29tZWtleQ`, "Sam"),
        UUID
    );
    assert.equal(configAccountFrom("https://aio.example.com/jellyfin", `${UUID}/Sam`), UUID);
    assert.equal(configAccountFrom("https://aio.example.com/jellyfin", UUID), UUID);
    assert.equal(configAccountFrom("https://aio.example.com/jellyfin", ""), null);
});

test("instance: the address before /jellyfin", () => {
    assert.equal(
        instanceBase("https://aio.example.com/jellyfin/u/family"),
        "https://aio.example.com"
    );
    assert.equal(instanceBase("https://example.com/aio/jellyfin"), "https://example.com/aio");
});

test("changes: addons, services, keys and household users, in words; secrets never kept", () => {
    const before = summarize({
        encryptedPassword: "x",
        jellyfin: { personas: [{ id: "kid", name: "Kid" }] },
        presets: [
            { enabled: true, instanceId: "a", options: { name: "Torrentio" }, type: "torrentio" },
        ],
        services: [{ credentials: { apiKey: "old-secret-value-123" }, id: "realdebrid" }],
    });
    assert.equal(JSON.stringify(before).includes("old-secret-value-123"), false);
    const after = summarize({
        encryptedPassword: "y",
        jellyfin: {
            personas: [
                { id: "kid", name: "Kid" },
                { id: "sam", name: "Sam" },
            ],
        },
        presets: [
            { enabled: false, instanceId: "a", options: { name: "Torrentio" }, type: "torrentio" },
            { enabled: true, instanceId: "b", options: { name: "Comet" }, type: "comet" },
        ],
        services: [{ credentials: { apiKey: "new-secret-value-456" }, id: "realdebrid" }],
    });
    assert.deepEqual(describeChanges(before, after), [
        "added Comet",
        "turned off Torrentio",
        "changed the Real-Debrid key",
        "added profile Sam",
    ]);
});

test('changes: what changes on its own does not count, anything else is "other settings"', () => {
    const a = summarize({
        formatter: { id: "torrentio" },
        healthResults: { x: true },
        ip: "1.2.3.4",
        presets: [],
    });
    const b = summarize({
        formatter: { id: "torrentio" },
        healthResults: { x: false },
        ip: "5.6.7.8",
        presets: [],
    });
    assert.equal(a.hash, b.hash);
    const c = summarize({ formatter: { id: "gdrive" }, presets: [] });
    assert.deepEqual(describeChanges(a, c), ["changed other settings"]);
});

test('a change to the catalog order is named as one, not "other settings"', () => {
    const {
        summarize: summarizeLocal,
        describeChanges: describeChangesLocal,
    } = require("../server/utils/aiostreamsConfig");
    const base = {
        catalogModifications: [
            { id: "a.top", type: "movie" },
            { id: "b.slicksync-collections", type: "movie" },
        ],
        presets: [],
    };
    const moved = {
        ...base,
        catalogModifications: [base.catalogModifications[1], base.catalogModifications[0]],
    };
    assert.deepEqual(describeChangesLocal(summarizeLocal(base), summarizeLocal(moved)), [
        "changed the catalog order",
    ]);
    // A look kept before the order was summarised has nothing to compare against.
    const old = { ...summarizeLocal(base) };
    delete old.catalogOrder;
    assert.deepEqual(describeChangesLocal(old, summarizeLocal(moved)), ["changed other settings"]);
});

test("account: a personal address names a person, so only a typed configuration UUID counts", () => {
    const personal = "https://aio.example.com/jellyfin/p/k3j9x0q7ab";
    assert.equal(configAccountFrom(personal, "Sam"), null);
    assert.equal(configAccountFrom(`${personal}/`, "Sam"), null);
    assert.equal(configAccountFrom(personal, ""), null);
    assert.equal(configAccountFrom(personal, UUID), UUID);
    assert.equal(configAccountFrom(personal, `${UUID}/Sam`), UUID);
    assert.equal(configAccountFrom(personal, "family/Sam"), null);
    assert.equal(configAccountFrom("https://example.com/aio/jellyfin/p/k3j9x0q7ab", "Sam"), null);
    assert.equal(instanceBase(personal), "https://aio.example.com");
});

test("changes: keeping a household user separate, stopping, and a new address are named", () => {
    const persona = (extra) =>
        summarize({
            jellyfin: {
                personas: [
                    { id: "mia", name: "Mia", ...extra },
                    { id: "leo", name: "Leo" },
                ],
            },
        });
    const plain = persona({});
    const apart = persona({ address: "k3j9x0q7ab", hidden: true });
    const renewed = persona({ address: "zz11yy22xx", hidden: true });
    assert.equal(
        JSON.stringify(apart).includes("k3j9x0q7ab"),
        false,
        "the address itself is not kept"
    );
    assert.deepEqual(describeChanges(plain, apart), ["kept profile Mia separate"]);
    assert.deepEqual(describeChanges(apart, plain), ["stopped keeping profile Mia separate"]);
    assert.deepEqual(describeChanges(apart, renewed), ["gave profile Mia a new sign-in address"]);
    const old = { ...plain };
    delete old.apart;
    assert.deepEqual(describeChanges(old, apart), ["changed other settings"]);
});

test("a pass that is still running is not started a second time on top of itself", async () => {
    const { onePassAtATime } = require("../server/utils/aiostreamsConfig");
    let runs = 0;
    let release;
    const slow = () => {
        runs++;
        return new Promise((resolve) => {
            release = resolve;
        });
    };
    const first = onePassAtATime(slow);
    assert.equal(await onePassAtATime(slow), false);
    assert.equal(runs, 1);
    release();
    assert.equal(await first, true);
    // The turn is given back, also when a pass throws.
    await assert.rejects(
        onePassAtATime(async () => {
            throw new Error("boom");
        }),
        /boom/
    );
    assert.equal(await onePassAtATime(async () => undefined), true);
});

test("AIOStreams renaming stremio_nntp to nntp is not an outside change; services are named as AIOStreams names them", () => {
    const {
        summarize: summarizeConfig,
        describeChanges: describeConfigChanges,
        isSameVersion,
    } = require("../server/utils/aiostreamsConfig");
    const was = {
        presets: [
            {
                enabled: true,
                instanceId: "a1",
                options: { name: "Newznab", services: ["stremio_nntp"] },
                type: "newznab",
            },
        ],
        services: [
            { credentials: { servers: "news.example" }, enabled: true, id: "stremio_nntp" },
            { credentials: { apiKey: "k" }, enabled: true, id: "torbox" },
        ],
    };
    // What AIOStreams reads back after its migration: the id rewritten everywhere but the credentials.
    const now = JSON.parse(JSON.stringify(was).replace(/\bstremio_nntp\b/g, "nntp"));
    assert.equal(isSameVersion(summarizeConfig(was).hash, now), true);
    assert.deepEqual(describeConfigChanges(summarizeConfig(was), summarizeConfig(now)), [
        "changed other settings",
    ]);
    // A real change on top of the rename still counts.
    const turnedOff = JSON.parse(JSON.stringify(now));
    turnedOff.services[0].enabled = false;
    assert.equal(isSameVersion(summarizeConfig(was).hash, turnedOff), false);
    assert.deepEqual(describeConfigChanges(summarizeConfig(was), summarizeConfig(turnedOff)), [
        "turned off NNTP",
    ]);
    // New services carry AIOStreams' own names, never a raw id.
    const added = {
        ...now,
        services: [...now.services, { credentials: {}, enabled: true, id: "qbittorrent" }],
    };
    assert.deepEqual(describeConfigChanges(summarizeConfig(now), summarizeConfig(added)), [
        "added qBittorrent",
    ]);
});
