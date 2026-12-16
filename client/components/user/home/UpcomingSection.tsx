"use client";

// Upcoming on a person's own Home: the next episodes of the shows they watch.
// A strip of the dates that have episodes (dots for how many), then the
// episodes - cards in grid view, rows in list view. Hidden when nothing is due.

import { useEffect, useMemo, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useUserAuth } from "@/lib/hooks/useUserAuth";
import { cachedImageUrl } from "@/lib/posterUrl";
import { type UpcomingEpisodeItem, userUpcoming } from "@/lib/user-api";
import { useSharedNow } from "@/lib/useSharedNow";

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function relative(at: Date, now: number): string {
    const ms = at.getTime() - now;
    if (ms <= 0) {
        return "Out now";
    }
    const h = Math.round(ms / 3_600_000);
    if (h < 24) {
        return `in ${Math.max(1, h)} h`;
    }
    const days = Math.round(ms / 86_400_000);
    return `in ${days} ${days === 1 ? "day" : "days"}`;
}

function whenLabel(at: Date, now: number): string {
    const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const today = dayKey(new Date(now)) === dayKey(at);
    return `${today ? "Today" : at.toLocaleDateString([], { day: "numeric", month: "short", weekday: "short" })} · ${time}`;
}

const code = (e: UpcomingEpisodeItem) =>
    `S${String(e.season).padStart(2, "0")}E${String(e.episode).padStart(2, "0")}${e.title ? ` · ${e.title}` : ""}`;

export function UpcomingSection({ view }: { view: "grid" | "list" }) {
    const { userId, authKey } = useUserAuth();
    const now = useSharedNow();
    const isTV = useIsTV();
    const [items, setItems] = useState<{ forUser: string; list: UpcomingEpisodeItem[] } | null>(
        null
    );
    const [day, setDay] = useState<string | null>(null);

    useEffect(() => {
        if (!(userId && authKey)) {
            return;
        }
        let stale = false;
        userUpcoming
            .list(userId, authKey)
            .then((r) => {
                if (!stale) {
                    setItems({ forUser: userId, list: r.items });
                }
            })
            .catch(() => undefined);
        return () => {
            stale = true;
        };
    }, [userId, authKey]);

    const list = useMemo(
        () => (items && items.forUser === userId ? items.list : []),
        [items, userId]
    );
    const days = useMemo(() => {
        const m = new Map<string, { date: Date; count: number }>();
        for (const e of list) {
            const d = new Date(e.airDate);
            const k = dayKey(d);
            const cur = m.get(k);
            if (cur) {
                cur.count++;
            } else {
                m.set(k, { count: 1, date: d });
            }
        }
        return [...m.entries()].slice(0, 8);
    }, [list]);
    if (list.length === 0) {
        return null;
    }

    const todayKey = dayKey(new Date(now));
    const shown = day ? list.filter((e) => dayKey(new Date(e.airDate)) === day) : list;

    return (
        <section aria-label="Upcoming" className="mb-8">
            <h3 className="mb-3 font-semibold text-lg" style={{ color: "var(--color-text)" }}>
                Upcoming
            </h3>
            <div aria-label="Days" className="mb-3 flex gap-2 overflow-x-auto pb-1" role="tablist">
                {days.map(([k, { date, count }]) => {
                    const on = day === k;
                    const tab = (
                        <button
                            aria-selected={on}
                            className={`w-[74px] shrink-0 rounded-2xl border py-2.5 text-center transition-colors ${on ? "upcoming-day-on" : ""}`}
                            key={k}
                            onClick={() => setDay(on ? null : k)}
                            role="tab"
                            style={{
                                background: on
                                    ? "var(--color-primary-muted)"
                                    : "var(--color-surface)",
                                borderColor: on
                                    ? "var(--color-primary)"
                                    : "var(--color-surface-border)",
                            }}
                            type="button"
                        >
                            <span
                                className="block text-xs"
                                style={{ color: "var(--color-text-muted)" }}
                            >
                                {k === todayKey
                                    ? "Today"
                                    : date.toLocaleDateString([], { weekday: "short" })}
                            </span>
                            <span
                                className="block font-bold text-[22px]"
                                style={{ color: "var(--color-text)" }}
                            >
                                {date.getDate()}
                            </span>
                            <span
                                aria-label={`${count} ${count === 1 ? "episode" : "episodes"}`}
                                className="mt-1 flex justify-center gap-[3px]"
                                role="img"
                            >
                                {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                                    <span
                                        className="h-[5px] w-[5px] rounded-full"
                                        key={i}
                                        style={{ background: "var(--color-primary)" }}
                                    />
                                ))}
                            </span>
                        </button>
                    );
                    return isTV ? (
                        <TVFocusable
                            className="shrink-0"
                            key={k}
                            onEnterPress={() => setDay(on ? null : k)}
                        >
                            {tab}
                        </TVFocusable>
                    ) : (
                        tab
                    );
                })}
            </div>
            {view === "list" ? (
                <div
                    className="rounded-2xl px-2"
                    style={{
                        background: "var(--color-surface)",
                        border: "1px solid var(--color-surface-border)",
                    }}
                >
                    {shown.map((e) => {
                        const at = new Date(e.airDate);
                        return (
                            <div
                                className="flex items-center gap-4 border-b px-2 py-2.5 last:border-b-0"
                                key={`${e.showId}-${e.season}-${e.episode}`}
                                style={{ borderColor: "var(--color-surface-border)" }}
                            >
                                <span
                                    className="w-24 shrink-0 font-semibold text-[13px]"
                                    style={{ color: "var(--color-primary)" }}
                                >
                                    {relative(at, now)}
                                </span>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                {e.poster ? (
                                    <img
                                        alt=""
                                        className="h-[44px] w-[30px] shrink-0 rounded object-cover"
                                        height={44}
                                        src={cachedImageUrl(e.poster, 64) || e.poster}
                                        width={30}
                                    />
                                ) : (
                                    <span
                                        className="h-[44px] w-[30px] shrink-0 rounded"
                                        style={{ background: "var(--color-surface-elevated)" }}
                                    />
                                )}
                                <span className="min-w-0 flex-1">
                                    <span
                                        className="block truncate font-semibold text-sm"
                                        style={{ color: "var(--color-text)" }}
                                    >
                                        {e.showName || e.showId}
                                    </span>
                                    <span
                                        className="block truncate text-xs"
                                        style={{ color: "var(--color-text-muted)" }}
                                    >
                                        {code(e)}
                                    </span>
                                </span>
                                <span
                                    className="hidden shrink-0 text-xs sm:block"
                                    style={{ color: "var(--color-text-muted)" }}
                                >
                                    {whenLabel(at, now)}
                                </span>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="flex gap-3 overflow-x-auto pb-1">
                    {shown.map((e) => {
                        const at = new Date(e.airDate);
                        return (
                            <div
                                className="flex w-[260px] shrink-0 gap-3 rounded-2xl p-3 sm:w-[280px]"
                                key={`${e.showId}-${e.season}-${e.episode}`}
                                style={{
                                    background: "var(--color-surface)",
                                    border: "1px solid var(--color-surface-border)",
                                }}
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                {e.poster ? (
                                    <img
                                        alt=""
                                        className="h-[78px] w-[52px] shrink-0 rounded-lg object-cover"
                                        height={78}
                                        src={cachedImageUrl(e.poster, 154) || e.poster}
                                        width={52}
                                    />
                                ) : (
                                    <span
                                        className="h-[78px] w-[52px] shrink-0 rounded-lg"
                                        style={{ background: "var(--color-surface-elevated)" }}
                                    />
                                )}
                                <span className="min-w-0">
                                    <span
                                        className="block font-semibold text-xs"
                                        style={{ color: "var(--color-primary)" }}
                                    >
                                        {relative(at, now)}
                                    </span>
                                    <span
                                        className="mt-0.5 block truncate font-semibold text-sm"
                                        style={{ color: "var(--color-text)" }}
                                    >
                                        {e.showName || e.showId}
                                    </span>
                                    <span
                                        className="block truncate text-xs"
                                        style={{ color: "var(--color-text-muted)" }}
                                    >
                                        {code(e)}
                                    </span>
                                    <span
                                        className="mt-1.5 block text-xs"
                                        style={{ color: "var(--color-text-muted)" }}
                                    >
                                        {whenLabel(at, now)}
                                    </span>
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
