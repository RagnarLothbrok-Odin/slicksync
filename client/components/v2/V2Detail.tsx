"use client";

// The pieces every v2 detail page (a person, a group, an addon, an invite, a
// catalog) is built from: the header that says who or what it is with one
// status and the one obvious button (the rest in ⋯), the numbers strip, the
// tool tiles for things used now and then, and the box sections sit in.

import { EllipsisHorizontalIcon, EyeIcon } from "@heroicons/react/24/outline";
import { FocusContext, setFocus, useFocusable } from "@noriginmedia/norigin-spatial-navigation";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { AnchoredConfirm, type ConfirmAsk } from "@/components/ui/AnchoredConfirm";
import { StretchHandle } from "@/components/ui/Arrange";
import type { PageArrange } from "@/lib/arrange";
import { useIsTV } from "@/lib/hooks/useIsTV";

export interface V2MenuItem {
    /** Ask first: the menu turns into this question, under the same ⋯. */
    confirm?: ConfirmAsk;
    danger?: boolean;
    disabled?: boolean;
    icon?: ReactNode;
    label: string;
    onClick: () => void;
}

/** TV only: keeps the remote inside the open menu, starting on its first item. */
function TVMenuScope({ children }: { children: ReactNode }) {
    const { ref, focusKey, focusSelf } = useFocusable<object, HTMLDivElement>({
        isFocusBoundary: true,
        trackChildren: true,
    });
    useEffect(() => {
        const timers = [0, 60, 200].map((d) => setTimeout(() => focusSelf(), d));
        return () => timers.forEach(clearTimeout);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
        <FocusContext.Provider value={focusKey}>
            <div ref={ref}>{children}</div>
        </FocusContext.Provider>
    );
}

/** The ⋯ button and its menu, drawn over the page so nothing clips it. On a
 *  TV the ⋯ is its own remote stop and the menu items are too. */
export function V2MoreMenu({
    items,
    label = "More",
    icon,
    small,
    menuLabel,
    focusKey,
}: {
    items: V2MenuItem[];
    label?: string;
    /** Another icon on the button (a small ✕ that opens a menu). */
    icon?: ReactNode;
    /** A small, plain button for use inside a tile. */
    small?: boolean;
    /** A line of explanation above the items. */
    menuLabel?: string;
    /** TV: the ⋯'s remote stop, so something else can send the remote to it. */
    focusKey?: string;
}) {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
    const [asking, setAsking] = useState<V2MenuItem | null>(null);
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const isTV = useIsTV();
    const autoKey = `more-${useId()}`;
    const btnKey = focusKey || autoKey;
    // TV: once the menu closes, the remote goes back to the ⋯.
    const wasOpen = useRef(false);
    useEffect(() => {
        if (open) {
            wasOpen.current = true;
            return;
        }
        if (wasOpen.current && isTV && !asking) {
            setTimeout(() => {
                try {
                    setFocus(btnKey);
                } catch {
                    // The target may already be unmounted.
                }
            }, 0);
        }
        wasOpen.current = false;
    }, [open, isTV, asking, btnKey]);
    const backToButton = () => {
        if (isTV) {
            setTimeout(() => {
                try {
                    setFocus(btnKey);
                } catch {
                    // The target may already be unmounted.
                }
            }, 0);
        }
    };
    const pick = (it: V2MenuItem) => {
        setOpen(false);
        if (it.confirm) {
            setAsking(it);
        } else {
            it.onClick();
        }
    };
    useLayoutEffect(() => {
        if (!(open && btnRef.current)) {
            return;
        }
        const r = btnRef.current.getBoundingClientRect();
        const width = 240;
        const height = menuRef.current?.offsetHeight || 220;
        const below = r.bottom + 6 + height <= window.innerHeight - 8;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPos({
            left: Math.round(Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8)),
            top: Math.round(below ? r.bottom + 6 : Math.max(8, r.top - 6 - height)),
        });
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
                if (!isTV) {
                    btnRef.current?.focus();
                }
            }
        };
        document.addEventListener("pointerdown", onDown);
        window.addEventListener("keydown", onKey);
        // Scrolling moves the menu with its button (a tap often nudges the page);
        // it closes only once the button has left the screen.
        const follow = () => {
            const r = btnRef.current?.getBoundingClientRect();
            if (!r || r.bottom < 0 || r.top > window.innerHeight) {
                close();
                return;
            }
            const height = menuRef.current?.offsetHeight || 220;
            const below = r.bottom + 6 + height <= window.innerHeight - 8;
            setPos({
                left: Math.round(Math.min(Math.max(8, r.right - 240), window.innerWidth - 240 - 8)),
                top: Math.round(below ? r.bottom + 6 : Math.max(8, r.top - 6 - height)),
            });
        };
        window.addEventListener("scroll", follow, { passive: true });
        window.addEventListener("resize", close);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("scroll", follow);
            window.removeEventListener("resize", close);
        };
    }, [open, isTV]);
    if (items.length === 0) {
        return null;
    }
    return (
        <>
            {(() => {
                const toggle = () => {
                    setAsking(null);
                    setPos(null);
                    setOpen((v) => !v);
                };
                const btn = (
                    <button
                        aria-expanded={open}
                        aria-haspopup="menu"
                        aria-label={label}
                        className={small ? "arrange-icon arrange-icon-plain" : "v2-btn"}
                        onClick={toggle}
                        ref={btnRef}
                        style={small ? undefined : { padding: "7px 10px" }}
                        tabIndex={isTV ? -1 : undefined}
                        title={label}
                        type="button"
                    >
                        {icon ?? <EllipsisHorizontalIcon className="h-5 w-5" />}
                    </button>
                );
                return isTV ? (
                    <TVFocusable className="inline-block" focusKey={btnKey} onEnterPress={toggle}>
                        {btn}
                    </TVFocusable>
                ) : (
                    btn
                );
            })()}
            {open &&
                typeof document !== "undefined" &&
                createPortal(
                    <div
                        className="arrange-menu"
                        ref={menuRef}
                        role="menu"
                        style={{
                            left: pos?.left ?? -9999,
                            position: "fixed",
                            right: "auto",
                            top: pos?.top ?? -9999,
                            visibility: pos ? "visible" : "hidden",
                            zIndex: 60,
                        }}
                    >
                        {menuLabel && (
                            <div className="px-2.5 pt-1.5 pb-1 text-[12.5px] text-muted">
                                {menuLabel}
                            </div>
                        )}
                        {(() => {
                            const list = items.map((it) => {
                                const b = (
                                    <button
                                        className="arrange-menu-item"
                                        disabled={it.disabled}
                                        key={it.label}
                                        onClick={() => pick(it)}
                                        role="menuitem"
                                        style={
                                            it.danger
                                                ? { color: "var(--color-error, #ef4444)" }
                                                : undefined
                                        }
                                        tabIndex={isTV ? -1 : undefined}
                                        type="button"
                                    >
                                        {it.icon}
                                        {it.label}
                                    </button>
                                );
                                return isTV && !it.disabled ? (
                                    <TVFocusable
                                        key={it.label}
                                        menuRow
                                        onEnterPress={() => pick(it)}
                                    >
                                        {b}
                                    </TVFocusable>
                                ) : (
                                    b
                                );
                            });
                            return isTV ? <TVMenuScope>{list}</TVMenuScope> : list;
                        })()}
                    </div>,
                    document.body
                )}
            {asking?.confirm && (
                <AnchoredConfirm
                    anchorRef={btnRef}
                    ask={asking.confirm}
                    onConfirm={() => {
                        const it = asking;
                        setAsking(null);
                        backToButton();
                        it.onClick();
                    }}
                    onKeep={() => {
                        setAsking(null);
                        backToButton();
                    }}
                    open
                />
            )}
        </>
    );
}

/**
 * Who or what this page is about: its picture, its name (and a pill), one
 * status in words with a short line of facts, and the buttons - the obvious
 * one first, everything else in ⋯.
 */
export function V2DetailHead({
    lead,
    title,
    pill,
    status,
    facts,
    actions,
    more,
    below,
    style,
}: {
    lead: ReactNode;
    title: ReactNode;
    pill?: ReactNode;
    status?: ReactNode;
    facts?: ReactNode;
    actions?: ReactNode;
    more?: V2MenuItem[];
    /** Anything under the header, full width (a banner, a warning). */
    below?: ReactNode;
    /** A wash of colour behind the header. */
    style?: React.CSSProperties;
}) {
    return (
        <div
            className={style ? "v2-detail-head v2-detail-head-wash" : "v2-detail-head"}
            style={style}
        >
            <div className="v2-detail-lead">{lead}</div>
            <div className="v2-detail-id">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <h1 className="v2-detail-title">{title}</h1>
                    {pill}
                </div>
                {(status || facts) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1">
                        {status}
                        {facts && <span className="text-[13.5px] text-muted">{facts}</span>}
                    </div>
                )}
            </div>
            {(actions || (more && more.length > 0)) && (
                <div className="v2-detail-actions">
                    {actions}
                    {more && <V2MoreMenu items={more} />}
                </div>
            )}
            {below && <div className="basis-full">{below}</div>}
        </div>
    );
}

export interface V2NumberItem {
    key?: string;
    label: string;
    sub?: ReactNode /** What hiding it is saved under; the label when left out. */;
    value: ReactNode;
}

const numberKey = (scope: string, it: V2NumberItem) => `${scope}/${it.key ?? it.label}`;

/**
 * A row of numbers in one box: label, value, an optional small line under it.
 *
 * Given a page's `arrange`, each number can be hidden on its own: while
 * arranging every number has an eye, and a hidden number is left out (it
 * waits in the page's tray: pass v2HiddenNumbers(...) as the tray's `extra`).
 * `scope` keeps two strips on one page apart.
 */
export function V2Numbers({
    items,
    arrange,
    scope = "numbers",
}: {
    items: V2NumberItem[];
    arrange?: PageArrange;
    scope?: string;
}) {
    const visible = arrange
        ? items.filter((it) => !arrange.isItemHidden(numberKey(scope, it)))
        : items;
    if (visible.length === 0) {
        return arrange?.arranging ? (
            <div className="arrange-empty">
                Every number here is hidden. Tap one in the tray below to bring it back.
            </div>
        ) : null;
    }
    const arranging = !!arrange?.arranging;
    return (
        <div
            className={`v2-numbers${arranging ? "v2-numbers-arranging" : ""}`}
            style={{ ["--v2-n" as string]: visible.length }}
        >
            {visible.map((it) => (
                <div className="v2-numbers-cell min-w-0" key={it.label}>
                    <div className="text-[12.5px] text-muted">{it.label}</div>
                    <div className="v2-number">{it.value}</div>
                    {it.sub && <div className="truncate text-[12px] text-muted">{it.sub}</div>}
                    {arranging && arrange && (
                        <button
                            aria-label={`Hide ${it.label}`}
                            className="arrange-icon v2-numbers-eye"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                arrange.setItemHidden(numberKey(scope, it), true);
                            }}
                            title={`Hide ${it.label}`}
                            type="button"
                        >
                            <EyeIcon className="h-4 w-4" />
                        </button>
                    )}
                </div>
            ))}
        </div>
    );
}

/** The hidden numbers of a V2Numbers strip, as entries for HiddenTray's `extra`. */
export function v2HiddenNumbers(arrange: PageArrange, items: V2NumberItem[], scope = "numbers") {
    return items
        .filter((it) => arrange.isItemHidden(numberKey(scope, it)))
        .map((it) => ({
            id: numberKey(scope, it),
            label: it.label,
            show: () => arrange.setItemHidden(numberKey(scope, it), false),
        }));
}

/** A tile for a tool used now and then: icon, name, one line, and what happens on a click. */
export function V2ToolTile({
    icon,
    title,
    line,
    state,
    onClick,
    children,
}: {
    icon: ReactNode;
    title: string;
    line?: ReactNode;
    state?: ReactNode;
    onClick?: () => void;
    /** Rendered instead of a click target (a tool that needs its own controls). */
    children?: ReactNode;
}) {
    const body = (
        <>
            <span className="v2-tool-icon">{icon}</span>
            <span className="min-w-0 flex-1 text-left">
                <span className="block font-semibold text-[14.5px] text-default">{title}</span>
                {line && <span className="mt-0.5 block text-[12.5px] text-muted">{line}</span>}
                {children}
            </span>
            {state && <span className="shrink-0 text-[12.5px] text-muted">{state}</span>}
        </>
    );
    return onClick ? (
        <button className="v2-tool" onClick={onClick} type="button">
            {body}
        </button>
    ) : (
        <div className="v2-tool">{body}</div>
    );
}

/** A plain v2 box for a section's content. */
export function V2Box({
    children,
    className = "",
    pad = true,
}: {
    children: ReactNode;
    className?: string;
    pad?: boolean;
}) {
    return <div className={`v2-box${pad ? "v2-box-pad" : ""} ${className}`}>{children}</div>;
}

/** Tiles in columns: one on a phone, `wide` from tablets up (more on big screens). */
export function V2Tiles({
    children,
    wide = 2,
    stretch,
}: {
    children: ReactNode;
    wide?: 2 | 3 | 4;
    /** The page's arrange and this group's key: the tiles can be stretched to size while arranging. */
    stretch?: { arrange: PageArrange; id: string; label?: string };
}) {
    return (
        <div
            className={`v2-tiles v2-tiles-${wide}`}
            {...(stretch ? stretch.arrange.cardAttrs(stretch.id) : {})}
        >
            {children}
            {stretch && (
                <StretchHandle arrange={stretch.arrange} id={stretch.id} label={stretch.label} />
            )}
        </div>
    );
}
