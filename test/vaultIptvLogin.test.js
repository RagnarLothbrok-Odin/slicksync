// IPTV (Xtream) logins in the Vault: the check signs in to the server's own
// player_api and reads when the login runs out; a changed login reaches the
// AIOStreams setups that carry the old one exactly, and nothing else.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const config = require("../server/utils/config");
const { runCheck, xtreamBase } = require("../server/utils/vaultCheckers");
const { replaceIptvLogin, rotateIptvInAioConfigs } = require("../server/utils/aioServiceKeys");

const configuredType = config.INSTANCE_TYPE;

// A stand-in IPTV server on this machine (a household install may reach it).
function iptvServer(t, answer) {
    const seen = [];
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            seen.push(req.url);
            const { status = 200, body } = answer(new URL(req.url, "http://x"));
            res.writeHead(status, { "Content-Type": "application/json" });
            res.end(typeof body === "string" ? body : JSON.stringify(body));
        });
        server.listen(0, "127.0.0.1", () => {
            t.after(() => server.close());
            resolve({ seen, url: `http://127.0.0.1:${server.address().port}` });
        });
    });
}

function household(t) {
    config.INSTANCE_TYPE = "private";
    t.after(() => {
        config.INSTANCE_TYPE = configuredType;
    });
}

const accounts = (u) => {
    const user = u.searchParams.get("username");
    const pass = u.searchParams.get("password");
    if (u.pathname !== "/player_api.php") {
        return { body: "no", status: 404 };
    }
    if (user === "viewer" && pass === "right-password") {
        return { body: { user_info: { auth: 1, exp_date: "1893456000", status: "Active" } } };
    }
    if (user === "viewer" && pass === "expired-one") {
        return { body: { user_info: { auth: 1, exp_date: "1700000000", status: "Expired" } } };
    }
    return { body: { user_info: { auth: 0 } } };
};

test("IPTV check: a working login passes and brings its end date", async (t) => {
    household(t);
    const srv = await iptvServer(t, accounts);
    const r = await runCheck("xtream_auth", "right-password", {
        identifier: "viewer",
        url: `${srv.url}/`,
    });
    assert.equal(r.ok, true);
    assert.equal(r.expiresAt.toISOString(), new Date(1_893_456_000 * 1000).toISOString());
    assert.match(r.message, /Login works, expires Jan 1, 2030/);
    assert.equal(srv.seen.length, 1);
});

test("IPTV check: a wrong password, an expired account and a non-IPTV address each fail plainly", async (t) => {
    household(t);
    const srv = await iptvServer(t, accounts);
    const wrong = await runCheck("xtream_auth", "nope", { identifier: "viewer", url: srv.url });
    assert.equal(wrong.ok, false);
    assert.match(wrong.message, /turned the login down/);
    const expired = await runCheck("xtream_auth", "expired-one", {
        identifier: "viewer",
        url: srv.url,
    });
    assert.equal(expired.ok, false);
    assert.match(expired.message, /account is expired/);
    assert.ok(expired.expiresAt instanceof Date);
    const notIptv = await iptvServer(t, () => ({ body: "<html>hello</html>" }));
    const r = await runCheck("xtream_auth", "right-password", {
        identifier: "viewer",
        url: notIptv.url,
    });
    assert.equal(r.ok, false);
    assert.match(r.message, /did not answer like an IPTV server/);
});

test("IPTV check: missing parts are named, and an instance serving strangers never reaches its own network", async (t) => {
    assert.match(
        (await runCheck("xtream_auth", "p", { identifier: "viewer" })).message,
        /No IPTV server address/
    );
    assert.match(
        (await runCheck("xtream_auth", "p", { url: "http://tv.example.com" })).message,
        /No IPTV username/
    );
    assert.match(
        (await runCheck("xtream_auth", "", { identifier: "viewer", url: "http://tv.example.com" }))
            .message,
        /No IPTV password/
    );
    config.INSTANCE_TYPE = "public";
    t.after(() => {
        config.INSTANCE_TYPE = configuredType;
    });
    const srv = await iptvServer(t, accounts);
    const r = await runCheck("xtream_auth", "right-password", {
        identifier: "viewer",
        url: srv.url,
    });
    assert.equal(r.ok, false);
    assert.equal(srv.seen.length, 0);
});

test("server addresses compare the way AIOStreams reads them", () => {
    assert.equal(xtreamBase("tv.example.com:8080"), "http://tv.example.com:8080");
    assert.equal(
        xtreamBase("http://tv.example.com:8080/player_api.php"),
        "http://tv.example.com:8080"
    );
    assert.equal(xtreamBase("https://tv.example.com/iptv/"), "https://tv.example.com/iptv");
    assert.equal(xtreamBase("ftp://tv.example.com"), null);
    assert.equal(xtreamBase(""), null);
});

test("a changed login replaces only the IPTV option that carries the old one exactly", () => {
    const testConfig = {
        presets: [
            {
                enabled: true,
                instanceId: "a",
                options: {
                    name: "Home TV",
                    password: "old-password",
                    server: "http://tv.example.com:8080/",
                    username: "viewer",
                },
                type: "xtream",
            },
            {
                enabled: true,
                instanceId: "b",
                options: {
                    password: "old-password",
                    server: "http://other.example.com",
                    username: "viewer",
                },
                type: "xtream",
            },
            {
                enabled: true,
                instanceId: "c",
                options: {
                    password: "old-password",
                    server: "tv.example.com:8080",
                    username: "someone-else",
                },
                type: "xtream",
            },
            {
                enabled: true,
                instanceId: "d",
                options: {
                    password: "old-password",
                    server: "tv.example.com:8080",
                    username: "viewer",
                },
                type: "torrentio",
            },
        ],
        services: [{ credentials: { apiKey: "old-password" }, id: "realdebrid" }],
    };
    const before = { password: "old-password", server: "tv.example.com:8080", username: "viewer" };
    const changed = replaceIptvLogin(testConfig, before, { ...before, password: "new-password" });
    assert.deepEqual(changed, ["Home TV"]);
    assert.equal(testConfig.presets[0].options.password, "new-password");
    // The address is kept as they typed it when it did not change.
    assert.equal(testConfig.presets[0].options.server, "http://tv.example.com:8080/");
    assert.equal(testConfig.presets[1].options.password, "old-password");
    assert.equal(testConfig.presets[2].options.password, "old-password");
    assert.equal(testConfig.presets[3].options.password, "old-password");
    assert.equal(testConfig.services[0].credentials.apiKey, "old-password");
});

test("a new server address and username go in too", () => {
    const testConfig = {
        presets: [
            {
                instanceId: "a",
                options: { password: "pw", server: "tv.example.com", username: "viewer" },
                type: "xtream",
            },
        ],
    };
    replaceIptvLogin(
        testConfig,
        { password: "pw", server: "tv.example.com", username: "viewer" },
        { password: "pw", server: "http://new.example.com", username: "viewer2" }
    );
    assert.deepEqual(testConfig.presets[0].options, {
        password: "pw",
        server: "http://new.example.com",
        username: "viewer2",
    });
});

test("nothing changed, or a part missing, reads no setup at all", async () => {
    const prisma = {
        appAccount: {
            findUnique: async () => {
                throw new Error("should not be read");
            },
        },
    };
    const same = { password: "p", server: "s", username: "u" };
    assert.deepEqual(
        await rotateIptvInAioConfigs(prisma, null, {
            accountId: "a",
            after: { ...same },
            before: same,
        }),
        { failed: [], updated: [] }
    );
    assert.deepEqual(
        await rotateIptvInAioConfigs(prisma, null, {
            accountId: "a",
            after: same,
            before: { ...same, password: "" },
        }),
        { failed: [], updated: [] }
    );
});
