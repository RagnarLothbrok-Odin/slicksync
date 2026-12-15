"use client";

// The v2 pieces of a title's details window (MediaDetailModal draws these when
// Page design is v2): who here is on it, one primary Resume/Open button in the
// right app with a small arrow that picks the other app, Watchlist and Follow
// beside it, thumbs and ⋯ on the right, and the folds. The backdrop, trailer,
// cast, ratings and everything the window does are the modal's own.

import {
    BellIcon,
    BookmarkIcon,
    CheckCircleIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    HandThumbDownIcon,
    HandThumbUpIcon,
    NoSymbolIcon,
    PlayIcon,
    RectangleStackIcon,
    ShareIcon,
} from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import { type ReactNode, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { ContextMenu } from "@/components/ui/ContextMenu";
import { V2Status } from "./V2Bits";
import { type V2MenuItem, V2MoreMenu } from "./V2Detail";

export type TitleApp = "stremio" | "nuvio";

/** Who here is on this title, from Continue Watching. */
export interface TitleViewer {
    line: string;
    name: string;
}

export function TitleWatching({ viewers }: { viewers: TitleViewer[] }) {
    if (viewers.length === 0) {
        return null;
    }
    return (
        <section
            aria-label="Who here is watching this"
            className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5"
        >
            <V2Status tone="live">Watching</V2Status>
            {viewers.map((v, i) => (
                <span
                    className="inline-flex items-center gap-1.5 text-[13.5px]"
                    key={`${v.name}-${i}`}
                >
                    <Avatar name={v.name} size="xs" />
                    {v.name} {v.line}
                </span>
            ))}
        </section>
    );
}

/** The line that opens a fold: a chevron, a name, a short note. */
export function TitleFoldHeader({
    title,
    note,
    icon,
    open,
    onToggle,
}: {
    title: string;
    note?: ReactNode;
    icon?: ReactNode;
    open: boolean;
    onToggle: () => void;
}) {
    return (
        <button
            aria-expanded={open}
            className="flex w-full items-center gap-2.5 py-3 text-left"
            onClick={onToggle}
            type="button"
        >
            {open ? (
                <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted" />
            ) : (
                <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
            )}
            {icon}
            <b className="min-w-0 flex-1 text-[15px]">{title}</b>
            {note && <span className="max-w-[55%] truncate text-[13px] text-muted">{note}</span>}
        </button>
    );
}

/** The rule above each fold. */
export const TITLE_FOLD_RULE = "border-t border-[var(--color-surface-border)]";

const APP_NAME: Record<TitleApp, string> = { nuvio: "Nuvio", stremio: "Stremio" };

export function TitleActions({
    app,
    onPickApp,
    label,
    hrefs,
    watchlist,
    follow,
    reactions,
    isNarrow,
    menu,
    extra,
}: {
    /** The app the main button opens. */
    app: TitleApp;
    onPickApp: (a: TitleApp) => void;
    /** "Resume S2 E3" or "Open", without the app name. */
    label: string;
    /** Where each app opens this title (the main button uses the chosen app's). */
    hrefs: Record<TitleApp, string>;
    watchlist?: { on: boolean; busy: boolean; onClick: () => void };
    follow?: { label: string; on: boolean; busy: boolean; title: string; onClick: () => void };
    reactions?: {
        value: "happy" | "sad" | null;
        busy: boolean;
        onToggle: (r: "happy" | "sad") => void;
    };
    isNarrow: boolean;
    menu: V2MenuItem[];
    /** More ways to open it (Jellyfin, AIOStreams...), shown beside the main button. */
    extra?: ReactNode;
}) {
    const arrowRef = useRef<HTMLButtonElement>(null);
    const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
    const other: TitleApp = app === "stremio" ? "nuvio" : "stremio";

    const thumb = (kind: "happy" | "sad") => {
        if (!reactions) {
            return null;
        }
        const on = reactions.value === kind;
        const Icon = kind === "happy" ? HandThumbUpIcon : HandThumbDownIcon;
        return (
            <button
                aria-label={kind === "happy" ? "Thumbs up" : "Thumbs down"}
                aria-pressed={on}
                className="v2-btn"
                disabled={reactions.busy}
                onClick={() => reactions.onToggle(kind)}
                style={{
                    padding: "7px 10px",
                    ...(on
                        ? {
                              borderColor:
                                  kind === "happy" ? "var(--color-success)" : "var(--color-error)",
                              color:
                                  kind === "happy" ? "var(--color-success)" : "var(--color-error)",
                          }
                        : {}),
                }}
                title={kind === "happy" ? "Liked it" : "Not for me"}
                type="button"
            >
                <Icon className="h-5 w-5" />
            </button>
        );
    };

    const items: V2MenuItem[] = [...menu];
    if (isNarrow && reactions) {
        items.unshift(
            {
                icon: <HandThumbDownIcon className="h-4 w-4" />,
                label: reactions.value === "sad" ? "Not for me (on)" : "Not for me",
                onClick: () => reactions.onToggle("sad"),
            },
            {
                icon: <HandThumbUpIcon className="h-4 w-4" />,
                label: reactions.value === "happy" ? "Liked it (on)" : "Liked it",
                onClick: () => reactions.onToggle("happy"),
            }
        );
    }

    const primary = (
        <div className="flex w-full sm:w-auto">
            <a
                className="v2-btn v2-btn-main justify-center"
                href={hrefs[app]}
                // Inline, because .v2-btn's own flex and corners win over utilities:
                // on a phone the button fills the row and joins its arrow.
                style={{
                    borderBottomRightRadius: 0,
                    borderTopRightRadius: 0,
                    flex: isNarrow ? "1 1 auto" : "none",
                    fontSize: 14,
                    gap: 8,
                    padding: "9px 14px",
                }}
            >
                <PlayIcon className="h-4 w-4 shrink-0" />
                {label} in {APP_NAME[app]}
            </a>
            <button
                aria-haspopup="menu"
                aria-label="Choose the app"
                className="v2-btn v2-btn-main"
                onClick={(e) => {
                    e.stopPropagation();
                    const r = arrowRef.current?.getBoundingClientRect();
                    setPos({ x: r ? r.left : 16, y: r ? r.bottom + 6 : 80 });
                }}
                ref={arrowRef}
                style={{
                    borderBottomLeftRadius: 0,
                    borderLeft: "1px solid rgba(255,255,255,.35)",
                    borderTopLeftRadius: 0,
                    padding: "9px 12px",
                }}
                type="button"
            >
                <ChevronDownIcon className="h-4 w-4" />
            </button>
            <ContextMenu
                isOpen={!!pos}
                onClose={() => setPos(null)}
                position={pos || { x: 0, y: 0 }}
            >
                <div className="w-56">
                    <a
                        className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-default text-sm hover:bg-surface-hover"
                        href={hrefs[other]}
                        onClick={() => {
                            onPickApp(other);
                            setPos(null);
                        }}
                    >
                        <PlayIcon className="h-4 w-4 shrink-0" />
                        {label} in {APP_NAME[other]}
                    </a>
                    <button
                        className="w-full rounded-lg px-2 py-1.5 text-left text-muted text-xs hover:bg-surface-hover"
                        onClick={() => {
                            onPickApp(other);
                            setPos(null);
                        }}
                        type="button"
                    >
                        Use {APP_NAME[other]} from now on
                    </button>
                </div>
            </ContextMenu>
        </div>
    );

    return (
        <div className="mt-4 flex flex-wrap items-center gap-2">
            {primary}
            {extra}
            <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-1">
                {watchlist && (
                    <button
                        aria-pressed={watchlist.on}
                        className="v2-btn"
                        disabled={watchlist.busy}
                        onClick={watchlist.onClick}
                        style={{ padding: "8px 13px" }}
                        title={
                            watchlist.on ? "In your Watchlist - tap to remove" : "Add to Watchlist"
                        }
                        type="button"
                    >
                        {watchlist.on ? (
                            <BookmarkSolidIcon className="h-4 w-4" />
                        ) : (
                            <BookmarkIcon className="h-4 w-4" />
                        )}
                        Watchlist
                    </button>
                )}
                {follow && (
                    <button
                        aria-pressed={follow.on}
                        className="v2-btn"
                        disabled={follow.busy}
                        onClick={follow.onClick}
                        style={{ padding: "8px 13px" }}
                        title={follow.title}
                        type="button"
                    >
                        <BellIcon className="h-4 w-4" />
                        {follow.label}
                    </button>
                )}
                <span className="flex-1" />
                {!isNarrow && (
                    <>
                        {thumb("happy")}
                        {thumb("sad")}
                    </>
                )}
                <V2MoreMenu items={items} label="More" />
            </div>
        </div>
    );
}

export const TITLE_MENU_ICONS = {
    catalog: <RectangleStackIcon className="h-4 w-4" />,
    notInterested: <NoSymbolIcon className="h-4 w-4" />,
    share: <ShareIcon className="h-4 w-4" />,
    watched: <CheckCircleIcon className="h-4 w-4" />,
};
