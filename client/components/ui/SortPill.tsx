"use client";

// The "Sort Your order ▾" pill and its list, shared by Discover and Users. The
// chosen row carries a check. `phone` says what the pill does below 640px:
// 'wide' fills its row (Discover), 'icon' becomes a 40x40 arrows square (Users).
// On a TV the remote reaches the pill, and the list opens as an anchored popup
// whose rows the remote moves between.

import { ArrowsUpDownIcon, CheckIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";

export interface SortOption {
    hint?: string;
    key: string;
    label: string /** Small grey words after the label. */;
}

const panelStyle: React.CSSProperties = {
    background: "var(--color-surface)",
    border: "1px solid var(--color-surface-border)",
    boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
};

export function SortPill({
    options,
    value,
    onChange,
    phone = "wide",
    tv = false,
}: {
    options: SortOption[];
    value: string;
    onChange: (key: string) => void;
    phone?: "wide" | "icon";
    tv?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const boxRef = useRef<HTMLDivElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const pillRef = useRef<HTMLButtonElement | null>(null);
    const label = options.find((o) => o.key === value)?.label ?? "";

    // The list is never taller than what is left of the screen.
    useLayoutEffect(() => {
        const el = panelRef.current;
        if (!open || tv || !el) {
            return;
        }
        el.style.maxHeight = `${Math.max(220, window.innerHeight - el.getBoundingClientRect().top - 16)}px`;
    }, [open, tv]);
    useEffect(() => {
        if (!open || tv) {
            return;
        }
        const onDown = (e: PointerEvent) => {
            if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpen(false);
            }
        };
        document.addEventListener("pointerdown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open, tv]);

    const pick = (key: string) => {
        onChange(key);
        setOpen(false);
    };
    const toggle = () => setOpen((o) => !o);

    const pillClass =
        phone === "icon"
            ? "w-10 h-10 sm:w-auto sm:h-9 justify-center sm:justify-start sm:px-3 rounded-xl sm:rounded-[10px] text-sm font-medium text-default inline-flex items-center gap-1.5"
            : "w-full h-10 sm:h-9 px-3.5 sm:px-3 rounded-xl sm:rounded-[10px] text-sm font-medium text-default inline-flex items-center justify-between sm:justify-start gap-1.5";
    const pill = (
        <button
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label={`Sort: ${label}`}
            className={pillClass}
            onClick={toggle}
            ref={pillRef}
            style={{ background: "var(--color-surface-hover)" }}
            type="button"
        >
            {phone === "icon" && <ArrowsUpDownIcon className="h-5 w-5 sm:hidden" />}
            <span className={phone === "icon" ? "hidden sm:inline" : undefined}>
                <span className="text-muted">Sort</span> {label}
            </span>
            <ChevronDownIcon
                className={phone === "icon" ? "hidden h-3.5 w-3.5 sm:block" : "h-3.5 w-3.5"}
            />
        </button>
    );

    const row = (o: SortOption) => {
        const on = value === o.key;
        return (
            <button
                aria-checked={on}
                className={
                    on
                        ? "flex h-10 w-full items-center justify-between rounded-lg px-3 text-left text-default text-sm"
                        : "flex h-10 w-full items-center justify-between rounded-lg px-3 text-left text-muted text-sm hover:bg-surface-hover hover:text-default"
                }
                data-mh-item=""
                data-tv-initial={on ? "" : undefined}
                key={o.key}
                onClick={() => pick(o.key)}
                role="menuitemradio"
                type="button"
            >
                <span>
                    {o.label}
                    {o.hint && <span className="text-muted text-xs"> ({o.hint})</span>}
                </span>
                {on && <CheckIcon className="h-4 w-4" style={{ color: "var(--color-primary)" }} />}
            </button>
        );
    };

    // TV: a real popup, so the remote moves between the rows and Back closes it.
    if (tv) {
        return (
            <div ref={boxRef}>
                <TVFocusable onEnterPress={toggle}>{pill}</TVFocusable>
                {open && (
                    <AnchoredPopup
                        align="end"
                        anchorRef={pillRef}
                        caret
                        closeButton={false}
                        label="Sort"
                        onClose={() => setOpen(false)}
                        remote
                        width={240}
                    >
                        <div aria-label="Sort" role="menu">
                            {options.map(row)}
                        </div>
                    </AnchoredPopup>
                )}
            </div>
        );
    }

    return (
        <div
            className={phone === "icon" ? "relative" : "flex-1 sm:relative sm:flex-none"}
            ref={boxRef}
        >
            {pill}
            {open && (
                <div
                    aria-label="Sort"
                    className={
                        phone === "icon"
                            ? "absolute top-full right-0 z-30 mt-2 w-56 overflow-y-auto rounded-2xl p-1.5 sm:w-52"
                            : "absolute top-full right-0 left-0 z-30 mt-2 overflow-y-auto rounded-2xl p-1.5 sm:right-0 sm:left-auto sm:w-52"
                    }
                    data-mh-root=""
                    ref={panelRef}
                    role="menu"
                    style={panelStyle}
                >
                    {options.map(row)}
                </div>
            )}
        </div>
    );
}
