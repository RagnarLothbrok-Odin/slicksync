// A real Jellyfin server's age limit, set through an administrator's sign-in.
// Turning the limit off takes "hide films and shows with no rating" off with
// it, as it does for Stremio and Nuvio: the box only shows while a limit is on,
// so a block left behind could not be seen or undone from SlickSync.
const test = require("node:test");
const assert = require("node:assert/strict");

const collections = require("../server/utils/jellyfinServerCollections");
const parental = require("../server/utils/jellyfinParental");

function fakeServer(policy) {
    const posted = [];
    const restore = {
        call: collections.call,
        findActor: collections.findActor,
        serversFor: collections.serversFor,
    };
    collections.serversFor = async () => [{ people: [{ id: "kid" }] }];
    collections.findActor = async () => ({ admin: true, session: { token: "x" } });
    collections.call = async (_session, path, opts) => {
        if (opts?.method === "POST") {
            posted.push(opts.body);
            Object.assign(policy, opts.body);
            return null;
        }
        if (path === "/Localization/ParentalRatings") {
            return [
                { Name: "PG", Value: 10 },
                { Name: "PG-13", Value: 13 },
            ];
        }
        return { Policy: { ...policy } };
    };
    return { done: () => Object.assign(collections, restore), posted };
}

const prisma = {
    user: {
        findFirst: async () => ({
            id: "kid",
            jellyfinServerKind: "jellyfin",
            jellyfinUserId: "jf-kid",
            username: "Kid",
        }),
    },
};

test("turning a Jellyfin age limit off also stops hiding unrated titles", async () => {
    const policy = { BlockUnratedItems: ["Movie", "Series"], MaxParentalRating: 13 };
    const s = fakeServer(policy);
    try {
        const view = await parental.setAgeLimit(prisma, (v) => v, "acc", "kid", { value: null });
        assert.equal(s.posted[0].MaxParentalRating, null);
        assert.deepEqual(s.posted[0].BlockUnratedItems, []);
        assert.equal(view.current, null);
        assert.equal(view.blockUnrated, false);
    } finally {
        s.done();
    }
});

test("changing the level keeps the unrated choice as it was", async () => {
    const policy = { BlockUnratedItems: ["Movie", "Series"], MaxParentalRating: 13 };
    const s = fakeServer(policy);
    try {
        await parental.setAgeLimit(prisma, (v) => v, "acc", "kid", { value: 10 });
        assert.equal(s.posted[0].MaxParentalRating, 10);
        assert.deepEqual(s.posted[0].BlockUnratedItems, ["Movie", "Series"]);
    } finally {
        s.done();
    }
});
