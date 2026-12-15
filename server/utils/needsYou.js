// What the Dashboard's "Needs you" tiles read, in one small answer instead of
// the full Users, Invitations and Vault lists:
//   people   every person's id and app (the Now Playing banners need the app)
//   failing  the people whose sign-in stopped, with what their tile shows
//   requests the join requests still waiting for an answer
//   vault    the active Vault entries, with only the fields the client's
//            judgeEntry (client/lib/vaultStatus.ts) reads. The rules for what
//            "needs a look" stay in that one place - the Vault page uses the
//            same function - so the two can never disagree.
// Everything is read for one account; nothing here is secret.

async function needsYou(prisma, accountId, userWhere) {
    const [users, requests, entries] = await Promise.all([
        prisma.user.findMany({
            orderBy: [{ position: "asc" }, { id: "asc" }],
            select: {
                avatarUrl: true,
                colorIndex: true,
                email: true,
                id: true,
                providerConnectionError: true,
                providerType: true,
                useGravatar: true,
                username: true,
            },
            where: userWhere,
        }),
        prisma.inviteRequest.findMany({
            orderBy: { createdAt: "desc" },
            select: {
                createdAt: true,
                email: true,
                id: true,
                invitation: { select: { groupName: true } },
                invitationId: true,
                status: true,
                username: true,
            },
            where: { accountId, status: "pending" },
        }),
        prisma.vaultEntry.findMany({
            orderBy: [{ position: "asc" }, { updatedAt: "desc" }],
            select: {
                autoRenew: true,
                category: true,
                costCycle: true,
                expiresAt: true,
                id: true,
                isActive: true,
                lastCheckMessage: true,
                lastCheckStatus: true,
                name: true,
                notifyDaysBefore: true,
                snoozedUntil: true,
                testType: true,
            },
            where: { accountId, isActive: true },
        }),
    ]);

    return {
        failing: users
            .filter((u) => u.providerConnectionError)
            .map((u) => ({
                avatarUrl: u.avatarUrl,
                colorIndex: u.colorIndex,
                email: u.email,
                id: u.id,
                providerConnectionError: u.providerConnectionError,
                providerType: u.providerType || "stremio",
                useGravatar: u.useGravatar === true,
                username: u.username,
            })),
        people: users.map((u) => ({ id: u.id, providerType: u.providerType || "stremio" })),
        requests: requests.map(({ invitation, ...r }) => ({
            ...r,
            groupName: invitation?.groupName || null,
        })),
        vault: entries.map((e) => ({
            ...e,
            // Same reading of an AI entry's check type as GET /api/vault.
            testType:
                e.category === "ai" && e.testType === "manual" ? "openai_compatible" : e.testType,
        })),
    };
}

module.exports = { needsYou };
