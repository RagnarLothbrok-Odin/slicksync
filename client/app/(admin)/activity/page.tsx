"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    ActivityCardMenu,
    type MenuTarget,
    type MenuWatcher,
    useCardMenuPress,
} from "@/components/activity/ActivityCardMenu";
import {
    ActivityFilterBar,
    type ActivityFilters,
    EMPTY_FILTERS,
    filtersFromParams,
    filtersToParams,
    SOURCE_LABELS,
    SOURCE_ORDER,
    sourceOf,
} from "@/components/activity/ActivityFilterBar";
import { DroppedShowsPanel } from "@/components/activity/DroppedShowsPanel";
import { Header } from "@/components/layout/Header";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVPageProvider } from "@/components/tv/TVPageProvider";
import {
    Badge,
    Button,
    Card,
    MediaDetailModal,
    PageToolbar,
    SearchInput,
    UserAvatar,
} from "@/components/ui";
import { LoadError } from "@/components/ui/LoadState";
import { MetricStrip } from "@/components/ui/MetricStrip";
import { Freshness, PlaybackFreshnessLine } from "@/components/ui/PlaybackFreshness";
import { toast } from "@/components/ui/Toast";
import { showDeletedWithUndo } from "@/components/ui/undoToast";
import type { Addon } from "@/lib/api";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { playbackPresentation } from "@/lib/playback";
import { useTheme } from "@/lib/theme";

// Apps whose sign-in is a household of profiles.
const HOUSEHOLD_SOURCES = new Set(["aiostreams", "aiometadata"]);
const MAIN_PREFIX = "main:";
const mainProfileKey = (userId: string) => `${MAIN_PREFIX}${userId}`;

import {
    NEBULA_GLASS_CLASS,
    NebulaGlassStripe,
    NebulaPageHeading,
    nebulaGlassStyle,
} from "@/components/layout/NebulaTopbar";
import { PageSection, StaggerContainer, StaggerItem } from "@/components/layout/PageContainer";
import {
    ArrangeBar,
    ArrangeButton,
    ArrangeControls,
    ArrangeSection,
    HiddenTray,
} from "@/components/ui/Arrange";
import { ResetSaved } from "@/components/ui/ResetSaved";
import { CardsSkeleton } from "@/components/ui/Skeleton";
import { NowPlayingV2, StatusRow } from "@/components/v2/DashboardV2";
import { V2Button } from "@/components/v2/V2Bits";
import { V2Numbers } from "@/components/v2/V2Detail";
import { startAdaptivePoll } from "@/lib/adaptivePoll";
import { api, type Group, type Invitation, type InviteRequest, type MetricsData } from "@/lib/api";
import { type PageArrange, usePageArrangement, usePageDesign, useSavedFilter } from "@/lib/arrange";
import { useLastKnown } from "@/lib/hooks/useLastKnown";
import { useLayoutMode } from "@/lib/layout-mode";
import { useDefaultViewMode } from "@/lib/viewMode";

// Activity's tabs, in their default order. The account can reorder and hide
// them (Arrange); the page opens on the first one it kept.
const ACTIVITY_TABS = ["watch", "dropped", "tasks", "invites", "proxy"] as const;
const ACTIVITY_TAB_LABELS: Record<string, string> = {
    dropped: "Graveyard",
    invites: "Invites",
    proxy: "Proxy",
    tasks: "Tasks",
    watch: "Watched",
};

import {
    ArchiveBoxIcon,
    ArrowPathIcon,
    CalendarIcon,
    CheckCircleIcon,
    ClockIcon,
    EnvelopeIcon,
    ExclamationTriangleIcon,
    EyeIcon,
    EyeSlashIcon,
    FilmIcon,
    FolderIcon,
    PauseIcon,
    PlayIcon,
    PuzzlePieceIcon,
    ShieldCheckIcon,
    TvIcon,
    UserIcon,
    UsersIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { usePersonalFeatures } from "@/lib/hooks/usePersonalFeatures";
import { posterSrcSet, posterUrl } from "@/lib/posterUrl";

// Activity types
type ActivityType = "watch" | "pause" | "complete" | "sync";
type ContentType = "movie" | "series";

// Display labels for ActivityItem.debridService values - mirrors
// server/utils/debridDetection.js's DEBRID_LABELS. Duplicated rather than
// shared since server utils aren't importable into client bundles; keep
// these two lists in sync when adding a new recognized service.
const DEBRID_SERVICE_LABELS: Record<string, string> = {
    torbox: "TorBox",
};

interface ActivityItem {
    // Grid view only (see buildGridWatchers below) - other distinct users who
    // watched this SAME content on the SAME day, oldest first. Set only on the
    // most-recent activity for that content+day; the earlier ones are omitted
    // from the grid entirely (still present in list view/stats, unchanged).
    additionalWatchers?: Array<{
        userId: string;
        userName: string;
        userEmail?: string;
        userColorIndex?: number;
        userAvatarUrl?: string | null;
        userUseGravatar?: boolean;
    }>;
    completed?: boolean | null; // real completion: true = finished, false = started/dropped, null/undefined = unknown
    contentId: string;
    contentName: string;
    contentType: ContentType;
    // True for a card rebuilt from a per-day watch record, which carries a date
    // but no time of day. Such a card renders the date alone rather than a
    // 12:00 AM that would read as a real viewing time.
    dateOnly?: boolean;
    debridService?: string; // e.g. "torbox" - only set when confidently detected via the AIOStreams proxy (see server/utils/debridDetection.js). Absent doesn't mean "not debrid".
    durationSeconds?: number; // Watch duration in seconds
    endTime?: Date; // End time (if session is complete)
    episode?: number;
    episodeName?: string;
    id: string;
    isActive?: boolean; // True if still watching
    isSynthetic?: boolean;
    poster?: string;
    profileLabel?: string; // Nuvio or Stremio profile name this was watched under, if known
    progress?: number;
    requestCount?: number; // Number of individual requests merged into this session (from AIOStreams proxy stats)
    rewatchCount?: number; // movies only: times watched to the end again after first completion (0 = first watch)
    season?: number;
    timestamp: Date; // Start time of the session
    type: ActivityType;
    userAvatarUrl?: string | null;
    userColorIndex?: number;
    userEmail?: string;
    userId: string;
    userName: string;
    userProvider?: string; // the person's own provider, for the "Watched on" filter
    userUseGravatar?: boolean;
    videoId?: string; // the episode, for a show (Remove from Activity takes just that one)
}

// Invite history types
interface InviteHistoryItem {
    action: "created" | "used" | "expired" | "deleted";
    groupColor?: string;
    groupName: string;
    id: string;
    inviteCode: string;
    timestamp: Date;
    userName?: string;
}

// Helper to transform metrics data to activity items
// History = completed DB sessions (endTime set, durationSeconds > 0), merged
// with recentActivity (movie/episode watch history from a separate, more
// reliable pipeline) for anything sessions missed — deduplicated by
// user+item so a watch caught by both isn't shown twice.
// Now Playing = handled separately (DB sessions with no endTime)
// startedPlaying = never shown
function transformMetricsToActivity(metrics: MetricsData | null): ActivityItem[] {
    if (!metrics) {
        return [];
    }

    const activities: ActivityItem[] = [];
    // Keyed by user + item + DAY, not just user + item. This set exists to stop
    // one viewing appearing twice when both a WatchSession and the
    // WatchActivity-derived feed describe it - which is per-occasion, so it has
    // to be scoped to the day. Without the day, a film watched on three separate
    // days collapsed into one card, and rewatching it appeared to MOVE the card
    // to the newest day instead of adding one.
    //
    // Local date parts rather than toISOString(): these timestamps render in the
    // viewer's local timezone, so a UTC day key would file a late-evening watch
    // under the following day and fail to match the card it should dedupe with.
    const dayKeyOf = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    // The card each key produced, so a later entry for the same viewing can
    // improve it rather than only being dropped.
    const seenUserItemKeys = new Map<string, ActivityItem | null>();

    if (metrics.watchSessions && metrics.watchSessions.length > 0) {
        metrics.watchSessions.forEach((session) => {
            // Only completed sessions: must have endTime set
            if (!session.endTime) {
                return;
            }
            // Must have a real tracked duration. History is owned entirely by the
            // native pipeline, which records every source (including usenet) with a
            // real title, poster and duration. The proxy writes no history, so any
            // 0-duration row here is a leftover presence marker from an older build
            // and would only show as a blank duplicate of the native card.
            if ((session.durationSeconds || 0) <= 0) {
                return;
            }

            const sessionCard: ActivityItem = {
                contentId: session.item.id,
                contentName: session.item.name,
                contentType: (session.item.type === "movie" ? "movie" : "series") as ContentType,
                durationSeconds: session.durationSeconds,
                endTime: new Date(session.endTime),
                episode: session.item.episode ?? undefined,
                id: session.id,
                isActive: false,
                isSynthetic: false,
                poster: session.item.poster,
                requestCount: session.requestCount ?? undefined,
                season: session.item.season ?? undefined,
                timestamp: new Date(session.startTime),
                type: "complete" as ActivityType,
                userAvatarUrl: session.user.useGravatar ? null : (session.user.avatarUrl ?? null),
                userColorIndex: session.user.colorIndex,
                userEmail: session.user.email,
                userId: session.user.id,
                userName: session.user.username,
                userUseGravatar: !!session.user.useGravatar,
                videoId: session.videoId || undefined,
            };
            seenUserItemKeys.set(
                `${session.user.id}:${session.item.id}:${session.videoId || ""}:${dayKeyOf(new Date(session.startTime))}`,
                sessionCard
            );
            activities.push(sessionCard);
        });
    }

    // Merge in the reliable WatchActivity-derived feed (movies + episodes),
    // skipping anything already represented by a session above for the same
    // user+item so a watch that happened to be caught by both systems isn't
    // shown twice. This feed has no per-event duration of its own, but the
    // backend backfills durationSeconds onto an entry when it can match it to
    // a native WatchSession (mergeCrossPipelineDuplicates) - carry that
    // through when present; the UI already hides the badge cleanly when it's
    // undefined (see the render logic below).
    if (metrics.recentActivity && metrics.recentActivity.length > 0) {
        metrics.recentActivity.forEach((entry) => {
            // videoId is part of the key, not just item.id: for a series item.id is
            // the SHOW, so two episodes watched the same day would otherwise collide
            // and the second would be silently dropped.
            // An earlier day of a title carries the date alone: placed on that
            // date here, wherever the viewer is, never shifted by a timezone.
            const dayOnly = (entry as { dateOnly?: boolean; day?: string }).dateOnly
                ? (entry as { day?: string }).day
                : undefined;
            const dayParts = dayOnly ? dayOnly.split("-").map(Number) : null;
            const entryTime =
                dayParts && dayParts.length === 3 && dayParts.every(Number.isFinite)
                    ? new Date(dayParts[0], dayParts[1] - 1, dayParts[2], 12)
                    : new Date(entry.watchedAt);
            const key = `${entry.user.id}:${entry.item.id}:${entry.videoId || ""}:${dayKeyOf(entryTime)}`;
            if (seenUserItemKeys.has(key)) {
                // Same viewing, already on the page from its session - but a session
                // only holds its latest sitting, while this entry carries the whole
                // day's watched time. Keep the card and show the larger figure
                // (never the sum: both describe the same viewing).
                const shown = seenUserItemKeys.get(key);
                if (shown && (entry.durationSeconds || 0) > (shown.durationSeconds || 0)) {
                    shown.durationSeconds = entry.durationSeconds;
                }
                return;
            }
            // Recorded, not just tested: the feed can now legitimately carry several
            // entries for the same title on DIFFERENT days, so without adding each
            // key the same day could still slip through twice.
            seenUserItemKeys.set(key, null);

            activities.push({
                completed: entry.completed ?? null,
                contentId: entry.item.id,
                contentName: entry.item.name,
                contentType: (entry.item.type === "movie" ? "movie" : "series") as ContentType,
                dateOnly: (entry as { dateOnly?: boolean }).dateOnly ?? false,
                debridService: entry.debridService,
                durationSeconds:
                    entry.durationSeconds && entry.durationSeconds > 0
                        ? entry.durationSeconds
                        : undefined,
                endTime: entryTime,
                episode: entry.item.episode ?? undefined,
                episodeName: entry.episodeName ?? undefined,
                id: `activity-${entry.user.id}-${entry.item.id}-${entry.videoId || "movie"}-${entry.watchedAtTimestamp}`,
                isActive: false,
                isSynthetic: false,
                poster: entry.item.poster,
                profileLabel: entry.profileLabel ?? undefined,
                rewatchCount: entry.rewatchCount ?? 0,
                season: entry.item.season ?? undefined,
                timestamp: entryTime,
                type: "complete" as ActivityType,
                userAvatarUrl: entry.user.useGravatar ? null : (entry.user.avatarUrl ?? null),
                userColorIndex: entry.user.colorIndex,
                userEmail: entry.user.email,
                userId: entry.user.id,
                userName: entry.user.username,
                // A Jellyfin login is placed by its kind of server (Jellyfin,
                // AIOStreams, AIOMetadata) for the "Watched on" filter.
                userProvider:
                    entry.user.providerType === "jellyfin"
                        ? (entry.user as { jellyfinServerKind?: string | null })
                              .jellyfinServerKind || "jellyfin"
                        : entry.user.providerType,
                userUseGravatar: !!entry.user.useGravatar,
                videoId: entry.videoId || undefined,
            });
        });
    }

    // Every card gets its person's provider, whichever pipeline it came from,
    // for the "Watched on" filter. History entries carry it.
    const providerByUser = new Map<string, string>();
    for (const entry of metrics.recentActivity || []) {
        if (entry.user?.providerType) {
            providerByUser.set(
                entry.user.id,
                entry.user.providerType === "jellyfin"
                    ? (entry.user as { jellyfinServerKind?: string | null }).jellyfinServerKind ||
                          "jellyfin"
                    : entry.user.providerType
            );
        }
    }
    for (const a of activities) {
        if (!a.userProvider) {
            a.userProvider = providerByUser.get(a.userId);
        }
    }

    // Sort by timestamp, most recent first
    return activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
}

// Format duration in a human-readable way
function formatDuration(seconds: number): string {
    if (seconds < 60) {
        return `${seconds}s`;
    }
    // Whole minutes first, then hours: rounding the leftover minutes on their
    // own turned 1h 59m 51s into "1h 60m".
    const total = Math.round(seconds / 60);
    if (total < 60) {
        return `${total}m`;
    }
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

// Format fractional hours in a human-readable way (Xh Xm)
function formatHours(hours: number): string {
    if (hours === 0) {
        return "0h";
    }
    const total = Math.round(hours * 60);
    const h = Math.floor(total / 60);
    const m = total % 60;

    if (h === 0) {
        return `${m}m`;
    }
    if (m === 0) {
        return `${h}h`;
    }
    return `${h}h ${m}m`;
}

// Format time for display (e.g., "2:30 PM")
function formatTime(date: Date): string {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// Task history types
type TaskStatus = "success" | "failed" | "partial";
type TaskType = "sync_users" | "sync_groups" | "backup" | "reload_addons" | "import";

interface TaskHistoryItem {
    details: {
        total?: number;
        success?: number;
        failed?: number;
        groupName?: string;
        userName?: string;
        filename?: string;
    };
    duration: number; // in seconds
    id: string;
    status: TaskStatus;
    timestamp: Date;
    type: TaskType;
}

// Helper to transform invitations to invite history
function transformInvitationsToHistory(
    invitations: Invitation[] | null,
    groups: Group[] | null
): InviteHistoryItem[] {
    if (!invitations) {
        return [];
    }

    const history: InviteHistoryItem[] = [];
    const groupMap = new Map((groups || []).map((g) => [g.id, g]));

    invitations.forEach((inv) => {
        const group = inv.groupId ? groupMap.get(inv.groupId) : null;
        const code = inv.code || inv.inviteCode || "";

        // Add created event
        history.push({
            action: "created" as const,
            groupColor: group?.color,
            groupName: group?.name || "No Group",
            id: `created-${inv.id}`,
            inviteCode: code,
            timestamp: new Date(inv.createdAt),
        });

        // Add used events from requests
        if (inv.requests && Array.isArray(inv.requests)) {
            inv.requests
                .filter((req) => req.status === "accepted")
                .forEach((req) => {
                    history.push({
                        action: "used" as const,
                        groupColor: group?.color,
                        groupName: group?.name || "No Group",
                        id: `used-${inv.id}-${req.id}`,
                        inviteCode: code,
                        timestamp: new Date(req.respondedAt || req.createdAt),
                        userName: req.username || req.email,
                    });
                });
        }

        // Check if expired
        if (inv.expiresAt && new Date(inv.expiresAt) < new Date()) {
            history.push({
                action: "expired" as const,
                groupColor: group?.color,
                groupName: group?.name || "No Group",
                id: `expired-${inv.id}`,
                inviteCode: code,
                timestamp: new Date(inv.expiresAt),
            });
        }
    });

    // Sort by timestamp, most recent first
    return history.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
}

// Task history data - will be fetched from API when endpoint is available
const taskHistory: TaskHistoryItem[] = [];

// Helper functions
function formatTimestamp(date: Date): string {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) {
        return "Just now";
    }
    if (diffMins < 60) {
        return `${diffMins}m ago`;
    }
    if (diffHours < 24) {
        return `${diffHours}h ago`;
    }
    if (diffDays === 1) {
        return "Yesterday";
    }
    return `${diffDays} days ago`;
}

// Helper to get date key for grouping (YYYY-MM-DD format)
function getDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

// Helper to format date header (Today, Yesterday, or formatted date)
function formatDateHeader(dateKey: string): string {
    const today = new Date();
    const todayKey = getDateKey(today);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = getDateKey(yesterday);

    if (dateKey === todayKey) {
        return "Today";
    }
    if (dateKey === yesterdayKey) {
        return "Yesterday";
    }

    const date = new Date(`${dateKey}T00:00:00`);
    return date.toLocaleDateString("en-US", {
        day: "numeric",
        month: "long",
        weekday: "long",
        year: "numeric",
    });
}

// Grid view only: when the SAME content (same contentId + season/episode) was
// watched by MULTIPLE distinct users within one day's group, that's usually
// either a genuine household overlap, or - just as often for a shared debrid
// login - the proxy's best guess disagreeing with itself between two watches
// of the same title (the proxy has no way to tell two profiles apart once
// they share one AIOStreams login; see proxyNowPlaying.js's disambiguateMatch
// for the full story). Either way, showing two separate posters for the same
// title/day is confusing and wastes grid space - collapse them into ONE card
// on the most recent watch, carrying the others as additionalWatchers so
// their avatars stack on top of it instead of disappearing. List view is
// untouched (each row already shows its own user clearly, no crowding issue).
function buildGridWatchers(activities: ActivityItem[]): ActivityItem[] {
    const contentKey = (a: ActivityItem) => `${a.contentId}:${a.season ?? ""}:${a.episode ?? ""}`;
    const groups = new Map<string, ActivityItem[]>();
    for (const a of activities) {
        const key = contentKey(a);
        const bucket = groups.get(key);
        if (bucket) {
            bucket.push(a);
        } else {
            groups.set(key, [a]);
        }
    }

    const result: ActivityItem[] = [];
    for (const group of groups.values()) {
        // Most recent first - that's the one whose poster/duration/etc. the
        // merged card displays, and whose avatar sits on top of the stack.
        const sorted = [...group].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
        const primary = sorted[0];
        const seenUserIds = new Set([primary.userId]);
        const others: NonNullable<ActivityItem["additionalWatchers"]> = [];
        for (const a of sorted.slice(1)) {
            if (seenUserIds.has(a.userId)) {
                continue; // same user watched twice today - not "another watcher"
            }
            seenUserIds.add(a.userId);
            others.push({
                userAvatarUrl: a.userAvatarUrl,
                userColorIndex: a.userColorIndex,
                userEmail: a.userEmail,
                userId: a.userId,
                userName: a.userName,
                userUseGravatar: a.userUseGravatar,
            });
        }
        result.push(others.length > 0 ? { ...primary, additionalWatchers: others } : primary);
    }
    // Keep most-recent-overall-first ordering, matching the ungrouped list.
    return result.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
}

function getActivityIcon(type: ActivityType) {
    switch (type) {
        case "watch":
            return <PlayIcon className="h-4 w-4" />;
        case "pause":
            return <PauseIcon className="h-4 w-4" />;
        case "complete":
            return <CheckCircleIcon className="h-4 w-4" />;
        case "sync":
            return <ArrowPathIcon className="h-4 w-4" />;
    }
}

function getActivityColor(type: ActivityType) {
    switch (type) {
        case "watch":
            return "text-secondary bg-secondary-muted";
        case "pause":
            return "text-warning bg-warning-muted";
        case "complete":
            return "text-secondary bg-secondary-muted";
        case "sync":
            return "text-primary bg-primary-muted";
    }
}

function getActivityText(activity: ActivityItem): string {
    switch (activity.type) {
        case "watch":
            return "is watching";
        case "pause":
            return "paused";
        case "complete":
            return "watched";
        case "sync":
            return "synced";
    }
}

// Memoized activity card component
const ActivityCard = memo(function ActivityCardLocal({
    activity,
    onFilterByContent,
    onFilterByEpisode: _onFilterByEpisode,
    onOpenDetails,
    onMenu,
    focusable = false,
}: {
    activity: ActivityItem;
    onFilterByContent?: (name: string) => void;
    onFilterByEpisode?: (activity: ActivityItem) => void;
    onOpenDetails?: (activity: ActivityItem) => void;
    onMenu?: (activity: ActivityItem, x: number, y: number) => void;
    /** TV mode: wraps the row in a D-pad-focusable container, Enter/OK opens
     *  the detail modal. */
    focusable?: boolean;
}) {
    const _showProgress = activity.type === "watch" || activity.type === "pause";
    const [imageError, setImageError] = useState(false);
    const { rpdbEnabled } = usePersonalFeatures();
    const press = useCardMenuPress((x, y) => onMenu?.(activity, x, y));

    const rowElement = (
        <motion.div
            {...(onMenu ? press.handlers : {})}
            className="cv-row flex items-start gap-4 rounded-xl border border-default bg-surface p-4 transition-colors hover:border-primary/50"
            whileHover={{ x: 4 }}
        >
            {/* Activity type icon or poster (clickable for show/movie history) */}
            {activity.type === "complete" && activity.poster && !imageError ? (
                <button
                    className="tap-card h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-default bg-surface"
                    onClick={() => {
                        if (press.suppressClick()) {
                            return;
                        }
                        onOpenDetails?.(activity);
                    }}
                    type="button"
                >
                    {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Image load failures choose fallback artwork; this is not a user action. */}
                    <img
                        alt={activity.contentName}
                        className="h-full w-full object-cover"
                        decoding="async"
                        height={64}
                        loading="lazy"
                        onError={() => setImageError(true)}
                        sizes="48px"
                        src={posterUrl(
                            { id: activity.contentId, poster: activity.poster },
                            rpdbEnabled
                        )}
                        srcSet={posterSrcSet(
                            { id: activity.contentId, poster: activity.poster },
                            rpdbEnabled
                        )}
                        width={48}
                    />
                </button>
            ) : (
                <button
                    className={`rounded-lg p-2 ${getActivityColor(activity.type)}`}
                    onClick={() => onFilterByContent?.(activity.contentName)}
                    type="button"
                >
                    {getActivityIcon(activity.type)}
                </button>
            )}

            {/* User avatar */}
            <Link href={`/users/${activity.userId}`}>
                <UserAvatar
                    email={activity.userEmail}
                    name={activity.userName}
                    size="md"
                    src={activity.userAvatarUrl ?? undefined}
                    useGravatar={activity.userUseGravatar}
                    userId={activity.userId}
                />
            </Link>

            {/* Activity details */}
            <div className="min-w-0 flex-1">
                <p className="text-muted text-sm">
                    <Link
                        className="truncate font-medium text-default transition-colors hover:text-primary"
                        href={`/users/${activity.userId}`}
                    >
                        {activity.userName}
                    </Link>{" "}
                    {getActivityText(activity)}
                </p>

                {/* Content info */}
                <div className="mt-1 flex items-center gap-2">
                    {activity.contentType === "movie" ? (
                        <FilmIcon className="h-4 w-4 text-primary" />
                    ) : (
                        <TvIcon className="h-4 w-4 text-secondary" />
                    )}
                    <button
                        className="text-left font-medium text-default transition-colors hover:text-primary"
                        onClick={() => onFilterByContent?.(activity.contentName)}
                        type="button"
                    >
                        {activity.contentName}
                        {activity.contentType === "series" &&
                            activity.episode !== undefined &&
                            activity.episode > 0 && (
                                <span className="ml-1 text-muted">
                                    {activity.season !== undefined && activity.season > 0
                                        ? `S${String(activity.season).padStart(2, "0")}E`
                                        : "E"}
                                    {String(activity.episode).padStart(2, "0")}
                                    {activity.episodeName ? ` - ${activity.episodeName}` : ""}
                                </span>
                            )}
                    </button>
                    {activity.profileLabel && (
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-medium text-[10px] text-slate-300">
                            {activity.profileLabel}
                        </span>
                    )}
                </div>

                {/* Session meta: duration & start/end time */}
                <div className="mt-3 flex items-center gap-1 text-muted text-xs">
                    <ClockIcon className="h-3 w-3" />
                    {!activity.isSynthetic && activity.durationSeconds !== undefined && (
                        <span>
                            {activity.durationSeconds > 0
                                ? formatDuration(activity.durationSeconds)
                                : "<1m"}
                        </span>
                    )}
                    {!activity.isSynthetic &&
                        activity.durationSeconds !== undefined &&
                        !activity.dateOnly && <span className="mx-1">•</span>}
                    {/* An earlier day's card knows the day only: no time to show. */}
                    {!activity.dateOnly && <span>{formatTime(activity.timestamp)}</span>}
                    {activity.endTime && !activity.isSynthetic && !activity.dateOnly && (
                        <>
                            <span className="mx-1">→</span>
                            <span>{formatTime(activity.endTime)}</span>
                        </>
                    )}
                    {activity.requestCount !== undefined && activity.requestCount > 0 && (
                        <>
                            <span className="mx-1">•</span>
                            <span>
                                {activity.requestCount}{" "}
                                {activity.requestCount === 1 ? "request" : "requests"}
                            </span>
                        </>
                    )}
                    {activity.debridService && (
                        <>
                            <span className="mx-1">•</span>
                            <span title="Detected via the AIOStreams proxy">
                                Proxied ·{" "}
                                {DEBRID_SERVICE_LABELS[activity.debridService] ||
                                    activity.debridService}
                            </span>
                        </>
                    )}
                </div>
            </div>

            {/* Timestamp */}
            <div className="text-right">
                <p className="text-subtle text-xs">
                    {activity.dateOnly
                        ? activity.timestamp.toLocaleDateString(undefined, {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                          })
                        : formatTimestamp(activity.timestamp)}
                </p>
            </div>
        </motion.div>
    );

    if (!focusable) {
        return rowElement;
    }
    return <TVFocusable onEnterPress={() => onOpenDetails?.(activity)}>{rowElement}</TVFocusable>;
});

// Only one grid card's watcher/profile popover should ever be open at once,
// but every ActivityCardGrid instance has its own independent showWatchers/
// showProfile state with no shared awareness of the others - confirmed real
// bug, opening a second card's popover left the first one open too. Same
// module-level "whoever's open, close it first" registry ContextMenu.tsx
// already uses for right-click menus.
let activePopoverClose: (() => void) | null = null;

// Grid view activity card component - Cinematic poster design
const ActivityCardGrid = memo(function ActivityCardGridLocal({
    activity,
    onFilterByContent,
    onOpenDetails,
    onMenu,
    focusable = false,
}: {
    activity: ActivityItem;
    onFilterByContent?: (name: string) => void;
    onOpenDetails?: (activity: ActivityItem) => void;
    onMenu?: (activity: ActivityItem, x: number, y: number) => void;
    /** TV mode: wraps the card in a D-pad-focusable container, Enter/OK opens
     *  the detail modal. */
    focusable?: boolean;
}) {
    const [imageError, setImageError] = useState(false);
    const { rpdbEnabled } = usePersonalFeatures();
    const press = useCardMenuPress((x, y) => onMenu?.(activity, x, y));
    // Multi-watcher popover (who else watched this same title today) - kept off
    // the poster art itself (just a count badge there); tapping reveals the
    // full list, so it's discoverable on mobile too, not a desktop-only tooltip.
    const [showWatchers, setShowWatchers] = useState(false);
    // Where the "Watched by" list opens: under the avatar badge, measured when
    // it is tapped. The list is drawn on top of the page rather than inside
    // the poster card, which crops anything past its rounded edges.
    const [watchersAnchor, setWatchersAnchor] = useState<{ top: number; left: number } | null>(
        null
    );
    // It closes on a tap anywhere else (the backdrop under it), on Escape, and
    // when the page scrolls or resizes, since it would no longer sit under
    // its badge.
    useEffect(() => {
        if (!showWatchers) {
            return;
        }
        const close = () => {
            setShowWatchers(false);
            activePopoverClose = null;
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                close();
            }
        };
        window.addEventListener("keydown", onKey);
        window.addEventListener("scroll", close, true);
        window.addEventListener("resize", close);
        return () => {
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("scroll", close, true);
            window.removeEventListener("resize", close);
        };
    }, [showWatchers]);

    const cardElement = (
        <motion.div
            className="group relative cursor-pointer"
            initial={false}
            whileHover={{ y: -4 }}
        >
            {/* Reserve the profile row even when the provider supplied no label,
          so posters and titles stay aligned across mixed activity sources. */}
            <div className="activity-profile-slot mb-1 flex h-6 min-w-0 items-center justify-center">
                {!activity.additionalWatchers?.length && activity.profileLabel && (
                    <p className="w-fit max-w-full truncate rounded-md bg-surface-hover px-1.5 py-0.5 text-center font-medium text-[10px] text-muted">
                        {activity.profileLabel}
                    </p>
                )}
            </div>

            {/* Poster Card */}
            <div
                className="tap-card cv-poster relative aspect-[2/3] overflow-hidden rounded-xl bg-slate-800 shadow-xl"
                role="none"
                {...(onMenu ? press.handlers : {})}
            >
                <button
                    aria-label={`Details for ${activity.contentName}`}
                    className="absolute inset-0 z-10 cursor-pointer rounded-[inherit] border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-primary"
                    onClick={() => {
                        if (press.suppressClick()) {
                            return;
                        }
                        onOpenDetails?.(activity);
                    }}
                    type="button"
                />
                {activity.poster && !imageError ? (
                    <>
                        {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Image load failures choose fallback artwork; this is not a user action. */}
                        <img
                            alt={activity.contentName}
                            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
                            decoding="async"
                            height={450}
                            loading="lazy"
                            onError={() => setImageError(true)}
                            sizes="(max-width: 640px) 22vw, (max-width: 1024px) 18vw, 170px"
                            src={posterUrl(
                                { id: activity.contentId, poster: activity.poster },
                                rpdbEnabled
                            )}
                            srcSet={posterSrcSet(
                                { id: activity.contentId, poster: activity.poster },
                                rpdbEnabled
                            )}
                            width={300}
                        />
                        {/* Gradient overlay - subtle since no text on poster */}
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/50 to-transparent opacity-40 transition-opacity group-hover:opacity-60" />
                    </>
                ) : (
                    <div className="flex h-full w-full items-center justify-center bg-slate-800">
                        {activity.contentType === "movie" ? (
                            <FilmIcon className="h-12 w-12 text-slate-600" />
                        ) : (
                            <TvIcon className="h-12 w-12 text-slate-600" />
                        )}
                    </div>
                )}

                {/* User avatar - top right. Just ONE avatar (the most recent watcher)
            keeps the poster corner uncluttered. When multiple distinct
            household members watched this same title (see buildGridWatchers),
            a small count badge shows how many, and TAPPING it opens a compact
            popover listing everyone who watched (each linking to their
            profile) - discoverable on mobile, unlike a hover tooltip, without
            spreading avatars across the art. */}
                {(() => {
                    const watchers = [
                        {
                            userAvatarUrl: activity.userAvatarUrl,
                            userEmail: activity.userEmail,
                            userId: activity.userId,
                            userName: activity.userName,
                            userUseGravatar: activity.userUseGravatar,
                        },
                        ...(activity.additionalWatchers ?? []),
                    ];
                    const count = watchers.length;
                    // Mobile-safe popover positioning, shared by both popovers below:
                    // fixed + viewport-centered under `sm` (immune to clipping no
                    // matter which grid card/scroll position triggered it - the old
                    // absolute-anchored-to-a-32px-avatar dropdown could run off the
                    // top/side of a narrow phone screen), reverting to the original
                    // avatar-anchored dropdown at `sm` and up where it already worked.
                    const popoverClass = "popup-panel fixed z-[9999] w-48 rounded-lg p-1.5";
                    return (
                        <div className="absolute top-2 right-2 z-20">
                            {count > 1 ? (
                                <button
                                    aria-label={`${count} people watched — show who`}
                                    className="relative block rounded-full shadow-black/40 shadow-md"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const next = !showWatchers;
                                        activePopoverClose?.();
                                        if (next) {
                                            const r = e.currentTarget.getBoundingClientRect();
                                            const width = 192;
                                            setWatchersAnchor({
                                                left: Math.min(
                                                    Math.max(8, r.right - width),
                                                    window.innerWidth - width - 8
                                                ),
                                                top: r.bottom + 6,
                                            });
                                        }
                                        setShowWatchers(next);
                                        activePopoverClose = next
                                            ? () => setShowWatchers(false)
                                            : null;
                                    }}
                                    title={`${count} watched`}
                                    type="button"
                                >
                                    <UserAvatar
                                        email={activity.userEmail}
                                        name={activity.userName}
                                        size="sm"
                                        src={activity.userAvatarUrl ?? undefined}
                                        useGravatar={activity.userUseGravatar}
                                        userId={activity.userId}
                                    />
                                    <span className="absolute -right-1 -bottom-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-solid px-1 font-bold text-[10px] text-white ring-2 ring-[var(--color-bg-subtle)]">
                                        {count}
                                    </span>
                                </button>
                            ) : (
                                <Link
                                    className="block rounded-full shadow-black/40 shadow-md"
                                    href={`/users/${activity.userId}`}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <UserAvatar
                                        email={activity.userEmail}
                                        name={activity.userName}
                                        size="sm"
                                        src={activity.userAvatarUrl ?? undefined}
                                        useGravatar={activity.userUseGravatar}
                                        userId={activity.userId}
                                    />
                                </Link>
                            )}

                            {count > 1 &&
                                showWatchers &&
                                watchersAnchor &&
                                typeof document !== "undefined" &&
                                createPortal(
                                    <>
                                        {/* Click-away backdrop so the popover closes on any outside
                      tap without also triggering the card underneath. */}
                                        <button
                                            aria-label="Close popup"
                                            className="fixed inset-0 z-[9998] border-0 bg-transparent p-0"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setShowWatchers(false);
                                                activePopoverClose = null;
                                            }}
                                            tabIndex={-1}
                                            type="button"
                                        />
                                        <div
                                            className={popoverClass}
                                            onClick={(e) => e.stopPropagation()}
                                            role="none"
                                            style={{
                                                left: watchersAnchor.left,
                                                top: watchersAnchor.top,
                                            }}
                                        >
                                            <p className="px-1.5 pb-1 text-[10px] text-subtle uppercase tracking-wide">
                                                Watched by
                                            </p>
                                            {watchers.map((w) => (
                                                <Link
                                                    className="flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-surface-hover"
                                                    href={`/users/${w.userId}`}
                                                    key={w.userId}
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    <UserAvatar
                                                        email={w.userEmail}
                                                        name={w.userName}
                                                        size="xs"
                                                        src={w.userAvatarUrl ?? undefined}
                                                        useGravatar={w.userUseGravatar}
                                                        userId={w.userId}
                                                    />
                                                    <span className="truncate text-default text-xs">
                                                        {w.userName}
                                                        {/* additionalWatchers carries no per-watcher profile
                              of its own - only the representative activity's
                              userId has a known profileLabel. */}
                                                        {w.userId === activity.userId &&
                                                            activity.profileLabel && (
                                                                <span className="text-subtle">
                                                                    {" "}
                                                                    · {activity.profileLabel}
                                                                </span>
                                                            )}
                                                    </span>
                                                </Link>
                                            ))}
                                        </div>
                                    </>,
                                    document.body
                                )}
                        </div>
                    );
                })()}

                {/* Duration badge - top-left. The Nuvio profile name used to sit
            here too (stacked below duration) - it's now the small label
            above the poster entirely (see the top of this card) instead,
            since the always-visible text badge cluttered the poster art. */}
                {!activity.isSynthetic &&
                    activity.durationSeconds !== undefined &&
                    activity.durationSeconds > 0 && (
                        <div className="absolute top-2 left-2">
                            {/* Always a solid pill with the theme's own text, whatever the poster
                behind it. The tinted translucent style the list view uses
                disappeared against bright artwork (unreadable on a red
                poster) - a badge over an image cannot borrow its colour
                from the type, it has to carry its own contrast. Solid theme
                surface (.art-badge), no blur. */}
                            <div className="art-badge rounded-md px-2 py-1 font-semibold text-xs tabular-nums">
                                {formatDuration(activity.durationSeconds)}
                            </div>
                        </div>
                    )}

                {/* Request count badge - bottom right, mirrors the profile badge on
            the opposite corner. The "Proxied · <service>" badge that used to
            share this spot was removed - on a narrower poster card the two
            bottom badges (this one and the profile badge, bottom-left) could
            grow wide enough to visually overlap each other. The debrid
            service is still visible in the list view's text row below the
            poster, which has no such collision risk. */}
                {!activity.isSynthetic &&
                    activity.requestCount !== undefined &&
                    activity.requestCount > 0 && (
                        <div className="absolute right-2 bottom-2">
                            <div className="art-badge rounded-md px-2 py-0.5 font-medium text-[10px]">
                                {activity.requestCount}{" "}
                                {activity.requestCount === 1 ? "req" : "reqs"}
                            </div>
                        </div>
                    )}
            </div>

            {/* Content Info - Below the poster. Ratings deliberately not shown
          here anymore - already in the detail modal this card opens
          (onOpenDetails), which has room for cast/trailer/IMDb-TMDb links
          alongside them; redundant and cramped repeated on every card. */}
            <div className="mt-2 space-y-0.5 text-center">
                {/* Content title */}
                <button
                    className="block w-full"
                    onClick={() => onFilterByContent?.(activity.contentName)}
                    type="button"
                >
                    <h4 className="line-clamp-3 break-words font-semibold text-slate-500 text-sm leading-tight">
                        {activity.contentName}
                    </h4>
                </button>

                {/* Episode info for series */}
                {activity.contentType === "series" &&
                    activity.episode !== undefined &&
                    activity.episode > 0 && (
                        <p className="font-medium text-slate-500 text-xs">
                            {activity.season !== undefined && activity.season > 0
                                ? `Season ${activity.season}, `
                                : ""}
                            Episode {activity.episode}
                            {activity.episodeName && ` - ${activity.episodeName}`}
                        </p>
                    )}

                {/* Timestamp - "XX Oct 2026 XX:XX" format */}
                <div className="flex items-center justify-center text-slate-500 text-xs">
                    <span>
                        {activity.timestamp
                            .toLocaleDateString("en-GB", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                            })
                            .replace(/ /g, " ")}
                        {activity.dateOnly ? "" : ` ${formatTime(activity.timestamp)}`}
                    </span>
                </div>

                {/* Rewatch count only - the "Finished"/"Started, not finished" text
            marker was removed per feedback (looked cluttered on the card).
            Real completion is still tracked and used elsewhere (Year in
            Review, rewatch detection itself); it just isn't surfaced here. */}
                {!!activity.rewatchCount && activity.rewatchCount > 0 && (
                    <p className="font-medium text-[11px] text-primary">
                        ↻ {activity.rewatchCount + 1}×
                    </p>
                )}
            </div>
        </motion.div>
    );

    if (!focusable) {
        return cardElement;
    }
    return <TVFocusable onEnterPress={() => onOpenDetails?.(activity)}>{cardElement}</TVFocusable>;
});

// Page design v2: one viewing as a row - the poster (opens the title), who
// watched, what and when, and one chip saying whether they finished it. Press
// and hold (or right-click) opens the same menu the posters have.
const ActivityRowV2 = memo(function ActivityRowV2View({
    activity,
    onFilterByContent,
    onOpenDetails,
    onMenu,
}: {
    activity: ActivityItem;
    onFilterByContent?: (name: string) => void;
    onOpenDetails?: (activity: ActivityItem) => void;
    onMenu?: (activity: ActivityItem, x: number, y: number) => void;
}) {
    const [imageError, setImageError] = useState(false);
    const { rpdbEnabled } = usePersonalFeatures();
    const press = useCardMenuPress((x, y) => onMenu?.(activity, x, y));
    const episode =
        activity.contentType === "series" && activity.episode !== undefined && activity.episode > 0
            ? `${activity.season !== undefined && activity.season > 0 ? `S${String(activity.season).padStart(2, "0")}E` : "E"}${String(activity.episode).padStart(2, "0")}`
            : null;
    const when = activity.dateOnly
        ? activity.timestamp.toLocaleDateString(undefined, {
              day: "numeric",
              month: "short",
              year: "numeric",
          })
        : formatTime(activity.timestamp) +
          (activity.endTime && !activity.isSynthetic ? ` → ${formatTime(activity.endTime)}` : "");
    const bits = [
        when,
        activity.profileLabel || null,
        !activity.isSynthetic && activity.durationSeconds !== undefined
            ? activity.durationSeconds > 0
                ? formatDuration(activity.durationSeconds)
                : "<1m"
            : null,
        activity.requestCount
            ? `${activity.requestCount} ${activity.requestCount === 1 ? "request" : "requests"}`
            : null,
        activity.debridService
            ? `Proxied · ${DEBRID_SERVICE_LABELS[activity.debridService] || activity.debridService}`
            : null,
    ].filter(Boolean);
    const chip =
        activity.completed === true
            ? "Done"
            : activity.completed === false
              ? "Stopped early"
              : null;
    return (
        <div {...(onMenu ? press.handlers : {})} className="v2-row">
            {activity.poster && !imageError ? (
                <button
                    aria-label={`Open ${activity.contentName}`}
                    className="tap-card h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-default bg-surface"
                    onClick={() => {
                        if (press.suppressClick()) {
                            return;
                        }
                        onOpenDetails?.(activity);
                    }}
                    type="button"
                >
                    <img
                        alt=""
                        className="h-full w-full object-cover"
                        decoding="async"
                        height={300}
                        loading="lazy"
                        onErrorCapture={() => setImageError(true)}
                        sizes="40px"
                        src={posterUrl(
                            { id: activity.contentId, poster: activity.poster },
                            rpdbEnabled
                        )}
                        srcSet={posterSrcSet(
                            { id: activity.contentId, poster: activity.poster },
                            rpdbEnabled
                        )}
                        width={200}
                    />
                </button>
            ) : (
                <button
                    aria-label={`Open ${activity.contentName}`}
                    className="flex h-14 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-hover"
                    onClick={() => onOpenDetails?.(activity)}
                    type="button"
                >
                    {activity.contentType === "movie" ? (
                        <FilmIcon className="h-5 w-5 text-muted" />
                    ) : (
                        <TvIcon className="h-5 w-5 text-muted" />
                    )}
                </button>
            )}
            <Link
                aria-label={`Open ${activity.userName}’s profile`}
                className="shrink-0 rounded-full"
                href={`/users/${activity.userId}`}
            >
                <UserAvatar
                    email={activity.userEmail}
                    name={activity.userName}
                    size="sm"
                    src={activity.userAvatarUrl ?? undefined}
                    useGravatar={activity.userUseGravatar}
                    userId={activity.userId}
                />
            </Link>
            <div className="min-w-0 flex-1">
                <p className="text-[14px] leading-snug">
                    <Link
                        className="font-semibold text-default transition-colors hover:text-primary"
                        href={`/users/${activity.userId}`}
                    >
                        {activity.userName}
                    </Link>{" "}
                    <span className="text-muted">{getActivityText(activity)}</span>{" "}
                    <button
                        className="text-left font-semibold text-default transition-colors hover:text-primary"
                        onClick={() => onFilterByContent?.(activity.contentName)}
                        type="button"
                    >
                        {activity.contentName}
                    </button>
                    {episode && (
                        <span className="text-muted">
                            {" "}
                            {episode}
                            {activity.episodeName ? ` - ${activity.episodeName}` : ""}
                        </span>
                    )}
                </p>
                <p className="truncate text-[12px] text-muted">{bits.join(" · ")}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                {chip && <span className="v2-chip text-muted">{chip}</span>}
                {!!activity.rewatchCount && activity.rewatchCount > 0 && (
                    <span className="font-medium text-[11px] text-primary">
                        ↻ {activity.rewatchCount + 1}×
                    </span>
                )}
                <span className="hidden text-subtle text-xs sm:block">
                    {activity.dateOnly ? "" : formatTimestamp(activity.timestamp)}
                </span>
            </div>
        </div>
    );
});

// Task history helper functions
function _getTaskIcon(type: TaskType) {
    switch (type) {
        case "sync_users":
            return <UsersIcon className="h-4 w-4" />;
        case "sync_groups":
            return <UsersIcon className="h-4 w-4" />;
        case "backup":
            return <ArchiveBoxIcon className="h-4 w-4" />;
        case "reload_addons":
            return <PuzzlePieceIcon className="h-4 w-4" />;
        case "import":
            return <ArrowPathIcon className="h-4 w-4" />;
    }
}

function getTaskColor(status: TaskStatus) {
    switch (status) {
        case "success":
            return "text-success bg-success-muted";
        case "failed":
            return "text-error bg-error-muted";
        case "partial":
            return "text-warning bg-warning-muted";
    }
}

function getTaskName(type: TaskType): string {
    switch (type) {
        case "sync_users":
            return "Sync Users";
        case "sync_groups":
            return "Sync Groups";
        case "backup":
            return "Backup";
        case "reload_addons":
            return "Reload Addons";
        case "import":
            return "Import";
    }
}

function formatTaskDuration(seconds: number): string {
    if (seconds < 60) {
        return `${seconds}s`;
    }
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
}

// Task History Card component
const TaskHistoryCard = memo(function TaskHistoryCardLocal({ task }: { task: TaskHistoryItem }) {
    // Get the task type icon with color based on status
    const getColoredTaskIcon = () => {
        const statusColor =
            task.status === "success"
                ? "text-success"
                : task.status === "failed"
                  ? "text-error"
                  : "text-warning";

        // Render the icon with the appropriate color
        let iconElement: React.ReactNode;
        switch (task.type) {
            case "sync_users":
                iconElement = <UsersIcon className={`h-4 w-4 ${statusColor}`} />;
                break;
            case "sync_groups":
                iconElement = <UsersIcon className={`h-4 w-4 ${statusColor}`} />;
                break;
            case "backup":
                iconElement = <ArchiveBoxIcon className={`h-4 w-4 ${statusColor}`} />;
                break;
            case "reload_addons":
                iconElement = <PuzzlePieceIcon className={`h-4 w-4 ${statusColor}`} />;
                break;
            case "import":
                iconElement = <ArrowPathIcon className={`h-4 w-4 ${statusColor}`} />;
                break;
        }

        return <div className={`rounded-lg p-2 ${getTaskColor(task.status)}`}>{iconElement}</div>;
    };

    return (
        <motion.div
            className="flex items-start gap-4 rounded-xl bg-surface-hover p-4 transition-colors hover:bg-surface"
            whileHover={{ x: 4 }}
        >
            {/* Task type icon with status color */}
            {getColoredTaskIcon()}

            {/* Task details */}
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <h4 className="font-medium text-default text-sm">{getTaskName(task.type)}</h4>
                    <Badge
                        size="sm"
                        variant={
                            task.status === "success"
                                ? "success"
                                : task.status === "failed"
                                  ? "error"
                                  : "warning"
                        }
                    >
                        {task.status}
                    </Badge>
                </div>

                {/* Task result details */}
                <div className="mt-1 text-muted text-xs">
                    {task.details.total !== undefined && (
                        <span>
                            {task.details.success}/{task.details.total} successful
                            {task.details.failed && task.details.failed > 0 && (
                                <span className="text-error"> ({task.details.failed} failed)</span>
                            )}
                        </span>
                    )}
                    {task.details.filename && (
                        <span className="font-mono">{task.details.filename}</span>
                    )}
                    {task.details.groupName && <span>Group: {task.details.groupName}</span>}
                </div>

                {/* Duration */}
                <div className="mt-2 flex items-center gap-2 text-subtle text-xs">
                    <ClockIcon className="h-3 w-3" />
                    <span>Duration: {formatTaskDuration(task.duration)}</span>
                </div>
            </div>

            {/* Timestamp */}
            <div className="text-right">
                <p className="text-subtle text-xs">{formatTimestamp(task.timestamp)}</p>
                <p className="mt-1 text-muted text-xs">
                    {task.timestamp.toLocaleDateString("en-US", {
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                        month: "short",
                    })}
                </p>
            </div>
        </motion.div>
    );
});

// Proxy History View Component
// Device claims - per-person attribution on a shared provider login. The
// AIOStreams proxy sees which client IP each stream comes from; attribution
// already GUESSES who that is (learned IP affinity, see proxyNowPlaying.js),
// and this panel lets the admin simply SAY it: "the bedroom Shield is
// Sarah". A claim is permanent until removed and beats every guess, so
// history, taste profiles and watch-ahead all land on the right person even
// when the whole household shares one login.
function DeviceClaimsPanel({ v2 = false }: { v2?: boolean } = {}) {
    const [data, setData] = useState<Awaited<ReturnType<typeof api.getDeviceClaims>> | null>(null);
    const [busyIp, setBusyIp] = useState<string | null>(null);
    const { hideSensitive } = useTheme();
    const isTV = useIsTV();
    // Private mode: addresses someone chose to show, one device at a time.
    const [shownIps, setShownIps] = useState<Set<string>>(() => new Set());
    const ipText = (ip: string) => (hideSensitive && !shownIps.has(ip) ? "•••.•••.•••.•••" : ip);
    const ipEye = (ip: string) =>
        hideSensitive && !isTV ? (
            <button
                aria-label={shownIps.has(ip) ? "Hide address" : "Show address"}
                className="-m-0.5 ml-1.5 inline-flex rounded p-0.5 align-middle text-subtle transition-colors hover:text-default"
                onClick={() =>
                    setShownIps((prev) => {
                        const next = new Set(prev);
                        if (next.has(ip)) {
                            next.delete(ip);
                        } else {
                            next.add(ip);
                        }
                        return next;
                    })
                }
                title={shownIps.has(ip) ? "Hide address" : "Show address"}
                type="button"
            >
                {shownIps.has(ip) ? (
                    <EyeSlashIcon className="h-4 w-4" />
                ) : (
                    <EyeIcon className="h-4 w-4" />
                )}
            </button>
        ) : null;

    const load = useCallback(() => {
        api.getDeviceClaims()
            .then(setData)
            .catch(() => setData({ devices: [], users: [] }));
    }, []);
    useEffect(() => {
        load();
    }, [load]);

    if (!data) {
        return null;
    }
    if (data.devices.length === 0) {
        return v2 ? (
            <p className="text-[13.5px] text-muted">
                No device has streamed through the proxy in the last 30 days.
            </p>
        ) : null;
    }

    const claimTo = async (clientIp: string, userId: string) => {
        setBusyIp(clientIp);
        try {
            if (userId === "") {
                await api.deleteDeviceClaim(clientIp);
                toast.success("Claim removed", { line: "Attribution goes back to guessing." });
            } else {
                await api.saveDeviceClaim(clientIp, userId);
                const name = data.users.find((u) => u.id === userId)?.username || "that user";
                toast.success("Device claimed", { line: `Streams from it now count as ${name}.` });
            }
            load();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not save the claim");
        } finally {
            setBusyIp(null);
        }
    };

    if (v2) {
        return (
            <div>
                <p className="mb-3 text-[13.5px] text-muted">
                    Devices seen streaming through the proxy in the last 30 days. Claim one for a
                    person and every stream from it counts as theirs - no more guessing on a shared
                    login.
                </p>
                <div className="v2-list">
                    {data.devices.map((d) => (
                        <div className="v2-row flex-wrap" key={d.clientIp}>
                            <div className="min-w-0 flex-1" style={{ flexBasis: "14rem" }}>
                                <p className="font-semibold text-[14.5px]">
                                    {ipText(d.clientIp)}
                                    {ipEye(d.clientIp)}
                                    {d.claim?.label && (
                                        <span className="font-normal text-muted">
                                            {" "}
                                            · {d.claim.label}
                                        </span>
                                    )}
                                </p>
                                <p className="mt-0.5 text-muted text-xs">
                                    {d.lastSeenAt
                                        ? `Last seen ${new Date(d.lastSeenAt).toLocaleString()}`
                                        : "Not seen recently"}
                                    {d.lastTitle ? ` · ${d.lastTitle}` : ""}
                                    {!d.claim && d.guess?.username
                                        ? ` · best guess: ${d.guess.username}`
                                        : ""}
                                </p>
                            </div>
                            <select
                                aria-label="Who this device belongs to"
                                className="rounded-lg border border-default bg-surface px-3 py-1.5 text-default text-sm"
                                disabled={busyIp === d.clientIp}
                                onChange={(e) => claimTo(d.clientIp, e.target.value)}
                                value={d.claim?.userId || ""}
                            >
                                <option value="">
                                    {d.claim ? "Remove claim" : "Unclaimed - guessing"}
                                </option>
                                {data.users.map((u) => (
                                    <option key={u.id} value={u.id}>
                                        {u.username}
                                    </option>
                                ))}
                            </select>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="mb-6">
            <div className="mb-3">
                <h3 className="font-semibold text-default text-lg">Device Claims</h3>
                <p className="text-muted text-sm">
                    Devices seen streaming through the proxy in the last 30 days. Claim one for a
                    person and every stream from it counts as theirs - no more guessing on a shared
                    login.
                </p>
            </div>
            <div className="space-y-2">
                {data.devices.map((d) => (
                    <div
                        className="flex flex-wrap items-center gap-3 rounded-lg p-3"
                        key={d.clientIp}
                        style={{
                            background: "var(--color-surface-hover)",
                            border: "1px solid var(--color-surface-border)",
                        }}
                    >
                        <div className="min-w-0 flex-1">
                            <p className="font-medium text-default text-sm">
                                {ipText(d.clientIp)}
                                {ipEye(d.clientIp)}
                                {d.claim?.label && (
                                    <span className="font-normal text-muted">
                                        {" "}
                                        · {d.claim.label}
                                    </span>
                                )}
                            </p>
                            <p className="mt-0.5 text-muted text-xs">
                                {d.lastSeenAt
                                    ? `Last seen ${new Date(d.lastSeenAt).toLocaleString()}`
                                    : "Not seen recently"}
                                {d.lastTitle ? ` · ${d.lastTitle}` : ""}
                                {!d.claim && d.guess?.username
                                    ? ` · best guess: ${d.guess.username}`
                                    : ""}
                            </p>
                        </div>
                        <select
                            className="rounded-lg border border-default bg-surface px-3 py-1.5 text-default text-sm"
                            disabled={busyIp === d.clientIp}
                            onChange={(e) => claimTo(d.clientIp, e.target.value)}
                            value={d.claim?.userId || ""}
                        >
                            <option value="">
                                {d.claim ? "Remove claim" : "Unclaimed - guessing"}
                            </option>
                            {data.users.map((u) => (
                                <option key={u.id} value={u.id}>
                                    {u.username}
                                </option>
                            ))}
                        </select>
                    </div>
                ))}
            </div>
        </div>
    );
}

function ProxyHistoryView({ v2Arrange }: { v2Arrange?: PageArrange } = {}) {
    const [proxyLogs, setProxyLogs] = useState<
        Awaited<ReturnType<typeof api.getAllProxyLogs>>["logs"]
    >([]);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedAddon, setSelectedAddon] = useState<string | null>(null);
    const [addons, setAddons] = useState<Addon[]>([]);

    useEffect(() => {
        // Fetch addons list
        api.getAddons().then(setAddons).catch(console.error);
    }, []);

    useEffect(() => {
        setIsLoading(true);

        // If no addon selected, fetch ALL logs. Otherwise fetch logs for specific addon
        const fetchLogs = selectedAddon
            ? api.getProxyLogs(selectedAddon, 100)
            : api.getAllProxyLogs(100);

        fetchLogs
            .then((data) => {
                setProxyLogs(data.logs || []);
                setIsLoading(false);
            })
            .catch((err) => {
                console.error("Failed to load proxy logs:", err);
                setIsLoading(false);
            });
    }, [selectedAddon]);

    const { layoutMode } = useLayoutMode();

    const body = (
        <>
            <DeviceClaimsPanel />
            <div className="mb-6 flex items-center justify-between">
                <div>
                    <h3 className="font-semibold text-default text-lg">Proxy Request History</h3>
                    <p className="text-muted text-sm">
                        View all requests made through proxied addon URLs
                    </p>
                </div>
                <select
                    className="rounded-lg border border-default bg-surface px-3 py-2 text-default"
                    onChange={(e) => setSelectedAddon(e.target.value || null)}
                    value={selectedAddon || ""}
                >
                    <option value="">All Addons</option>
                    {addons.map((addon) => (
                        <option key={addon.id} value={addon.id}>
                            {addon.name}
                        </option>
                    ))}
                </select>
            </div>

            {isLoading ? (
                <CardsSkeleton
                    count={4}
                    kind="people"
                    label="Loading requests"
                    v2={false}
                    view="list"
                />
            ) : proxyLogs.length === 0 ? (
                <div className="py-12 text-center">
                    <ShieldCheckIcon className="mx-auto mb-4 h-12 w-12 text-muted opacity-50" />
                    <p className="text-muted">
                        {selectedAddon
                            ? "No proxy requests yet for this addon"
                            : "No proxy requests yet"}
                    </p>
                </div>
            ) : (
                <div className="space-y-2">
                    {proxyLogs.map((log, index) => (
                        <div
                            className={`flex items-center gap-4 rounded-lg p-3 transition-colors ${layoutMode === "nebula" ? "lm-row-nebula" : "lm-row-hover"}`}
                            key={index}
                        >
                            <div className="flex-shrink-0">
                                {log.cacheHit ? (
                                    <Badge size="sm" variant="success">
                                        Cache Hit
                                    </Badge>
                                ) : (
                                    <Badge size="sm" variant="primary">
                                        Proxy
                                    </Badge>
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                    <code className="font-mono text-subtle text-xs">
                                        {log.method}
                                    </code>
                                    {log.url ? (
                                        <a
                                            className="truncate text-primary text-sm underline underline-offset-2 hover:text-primary-hover"
                                            href={log.url}
                                            rel="noopener noreferrer"
                                            target="_blank"
                                            title={log.url}
                                        >
                                            {log.path}
                                        </a>
                                    ) : (
                                        <span className="truncate text-default text-sm">
                                            {log.path}
                                        </span>
                                    )}
                                </div>
                                {log.upstreamUrl && (
                                    <div className="mt-0.5 flex min-w-0 items-center gap-1">
                                        <span className="flex-shrink-0 font-semibold text-[10px] text-muted uppercase">
                                            Original:
                                        </span>
                                        <a
                                            className="truncate text-muted text-xs underline decoration-muted/30 underline-offset-2 hover:text-primary"
                                            href={log.upstreamUrl}
                                            rel="noopener noreferrer"
                                            target="_blank"
                                            title={log.upstreamUrl}
                                        >
                                            {log.upstreamUrl}
                                        </a>
                                    </div>
                                )}
                                <div className="mt-1 flex items-center gap-3 text-muted text-xs">
                                    {!selectedAddon && log.addonName && (
                                        <>
                                            <Badge size="sm" variant="secondary">
                                                {log.addonName}
                                            </Badge>
                                            <span>•</span>
                                        </>
                                    )}
                                    <span>{new Date(log.timestamp).toLocaleString()}</span>
                                    <span>•</span>
                                    <span>{log.responseTimeMs}ms</span>
                                    {log.statusCode && (
                                        <>
                                            <span>•</span>
                                            <span
                                                className={
                                                    log.statusCode >= 400
                                                        ? "text-error"
                                                        : "text-success"
                                                }
                                            >
                                                {log.statusCode}
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>
                            {log.ip && (
                                <div
                                    className="hidden font-mono text-subtle text-xs sm:block"
                                    title="Client IP"
                                >
                                    {log.ip}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </>
    );

    // Page design v2: the numbers, who owns which device, and the latest
    // requests as sections the account can move, fold and hide.
    if (v2Arrange) {
        const cached = proxyLogs.filter((l) => l.cacheHit).length;
        const failed = proxyLogs.filter((l) => (l.statusCode ?? 0) >= 400).length;
        const addonSelect = (
            <select
                aria-label="Show requests for one addon"
                className="rounded-lg border border-default bg-surface px-3 py-1.5 text-default text-sm"
                onChange={(e) => setSelectedAddon(e.target.value || null)}
                value={selectedAddon || ""}
            >
                <option value="">All addons</option>
                {addons.map((addon) => (
                    <option key={addon.id} value={addon.id}>
                        {addon.name}
                    </option>
                ))}
            </select>
        );
        return (
            <div className="flex flex-col">
                {v2Arrange.shown.map((id) => {
                    if (id === "numbers") {
                        return (
                            <ArrangeSection arrange={v2Arrange} id={id} key={id} title="Proxy">
                                <V2Numbers
                                    items={[
                                        {
                                            label: "Requests shown",
                                            value: isLoading ? "…" : proxyLogs.length,
                                        },
                                        {
                                            label: "Served from cache",
                                            value: isLoading ? "…" : cached,
                                        },
                                        {
                                            label: "Refused or failed",
                                            value: isLoading ? "…" : failed,
                                        },
                                    ]}
                                />
                            </ArrangeSection>
                        );
                    }
                    if (id === "claims") {
                        return (
                            <ArrangeSection
                                arrange={v2Arrange}
                                id={id}
                                key={id}
                                title="Device claims"
                            >
                                <DeviceClaimsPanel v2 />
                            </ArrangeSection>
                        );
                    }
                    if (id === "latest") {
                        return (
                            <ArrangeSection
                                actions={addonSelect}
                                arrange={v2Arrange}
                                id={id}
                                key={id}
                                meta={isLoading ? undefined : `${proxyLogs.length}`}
                                title="Latest requests"
                            >
                                {isLoading ? (
                                    <CardsSkeleton
                                        count={4}
                                        kind="people"
                                        label="Loading requests"
                                        v2
                                        view="list"
                                    />
                                ) : proxyLogs.length === 0 ? (
                                    <div className="v2-box v2-box-pad py-10 text-center">
                                        <ShieldCheckIcon className="mx-auto mb-3 h-10 w-10 text-muted opacity-50" />
                                        <p className="text-muted">
                                            {selectedAddon
                                                ? "No proxy requests yet for this addon"
                                                : "No proxy requests yet"}
                                        </p>
                                    </div>
                                ) : (
                                    <div className="v2-list">
                                        {proxyLogs.map((log, index) => {
                                            const bad =
                                                typeof log.statusCode === "number" &&
                                                log.statusCode >= 400;
                                            return (
                                                <StatusRow
                                                    actions={
                                                        log.upstreamUrl ? (
                                                            <a
                                                                className="v2-btn"
                                                                href={log.upstreamUrl}
                                                                rel="noopener noreferrer"
                                                                target="_blank"
                                                                title={log.upstreamUrl}
                                                            >
                                                                Original
                                                            </a>
                                                        ) : undefined
                                                    }
                                                    key={index}
                                                    line={[
                                                        !selectedAddon && log.addonName
                                                            ? log.addonName
                                                            : null,
                                                        new Date(log.timestamp).toLocaleString(),
                                                        `${log.responseTimeMs}ms`,
                                                        log.statusCode
                                                            ? String(log.statusCode)
                                                            : null,
                                                        log.ip || null,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" · ")}
                                                    title={
                                                        <span className="inline-flex min-w-0 max-w-full items-center gap-2">
                                                            <code className="shrink-0 font-mono text-subtle text-xs">
                                                                {log.method}
                                                            </code>
                                                            {log.url ? (
                                                                <a
                                                                    className="truncate underline underline-offset-2 hover:text-primary"
                                                                    href={log.url}
                                                                    rel="noopener noreferrer"
                                                                    target="_blank"
                                                                    title={log.url}
                                                                >
                                                                    {log.path}
                                                                </a>
                                                            ) : (
                                                                <span className="truncate">
                                                                    {log.path}
                                                                </span>
                                                            )}
                                                        </span>
                                                    }
                                                    tone={
                                                        bad ? "bad" : log.cacheHit ? "live" : "ok"
                                                    }
                                                    words={
                                                        bad
                                                            ? "Refused"
                                                            : log.cacheHit
                                                              ? "From cache"
                                                              : "Passed on"
                                                    }
                                                />
                                            );
                                        })}
                                    </div>
                                )}
                            </ArrangeSection>
                        );
                    }
                    return null;
                })}
            </div>
        );
    }

    return (
        <PageSection delay={0.1}>
            {layoutMode === "nebula" ? (
                <div className={`${NEBULA_GLASS_CLASS} p-5`} style={nebulaGlassStyle}>
                    <NebulaGlassStripe />
                    {body}
                </div>
            ) : (
                <Card padding="lg">{body}</Card>
            )}
        </PageSection>
    );
}

// Now Playing section header - identical in both Current and Nebula, just
// extracted so it's declared once instead of duplicated per layout branch.
function NowPlayingHeader({ count }: { count: number }) {
    return (
        <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
                <div className="flex items-center justify-center rounded-full bg-primary/10 p-2">
                    <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-primary" />
                </div>
                <h2 className="font-display font-semibold text-default text-lg">
                    Playback Activity
                </h2>
                <Badge size="sm" variant="primary">
                    {count} {count === 1 ? "session" : "sessions"}
                </Badge>
            </div>
            <div className="flex items-center gap-2 text-muted text-xs">
                <div className="h-2 w-2 animate-pulse rounded-full bg-primary" />
                <span>Auto-updating</span>
            </div>
        </div>
    );
}

// The "Watching for ..." line under a Now Playing banner. This carefully-tuned
// session-matching/duration logic (see the inline comments) only exists once,
// shared by both layouts, so the two cannot drift apart on the next bug fix.
function WatchingForLine({
    metricsData,
    nowTick,
    np,
}: {
    np: NonNullable<MetricsData["nowPlaying"]>[number];
    metricsData: MetricsData;
    nowTick: number;
}) {
    return (
        <>
            {/* Live duration for now playing: now - session start.
            Only shown when we have a proper WatchSession (so it doesn't reset on each sync). */}
            {(() => {
                let session: NonNullable<typeof metricsData.watchSessions>[0] | undefined;
                let startMs: number | null = null;
                const isProxySourced = np.source === "aiostreams-proxy";

                // Proxy-sourced entries carry their own real connection-start
                // timestamp (np.watchedAtTimestamp) and must never borrow a native
                // WatchSession's startTime for it - sessionTracker.js can close and
                // reopen a WatchSession after a native polling gap even while the
                // proxy connection has stayed open the whole time, which reset this
                // display to "Watching for 1s" mid-stream (confirmed live 2026-08-19)
                // despite the proxy itself never having dropped. The session-match
                // below is still used for its own durationSeconds fallback on
                // non-proxy (native-only, e.g. usenet) entries, which have no proxy
                // signal to fall back on.
                if (isProxySourced && np.watchedAtTimestamp) {
                    const watchedAtMs =
                        typeof np.watchedAtTimestamp === "number"
                            ? np.watchedAtTimestamp
                            : new Date(np.watchedAt).getTime();
                    if (!Number.isNaN(watchedAtMs)) {
                        startMs = watchedAtMs;
                    }
                }

                // Find matching active session from watchSessions
                // Match by: userId + itemId + videoId (for series) or userId + itemId (for movies)
                if (
                    !isProxySourced &&
                    metricsData?.watchSessions &&
                    metricsData.watchSessions.length > 0
                ) {
                    const matchingSessions = metricsData.watchSessions.filter((s) => {
                        // Must be active and match user + item
                        if (!s.isActive || s.user.id !== np.user.id || s.item.id !== np.item.id) {
                            return false;
                        }

                        // For series: match by videoId if available (most reliable)
                        if (np.item.type === "series") {
                            const npVideoId = np.videoId || null;
                            const sVideoId = s.videoId || null;

                            // If both have videoId, they must match
                            if (npVideoId && sVideoId) {
                                return npVideoId === sVideoId;
                            }

                            // If only one has videoId, don't match (prevents wrong episode)
                            if ((npVideoId && !sVideoId) || (!npVideoId && sVideoId)) {
                                return false;
                            }

                            // If neither has videoId, fall back to season/episode matching
                            const npSeason = np.item.season ?? null;
                            const npEpisode = np.item.episode ?? null;
                            const sSeason = s.item.season ?? null;
                            const sEpisode = s.item.episode ?? null;

                            // Both must have season/episode and they must match
                            if (
                                npSeason !== null &&
                                npEpisode !== null &&
                                sSeason !== null &&
                                sEpisode !== null
                            ) {
                                return npSeason === sSeason && npEpisode === sEpisode;
                            }

                            // If Now Playing has season/episode but session doesn't, don't match
                            if (
                                (npSeason !== null || npEpisode !== null) &&
                                sSeason === null &&
                                sEpisode === null
                            ) {
                                return false;
                            }

                            // If both missing season/episode, match by item ID only (fallback)
                        }

                        // For movies: match by item ID only (no videoId)
                        return true;
                    });

                    // If multiple matches, use the one with EARLIEST startTime (oldest session)
                    // This prevents resets when new sessions are created
                    if (matchingSessions.length > 0) {
                        session = matchingSessions.reduce((oldest, current) => {
                            const oldestTime = new Date(oldest.startTime).getTime();
                            const currentTime = new Date(current.startTime).getTime();
                            return currentTime < oldestTime ? current : oldest;
                        });

                        startMs = new Date(session.startTime).getTime();
                        if (Number.isNaN(startMs)) {
                            startMs = null;
                        }
                    }
                }

                // Fallback for native entries with no matched session: use
                // watchedAtTimestamp, but only if recent (within 5 minutes) - those
                // watchedAt values can be stale (last checkpoint, not "now"), and
                // the cap prevents showing an inflated/resetting duration before a
                // real session row exists. Proxy-sourced entries already had their
                // startMs set above and never reach this branch.
                if (!startMs && np.watchedAtTimestamp) {
                    const watchedAtMs =
                        typeof np.watchedAtTimestamp === "number"
                            ? np.watchedAtTimestamp
                            : new Date(np.watchedAt).getTime();
                    const ageMs = nowTick - watchedAtMs;
                    if (ageMs >= 0 && ageMs <= 300_000) {
                        startMs = watchedAtMs;
                    }
                }

                // Prefer the backend's durationSeconds when a matched session exists -
                // that value now reflects real watched-content progress (position
                // delta since the session started), refreshed once per poll cycle.
                // A pure client-side "now - startTime" tick looked "live" but climbed
                // every second regardless of whether the provider's position had
                // actually advanced at all, which overstated progress whenever the
                // provider went a while between checkpoints (common - see the
                // freshness-window notes in sessionTracker.js). A proxy-only entry
                // (no matched native session) uses the backend's elapsedSeconds
                // instead of ticking off nowTick directly - that value is frozen
                // once proxy traffic goes quiet, rather than climbing forever off
                // raw wall-clock even after the stream was actually exited
                // (confirmed real case: a proxy connection AIOStreams still listed
                // as open kept "Watching for" climbing well past 45+ minutes after
                // the user had already stopped watching - see proxyNowPlaying.js).
                // A proxy-only entry ticks live off nowTick (like the native
                // fallback below) as long as the backend hasn't marked it frozen -
                // elapsedFrozen is exactly the signal for "the proxy is still
                // reconfirming this connection right now" (see proxyNowPlaying.js),
                // so it's safe to keep counting between polls instead of sitting on
                // a stale number until the next 30s fetch lands. Once frozen, fall
                // back to the backend's own (correctly stopped) value - never tick
                // past what it can no longer vouch for.
                const elapsedSeconds =
                    session && typeof session.durationSeconds === "number"
                        ? Math.max(0, session.durationSeconds)
                        : np.source === "aiostreams-proxy" && typeof np.elapsedSeconds === "number"
                          ? !np.elapsedFrozen && startMs && !Number.isNaN(startMs)
                              ? Math.max(0, Math.floor((nowTick - startMs) / 1000))
                              : np.elapsedSeconds
                          : startMs && !Number.isNaN(startMs)
                            ? Math.max(0, Math.floor((nowTick - startMs) / 1000))
                            : null;

                // Only show duration if we have something to show (from session or recent fallback)
                if (elapsedSeconds === null) {
                    return null;
                }

                return (
                    <p className="mt-0.5 text-subtle text-xs">
                        Watching for {elapsedSeconds > 0 ? formatDuration(elapsedSeconds) : "<1m"}
                    </p>
                );
            })()}
        </>
    );
}

// Single row in the Invites tab's Today/Yesterday/Earlier history - the
// original had this exact ~50-line block duplicated three times (once per
// date group). Extracted so styling it for Nebula only has to happen once,
// and Current's own three copies collapse to one call site each too.
function InviteHistoryRow({ invite }: { invite: InviteHistoryItem }) {
    const { layoutMode } = useLayoutMode();
    return (
        <motion.div
            className={`flex items-start gap-4 rounded-xl p-4 transition-colors ${layoutMode === "nebula" ? "lm-row-nebula" : "lm-row-surface"}`}
            whileHover={{ x: 4 }}
        >
            {/* Invite action icon */}
            <div
                className={`rounded-lg p-2 ${
                    invite.action === "created"
                        ? "bg-primary-muted text-primary"
                        : invite.action === "used"
                          ? "bg-success-muted text-success"
                          : invite.action === "expired"
                            ? "bg-warning-muted text-warning"
                            : "bg-error-muted text-error"
                }`}
            >
                {invite.action === "created" ? (
                    <EnvelopeIcon className="h-4 w-4" />
                ) : invite.action === "used" ? (
                    <CheckCircleIcon className="h-4 w-4" />
                ) : invite.action === "expired" ? (
                    <ClockIcon className="h-4 w-4" />
                ) : (
                    <XMarkIcon className="h-4 w-4" />
                )}
            </div>

            {/* Invite details */}
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <h4 className="font-medium text-default text-sm">
                        Invite <span className="font-mono">{invite.inviteCode}</span>
                    </h4>
                    <Badge size="sm" variant="primary">
                        {invite.groupName}
                    </Badge>
                </div>
                <p className="mt-1 text-muted text-xs">
                    {invite.action === "created" && "Invite created"}
                    {invite.action === "used" && invite.userName && `Used by ${invite.userName}`}
                    {invite.action === "used" && !invite.userName && "Invite used"}
                    {invite.action === "expired" && "Invite expired"}
                    {invite.action === "deleted" && "Invite deleted"}
                </p>
            </div>

            {/* Timestamp */}
            <div className="text-right">
                <p className="text-subtle text-xs">{formatTimestamp(invite.timestamp)}</p>
            </div>
        </motion.div>
    );
}

function ActivityPageContent() {
    const { layoutMode } = useLayoutMode();
    const isTV = useIsTV();
    const { design } = usePageDesign();
    const v2 = design === "v2" && !isTV;
    const Wrapper = isTV ? TVPageProvider : Fragment;
    const searchParams = useSearchParams();
    const userParam = searchParams.get("user");
    const _periodParam = searchParams.get("period"); // 'today' | 'week'

    const [searchQuery, setSearchQuery] = useState(userParam || "");
    // The feed's filters. Activity opens with all of them clear - movies and
    // shows, everyone, any time - unless the address names some: a shared
    // link, the dashboard's period links, or Back to a filtered view. They used
    // to be restored from this device's last visit too, which reopened the page
    // on whatever was picked days ago (Movies only, say) with nothing to show
    // why. Kept in the address so a view can still be shared or bookmarked.
    const router = useRouter();
    const pathname = usePathname();
    const [filters, setFilters] = useState<ActivityFilters>(
        () => filtersFromParams(new URLSearchParams(searchParams.toString())) || EMPTY_FILTERS
    );
    useEffect(() => {
        const next = filtersToParams(filters, new URLSearchParams(window.location.search));
        const query = next.toString();
        if (query !== window.location.search.replace(/^\?/, "")) {
            router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
        }
    }, [filters, pathname, router]);
    const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
    const [episodeFilter, setEpisodeFilter] = useState<{
        name: string;
        season?: number;
        episode?: number;
    } | null>(null);
    // Stable identities for both card-grid filter callbacks, instead of the
    // fresh `(name) => { ... }` / `(act) => { ... }` closures the three render
    // sites below used to pass per card per render. ActivityCard and
    // ActivityCardGrid are both memoized (see their own definitions above);
    // this is the page the freeze on close was reported on, and this pattern
    // is exactly what defeats a memo across every card in the feed.
    const handleFilterByContent = useCallback((name: string) => {
        setEpisodeFilter(null);
        setSearchQuery(name);
    }, []);
    const handleFilterByEpisode = useCallback((act: ActivityItem) => {
        setEpisodeFilter({ episode: act.episode, name: act.contentName, season: act.season });
    }, []);
    // ?view=graveyard opens the Graveyard (the Dashboard's removal pop-up links here).
    // Which tab is open is kept between visits (Themes -> Layout -> Keep each page's filter).
    // A link that names the Graveyard (?view=graveyard) wins over what was kept.
    type ActivityTab = "watch" | "tasks" | "invites" | "proxy" | "dropped";
    const [savedTab, setSavedTab] = useSavedFilter<ActivityTab>("activity", "watch", ACTIVITY_TABS);
    const [linkedTab, setLinkedTab] = useState<ActivityTab | null>(() =>
        searchParams.get("view") === "graveyard" ? "dropped" : null
    );
    const viewMode: ActivityTab = linkedTab ?? savedTab;
    const setViewMode = useCallback(
        (next: ActivityTab) => {
            setLinkedTab(null);
            setSavedTab(next);
        },
        [setSavedTab]
    );
    const { viewMode: watchActivityViewMode, setViewMode: _setWatchActivityViewMode } =
        useDefaultViewMode();
    const [visibleCount, setVisibleCount] = useState(50); // lazy-load activity in chunks
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [detailModalItem, setDetailModalItem] = useState<ActivityItem | null>(null);
    // The poster menu (right-click / press and hold): which card, and where.
    const [menuFor, setMenuFor] = useState<{ activity: ActivityItem; x: number; y: number } | null>(
        null
    );
    const handleMenu = useCallback(
        (activity: ActivityItem, x: number, y: number) => setMenuFor({ activity, x, y }),
        []
    );
    const closeMenu = useCallback(() => setMenuFor(null), []);

    // Fetch real data
    const [metricsData, setMetricsData] = useState<MetricsData | null>(null);
    // The feed arrives capped so the page can appear quickly. When a reader
    // actually reaches the end of it and the server said it held more back, the
    // rest of the history is fetched once and the list simply grows.
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [olderLoaded, setOlderLoaded] = useState(false);
    // Which deep step the feed holds (0 = the ordinary capped read).
    const olderStepRef = useRef(0);
    const [invitations, setInvitations] = useState<Invitation[]>([]);
    const [groups, setGroups] = useState<Group[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // Instant navigation: last-known feed, invitations and groups shown at
    // once while fetchData below refreshes them - see useLastKnown's comment.
    useLastKnown<MetricsData>("/users/metrics?period=all", (cached) => {
        setMetricsData(cached);
        setIsLoading(false);
    });
    useLastKnown<Invitation[]>("/invitations", (cached) => setInvitations(cached));
    useLastKnown<Group[]>("/groups", (cached) => setGroups(cached));
    const [error, setError] = useState<Error | null>(null);
    const [_isSyncing, _setIsSyncing] = useState(false);

    // Auto-refresh interval for Now Playing section (30 seconds)
    const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

    // Ticking "now" for live Now Playing durations - using state to trigger UI updates
    const [nowTick, setNowTick] = useState<number>(Date.now());

    // Time boundaries for grouping
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    const _twoDaysAgoStart = new Date(todayStart.getTime() - 2 * 24 * 60 * 60 * 1000);
    const _threeDaysAgoStart = new Date(todayStart.getTime() - 3 * 24 * 60 * 60 * 1000);
    const oneWeekAgoStart = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);
    const _twoWeeksAgoStart = new Date(todayStart.getTime() - 14 * 24 * 60 * 60 * 1000);
    const oneMonthAgoStart = new Date(todayStart.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Ref for infinite scroll sentinel
    const loadMoreRef = useRef<HTMLDivElement>(null);
    // How many rows the list is currently showing from. Kept in a ref because
    // the filtered list is built further down the component than the scroll
    // handler is declared, so naming it as a dependency would read it before it
    // exists.
    const shownCountRef = useRef(0);

    // The feed build the page holds, and when it was last fetched whole.
    const stampRef = useRef<number | null>(null);
    const lastFullRef = useRef(0);

    const fetchData = async (showLoading = true) => {
        if (showLoading) {
            setIsLoading(true);
        }
        setError(null);
        try {
            // Parallelize API calls for better performance
            const [metrics, invs, grps] = await Promise.all([
                api.getMetrics("all"),
                api.getInvitations(),
                api.getGroups(),
            ]);

            console.log("[ActivityPage] Metrics received:", {
                nowPlaying: metrics.nowPlaying?.length,
                sessions: metrics.watchSessions?.length,
                synthetic: metrics.watchSessions?.filter((s) => s.isSynthetic)?.length,
            });

            setMetricsData(metrics);
            stampRef.current = metrics.buildStamp ?? null;
            lastFullRef.current = Date.now();
            setInvitations(invs);
            setGroups(grps);

            setIsLoading(false);
            setLastRefresh(new Date());
        } catch (err) {
            setError(err as Error);
            setIsLoading(false);
        }
    };

    // Now Playing alone: the whole feed is fetched only when its own build has
    // changed (or by the slow poll below), not for every stream starting.
    const refreshNowPlaying = async () => {
        try {
            const light = await api.getNowPlaying("all");
            if (
                light.buildStamp != null &&
                stampRef.current != null &&
                light.buildStamp !== stampRef.current
            ) {
                await fetchData(false);
                return;
            }
            setMetricsData((prev) => (prev ? { ...prev, nowPlaying: light.nowPlaying } : prev));
        } catch {
            /* the next refresh tries again */
        }
    };

    useEffect(() => {
        fetchData();

        // Keeps Now Playing current: every 30s on its own, every 3 minutes
        // while the live stream is connected (a stream starting or stopping is
        // pushed and refreshes right away, below), never while the tab is hidden.
        // The whole feed is fetched at the slow rate; in between only who is
        // watching is asked for.
        const stopPoll = startAdaptivePoll(
            () => {
                if (Date.now() - lastFullRef.current >= 170_000) {
                    fetchData(false);
                } else {
                    refreshNowPlaying();
                }
            },
            30_000,
            180_000
        );
        // Several devices starting at once send a burst: one refresh for it.
        let liveTimer: ReturnType<typeof setTimeout> | null = null;
        const onLive = () => {
            if (liveTimer) {
                clearTimeout(liveTimer);
            }
            liveTimer = setTimeout(() => {
                liveTimer = null;
                refreshNowPlaying();
            }, 1500);
        };
        window.addEventListener("slicksync:live-nowplaying", onLive);
        return () => {
            stopPoll();
            if (liveTimer) {
                clearTimeout(liveTimer);
            }
            window.removeEventListener("slicksync:live-nowplaying", onLive);
        };
    }, []);

    // Tick "now" once a second so Now Playing durations count up - but ONLY
    // while something is actually playing.
    //
    // This used to run unconditionally for the lifetime of the page. Every tick
    // changes nowTick, which re-renders this component and re-runs the memo
    // below, and this page renders the entire activity feed - hundreds of cards
    // on a real instance. On a phone that is a full re-render every second,
    // forever, for a counter that is almost always showing nothing: Now Playing
    // is empty most of the time. It kept the main thread busy enough that
    // ordinary taps - closing a modal especially - felt delayed.
    //
    // And every fifteen seconds rather than every second: the counters read
    // in whole minutes past the first one, and a hidden tab gets no ticks.
    const hasLivePlayback = (metricsData?.nowPlaying?.length ?? 0) > 0;
    useEffect(() => {
        if (!hasLivePlayback) {
            return;
        }
        const id = setInterval(() => {
            if (document.visibilityState === "visible") {
                setNowTick(Date.now());
            }
        }, 15_000);
        return () => clearInterval(id);
    }, [hasLivePlayback]);
    // Same as the dashboard: while someone is watching, Now Playing asks again
    // often enough not to count far past what the server knows.
    useEffect(() => {
        if (!hasLivePlayback) {
            return;
        }
        const id = setInterval(() => {
            if (document.visibilityState === "visible") {
                refreshNowPlaying();
            }
        }, 20_000);
        return () => clearInterval(id);
    }, [hasLivePlayback]);

    // Transform API data to activity items
    // Activity feed shows ALL history - Now Playing is handled separately by the backend
    const activityData = useMemo(
        () => transformMetricsToActivity(metricsData),
        // The feed is built from the sessions alone; Now Playing refreshes leave them as they were.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [metricsData?.watchSessions]
    );

    // Sum of today's already-recorded entries. Deliberately separate from the
    // live memo below so a once-a-second tick cannot trigger a full pass over
    // the activity feed - this changes only when the feed itself does.
    const historySecondsToday = useMemo(() => {
        let seconds = 0;
        activityData.forEach((activity) => {
            if (activity.timestamp >= todayStart) {
                seconds += activity.durationSeconds || 0;
            }
        });
        return seconds;
    }, [activityData, todayStart]);

    // Report accumulated watch time without adding unconfirmed wall-clock playback.
    const liveWatchTimeTodayHours = useMemo(() => {
        if (!metricsData) {
            return 0;
        }

        // Start with the base time from the API (completed sessions today)
        let totalSeconds = 0;
        if (metricsData.watchTime?.byDay) {
            // byDay is keyed by the account's configured timezone, not the
            // browser's - computing "today" locally could miss the entry entirely
            // whenever the two disagree about what day it currently is. metricsData.today
            // is the account-day string the server used to build these same keys.
            const todayAccount = metricsData.today || todayStart.toLocaleDateString("sv-SE");
            const todayEntry = metricsData.watchTime.byDay.find((d) => d.date === todayAccount);
            if (todayEntry) {
                totalSeconds = (todayEntry.hours || 0) * 3600;
            }
        }

        // Add elapsed time from all active "Now Playing" sessions - the
        // household's own; an unknown device on their login isn't their watch time.
        if (metricsData.nowPlaying && metricsData.nowPlaying.length > 0) {
            metricsData.nowPlaying
                .filter((np) => !np.unknownDevice)
                .forEach((np) => {
                    let startMs: number | null = null;

                    // Find session to get accurate start time
                    if (metricsData.watchSessions) {
                        const session = metricsData.watchSessions.find(
                            (s) =>
                                s.isActive && s.user.id === np.user.id && s.item.id === np.item.id
                        );
                        if (session) {
                            startMs = new Date(session.startTime).getTime();
                        }
                    }

                    // Fallback to watchedAtTimestamp
                    if (!startMs && np.watchedAtTimestamp) {
                        startMs = np.watchedAtTimestamp;
                    }

                    if (startMs) {
                        const elapsed = Math.max(0, (nowTick - startMs) / 1000);
                        totalSeconds += elapsed;
                    }
                });
        }

        // Floor against today's individual watch entries (same durationSeconds
        // shown on the "Today" poster cards below). WatchActivity needs two
        // overallTimeWatched observations to produce a delta (see docs/runtime-behavior.md), so
        // a title watched for the first time ever today can sit at 0 here for a
        // poll cycle while the card already shows a real duration seeded from
        // state.timeOffset on its first observation. Duration merges take max(),
        // not sum() - same rule docs/runtime-behavior.md documents for proxy/native
        // reconciliation, since both numbers already approximate the same real
        // total and summing them would double count.
        return Math.max(totalSeconds, historySecondsToday) / 3600;
        // historySecondsToday is computed in its own memo above: it depends only
        // on the activity list and today's boundary, never on nowTick, so it must
        // not be recomputed on every tick. Scanning the whole feed once a second
        // to arrive at a number that cannot have changed was the expensive half
        // of this memo.
    }, [metricsData, todayStart, historySecondsToday]);

    // Infinite scroll: load more when sentinel is visible
    const loadMore = useCallback(() => {
        if (isLoadingMore || loadingOlder) {
            return;
        }

        // Already showing everything that arrived, and the server said it capped
        // the feed: ask for the next step further back rather than stopping here.
        // Steps, not the whole history at once - that one answer was ~110MB on a
        // long household history and held the server for seconds.
        const shownEverything = visibleCount >= shownCountRef.current;
        if (shownEverything && metricsData?.activityTruncated && !olderLoaded) {
            setLoadingOlder(true);
            const step = olderStepRef.current + 1;
            let more = false;
            api.getMetrics("all", { deep: step })
                .then((full) => {
                    olderStepRef.current = step;
                    more = !!full.activityTruncated && !full.activityDeepLast;
                    setMetricsData(full);
                    setVisibleCount((prev) => prev + 50);
                })
                .catch(() => {
                    // Nothing to say here beyond leaving the feed as it is - the list
                    // keeps whatever it already had rather than emptying itself.
                })
                .finally(() => {
                    setOlderLoaded(!more);
                    setLoadingOlder(false);
                });
            return;
        }

        setIsLoadingMore(true);
        // Use setTimeout to give a smooth transition feel
        setTimeout(() => {
            setVisibleCount((prev) => prev + 50);
            setIsLoadingMore(false);
        }, 100);
    }, [
        isLoadingMore,
        loadingOlder,
        olderLoaded,
        visibleCount,
        metricsData?.activityTruncated,
        setVisibleCount,
        setIsLoadingMore,
    ]);

    useEffect(() => {
        const sentinel = loadMoreRef.current;
        if (!sentinel) {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting) {
                    loadMore();
                }
            },
            { rootMargin: "200px" } // Load more before reaching the bottom
        );

        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [loadMore]);

    // Transform invitations to history
    const inviteHistory = useMemo(
        () => transformInvitationsToHistory(invitations, groups),
        [invitations, groups]
    );

    // Build user to groups mapping
    const userGroupsMap = useMemo(() => {
        const map = new Map<string, string[]>();
        groups.forEach((group) => {
            // Parse userIds if it's a JSON string
            let groupUsers: string[] = [];
            if (group.userIds) {
                if (typeof group.userIds === "string") {
                    try {
                        groupUsers = JSON.parse(group.userIds);
                    } catch {
                        groupUsers = [];
                    }
                } else if (Array.isArray(group.userIds)) {
                    groupUsers = group.userIds;
                }
            }
            groupUsers.forEach((userId: string) => {
                const bucket = map.get(userId);
                if (bucket) {
                    bucket.push(group.id);
                } else {
                    map.set(userId, [group.id]);
                }
            });
        });
        return map;
    }, [groups]);

    // Bounds for the "When" filter. A picked date range runs from the start of
    // its first day to the end of its last, in this device's own time.
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const dayStart = (ymd: string) => {
        const [y, m, d] = ymd.split("-").map(Number);
        return y && m && d ? new Date(y, m - 1, d) : null;
    };
    const customFrom = filters.from ? dayStart(filters.from) : null;
    const customToStart = filters.to ? dayStart(filters.to) : null;
    const customTo = customToStart
        ? new Date(
              customToStart.getFullYear(),
              customToStart.getMonth(),
              customToStart.getDate() + 1
          )
        : null;

    // What the filters can offer: only what the feed actually holds.
    const filterOptions = useMemo(() => {
        const people = new Map<string, string>();
        const sources = new Set<string>();
        const profiles = new Set<string>();
        const profileApps: Record<string, string> = {};
        const profileSources: Record<string, string[]> = {};
        const mainNames: Record<string, string> = {};
        for (const a of activityData) {
            people.set(a.userId, a.userName);
            const source = sourceOf(a.profileLabel, a.userProvider);
            sources.add(source);
            // An AIOStreams or AIOMetadata household's main profile records no
            // profile name; it is offered as "<person> (main)" beside the others.
            const label =
                a.profileLabel && !SOURCE_LABELS[a.profileLabel]
                    ? a.profileLabel
                    : HOUSEHOLD_SOURCES.has(a.userProvider || "")
                      ? mainProfileKey(a.userId)
                      : null;
            if (label) {
                profiles.add(label);
                if (label.startsWith(MAIN_PREFIX)) {
                    mainNames[label] = `${a.userName} (main)`;
                }
                // A profile belongs to the app of the person whose viewing carries it.
                if (a.userProvider) {
                    profileApps[label] = a.userProvider;
                }
                // ...and is offered only under the apps its viewing came from.
                profileSources[label] ||= [];
                const seen = profileSources[label];
                if (!seen.includes(source)) {
                    seen.push(source);
                }
            }
        }
        return {
            people: [...people.entries()]
                .map(([value, label]) => ({ label, value }))
                .sort((a, b) => a.label.localeCompare(b.label)),
            profileApps,
            profileNames: mainNames,
            profileSources,
            profiles: [...profiles].sort((a, b) =>
                (mainNames[a] || a).localeCompare(mainNames[b] || b)
            ),
            sources: SOURCE_ORDER.filter((s) => sources.has(s)),
        };
    }, [activityData]);

    // Filter activities by search, time period, group, and optional episode filter
    const filteredActivities = activityData.filter((activity) => {
        // 1. When
        if (filters.when === "today") {
            if (activity.timestamp < todayStart) {
                return false;
            }
        } else if (filters.when === "week") {
            if (activity.timestamp < oneWeekAgoStart) {
                return false;
            }
        } else if (filters.when === "month") {
            if (activity.timestamp < oneMonthAgoStart) {
                return false;
            }
        } else if (filters.when === "year") {
            if (activity.timestamp < yearStart) {
                return false;
            }
        } else if (filters.when === "custom") {
            if (customFrom && activity.timestamp < customFrom) {
                return false;
            }
            if (customTo && activity.timestamp >= customTo) {
                return false;
            }
        }

        // Who, where, which profile, what kind, finished or not.
        if (filters.person && activity.userId !== filters.person) {
            return false;
        }
        if (
            filters.source &&
            sourceOf(activity.profileLabel, activity.userProvider) !== filters.source
        ) {
            return false;
        }
        if (filters.profile) {
            const main = filters.profile.startsWith(MAIN_PREFIX);
            if (
                main
                    ? activity.userId !== filters.profile.slice(MAIN_PREFIX.length) ||
                      (activity.profileLabel && !SOURCE_LABELS[activity.profileLabel])
                    : activity.profileLabel !== filters.profile
            ) {
                return false;
            }
        }
        if (filters.kind && activity.contentType !== filters.kind) {
            return false;
        }

        // 2. Group Filter
        if (selectedGroup) {
            const userGroupIds = userGroupsMap.get(activity.userId) || [];
            if (!userGroupIds.includes(selectedGroup)) {
                return false;
            }
        }

        // 3. Search Query Filter
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            if (
                activity.userName.toLowerCase().includes(query) ||
                activity.contentName.toLowerCase().includes(query)
            ) {
                // ok
            } else {
                return false;
            }
        }

        // 4. Episode-level filter (for specific episode history)
        if (
            episodeFilter &&
            (activity.contentName !== episodeFilter.name ||
                activity.season !== episodeFilter.season ||
                activity.episode !== episodeFilter.episode)
        ) {
            return false;
        }

        return true;
    });
    // Apply lazy-load window
    shownCountRef.current = filteredActivities.length;
    const visibleActivities = filteredActivities.slice(0, visibleCount);

    // Get date keys for today and yesterday (stable for render)
    const todayKey = getDateKey(todayStart);
    const yesterdayKey = getDateKey(yesterdayStart);

    // Group visible activities by date (each day gets its own group)
    const groupedActivities = useMemo(() => {
        const groupsLocal = new Map<string, ActivityItem[]>();

        for (const activity of visibleActivities) {
            const dateKey = getDateKey(activity.timestamp);
            const bucket = groupsLocal.get(dateKey);
            if (bucket) {
                bucket.push(activity);
            } else {
                groupsLocal.set(dateKey, [activity]);
            }
        }

        // Convert to sorted array (most recent first)
        return Array.from(groupsLocal.entries())
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([dateKey, activities]) => {
                const totalDuration = activities.reduce(
                    (sum, a) => sum + (a.durationSeconds || 0),
                    0
                );
                return {
                    activities,
                    dateKey,
                    gridActivities: buildGridWatchers(activities),
                    isToday: dateKey === todayKey,
                    isYesterday: dateKey === yesterdayKey,
                    label: formatDateHeader(dateKey),
                    totalDuration,
                };
            });
    }, [visibleActivities, todayKey, yesterdayKey]);

    // For backwards compat with stats
    const _todayActivities = visibleActivities.filter((a) => a.timestamp >= todayStart);
    const _yesterdayActivities = visibleActivities.filter(
        (a) => a.timestamp >= yesterdayStart && a.timestamp < todayStart
    );

    // Activity stats derived from real metrics data
    const currentlyWatchingCount =
        metricsData?.nowPlaying && Array.isArray(metricsData.nowPlaying)
            ? metricsData.nowPlaying.filter((np) => playbackPresentation(np.playback).playing)
                  .length
            : 0;

    const completedTodayCount = activityData.filter(
        (activity) => activity.timestamp >= todayStart
    ).length;

    let _watchTimeTodayHours = 0;
    if (metricsData?.watchTime?.byDay && Array.isArray(metricsData.watchTime.byDay)) {
        // byDay is keyed by the account's configured timezone, not the browser's
        // - metricsData.today is the account-day string the server used to build
        // these same keys (falls back to browser-local for older cached responses
        // without the field).
        const todayAccount = metricsData.today || todayStart.toLocaleDateString("sv-SE");
        const todayEntry = metricsData.watchTime.byDay.find((d) => d.date === todayAccount);
        if (todayEntry) {
            _watchTimeTodayHours = todayEntry.hours || 0;
        }
    }

    // Same fix as Dashboard's "Active Now" ring: metricsData.summary.activeUsers
    // counts anyone with watch activity anywhere in the metrics period ("watched
    // something recently"), which reads as permanently active on a small
    // instance - it disagreed with this exact page's own "Currently Watching"
    // stat sitting at 0 right above it. Derived from the same live nowPlaying
    // feed instead, deduped by user id (one user can have more than one
    // nowPlaying entry, e.g. the same title under both their Stremio and Nuvio
    // profiles).
    const activeUsersCount = metricsData?.nowPlaying
        ? new Set(metricsData.nowPlaying.filter((np) => !np.unknownDevice).map((np) => np.user.id))
              .size
        : 0;

    // Group task history by time periods (TODO: fetch from API)
    const todayTasks: TaskHistoryItem[] = [];
    const yesterdayTasks: TaskHistoryItem[] = [];
    const olderTasks: TaskHistoryItem[] = [];

    const tabArrange = usePageArrangement("activity", ACTIVITY_TABS as unknown as string[]);
    // A hidden tab can't stay open: move to the first one kept - unless a
    // link asked for it by name (the Dashboard's Open Graveyard).
    const firstTab = tabArrange.shown[0];
    const askedForTab = searchParams.get("view");
    // Undo or Cancel bringing back the tab that was open (while arranging) returns to it.
    const bumpedTab = useRef<typeof viewMode | null>(null);
    useEffect(() => {
        if (askedForTab) {
            return;
        }
        const back = bumpedTab.current;
        if (back && tabArrange.shown.includes(back)) {
            bumpedTab.current = null;
            if (back !== viewMode) {
                setViewMode(back);
            }
            return;
        }
        if (!tabArrange.arranging) {
            bumpedTab.current = null;
        }
        if (firstTab && !tabArrange.shown.includes(viewMode)) {
            if (tabArrange.arranging) {
                bumpedTab.current = viewMode;
            }
            setViewMode(firstTab as typeof viewMode);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tabArrange.shown.join(","), viewMode, tabArrange.arranging]);

    // Page design v2: each tab's own sections can be moved, folded and hidden
    // too. They share the Arrange button with the tabs, and one Reset.
    const hasNowPlayingRows = (metricsData?.nowPlaying?.length ?? 0) > 0;
    const watchArrange = usePageArrangement(
        "activity-watch",
        hasNowPlayingRows ? ["nowPlaying", "numbers", "feed"] : ["numbers", "feed"]
    );
    const graveArrange = usePageArrangement("activity-dropped", ["unfinished", "graveyard"]);
    const tasksArrange = usePageArrangement("activity-tasks", ["numbers", "recent"]);
    const invitesArrange = usePageArrangement("activity-invites", ["waiting", "recent"]);
    const proxyArrange = usePageArrangement("activity-proxy", ["numbers", "claims", "latest"]);
    const tabSections: Record<string, PageArrange> = {
        dropped: graveArrange,
        invites: invitesArrange,
        proxy: proxyArrange,
        tasks: tasksArrange,
        watch: watchArrange,
    };
    const everyArrange = [tabArrange, ...Object.values(tabSections)];
    const follow = (a: PageArrange): PageArrange => ({
        ...a,
        arranging: tabArrange.arranging,
        setArranging: tabArrange.setArranging,
    });
    const pageArrange: PageArrange = v2
        ? {
              ...tabArrange,
              isDefault: everyArrange.every((a) => a.isDefault),
              reset: () =>
                  everyArrange.forEach((a) => {
                      a.reset();
                  }),
          }
        : tabArrange;
    const SECTION_LABELS: Record<string, string> = {
        claims: "Device claims",
        feed: "Watched",
        graveyard: "The Graveyard",
        latest: "Latest requests",
        nowPlaying: "Now Playing",
        numbers: "Numbers",
        recent: "Recent",
        unfinished: "Unfinished",
        waiting: "Waiting for you",
    };
    const [answering, setAnswering] = useState<string | null>(null);
    const [showAllInvites, setShowAllInvites] = useState(false);
    // Which app each person is in, for the Now Playing banners.
    const providerByUser = useMemo(() => {
        const m = new Map<string, string>();
        for (const a of metricsData?.recentActivity || []) {
            if (a.user.providerType) {
                m.set(a.user.id, a.user.providerType);
            }
        }
        return m;
    }, [metricsData]);
    // Classic: the same banners as a person's Home, with the live-updated time
    // and how long they have watched under each.
    const classicNowPlaying = metricsData?.nowPlaying?.length ? (
        <NowPlayingV2
            detail={(np) => (
                <>
                    <WatchingForLine metricsData={metricsData} nowTick={nowTick} np={np} />
                    <PlaybackFreshnessLine row={np} />
                </>
            )}
            max={6}
            moreHref="/activity"
            providerByUser={providerByUser}
            rows={metricsData.nowPlaying}
        />
    ) : null;
    const answerRequest = async (r: InviteRequest, accept: boolean) => {
        setAnswering(r.id);
        try {
            if (accept) {
                await api.acceptInviteRequest(r.id);
            } else {
                await api.rejectInviteRequest(r.id);
            }
            toast.success(
                accept ? `Approved ${r.username || r.email}` : `Declined ${r.username || r.email}`
            );
            await fetchData(false);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Couldn’t answer that request");
        } finally {
            setAnswering(null);
        }
    };

    const feedExtras = (
        <>
            {(visibleCount < filteredActivities.length ||
                (metricsData?.activityTruncated && !olderLoaded)) && (
                <div className="mt-6 text-center" ref={loadMoreRef}>
                    {isLoadingMore || loadingOlder ? (
                        <div className="flex items-center justify-center gap-2 py-4 text-muted text-sm">
                            <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                            <span>
                                {loadingOlder ? "Loading your older history…" : "Loading more..."}
                            </span>
                        </div>
                    ) : (
                        <V2Button onClick={loadMore}>
                            {visibleCount >= filteredActivities.length
                                ? "Load older history"
                                : "Load more activity"}
                        </V2Button>
                    )}
                </div>
            )}
        </>
    );

    const v2Watched = (() => {
        const arr = follow(watchArrange);
        return (
            <div className="flex flex-col">
                {arr.shown.map((id) => {
                    if (id === "nowPlaying" && metricsData?.nowPlaying?.length) {
                        return (
                            <ArrangeSection
                                arrange={arr}
                                id={id}
                                key={id}
                                meta={`${metricsData.nowPlaying.length} watching`}
                                title="Now Playing"
                            >
                                <NowPlayingV2
                                    max={12}
                                    providerByUser={providerByUser}
                                    rows={metricsData.nowPlaying}
                                />
                            </ArrangeSection>
                        );
                    }
                    if (id === "numbers") {
                        return (
                            <ArrangeSection arrange={arr} id={id} key={id} title="Today">
                                <V2Numbers
                                    items={[
                                        {
                                            label: "Watching now",
                                            value: isLoading ? "…" : currentlyWatchingCount,
                                        },
                                        {
                                            label: "Watched today",
                                            value: isLoading ? "…" : completedTodayCount,
                                        },
                                        {
                                            label: "Watch time today",
                                            value: isLoading
                                                ? "…"
                                                : formatHours(liveWatchTimeTodayHours),
                                        },
                                        {
                                            label: "Active people",
                                            value: isLoading ? "…" : activeUsersCount,
                                        },
                                    ]}
                                />
                            </ArrangeSection>
                        );
                    }
                    if (id === "feed") {
                        return (
                            <ArrangeSection
                                arrange={arr}
                                id={id}
                                key={id}
                                meta={isLoading ? undefined : `${filteredActivities.length}`}
                                title="Watched"
                            >
                                <div className="mb-3 flex flex-wrap items-center gap-3">
                                    <SearchInput
                                        className="w-64"
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder="Search users or content..."
                                        recentKey="activity"
                                        size="sm"
                                        value={searchQuery}
                                    />
                                    {selectedGroup && (
                                        <Badge
                                            className="flex items-center gap-2 py-1 pr-1 pl-3"
                                            variant="secondary"
                                        >
                                            <FolderIcon className="h-3.5 w-3.5" />
                                            <span>
                                                {groups.find((g) => g.id === selectedGroup)?.name ||
                                                    "Group"}
                                            </span>
                                            <button
                                                aria-label="Show every group"
                                                className="rounded-md p-0.5 transition-colors hover:bg-white/20"
                                                onClick={() => setSelectedGroup(null)}
                                                type="button"
                                            >
                                                <XMarkIcon className="h-3.5 w-3.5" />
                                            </button>
                                        </Badge>
                                    )}
                                </div>
                                <div className="mb-5">
                                    <ActivityFilterBar
                                        onChange={setFilters}
                                        people={filterOptions.people}
                                        profileApps={filterOptions.profileApps}
                                        profileNames={filterOptions.profileNames}
                                        profileSources={filterOptions.profileSources}
                                        profiles={filterOptions.profiles}
                                        sources={filterOptions.sources}
                                        value={filters}
                                    />
                                </div>
                                {isLoading && filteredActivities.length === 0 && (
                                    <CardsSkeleton
                                        count={watchActivityViewMode === "list" ? 6 : 14}
                                        kind="posters"
                                        label="Loading what was watched"
                                        v2
                                        view={watchActivityViewMode === "list" ? "list" : "grid"}
                                    />
                                )}
                                {groupedActivities.map((group) => (
                                    <div className="mb-6" key={group.dateKey}>
                                        <div className="mb-2.5 flex items-baseline gap-2">
                                            <h3 className="font-semibold text-[15px] text-default">
                                                {group.label}
                                            </h3>
                                            <span className="text-muted text-sm">
                                                {group.activities.length} ·{" "}
                                                {formatHours(group.totalDuration / 3600)}
                                            </span>
                                        </div>
                                        {watchActivityViewMode === "grid" ? (
                                            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8">
                                                {group.gridActivities.map((activity) => (
                                                    <ActivityCardGrid
                                                        activity={activity}
                                                        key={activity.id}
                                                        onFilterByContent={handleFilterByContent}
                                                        onMenu={handleMenu}
                                                        onOpenDetails={setDetailModalItem}
                                                    />
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="v2-list">
                                                {group.activities.map((activity) => (
                                                    <ActivityRowV2
                                                        activity={activity}
                                                        key={activity.id}
                                                        onFilterByContent={handleFilterByContent}
                                                        onMenu={handleMenu}
                                                        onOpenDetails={setDetailModalItem}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))}
                                {!isLoading && filteredActivities.length === 0 && (
                                    <div className="v2-box v2-box-pad py-12 text-center">
                                        <ClockIcon className="mx-auto mb-3 h-9 w-9 text-subtle" />
                                        <h3 className="mb-1 font-semibold text-default text-lg">
                                            No activity found
                                        </h3>
                                        <p
                                            className="mx-auto mb-4 text-muted"
                                            style={{ maxWidth: "448px" }}
                                        >
                                            {searchQuery
                                                ? `Nothing matches “${searchQuery}”. Try a different search.`
                                                : "Nothing matches your filters. Try changing them."}
                                        </p>
                                        <V2Button
                                            onClick={() => {
                                                setSearchQuery("");
                                                setFilters(EMPTY_FILTERS);
                                                setEpisodeFilter(null);
                                            }}
                                        >
                                            Clear filters
                                        </V2Button>
                                    </div>
                                )}
                                {feedExtras}
                            </ArrangeSection>
                        );
                    }
                    return null;
                })}
            </div>
        );
    })();

    const v2Tasks = (() => {
        const arr = follow(tasksArrange);
        const wordsOf = (t: TaskHistoryItem) =>
            t.status === "success" ? "Worked" : t.status === "partial" ? "Partly" : "Failed";
        const toneOf = (t: TaskHistoryItem) =>
            t.status === "success"
                ? ("live" as const)
                : t.status === "partial"
                  ? ("warn" as const)
                  : ("bad" as const);
        return (
            <div className="flex flex-col">
                {arr.shown.map((id) =>
                    id === "numbers" ? (
                        <ArrangeSection arrange={arr} id={id} key={id} title="Tasks">
                            <V2Numbers
                                items={[
                                    {
                                        label: "Worked",
                                        value: taskHistory.filter((t) => t.status === "success")
                                            .length,
                                    },
                                    {
                                        label: "Partly",
                                        value: taskHistory.filter((t) => t.status === "partial")
                                            .length,
                                    },
                                    {
                                        label: "Failed",
                                        value: taskHistory.filter((t) => t.status === "failed")
                                            .length,
                                    },
                                    { label: "All tasks", value: taskHistory.length },
                                ]}
                            />
                        </ArrangeSection>
                    ) : id === "recent" ? (
                        <ArrangeSection
                            arrange={arr}
                            id={id}
                            key={id}
                            meta={taskHistory.length}
                            title="Recent"
                        >
                            {taskHistory.length === 0 ? (
                                <div className="v2-box v2-box-pad py-10 text-center">
                                    <ClockIcon className="mx-auto mb-3 h-9 w-9 text-subtle" />
                                    <h3 className="mb-1 font-semibold text-default text-lg">
                                        No task history yet
                                    </h3>
                                    <p className="mx-auto text-muted" style={{ maxWidth: "448px" }}>
                                        Syncs, backups and imports will show here once they have
                                        run.
                                    </p>
                                </div>
                            ) : (
                                <div className="v2-list">
                                    {taskHistory.map((t) => (
                                        <StatusRow
                                            key={t.id}
                                            line={[
                                                formatTimestamp(t.timestamp),
                                                t.details.total === undefined
                                                    ? null
                                                    : `${t.details.success}/${t.details.total} worked`,
                                                t.details.groupName
                                                    ? `Group: ${t.details.groupName}`
                                                    : null,
                                                t.details.filename || null,
                                                `took ${formatTaskDuration(t.duration)}`,
                                            ]
                                                .filter(Boolean)
                                                .join(" · ")}
                                            title={getTaskName(t.type)}
                                            tone={toneOf(t)}
                                            words={wordsOf(t)}
                                        />
                                    ))}
                                </div>
                            )}
                        </ArrangeSection>
                    ) : null
                )}
            </div>
        );
    })();

    const v2Invites = (() => {
        const arr = follow(invitesArrange);
        const waiting = invitations.flatMap((inv) =>
            (inv.requests || []).filter((r) => r.status === "pending").map((r) => ({ inv, r }))
        );
        const wordsOf = (a: InviteHistoryItem["action"]) =>
            a === "used"
                ? { tone: "live" as const, words: "Joined" }
                : a === "created"
                  ? { tone: "ok" as const, words: "Open" }
                  : a === "expired"
                    ? { tone: "bad" as const, words: "Ended" }
                    : { tone: "off" as const, words: "Removed" };
        const history = showAllInvites ? inviteHistory : inviteHistory.slice(0, 30);
        const titleOf = (i: InviteHistoryItem) =>
            i.action === "used"
                ? `${i.userName || "Someone"} joined ${i.groupName}`
                : i.action === "created"
                  ? `Invite ${i.inviteCode} created`
                  : i.action === "expired"
                    ? `${i.inviteCode} ran out of time`
                    : `Invite ${i.inviteCode} removed`;
        const state = isLoading ? (
            <CardsSkeleton count={4} kind="people" label="Loading invitations" v2 view="list" />
        ) : error ? (
            <div className="v2-box v2-box-pad">
                <LoadError error={error} what="the invitation history" />
            </div>
        ) : null;
        return (
            <div className="flex flex-col">
                {arr.shown.map((id) => {
                    if (id === "waiting") {
                        if (!(isLoading || error) && waiting.length === 0) {
                            return null;
                        }
                        return (
                            <ArrangeSection
                                arrange={arr}
                                id={id}
                                key={id}
                                meta={waiting.length}
                                title="Waiting for you"
                            >
                                {state || (
                                    <div className="v2-list">
                                        {waiting.map(({ inv, r }) => (
                                            <StatusRow
                                                actions={
                                                    <>
                                                        <V2Button
                                                            disabled={answering === r.id}
                                                            onClick={() => answerRequest(r, false)}
                                                        >
                                                            Reject
                                                        </V2Button>
                                                        <V2Button
                                                            disabled={answering === r.id}
                                                            onClick={() => answerRequest(r, true)}
                                                            primary
                                                        >
                                                            Approve
                                                        </V2Button>
                                                    </>
                                                }
                                                key={r.id}
                                                line={`${formatTimestamp(new Date(r.createdAt))} · ${inv.inviteCode || inv.code || ""}`}
                                                title={`${r.username || r.email} asked to join ${inv.groupName || "your household"}`}
                                                tone="warn"
                                                words="Waiting"
                                            />
                                        ))}
                                    </div>
                                )}
                            </ArrangeSection>
                        );
                    }
                    if (id === "recent") {
                        return (
                            <ArrangeSection
                                arrange={arr}
                                id={id}
                                key={id}
                                meta={isLoading ? undefined : inviteHistory.length}
                                title="Recent"
                            >
                                {state ||
                                    (inviteHistory.length === 0 ? (
                                        <div className="v2-box v2-box-pad py-10 text-center">
                                            <EnvelopeIcon className="mx-auto mb-3 h-9 w-9 text-subtle" />
                                            <h3 className="mb-1 font-semibold text-default text-lg">
                                                No invitation history
                                            </h3>
                                            <p
                                                className="mx-auto text-muted"
                                                style={{ maxWidth: "448px" }}
                                            >
                                                It appears here when invitations are created, used
                                                or run out.
                                            </p>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="v2-list">
                                                {history.map((i) => {
                                                    const w = wordsOf(i.action);
                                                    return (
                                                        <StatusRow
                                                            key={i.id}
                                                            line={`${formatTimestamp(i.timestamp)} · ${i.groupName}${i.inviteCode ? ` · ${i.inviteCode}` : ""}`}
                                                            title={titleOf(i)}
                                                            tone={w.tone}
                                                            words={w.words}
                                                        />
                                                    );
                                                })}
                                            </div>
                                            {inviteHistory.length > history.length && (
                                                <div className="mt-4 text-center">
                                                    <V2Button
                                                        onClick={() => setShowAllInvites(true)}
                                                    >
                                                        Show all {inviteHistory.length}
                                                    </V2Button>
                                                </div>
                                            )}
                                        </>
                                    ))}
                            </ArrangeSection>
                        );
                    }
                    return null;
                })}
            </div>
        );
    })();

    const v2Body = v2 ? (
        <>
            {viewMode === "watch" ? (
                v2Watched
            ) : viewMode === "dropped" ? (
                <DroppedShowsPanel v2Arrange={follow(graveArrange)} />
            ) : viewMode === "invites" ? (
                v2Invites
            ) : viewMode === "proxy" ? (
                <ProxyHistoryView v2Arrange={follow(proxyArrange)} />
            ) : (
                v2Tasks
            )}
            <HiddenTray
                arrange={follow(tabSections[viewMode] || watchArrange)}
                labelOf={(k) => SECTION_LABELS[k] || k}
                note="Hidden only here. Tap one to bring it back."
            />
        </>
    ) : null;

    const groupFilterSelect = (
        <select
            // group-filter-select (globals.css) caps this on mobile only -
            // a native <select> sizes itself to its longest option text (e.g.
            // "SLICK STREMIO Imports"), wide enough to overlap the logo on a
            // phone. A Tailwind max-w-[110px] class doesn't work here: it's
            // layered CSS, and globals.css's unlayered `* { max-width: 100vw }`
            // always wins over it regardless of source order - see that rule's
            // own comment for the same issue.
            className="group-filter-select overflow-hidden text-ellipsis whitespace-nowrap rounded-lg border border-default bg-surface px-3 py-2 text-default text-sm focus:border-primary focus:outline-none"
            onChange={(e) => setSelectedGroup(e.target.value || null)}
            value={selectedGroup || ""}
        >
            <option value="">All Groups</option>
            {groups.map((group) => (
                <option key={group.id} value={group.id}>
                    {group.name}
                </option>
            ))}
        </select>
    );

    return (
        <Wrapper>
            {layoutMode !== "nebula" && (
                <Header
                    actions={
                        <div className="flex flex-wrap items-center gap-3">
                            <Freshness at={lastRefresh ? lastRefresh.getTime() : null} />
                            <ArrangeButton arrange={pageArrange} />
                            {groupFilterSelect}
                        </div>
                    }
                    subtitle={
                        v2
                            ? "Everything watched and every sync, newest first"
                            : "Track watch history and sync operations across your SlickSync instance"
                    }
                    title="Activity"
                />
            )}

            {/* Nebula gets the same 72rem centered column as Dashboard - set
          inline, not via a max-w-* class, since globals.css's unlayered
          `* { max-width: 100vw }` silently no-ops any Tailwind max-w-*
          class (see PageContainer.tsx for the full explanation). Only the
          Watch tab's stat cards and this outer chrome are Nebula-styled so
          far - Tasks/Invites/Proxy still render Current's existing Card
          styling below, since their content involves a lot of carefully-
          debugged session-matching logic (see the Now Playing duration
          calc a bit further down) that isn't worth the risk of duplicating
          into a second copy right now. */}
            <div className={layoutMode === "nebula" ? "px-4 pt-6 pb-8 md:px-6" : "p-8"}>
                <div
                    className={layoutMode === "nebula" ? "mx-auto" : ""}
                    style={
                        layoutMode === "nebula"
                            ? { maxWidth: "var(--interface-content-width)" }
                            : undefined
                    }
                >
                    {layoutMode === "nebula" && (
                        <NebulaPageHeading
                            actions={
                                <div className="flex flex-wrap items-center gap-2">
                                    <Freshness at={lastRefresh ? lastRefresh.getTime() : null} />
                                    <ArrangeButton arrange={pageArrange} />
                                    {groupFilterSelect}
                                </div>
                            }
                            subtitle={
                                v2
                                    ? "Everything watched and every sync, newest first"
                                    : "Track watch history and sync operations across your SlickSync instance"
                            }
                            title="Activity"
                        />
                    )}
                    {/* Arranging: the tabs as a list to move and hide. */}
                    <ArrangeBar arrange={pageArrange} />
                    {tabArrange.arranging && (
                        <div className="v2-list mb-4">
                            {tabArrange.shown.map((k) => (
                                <div className="v2-row" key={k}>
                                    <span className="flex-1 font-medium text-default text-sm">
                                        {ACTIVITY_TAB_LABELS[k]}
                                    </span>
                                    <ArrangeControls
                                        arrange={tabArrange}
                                        hideLabel="Hide the tab"
                                        id={k}
                                        label={ACTIVITY_TAB_LABELS[k]}
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                    {tabArrange.arranging && (
                        <HiddenTray
                            arrange={tabArrange}
                            labelOf={(k) => ACTIVITY_TAB_LABELS[k] || k}
                            note="Hidden tabs only leave the row; nothing in them is lost. Tap one to bring it back."
                        />
                    )}
                    {/* Primary Tabs - Centered */}
                    <PageToolbar
                        animate={false}
                        filterTabs={{
                            activeKey: viewMode,
                            layoutId: "activity-primary-tabs",
                            onChange: (key) => {
                                bumpedTab.current = null;
                                setViewMode(
                                    key as "watch" | "tasks" | "invites" | "proxy" | "dropped"
                                );
                            },
                            options: (() => {
                                const all = [
                                    {
                                        icon: <PlayIcon className="h-4 w-4" />,
                                        key: "watch",
                                        label: "Watched",
                                    },
                                    // Shows started and then dropped - see getAbandonedShows.
                                    {
                                        icon: <ArchiveBoxIcon className="h-4 w-4" />,
                                        key: "dropped",
                                        label: "Graveyard",
                                    },
                                    {
                                        icon: <ClockIcon className="h-4 w-4" />,
                                        key: "tasks",
                                        label: "Tasks",
                                    },
                                    {
                                        icon: <EnvelopeIcon className="h-4 w-4" />,
                                        key: "invites",
                                        label: "Invites",
                                    },
                                    {
                                        icon: <ShieldCheckIcon className="h-4 w-4" />,
                                        key: "proxy",
                                        label: "Proxy",
                                    },
                                ];
                                // The open tab stays in the row even if hidden (a link asked for it).
                                return tabArrange.shown
                                    .concat(tabArrange.shown.includes(viewMode) ? [] : [viewMode])
                                    .map((k) => all.find((o) => o.key === k))
                                    .filter((o): o is (typeof all)[number] => !!o);
                            })(),
                        }}
                        rightActions={
                            <ResetSaved
                                atDefault={viewMode === "watch"}
                                ids={["activity"]}
                                onReset={() => setViewMode("watch")}
                            />
                        }
                    />

                    {v2 ? (
                        v2Body
                    ) : viewMode === "watch" ? (
                        <>
                            {/* Activity Stats (from real metrics data) */}
                            <PageSection className="mb-6" delay={0.05}>
                                <MetricStrip
                                    items={[
                                        {
                                            icon: <PlayIcon className="h-6 w-6" />,
                                            label: "Currently Watching",
                                            value: isLoading
                                                ? "..."
                                                : String(currentlyWatchingCount),
                                        },
                                        {
                                            icon: <CheckCircleIcon className="h-6 w-6" />,
                                            label: "Watched Today",
                                            value: isLoading ? "..." : String(completedTodayCount),
                                        },
                                        {
                                            icon: <ClockIcon className="h-6 w-6" />,
                                            label: "Watch Time Today",
                                            value: isLoading
                                                ? "..."
                                                : formatHours(liveWatchTimeTodayHours),
                                        },
                                        {
                                            icon: <UserIcon className="h-6 w-6" />,
                                            label: "Active Users",
                                            value: isLoading ? "..." : String(activeUsersCount),
                                        },
                                    ]}
                                />
                            </PageSection>

                            {metricsData?.nowPlaying && metricsData.nowPlaying.length > 0 && (
                                <PageSection className="mb-6" delay={0.02}>
                                    {layoutMode === "nebula" ? (
                                        <div
                                            className={`${NEBULA_GLASS_CLASS} p-5`}
                                            style={nebulaGlassStyle}
                                        >
                                            <NebulaGlassStripe />
                                            <NowPlayingHeader
                                                count={metricsData.nowPlaying.length}
                                            />
                                            {classicNowPlaying}
                                        </div>
                                    ) : (
                                        <Card
                                            className="border-2 border-primary/30 bg-primary/5"
                                            padding="md"
                                        >
                                            <NowPlayingHeader
                                                count={metricsData.nowPlaying.length}
                                            />
                                            {classicNowPlaying}
                                        </Card>
                                    )}
                                </PageSection>
                            )}

                            {/* Search and View Toggle - Below Stat Cards */}
                            <PageSection className="mb-6" delay={0.08}>
                                <div className="flex items-center justify-between gap-4">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <SearchInput
                                            className="w-64"
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder="Search users or content..."
                                            recentKey="activity"
                                            size="sm"
                                            value={searchQuery}
                                        />

                                        {selectedGroup && (
                                            <Badge
                                                className="flex items-center gap-2 py-1 pr-1 pl-3"
                                                variant="secondary"
                                            >
                                                <FolderIcon className="h-3.5 w-3.5" />
                                                <span>
                                                    {groups.find((g) => g.id === selectedGroup)
                                                        ?.name || "Group"}
                                                </span>
                                                <button
                                                    className="rounded-md p-0.5 transition-colors hover:bg-white/20"
                                                    onClick={() => setSelectedGroup(null)}
                                                    type="button"
                                                >
                                                    <XMarkIcon className="h-3.5 w-3.5" />
                                                </button>
                                            </Badge>
                                        )}
                                    </div>
                                </div>
                                <div className="mt-3">
                                    <ActivityFilterBar
                                        onChange={setFilters}
                                        people={filterOptions.people}
                                        profileApps={filterOptions.profileApps}
                                        profileNames={filterOptions.profileNames}
                                        profileSources={filterOptions.profileSources}
                                        profiles={filterOptions.profiles}
                                        sources={filterOptions.sources}
                                        value={filters}
                                    />
                                </div>
                            </PageSection>

                            {/* Activity Feed */}
                            <div className="space-y-6">
                                {/* Date-grouped activities */}
                                {/* cv-day-section: offscreen day groups cost zero render work
                  (see globals.css) - the browser skips style/layout/paint
                  for them entirely until scrolled near. This page's answer
                  to deep-scroll cost, chosen over windowed virtualization
                  because the day-panel structure (Nebula glass wrappers,
                  headers, grid/list modes) would have to be flattened to
                  virtualize, while this changes nothing structurally.
                  Menus/modals are portaled to <body>, so the paint
                  containment this implies can't clip them (verified). */}
                                {isLoading && filteredActivities.length === 0 && (
                                    <CardsSkeleton
                                        count={watchActivityViewMode === "list" ? 6 : 14}
                                        kind="posters"
                                        label="Loading what was watched"
                                        v2={false}
                                        view={watchActivityViewMode === "list" ? "list" : "grid"}
                                    />
                                )}
                                {groupedActivities.map((group, groupIndex) => (
                                    <PageSection
                                        className="cv-day-section"
                                        delay={0.1 + groupIndex * 0.02}
                                        key={group.dateKey}
                                    >
                                        {/* Nebula wraps each day's group in its own glass panel
                      instead of a flat heading-on-background section - the
                      grid/list of cards inside (ActivityCardGrid/ActivityCard)
                      is completely unchanged either way, only the wrapper
                      differs. */}
                                        <div className="activity-day-panel">
                                            {layoutMode === "nebula" && <NebulaGlassStripe />}
                                            <div className="activity-day-header mb-5 flex items-center gap-3">
                                                <CalendarIcon
                                                    className={`h-5 w-5 ${group.isToday ? "text-secondary" : group.isYesterday ? "text-muted" : "text-subtle"}`}
                                                />
                                                <div className="flex items-baseline gap-2">
                                                    <h2 className="font-display font-semibold text-default text-lg">
                                                        {group.label}
                                                    </h2>
                                                    <span className="text-muted text-sm">
                                                        • {formatHours(group.totalDuration / 3600)}
                                                        <span className="ml-1 opacity-70">
                                                            ({group.activities.length})
                                                        </span>
                                                    </span>
                                                </div>
                                            </div>

                                            {watchActivityViewMode === "grid" ? (
                                                // Grid view - Cinematic poster cards. Uses gridActivities
                                                // (same content/day merged across users - see
                                                // buildGridWatchers), not the raw per-event activities
                                                // list view uses.
                                                <div
                                                    className="activity-poster-grid"
                                                    style={
                                                        isTV
                                                            ? {
                                                                  gridTemplateColumns:
                                                                      "repeat(8, minmax(0, 1fr))",
                                                              }
                                                            : undefined
                                                    }
                                                >
                                                    {group.gridActivities.map((activity, _idx) => (
                                                        <ActivityCardGrid
                                                            activity={activity}
                                                            focusable={isTV}
                                                            key={activity.id}
                                                            onFilterByContent={
                                                                handleFilterByContent
                                                            }
                                                            onMenu={isTV ? undefined : handleMenu}
                                                            onOpenDetails={setDetailModalItem}
                                                        />
                                                    ))}
                                                </div>
                                            ) : (
                                                // List view - Traditional activity cards
                                                <StaggerContainer className="space-y-3">
                                                    {group.activities.map((activity) => (
                                                        <StaggerItem key={activity.id}>
                                                            <ActivityCard
                                                                activity={activity}
                                                                focusable={isTV}
                                                                onFilterByContent={
                                                                    handleFilterByContent
                                                                }
                                                                onFilterByEpisode={
                                                                    handleFilterByEpisode
                                                                }
                                                                onMenu={
                                                                    isTV ? undefined : handleMenu
                                                                }
                                                                onOpenDetails={setDetailModalItem}
                                                            />
                                                        </StaggerItem>
                                                    ))}
                                                </StaggerContainer>
                                            )}
                                        </div>
                                    </PageSection>
                                ))}

                                {/* Empty state */}
                                {!isLoading && filteredActivities.length === 0 ? (
                                    <PageSection delay={0.1}>
                                        <Card className="py-16 text-center" padding="lg">
                                            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-hover">
                                                <ClockIcon className="h-8 w-8 text-subtle" />
                                            </div>
                                            <h3 className="mb-2 font-semibold text-default text-lg">
                                                No Activity Found
                                            </h3>
                                            <p
                                                className="mx-auto text-muted"
                                                style={{ maxWidth: "448px" }}
                                            >
                                                {searchQuery
                                                    ? `No activity matches "${searchQuery}". Try a different search term.`
                                                    : "No activity matches your current filters. Try adjusting your filters."}
                                            </p>
                                            <Button
                                                className="mt-6"
                                                onClick={() => {
                                                    setSearchQuery("");
                                                    setFilters(EMPTY_FILTERS);
                                                    setEpisodeFilter(null);
                                                }}
                                                variant="glass"
                                            >
                                                Clear Filters
                                            </Button>
                                        </Card>
                                    </PageSection>
                                ) : null}
                            </div>

                            {/* Infinite scroll sentinel & Load More fallback */}
                            {/* Still offered once everything loaded is on screen, as long as the
                server said it capped the feed - otherwise reaching the end would
                hide the only way to ask for the rest. */}
                            {(visibleCount < filteredActivities.length ||
                                (metricsData?.activityTruncated && !olderLoaded)) && (
                                <div className="mt-8" ref={loadMoreRef}>
                                    <div className="text-center">
                                        {isLoadingMore || loadingOlder ? (
                                            <div className="flex items-center justify-center gap-2 py-4 text-muted text-sm">
                                                <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                                <span>
                                                    {loadingOlder
                                                        ? "Loading your older history…"
                                                        : "Loading more..."}
                                                </span>
                                            </div>
                                        ) : (
                                            (() => {
                                                const reachingBack =
                                                    visibleCount >= filteredActivities.length;
                                                const btn = (
                                                    <Button
                                                        onClick={loadMore}
                                                        size="lg"
                                                        variant="glass"
                                                    >
                                                        {reachingBack
                                                            ? "Load older history"
                                                            : "Load more activity"}
                                                    </Button>
                                                );
                                                return isTV ? (
                                                    <TVFocusable onEnterPress={loadMore}>
                                                        {btn}
                                                    </TVFocusable>
                                                ) : (
                                                    btn
                                                );
                                            })()
                                        )}
                                    </div>
                                </div>
                            )}
                        </>
                    ) : viewMode === "invites" ? (
                        <>
                            {/* Invitation History Stats */}
                            <PageSection className="mb-6" delay={0.05}>
                                <MetricStrip
                                    items={[
                                        {
                                            icon: <EnvelopeIcon className="h-6 w-6" />,
                                            label: "Total Invites",
                                            value: isLoading ? "..." : inviteHistory.length,
                                        },
                                        {
                                            icon: <EnvelopeIcon className="h-6 w-6" />,
                                            label: "Created",
                                            value: isLoading
                                                ? "..."
                                                : inviteHistory.filter(
                                                      (i) => i.action === "created"
                                                  ).length,
                                        },
                                        {
                                            icon: <CheckCircleIcon className="h-6 w-6" />,
                                            label: "Used",
                                            value: isLoading
                                                ? "..."
                                                : inviteHistory.filter((i) => i.action === "used")
                                                      .length,
                                        },
                                        {
                                            icon: <ClockIcon className="h-6 w-6" />,
                                            label: "Expired",
                                            value: isLoading
                                                ? "..."
                                                : inviteHistory.filter(
                                                      (i) => i.action === "expired"
                                                  ).length,
                                        },
                                    ]}
                                />
                            </PageSection>

                            {/* Invitation History Feed */}
                            <div className="space-y-6">
                                {isLoading ? (
                                    <PageSection delay={0.1}>
                                        <CardsSkeleton
                                            count={4}
                                            kind="people"
                                            label="Loading invitations"
                                            v2={false}
                                            view="list"
                                        />
                                    </PageSection>
                                ) : error ? (
                                    <PageSection delay={0.1}>
                                        <Card padding="lg">
                                            <LoadError
                                                error={error}
                                                what="the invitation history"
                                            />
                                        </Card>
                                    </PageSection>
                                ) : inviteHistory.length === 0 ? (
                                    <PageSection delay={0.1}>
                                        <Card className="py-16 text-center" padding="lg">
                                            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-hover">
                                                <EnvelopeIcon className="h-8 w-8 text-subtle" />
                                            </div>
                                            <h3 className="mb-2 font-semibold text-default text-lg">
                                                No Invitation History
                                            </h3>
                                            <p
                                                className="mx-auto text-muted"
                                                style={{ maxWidth: "448px" }}
                                            >
                                                Invitation history will appear here when invitations
                                                are created, used, or expire.
                                            </p>
                                        </Card>
                                    </PageSection>
                                ) : (
                                    [
                                        {
                                            badge: "primary" as const,
                                            delay: 0.1,
                                            icon: "text-primary",
                                            items: inviteHistory.filter(
                                                (i) => new Date(i.timestamp) >= todayStart
                                            ),
                                            key: "today",
                                            label: "Today",
                                        },
                                        {
                                            badge: "muted" as const,
                                            delay: 0.15,
                                            icon: "text-muted",
                                            items: inviteHistory.filter((i) => {
                                                const d = new Date(i.timestamp);
                                                return d >= yesterdayStart && d < todayStart;
                                            }),
                                            key: "yesterday",
                                            label: "Yesterday",
                                        },
                                        {
                                            badge: "muted" as const,
                                            delay: 0.2,
                                            icon: "text-subtle",
                                            items: inviteHistory.filter(
                                                (i) => new Date(i.timestamp) < yesterdayStart
                                            ),
                                            key: "earlier",
                                            label: "Earlier",
                                        },
                                    ].map((group) =>
                                        group.items.length === 0 ? null : (
                                            <PageSection delay={group.delay} key={group.key}>
                                                {/* Nebula wraps each date group in its own glass panel,
                          same as the Watch tab - the rows inside
                          (InviteHistoryRow) are identical either way. */}
                                                <div className="activity-day-panel">
                                                    {layoutMode === "nebula" && (
                                                        <NebulaGlassStripe />
                                                    )}
                                                    <div className="mb-4 flex items-center gap-3">
                                                        <CalendarIcon
                                                            className={`h-5 w-5 ${group.icon}`}
                                                        />
                                                        <h2 className="font-display font-semibold text-default text-lg">
                                                            {group.label}
                                                        </h2>
                                                        <Badge size="sm" variant={group.badge}>
                                                            {group.items.length}
                                                        </Badge>
                                                    </div>
                                                    <StaggerContainer className="space-y-3">
                                                        {group.items.map((invite) => (
                                                            <StaggerItem key={invite.id}>
                                                                <InviteHistoryRow invite={invite} />
                                                            </StaggerItem>
                                                        ))}
                                                    </StaggerContainer>
                                                </div>
                                            </PageSection>
                                        )
                                    )
                                )}
                            </div>
                        </>
                    ) : viewMode === "dropped" ? (
                        <PageSection delay={0.05}>
                            <DroppedShowsPanel />
                        </PageSection>
                    ) : viewMode === "proxy" ? (
                        <ProxyHistoryView />
                    ) : (
                        <>
                            {/* Task History Stats */}
                            <PageSection className="mb-6" delay={0.05}>
                                <MetricStrip
                                    items={[
                                        {
                                            icon: <CheckCircleIcon className="h-6 w-6" />,
                                            label: "Successful",
                                            value: taskHistory.filter((t) => t.status === "success")
                                                .length,
                                        },
                                        {
                                            icon: <ExclamationTriangleIcon className="h-6 w-6" />,
                                            label: "Partial",
                                            value: taskHistory.filter((t) => t.status === "partial")
                                                .length,
                                        },
                                        {
                                            icon: <ExclamationTriangleIcon className="h-6 w-6" />,
                                            label: "Failed",
                                            value: taskHistory.filter((t) => t.status === "failed")
                                                .length,
                                        },
                                        {
                                            icon: <ClockIcon className="h-6 w-6" />,
                                            label: "Total Tasks",
                                            value: taskHistory.length,
                                        },
                                    ]}
                                />
                            </PageSection>

                            {/* Task History Feed */}
                            <div className="space-y-6">
                                {[
                                    {
                                        badge: "primary" as const,
                                        delay: 0.1,
                                        icon: "text-primary",
                                        items: todayTasks,
                                        key: "today",
                                        label: "Today",
                                    },
                                    {
                                        badge: "muted" as const,
                                        delay: 0.15,
                                        icon: "text-muted",
                                        items: yesterdayTasks,
                                        key: "yesterday",
                                        label: "Yesterday",
                                    },
                                    {
                                        badge: "muted" as const,
                                        delay: 0.2,
                                        icon: "text-subtle",
                                        items: olderTasks,
                                        key: "earlier",
                                        label: "Earlier",
                                    },
                                ].map((group) =>
                                    group.items.length === 0 ? null : (
                                        <PageSection delay={group.delay} key={group.key}>
                                            {/* Same glass-panel-per-date-group treatment as Watch and
                      Invites - TaskHistoryCard itself is unchanged either way. */}
                                            <div className="activity-day-panel">
                                                {layoutMode === "nebula" && <NebulaGlassStripe />}
                                                <div className="activity-day-header mb-5 flex items-center gap-3">
                                                    <CalendarIcon
                                                        className={`h-5 w-5 ${group.icon}`}
                                                    />
                                                    <h2 className="font-display font-semibold text-default text-lg">
                                                        {group.label}
                                                    </h2>
                                                    <Badge size="sm" variant={group.badge}>
                                                        {group.items.length}
                                                    </Badge>
                                                </div>
                                                <StaggerContainer className="space-y-3">
                                                    {group.items.map((task) => (
                                                        <StaggerItem key={task.id}>
                                                            <TaskHistoryCard task={task} />
                                                        </StaggerItem>
                                                    ))}
                                                </StaggerContainer>
                                            </div>
                                        </PageSection>
                                    )
                                )}

                                {/* Empty state */}
                                {taskHistory.length === 0 ? (
                                    <PageSection delay={0.1}>
                                        <Card className="py-16 text-center" padding="lg">
                                            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-hover">
                                                <ClockIcon className="h-8 w-8 text-subtle" />
                                            </div>
                                            <h3 className="mb-2 font-semibold text-default text-lg">
                                                No Task History
                                            </h3>
                                            <p
                                                className="mx-auto text-muted"
                                                style={{ maxWidth: "448px" }}
                                            >
                                                Task history will appear here after running sync
                                                operations, backups, or imports.
                                            </p>
                                        </Card>
                                    </PageSection>
                                ) : null}
                            </div>

                            {/* Load More */}
                            {taskHistory.length > 0 ? (
                                <PageSection className="mt-8" delay={0.25}>
                                    <div className="text-center">
                                        <Button size="lg" variant="glass">
                                            Load More History
                                        </Button>
                                    </div>
                                </PageSection>
                            ) : null}
                        </>
                    )}
                </div>
            </div>

            {menuFor &&
                (() => {
                    const a = menuFor.activity;
                    const watchers: MenuWatcher[] = [
                        {
                            userAvatarUrl: a.userAvatarUrl,
                            userColorIndex: a.userColorIndex,
                            userEmail: a.userEmail,
                            userId: a.userId,
                            userName: a.userName,
                            userUseGravatar: a.userUseGravatar,
                        },
                        ...(a.additionalWatchers || []).map((w) => ({
                            userAvatarUrl: w.userAvatarUrl,
                            userColorIndex: w.userColorIndex,
                            userEmail: w.userEmail,
                            userId: w.userId,
                            userName: w.userName,
                            userUseGravatar: w.userUseGravatar,
                        })),
                    ];
                    const ep =
                        a.season != null && a.episode != null
                            ? ` · S${a.season} E${a.episode}`
                            : "";
                    const when = a.dateOnly
                        ? a.timestamp.toLocaleDateString()
                        : a.timestamp.toLocaleString([], {
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                              month: "short",
                          });
                    const target: MenuTarget = {
                        detail: [a.durationSeconds ? formatDuration(a.durationSeconds) : "", when]
                            .filter(Boolean)
                            .join(" · "),
                        isShow: a.contentType === "series",
                        title: `${a.contentName}${ep}`,
                        watchers,
                        x: menuFor.x,
                        y: menuFor.y,
                    };
                    return (
                        <ActivityCardMenu
                            actions={{
                                addToWatchlist: () =>
                                    api
                                        .addToWatchlist({
                                            itemId: a.contentId,
                                            itemType:
                                                a.contentType === "movie" ? "movie" : "series",
                                            name: a.contentName,
                                            poster: a.poster || null,
                                        })
                                        .then(
                                            () =>
                                                toast.success(
                                                    `${a.contentName} is on the Watchlist`
                                                ),
                                            () => toast.error("Could not add it to the Watchlist")
                                        ),
                                buryShow: () =>
                                    api.dismissContinueWatching(a.userId, a.contentId).then(
                                        () =>
                                            toast.success(
                                                `${a.contentName} rests in the Graveyard now`
                                            ),
                                        () => toast.error("Could not bury it")
                                    ),
                                markNotWatched: () =>
                                    api.markWatched(a.contentId, false).then(
                                        () =>
                                            toast.success(`${a.contentName} marked as not watched`),
                                        () => toast.error("Could not change that")
                                    ),
                                onlyPerson: (userId) =>
                                    setFilters((f) => ({ ...f, person: userId })),
                                onlyTitle: () => handleFilterByContent(a.contentName),
                                openDetails: () => setDetailModalItem(a),
                                remove: async (w) => {
                                    // That day on this screen's clock - the day the card is filed under.
                                    const d = a.timestamp;
                                    const from = new Date(
                                        d.getFullYear(),
                                        d.getMonth(),
                                        d.getDate()
                                    );
                                    const to = new Date(from.getTime() + 86_400_000);
                                    const day = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
                                    try {
                                        const r = await api.removeActivityViewing(w.userId, {
                                            day,
                                            from: from.toISOString(),
                                            itemId: a.contentId,
                                            to: to.toISOString(),
                                            videoId: a.videoId || null,
                                        });
                                        showDeletedWithUndo(
                                            `${r.label} from ${w.userName}’s Activity`,
                                            r.trashId,
                                            () => fetchData(false)
                                        );
                                        await fetchData(false);
                                    } catch (e) {
                                        toast.error(
                                            (e as Error)?.message || "Could not remove that viewing"
                                        );
                                    }
                                },
                            }}
                            onClose={closeMenu}
                            target={target}
                        />
                    );
                })()}

            {detailModalItem && (
                <MediaDetailModal
                    fallbackPoster={detailModalItem.poster}
                    fallbackTitle={detailModalItem.contentName}
                    isOpen={!!detailModalItem}
                    itemId={detailModalItem.contentId}
                    itemType={detailModalItem.contentType}
                    onClose={() => setDetailModalItem(null)}
                    videoId={
                        detailModalItem.contentType === "series" &&
                        detailModalItem.season != null &&
                        detailModalItem.episode != null
                            ? `${detailModalItem.contentId}:${detailModalItem.season}:${detailModalItem.episode}`
                            : undefined
                    }
                />
            )}
        </Wrapper>
    );
}

export default function ActivityPage() {
    return (
        <Suspense
            fallback={
                <div className="flex min-h-screen items-center justify-center">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                </div>
            }
        >
            <ActivityPageContent />
        </Suspense>
    );
}
