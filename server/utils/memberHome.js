// Pieces of a person's own Home that the activity answer carries
// (routes/publicLibrary.js GET /activity).

const { latestProfileLabels } = require("./profileLabels");

/**
 * What they watched lately, newest first, with back-to-back episodes of one
 * show folded into a single entry ("S03 · E01-E05, 5 episodes"). Five entries.
 */
async function recentlyWatchedGroups(prisma, accountId, userId, limit = 5) {
    const [episodes, movies] = await Promise.all([
        prisma.episodeWatchHistory
            .findMany({
                orderBy: { watchedAt: "desc" },
                select: {
                    episode: true,
                    itemName: true,
                    poster: true,
                    season: true,
                    showId: true,
                    watchedAt: true,
                },
                take: 80,
                where: { accountId, userId },
            })
            .catch(() => []),
        prisma.movieWatchHistory
            .findMany({
                orderBy: { watchedAt: "desc" },
                select: { itemId: true, itemName: true, poster: true, watchedAt: true },
                take: 20,
                where: { accountId, userId },
            })
            .catch(() => []),
    ]);
    const watches = [
        ...episodes.map((e) => ({
            at: new Date(e.watchedAt),
            episode: e.episode,
            id: e.showId,
            kind: "series",
            name: e.itemName,
            poster: e.poster,
            season: e.season,
        })),
        ...movies.map((m) => ({
            at: new Date(m.watchedAt),
            id: m.itemId,
            kind: "movie",
            name: m.itemName,
            poster: m.poster,
        })),
    ].sort((a, b) => b.at - a.at);

    const groups = [];
    for (const w of watches) {
        const last = groups.at(-1);
        if (
            last &&
            w.kind === "series" &&
            last.type === "series" &&
            last.id === w.id &&
            last.season === w.season
        ) {
            last.count++;
            if (w.episode != null) {
                last.fromEpisode =
                    last.fromEpisode == null ? w.episode : Math.min(last.fromEpisode, w.episode);
                last.toEpisode =
                    last.toEpisode == null ? w.episode : Math.max(last.toEpisode, w.episode);
            }
            continue;
        }
        if (groups.length >= limit) {
            break;
        }
        groups.push({
            count: 1,
            fromEpisode: w.kind === "series" ? (w.episode ?? null) : null,
            id: w.id,
            name: w.name || w.id,
            poster: w.poster || null,
            season: w.kind === "series" ? (w.season ?? null) : null,
            toEpisode: w.kind === "series" ? (w.episode ?? null) : null,
            type: w.kind,
            watchedAt: w.at.toISOString(),
        });
    }
    return groups;
}

/** The Nuvio (or AIOStreams) profile their history last recorded, or null. */
async function latestProfileLabel(prisma, accountId, userId) {
    try {
        return (await latestProfileLabels(prisma, accountId, [userId])).get(userId) || null;
    } catch {
        return null;
    }
}

module.exports = { latestProfileLabel, recentlyWatchedGroups };
