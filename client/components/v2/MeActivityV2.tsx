"use client";

// A person's Activity in the v2 page design: the Now Playing banner when
// something is on, their numbers in one strip, the watch-time charts, then
// what they watched grouped by day. Each of those is a section they can move,
// fold and hide; the search and the grid / list switch stay on this page.

import { ClockIcon, FilmIcon, MagnifyingGlassIcon, TvIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import {
    ArrangeBar,
    ArrangeButton,
    ArrangePanel,
    ArrangeSection,
    HiddenTray,
} from "@/components/ui/Arrange";
import { NowPlayingBanner } from "@/components/user/home/NowPlayingBanner";
import type { PageArrange } from "@/lib/arrange";
import type { NowPlayingItem, WatchSession } from "@/lib/user-api";
import { MeHead, MePoster, POSTER_GRID } from "./MeBits";
import { V2List, V2Status } from "./V2Bits";
import { V2Numbers } from "./V2Detail";

export const ACTIVITY_LABELS: Record<string, string> = {
    charts: "This week",
    feed: "What you watched",
    nowPlaying: "Now Playing",
    numbers: "Your numbers",
};

export interface ActivityGroup {
    dateKey: string;
    label: string;
    sessions: WatchSession[];
    totalDuration: number;
}

function duration(seconds: number): string {
    if (seconds < 60) {
        return `${seconds} s`;
    }
    if (seconds < 3600) {
        return `${Math.round(seconds / 60)} min`;
    }
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

function clock(date: Date): string {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function episodeOf(s: WatchSession): string | null {
    if (s.itemType !== "series" || !s.episode || s.episode <= 0) {
        return null;
    }
    return s.season && s.season > 0 ? `S${s.season} E${s.episode}` : `E${s.episode}`;
}

export function MeActivityV2({
    arrange,
    shown,
    nowPlaying,
    provider,
    profileLabel,
    numbers,
    charts,
    groups,
    empty,
    search,
    onSearch,
    view,
    onFilterByContent,
}: {
    arrange: PageArrange;
    /** Keys the page offers, in default order. */
    shown: string[];
    nowPlaying: NowPlayingItem[];
    provider: string | null;
    profileLabel?: string | null;
    numbers: { label: string; value: string; sub?: string }[] | null;
    charts: ReactNode;
    groups: ActivityGroup[];
    /** Said where the feed would be (nothing watched yet, or nothing matches). */
    empty: ReactNode;
    search: string;
    onSearch: (v: string) => void;
    view: "grid" | "list";
    onFilterByContent: (name: string) => void;
}) {
    const count = groups.reduce((n, g) => n + g.sessions.length, 0);

    const row = (s: WatchSession) => {
        const start = new Date(s.startTime);
        const end = s.endTime ? new Date(s.endTime) : null;
        const ep = episodeOf(s);
        const length =
            !s.isSynthetic && s.durationSeconds !== undefined
                ? s.durationSeconds > 0
                    ? duration(s.durationSeconds)
                    : "under 1 min"
                : null;
        return (
            <div className="v2-row" key={s.id}>
                <button
                    aria-label={`Show only ${s.itemName}`}
                    className="relative flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md"
                    onClick={() => onFilterByContent(s.itemName)}
                    style={{ background: "var(--color-surface-elevated)" }}
                    type="button"
                >
                    {s.poster ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            alt=""
                            className="h-full w-full object-cover"
                            height={300}
                            src={s.poster}
                            width={200}
                        />
                    ) : s.itemType === "movie" ? (
                        <FilmIcon className="h-5 w-5 text-subtle" />
                    ) : (
                        <TvIcon className="h-5 w-5 text-subtle" />
                    )}
                </button>
                <div className="min-w-0 flex-1">
                    <button
                        className="block max-w-full break-words text-left font-semibold text-[14.5px] text-default"
                        onClick={() => onFilterByContent(s.itemName)}
                        type="button"
                    >
                        {s.itemName}
                        {ep && <span className="font-normal text-muted"> · {ep}</span>}
                    </button>
                    <div className="truncate text-[12.5px] text-muted">
                        {length && <>{length} · </>}
                        {clock(start)}
                        {end && !s.isSynthetic ? ` → ${clock(end)}` : ""}
                    </div>
                </div>
            </div>
        );
    };

    const tile = (s: WatchSession) => {
        const ep = episodeOf(s);
        return (
            <MePoster
                key={s.id}
                line={[
                    ep,
                    !s.isSynthetic && s.durationSeconds > 0 ? duration(s.durationSeconds) : null,
                    clock(new Date(s.startTime)),
                ]
                    .filter(Boolean)
                    .join(" · ")}
                name={s.itemName}
                onSelect={() => onFilterByContent(s.itemName)}
                poster={s.poster}
                selecting
                titleId={s.itemId}
                type={s.itemType}
            />
        );
    };

    return (
        <div>
            <MeHead
                actions={<ArrangeButton arrange={arrange} />}
                sub={
                    nowPlaying.length > 0 ? (
                        <V2Status tone="live">Watching now</V2Status>
                    ) : (
                        "What you’ve watched and how much"
                    )
                }
                title="Your activity"
            />
            <ArrangeBar arrange={arrange} />

            {shown.map((key) => {
                if (key === "nowPlaying") {
                    if (nowPlaying.length === 0) {
                        return null;
                    }
                    return (
                        <ArrangePanel
                            arrange={arrange}
                            id={key}
                            key={key}
                            label={ACTIVITY_LABELS[key]}
                            ownHeading={false}
                        >
                            {nowPlaying.map((np, i) => (
                                <NowPlayingBanner
                                    key={`${np.item.id}-${i}`}
                                    profileLabel={profileLabel}
                                    provider={provider}
                                    row={np}
                                />
                            ))}
                        </ArrangePanel>
                    );
                }
                if (key === "numbers") {
                    if (!numbers) {
                        return null;
                    }
                    return (
                        <ArrangePanel
                            arrange={arrange}
                            id={key}
                            key={key}
                            label={ACTIVITY_LABELS[key]}
                            ownHeading={false}
                        >
                            <div className="mb-6">
                                <V2Numbers items={numbers} />
                            </div>
                        </ArrangePanel>
                    );
                }
                if (key === "charts") {
                    if (!numbers) {
                        return null;
                    }
                    return (
                        <ArrangeSection
                            arrange={arrange}
                            id={key}
                            key={key}
                            meta="watch time"
                            noun="section"
                            title="This week"
                        >
                            {charts}
                        </ArrangeSection>
                    );
                }
                if (key === "feed") {
                    return (
                        <ArrangeSection
                            arrange={arrange}
                            id={key}
                            key={key}
                            meta={count > 0 ? `${count}` : undefined}
                            noun="section"
                            title="What you watched"
                        >
                            <div className="mb-4 flex flex-wrap items-center gap-2.5">
                                <label className="relative min-w-[200px] flex-1 sm:w-[320px] sm:flex-none">
                                    <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
                                    <input
                                        aria-label="Find a title"
                                        className="w-full rounded-xl py-2 pr-3 pl-9 text-sm"
                                        onChange={(e) => onSearch(e.target.value)}
                                        placeholder="Find a title"
                                        style={{
                                            background: "var(--color-surface)",
                                            border: "1px solid var(--color-surface-border)",
                                            color: "var(--color-text)",
                                        }}
                                        type="text"
                                        value={search}
                                    />
                                </label>
                            </div>
                            {groups.map((g) => (
                                <div className="mb-5" key={g.dateKey}>
                                    <div className="mb-2.5 flex items-baseline gap-2.5">
                                        <ClockIcon className="h-4 w-4 self-center text-muted" />
                                        <h3 className="font-semibold text-[15px]">{g.label}</h3>
                                        <span className="text-[13px] text-muted">
                                            {duration(g.totalDuration)} · {g.sessions.length}
                                        </span>
                                    </div>
                                    {view === "grid" ? (
                                        <div className={POSTER_GRID}>{g.sessions.map(tile)}</div>
                                    ) : (
                                        <V2List>{g.sessions.map(row)}</V2List>
                                    )}
                                </div>
                            ))}
                            {groups.length === 0 && empty}
                        </ArrangeSection>
                    );
                }
                return null;
            })}
            <HiddenTray arrange={arrange} labelOf={(id) => ACTIVITY_LABELS[id] || id} />
        </div>
    );
}
