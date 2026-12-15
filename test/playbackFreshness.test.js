// client/lib/playbackFreshness.ts: the "Live / Paused / Last seen" line under
// a Now Playing card.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

function load() {
    const clientDir = path.join(import.meta.dirname, "..", "client");
    let ts;
    try {
        ts = require(require.resolve("typescript", { paths: [clientDir] }));
    } catch {
        return null;
    }
    const source = fs.readFileSync(path.join(clientDir, "lib", "playbackFreshness.ts"), "utf8");
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    const mod = { exports: {} };
    new Function("module", "exports", outputText)(mod, mod.exports);
    return mod.exports;
}

const lib = load();
const NOW = 1_800_000_000_000;
const ago = (ms) => NOW - ms;
const opts = { skip: !lib };

test("a proxy stream reconfirmed seconds ago is live", opts, () => {
    const f = lib.playbackFreshness(
        { reportedAtTimestamp: ago(8000), source: "aiostreams-proxy" },
        NOW
    );
    assert.deepEqual(f, { live: true, pulse: true, state: "live", text: "Live · updated 8 s ago" });
});

test("live counts in minutes once past a minute, and just now when brand new", opts, () => {
    assert.equal(
        lib.playbackFreshness({ reportedAtTimestamp: ago(90_000), source: "jellyfin" }, NOW).text,
        "Live · updated 1 min ago"
    );
    assert.equal(
        lib.playbackFreshness({ reportedAtTimestamp: ago(1000), source: "jellyfin" }, NOW).text,
        "Live · updated just now"
    );
});

test("live ends at the window, and a frozen proxy row is never live", opts, () => {
    assert.equal(
        lib.playbackFreshness(
            { reportedAtTimestamp: ago(lib.LIVE_WINDOW_MS), source: "aiostreams-proxy" },
            NOW
        ).state,
        "live"
    );
    const late = lib.playbackFreshness(
        { reportedAtTimestamp: ago(lib.LIVE_WINDOW_MS + 1000), source: "aiostreams-proxy" },
        NOW
    );
    assert.equal(late.state, "seen");
    assert.equal(late.text, "Last seen 2 min ago");
    assert.equal(
        lib.playbackFreshness(
            { elapsedFrozen: true, reportedAtTimestamp: ago(5000), source: "aiostreams-proxy" },
            NOW
        ).state,
        "seen"
    );
});

test("a row from a player the app cannot hear from never claims live", opts, () => {
    for (const source of [undefined, "aiostreams"]) {
        const f = lib.playbackFreshness({ reportedAtTimestamp: ago(5000), source }, NOW);
        assert.equal(f.state, "seen");
        assert.equal(f.live, false);
        assert.equal(f.text, "Last seen just now");
    }
});

test("paused only when the player said so, whatever the source", opts, () => {
    assert.equal(
        lib.playbackFreshness(
            { paused: true, reportedAtTimestamp: ago(2 * 60_000 + 5000), source: "jellyfin" },
            NOW
        ).text,
        "Paused · 2 min ago"
    );
    assert.equal(
        lib.playbackFreshness({ paused: true, reportedAtTimestamp: ago(3 * 3_600_000) }, NOW).state,
        "paused"
    );
    assert.equal(
        lib.playbackFreshness(
            { paused: false, reportedAtTimestamp: ago(60_000), source: "jellyfin" },
            NOW
        ).state,
        "live"
    );
});

test("last seen counts in minutes, hours and days", opts, () => {
    const text = (ms) => lib.playbackFreshness({ reportedAtTimestamp: ago(ms) }, NOW).text;
    assert.equal(text(12 * 60_000), "Last seen 12 min ago");
    assert.equal(text(59 * 60_000), "Last seen 59 min ago");
    assert.equal(text(60 * 60_000), "Last seen 1 hr ago");
    assert.equal(text(25 * 3_600_000), "Last seen 1 day ago");
    assert.equal(text(72 * 3_600_000), "Last seen 3 days ago");
});

test("a time a little ahead of this clock reads as now, a far one is ignored", opts, () => {
    assert.equal(
        lib.playbackFreshness(
            { reportedAtTimestamp: NOW + 10_000, source: "aiostreams-proxy" },
            NOW
        ).text,
        "Live · updated just now"
    );
    assert.equal(
        lib.playbackFreshness(
            { reportedAtTimestamp: NOW + 10 * 60_000, source: "aiostreams-proxy" },
            NOW
        ),
        null
    );
});

test("missing or garbage times give no line", opts, () => {
    for (const reportedAtTimestamp of [
        undefined,
        null,
        0,
        -5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        "1700000000000",
    ]) {
        assert.equal(
            lib.playbackFreshness({ reportedAtTimestamp, source: "aiostreams-proxy" }, NOW),
            null
        );
    }
    assert.equal(lib.playbackFreshness(null, NOW), null);
    assert.equal(lib.playbackFreshness({ reportedAtTimestamp: ago(1000) }, Number.NaN), null);
});

// --- AIOStreams apps: a start with nothing heard since, and pauses ----------

const MIN = 60_000;
const apps = (over) => ({ source: "aiostreams", ...over });

test("an AIOStreams start reads Playing, its own state, with a beating dot", opts, () => {
    const f = lib.playbackFreshness(
        apps({ playingUntilTimestamp: NOW + 100 * MIN, reportedAtTimestamp: ago(4 * MIN) }),
        NOW
    );
    assert.deepEqual(f, {
        live: false,
        pulse: true,
        state: "playing-estimated",
        text: "Playing · started 4 min ago",
    });
    assert.equal(
        lib.playbackFreshness(
            apps({ playingUntilTimestamp: NOW + MIN, reportedAtTimestamp: ago(1000) }),
            NOW
        ).text,
        "Playing · started just now"
    );
});

test("Playing holds until the estimate passes, then Last seen with a grey dot", opts, () => {
    const at = ago(125 * MIN);
    assert.equal(
        lib.playbackFreshness(apps({ playingUntilTimestamp: NOW, reportedAtTimestamp: at }), NOW)
            .state,
        "playing-estimated"
    );
    const after = lib.playbackFreshness(
        apps({ playingUntilTimestamp: NOW - 1, reportedAtTimestamp: at }),
        NOW
    );
    assert.deepEqual(after, {
        live: false,
        pulse: false,
        state: "seen",
        text: "Last seen 2 hr ago",
    });
});

test("with no estimate from the server an AIOStreams row is just Last seen", opts, () => {
    assert.equal(
        lib.playbackFreshness(
            apps({ playingUntilTimestamp: undefined, reportedAtTimestamp: ago(MIN) }),
            NOW
        ).state,
        "seen"
    );
    assert.equal(
        lib.playbackFreshness(
            apps({ playingUntilTimestamp: Number.NaN, reportedAtTimestamp: ago(MIN) }),
            NOW
        ).state,
        "seen"
    );
});

test("a pause shows Paused, then a start after it is Playing again", opts, () => {
    const paused = lib.playbackFreshness(
        apps({ paused: true, reportedAtTimestamp: ago(19 * MIN) }),
        NOW
    );
    assert.deepEqual(paused, {
        live: false,
        pulse: false,
        state: "paused",
        text: "Paused · 19 min ago",
    });
    const resumed = lib.playbackFreshness(
        apps({ playingUntilTimestamp: NOW + 50 * MIN, reportedAtTimestamp: ago(MIN) }),
        NOW
    );
    assert.equal(resumed.state, "playing-estimated");
});

test("only a row from app events can be Playing; other sources ignore the estimate", opts, () => {
    assert.equal(
        lib.playbackFreshness(
            {
                paused: false,
                playingUntilTimestamp: NOW + MIN,
                reportedAtTimestamp: ago(MIN),
                source: "jellyfin",
            },
            NOW
        ).state,
        "live"
    );
    assert.equal(
        lib.playbackFreshness(
            { playingUntilTimestamp: NOW + MIN, reportedAtTimestamp: ago(MIN) },
            NOW
        ).state,
        "seen"
    );
});

test("a Stremio player row counts as playing until its runtime, and shows its pause", opts, () => {
    assert.equal(
        lib.playbackFreshness(
            { playingUntilTimestamp: NOW + MIN, reportedAtTimestamp: ago(MIN), source: "stremio" },
            NOW
        ).state,
        "playing-estimated"
    );
    assert.equal(
        lib.playbackFreshness(
            { paused: true, reportedAtTimestamp: ago(MIN), source: "stremio" },
            NOW
        ).state,
        "paused"
    );
    assert.equal(
        lib.playbackFreshness(
            { playingUntilTimestamp: ago(1), reportedAtTimestamp: ago(MIN), source: "stremio" },
            NOW
        ).state,
        "seen"
    );
});

test(
    "a row from Stremio saves is live while they are being read, and shows its pause",
    opts,
    () => {
        assert.equal(
            lib.playbackFreshness(
                { reportedAtTimestamp: ago(20 * 1000), source: "stremio-saves" },
                NOW
            ).state,
            "live"
        );
        assert.equal(
            lib.playbackFreshness(
                { paused: true, reportedAtTimestamp: ago(MIN), source: "stremio-saves" },
                NOW
            ).state,
            "paused"
        );
        assert.equal(
            lib.playbackFreshness(
                { reportedAtTimestamp: ago(5 * MIN), source: "stremio-saves" },
                NOW
            ).state,
            "seen"
        );
    }
);
