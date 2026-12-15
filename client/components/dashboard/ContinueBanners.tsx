"use client";

// Continue Watching on the Dashboard, drawn like the Now Playing banner: the
// latest title as one wide banner or the first card of the row (Settings →
// Themes → Continue Watching first card), the rest as smaller banners in a
// row. Each says who and which profile, the episode, where they stopped, and
// has a Resume (or Play) button - visible everywhere, not only on hover.
//
// Settings → Themes → Continue Watching, ... progress, ... time left: who is
// watching, the bar with where they stopped, and the time left with the
// episode each sit on the picture or in lines under the card (the default).
// The title, Resume and the ... button always stay on the card.
// Tapping the card opens its details; the ... button (or right-click, or a
// long press) offers Details and Remove from Continue Watching.
//
// A card from a Jellyfin or AIOStreams sign-in has no app address of its own:
// Resume opens the app this device chose, or the picker to choose one
// (ResumeWithApp.tsx), and the menu adds Choose app... to change it.
//
// Settings → Themes → Card backgrounds: the show's picture behind the words
// (the default), or plain, with the poster beside the words instead.
//
// The row sizes with Arrange's stretch handle (the page puts cardAttrs and
// <StretchHandle> on it); the cards tighten when narrow and grow when wide
// (.cwb in globals.css, by container width).

import {
    EllipsisHorizontalIcon,
    InformationCircleIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import { memo, type ReactNode, type RefObject, useRef, useState } from "react";
import { formatClock } from "@/components/ui/NowPlayingPosition";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import type { ContinueWatchingItem } from "@/lib/api";
import { useCardBackground, useCwProgress, useCwTime, useCwWho } from "@/lib/arrange";
import { useBarFill } from "@/lib/effects";
import { useArtworkFallback } from "@/lib/hooks/useArtworkFallback";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { HIDDEN_ANCHOR, pointAnchor } from "@/lib/pointAnchor";
import { cachedImageUrl } from "@/lib/posterUrl";
import { providerTypeLabel } from "@/lib/providers";
import {
    type ResumeApps,
    ResumeMenuRows,
    ResumePicker,
    type ResumeWithApp,
    useResumeWithApp,
} from "./ResumeWithApp";

const LONG_PRESS_MS = 500;
const imdbOf = (id: string) => /^tt\d+/.exec(id || "")?.[0] || null;

/** "6 min left", "2 h 3 min left"; Up next for the next episode. */
export function timeLeftChip(item: ContinueWatchingItem): string {
    if (!item.resume) {
        return "Up next";
    }
    const m = item.remainingMinutes;
    if (m != null) {
        return m >= 60
            ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""} left`
            : `${m} min left`;
    }
    return item.progressPercent == null ? "Resume" : `${item.progressPercent}% watched`;
}

export function agoText(iso: string, now = Date.now()): string {
    const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
    if (min < 1) {
        return "just now";
    }
    if (min < 60) {
        return `${min} min ago`;
    }
    const h = Math.round(min / 60);
    if (h < 24) {
        return `${h} h ago`;
    }
    if (h < 48) {
        return "yesterday";
    }
    return `${Math.round(h / 24)} days ago`;
}

/** The line under the episode: where they stopped, or that the next episode waits. */
export function stoppedLine(item: ContinueWatchingItem, now = Date.now()): string {
    const ago = agoText(item.lastWatchedAt, now);
    if (!item.resume) {
        return `Next episode · watched ${ago}`;
    }
    if (item.positionMs && item.durationMs) {
        return `Stopped at ${formatClock(item.positionMs / 1000)} of ${formatClock(item.durationMs / 1000)} · ${ago}`;
    }
    return `${timeLeftChip(item)} · ${ago}`;
}

/** "S1 E4 · The Band", or "Movie": the episode beside the time left under the card. */
function episodeShort(item: ContinueWatchingItem): string {
    const e = item.nextEpisode;
    if (item.contentType === "series" && e) {
        return `S${e.season} E${e.episode}${e.title ? ` · ${e.title}` : ""}`;
    }
    return item.contentType === "movie" ? "Movie" : "";
}

function episodeLong(item: ContinueWatchingItem): string {
    const e = item.nextEpisode;
    if (item.contentType === "series" && e) {
        return `Season ${e.season}, Episode ${e.episode}${e.title ? ` · ${e.title}` : ""}`;
    }
    return item.contentType === "movie" ? "Movie" : "";
}

/** What the button says and where it goes. */
function playOf(item: ContinueWatchingItem) {
    const app = providerTypeLabel(item.providerType || "stremio");
    const href = item.appUrl || item.webUrl || null;
    const e = item.nextEpisode;
    const what = item.resume
        ? "Resume"
        : item.contentType === "series" && e
          ? `Play S${e.season} E${e.episode}`
          : "Play";
    return { href, inApp: !!item.appUrl, text: item.appUrl ? `${what} in ${app}` : what, what };
}

/** Picture behind the words: the backdrop first, as Now Playing does. Plain: the poster. */
function useCardArt(item: ContinueWatchingItem, plain: boolean) {
    const imdb = imdbOf(item.showId);
    return useArtworkFallback(
        plain
            ? [item.poster, imdb ? `https://images.metahub.space/poster/medium/${imdb}/img` : null]
            : [
                  item.background,
                  imdb ? `https://images.metahub.space/background/medium/${imdb}/img` : null,
                  item.nextEpisode?.thumbnail,
                  item.poster,
              ]
    );
}

interface CardProps {
    item: ContinueWatchingItem;
    /** The caller draws the menu (a person's Home: Resume, Choose app..., Remove), hung from this button. */
    onMore?: (item: ContinueWatchingItem, anchor: HTMLElement) => void;
    /** Tapping the card. Without it (a person's own Home) a tap opens the menu. */
    onOpenDetails?: (item: ContinueWatchingItem) => void;
    onRemove: (item: ContinueWatchingItem) => void;
    /** The first cards: fetched at once rather than when seen. */
    priority?: boolean;
    /** Where a Jellyfin or AIOStreams card looks up the apps that can open it. */
    resumeApps?: ResumeApps;
    /** A person's own Home: the profile only, not their name and picture on every card. */
    self?: boolean;
    wasDraggedRef: RefObject<boolean>;
}

/** Right-click, long press and the ... button all open the same anchored menu. */
function useCardMenu(wasDraggedRef: RefObject<boolean>, onMore?: (anchor: HTMLElement) => void) {
    const [open, setOpenState] = useState(false);
    const anchorRef = useRef<HTMLButtonElement | null>(null);
    // With a caller-drawn menu, opening hands it the ... button instead.
    const setOpen = (v: boolean) => {
        if (v && onMore) {
            if (anchorRef.current) {
                onMore(anchorRef.current);
            }
            return;
        }
        setOpenState(v);
    };
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const start = useRef<{ x: number; y: number } | null>(null);
    const opened = useRef(false);
    const clear = () => {
        if (timer.current) {
            clearTimeout(timer.current);
            timer.current = null;
        }
        start.current = null;
    };
    return {
        anchorRef,
        handlers: {
            "data-hold": "",
            onContextMenu: (e: React.MouseEvent) => {
                e.preventDefault();
                if (!wasDraggedRef.current) {
                    pointAnchor(anchorRef.current, e);
                    setOpen(true);
                }
            },
            // A tap that opens the menu (a person's Home) opens it where it landed too.
            onPointerDown: (e: React.PointerEvent) => pointAnchor(anchorRef.current, e),
            onTouchCancel: clear,
            onTouchEnd: clear,
            onTouchMove: (e: React.TouchEvent) => {
                const t = e.touches[0];
                if (!(t && start.current && timer.current)) {
                    return;
                }
                if (
                    Math.abs(t.clientX - start.current.x) > 10 ||
                    Math.abs(t.clientY - start.current.y) > 10
                ) {
                    clear();
                }
            },
            onTouchStart: (e: React.TouchEvent) => {
                const t = e.touches[0];
                if (!t) {
                    return;
                }
                start.current = { x: t.clientX, y: t.clientY };
                const at = { clientX: t.clientX, clientY: t.clientY };
                timer.current = setTimeout(() => {
                    timer.current = null;
                    opened.current = true;
                    pointAnchor(anchorRef.current, at);
                    setOpen(true);
                }, LONG_PRESS_MS);
            },
        },
        /** Swallows the click that follows a long press. */
        justOpened: () => {
            const o = opened.current;
            opened.current = false;
            return o;
        },
        open,
        setOpen,
    };
}

function Who({
    item,
    extra,
    onPicture,
    self,
    under,
}: {
    item: ContinueWatchingItem;
    extra?: string;
    onPicture: boolean;
    self?: boolean;
    under?: boolean;
}) {
    const where = [extra, item.profileLabel || providerTypeLabel(item.providerType || "stremio")]
        .filter(Boolean)
        .join(" · ");
    const size = under ? "text-[13.5px] mt-0.5" : "text-[12.5px]";
    if (self) {
        return (
            <p
                className={`cwb-who ${size} break-words`}
                style={{ color: onPicture ? "#e5e7eb" : "var(--color-text-muted)" }}
            >
                {where}
            </p>
        );
    }
    return (
        <div
            className={`cwb-who flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 ${size}`}
            style={{ color: onPicture ? "#e5e7eb" : "var(--color-text-muted)" }}
        >
            <UserAvatar name={item.username} size="xs" userId={item.userId} />
            <b
                className="min-w-0 break-words"
                style={{ color: onPicture ? "#fff" : "var(--color-text)" }}
            >
                {item.username.split(" ")[0]}
            </b>
            <span aria-hidden="true">·</span>
            <span className="min-w-0 break-words">{where}</span>
        </div>
    );
}

function ProgressBar({
    item,
    onPicture,
    under,
}: {
    item: ContinueWatchingItem;
    onPicture: boolean;
    under?: boolean;
}) {
    if (!item.resume || item.progressPercent == null) {
        return null;
    }
    return <ProgressFill item={item} onPicture={onPicture} under={under} />;
}

function ProgressFill({
    item,
    onPicture,
    under,
}: {
    item: ContinueWatchingItem;
    onPicture: boolean;
    under?: boolean;
}) {
    // Effects and motion → Progress bars fill in.
    const fill = useRef<HTMLDivElement>(null);
    useBarFill(fill, `cw:${item.userId}:${item.profileLabel ?? ""}:${item.showId}`);
    return (
        <div
            className={`h-1.5 rounded-full ${under ? "" : "mt-1.5"}`}
            style={{
                background: onPicture ? "rgba(255,255,255,.18)" : "var(--color-surface-hover)",
            }}
        >
            <div
                className="h-full rounded-full"
                ref={fill}
                style={{
                    background:
                        "var(--color-progress, linear-gradient(90deg, var(--color-primary), var(--color-secondary)))",
                    width: `${Math.min(100, Math.max(3, item.progressPercent ?? 0))}%`,
                }}
            />
        </div>
    );
}

function PlayButton({
    item,
    wasDraggedRef,
    big,
    resume,
}: {
    item: ContinueWatchingItem;
    wasDraggedRef: RefObject<boolean>;
    big?: boolean;
    resume?: ResumeWithApp | null;
}) {
    const pillRef = useRef<HTMLButtonElement>(null);
    const p = playOf(item);
    const cls = `cwb-play inline-flex items-center gap-1.5 rounded-full font-semibold text-white self-start ${big ? "px-4 py-2 text-sm" : "px-3 py-1 text-xs"}`;
    const style = { background: "var(--color-primary)" };
    const playIcon = <PlayIcon className={big ? "h-4 w-4" : "h-3.5 w-3.5"} />;
    // A Jellyfin or AIOStreams card: the chosen app's link, or the picker.
    if (resume && !resume.nothing) {
        const text = resume.name ? `${p.what} in ${resume.name}` : p.what;
        if (resume.url) {
            const page = /^https?:/i.test(resume.url);
            return (
                <a
                    className={cls}
                    draggable={false}
                    href={resume.url}
                    onClick={(e) => {
                        e.stopPropagation();
                        if (wasDraggedRef.current) {
                            e.preventDefault();
                        }
                    }}
                    rel={page ? "noopener noreferrer" : undefined}
                    style={style}
                    target={page ? "_blank" : undefined}
                >
                    {playIcon}
                    {text}
                </a>
            );
        }
        return (
            <button
                aria-expanded={!!resume.pickerAt}
                aria-haspopup="dialog"
                className={cls}
                onClick={(e) => {
                    e.stopPropagation();
                    if (!wasDraggedRef.current) {
                        resume.openPicker(pillRef);
                    }
                }}
                ref={pillRef}
                style={style}
                type="button"
            >
                {playIcon}
                {text}
            </button>
        );
    }
    if (!p.href) {
        return null;
    }
    return (
        <a
            className={cls}
            draggable={false}
            href={p.href}
            onClick={(e) => {
                e.stopPropagation();
                if (wasDraggedRef.current) {
                    e.preventDefault();
                }
            }}
            rel={p.inApp ? undefined : "noopener noreferrer"}
            style={style}
            target={p.inApp ? undefined : "_blank"}
        >
            {playIcon}
            {p.text}
        </a>
    );
}

function Chip({ item, onPicture }: { item: ContinueWatchingItem; onPicture: boolean }) {
    return (
        <span
            className="cwb-chip pointer-events-none whitespace-nowrap rounded-full px-2 py-[3px] font-semibold text-[11.5px]"
            style={
                item.resume
                    ? {
                          background: onPicture ? "rgba(0,0,0,0.6)" : "var(--color-surface-hover)",
                          color: onPicture ? "#fff" : "var(--color-text)",
                      }
                    : { background: "var(--color-primary)", color: "#fff" }
            }
        >
            {timeLeftChip(item)}
        </span>
    );
}

function MoreButton({
    anchorRef,
    open,
    onToggle,
    label,
    onPicture,
}: {
    anchorRef: RefObject<HTMLButtonElement | null>;
    open: boolean;
    onToggle: () => void;
    label: string;
    onPicture: boolean;
}) {
    const isTV = useIsTV();
    // Right-click or a long press opens the menu where it happened; a remote has
    // neither, so only TV shows the button.
    if (!isTV) {
        return (
            <button
                aria-hidden="true"
                className={HIDDEN_ANCHOR}
                ref={anchorRef}
                tabIndex={-1}
                type="button"
            />
        );
    }
    return (
        <button
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={`More for ${label}`}
            className="absolute top-2 right-2 z-[2] flex h-9 w-9 items-center justify-center rounded-full"
            onClick={(e) => {
                e.stopPropagation();
                onToggle();
            }}
            ref={anchorRef}
            style={{
                background: onPicture ? "rgba(0,0,0,0.5)" : "var(--color-surface-hover)",
                color: onPicture ? "#fff" : "var(--color-text)",
            }}
            type="button"
        >
            <EllipsisHorizontalIcon className="h-5 w-5" />
        </button>
    );
}

function CardMenu({
    anchorRef,
    open,
    onClose,
    item,
    onRemove,
    onOpenDetails,
    resume,
}: {
    anchorRef: RefObject<HTMLButtonElement | null>;
    open: boolean;
    onClose: () => void;
    item: ContinueWatchingItem;
    onRemove: CardProps["onRemove"];
    onOpenDetails?: CardProps["onOpenDetails"];
    resume?: ResumeWithApp | null;
}) {
    if (!open) {
        return null;
    }
    const row =
        "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[15px] text-left text-default hover:bg-surface-hover transition-colors";
    const icon = "w-[18px] h-[18px] shrink-0 text-muted";
    const close = onClose;
    return (
        <AnchoredPopup
            align="end"
            anchorRef={anchorRef}
            onClose={close}
            title={item.showName}
            width={280}
        >
            <div className="-mx-1 space-y-1">
                {resume && <ResumeMenuRows anchorRef={anchorRef} onClose={close} resume={resume} />}
                {onOpenDetails && (
                    <button
                        className={row}
                        onClick={() => {
                            close();
                            onOpenDetails(item);
                        }}
                        type="button"
                    >
                        <InformationCircleIcon className={icon} />
                        Details
                    </button>
                )}
                <button
                    className={row}
                    onClick={() => {
                        close();
                        onRemove(item);
                    }}
                    type="button"
                >
                    <XMarkIcon className={icon} />
                    Remove from Continue Watching
                </button>
                <p className="px-3 pt-1 text-xs" style={{ color: "var(--color-text-subtle)" }}>
                    Their watch history is kept.
                </p>
            </div>
        </AnchoredPopup>
    );
}

interface Press {
    handlers: ReturnType<typeof useCardMenu>["handlers"];
    /** True for the click that follows a long press, or while the menu is open. */
    ignoreClick: () => boolean;
    /** A tap on the card itself: its details, or its menu. */
    onActivate: () => void;
    wasDraggedRef: RefObject<boolean>;
}

/** Tap for details, right-click or long press for the menu: the card and the lines under it alike. */
function pressProps({ handlers, ignoreClick, wasDraggedRef, onActivate }: Press) {
    return {
        ...handlers,
        onClick: (e: React.MouseEvent) => {
            if (ignoreClick() || wasDraggedRef.current) {
                return;
            }
            if ((e.target as HTMLElement).closest("a,button")) {
                return;
            }
            onActivate();
        },
    };
}

/** The card's own frame: tap for details, right-click or long press for the menu. */
function Frame({
    item,
    press,
    className,
    style,
    children,
}: {
    item: ContinueWatchingItem;
    press: Press;
    className: string;
    style: React.CSSProperties;
    children: ReactNode;
}) {
    return (
        <div
            {...pressProps(press)}
            className={`cwb tap-card relative min-w-0 cursor-pointer select-none overflow-hidden ${className}`}
            data-continue-card={item.showId}
            draggable={false}
            onDragStartCapture={(e) => e.preventDefault()}
            style={{ border: "1px solid var(--color-surface-border)", ...style }}
        >
            {children}
        </div>
    );
}

/** Which parts sit under the card rather than on it (Settings → Themes → Continue Watching). */
function useUnderParts() {
    const who = useCwWho().where === "under";
    const progress = useCwProgress().where === "under";
    const time = useCwTime().where === "under";
    return { any: who || progress || time, progress, time, who };
}

/** The lines under the card, each where its own switch puts it: the bar, the
 *  time left with the episode, where they stopped, and who is watching. */
function UnderParts({
    item,
    parts,
    press,
    extra,
    self,
}: {
    item: ContinueWatchingItem;
    parts: ReturnType<typeof useUnderParts>;
    press: Press;
    extra?: string;
    self?: boolean;
}) {
    const ep = episodeShort(item);
    // "Up next" already says the next episode waits.
    const stopped = parts.time
        ? stoppedLine(item).replace(/^Next episode · w/, "W")
        : stoppedLine(item);
    return (
        // Part of the card: a tap here does what a tap on the card does.
        <div
            {...pressProps(press)}
            className="cwb-under mt-2.5 flex min-w-0 cursor-pointer flex-col gap-1 px-1"
        >
            {/* No bar (Up next): the same room, so every card in the row stays one height. */}
            {parts.progress &&
                (item.resume && item.progressPercent != null ? (
                    <ProgressBar item={item} onPicture={false} under />
                ) : (
                    <div aria-hidden="true" className="h-1.5" />
                ))}
            {parts.time && (
                <p
                    className="break-words text-[13.5px] leading-snug"
                    style={{ color: "var(--color-text-muted)" }}
                >
                    <b
                        className="font-bold"
                        style={{
                            color: item.resume ? "var(--color-text)" : "var(--color-primary)",
                        }}
                    >
                        {timeLeftChip(item)}
                    </b>
                    {ep && ` · ${ep}`}
                </p>
            )}
            {parts.progress && (
                <p
                    className="break-words text-[12.5px] leading-snug"
                    style={{ color: "var(--color-text)" }}
                >
                    {stopped}
                </p>
            )}
            {parts.who && <Who extra={extra} item={item} onPicture={false} self={self} under />}
        </div>
    );
}

/** The card with its lines under it, as one cell of the row. Without any
 *  lines under it, the card alone. */
function Cell({ under, children }: { under: ReactNode | null; children: ReactNode }) {
    if (!under) {
        return <>{children}</>;
    }
    return (
        <div className="cwb-cell flex h-full min-w-0 select-none flex-col">
            {children}
            {under}
        </div>
    );
}

/** One of the smaller banners in the row. */
export const ContinueBannerCard = memo(function ContinueBannerCardView({
    item,
    wasDraggedRef,
    onRemove,
    onOpenDetails,
    priority = false,
    self,
    onMore,
    resumeApps,
}: CardProps) {
    const plain = useCardBackground().bg === "plain";
    const parts = useUnderParts();
    const { url: art, onError } = useCardArt(item, plain);
    const { open, setOpen, anchorRef, justOpened, handlers } = useCardMenu(
        wasDraggedRef,
        onMore ? (a) => onMore(item, a) : undefined
    );
    const resume = useResumeWithApp(item, resumeApps);
    const onPicture = !plain;
    const ep = episodeLong(item);
    const press: Press = {
        handlers,
        ignoreClick: () => justOpened() || open,
        onActivate: () => (onOpenDetails ? onOpenDetails(item) : setOpen(true)),
        wasDraggedRef,
    };
    return (
        <>
            <Cell
                under={
                    parts.any ? (
                        <UnderParts item={item} parts={parts} press={press} self={self} />
                    ) : null
                }
            >
                <Frame
                    className={`flex flex-col rounded-2xl ${parts.any ? "flex-1" : "h-full"} ${plain ? "" : "min-h-[230px] sm:min-h-[250px]"}`}
                    item={item}
                    press={press}
                    style={{
                        background: plain
                            ? "var(--color-surface-elevated, var(--color-surface))"
                            : "var(--color-surface)",
                    }}
                >
                    {onPicture && art && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            alt=""
                            className="art-fill pointer-events-none absolute inset-0 h-full w-full object-cover"
                            decoding="async"
                            draggable={false}
                            height={360}
                            loading={priority ? "eager" : "lazy"}
                            onErrorCapture={onError}
                            src={cachedImageUrl(art, 500) || art}
                            width={640}
                        />
                    )}
                    {onPicture && (
                        <div
                            className="pointer-events-none absolute inset-0"
                            style={{
                                background:
                                    "linear-gradient(0deg, rgba(10,12,20,.97) 0%, rgba(10,12,20,.82) 45%, rgba(10,12,20,.1) 100%)",
                            }}
                        />
                    )}
                    {onPicture ? (
                        // The chip sits in its own strip, so long titles push the card taller instead of under it.
                        <div className="relative h-12 shrink-0">
                            {!parts.time && (
                                <span className="absolute top-2.5 left-2.5 z-[1]">
                                    <Chip item={item} onPicture />
                                </span>
                            )}
                        </div>
                    ) : (
                        <div className="relative flex items-start gap-2.5 pt-3 pr-12 pl-3.5">
                            {art ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    alt=""
                                    className="pointer-events-none h-[66px] w-11 shrink-0 rounded-lg object-cover"
                                    decoding="async"
                                    draggable={false}
                                    height={66}
                                    loading={priority ? "eager" : "lazy"}
                                    onErrorCapture={onError}
                                    src={cachedImageUrl(art, 154) || art}
                                    style={{ boxShadow: "0 2px 8px rgba(0,0,0,.35)" }}
                                    width={44}
                                />
                            ) : (
                                <span
                                    className="h-[66px] w-11 shrink-0 rounded-lg"
                                    style={{ background: "var(--color-surface-hover)" }}
                                />
                            )}
                            {!parts.time && <Chip item={item} onPicture={false} />}
                        </div>
                    )}
                    <MoreButton
                        anchorRef={anchorRef}
                        label={item.showName}
                        onPicture={onPicture}
                        onToggle={() => setOpen(!open)}
                        open={open}
                    />
                    <div
                        className={`relative mt-auto flex flex-col gap-[3px] px-3.5 pb-3.5 ${plain ? "pt-3" : "pt-0"}`}
                    >
                        {!parts.who && <Who item={item} onPicture={onPicture} self={self} />}
                        <p
                            className="cwb-title mt-0.5 break-words font-bold leading-tight"
                            style={{ color: onPicture ? "#fff" : "var(--color-text)" }}
                        >
                            {item.showName}
                        </p>
                        {ep && !parts.time && (
                            <p
                                className="break-words text-[12.5px]"
                                style={{ color: onPicture ? "#d1d5db" : "var(--color-text-muted)" }}
                            >
                                {ep}
                            </p>
                        )}
                        {!parts.progress && <ProgressBar item={item} onPicture={onPicture} />}
                        {!parts.progress && (
                            <p
                                className="cwb-line mt-0.5 break-words text-xs"
                                style={{ color: onPicture ? "#e5e7eb" : "var(--color-text-muted)" }}
                            >
                                {stoppedLine(item)}
                            </p>
                        )}
                        <div className="mt-2">
                            <PlayButton item={item} resume={resume} wasDraggedRef={wasDraggedRef} />
                        </div>
                    </div>
                </Frame>
            </Cell>
            {!onMore && (
                <CardMenu
                    anchorRef={anchorRef}
                    item={item}
                    onClose={() => setOpen(false)}
                    onOpenDetails={onOpenDetails}
                    onRemove={onRemove}
                    open={open}
                    resume={resume}
                />
            )}
            <ResumePicker item={item} resume={resume} />
        </>
    );
});

/** The latest title, as wide as the section: the same shape as Now Playing's first banner. */
export const ContinueLeadBanner = memo(function ContinueLeadBannerView({
    item,
    wasDraggedRef,
    onRemove,
    onOpenDetails,
    self,
    onMore,
    resumeApps,
}: CardProps) {
    const plain = useCardBackground().bg === "plain";
    const parts = useUnderParts();
    const { url: art, onError } = useCardArt(item, plain);
    const { open, setOpen, anchorRef, justOpened, handlers } = useCardMenu(
        wasDraggedRef,
        onMore ? (a) => onMore(item, a) : undefined
    );
    const resume = useResumeWithApp(item, resumeApps);
    const onPicture = !plain;
    const ep = episodeLong(item);
    const extra = "Pick up where you left off";
    const press: Press = {
        handlers,
        ignoreClick: () => justOpened() || open,
        onActivate: () => (onOpenDetails ? onOpenDetails(item) : setOpen(true)),
        wasDraggedRef,
    };
    return (
        <>
            <Cell
                under={
                    parts.any ? (
                        <UnderParts
                            extra={extra}
                            item={item}
                            parts={parts}
                            press={press}
                            self={self}
                        />
                    ) : null
                }
            >
                <Frame
                    className={`flex min-h-[230px] flex-col rounded-[20px] sm:min-h-[250px] ${parts.any ? "flex-1" : ""}`}
                    item={item}
                    press={press}
                    style={{
                        background: plain
                            ? "var(--color-surface-elevated, var(--color-surface))"
                            : "var(--color-surface)",
                    }}
                >
                    {onPicture && art && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            alt=""
                            className="art-fill pointer-events-none absolute inset-0 h-full w-full object-cover"
                            decoding="async"
                            draggable={false}
                            height={360}
                            loading="eager"
                            onErrorCapture={onError}
                            src={cachedImageUrl(art, 780) || art}
                            style={{
                                objectPosition: "right center",
                                ["--art-r" as string]: "20px",
                            }}
                            width={640}
                        />
                    )}
                    {onPicture && (
                        <div
                            className="pointer-events-none absolute inset-0"
                            style={{
                                background:
                                    "linear-gradient(90deg, rgba(10,12,20,.96) 0%, rgba(10,12,20,.85) 45%, rgba(10,12,20,.15) 100%)",
                            }}
                        />
                    )}
                    {plain && art && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            alt=""
                            className="pointer-events-none absolute top-14 right-3.5 h-[90px] w-[60px] rounded-lg object-cover sm:top-1/2 sm:right-16 sm:h-[195px] sm:w-[130px] sm:-translate-y-1/2"
                            decoding="async"
                            draggable={false}
                            height={90}
                            onErrorCapture={onError}
                            src={cachedImageUrl(art, 342) || art}
                            style={{ boxShadow: "0 2px 8px rgba(0,0,0,.35)" }}
                            width={60}
                        />
                    )}
                    <MoreButton
                        anchorRef={anchorRef}
                        label={item.showName}
                        onPicture={onPicture}
                        onToggle={() => setOpen(!open)}
                        open={open}
                    />
                    <div
                        className={`relative flex max-w-full flex-1 flex-col justify-end gap-1.5 p-[18px] sm:max-w-[60%] sm:p-[26px] ${plain ? "pr-[92px] sm:pr-[26px]" : ""}`}
                    >
                        {!parts.who && (
                            <Who extra={extra} item={item} onPicture={onPicture} self={self} />
                        )}
                        <h4
                            className="break-words font-bold text-2xl leading-tight sm:text-[30px]"
                            style={{ color: onPicture ? "#fff" : "var(--color-text)" }}
                        >
                            {item.showName}
                        </h4>
                        {ep && !parts.time && (
                            <p
                                className="break-words text-sm"
                                style={{ color: onPicture ? "#d1d5db" : "var(--color-text-muted)" }}
                            >
                                {ep}
                            </p>
                        )}
                        {!parts.progress && <ProgressBar item={item} onPicture={onPicture} />}
                        {!parts.progress && (
                            <p
                                className="break-words text-[12.5px]"
                                style={{ color: onPicture ? "#e5e7eb" : "var(--color-text-muted)" }}
                            >
                                {stoppedLine(item)}
                            </p>
                        )}
                        <div className="mt-1.5">
                            <PlayButton
                                big
                                item={item}
                                resume={resume}
                                wasDraggedRef={wasDraggedRef}
                            />
                        </div>
                    </div>
                </Frame>
            </Cell>
            {!onMore && (
                <CardMenu
                    anchorRef={anchorRef}
                    item={item}
                    onClose={() => setOpen(false)}
                    onOpenDetails={onOpenDetails}
                    onRemove={onRemove}
                    open={open}
                    resume={resume}
                />
            )}
            <ResumePicker item={item} resume={resume} />
        </>
    );
});
