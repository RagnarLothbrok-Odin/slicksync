"use client";

// "More" at the end of the top bar: the pages someone hid from their menu
// (Themes → Layout → Arrange the menu). Opens below the pill, outside the
// nav row's scroll box so it isn't clipped.

import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MenuItem } from "@/lib/adminMenu";

export function NavMoreMenu({
    items,
    isActive,
    onNavigate,
    compact,
    tight,
}: {
    items: MenuItem[];
    isActive: (href: string) => boolean;
    onNavigate?: () => void;
    compact?: boolean;
    /** The one-row bar's narrower pills. */
    tight?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const anyActive = items.some((i) => isActive(i.href));

    useLayoutEffect(() => {
        if (!(open && btnRef.current)) {
            return;
        }
        const r = btnRef.current.getBoundingClientRect();
        const width = 220;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPos({
            left: Math.round(Math.min(Math.max(8, r.left), window.innerWidth - width - 8)),
            top: Math.round(r.bottom + 6),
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
                btnRef.current?.focus();
            }
        };
        document.addEventListener("pointerdown", onDown);
        window.addEventListener("keydown", onKey);
        // Scrolling moves the menu with its button; it closes only once the
        // button has left the screen.
        const follow = () => {
            const r = btnRef.current?.getBoundingClientRect();
            if (!r || r.bottom < 0 || r.top > window.innerHeight) {
                close();
                return;
            }
            setPos({
                left: Math.round(Math.min(Math.max(8, r.left), window.innerWidth - 220 - 8)),
                top: Math.round(r.bottom + 6),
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
    }, [open]);

    if (items.length === 0) {
        return null;
    }
    return (
        <>
            <button
                aria-expanded={open}
                aria-haspopup="menu"
                className={`${compact ? "nav-item-hover-pill flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 font-semibold text-xs" : `nav-item-hover-pill flex items-center gap-1.5 font-semibold text-sm ${tight ? "px-3" : "px-4"} whitespace-nowrap rounded-full py-2`} ${anyActive ? "nebula-link-on" : "text-muted"}`}
                onClick={() => setOpen((v) => !v)}
                ref={btnRef}
                type="button"
            >
                <EllipsisHorizontalIcon className="h-4 w-4 shrink-0" />
                More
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
                            width: 220,
                            zIndex: 60,
                        }}
                    >
                        {items.map((i) => {
                            const Icon = i.icon;
                            return (
                                <Link
                                    aria-current={isActive(i.href) ? "page" : undefined}
                                    className={`arrange-menu-item ${isActive(i.href) ? "font-semibold" : ""}`}
                                    href={i.href}
                                    key={i.href}
                                    onClick={() => {
                                        setOpen(false);
                                        onNavigate?.();
                                    }}
                                    role="menuitem"
                                >
                                    <Icon className="h-4 w-4" />
                                    {i.label}
                                </Link>
                            );
                        })}
                    </div>,
                    document.body
                )}
        </>
    );
}
