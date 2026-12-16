"use client";

// Pieces a person's own v2 pages (Library, Activity, Addons, Settings)
// share: the header, the poster tile and its grid, the two-way switch, and the
// short settings row.

import { CheckIcon, FilmIcon, FunnelIcon, TvIcon } from "@heroicons/react/24/outline";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useArtworkFallback } from "@/lib/hooks/useArtworkFallback";
import { PAGE_HEADER_CSS, useIconifyActions, usePageHeader } from "@/lib/pageHeader";
import { type V2MenuItem, V2MoreMenu } from "./V2Detail";

/** The page's name, one line under it, and its buttons (the obvious one first, the rest in ⋯). */
export function MeHead({
    title,
    sub,
    actions,
    more,
}: {
    title: ReactNode;
    sub?: ReactNode;
    actions?: ReactNode;
    more?: V2MenuItem[];
}) {
    // Themes → Layout → Page header. Full is the layout below; Compact is one
    // slim row with icon-only buttons; Minimal drops the title and keeps the buttons.
    const { mode } = usePageHeader();
    const actionsRef = useRef<HTMLDivElement>(null);
    useIconifyActions(actionsRef, mode === "compact");
    if (mode !== "full") {
        const compact = mode === "compact";
        const hasButtons = !!actions || (!!more && more.length > 0);
        return (
            <div
                className={`flex flex-wrap items-center gap-x-2 gap-y-2 ${compact ? "mt-1.5 mb-4" : "mt-1.5 mb-3 pb-2.5"}`}
                data-page-header={mode}
                style={
                    compact ? undefined : { borderBottom: "1px solid var(--color-surface-border)" }
                }
            >
                <style>{PAGE_HEADER_CSS}</style>
                {compact ? (
                    <div className="min-w-[8rem] flex-1">
                        <h1 className="line-clamp-3 break-words font-bold text-default text-xl leading-tight md:text-2xl">
                            {title}
                        </h1>
                        {sub && (
                            <div className="mt-0.5 line-clamp-2 text-muted text-xs leading-snug md:text-[13.5px]">
                                {sub}
                            </div>
                        )}
                    </div>
                ) : (
                    <h1 className="sr-only">{title}</h1>
                )}
                {hasButtons && (
                    <div
                        className={`flex flex-wrap items-center gap-2 ${compact ? "ml-auto shrink-0" : "min-w-0 flex-1"}`}
                        data-ph-actions={compact ? "icons" : "slim"}
                        ref={actionsRef}
                    >
                        {actions}
                        {more && <V2MoreMenu items={more} />}
                    </div>
                )}
            </div>
        );
    }
    return (
        <div className="v2-detail-head">
            <div className="v2-detail-id">
                <h1 className="v2-detail-title">{title}</h1>
                {sub && <div className="mt-1.5 text-[13.5px] text-muted">{sub}</div>}
            </div>
            {(actions || (more && more.length > 0)) && (
                <div className="v2-detail-actions">
                    {actions}
                    {more && <V2MoreMenu items={more} />}
                </div>
            )}
        </div>
    );
}

/** A small two-or-three-way switch (Everything / Shows / Movies, Sent to you / You sent). */
export function MeSeg<T extends string>({
    value,
    onChange,
    options,
}: {
    value: T;
    onChange: (v: T) => void;
    options: { key: T; label: ReactNode }[];
}) {
    return (
        <div
            className="flex w-fit max-w-full rounded-xl p-1"
            role="tablist"
            style={{
                background: "var(--color-surface)",
                border: "1px solid var(--color-surface-border)",
            }}
        >
            {options.map((o) => (
                <button
                    aria-selected={value === o.key}
                    className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 font-medium text-[13px] transition-colors ${value === o.key ? "seg-on" : "seg-off"}`}
                    key={o.key}
                    onClick={() => onChange(o.key)}
                    role="tab"
                    type="button"
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

/** The columns poster tiles sit in: three on a phone, up to thirteen on the widest screens. */
export const POSTER_GRID =
    "grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 min-[1700px]:grid-cols-9 min-[2300px]:grid-cols-11 min-[3000px]:grid-cols-13 gap-3";

/** One poster with its title and a line under it; a bar along the foot shows how far in. */
export function MePoster({
    poster,
    titleId,
    name,
    type,
    line,
    progress,
    selected,
    selecting,
    href,
    onSelect,
    badge,
}: {
    poster?: string | null;
    /** The title's id: with an IMDb id, a missing or broken poster falls back to the one looked up by that id. */
    titleId?: string | null;
    name: string;
    type?: string;
    line?: ReactNode;
    /** 0-100; no bar when empty. */
    progress?: number;
    selected?: boolean;
    /** Selecting: a click ticks it instead of opening it. */
    selecting?: boolean;
    /** Where a click opens it, when not selecting. */
    href?: string | null;
    onSelect?: () => void;
    badge?: ReactNode;
}) {
    const imdb = /^tt\d+/.exec(titleId || "")?.[0];
    const { url: art0, onError } = useArtworkFallback([
        poster,
        imdb ? `https://images.metahub.space/poster/medium/${imdb}/img` : null,
    ]);
    const art = (
        <span
            className="relative block aspect-[2/3] overflow-hidden rounded-[10px]"
            style={{
                background: "var(--color-surface-elevated)",
                outline: selected ? "2px solid var(--color-primary)" : undefined,
                outlineOffset: selected ? 2 : undefined,
            }}
        >
            {art0 ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    alt=""
                    className="h-full w-full object-cover"
                    height={300}
                    onErrorCapture={onError}
                    src={art0}
                    width={200}
                />
            ) : (
                <span className="flex h-full w-full items-center justify-center">
                    {type === "movie" ? (
                        <FilmIcon className="h-9 w-9 text-subtle" />
                    ) : (
                        <TvIcon className="h-9 w-9 text-subtle" />
                    )}
                </span>
            )}
            {progress != null && progress > 0 && (
                <span
                    className="absolute right-0 bottom-0 left-0 h-[5px]"
                    style={{ background: "rgba(0,0,0,.5)" }}
                >
                    <span
                        className="block h-full"
                        style={{
                            background: "var(--color-primary)",
                            width: `${Math.min(100, progress)}%`,
                        }}
                    />
                </span>
            )}
            {badge && <span className="absolute top-1.5 left-1.5">{badge}</span>}
            {selected && (
                <span
                    className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full"
                    style={{ background: "var(--color-primary)" }}
                >
                    <CheckIcon className="h-4 w-4 text-white" />
                </span>
            )}
        </span>
    );
    const body = (
        <>
            {art}
            <span className="mt-1.5 line-clamp-3 block break-words font-semibold text-[13px] text-default leading-tight">
                {name}
            </span>
            {line && <span className="mt-0.5 block truncate text-[12px] text-muted">{line}</span>}
        </>
    );
    if (selecting) {
        return (
            <button
                aria-pressed={!!selected}
                className="block min-w-0 text-left"
                onClick={onSelect}
                type="button"
            >
                {body}
            </button>
        );
    }
    return href ? (
        <a className="block min-w-0" href={href} title="Open in your app">
            {body}
        </a>
    ) : (
        <div className="min-w-0">{body}</div>
    );
}

/** Rows in one box: the setting, one line on what it does, and its control on the right. */
export function MeRows({ children }: { children: ReactNode }) {
    return (
        <div className="v2-box" style={{ padding: "2px 18px" }}>
            {children}
        </div>
    );
}

export function MeRow({
    title,
    line,
    children,
    stack,
}: {
    title: ReactNode;
    line?: ReactNode;
    children?: ReactNode;
    /** The control goes under the words (a long field). */
    stack?: boolean;
}) {
    return (
        <div
            className={`flex gap-x-4 gap-y-2.5 border-t py-3 first:border-t-0 ${stack ? "flex-col" : "flex-wrap items-center"}`}
            style={{ borderColor: "var(--color-surface-border)" }}
        >
            <div className="min-w-[180px] flex-1">
                <div className="font-semibold text-[14.5px] text-default">{title}</div>
                {line && <div className="mt-0.5 text-[12.5px] text-muted">{line}</div>}
            </div>
            {children != null && (
                <div
                    className={`flex flex-wrap items-center gap-2 ${stack ? "" : "min-w-0 max-w-full"}`}
                >
                    {children}
                </div>
            )}
        </div>
    );
}

/**
 * A "Filters" button that opens a small menu of choices under it (one group,
 * one pick). The button shows how many filters are on; "Clear filters" resets.
 */
export function FiltersMenu({
    title,
    options,
    value,
    onChange,
    all,
}: {
    /** The group's small heading, e.g. "From". */
    title: string;
    options: { key: string; label: string }[];
    value: string;
    onChange: (v: string) => void;
    /** The key meaning no filter. */
    all: string;
}) {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const count = value === all ? 0 : 1;
    const place = () => {
        const r = btnRef.current?.getBoundingClientRect();
        if (!r) {
            return null;
        }
        const width = 250;
        return {
            left: Math.round(Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8)),
            top: Math.round(r.bottom + 6),
        };
    };
    useLayoutEffect(() => {
        if (!open) {
            return;
        }
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPos(place());
    }, [open]);
    useEffect(() => {
        if (!open) {
            return;
        }
        const close = () => setOpen(false);
        const onDown = (e: PointerEvent) => {
            const t = e.target as Node;
            if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) {
                return;
            }
            close();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                close();
                btnRef.current?.focus();
            }
        };
        const follow = () => {
            const r = btnRef.current?.getBoundingClientRect();
            if (!r || r.bottom < 0 || r.top > window.innerHeight) {
                close();
                return;
            }
            setPos(place());
        };
        document.addEventListener("pointerdown", onDown);
        window.addEventListener("keydown", onKey);
        window.addEventListener("scroll", follow, { passive: true });
        window.addEventListener("resize", close);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("scroll", follow);
            window.removeEventListener("resize", close);
        };
    }, [open]);
    return (
        <>
            <button
                aria-expanded={open}
                aria-haspopup="menu"
                aria-pressed={count > 0}
                className="v2-btn shrink-0"
                onClick={() => setOpen((v) => !v)}
                ref={btnRef}
                style={count > 0 ? { borderColor: "var(--color-primary)" } : undefined}
                type="button"
            >
                <FunnelIcon className="h-4 w-4" />
                Filters
                {count > 0 && (
                    <span
                        className="v2-chip"
                        style={{
                            background: "var(--color-primary)",
                            borderColor: "transparent",
                            color: "#fff",
                            marginLeft: 2,
                            padding: "0 7px",
                        }}
                    >
                        {count}
                    </span>
                )}
            </button>
            {open &&
                pos &&
                createPortal(
                    <div
                        className="arrange-menu"
                        ref={menuRef}
                        role="menu"
                        style={{
                            left: pos.left,
                            position: "fixed",
                            right: "auto",
                            top: pos.top,
                            width: 250,
                            zIndex: 60,
                        }}
                    >
                        <div
                            className="text-muted"
                            style={{
                                fontSize: 11.5,
                                letterSpacing: ".04em",
                                padding: "6px 12px 2px",
                                textTransform: "uppercase",
                            }}
                        >
                            {title}
                        </div>
                        {options.map((o) => (
                            <button
                                aria-checked={value === o.key}
                                className={`arrange-menu-item ${value === o.key ? "font-semibold" : ""}`}
                                key={o.key}
                                onClick={() => {
                                    onChange(o.key);
                                    setOpen(false);
                                }}
                                role="menuitemradio"
                                style={{ justifyContent: "space-between" }}
                                type="button"
                            >
                                {o.label}
                                {value === o.key && (
                                    <CheckIcon
                                        className="h-4 w-4"
                                        style={{ color: "var(--color-primary)" }}
                                    />
                                )}
                            </button>
                        ))}
                        {count > 0 && (
                            <>
                                <div
                                    style={{
                                        background: "var(--color-surface-border)",
                                        height: 1,
                                        margin: "6px 0",
                                    }}
                                />
                                <button
                                    className="arrange-menu-item text-muted"
                                    onClick={() => {
                                        onChange(all);
                                        setOpen(false);
                                    }}
                                    role="menuitem"
                                    type="button"
                                >
                                    Clear filters
                                </button>
                            </>
                        )}
                    </div>,
                    document.body
                )}
        </>
    );
}
