"use client";

// Recently watched (back-to-back episodes folded into one entry) next to the
// top five Most Watched. Side by side on a computer, stacked on a phone.

import { TVLink } from "@/components/tv/TVLink";
import { Badge } from "@/components/ui";
import { cachedImageUrl } from "@/lib/posterUrl";
import { providerBadgeVariant, providerTypeLabel } from "@/lib/providers";
import type { MostWatchedItem, RecentlyWatchedGroup } from "@/lib/user-api";

function Poster({ src }: { src: string | null | undefined }) {
    // eslint-disable-next-line @next/next/no-img-element
    return src ? (
        <img
            alt=""
            className="h-[52px] w-9 shrink-0 rounded-md object-cover"
            height={52}
            src={cachedImageUrl(src, 64) || src}
            width={36}
        />
    ) : (
        <span
            className="h-[52px] w-9 shrink-0 rounded-md"
            style={{ background: "var(--color-surface-elevated)" }}
        />
    );
}

function when(iso: string): string {
    const d = new Date(iso);
    const today = new Date();
    const y = new Date(today);
    y.setDate(today.getDate() - 1);
    const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === today.toDateString()) {
        return `Today, ${time}`;
    }
    if (d.toDateString() === y.toDateString()) {
        return `Yesterday, ${time}`;
    }
    return `${d.toLocaleDateString([], { weekday: "short" })}, ${time}`;
}

function what(g: RecentlyWatchedGroup): string {
    if (g.type === "movie") {
        return "Movie";
    }
    const s = g.season == null ? "" : `S${String(g.season).padStart(2, "0")}`;
    const e =
        g.fromEpisode == null
            ? ""
            : g.toEpisode != null && g.toEpisode !== g.fromEpisode
              ? `E${String(g.fromEpisode).padStart(2, "0")}–E${String(g.toEpisode).padStart(2, "0")}`
              : `E${String(g.fromEpisode).padStart(2, "0")}`;
    const range = [s, e].filter(Boolean).join(" · ");
    return g.count > 1 ? `${range} (${g.count} episodes)` : range || "Episode";
}

const box = { background: "var(--color-surface)", border: "1px solid var(--color-surface-border)" };

export function RecentAndMost({
    recent,
    most,
    provider,
}: {
    recent: RecentlyWatchedGroup[];
    most: MostWatchedItem[];
    provider: string | null;
}) {
    if (recent.length === 0 && most.length === 0) {
        return null;
    }
    const app = providerTypeLabel(provider || "stremio");
    return (
        <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            {recent.length > 0 && (
                <section
                    aria-label="Recently watched"
                    className="rounded-2xl p-4 sm:p-5"
                    style={box}
                >
                    <div className="mb-1.5 flex items-center">
                        <h3 className="flex-1 font-semibold" style={{ color: "var(--color-text)" }}>
                            Recently watched
                        </h3>
                        <TVLink
                            className="text-xs hover:underline"
                            href="/user/activity"
                            style={{ color: "var(--color-text-muted)" }}
                        >
                            All history ›
                        </TVLink>
                    </div>
                    {recent.map((g) => (
                        <div
                            className="flex items-center gap-3 py-2"
                            key={`${g.id}-${g.watchedAt}`}
                        >
                            <Poster src={g.poster} />
                            <div className="min-w-0 flex-1">
                                <p
                                    className="truncate font-semibold text-sm"
                                    style={{ color: "var(--color-text)" }}
                                >
                                    {g.name}
                                </p>
                                <p
                                    className="truncate text-xs"
                                    style={{ color: "var(--color-text-muted)" }}
                                >
                                    {what(g)} · {when(g.watchedAt)}
                                </p>
                            </div>
                            <Badge
                                className="shrink-0"
                                size="sm"
                                variant={providerBadgeVariant({
                                    providerType: provider || "stremio",
                                })}
                            >
                                {app}
                            </Badge>
                        </div>
                    ))}
                </section>
            )}
            {most.length > 0 && (
                <section aria-label="Most Watched" className="rounded-2xl p-4 sm:p-5" style={box}>
                    <h3 className="mb-1.5 font-semibold" style={{ color: "var(--color-text)" }}>
                        Most Watched
                    </h3>
                    {most.map((m, i) => (
                        <div className="flex items-center gap-3 py-2" key={m.id}>
                            <span
                                className="w-3.5 text-[13px]"
                                style={{ color: "var(--color-text-muted)" }}
                            >
                                {i + 1}
                            </span>
                            <Poster src={m.poster} />
                            <div className="min-w-0">
                                <p
                                    className="truncate font-semibold text-sm"
                                    style={{ color: "var(--color-text)" }}
                                >
                                    {m.name}
                                </p>
                                <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                                    {m.count} {m.count === 1 ? "play" : "plays"}
                                </p>
                            </div>
                        </div>
                    ))}
                </section>
            )}
        </div>
    );
}
