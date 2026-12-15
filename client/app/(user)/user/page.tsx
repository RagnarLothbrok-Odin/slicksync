"use client";

import {
    ArrowPathIcon,
    CheckCircleIcon,
    ClockIcon,
    ExclamationCircleIcon,
    ExclamationTriangleIcon,
    FilmIcon,
    FireIcon,
    PauseCircleIcon as PausedIcon,
    MoonIcon as PausedMoonIcon,
    PlayIcon,
    TrophyIcon,
    TvIcon,
} from "@heroicons/react/24/outline";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Avatar, Button } from "@/components/ui";
import { HomeStatusBanners, signInAgainUrl } from "@/components/user/home/HomeStatusBanners";
import { SetupCheckPopup } from "@/components/user/home/SetupCheckPopup";
import { PersonalCalendar } from "@/components/user/PersonalCalendar";
import { PersonalContinueWatching } from "@/components/user/PersonalContinueWatching";
import { PersonalNowPlaying } from "@/components/user/PersonalNowPlaying";
import { usePersonalPreferences } from "@/components/user/PersonalPreferences";
import { RecentWatchHistory } from "@/components/user/RecentWatchHistory";
import { readErrorMessage } from "@/lib/errors";
import { useUserAuth, useUserAuthHeaders } from "@/lib/hooks/useUserAuth";
import { providerTypeLabel } from "@/lib/providers";
import type { HomeStatusResponse, SetupCheckResult } from "@/lib/user-api";
import {
    type AtRiskStatus,
    getOwnScreenTime,
    type UserActivityData,
    userActivity,
    userSync,
} from "@/lib/user-api";

// Format watch time from seconds to human-readable
function formatWatchTime(seconds: number): string {
    if (seconds === 0) {
        return "0m";
    }
    if (seconds < 60) {
        return "<1m";
    }
    const totalMinutes = Math.round(seconds / 60);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    return [
        days ? `${days.toLocaleString()}d` : "",
        hours ? `${hours}h` : "",
        minutes ? `${minutes}m` : "",
    ]
        .filter(Boolean)
        .join(" ");
}

// Format duration in a more compact way for stats
function formatDuration(seconds: number): string {
    if (seconds < 60) {
        return "<1m";
    }
    if (seconds < 3600) {
        return `${Math.round(seconds / 60)}m`;
    }
    const hours = Math.floor(seconds / 3600);
    const mins = Math.round((seconds % 3600) / 60);
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

// Stat Card Component
interface StatCardProps {
    color?: string;
    delay?: number;
    icon: React.ReactNode;
    label: string;
    value: string | number;
}

function StatCard({
    label,
    value,
    icon,
    color = "var(--color-primary)",
    delay = 0,
}: StatCardProps) {
    return (
        <motion.div
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl p-4"
            initial={{ opacity: 0, y: 20 }}
            style={{
                background: "var(--color-surface)",
                border: "1px solid var(--color-surface-border)",
            }}
            transition={{ delay }}
        >
            <div className="flex items-center gap-3">
                <div
                    className="flex h-10 w-10 items-center justify-center rounded-lg"
                    style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
                >
                    {icon}
                </div>
                <div>
                    <p className="font-bold text-2xl" style={{ color: "var(--color-text)" }}>
                        {typeof value === "number" ? value.toLocaleString() : value}
                    </p>
                    <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                        {label}
                    </p>
                </div>
            </div>
        </motion.div>
    );
}

export default function UserHomePage() {
    const { preferences } = usePersonalPreferences();
    const { userId, userInfo, provider, logout } = useUserAuth();
    const providerLabel = providerTypeLabel(provider);
    const { authKey, isReady } = useUserAuthHeaders();
    const [home, setHome] = useState<HomeStatusResponse | null>(null);
    useEffect(() => {
        setHome(null);
        if (!(isReady && userId && authKey)) {
            return;
        }
        let active = true;
        userSync
            .getHomeStatus(userId, authKey)
            .then((result) => {
                if (active) {
                    setHome(result);
                }
            })
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, [isReady, userId, authKey]);
    const handleSignInAgain = (app: string) => {
        logout();
        window.location.assign(signInAgainUrl(app));
    };

    const handleDismissNote = (id: string) => {
        if (!userId) {
            return;
        }
        setHome((prev) =>
            prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== id) } : prev
        );
        userSync.dismissMessage(userId, id, authKey || undefined).catch(() => undefined);
    };

    // Paused by a daily limit or bedtime: said at the top, so an empty stream
    // list in their app has its reason here. Looked at again every minute.
    const [paused, setPaused] = useState<{
        untilLabel: string;
        reason: "limit" | "bedtime";
    } | null>(null);
    useEffect(() => {
        if (!(isReady && userId && authKey)) {
            return;
        }
        let stopped = false;
        const look = () =>
            getOwnScreenTime(userId, authKey)
                .then((r) => {
                    if (!stopped) {
                        setPaused(r.paused);
                    }
                })
                .catch(() => undefined);
        look();
        const timer = setInterval(look, 60 * 1000);
        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }, [userId, authKey, isReady]);

    const [activityData, setActivityData] = useState<UserActivityData | null>(null);
    const [atRiskStatus, setAtRiskStatus] = useState<AtRiskStatus | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [syncing, setSyncing] = useState(false);
    const [syncMessage, setSyncMessage] = useState<string | null>(null);

    // Fetch activity data and at-risk status
    useEffect(() => {
        if (!(isReady && userId)) {
            return;
        }

        const fetchData = async () => {
            setLoading(true);
            setError(null);
            try {
                // Fetch activity and risk status in parallel, but handle failures gracefully
                const [activityResult] = await Promise.allSettled([
                    userActivity.getActivity(userId, authKey || undefined, 100, true),
                ]);

                if (activityResult.status === "fulfilled") {
                    setActivityData(activityResult.value);
                } else {
                    console.error("Failed to load activity:", activityResult.reason);
                    // Set error only if activity fails - this is the main data
                    setError(activityResult.reason?.message || "Failed to load activity data");
                }
            } catch (err) {
                console.error("Failed to load data:", err);
                setError(readErrorMessage(err, "Failed to load data"));
            } finally {
                setLoading(false);
            }
        };

        userSync
            .getAtRiskStatus(userId, authKey || undefined)
            .then(setAtRiskStatus)
            .catch(() => {
                // Optional sync health must not block viewing statistics.
            });
        fetchData();
    }, [userId, authKey, isReady]);

    const checkButton = useRef<HTMLButtonElement>(null);
    const [checking, setChecking] = useState(false);
    const [checkResult, setCheckResult] = useState<SetupCheckResult | null>(null);

    // The setup check also starts a sync, so keep the two actions mutually exclusive.
    const handleCheck = async () => {
        if (!userId || syncing || checking) {
            return;
        }
        setChecking(true);
        setCheckResult(null);
        setSyncMessage(null);
        try {
            setCheckResult(await userSync.checkSetup(userId, authKey || undefined));
            userSync
                .getHomeStatus(userId, authKey || undefined)
                .then(setHome)
                .catch(() => undefined);
            userSync
                .getAtRiskStatus(userId, authKey || undefined)
                .then(setAtRiskStatus)
                .catch(() => undefined);
        } catch (err) {
            setSyncMessage(readErrorMessage(err, "Setup check failed. Please try again."));
        } finally {
            setChecking(false);
        }
    };

    // Handle sync
    const handleSync = async () => {
        if (!userId || syncing || checking) {
            return;
        }

        setSyncing(true);
        setSyncMessage(null);
        try {
            const result = await userSync.sync(userId, authKey || undefined);
            setSyncMessage(result.success ? "Sync completed!" : result.message || "Sync failed");

            // Refresh at-risk status after sync
            const riskStatus = await userSync.getAtRiskStatus(userId, authKey || undefined);
            setAtRiskStatus(riskStatus);
        } catch (err) {
            setSyncMessage(readErrorMessage(err, "Sync failed"));
        } finally {
            setSyncing(false);
            // Clear message after 3 seconds
            setTimeout(() => setSyncMessage(null), 3000);
        }
    };

    // Get risk badge color and icon
    const getRiskBadge = () => {
        if (!atRiskStatus) {
            return null;
        }

        if (atRiskStatus.riskLevel === "critical") {
            return {
                bg: "var(--color-error-muted)",
                color: "var(--color-error)",
                icon: <ExclamationCircleIcon className="h-4 w-4" />,
                text: "At Risk",
            };
        }
        if (atRiskStatus.riskLevel === "warning") {
            return {
                bg: "var(--color-warning-muted)",
                color: "var(--color-warning)",
                icon: <ExclamationTriangleIcon className="h-4 w-4" />,
                text: "Warning",
            };
        }
        return {
            bg: "var(--color-success-muted)",
            color: "var(--color-success)",
            icon: <CheckCircleIcon className="h-4 w-4" />,
            text: "Healthy",
        };
    };

    const riskBadge = getRiskBadge();
    const stats = activityData?.stats;

    return (
        <div className="p-4 sm:p-8">
            {/* Account identity and sync controls share one header so viewing content
                stays close to the top of the page. */}
            <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="flex min-w-0 items-center gap-4">
                    <Avatar
                        className="shrink-0"
                        colorIndex={userInfo?.colorIndex || 0}
                        email={preferences.hideSensitive ? "Hidden" : userInfo?.email}
                        name={userInfo?.username || "User"}
                        size="lg"
                        src={userInfo?.avatarUrl || undefined}
                        useGravatar={userInfo?.useGravatar}
                    />
                    <div className="min-w-0">
                        <h1
                            className="break-words font-bold font-display text-2xl tracking-tight sm:text-3xl"
                            style={{ color: "var(--color-text)" }}
                        >
                            Hello, {userInfo?.username || "User"}.
                        </h1>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
                            {riskBadge && (
                                <span
                                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium"
                                    style={{ background: riskBadge.bg, color: riskBadge.color }}
                                    title={atRiskStatus?.riskReason || undefined}
                                >
                                    {riskBadge.icon}
                                    {riskBadge.text}
                                </span>
                            )}
                            {!preferences.hideSensitive && userInfo?.groupName && (
                                <span
                                    className="break-words"
                                    style={{
                                        color: "var(--color-text-muted)",
                                        overflowWrap: "anywhere",
                                    }}
                                >
                                    Group: {userInfo.groupName}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
                <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
                    <Button
                        disabled={checking}
                        isLoading={syncing}
                        leftIcon={<ArrowPathIcon className="h-4 w-4" />}
                        onClick={handleSync}
                        type="button"
                    >
                        {syncing ? "Syncing..." : "Sync Now"}
                    </Button>
                    <Button
                        disabled={syncing}
                        isLoading={checking}
                        onClick={handleCheck}
                        ref={checkButton}
                        type="button"
                        variant="secondary"
                    >
                        Check my setup
                    </Button>
                    {checkResult && (
                        <SetupCheckPopup
                            anchorRef={checkButton}
                            onClose={() => setCheckResult(null)}
                            onSignInAgain={handleSignInAgain}
                            result={checkResult}
                        />
                    )}
                    {syncMessage && (
                        <p
                            className={`text-xs ${syncMessage.includes("completed") ? "text-success" : "text-error"}`}
                            role="status"
                        >
                            {syncMessage}
                        </p>
                    )}
                    {atRiskStatus?.lastSyncedAt && (
                        <p className="text-xs" style={{ color: "var(--color-text-subtle)" }}>
                            Last sync: {new Date(atRiskStatus.lastSyncedAt).toLocaleString()}
                        </p>
                    )}
                </div>
            </header>

            {/* Loading State */}
            {loading && (
                <div className="flex items-center justify-center py-20">
                    <div
                        className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
                        style={{
                            borderColor: "var(--color-primary)",
                            borderTopColor: "transparent",
                        }}
                    />
                </div>
            )}

            {/* Error State */}
            {!loading && error && (
                <motion.div
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-xl p-6 text-center"
                    initial={{ opacity: 0, y: 20 }}
                    style={{
                        background: "var(--color-error-muted)",
                        border: "1px solid var(--color-error)",
                    }}
                >
                    <ExclamationCircleIcon
                        className="mx-auto mb-3 h-12 w-12"
                        style={{ color: "var(--color-error)" }}
                    />
                    <h3
                        className="mb-2 font-semibold text-lg"
                        style={{ color: "var(--color-error)" }}
                    >
                        Failed to load activity data
                    </h3>
                    <p className="mb-4 text-sm" style={{ color: "var(--color-text-muted)" }}>
                        {error}
                    </p>
                    <button
                        className="rounded-lg px-4 py-2 font-medium transition-all hover:opacity-90"
                        onClick={() => window.location.reload()}
                        style={{
                            background: "var(--color-primary)",
                            color: "white",
                        }}
                        type="button"
                    >
                        Try Again
                    </button>
                </motion.div>
            )}

            <HomeStatusBanners
                home={home}
                onDismiss={handleDismissNote}
                onSignInAgain={handleSignInAgain}
            />
            {paused && (
                <div
                    className="mb-6 flex items-center gap-3 rounded-xl border border-warning/40 px-4 py-3"
                    role="status"
                    style={{ background: "var(--color-warning-muted)" }}
                >
                    {paused.reason === "bedtime" ? (
                        <PausedMoonIcon className="h-5 w-5 shrink-0 text-warning" />
                    ) : (
                        <PausedIcon className="h-5 w-5 shrink-0 text-warning" />
                    )}
                    <p className="min-w-0 text-sm text-warning">
                        {paused.reason === "bedtime"
                            ? `Bedtime - streaming is back at ${paused.untilLabel}.`
                            : `That's today's watching - streaming is back at ${paused.untilLabel}.`}
                    </p>
                </div>
            )}

            <PersonalNowPlaying />
            <PersonalContinueWatching />
            <PersonalCalendar />

            {activityData?.sourceNote && (
                <p
                    className="mb-5 text-sm"
                    role="status"
                    style={{ color: "var(--color-text-muted)" }}
                >
                    {activityData.sourceNote}
                </p>
            )}
            {/* Stats Grid */}
            {!(loading || error) && stats && (
                <>
                    <motion.h3
                        animate={{ opacity: 1 }}
                        className="mb-4 font-semibold text-lg"
                        initial={{ opacity: 0 }}
                        style={{ color: "var(--color-text)" }}
                        transition={{ delay: 0.1 }}
                    >
                        Today's Activity
                    </motion.h3>

                    <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                        <StatCard
                            color="var(--color-primary)"
                            delay={0.15}
                            icon={<ClockIcon className="h-5 w-5" />}
                            label={
                                activityData?.source === "trakt"
                                    ? "Estimated Time Today"
                                    : "Watch Time Today"
                            }
                            value={
                                activityData?.todayAvailable === false
                                    ? "Unavailable"
                                    : formatWatchTime(stats.watchTimeTodaySeconds)
                            }
                        />
                        <StatCard
                            color="#3b82f6"
                            delay={0.2}
                            icon={<PlayIcon className="h-5 w-5" />}
                            label="Watched Today"
                            value={
                                activityData?.todayAvailable === false
                                    ? "Unavailable"
                                    : stats.watchedTodayCount
                            }
                        />
                        <StatCard
                            color="#f59e0b"
                            delay={0.25}
                            icon={<FireIcon className="h-5 w-5" />}
                            label={
                                activityData?.source === "trakt"
                                    ? "Episodes Today"
                                    : "Current Streak"
                            }
                            value={
                                activityData?.source === "trakt"
                                    ? activityData.todayAvailable === false
                                        ? "Unavailable"
                                        : (stats.episodesTodayCount ?? 0)
                                    : `${stats.currentStreak ?? 0} ${stats.currentStreak === 1 ? "day" : "days"}`
                            }
                        />
                        <StatCard
                            color="#10b981"
                            delay={0.3}
                            icon={<ClockIcon className="h-5 w-5" />}
                            label={
                                activityData?.source === "trakt" ? "Avg Runtime" : "Avg Watch Time"
                            }
                            value={formatWatchTime(stats.avgWatchTimeSeconds)}
                        />
                    </div>

                    <motion.h3
                        animate={{ opacity: 1 }}
                        className="mb-4 font-semibold text-lg"
                        initial={{ opacity: 0 }}
                        style={{ color: "var(--color-text)" }}
                        transition={{ delay: 0.35 }}
                    >
                        All Time Stats
                    </motion.h3>

                    <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                        <StatCard
                            color="#8b5cf6"
                            delay={0.4}
                            icon={<ClockIcon className="h-5 w-5" />}
                            label={
                                activityData?.source === "trakt"
                                    ? "Estimated Watch Time"
                                    : "Total Watch Time"
                            }
                            value={
                                activityData.totalsAvailable === false
                                    ? "Unavailable"
                                    : formatWatchTime(stats.totalWatchTimeSeconds)
                            }
                        />
                        <StatCard
                            color="#ec4899"
                            delay={0.45}
                            icon={<FilmIcon className="h-5 w-5" />}
                            label="Movies Watched"
                            value={
                                activityData.totalsAvailable === false
                                    ? "Unavailable"
                                    : stats.moviesCount
                            }
                        />
                        <StatCard
                            color="#14b8a6"
                            delay={0.5}
                            icon={<TvIcon className="h-5 w-5" />}
                            label="Series Watched"
                            value={
                                activityData.totalsAvailable === false
                                    ? "Unavailable"
                                    : stats.seriesCount
                            }
                        />
                        <StatCard
                            color="#f59e0b"
                            delay={0.55}
                            icon={<TrophyIcon className="h-5 w-5" />}
                            label={
                                activityData?.source === "trakt" ||
                                activityData?.source === "simkl" ||
                                activityData?.source === "mdblist"
                                    ? "Episodes Watched"
                                    : "Longest Streak"
                            }
                            value={
                                activityData?.source === "trakt" ||
                                activityData?.source === "simkl" ||
                                activityData?.source === "mdblist"
                                    ? activityData.totalsAvailable === false
                                        ? "Unavailable"
                                        : (stats.episodesCount ?? 0)
                                    : `${stats.longestStreak ?? 0} ${stats.longestStreak === 1 ? "day" : "days"}`
                            }
                        />
                    </div>

                    {/* Most Watched & Binge Watches */}
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                        {/* Most Watched */}
                        {activityData?.mostWatched && (
                            <motion.div
                                animate={{ opacity: 1, y: 0 }}
                                className="rounded-xl p-5"
                                initial={{ opacity: 0, y: 20 }}
                                style={{
                                    background: "var(--color-surface)",
                                    border: "1px solid var(--color-surface-border)",
                                }}
                                transition={{ delay: 0.6 }}
                            >
                                <div className="mb-4 flex items-center gap-2">
                                    <TrophyIcon
                                        className="h-5 w-5"
                                        style={{ color: "var(--color-warning)" }}
                                    />
                                    <h3
                                        className="font-semibold"
                                        style={{ color: "var(--color-text)" }}
                                    >
                                        Most Watched
                                    </h3>
                                </div>
                                <ol className="space-y-4">
                                    {(
                                        activityData.mostWatchedItems || [activityData.mostWatched]
                                    ).map((item, index) => (
                                        <li key={`${item.type}:${item.id}`}>
                                            <div className="flex items-center gap-4">
                                                <span
                                                    className="w-4 shrink-0 text-sm tabular-nums"
                                                    style={{ color: "var(--color-text-subtle)" }}
                                                >
                                                    {index + 1}
                                                </span>
                                                {item.poster ? (
                                                    <img
                                                        alt={item.name}
                                                        className="h-14 w-10 rounded-lg object-cover"
                                                        height={56}
                                                        src={item.poster}
                                                        width={40}
                                                    />
                                                ) : (
                                                    <div
                                                        className="flex h-14 w-10 items-center justify-center rounded-lg"
                                                        style={{
                                                            background:
                                                                "var(--color-surface-elevated)",
                                                        }}
                                                    >
                                                        {item.type === "movie" ? (
                                                            <FilmIcon
                                                                className="h-5 w-5"
                                                                style={{
                                                                    color: "var(--color-text-subtle)",
                                                                }}
                                                            />
                                                        ) : (
                                                            <TvIcon
                                                                className="h-5 w-5"
                                                                style={{
                                                                    color: "var(--color-text-subtle)",
                                                                }}
                                                            />
                                                        )}
                                                    </div>
                                                )}
                                                <div>
                                                    <p
                                                        className="font-medium"
                                                        style={{ color: "var(--color-text)" }}
                                                    >
                                                        {item.name}
                                                    </p>
                                                    <p
                                                        className="mt-1 text-sm"
                                                        style={{ color: "var(--color-text-muted)" }}
                                                    >
                                                        {item.count.toLocaleString()}{" "}
                                                        {item.count === 1
                                                            ? activityData.source === "trakt"
                                                                ? "play"
                                                                : "session"
                                                            : activityData.source === "trakt"
                                                              ? "plays"
                                                              : "sessions"}
                                                    </p>
                                                    {activityData.source !== "trakt" && (
                                                        <p
                                                            className="text-sm"
                                                            style={{
                                                                color: "var(--color-text-muted)",
                                                            }}
                                                        >
                                                            {formatDuration(item.totalDuration)}{" "}
                                                            total
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            </motion.div>
                        )}

                        {activityData && (
                            <RecentWatchHistory data={activityData} nativeLabel={providerLabel} />
                        )}

                        {/* Binge Watches */}
                        {activityData?.bingeWatches && activityData.bingeWatches.length > 0 && (
                            <motion.div
                                animate={{ opacity: 1, y: 0 }}
                                className="rounded-xl p-5"
                                initial={{ opacity: 0, y: 20 }}
                                style={{
                                    background: "var(--color-surface)",
                                    border: "1px solid var(--color-surface-border)",
                                }}
                                transition={{ delay: 0.65 }}
                            >
                                <div className="mb-4 flex items-center gap-2">
                                    <FireIcon
                                        className="h-5 w-5"
                                        style={{ color: "var(--color-error)" }}
                                    />
                                    <h3
                                        className="font-semibold"
                                        style={{ color: "var(--color-text)" }}
                                    >
                                        Recent Binge Watches
                                    </h3>
                                </div>
                                <div className="space-y-3">
                                    {activityData.bingeWatches.slice(0, 3).map((binge, index) => (
                                        <div className="flex items-center gap-3" key={index}>
                                            {binge.poster ? (
                                                <img
                                                    alt={binge.name}
                                                    className="h-14 w-10 rounded object-cover"
                                                    height={56}
                                                    src={binge.poster}
                                                    width={40}
                                                />
                                            ) : (
                                                <div
                                                    className="flex h-14 w-10 items-center justify-center rounded"
                                                    style={{
                                                        background: "var(--color-surface-elevated)",
                                                    }}
                                                >
                                                    <TvIcon
                                                        className="h-5 w-5"
                                                        style={{
                                                            color: "var(--color-text-subtle)",
                                                        }}
                                                    />
                                                </div>
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <p
                                                    className="truncate font-medium text-sm"
                                                    style={{ color: "var(--color-text)" }}
                                                >
                                                    {binge.name}
                                                </p>
                                                <p
                                                    className="text-xs"
                                                    style={{ color: "var(--color-text-muted)" }}
                                                >
                                                    {binge.episodeCount} episodes in one day
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </motion.div>
                        )}
                    </div>
                </>
            )}

            {/* Empty state */}
            {!(loading || error || stats) && (
                <motion.div
                    animate={{ opacity: 1, y: 0 }}
                    className="py-20 text-center"
                    initial={{ opacity: 0, y: 20 }}
                >
                    <ClockIcon
                        className="mx-auto mb-4 h-16 w-16"
                        style={{ color: "var(--color-text-subtle)" }}
                    />
                    <h3
                        className="mb-2 font-semibold text-lg"
                        style={{ color: "var(--color-text)" }}
                    >
                        No activity data yet
                    </h3>
                    <p style={{ color: "var(--color-text-muted)" }}>
                        Start watching content on {providerLabel} to see your stats here
                    </p>
                </motion.div>
            )}
        </div>
    );
}
