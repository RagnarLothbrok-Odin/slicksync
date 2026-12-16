"use client";

// Shared pieces of the v2 page design (Themes → Page design → v2): one status
// in plain words with its dot, the section heading, and the card and row
// shells every v2 page builds from. V2Item is the one shell every list card
// and row goes through: it opens the thing, carries the ⋯ menu (also opened by
// a long press or a right click), the select circle, and drag to sort.

import { useDndMonitor } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
    CheckCircleIcon,
    CheckIcon,
    ChevronLeftIcon,
    EllipsisHorizontalIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import {
    type CSSProperties,
    createContext,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import { StretchHandle } from "@/components/ui/Arrange";
import { SelectionCheckbox } from "@/components/ui/SelectionCheckbox";
import { WorkLine } from "@/components/ui/WorkLine";
import type { PageArrange } from "@/lib/arrange";
import { useListEffect } from "@/lib/effects";
import { useLongPress } from "@/lib/hooks/useLongPress";

export type V2Tone = "live" | "ok" | "good" | "warn" | "bad" | "off";

const TONE: Record<V2Tone, { dot: string; text: string }> = {
    bad: { dot: "var(--color-error, #ef4444)", text: "var(--color-error, #ef4444)" },
    // Synced: a green dot, quiet words - as on the classic pages.
    good: { dot: "var(--color-success, #22c55e)", text: "var(--color-text-muted)" },
    live: { dot: "var(--color-success, #22c55e)", text: "var(--color-success, #22c55e)" },
    off: { dot: "#9ca3af", text: "var(--color-text-muted)" },
    ok: { dot: "#60a5fa", text: "var(--color-text-muted)" },
    warn: { dot: "var(--color-warning, #f59e0b)", text: "var(--color-warning, #f59e0b)" },
};

/** One status, in words, with a coloured dot. */
export function V2Status({ tone, children }: { tone: V2Tone; children: ReactNode }) {
    const t = TONE[tone];
    // The moment a sync lands (Effects → Sync result): the words leave
    // "Syncing…" for the answer - one ring from the dot when it is good, one
    // nudge when it is not. Any other change of words is drawn plainly.
    const words = typeof children === "string" ? children : null;
    const [seen, setSeen] = useState(words);
    const [landed, setLanded] = useState<"ring" | "nudge" | "word" | null>(null);
    if (seen !== words) {
        setSeen(words);
        setLanded(
            seen?.startsWith("Syncing") && words
                ? tone === "good"
                    ? "ring"
                    : tone === "bad" || tone === "warn"
                      ? "nudge"
                      : "word"
                : null
        );
    }
    return (
        <span
            className={`v2-status${landed === "nudge" ? "fx-nudge" : ""}`}
            style={{ color: t.text }}
        >
            <span
                className={`v2-dot${tone === "live" ? "v2-dot-live" : ""}${landed === "ring" ? "fx-ring" : ""}`}
                style={{ background: t.dot }}
            />
            {landed ? <span className="fx-word">{children}</span> : children}
        </span>
    );
}

/** A provider name as a small outlined pill. */
export function V2AppPill({ label, color }: { label: string; color: string }) {
    return (
        <span
            className="v2-chip"
            style={{ borderColor: `color-mix(in srgb, ${color} 35%, transparent)`, color }}
        >
            {label}
        </span>
    );
}

/** A card in a v2 grid. The whole card opens the thing; `action` is its one button. */
export function V2Card({
    children,
    footer,
    action,
    className = "",
    style,
}: {
    children: ReactNode;
    footer?: ReactNode;
    action?: ReactNode;
    className?: string;
    style?: React.CSSProperties;
}) {
    return (
        <div className={`v2-card ${className}`} style={style}>
            {children}
            {(footer !== undefined || action) && (
                <div className="v2-card-foot">
                    <span className="min-w-0 flex-1 text-[13px] text-muted">
                        {footer ?? "Tap to open"}
                    </span>
                    {action}
                </div>
            )}
        </div>
    );
}

/** The grid v2 cards sit in: one column on a phone, more as the screen widens. */
export function V2Grid({
    children,
    max,
    stretch,
}: {
    children: ReactNode;
    max?: 3;
    /** The page's arrange and this grid's key: the cards can be stretched to size while arranging. */
    stretch?: { arrange: PageArrange; id: string; label?: string };
}) {
    const box = useRef<HTMLDivElement>(null);
    useListEffect(box);
    return (
        <div
            className={max === 3 ? "v2-grid v2-grid-3" : "v2-grid"}
            ref={box}
            {...(stretch ? stretch.arrange.cardAttrs(stretch.id) : {})}
        >
            {children}
            {stretch && (
                <StretchHandle arrange={stretch.arrange} id={stretch.id} label={stretch.label} />
            )}
        </div>
    );
}

/** The list v2 rows sit in. */
export function V2List({ children }: { children: ReactNode }) {
    const box = useRef<HTMLDivElement>(null);
    useListEffect(box);
    return (
        <div className="v2-list" ref={box}>
            {children}
        </div>
    );
}

/** The small v2 button (Sync, Fix sign-in, Open...). */
export function V2Button({
    children,
    onClick,
    primary,
    disabled,
    icon,
    label,
}: {
    children: ReactNode;
    /** Gets the press, for a handler that opens something under the button. */
    onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    primary?: boolean;
    disabled?: boolean;
    icon?: ReactNode;
    label?: string;
}) {
    return (
        <button
            aria-label={label}
            className={primary ? "v2-btn v2-btn-main" : "v2-btn"}
            disabled={disabled}
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onClick?.(e);
            }}
            type="button"
        >
            {icon}
            {children}
        </button>
    );
}

// ---------------------------------------------------------------- ⋯ menu ----

export interface V2CardMenuItem {
    /** A tick after the label. */
    checked?: boolean;
    danger?: boolean;
    disabled?: boolean;
    /** A line above this item. */
    divider?: boolean;
    /** A coloured dot in place of the icon. */
    dot?: string;
    icon?: ReactNode;
    /** A row that becomes a text field when tapped ("New tag…"). */
    input?: { placeholder: string; onSubmit: (text: string) => void };
    label: string;
    onClick?: () => void;
    /** A second list: beside the menu on a wide screen, in place of it (under a header) on a phone. */
    sub?: { title: string; items: V2CardMenuItem[] };
}

const MENU_W = 240;
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

function MenuRow({
    it,
    onPick,
    onOpenSub,
}: {
    it: V2CardMenuItem;
    onPick: (it: V2CardMenuItem) => void;
    onOpenSub: (it: V2CardMenuItem, el: HTMLElement) => void;
}) {
    const [typing, setTyping] = useState(false);
    const [text, setText] = useState("");
    const lead = it.dot ? (
        <span className="flex w-[18px] shrink-0 items-center justify-center">
            <span
                style={{
                    background: it.dot,
                    borderRadius: 99,
                    display: "inline-block",
                    height: 10,
                    width: 10,
                }}
            />
        </span>
    ) : (
        it.icon
    );
    const line = it.divider ? (
        <hr
            className="border-0"
            style={{ background: "var(--color-surface-border)", height: 1, margin: "5px 4px" }}
        />
    ) : null;
    if (it.input && typing) {
        const submit = () => {
            const v = text.trim();
            if (v) {
                onPick({ label: it.label, onClick: () => it.input?.onSubmit(v) });
            }
        };
        return (
            <>
                {line}
                <div className="flex items-center gap-1.5 px-2 py-1">
                    <input
                        aria-label={it.input.placeholder}
                        autoFocus
                        className="input-base min-w-0 flex-1 px-2.5 py-1.5 text-sm"
                        maxLength={40}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") {
                                submit();
                            }
                            if (e.key === "Escape") {
                                setTyping(false);
                            }
                        }}
                        placeholder={it.input.placeholder}
                        value={text}
                    />
                    <button
                        aria-label="Save"
                        className="arrange-icon"
                        onClick={submit}
                        type="button"
                    >
                        <CheckIcon className="h-4 w-4" />
                    </button>
                </div>
            </>
        );
    }
    return (
        <>
            {line}
            <button
                className="arrange-menu-item"
                disabled={it.disabled}
                onClick={(e) => {
                    if (it.input) {
                        setTyping(true);
                        return;
                    }
                    if (it.sub) {
                        onOpenSub(it, e.currentTarget);
                        return;
                    }
                    onPick(it);
                }}
                role="menuitem"
                style={it.danger ? { color: "var(--color-error, #ef4444)" } : undefined}
                type="button"
            >
                {lead}
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                {it.checked && (
                    <CheckIcon
                        className="h-4 w-4 shrink-0"
                        style={{ color: "var(--color-primary)" }}
                    />
                )}
                {it.sub && <span className="shrink-0 opacity-70">›</span>}
            </button>
        </>
    );
}

function Panel({
    innerRef,
    pos,
    label,
    children,
}: {
    innerRef: React.RefObject<HTMLDivElement | null>;
    pos: { top: number; left: number } | null;
    label?: string;
    children: ReactNode;
}) {
    return (
        <div
            aria-label={label}
            className="arrange-menu"
            onClick={stop}
            onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
            }}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.stopPropagation();
                }
            }}
            onMouseDown={stop}
            onPointerDown={stop}
            onTouchMove={stop}
            onTouchStart={stop}
            ref={innerRef}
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
            {children}
        </div>
    );
}

/** The menu itself, drawn over the page: from the ⋯ button, or at a pressed point. */
function V2Menu({
    items,
    at,
    anchorEl,
    onClose,
}: {
    items: V2CardMenuItem[];
    at: { x: number; y: number } | null;
    anchorEl: HTMLElement | null;
    onClose: () => void;
}) {
    const [sub, setSub] = useState<{ it: V2CardMenuItem; rect: DOMRect } | null>(null);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
    const [subPos, setSubPos] = useState<{ top: number; left: number } | null>(null);
    const ref = useRef<HTMLDivElement>(null);
    const subRef = useRef<HTMLDivElement>(null);
    const wide = typeof window !== "undefined" && window.innerWidth >= 600;
    const phoneSub = !wide && sub;

    useLayoutEffect(() => {
        const h = ref.current?.offsetHeight || 260;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (anchorEl) {
            const r = anchorEl.getBoundingClientRect();
            const below = r.bottom + 6 + h <= vh - 8;
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setPos({
                left: Math.round(Math.min(Math.max(8, r.right - MENU_W), vw - MENU_W - 8)),
                top: Math.round(below ? r.bottom + 6 : Math.max(8, r.top - 6 - h)),
            });
        } else if (at) {
            setPos({
                left: Math.round(Math.min(Math.max(8, at.x), vw - MENU_W - 8)),
                top: Math.round(Math.max(8, Math.min(at.y, vh - h - 8))),
            });
        }
    }, [anchorEl, at, phoneSub]);

    useLayoutEffect(() => {
        if (!(sub && wide && pos && ref.current)) {
            return;
        }
        const m = ref.current.getBoundingClientRect();
        const h = subRef.current?.offsetHeight || 200;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const right = m.right + 6 + MENU_W <= vw - 8;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSubPos({
            left: Math.round(right ? m.right + 6 : Math.max(8, m.left - 6 - MENU_W)),
            top: Math.round(Math.max(8, Math.min(sub.rect.top - 6, vh - h - 8))),
        });
    }, [sub, wide, pos]);

    useEffect(() => {
        const onDown = (e: PointerEvent) => {
            const t = e.target as Node;
            if (ref.current?.contains(t) || subRef.current?.contains(t) || anchorEl?.contains(t)) {
                return;
            }
            onClose();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                onClose();
            }
        };
        const follow = () => {
            if (!anchorEl) {
                return;
            }
            const r = anchorEl.getBoundingClientRect();
            if (r.bottom < 0 || r.top > window.innerHeight) {
                onClose();
            }
        };
        document.addEventListener("pointerdown", onDown);
        window.addEventListener("keydown", onKey);
        window.addEventListener("scroll", follow, { passive: true });
        window.addEventListener("resize", onClose);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("scroll", follow);
            window.removeEventListener("resize", onClose);
        };
    }, [anchorEl, onClose]);

    const pick = (it: V2CardMenuItem) => {
        onClose();
        it.onClick?.();
    };
    const openSub = (it: V2CardMenuItem, el: HTMLElement) =>
        setSub({ it, rect: el.getBoundingClientRect() });
    const list = (its: V2CardMenuItem[]) =>
        its.map((it, i) => (
            <MenuRow it={it} key={`${it.label}-${i}`} onOpenSub={openSub} onPick={pick} />
        ));

    const main =
        phoneSub && sub?.it.sub ? (
            <Panel innerRef={ref} label={sub.it.sub.title} pos={pos}>
                <button
                    aria-label={`Back from ${sub.it.sub.title}`}
                    className="arrange-menu-item"
                    onClick={() => setSub(null)}
                    role="menuitem"
                    type="button"
                >
                    <ChevronLeftIcon className="h-4 w-4 shrink-0" />
                    <b className="min-w-0 flex-1 truncate">{sub.it.sub.title}</b>
                </button>
                <hr
                    className="border-0"
                    style={{
                        background: "var(--color-surface-border)",
                        height: 1,
                        margin: "5px 4px",
                    }}
                />
                {list(sub.it.sub.items)}
            </Panel>
        ) : (
            <Panel innerRef={ref} pos={pos}>
                {list(items)}
            </Panel>
        );
    return createPortal(
        <>
            {main}
            {wide && sub?.it.sub && (
                <Panel innerRef={subRef} label={sub.it.sub.title} pos={subPos}>
                    {list(sub.it.sub.items)}
                </Panel>
            )}
        </>,
        document.body
    );
}

interface MenuState {
    anchor: HTMLElement | null;
    at: { x: number; y: number } | null;
}

// ------------------------------------------------------------ V2Item ----

interface ItemCtx {
    grip: Record<string, unknown> | null;
}
const V2ItemContext = createContext<ItemCtx>({ grip: null });

/** The ⠿ handle that moves a card or row; put it beside pin and eye while arranging. */
export function V2Grip({ label = "Drag to move" }: { label?: string }) {
    const { grip } = useContext(V2ItemContext);
    if (!grip) {
        return null;
    }
    const g = grip as { onTouchStart?: (e: React.TouchEvent) => void };
    return (
        <button
            aria-label={label}
            className="arrange-icon"
            style={{
                color: "var(--color-primary)",
                cursor: "grab",
                fontSize: 17,
                lineHeight: 1,
                touchAction: "none",
            }}
            title="Drag to move"
            type="button"
            {...grip}
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
            }}
            onTouchStart={(e) => {
                g.onTouchStart?.(e);
                e.stopPropagation();
            }}
        >
            ⠿
        </button>
    );
}

export interface V2ItemProps {
    /** Arranging shows the grip and hides the ⋯. */
    arranging?: boolean;
    /** The card's own work in progress (a rename): no navigating, no menu, no drag. */
    busy?: boolean;
    children: ReactNode;
    /** Extra class on the card link or the row. */
    className?: string;
    href: string;
    /** The ⋯ menu; none means no ⋯ and no long press. */
    items?: V2CardMenuItem[];
    menuLabel?: string;
    /** Opens something on this page instead of following href (the Vault's editor); Enter on the card does it too. */
    onOpen?: () => void;
    /** The click comes along, so Shift-click can pick a range. */
    onToggle?: (e?: { shiftKey?: boolean }) => void;
    /** The card's id while picking, for Shift-click to read the page's order. */
    pickId?: string;
    selected?: boolean;
    /** Select mode: the circle takes the ⋯ place and a tap picks instead of opening. */
    selecting?: boolean;
    /** Extra data for dnd-kit (a label for the layout's drag pill, say). */
    sortData?: Record<string, unknown>;
    /** Makes the card draggable (the id dnd-kit knows it by). */
    sortId?: string;
    /** A grid card (wraps the card) or a list row (is the row). */
    view: "card" | "row";
    /** The card's own work in progress shows as the working line along its top (a sync, a check). */
    working?: boolean;
}

function ItemInner(p: V2ItemProps & { sort?: ReturnType<typeof useSortable> }) {
    const {
        href,
        view,
        items,
        menuLabel = "More",
        selecting,
        selected,
        onToggle,
        busy,
        arranging,
        working,
        className = "",
        sort,
    } = p;
    const [menu, setMenu] = useState<MenuState | null>(null);
    const btnRef = useRef<HTMLButtonElement | null>(null);
    const suppress = useRef(false);
    const hasMenu = !!items && items.length > 0 && !selecting && !arranging && !busy;
    const closeMenu = useCallback(() => setMenu(null), []);
    const openAt = useCallback(
        (x: number, y: number) => {
            if (!hasMenu) {
                return;
            }
            suppress.current = true;
            window.setTimeout(() => {
                suppress.current = false;
            }, 700);
            setMenu({ anchor: null, at: { x, y } });
        },
        [hasMenu]
    );
    const longPress = useLongPress({
        delay: 500,
        onLongPress: (_e, x, y) => {
            openAt(x, y);
        },
    });

    // The same menu opens on a right click.
    const onContextMenu = (e: React.MouseEvent) => {
        if (!hasMenu) {
            return;
        }
        e.preventDefault();
        openAt(e.clientX, e.clientY);
    };
    const onClick = (e: React.MouseEvent) => {
        const t = e.target as HTMLElement;
        if (t.closest("input, textarea")) {
            e.preventDefault();
            return;
        }
        if (suppress.current) {
            e.preventDefault();
            return;
        }
        if (selecting) {
            e.preventDefault();
            onToggle?.(e);
            return;
        }
        if (p.onOpen && !arranging && !busy) {
            e.preventDefault();
            p.onOpen();
        }
    };

    const grip =
        sort && !selecting
            ? ({ ...sort.attributes, ...sort.listeners } as Record<string, unknown>)
            : null;
    // The whole card drags with a mouse; a finger drags by the grip (a hold on
    // the card opens the menu instead).
    const mouseDown =
        sort && !selecting && !busy
            ? (e: React.PointerEvent) => {
                  if (e.pointerType !== "mouse") {
                      return;
                  }
                  (
                      sort.listeners as
                          | { onPointerDown?: (ev: React.PointerEvent) => void }
                          | undefined
                  )?.onPointerDown?.(e);
              }
            : undefined;

    const menuButton = selecting ? (
        <span className="shrink-0">
            <SelectionCheckbox checked={!!selected} onChange={onToggle} pickId={p.pickId} />
        </span>
    ) : hasMenu ? (
        <button
            aria-expanded={!!menu}
            aria-haspopup="menu"
            aria-label={menuLabel}
            className="v2-btn"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setMenu((m) => (m ? null : { anchor: btnRef.current, at: null }));
            }}
            onPointerDown={(e) => e.stopPropagation()}
            ref={btnRef}
            style={{ padding: "7px 10px" }}
            title={menuLabel}
            type="button"
        >
            <EllipsisHorizontalIcon className="h-5 w-5" />
        </button>
    ) : null;

    const nativeDrag = (e: React.DragEvent) => e.preventDefault();
    const linkProps = {
        draggable: false,
        href,
        onClick,
        onContextMenu,
        onDragStart: nativeDrag,
        style: { WebkitTouchCallout: "none" } as CSSProperties,
        ...(hasMenu ? longPress : {}),
    };
    const menuNode =
        menu && items && typeof document !== "undefined" ? (
            <V2Menu anchorEl={menu.anchor} at={menu.at} items={items} onClose={closeMenu} />
        ) : null;

    const dragStyle: CSSProperties = sort
        ? {
              isolation: "isolate",
              transform: CSS.Translate.toString(sort.transform),
              transition: sort.isDragging ? "none" : sort.transition,
              zIndex: sort.isDragging ? 100 : undefined,
          }
        : {};

    if (view === "row") {
        return (
            <V2ItemContext.Provider value={{ grip }}>
                <Link
                    {...linkProps}
                    className={`v2-row ${className}`}
                    data-v2-item=""
                    onPointerDown={mouseDown}
                    ref={sort?.setNodeRef as React.Ref<HTMLAnchorElement> | undefined}
                    style={{
                        ...linkProps.style,
                        position: "relative",
                        ...dragStyle,
                        ...(selected ? { background: "var(--color-primary-muted)" } : {}),
                        ...(sort?.isDragging
                            ? {
                                  background: "var(--color-surface)",
                                  boxShadow: "0 0 0 2px var(--color-primary)",
                              }
                            : {}),
                    }}
                >
                    {p.children}
                    <WorkLine on={!!working} />
                    {menuButton}
                    {menuNode}
                </Link>
            </V2ItemContext.Provider>
        );
    }
    return (
        <V2ItemContext.Provider value={{ grip }}>
            <div
                className={`relative h-full ${menuButton ? "[&_.v2-card>:first-child]:pr-[46px]" : ""}`}
                data-v2-item=""
                onPointerDown={mouseDown}
                ref={sort?.setNodeRef}
                style={{
                    ...dragStyle,
                    borderRadius: 18,
                    ...(selected
                        ? {
                              outline:
                                  "2px solid color-mix(in srgb, var(--color-primary) 55%, transparent)",
                          }
                        : {}),
                    ...(sort?.isDragging
                        ? {
                              boxShadow:
                                  "0 22px 44px -12px rgba(0,0,0,0.7), 0 0 0 2px var(--color-primary)",
                          }
                        : {}),
                }}
            >
                <Link {...linkProps} className={`v2-link h-full ${className}`}>
                    {p.children}
                </Link>
                <WorkLine on={!!working} />
                {/* While picking, the tick box sits above the card: on phones the card
            is layered over this corner for swiping (.swipe-wrap). */}
                {menuButton && (
                    <div
                        className="absolute"
                        style={{ right: 10, top: 12, ...(selecting ? { zIndex: 2 } : {}) }}
                    >
                        {menuButton}
                    </div>
                )}
                {menuNode}
            </div>
        </V2ItemContext.Provider>
    );
}

function SortableItem(p: V2ItemProps & { sortId: string }) {
    const sort = useSortable({ data: p.sortData, id: p.sortId });
    return <ItemInner {...p} sort={sort} />;
}

/** A list card or row: opens the thing, ⋯ menu, long press, select, drag to sort. */
export function V2Item(p: V2ItemProps) {
    return p.sortId ? <SortableItem {...p} sortId={p.sortId} /> : <ItemInner {...p} />;
}

// ----------------------------------------------------------- small bits ----

/** The Select / Done button beside Arrange. */
export function V2SelectButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
    return (
        <button
            aria-pressed={on}
            className={`arrange-btn${on ? "arrange-btn-on" : ""}`}
            onClick={onToggle}
            title="Pick several to act on together"
            type="button"
        >
            <CheckCircleIcon className="h-4 w-4" />
            {on ? "Done" : "Select"}
        </button>
    );
}

/** A name that has turned into a field, with a tick and a cross. */
export function V2NameField({
    value,
    onSave,
    onCancel,
    label = "Name",
    size = 17,
}: {
    value: string;
    onSave: (name: string) => void;
    onCancel: () => void;
    label?: string;
    size?: number;
}) {
    const [text, setText] = useState(value);
    const done = () => {
        const v = text.trim();
        if (v && v !== value) {
            onSave(v);
        } else {
            onCancel();
        }
    };
    return (
        <span
            className="flex min-w-0 items-center gap-1.5"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
            }}
            onPointerDown={stop}
            role="none"
        >
            <input
                aria-label={label}
                autoFocus
                className="input-base min-w-0 flex-1 px-2.5 py-1 font-semibold"
                maxLength={120}
                onChange={(e) => setText(e.target.value)}
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") {
                        e.preventDefault();
                        done();
                    }
                    if (e.key === "Escape") {
                        onCancel();
                    }
                }}
                style={{ fontSize: size }}
                value={text}
            />
            <button
                aria-label="Save the name"
                className="arrange-icon"
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    done();
                }}
                title="Save"
                type="button"
            >
                <CheckIcon className="h-4 w-4" />
            </button>
            <button
                aria-label="Cancel"
                className="arrange-icon"
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onCancel();
                }}
                title="Cancel"
                type="button"
            >
                <XMarkIcon className="h-4 w-4" />
            </button>
        </span>
    );
}

/** A small pill that follows the pointer while something is dragged ("Drop to label it Testing"). */
export function V2DragHint({
    hint,
}: {
    hint: (activeId: string, overId: string | null) => string | null;
}) {
    const [state, setState] = useState<{ text: string; x: number; y: number } | null>(null);
    const origin = useRef<{ x: number; y: number } | null>(null);
    const activeId = useRef<string | null>(null);
    const last = useRef<{ over: string | null; dx: number; dy: number }>({
        dx: 0,
        dy: 0,
        over: null,
    });
    const refresh = () => {
        if (!(origin.current && activeId.current)) {
            return;
        }
        const text = hint(activeId.current, last.current.over);
        setState(
            text
                ? {
                      text,
                      x: origin.current.x + last.current.dx,
                      y: origin.current.y + last.current.dy,
                  }
                : null
        );
    };
    const reset = () => {
        setState(null);
        activeId.current = null;
        last.current = { dx: 0, dy: 0, over: null };
    };
    useDndMonitor({
        onDragCancel: reset,
        onDragEnd: reset,
        onDragMove: ({ over, delta }) => {
            last.current = { dx: delta.x, dy: delta.y, over: over ? String(over.id) : null };
            refresh();
        },
        onDragOver: ({ over }) => {
            last.current = { ...last.current, over: over ? String(over.id) : null };
            refresh();
        },
        onDragStart: ({ active, activatorEvent }) => {
            activeId.current = String(active.id);
            const e = activatorEvent as Partial<PointerEvent> & {
                touches?: ArrayLike<{ clientX: number; clientY: number }>;
            };
            const t = e.touches?.[0];
            origin.current = { x: t?.clientX ?? e.clientX ?? 0, y: t?.clientY ?? e.clientY ?? 0 };
        },
    });
    if (!state || typeof document === "undefined") {
        return null;
    }
    return createPortal(
        <div
            role="status"
            style={{
                background: "var(--color-primary)",
                borderRadius: 9,
                color: "#fff",
                fontSize: 12.5,
                fontWeight: 600,
                left: Math.max(8, Math.min(state.x - 20, window.innerWidth - 230)),
                padding: "5px 10px",
                pointerEvents: "none",
                position: "fixed",
                top: Math.max(8, state.y - 46),
                whiteSpace: "nowrap",
                zIndex: 200,
            }}
        >
            {state.text}
        </div>,
        document.body
    );
}
