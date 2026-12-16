// A server on the same hostname but another port or path is another server, so
// it must not reach an account made for the first one - while accounts made
// before port and path counted keep signing in at the address they were made at.
const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

process.env.JWT_SECRET = "unit-test-signing-secret-not-for-use";
process.env.ENCRYPTION_KEY = "unit-test-encryption-key-not-for-use-0123456789";
delete process.env.NODE_ENV;

const publicAuth = require("../server/routes/publicAuth");
const jellyfinConnect = require("../server/utils/jellyfinConnect");
const { identityEmail, legacyIdentityEmail } = require("../server/providers/jellyfinAuth");
const {
    issueAccessToken,
    issueRefreshToken,
    cookieName,
    parseCookies,
    verifyAccountToken,
} = require("../server/utils/auth");

const realFetch = global.fetch;
const LOGIN = { serverId: "server-1", token: "tok", userId: "jf-user-1", userName: "alice" };
const probeAt = (serverUrl) => ({
    kind: "jellyfin",
    kindLabel: "Jellyfin",
    serverId: "server-1",
    serverUrl,
});

test("identity: default address is unchanged, port and path make a different identity", () => {
    assert.equal(identityEmail("https://jf.example.com", "U1"), "u1@jf.example.com");
    assert.equal(
        identityEmail("https://jf.example.com", "U1"),
        legacyIdentityEmail("https://jf.example.com:9000", "U1").replace("@jf", "@jf")
    );
    assert.notEqual(
        identityEmail("https://jf.example.com:9000", "u1"),
        identityEmail("https://jf.example.com", "u1")
    );
    assert.notEqual(
        identityEmail("https://jf.example.com/a", "u1"),
        identityEmail("https://jf.example.com/b", "u1")
    );
    assert.ok(!identityEmail("https://jf.example.com/secretpath", "u1").includes("secretpath"));
});

function match(row, where = {}) {
    return Object.entries(where).every(([key, want]) => {
        if (key === "OR") {
            return want.some((w) => match(row, w));
        }
        if (want && typeof want === "object") {
            if ("startsWith" in want) {
                return String(row[key] ?? "").startsWith(want.startsWith);
            }
            if ("in" in want) {
                return want.in.includes(row[key]);
            }
            if ("not" in want) {
                return row[key] !== want.not;
            }
        }
        return row[key] === want;
    });
}

async function run(t, { accounts, users }, serverUrl) {
    const saved = { r: jellyfinConnect.rememberSignIn, s: jellyfinConnect.signInFromBody };
    jellyfinConnect.signInFromBody = async () => ({ login: LOGIN, probe: probeAt(serverUrl) });
    jellyfinConnect.rememberSignIn = async () => undefined;
    t.after(() => {
        jellyfinConnect.signInFromBody = saved.s;
        jellyfinConnect.rememberSignIn = saved.r;
    });
    const rows = accounts.map((a) => ({
        linkedProvider: "jellyfin",
        passwordHash: null,
        uuid: null,
        ...a,
    }));
    const find = (where) =>
        rows.find((a) => Object.entries(where).every(([k, v]) => a[k] === v)) || null;
    const prisma = {
        appAccount: {
            create: async ({ data }) => {
                const row = { id: `new-${rows.length + 1}`, ...data };
                rows.push(row);
                return row;
            },
            findUnique: async ({ where }) => find(where),
            update: async ({ where, data }) => Object.assign(find(where), data),
        },
        user: {
            create: async ({ data }) => ({ id: "person-new", ...data }),
            findFirst: async ({ where }) => users.find((u) => match(u, where)) || null,
            findMany: async ({ where }) => users.filter((u) => match(u, where)),
            update: async () => ({}),
            updateMany: async ({ where, data }) => {
                users
                    .filter((u) => match(u, where))
                    .forEach((u) => {
                        Object.assign(u, data);
                    });
                return {};
            },
        },
    };
    const router = publicAuth({
        cookieName,
        DEFAULT_ACCOUNT_ID: "default",
        encrypt: (v) => `enc:${v}`,
        INSTANCE_TYPE: "public",
        isProdEnv: () => false,
        issueAccessToken,
        issueRefreshToken,
        PRIVATE_AUTH_ENABLED: false,
        parseCookies,
        prisma,
        verifyAccountToken,
    });
    const app = express();
    app.use(express.json());
    app.use("/api/public-auth", router);
    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    t.after(() => server.close());
    const res = await realFetch(
        `http://127.0.0.1:${server.address().port}/api/public-auth/jellyfin-login`,
        { body: "{}", headers: { "content-type": "application/json" }, method: "POST" }
    );
    return { res, rows, users };
}

const OLD = legacyIdentityEmail("https://jf.example.com", LOGIN.userId);

test("same host on another port does not reach the existing account", async (t) => {
    const { res, rows } = await run(
        t,
        {
            accounts: [{ email: OLD, id: "victim" }],
            users: [
                {
                    accountId: "victim",
                    email: OLD,
                    id: "p1",
                    jellyfinServerUrl: "https://jf.example.com",
                    jellyfinUserId: LOGIN.userId,
                    providerType: "jellyfin",
                },
            ],
        },
        "https://jf.example.com:9000"
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.notEqual(body.account.id, "victim");
    assert.equal(rows.find((a) => a.id === "victim").email, OLD);
});

test("an existing default-port account still signs in and is upgraded in place", async (t) => {
    const { res, rows } = await run(
        t,
        {
            accounts: [{ email: OLD, id: "old" }],
            users: [
                {
                    accountId: "old",
                    email: OLD,
                    id: "p1",
                    jellyfinServerUrl: "https://jf.example.com",
                    jellyfinUserId: LOGIN.userId,
                    providerType: "jellyfin",
                },
            ],
        },
        "https://jf.example.com"
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).account.id, "old");
    assert.equal(rows.length, 1);
});

test("an account made at a non-default port keeps signing in at that address", async (t) => {
    const { res, rows, users } = await run(
        t,
        {
            accounts: [{ email: OLD, id: "old" }],
            users: [
                {
                    accountId: "old",
                    email: OLD,
                    id: "p1",
                    jellyfinServerUrl: "https://jf.example.com:8096",
                    jellyfinUserId: LOGIN.userId,
                    providerType: "jellyfin",
                },
            ],
        },
        "https://jf.example.com:8096"
    );
    assert.equal(res.status, 200);
    assert.equal((await res.json()).account.id, "old");
    assert.equal(
        rows.find((a) => a.id === "old").email,
        identityEmail("https://jf.example.com:8096", LOGIN.userId)
    );
    assert.equal(users[0].email, identityEmail("https://jf.example.com:8096", LOGIN.userId));
});

// AIOStreams gives one configuration several sign-in addresses: the plain
// /jellyfin, a picker that carries the UUID and an encrypted password, a short
// alias, and personal ones. It numbers a person the same on all of them, and
// that number holds the configuration's UUID, so they are one person.
const AIO = "https://aio.example.com";
const CONFIG = "0f8fad5b-d9cb-469f-a165-70867728950e";
const PICKER = `${AIO}/jellyfin/${CONFIG}/eyJpIjoiMDEyMzQ1Njc4OWFiY2RlZiIsImUiOiJhYmMiLCJ0IjoiYSJ9`;
const PICKER_LATER = `${AIO}/jellyfin/${CONFIG}/eyJpIjoiZmVkY2JhOTg3NjU0MzIxMCIsImUiOiJ4eXoiLCJ0IjoiYSJ9`;

test("identity: every AIOStreams sign-in address of one instance is one identity", () => {
    const plain = identityEmail(`${AIO}/jellyfin`, "u1");
    for (const url of [
        PICKER,
        PICKER_LATER,
        `${AIO}/jellyfin/u/family`,
        `${AIO}/jellyfin/p/abcdefghij`,
        `${AIO}/Jellyfin`,
    ]) {
        assert.equal(
            identityEmail(url, "u1"),
            url.endsWith("/Jellyfin") ? identityEmail(`${AIO}/Jellyfin`, "u1") : plain,
            url
        );
    }
    assert.ok(!plain.includes(CONFIG));
    // Another instance - another host, or another path in front of /jellyfin - is not.
    assert.notEqual(
        identityEmail(`https://other.example.com/jellyfin/${CONFIG}/eyJabc`, "u1"),
        plain
    );
    assert.notEqual(identityEmail(`${AIO}/aio/jellyfin/u/family`, "u1"), plain);
    assert.equal(
        identityEmail(`${AIO}/aio/jellyfin/u/family`, "u1"),
        identityEmail(`${AIO}/aio/jellyfin`, "u1")
    );
    // An AIOMetadata address names its configuration with one part and stays its own.
    assert.notEqual(identityEmail(`${AIO}/jellyfin/${CONFIG}`, "u1"), plain);
    // A plain server's identity is what it always was.
    assert.equal(
        identityEmail("https://jf.example.com/jellyfin", "u1"),
        `u1@jf.example.com~${require("node:crypto").createHash("sha256").update("/jellyfin").digest("hex").slice(0, 10)}`
    );
});

// Before identities named the configuration, an account made at a picker
// address was keyed by that address.
const { exactIdentityEmail } = require("../server/providers/jellyfinAuth");
const pickerAccount = () => ({ email: exactIdentityEmail(PICKER, LOGIN.userId), id: "mine" });
// Matching follows the kind of install (jellyfinConnect.serverMatch); each test runs as both.
const config = require("../server/utils/config");
async function asBoth(t, fn) {
    const was = config.INSTANCE_TYPE;
    t.after(() => {
        config.INSTANCE_TYPE = was;
    });
    for (const type of ["public", "private"]) {
        config.INSTANCE_TYPE = type;
        await fn(type);
    }
}
const pickerPerson = (extra) => ({
    accountId: "mine",
    email: exactIdentityEmail(PICKER, LOGIN.userId),
    id: "p1",
    jellyfinServerUrl: PICKER,
    jellyfinUserId: LOGIN.userId,
    providerType: "jellyfin",
    ...extra,
});

test("an account made at the picker address signs in at the plain address and moves to the configuration identity", (t) =>
    asBoth(t, async (type) => {
        const { res, rows, users } = await run(
            t,
            { accounts: [pickerAccount()], users: [pickerPerson()] },
            `${AIO}/jellyfin`
        );
        assert.equal(res.status, 200, type);
        assert.equal((await res.json()).account.id, "mine", type);
        assert.equal(rows.length, 1, `${type}: no second account`);
        assert.equal(rows[0].email, identityEmail(`${AIO}/jellyfin`, LOGIN.userId), type);
        assert.equal(users[0].email, identityEmail(`${AIO}/jellyfin`, LOGIN.userId), type);
    }));

test("an account made at one picker address signs in at a newer picker address of the same configuration", (t) =>
    asBoth(t, async (type) => {
        const { res, rows } = await run(
            t,
            { accounts: [pickerAccount()], users: [pickerPerson()] },
            PICKER_LATER
        );
        assert.equal(res.status, 200, type);
        assert.equal((await res.json()).account.id, "mine", type);
        assert.equal(rows.length, 1, type);
    }));

test("the same user id at another AIOStreams instance, or under another path on the same host, does not reach the picker account", (t) =>
    asBoth(t, async (type) => {
        for (const other of ["https://other.example.com/jellyfin", `${AIO}/other/jellyfin`]) {
            const { res, rows } = await run(
                t,
                { accounts: [pickerAccount()], users: [pickerPerson()] },
                other
            );
            assert.equal(res.status, 200, type);
            assert.notEqual((await res.json()).account.id, "mine", `${type}: ${other}`);
            assert.equal(
                rows.find((a) => a.id === "mine").email,
                exactIdentityEmail(PICKER, LOGIN.userId),
                type
            );
        }
    }));
