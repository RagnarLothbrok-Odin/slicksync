"use client";

import { FilmIcon } from "@heroicons/react/24/outline";
import { motion } from "framer-motion";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui";
import { PubFrame, PubOutcome } from "@/components/v2/PublicV2";
import { V2Numbers } from "@/components/v2/V2Detail";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";

interface PublicStats {
    avatarUrl: string | null;
    colorIndex: number | null;
    streak: number;
    topTitles: Array<{ name: string; poster: string | null }>;
    totalTitles: number;
    totalWatchHours: number;
    username: string;
}

// Genuinely public, unauthenticated - no session, no cookie, no auth header.
// The slug in the URL IS the access control (server/routes/users.js's GET
// /users/public-stats/:slug): a random unguessable token, not a real id, and
// the endpoint only ever returns the small curated set of fields this page
// renders - never email, provider details, or anything else on the account.
export default function PublicStatsPage() {
    const params = useParams();
    const slug = params?.slug as string;
    const [stats, setStats] = useState<PublicStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    // Asked too often from this address - not the same thing as a link that is off.
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!slug) {
            return;
        }
        fetch(`${API_BASE}/users/public-stats/${encodeURIComponent(slug)}`)
            .then(async (res) => {
                if (res.status === 429) {
                    setBusy(true);
                    return;
                }
                if (!res.ok) {
                    setNotFound(true);
                    return;
                }
                const data = await res.json();
                setStats(data);
            })
            .catch(() => setNotFound(true))
            .finally(() => setLoading(false));
    }, [slug]);

    if (loading) {
        return (
            <div
                className="flex min-h-screen items-center justify-center"
                style={{ background: "var(--color-bg)" }}
            >
                <div
                    className="h-8 w-8 animate-spin rounded-full border-2 border-current border-t-transparent"
                    style={{ color: "var(--color-primary)" }}
                />
            </div>
        );
    }

    if (busy) {
        return (
            <PubFrame>
                <PubOutcome title="Try again in a moment" tone="warn">
                    This page has been opened a lot in the last minute.
                </PubOutcome>
            </PubFrame>
        );
    }

    if (notFound || !stats) {
        return (
            <PubFrame>
                <PubOutcome title="This stats page isn’t available" tone="off">
                    The link may have been disabled by its owner.
                </PubOutcome>
            </PubFrame>
        );
    }

    return (
        <PubFrame>
            <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="mb-5 flex flex-col items-center text-center"
                initial={{ opacity: 0, y: 12 }}
            >
                <Avatar
                    colorIndex={stats.colorIndex ?? undefined}
                    name={stats.username}
                    size="lg"
                    src={stats.avatarUrl || undefined}
                />
                <h1
                    className="mt-3 font-bold font-display text-2xl"
                    style={{ color: "var(--color-text)" }}
                >
                    {stats.username}
                </h1>
                <p className="mt-0.5 text-[13px]" style={{ color: "var(--color-text-muted)" }}>
                    on SlickSync
                </p>
            </motion.div>

            <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="mb-7"
                initial={{ opacity: 0, y: 12 }}
                transition={{ delay: 0.05 }}
            >
                <V2Numbers
                    items={[
                        { label: "Hours watched", value: stats.totalWatchHours.toLocaleString() },
                        { label: "Titles", value: stats.totalTitles.toLocaleString() },
                        { label: "Day streak", value: stats.streak.toLocaleString() },
                    ]}
                />
            </motion.div>

            {stats.topTitles.length > 0 && (
                <motion.div
                    animate={{ opacity: 1, y: 0 }}
                    initial={{ opacity: 0, y: 12 }}
                    transition={{ delay: 0.1 }}
                >
                    <h2
                        className="mb-3 font-semibold text-[15px]"
                        style={{ color: "var(--color-text)" }}
                    >
                        Most watched
                    </h2>
                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                        {stats.topTitles.map((t, i) => (
                            <div className="space-y-1.5" key={`${t.name}-${i}`}>
                                <div
                                    className="aspect-[2/3] overflow-hidden rounded-xl"
                                    style={{
                                        background: "var(--color-surface)",
                                        border: "1px solid var(--color-surface-border)",
                                    }}
                                >
                                    {t.poster ? (
                                        <img
                                            alt={t.name}
                                            className="h-full w-full object-cover"
                                            height={300}
                                            src={t.poster}
                                            width={200}
                                        />
                                    ) : (
                                        <div className="flex h-full w-full items-center justify-center">
                                            <FilmIcon
                                                className="h-6 w-6"
                                                style={{ color: "var(--color-text-muted)" }}
                                            />
                                        </div>
                                    )}
                                </div>
                                <p
                                    className="truncate text-[12px] leading-tight"
                                    style={{ color: "var(--color-text-muted)" }}
                                    title={t.name}
                                >
                                    {t.name}
                                </p>
                            </div>
                        ))}
                    </div>
                </motion.div>
            )}
        </PubFrame>
    );
}
