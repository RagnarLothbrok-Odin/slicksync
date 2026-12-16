"use client";

// "Continue Watching" on a person's own Home: the shows and films they have
// partly watched, as banners in a row (the latest one wide above it when
// they pick Wide in Settings), each with a ... menu (Resume in their app, Remove from Continue
// Watching). The title Now Playing shows above is left out. Only their own - for a
// Stremio, Nuvio, Jellyfin or AIOStreams person alike - and the whole row
// hides itself when there is nothing to pick up. Removing a card keeps their
// watch history.
//
// Resume opens Stremio and Nuvio from the address SlickSync has for them. For
// a Jellyfin or AIOStreams person it opens the app this device chose (the same
// choice, list and memory as the admin's "Open in" - lib/openWith.ts); until
// one is chosen, Resume and the row in List view open the picker
// (components/dashboard/ResumeWithApp.tsx), and "Choose app..." in the menu
// changes it. All plain links, not scripted navigation - an app address
// opened from a click handler is unreliable on phones.

import {
    EllipsisHorizontalIcon,
    PlayIcon,
    Squares2X2Icon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ContinueBannerCard, ContinueLeadBanner } from "@/components/dashboard/ContinueBanners";
import { type ResumeApps, useRememberedApp } from "@/components/dashboard/ResumeWithApp";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { Badge } from "@/components/ui";
import { OpenWithPicker } from "@/components/ui/OpenWithPicker";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { toast } from "@/components/ui/Toast";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import { startAdaptivePoll } from "@/lib/adaptivePoll";
import type { ContinueWatchingItem } from "@/lib/api";
import { useCwFirst } from "@/lib/arrange";
import { useBarFill } from "@/lib/effects";
import { useArtworkFallback } from "@/lib/hooks/useArtworkFallback";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useUserAuth } from "@/lib/hooks/useUserAuth";
import {
    availableApps,
    linksFor,
    type OpenTargets,
    type OpenWithAppId,
    rememberApp,
    resumeAppName,
    safeOpenUrl,
} from "@/lib/openWith";
import { cachedImageUrl } from "@/lib/posterUrl";
import { providerBadgeVariant, providerTypeLabel } from "@/lib/providers";
import {
    type ContinueWatchingCardData,
    userContinueWatching,
    userOpenTargets,
} from "@/lib/user-api";

const REFRESH_MS = 60 * 1000;
const EMPTY: ContinueWatchingCardData[] = [];

// Only addresses a link here may open: the two apps, and web pages.
const safeAppUrl = (u: string | null) => (u && /^(stremio|nuvio):/i.test(u) ? u : null);
const safeWebUrl = (u: string | null) => (u && /^https:\/\//i.test(u) ? u : null);
const EMPTY_TARGETS: OpenTargets = { devices: [], servers: [], tmdbId: null };
// A Jellyfin or AIOStreams person's card resumes in the app they choose.
const choosesApp = (card: ContinueWatchingCardData) => card.providerType === "jellyfin";

function episodeLine(c: ContinueWatchingCardData): string {
    if (c.season != null && c.episode != null) {
        const code = `S${String(c.season).padStart(2, "0")}E${String(c.episode).padStart(2, "0")}`;
        return `${c.resume ? "Resume · " : ""}${code}${c.episodeTitle ? ` · ${c.episodeTitle}` : ""}`;
    }
    if (c.remainingMinutes != null) {
        const m = c.remainingMinutes;
        const left =
            m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m ` : ""}left` : `${m} min left`;
        return `Resume · ${left}`;
    }
    return c.progressPercent == null ? "Resume" : `Resume · ${c.progressPercent}% watched`;
}

/** The badge on the picture: time left when resuming, Up next for the next episode. */
function leftLabel(c: ContinueWatchingCardData): string {
    if (!c.resume) {
        return "Up next";
    }
    if (c.remainingMinutes != null) {
        const m = c.remainingMinutes;
        return m >= 60
            ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min ` : ""}left`
            : `${m} min left`;
    }
    return c.progressPercent == null ? "Resume" : `${c.progressPercent}% watched`;
}

// The link a card, and its menu's first line, goes to.
function openingOf(card: ContinueWatchingCardData) {
    const appUrl = safeAppUrl(card.appUrl);
    const webUrl = safeWebUrl(card.webUrl);
    return { app: providerTypeLabel(card.providerType), appUrl, href: appUrl || webUrl };
}

// OK on the remote: what a click on the card's link does.
function openOnTV(appUrl: string | null, href: string) {
    if (appUrl) {
        window.location.href = appUrl;
    } else {
        window.open(href, "_blank", "noopener,noreferrer");
    }
}

// A card as the banners read it: the same title, theirs only.
function asBannerItem(c: ContinueWatchingCardData, userId: string): ContinueWatchingItem {
    return {
        appUrl: safeAppUrl(c.appUrl) || undefined,
        background: c.background,
        contentType: c.contentType,
        durationMs: c.durationMs ?? null,
        imdbRating: null,
        lastWatched: null,
        lastWatchedAt: c.lastWatchedAt,
        metacritic: null,
        nextEpisode:
            c.season != null && c.episode != null
                ? {
                      episode: c.episode,
                      season: c.season,
                      thumbnail: c.thumbnail,
                      title: c.episodeTitle,
                  }
                : null,
        positionMs: c.positionMs ?? null,
        poster: c.poster,
        profileLabel: c.profileLabel,
        progressPercent: c.progressPercent,
        providerType: c.providerType,
        remainingMinutes: c.remainingMinutes,
        resume: c.resume,
        rottenTomatoes: null,
        showId: c.showId,
        showName: c.name,
        userId,
        username: "",
        webUrl: safeWebUrl(c.webUrl) || undefined,
    };
}

// List view: one row per title - picture, title, what's next, time left, app and the ... menu.
/** The bar along the bottom of a List view picture (Effects and motion → Progress bars fill in). */
function ListFill({ card, percent }: { card: ContinueWatchingCardData; percent: number }) {
    const fill = useRef<HTMLSpanElement>(null);
    useBarFill(fill, `cw-own:${card.showId}`);
    return (
        <span
            className="absolute bottom-0 left-0 h-1"
            ref={fill}
            style={{
                background:
                    "var(--color-progress, linear-gradient(90deg, var(--color-primary), var(--color-secondary)))",
                width: `${Math.min(100, Math.max(3, percent))}%`,
            }}
        />
    );
}

const ListRow = memo(function ListRowView({
    card,
    menuOpen,
    onToggleMenu,
}: {
    card: ContinueWatchingCardData;
    menuOpen: boolean;
    onToggleMenu: (card: ContinueWatchingCardData, button: HTMLElement) => void;
}) {
    const { appUrl, href: titleHref, app } = openingOf(card);
    // A Jellyfin or AIOStreams row opens the menu: Resume in the chosen app, or Choose app.
    const href = choosesApp(card) ? null : titleHref;
    const { url: image, onError: onImageError } = useArtworkFallback([
        card.thumbnail,
        card.background,
        card.poster,
    ]);
    const isTV = useIsTV();
    const inner = (
        <>
            <span
                className="relative h-[54px] w-24 shrink-0 overflow-hidden rounded-lg"
                style={{ background: "var(--color-surface-elevated)" }}
            >
                {image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        alt=""
                        className="h-full w-full object-cover"
                        decoding="async"
                        height={300}
                        loading="lazy"
                        onErrorCapture={onImageError}
                        src={cachedImageUrl(image, 185) || image}
                        width={200}
                    />
                )}
                {card.resume && card.progressPercent != null && (
                    <ListFill card={card} percent={card.progressPercent} />
                )}
            </span>
            <span className="min-w-0 flex-1">
                <span
                    className="block break-words font-semibold text-sm"
                    style={{ color: "var(--color-text)" }}
                >
                    {card.name}
                </span>
                <span
                    className="block break-words text-xs"
                    style={{ color: "var(--color-text-muted)" }}
                >
                    {episodeLine(card)}
                </span>
            </span>
            <span
                className="hidden w-28 shrink-0 text-xs sm:block"
                style={{ color: "var(--color-text-muted)" }}
            >
                {leftLabel(card)}
            </span>
            <Badge
                className="shrink-0"
                size="sm"
                variant={providerBadgeVariant({ providerType: card.providerType })}
            >
                {app}
            </Badge>
        </>
    );
    return (
        <div
            className="flex items-center gap-2 border-b px-2 py-2 last:border-b-0"
            data-continue-card={card.showId}
            style={{ borderColor: "var(--color-surface-border)" }}
        >
            {href ? (
                (() => {
                    const link = (
                        <a
                            aria-label={`${appUrl ? `Resume in ${app}` : "Open"} ${card.name}`}
                            className="flex min-w-0 flex-1 items-center gap-4 rounded-lg"
                            href={href}
                            rel={appUrl ? undefined : "noopener noreferrer"}
                            tabIndex={isTV ? -1 : undefined}
                            target={appUrl ? undefined : "_blank"}
                        >
                            {inner}
                        </a>
                    );
                    return isTV ? (
                        <TVFocusable
                            className="flex min-w-0 flex-1"
                            onEnterPress={() => openOnTV(appUrl, href)}
                        >
                            {link}
                        </TVFocusable>
                    ) : (
                        link
                    );
                })()
            ) : choosesApp(card) ? (
                (() => {
                    const button = (
                        <button
                            aria-expanded={menuOpen}
                            aria-haspopup="dialog"
                            aria-label={`Resume ${card.name}`}
                            className="flex min-w-0 flex-1 items-center gap-4 rounded-lg text-left"
                            onClick={(e) => onToggleMenu(card, e.currentTarget)}
                            tabIndex={isTV ? -1 : undefined}
                            type="button"
                        >
                            {inner}
                        </button>
                    );
                    const onEnter = () => {
                        const at = document.activeElement;
                        if (at instanceof HTMLElement) {
                            onToggleMenu(card, at);
                        }
                    };
                    return isTV ? (
                        <TVFocusable className="flex min-w-0 flex-1" onEnterPress={onEnter}>
                            {button}
                        </TVFocusable>
                    ) : (
                        button
                    );
                })()
            ) : (
                <div className="flex min-w-0 flex-1 items-center gap-4">{inner}</div>
            )}
            <button
                aria-expanded={menuOpen}
                aria-haspopup="dialog"
                aria-label={`More for ${card.name}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-surface-hover"
                onClick={(e) => onToggleMenu(card, e.currentTarget)}
                style={{ color: "var(--color-text-muted)" }}
                type="button"
            >
                <EllipsisHorizontalIcon className="h-5 w-5" />
            </button>
        </div>
    );
});

export function ContinueWatchingRow({
    view = "grid",
    playingId = null,
}: {
    view?: "grid" | "list";
    /** What Now Playing shows above: that title is left out here. */
    playingId?: string | null;
} = {}) {
    const { userId, authKey } = useUserAuth();
    // Settings → Continue Watching first card: the same size as the rest unless they pick Wide.
    const wideFirst = useCwFirst().first === "wide";
    const isTV = useIsTV();
    // Kept with the person it was read for, so a profile switch never shows the last one's row.
    const [loaded, setLoaded] = useState<{
        forUser: string;
        items: ContinueWatchingCardData[];
    } | null>(null);
    const playingBase = playingId ? playingId.split(":")[0] : null;
    const all = loaded && loaded.forUser === userId ? loaded.items : EMPTY;
    const cards = useMemo(
        () => (playingBase ? all.filter((c) => c.showId.split(":")[0] !== playingBase) : all),
        [all, playingBase]
    );
    // The row scrolls itself and swallows the click that ends a drag.
    const notDragged = useRef(false);
    const [menuFor, setMenuFor] = useState<ContinueWatchingCardData | null>(null);
    // The app picker, hung from the same ... button once the menu is dismissed.
    const [pickerFor, setPickerFor] = useState<ContinueWatchingCardData | null>(null);
    // The open card's servers and devices (null while they load), the app this
    // device remembers, and a counter that re-reads a just-saved Shortcut.
    const [targets, setTargets] = useState<{ showId: string; value: OpenTargets } | null>(null);
    const chosen = useRememberedApp();
    const [shortcutSaved, setShortcutSaved] = useState(0);
    // The ... button the open menu hangs from. The menu is drawn outside the
    // scrolling row, so the row's drag-to-scroll never sees presses inside it.
    const menuAnchor = useRef<HTMLElement | null>(null);

    useEffect(() => {
        if (!(userId && authKey)) {
            return;
        }
        let stale = false;
        const look = () =>
            userContinueWatching
                .list(userId, authKey)
                .then((r) => {
                    if (!stale) {
                        setLoaded({ forUser: userId, items: r.items });
                    }
                })
                .catch(() => undefined);
        void look();
        const stopPoll = startAdaptivePoll(
            () => {
                void look();
            },
            REFRESH_MS,
            REFRESH_MS
        );
        return () => {
            stale = true;
            stopPoll();
        };
    }, [userId, authKey]);

    const openCard = menuFor || pickerFor;
    const openShowId = openCard && choosesApp(openCard) ? openCard.showId : null;
    const openType = openCard?.contentType;
    useEffect(() => {
        if (!(openShowId && openType && userId && authKey)) {
            setTargets(null);
            return;
        }
        let stale = false;
        userOpenTargets
            .get(userId, authKey, openShowId, openType)
            .then((value) => {
                if (!stale) {
                    setTargets({ showId: openShowId, value });
                }
            })
            .catch(() => {
                if (!stale) {
                    setTargets({ showId: openShowId, value: EMPTY_TARGETS });
                }
            });
        return () => {
            stale = true;
        };
    }, [openShowId, openType, userId, authKey]);

    const toggleMenu = useCallback((card: ContinueWatchingCardData, button: HTMLElement) => {
        menuAnchor.current = button;
        setPickerFor(null);
        setMenuFor((cur) => (cur?.showId === card.showId ? null : card));
    }, []);
    const closeMenu = useCallback(() => setMenuFor(null), []);
    const closePicker = useCallback(() => setPickerFor(null), []);
    const choose = useCallback((card: ContinueWatchingCardData) => {
        setMenuFor(null);
        setPickerFor(card);
    }, []);
    const pickApp = useCallback((id: OpenWithAppId) => {
        rememberApp(id);
        setPickerFor(null);
    }, []);
    const playOn = useCallback(
        async (d: OpenTargets["devices"][number]) => {
            setPickerFor(null);
            if (!(userId && authKey)) {
                return;
            }
            try {
                await userOpenTargets.playOn(userId, authKey, {
                    itemId: d.itemId,
                    sessionId: d.sessionId,
                });
                toast.success(`Playing on ${d.device}`);
            } catch (e) {
                toast.error((e as Error)?.message || "That device did not answer");
            }
        },
        [userId, authKey]
    );

    // What the open Jellyfin or AIOStreams card can do: the apps that can open
    // it, the one this device remembers (if it can), and that app's link.
    const resume = useMemo(() => {
        const card = menuFor || pickerFor;
        const targetsLoaded =
            card && targets && targets.showId === card.showId ? targets.value : null;
        if (!(card && choosesApp(card) && targetsLoaded)) {
            return { apps: [], current: null, loaded: targetsLoaded, url: null as string | null };
        }
        const apps = availableApps(targetsLoaded, card.contentType);
        const current = apps.find((a) => a.id === chosen) || null;
        const link = current ? linksFor(current.id, targetsLoaded, card.contentType)[0] : null;
        return { apps, current, loaded: targetsLoaded, url: safeOpenUrl(link?.url) };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- shortcutSaved: availableApps re-reads the saved Shortcut
    }, [menuFor, pickerFor, targets, chosen, shortcutSaved]);

    const remove = useCallback(
        async (card: ContinueWatchingCardData) => {
            if (!(userId && authKey)) {
                return;
            }
            setMenuFor(null);
            try {
                await userContinueWatching.dismiss(userId, authKey, card.showId);
                setLoaded((cur) =>
                    cur ? { ...cur, items: cur.items.filter((c) => c.showId !== card.showId) } : cur
                );
                toast.success(`Removed ${card.name} from Continue Watching`);
            } catch (e) {
                toast.error((e as Error)?.message || "Could not remove that");
            }
        },
        [userId, authKey]
    );

    // Resume on a Jellyfin or AIOStreams banner: their own server, the app this device chose.
    const resumeApps = useMemo<ResumeApps | undefined>(
        () =>
            userId && authKey
                ? {
                      key: `own:${userId}`,
                      load: (item) =>
                          userOpenTargets.get(userId, authKey, item.showId, item.contentType),
                      playOn: (d) =>
                          userOpenTargets.playOn(userId, authKey, {
                              itemId: d.itemId,
                              sessionId: d.sessionId,
                          }),
                  }
                : undefined,
        [userId, authKey]
    );

    // The banners hand back their own item; the menu works on the card it came from.
    const moreFor = (item: ContinueWatchingItem, anchor: HTMLElement) => {
        const card = cards.find((c) => c.showId === item.showId);
        if (card) {
            toggleMenu(card, anchor);
        }
    };
    const noRemove = () => undefined;

    if (cards.length === 0) {
        return null;
    }
    const banners = cards.map((c) => asBannerItem(c, userId || ""));
    const lead = wideFirst ? banners[0] : null;
    const rest = wideFirst ? banners.slice(1) : banners;
    const tvOpen = (item: ContinueWatchingItem) => {
        // A Jellyfin or AIOStreams card: its menu - Resume in the chosen app, or Choose app.
        if (item.providerType === "jellyfin") {
            const at = document.activeElement;
            if (at instanceof HTMLElement) {
                moreFor(item, at);
            }
            return;
        }
        const href = item.appUrl || item.webUrl;
        if (href) {
            openOnTV(item.appUrl || null, href);
        }
    };

    return (
        <section aria-label="Continue Watching" className="mb-8">
            <h3 className="mb-4 font-semibold text-lg" style={{ color: "var(--color-text)" }}>
                Continue Watching
            </h3>
            {view === "list" ? (
                <div
                    className="rounded-2xl px-2"
                    style={{
                        background: "var(--color-surface)",
                        border: "1px solid var(--color-surface-border)",
                    }}
                >
                    {cards.map((card) => (
                        <ListRow
                            card={card}
                            key={card.showId}
                            menuOpen={menuFor?.showId === card.showId}
                            onToggleMenu={toggleMenu}
                        />
                    ))}
                </div>
            ) : (
                <>
                    {lead &&
                        (() => {
                            const leadCard = (
                                <ContinueLeadBanner
                                    item={lead}
                                    onMore={moreFor}
                                    onRemove={noRemove}
                                    resumeApps={resumeApps}
                                    self
                                    wasDraggedRef={notDragged}
                                />
                            );
                            return isTV ? (
                                <TVFocusable
                                    className={rest.length ? "mb-3" : ""}
                                    onEnterPress={() => tvOpen(lead)}
                                    ringInside
                                >
                                    {leadCard}
                                </TVFocusable>
                            ) : (
                                <div className={rest.length ? "mb-3" : ""}>{leadCard}</div>
                            );
                        })()}
                    {rest.length > 0 && (
                        <ScrollRow
                            className={
                                isTV
                                    ? "flex gap-3 pb-1"
                                    : "grid auto-cols-[82%] grid-flow-col gap-3 pb-1 min-[1100px]:auto-cols-[calc((100%-36px)/4)] min-[1700px]:auto-cols-[calc((100%-48px)/5)] min-[640px]:auto-cols-[calc((100%-24px)/3)]"
                            }
                        >
                            {rest.map((item, index) => {
                                const card = (
                                    <ContinueBannerCard
                                        item={item}
                                        onMore={moreFor}
                                        onRemove={noRemove}
                                        priority={index < 6}
                                        resumeApps={resumeApps}
                                        self
                                        wasDraggedRef={notDragged}
                                    />
                                );
                                return isTV ? (
                                    <TVFocusable
                                        className="w-[300px] shrink-0"
                                        key={item.showId}
                                        onEnterPress={() => tvOpen(item)}
                                        ringInside
                                    >
                                        {card}
                                    </TVFocusable>
                                ) : (
                                    <div className="min-w-0" key={item.showId}>
                                        {card}
                                    </div>
                                );
                            })}
                        </ScrollRow>
                    )}
                </>
            )}
            {menuFor &&
                cards.some((c) => c.showId === menuFor.showId) &&
                (() => {
                    const { appUrl, href, app } = openingOf(menuFor);
                    const own = choosesApp(menuFor);
                    const row =
                        "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[15px] text-left text-default hover:bg-surface-hover transition-colors";
                    const icon = "w-[18px] h-[18px] shrink-0 text-muted";
                    const canChoose =
                        resume.apps.length > 0 || (resume.loaded?.devices.length ?? 0) > 0;
                    const current = resume.current;
                    const resumeName = current ? resumeAppName(current) : "";
                    return (
                        <AnchoredPopup
                            align="end"
                            anchorRef={menuAnchor}
                            onClose={closeMenu}
                            title={menuFor.name}
                            width={280}
                        >
                            <div className="-mx-1 space-y-1">
                                {own && !resume.loaded && (
                                    <p
                                        className="px-3 py-2.5 text-[15px]"
                                        style={{ color: "var(--color-text-muted)" }}
                                    >
                                        Checking your apps…
                                    </p>
                                )}
                                {own && resume.loaded && canChoose && (
                                    <>
                                        {current && resume.url ? (
                                            <a
                                                className={row}
                                                href={resume.url}
                                                onClick={closeMenu}
                                                rel={
                                                    /^https?:/i.test(resume.url)
                                                        ? "noopener noreferrer"
                                                        : undefined
                                                }
                                                target={
                                                    /^https?:/i.test(resume.url)
                                                        ? "_blank"
                                                        : undefined
                                                }
                                            >
                                                <PlayIcon className={icon} />
                                                {`Resume in ${resumeName}`}
                                            </a>
                                        ) : (
                                            <button
                                                className={row}
                                                onClick={() => choose(menuFor)}
                                                type="button"
                                            >
                                                <PlayIcon className={icon} />
                                                Choose an app to resume in
                                            </button>
                                        )}
                                        {current && resume.url && (
                                            <button
                                                className={row}
                                                onClick={() => choose(menuFor)}
                                                type="button"
                                            >
                                                <Squares2X2Icon className={icon} />
                                                Choose app…
                                            </button>
                                        )}
                                    </>
                                )}
                                {(!own || (resume.loaded && !canChoose)) && href && (
                                    <a
                                        className={row}
                                        href={href}
                                        onClick={closeMenu}
                                        rel={appUrl ? undefined : "noopener noreferrer"}
                                        target={appUrl ? undefined : "_blank"}
                                    >
                                        <PlayIcon className={icon} />
                                        {appUrl ? `Resume in ${app}` : "Open title page"}
                                    </a>
                                )}
                                <button
                                    className={row}
                                    onClick={() => remove(menuFor)}
                                    type="button"
                                >
                                    <XMarkIcon className={icon} />
                                    Remove from Continue Watching
                                </button>
                                <p
                                    className="px-3 pt-1 text-xs"
                                    style={{ color: "var(--color-text-subtle)" }}
                                >
                                    Your watch history is kept.
                                </p>
                            </div>
                        </AnchoredPopup>
                    );
                })()}
            {pickerFor && resume.loaded && cards.some((c) => c.showId === pickerFor.showId) && (
                <AnchoredPopup
                    align="end"
                    anchorRef={menuAnchor}
                    label={`Choose the app for ${pickerFor.name}`}
                    onClose={closePicker}
                    width={320}
                >
                    <div className="-mx-2">
                        <OpenWithPicker
                            apps={resume.apps}
                            currentId={resume.current?.id ?? null}
                            onPick={pickApp}
                            onPlayOn={playOn}
                            onShortcutSaved={() => setShortcutSaved((n) => n + 1)}
                            targets={resume.loaded}
                        />
                    </div>
                </AnchoredPopup>
            )}
        </section>
    );
}
