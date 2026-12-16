const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Stub the push sender before the digest module captures it.
const pushPath = require.resolve(path.join("..", "server", "utils", "pushNotifications"));
const pushes = [];
require.cache[pushPath] = {
    exports: {
        notifyPushForType: async () => undefined,
        sendPushToAccount: async (_p, accountId, payload) => {
            pushes.push({ accountId, payload });
            return { sent: 1 };
        },
    },
    filename: pushPath,
    id: pushPath,
    loaded: true,
};
const {
    latestDigestSlot,
    queueIfDigest,
    sendDueDigests,
} = require("../server/utils/notificationDigest");

function fakePrisma(sync, entries = []) {
    const state = { bell: [], entries: [...entries], queued: [], sync: JSON.stringify(sync) };
    const prisma = {
        appAccount: {
            findFirst: async () => ({ sync: state.sync }),
            findMany: async () => [{ id: "a1", sync: state.sync }],
            findUnique: async () => ({ sync: state.sync }),
            update: async ({ data }) => {
                state.sync = data.sync;
            },
        },
        notification: {
            create: async ({ data }) => {
                state.bell.push(data);
                return data;
            },
            upsert: async ({ create }) => {
                state.bell.push(create);
                return create;
            },
        },
        notificationDigestEntry: {
            create: async ({ data }) => {
                state.queued.push(data);
                state.entries.push({
                    createdAt: new Date(),
                    id: state.entries.length + 1,
                    ...data,
                });
            },
            deleteMany: async ({ where }) => {
                state.entries = state.entries.filter((e) => !where.id.in.includes(e.id));
            },
            findFirst: async () => state.entries[0] || null,
            findMany: async ({ where }) =>
                state.entries.filter((e) => e.createdAt > where.createdAt.gt),
        },
    };
    return { prisma, state };
}

const UTC = (s) => Date.parse(s);

test("daily slot is the latest hour:00 in the account timezone", () => {
    // 2026-12-02 15:30 UTC = 07:30 in Los Angeles (UTC-8): the 9 AM slot was yesterday.
    assert.equal(
        latestDigestSlot(UTC("2026-12-02T15:30:00Z"), "America/Los_Angeles", 9, false),
        UTC("2026-12-01T17:00:00Z")
    );
    // 18:30 UTC = 10:30 in Los Angeles: today's 9 AM (17:00 UTC) has passed.
    assert.equal(
        latestDigestSlot(UTC("2026-12-02T18:30:00Z"), "America/Los_Angeles", 9, false),
        UTC("2026-12-02T17:00:00Z")
    );
});

test("weekly slot is the latest Monday at that hour", () => {
    // Wed 2026-12-02: the latest Monday 9 AM UTC is 2026-11-30.
    assert.equal(
        latestDigestSlot(UTC("2026-12-02T12:00:00Z"), "UTC", 9, true),
        UTC("2026-11-30T09:00:00Z")
    );
});

test("queueIfDigest: needs digest on and the alert switch on", async () => {
    const off = fakePrisma({ notifyOnAddonHealth: true });
    assert.equal(
        await queueIfDigest(off.prisma, "a1", {
            category: "addon_health",
            summary: "x",
            switchKey: "notifyOnAddonHealth",
        }),
        false
    );
    assert.equal(off.state.queued.length, 0);

    const switchOff = fakePrisma({ notifyDigestEnabled: true, notifyOnAddonHealth: false });
    assert.equal(
        await queueIfDigest(switchOff.prisma, "a1", {
            category: "addon_health",
            summary: "x",
            switchKey: "notifyOnAddonHealth",
        }),
        false
    );
    assert.equal(switchOff.state.queued.length, 0);

    const both = fakePrisma({ notifyDigestEnabled: true, notifyOnAddonHealth: true });
    assert.equal(
        await queueIfDigest(both.prisma, "a1", {
            category: "addon_health",
            summary: "x",
            switchKey: "notifyOnAddonHealth",
        }),
        true
    );
    assert.equal(both.state.queued.length, 1);
});

test("queueIfDigest: on-by-default switches count as on until turned off", async () => {
    const unset = fakePrisma({ notifyDigestEnabled: true });
    assert.equal(
        await queueIfDigest(unset.prisma, "a1", {
            category: "automation",
            onByDefault: true,
            summary: "x",
            switchKey: "notifyOnAutomation",
        }),
        true
    );
    const off = fakePrisma({ notifyDigestEnabled: true, notifyOnAutomation: false });
    assert.equal(
        await queueIfDigest(off.prisma, "a1", {
            category: "automation",
            onByDefault: true,
            summary: "x",
            switchKey: "notifyOnAutomation",
        }),
        false
    );
});

test("sends once at the chosen hour: push + one bell entry, then nothing until the next slot", async () => {
    pushes.length = 0;
    const last = new Date("2026-12-01T10:00:00Z");
    const { prisma, state } = fakePrisma(
        {
            accountTimezone: "UTC",
            notifyDigestEnabled: true,
            notifyDigestFrequency: "daily",
            notifyDigestHour: 9,
            notifyDigestLastSentAt: last.toISOString(),
        },
        [
            {
                category: "backup",
                createdAt: new Date("2026-12-01T20:00:00Z"),
                id: 1,
                summary: "Backup failed",
            },
        ]
    );
    // 08:30 UTC: before the 9 AM slot, so nothing yet.
    await sendDueDigests(prisma, UTC("2026-12-02T08:30:00Z"));
    assert.equal(pushes.length, 0);
    // 09:05 UTC: due.
    await sendDueDigests(prisma, UTC("2026-12-02T09:05:00Z"));
    assert.equal(pushes.length, 1);
    assert.equal(state.bell.length, 1);
    assert.equal(state.bell[0].type, "task");
    assert.equal(state.bell[0].body, pushes[0].payload.body);
    // Same slot again: already sent.
    await sendDueDigests(prisma, UTC("2026-12-02T09:15:00Z"));
    assert.equal(pushes.length, 1);
});

test("a missed hour sends at the next check; no hour saved means 9 AM", async () => {
    pushes.length = 0;
    const { prisma } = fakePrisma(
        {
            accountTimezone: "UTC",
            notifyDigestEnabled: true,
            notifyDigestLastSentAt: "2026-12-01T09:00:30Z",
        },
        [
            {
                category: "update",
                createdAt: new Date("2026-12-02T01:00:00Z"),
                id: 1,
                summary: "Update",
            },
        ]
    );
    // Server was down at 9; first check is 14:00 UTC.
    await sendDueDigests(prisma, UTC("2026-12-02T14:00:00Z"));
    assert.equal(pushes.length, 1);
});

test("a fresh digest waits for the next slot instead of sending at once", async () => {
    pushes.length = 0;
    const { prisma, state } = fakePrisma({ accountTimezone: "UTC", notifyDigestEnabled: true });
    await sendDueDigests(prisma, UTC("2026-12-02T15:00:00Z"));
    assert.equal(pushes.length, 0);
    assert.ok(JSON.parse(state.sync).notifyDigestLastSentAt);
});
