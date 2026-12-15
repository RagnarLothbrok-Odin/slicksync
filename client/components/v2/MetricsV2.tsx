"use client";

// Metrics in the v2 page design: each tab as plain sections (a strip of
// numbers, then boxes and rows) with one status in words wherever a thing can
// be well or not. The Users, Content and Admin tabs keep their sections
// arrangeable (same page ids and keys as Classic); Health is one page of
// parts, each saying whether it works, with the ignore buttons kept on the
// part they belong to.

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
    AddonPerformanceCard,
    BingeWatchesSection,
    HourlyHeatmap,
    ServerHealthDashboard,
    TopItemsSection,
    UserLifecycleCard,
} from "@/components/admin";
import { Badge, UserAvatar, YearInReviewCard } from "@/components/ui";
import { ArrangeGrid, ArrangePanel, ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import { ScrollRow } from "@/components/ui/ScrollRow";
import type {
    AtRiskUser,
    HealthStatus,
    MetricsData,
    TasteOverlapPair,
    TasteProfile,
} from "@/lib/api";
import type { PageArrange } from "@/lib/arrange";
import { V2Button, V2Status, type V2Tone } from "./V2Bits";
import { V2Box, type V2NumberItem, V2Numbers, V2Tiles, v2HiddenNumbers } from "./V2Detail";

/** Minutes the way v2 words them: "42 min", "6 h 05 min". */
export function metricsWatched(minutes: number): string {
    if (minutes < 60) {
        return `${minutes} min`;
    }
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
}

const TRAY_LABELS: Record<string, string> = {
    addons: "Addons",
    engagement: "When people watch",
    health: "Server health",
    hero: "Watch time",
    joins: "Joined over time",
    lifecycle: "Who might drift away",
    members: "Members",
    numbers: "Numbers",
    overlap: "Taste overlap",
    recap: "Recap",
    taste: "Taste profiles",
    top: "Top titles",
};
const labelOf = (id: string) => TRAY_LABELS[id] || id;

function Empty({ children }: { children: ReactNode }) {
    return <p className="py-6 text-center text-muted text-sm">{children}</p>;
}

/** A plain heading for a part of a page that isn't arranged. */
function Heading({
    title,
    meta,
    actions,
}: {
    title: ReactNode;
    meta?: ReactNode;
    actions?: ReactNode;
}) {
    return (
        <div className="mb-3 flex min-w-0 items-center gap-2.5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
                <h2 className="truncate font-semibold text-lg">{title}</h2>
                {meta && <span className="text-[13px] text-muted">{meta}</span>}
            </div>
            <span className="flex-1" />
            {actions}
        </div>
    );
}

/* ---------------------------------------------------------------- Users */

export interface MetricsMember {
    avatarUrl?: string | null;
    email?: string;
    id: string;
    movies: number;
    name: string;
    series: number;
    streak: number;
    useGravatar?: boolean;
    /** Minutes watched in the period. */
    watchTime: number;
}

interface UsersProps {
    arrange: PageArrange;
    avgMinutes: number;
    bestStreak: number;
    /** The watch-time chart, already holding its own loading and empty words. */
    chart: ReactNode;
    isLoading: boolean;
    members: MetricsMember[];
    /** "Watched in 30 days", "Watched, all time". */
    periodLabel: string;
    /** "last 30 days", "all time". */
    periodMeta: string;
    tasteOverlap: TasteOverlapPair[];
    tasteProfiles: TasteProfile[];
    totalMinutes: number;
    trend?: { direction: "up" | "down"; percentage: number };
    watchingNow: number;
}

export function MetricsUsersV2({
    arrange,
    isLoading,
    periodMeta,
    periodLabel,
    totalMinutes,
    trend,
    watchingNow,
    avgMinutes,
    bestStreak,
    members,
    chart,
    tasteProfiles,
    tasteOverlap,
}: UsersProps) {
    const top = Math.max(1, ...members.map((m) => m.watchTime));
    const avatar = (
        u: {
            id: string;
            username: string;
            email?: string;
            avatarUrl?: string | null;
            useGravatar?: boolean;
        },
        size: "xs" | "sm" | "md" = "sm"
    ) => (
        <UserAvatar
            className="shrink-0"
            email={u.email}
            name={u.username}
            size={size}
            src={u.useGravatar ? undefined : (u.avatarUrl ?? undefined)}
            useGravatar={u.useGravatar}
            userId={u.id}
        />
    );
    const numberItems: V2NumberItem[] = [
        {
            label: periodLabel,
            sub:
                trend && trend.percentage > 0
                    ? `${trend.direction === "up" ? "+" : "-"}${trend.percentage}% on the time before`
                    : undefined,
            value: isLoading ? "…" : metricsWatched(totalMinutes),
        },
        { label: "Watching now", value: isLoading ? "…" : String(watchingNow) },
        { label: "Each, on average", value: isLoading ? "…" : metricsWatched(avgMinutes) },
        {
            label: "Best streak",
            value: isLoading ? "…" : `${bestStreak} ${bestStreak === 1 ? "day" : "days"}`,
        },
    ];
    const hiddenNumbers = v2HiddenNumbers(arrange, numberItems, "hero");
    return (
        <ArrangeGrid>
            {arrange.shown.map((id) => {
                switch (id) {
                    case "hero":
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta={periodMeta}
                                title="Watch time"
                            >
                                <V2Numbers arrange={arrange} items={numberItems} scope="hero" />
                                <V2Box className="mt-3">
                                    <div className="h-40 md:h-56">{chart}</div>
                                </V2Box>
                            </ArrangeSection>
                        );
                    case "members":
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta={String(members.length)}
                                title="Members"
                            >
                                <V2Box>
                                    {isLoading ? (
                                        <Empty>Loading…</Empty>
                                    ) : members.length === 0 ? (
                                        <Empty>No watch activity in this period.</Empty>
                                    ) : (
                                        // One grid for every row: names show in full and the bars still line up.
                                        <div className="grid grid-cols-[auto_fit-content(55%)_minmax(3rem,1fr)_auto] gap-x-3">
                                            {members.map((m) => (
                                                <div
                                                    className="col-span-4 grid grid-cols-subgrid items-center py-2"
                                                    key={m.id}
                                                    title={`${m.movies} movies · ${m.series} shows`}
                                                >
                                                    {avatar({
                                                        avatarUrl: m.avatarUrl,
                                                        email: m.email,
                                                        id: m.id,
                                                        useGravatar: m.useGravatar,
                                                        username: m.name,
                                                    })}
                                                    <b className="min-w-[84px] break-words text-[14px] sm:min-w-[110px]">
                                                        {m.name}
                                                    </b>
                                                    <div className="h-2.5 min-w-0 rounded-full bg-surface-hover">
                                                        <div
                                                            className="h-full rounded-full"
                                                            style={{
                                                                background:
                                                                    "linear-gradient(90deg, var(--color-primary), var(--color-secondary))",
                                                                width: `${Math.max(3, Math.round((m.watchTime / top) * 100))}%`,
                                                            }}
                                                        />
                                                    </div>
                                                    <span className="shrink-0 text-right text-[13px] text-muted sm:w-[170px]">
                                                        {metricsWatched(m.watchTime)}
                                                        <span className="max-sm:hidden">
                                                            {m.streak > 0
                                                                ? ` · ${m.streak}-day streak`
                                                                : ""}
                                                        </span>
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </V2Box>
                            </ArrangeSection>
                        );
                    case "recap":
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta="the year in one card"
                                title="Recap"
                            >
                                <YearInReviewCard />
                            </ArrangeSection>
                        );
                    case "taste":
                        if (tasteProfiles.length === 0) {
                            return null;
                        }
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                cards
                                id={id}
                                key={id}
                                meta="what each person leans to"
                                title="Taste"
                            >
                                <V2Tiles stretch={{ arrange, id }} wide={2}>
                                    {tasteProfiles.map((p) => {
                                        const mins = Math.round(p.totalSeconds / 60);
                                        return (
                                            <V2Box className="flex flex-col gap-3" key={p.user.id}>
                                                <div className="flex items-center gap-3">
                                                    {avatar(p.user, "md")}
                                                    <div className="min-w-0">
                                                        <p className="break-words font-semibold text-default">
                                                            {p.user.username}
                                                        </p>
                                                        <p className="text-muted text-xs">
                                                            {metricsWatched(mins)} · {p.movieCount}{" "}
                                                            movies · {p.seriesCount} shows
                                                        </p>
                                                    </div>
                                                </div>
                                                {p.topGenres.length > 0 && (
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {p.topGenres.map((g) => (
                                                            <span
                                                                className="rounded-md bg-primary-muted px-2 py-0.5 font-medium text-[11px] text-primary"
                                                                key={g.genre}
                                                            >
                                                                {g.genre}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                                {p.topTitles.length > 0 && (
                                                    <ScrollRow className="flex gap-2 pb-1">
                                                        {p.topTitles.map((t) => (
                                                            <div
                                                                className="w-14 shrink-0"
                                                                key={t.key}
                                                                title={t.name}
                                                            >
                                                                <div className="h-20 w-14 overflow-hidden rounded-lg border border-default bg-surface-hover">
                                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                    {t.poster && (
                                                                        <img
                                                                            alt={t.name}
                                                                            className="h-full w-full object-cover"
                                                                            decoding="async"
                                                                            height={300}
                                                                            loading="lazy"
                                                                            src={t.poster}
                                                                            width={200}
                                                                        />
                                                                    )}
                                                                </div>
                                                                <p className="mt-1 break-words text-[10px] text-muted">
                                                                    {t.name}
                                                                </p>
                                                            </div>
                                                        ))}
                                                    </ScrollRow>
                                                )}
                                                {p.tasteTwin && (
                                                    <div className="mt-auto flex items-center gap-2 border-default border-t pt-2">
                                                        <span className="text-muted text-xs">
                                                            Closest match
                                                        </span>
                                                        {avatar(p.tasteTwin.user, "xs")}
                                                        <span className="min-w-0 break-words font-medium text-default text-xs">
                                                            {p.tasteTwin.user.username}
                                                        </span>
                                                        <Badge size="sm" variant="primary">
                                                            {p.tasteTwin.similarity}%
                                                        </Badge>
                                                    </div>
                                                )}
                                            </V2Box>
                                        );
                                    })}
                                </V2Tiles>
                            </ArrangeSection>
                        );
                    case "overlap":
                        if (tasteOverlap.length === 0) {
                            return null;
                        }
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta="shared watch time between members"
                                title="Taste overlap"
                            >
                                <div className="space-y-3">
                                    {tasteOverlap.map((pair) => (
                                        <V2Box key={`${pair.userA.id}-${pair.userB.id}`}>
                                            <div className="mb-3 flex flex-wrap items-center gap-3">
                                                {avatar(pair.userA)}
                                                <span className="min-w-0 break-words font-medium text-default text-sm">
                                                    {pair.userA.username}
                                                </span>
                                                <Badge variant="primary">
                                                    {pair.similarity}% overlap
                                                </Badge>
                                                <span className="min-w-0 break-words font-medium text-default text-sm">
                                                    {pair.userB.username}
                                                </span>
                                                {avatar(pair.userB)}
                                            </div>
                                            <ScrollRow className="flex gap-2 pb-1">
                                                {pair.shared.map((item) => (
                                                    <div
                                                        className="w-16 shrink-0"
                                                        key={item.key}
                                                        title={item.name || undefined}
                                                    >
                                                        <div className="h-24 w-16 overflow-hidden rounded-lg border border-default bg-surface-hover">
                                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                                            {item.poster && (
                                                                <img
                                                                    alt={item.name || ""}
                                                                    className="h-full w-full object-cover"
                                                                    decoding="async"
                                                                    height={300}
                                                                    loading="lazy"
                                                                    src={item.poster}
                                                                    width={200}
                                                                />
                                                            )}
                                                        </div>
                                                        <p className="mt-1 break-words text-muted text-xs">
                                                            {item.name}
                                                        </p>
                                                    </div>
                                                ))}
                                            </ScrollRow>
                                        </V2Box>
                                    ))}
                                </div>
                            </ArrangeSection>
                        );
                    default:
                        return null;
                }
            })}
            <HiddenTray arrange={arrange} extra={hiddenNumbers} labelOf={labelOf} />
        </ArrangeGrid>
    );
}

/* -------------------------------------------------------------- Content */

export function MetricsContentV2({
    arrange,
    isLoading,
    error,
    onRetry,
    periodKey,
    data,
    contentChart,
}: {
    arrange: PageArrange;
    isLoading: boolean;
    error: boolean;
    /** Fetches the numbers again after a failure. */
    onRetry?: () => void;
    /** Resets the lists inside when the period changes. */
    periodKey: string;
    data: MetricsData | null;
    /** The movies-and-shows chart, already holding its own loading and empty words. */
    contentChart: ReactNode;
}) {
    const admin = data?.admin;
    const movies = data?.summary?.totalMovies || 0;
    const shows = data?.summary?.totalShows || 0;
    const share = movies + shows > 0 ? Math.round((movies / (movies + shows)) * 100) : 0;
    const mostWatched = admin?.topItems?.series?.[0]?.name;
    const numberItems: V2NumberItem[] = [
        { label: "Movies watched", value: isLoading ? "…" : String(movies) },
        { label: "Shows watched", value: isLoading ? "…" : String(shows) },
        { label: "Most watched", value: isLoading ? "…" : mostWatched || "N/A" },
        {
            label: "Binge sessions",
            value: isLoading ? "…" : String(admin?.interestingMetrics?.totalBingeSessions || 0),
        },
    ];
    const hiddenNumbers = v2HiddenNumbers(arrange, numberItems, "numbers");
    return (
        <ArrangeGrid>
            {arrange.shown.map((id) => {
                switch (id) {
                    case "numbers":
                        return (
                            <ArrangePanel
                                arrange={arrange}
                                id={id}
                                key={id}
                                label="Numbers"
                                ownHeading={false}
                            >
                                <V2Numbers arrange={arrange} items={numberItems} scope="numbers" />
                            </ArrangePanel>
                        );
                    case "top":
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta="most watched, and the binges"
                                title="Top titles"
                            >
                                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                    <V2Box>
                                        <b className="mb-3 block">Most watched</b>
                                        {admin?.topItems ? (
                                            <TopItemsSection
                                                key={periodKey}
                                                movies={admin.topItems.movies}
                                                series={admin.topItems.series}
                                            />
                                        ) : (
                                            <Empty>No top items data available</Empty>
                                        )}
                                    </V2Box>
                                    <V2Box>
                                        <b className="mb-3 block">Binges</b>
                                        {admin?.watchVelocity ? (
                                            <BingeWatchesSection
                                                items={admin.watchVelocity}
                                                key={periodKey}
                                            />
                                        ) : (
                                            <Empty>No binge watch data available</Empty>
                                        )}
                                    </V2Box>
                                </div>
                            </ArrangeSection>
                        );
                    case "engagement":
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta="by hour, and movies against shows"
                                title="When people watch"
                            >
                                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                    <V2Box>
                                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                                            <b>By hour</b>
                                            <div className="flex items-center gap-2">
                                                <Badge variant="secondary">
                                                    Average session{" "}
                                                    {admin?.engagement?.averageSessionMinutes || 0}{" "}
                                                    min
                                                </Badge>
                                                <Badge variant="secondary">
                                                    Binges {admin?.engagement?.bingeSessions || 0}
                                                </Badge>
                                            </div>
                                        </div>
                                        {admin?.engagement && (
                                            <HourlyHeatmap
                                                hourlyActivity={admin.engagement.hourlyActivity}
                                                peakHour={admin.engagement.peakHour}
                                            />
                                        )}
                                    </V2Box>
                                    <V2Box>
                                        <b className="mb-3 block">Movies and shows</b>
                                        <div
                                            className="flex h-3.5 overflow-hidden rounded-full"
                                            style={{ background: "var(--color-chart-2)" }}
                                        >
                                            <span
                                                style={{
                                                    background: "var(--color-chart-1)",
                                                    width: `${share}%`,
                                                }}
                                            />
                                        </div>
                                        <div className="mt-2 mb-4 text-[13px] text-muted">
                                            Movies {share}% · Shows{" "}
                                            {movies + shows > 0 ? 100 - share : 0}%
                                        </div>
                                        <div className="h-40 md:h-52">
                                            {error ? (
                                                <div className="flex h-full flex-col items-center justify-center gap-1.5 text-muted text-sm">
                                                    <span>Couldn’t load this chart.</span>
                                                    {onRetry && (
                                                        <button
                                                            className="font-medium text-primary hover:underline"
                                                            onClick={onRetry}
                                                            type="button"
                                                        >
                                                            Try again
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                contentChart
                                            )}
                                        </div>
                                    </V2Box>
                                </div>
                            </ArrangeSection>
                        );
                    default:
                        return null;
                }
            })}
            <HiddenTray arrange={arrange} extra={hiddenNumbers} labelOf={labelOf} />
        </ArrangeGrid>
    );
}

/* ---------------------------------------------------------------- Admin */

export function MetricsAdminV2({
    arrange,
    isLoading,
    data,
    joinsChart,
    joinsTotal,
}: {
    arrange: PageArrange;
    isLoading: boolean;
    data: MetricsData | null;
    /** The joins chart, drawn only when there are joins. */
    joinsChart: ReactNode;
    joinsTotal: number;
}) {
    const router = useRouter();
    const admin = data?.admin;
    const im = admin?.interestingMetrics;
    const drifting: AtRiskUser[] = admin?.userLifecycle
        ? [...admin.userLifecycle.criticalRisk, ...admin.userLifecycle.atRisk]
        : [];
    const driftWords = (u: AtRiskUser): { tone: V2Tone; words: string } =>
        u.neverWatched
            ? { tone: "bad", words: "Never watched" }
            : {
                  tone: u.daysInactive >= 60 ? "bad" : "warn",
                  words: `Quiet ${u.daysInactive} days`,
              };
    const health = admin?.serverHealth;
    const healthTone: V2Tone =
        health?.status === "healthy"
            ? "ok"
            : health?.status === "warning"
              ? "warn"
              : health?.status
                ? "bad"
                : "off";
    const healthWords =
        health?.status === "healthy"
            ? "Healthy"
            : health?.status === "warning"
              ? "Needs a look"
              : health?.status
                ? "Needs a fix"
                : "Unknown";
    const numberItems: V2NumberItem[] = [
        { label: "Busiest hour", value: isLoading ? "…" : `${im?.mostActiveHour || 0}:00` },
        {
            label: "Watched at weekends",
            value: isLoading ? "…" : `${(im?.weekendWatchPercentage || 0).toFixed(1)}%`,
        },
        {
            label: "Finished what they started",
            value: isLoading ? "…" : `${(im?.completionRate || 0).toFixed(1)}%`,
        },
        {
            label: "Average session",
            value: isLoading ? "…" : metricsWatched(Math.round(im?.avgSessionDuration || 0)),
        },
    ];
    const hiddenNumbers = v2HiddenNumbers(arrange, numberItems, "numbers");
    return (
        <ArrangeGrid>
            {arrange.shown.map((id) => {
                switch (id) {
                    case "numbers":
                        return (
                            <ArrangePanel
                                arrange={arrange}
                                id={id}
                                key={id}
                                label="Numbers"
                                ownHeading={false}
                            >
                                <V2Numbers arrange={arrange} items={numberItems} scope="numbers" />
                            </ArrangePanel>
                        );
                    case "joins":
                        if (!data?.userJoins?.byDay || data.userJoins.byDay.length === 0) {
                            return null;
                        }
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta={`${joinsTotal} new in total`}
                                title="Joined over time"
                            >
                                <V2Box>
                                    <div className="h-40 md:h-56">{joinsChart}</div>
                                </V2Box>
                            </ArrangeSection>
                        );
                    case "lifecycle":
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta={String(drifting.length)}
                                title="Who might drift away"
                            >
                                <div className="v2-list">
                                    {drifting.length === 0 ? (
                                        <Empty>No one is drifting away. Everyone is active.</Empty>
                                    ) : (
                                        drifting.map((u) => {
                                            const st = driftWords(u);
                                            return (
                                                <div className="v2-row" key={u.id}>
                                                    <UserAvatar
                                                        email={u.email}
                                                        name={u.username}
                                                        size="md"
                                                        userId={u.id}
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <b className="block break-words text-default">
                                                            {u.username}
                                                        </b>
                                                        <div className="break-words text-[12.5px] text-muted">
                                                            {u.lastActivity
                                                                ? `last watched ${new Date(u.lastActivity).toLocaleDateString()}`
                                                                : u.email}
                                                        </div>
                                                        {/* On a phone the status sits under the name, so the date isn't cut off. */}
                                                        <div className="mt-1 sm:hidden">
                                                            <V2Status tone={st.tone}>
                                                                {st.words}
                                                            </V2Status>
                                                        </div>
                                                    </div>
                                                    <span className="max-sm:hidden">
                                                        <V2Status tone={st.tone}>
                                                            {st.words}
                                                        </V2Status>
                                                    </span>
                                                    <V2Button
                                                        onClick={() =>
                                                            router.push(`/users/${u.id}`)
                                                        }
                                                    >
                                                        Open
                                                    </V2Button>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                                {admin?.userLifecycle && (
                                    <V2Box className="mt-4">
                                        <b className="mb-3 block">Keeping people</b>
                                        <UserLifecycleCard
                                            lifecycle={admin.userLifecycle}
                                            userJoins={data?.userJoins?.byDay || []}
                                        />
                                    </V2Box>
                                )}
                            </ArrangeSection>
                        );
                    case "health":
                        return (
                            <ArrangeSection
                                actions={<V2Status tone={healthTone}>{healthWords}</V2Status>}
                                arrange={arrange}
                                id={id}
                                key={id}
                                title="Server health"
                            >
                                <V2Box>
                                    {health ? (
                                        <ServerHealthDashboard
                                            checks={health.checks}
                                            metrics={health.metrics}
                                            status={health.status}
                                        />
                                    ) : (
                                        <Empty>Nothing to show yet.</Empty>
                                    )}
                                </V2Box>
                            </ArrangeSection>
                        );
                    case "addons":
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={id}
                                key={id}
                                meta={`${admin?.addonAnalytics?.totalAddons || 0} in all`}
                                title="Addons"
                            >
                                <V2Box>
                                    {admin?.addonAnalytics ? (
                                        <AddonPerformanceCard
                                            activeAddons={admin.addonAnalytics.activeAddons}
                                            byResource={admin.addonAnalytics.byResource}
                                            topAddons={admin.addonAnalytics.topAddons}
                                            totalAddons={admin.addonAnalytics.totalAddons}
                                        />
                                    ) : (
                                        <Empty>Nothing to show yet.</Empty>
                                    )}
                                </V2Box>
                            </ArrangeSection>
                        );
                    default:
                        return null;
                }
            })}
            <HiddenTray arrange={arrange} extra={hiddenNumbers} labelOf={labelOf} />
        </ArrangeGrid>
    );
}

/* --------------------------------------------------------------- Health */

export interface MetricsHealthPart {
    /** What to do or see about it (issues with their ignore buttons, ignored items); drawn under the part when present. */
    body?: ReactNode;
    key: string;
    line: string;
    title: string;
    tone: V2Tone;
    words: string;
}

export function MetricsHealthV2({
    health,
    parts,
    refreshing,
    onRefresh,
    timeAgo,
    extra,
}: {
    health: HealthStatus;
    parts: MetricsHealthPart[];
    refreshing: boolean;
    onRefresh: () => void;
    timeAgo: (iso: string | null) => string;
    /** Under everything else (the database size). */
    extra?: ReactNode;
}) {
    const well = health.overall === "healthy";
    return (
        <div className="space-y-6">
            <V2Box className="flex flex-wrap items-center gap-4">
                <span
                    className="shrink-0 rounded-full"
                    style={{
                        background: well
                            ? "var(--color-success, #22c55e)"
                            : "var(--color-warning, #f59e0b)",
                        boxShadow: `0 0 0 6px color-mix(in srgb, ${well ? "var(--color-success, #22c55e)" : "var(--color-warning, #f59e0b)"} 20%, transparent)`,
                        height: 14,
                        width: 14,
                    }}
                />
                <div className="min-w-[180px] flex-1">
                    <div className="font-bold text-[20px]">
                        {well ? "Everything is working" : "Something needs a look"}
                    </div>
                    <div className="text-[13px] text-muted">
                        Checked {timeAgo(health.checkedAt)}
                        {well ? "" : " · the parts below show what to fix"}
                    </div>
                </div>
                <V2Button
                    disabled={refreshing}
                    icon={
                        <ArrowPathIcon className={`w-4 h-4${refreshing ? "animate-spin" : ""}`} />
                    }
                    onClick={onRefresh}
                >
                    {refreshing ? "Checking" : "Check now"}
                </V2Button>
            </V2Box>

            <section aria-label="Parts">
                <Heading meta={String(parts.length)} title="Parts" />
                <div className="v2-list">
                    {parts.map((p) => (
                        <div className="border-default border-t first:border-t-0" key={p.key}>
                            <div className="v2-row" style={{ borderTop: 0 }}>
                                <div className="min-w-0 flex-1">
                                    <b className="block text-default">{p.title}</b>
                                    <div className="break-words text-[12.5px] text-muted">
                                        {p.line}
                                    </div>
                                </div>
                                <V2Status tone={p.tone}>{p.words}</V2Status>
                            </div>
                            {p.body && <div className="px-4 pb-3">{p.body}</div>}
                        </div>
                    ))}
                </div>
            </section>

            {health.timeline.length > 0 && (
                <section aria-label="Incidents">
                    <Heading meta="most recent first" title="Incidents" />
                    <div className="v2-list max-h-80 overflow-y-auto">
                        {health.timeline.map((e) => (
                            <div className="v2-row" key={e.id}>
                                <V2Status tone={e.status === "up" ? "ok" : "bad"}>
                                    {e.status === "up" ? "Fixed" : "Down"}
                                </V2Status>
                                <div className="min-w-0 flex-1">
                                    <b className="block break-words text-default">{e.title}</b>
                                    {e.detail && (
                                        <div className="break-words text-[12.5px] text-muted">
                                            {e.detail}
                                        </div>
                                    )}
                                </div>
                                <span className="shrink-0 text-[12.5px] text-muted capitalize">
                                    {e.source}
                                </span>
                                <span
                                    className="shrink-0 text-[12.5px] text-muted"
                                    title={new Date(e.at).toLocaleString()}
                                >
                                    {timeAgo(e.at)}
                                </span>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {health.mismatchCount > 0 && (
                <V2Box>
                    <V2Status tone="warn">
                        {health.mismatchCount} title{health.mismatchCount === 1 ? "" : "s"} streamed
                        but not recorded
                    </V2Status>
                    <div className="mt-1 text-[13px] text-muted">
                        No connected account recorded {health.mismatchCount === 1 ? "it" : "them"}.
                        The notification bell has the details.
                    </div>
                </V2Box>
            )}

            {extra}
        </div>
    );
}
