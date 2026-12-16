"use client";

// A small panel that opens right beside the thing that was tapped (the
// avatar, a card's ... button, a device tile) rather than over the whole page.
// Used by the person's own pages: the picture picker, the Nuvio profile
// switcher, a device's Rename/Remove, a Continue Watching card's menu.
//
// Every one closes the same ways: its X in the top right corner, Escape, and a
// press anywhere outside it. The trigger itself is left out of "outside" so a
// second tap on it is the trigger's own toggle, not a close followed by a
// reopen. It follows its trigger while the page scrolls or resizes, stays
// whole on screen (left/right edges, flips above when there is no room below,
// scrolls inside when taller than the screen) and puts focus back on the
// trigger when it goes.
//
// Optional extras for a confirm-style popup (Automations' Test): a small
// caret pointing at the trigger, no X (the popup's own Cancel closes it), and
// which control takes focus first.
//
// `remote`: on a TV, the remote moves between its controls and Back closes it
// first (a popup opened from inside a window, like Recently deleted's Bring
// back, which the window's own remote handling cannot reach).

import { XMarkIcon } from "@heroicons/react/24/outline";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTVModal } from "@/components/tv/useTVModal";
import { usePopEffect } from "@/lib/effects";
import { useBackCloses } from "@/lib/hooks/useBackCloses";
import { useIsTV } from "@/lib/hooks/useIsTV";

export function AnchoredPopup({
    anchorRef,
    onClose,
    title,
    width = 340,
    align = "start",
    label,
    caret = false,
    closeButton = true,
    initialFocusRef,
    remote = false,
    children,
}: {
    /** The thing it opens from. */
    anchorRef: React.RefObject<HTMLElement | null>;
    onClose: () => void;
    /** A heading beside the X. Left out, the X stands alone in the corner. */
    title?: React.ReactNode;
    width?: number;
    /** Which edge of the trigger the panel lines up with. */
    align?: "start" | "end";
    /** What a screen reader calls it, when there is no title text. */
    label?: string;
    /** A small arrow pointing at the trigger. */
    caret?: boolean;
    /** The X in the corner. Turned off, the content needs its own way to close. */
    closeButton?: boolean;
    /** What takes focus when it opens, instead of the panel itself. */
    initialFocusRef?: React.RefObject<HTMLElement | null>;
    /** On a TV, the remote moves between its controls (see the top). */
    remote?: boolean;
    children: React.ReactNode;
}) {
    const panelRef = useRef<HTMLDivElement>(null);
    const [place, setPlace] = useState<{
        left: number;
        top: number;
        maxHeight: number;
        tail: number;
        above: boolean;
        height: number;
    } | null>(null);
    // The latest close, so the listeners below are set up once.
    const closeRef = useRef(onClose);
    useEffect(() => {
        closeRef.current = onClose;
    });
    // Pages and cards → Back closes the open window.
    useBackCloses(true, () => closeRef.current());
    const isTV = useIsTV();
    useTVModal(isTV && remote, panelRef, () => closeRef.current());

    const fit = useCallback(() => {
        const panel = panelRef.current;
        const anchor = anchorRef.current;
        if (!(panel && anchor)) {
            return;
        }
        const pad = 12;
        const gap = 8;
        const vw = document.documentElement.clientWidth || window.innerWidth;
        const vh = window.innerHeight;
        const a = anchor.getBoundingClientRect();
        const w = panel.offsetWidth;
        const h = panel.scrollHeight;
        const wanted = align === "end" ? a.right - w : a.left;
        const left = Math.max(pad, Math.min(wanted, vw - w - pad));
        const room = { above: a.top - gap - pad, below: vh - a.bottom - gap - pad };
        // Below by default; above only when that is the roomier side and it does not fit below.
        const above = h > room.below && room.above > room.below;
        const maxHeight = Math.max(160, above ? room.above : room.below);
        const top = above ? Math.max(pad, a.top - gap - Math.min(h, maxHeight)) : a.bottom + gap;
        // Where the caret sits along the panel's edge: under the trigger's middle, kept off the rounded corners.
        const tail = Math.max(14, Math.min(a.left + a.width / 2 - left - 7, w - 28));
        const height = Math.min(h, maxHeight);
        setPlace((prev) =>
            prev &&
            prev.left === left &&
            prev.top === top &&
            prev.maxHeight === maxHeight &&
            prev.tail === tail &&
            prev.above === above &&
            prev.height === height
                ? prev
                : { above, height, left, maxHeight, tail, top }
        );
    }, [anchorRef, align]);

    useLayoutEffect(() => {
        fit();
    });
    // It grows out of where it points at the trigger.
    usePopEffect(
        panelRef,
        !!place,
        place ? `${place.tail + 7}px ${place.above ? "100%" : "0%"}` : undefined
    );

    useEffect(() => {
        let frame = 0;
        const refit = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(fit);
        };
        // Scrolling the panel's own content moves nothing; the page scrolling does.
        const onScroll = (e: Event) => {
            if (!panelRef.current?.contains(e.target as Node)) {
                refit();
            }
        };
        const down = (e: PointerEvent) => {
            const target = e.target as Node;
            if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) {
                return;
            }
            closeRef.current();
        };
        const key = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.stopPropagation();
                closeRef.current();
            }
        };
        // The press that opened it may still be going: listen from the next tick.
        const t = setTimeout(() => document.addEventListener("pointerdown", down), 0);
        document.addEventListener("keydown", key);
        window.addEventListener("scroll", onScroll, true);
        window.addEventListener("resize", refit);
        const resize =
            typeof ResizeObserver !== "undefined" && panelRef.current
                ? new ResizeObserver(refit)
                : null;
        if (panelRef.current) {
            resize?.observe(panelRef.current);
        }
        // Content loading in above the trigger moves it without a scroll or a resize of the window.
        resize?.observe(document.body);
        if (anchorRef.current) {
            resize?.observe(anchorRef.current);
        }
        return () => {
            clearTimeout(t);
            cancelAnimationFrame(frame);
            document.removeEventListener("pointerdown", down);
            document.removeEventListener("keydown", key);
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", refit);
            resize?.disconnect();
        };
    }, [fit, anchorRef]);

    // Focus goes in once it is placed, and back to the trigger afterwards. A
    // hidden element can't take focus, and for a few frames after the panel
    // shows, a field whose styles transition `all` (.input-base) still counts
    // as hidden - so it keeps trying for a moment until focus lands.
    const focusedIn = useRef(false);
    useEffect(() => {
        if (!place || focusedIn.current) {
            return;
        }
        focusedIn.current = true;
        let frame = 0;
        let tries = 0;
        const tryFocus = () => {
            const target = initialFocusRef?.current || panelRef.current;
            if (!target) {
                return;
            }
            target.focus({ preventScroll: true });
            if (document.activeElement !== target && ++tries < 30) {
                frame = requestAnimationFrame(tryFocus);
            }
        };
        frame = requestAnimationFrame(tryFocus);
        return () => cancelAnimationFrame(frame);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- first focus only, on open
    }, [place]);
    useEffect(() => {
        const anchor = anchorRef.current;
        return () => {
            anchor?.focus?.({ preventScroll: true });
        };
    }, [anchorRef]);

    if (typeof document === "undefined") {
        return null;
    }
    return createPortal(
        <>
            <div
                aria-label={label || (typeof title === "string" ? title : undefined)}
                className="popup-panel fixed z-[10000] overflow-y-auto rounded-2xl outline-none"
                data-anchored-popup
                ref={panelRef}
                role="dialog"
                style={{
                    left: place?.left ?? -9999,
                    maxHeight: place?.maxHeight,
                    top: place?.top ?? -9999,
                    visibility: place ? "visible" : "hidden",
                    width: Math.min(
                        width,
                        (typeof window === "undefined" ? width : window.innerWidth) - 24
                    ),
                }}
                tabIndex={-1}
            >
                {closeButton ? (
                    <>
                        <div className="flex min-h-[44px] items-center justify-between gap-2 pt-2.5 pr-2 pb-1 pl-4">
                            <div className="min-w-0 truncate font-semibold text-default text-sm">
                                {title}
                            </div>
                            <button
                                aria-label="Close"
                                className="-mr-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-default"
                                onClick={() => closeRef.current()}
                                type="button"
                            >
                                <XMarkIcon className="h-5 w-5" />
                            </button>
                        </div>
                        <div className="px-4 pb-4">{children}</div>
                    </>
                ) : (
                    <div className="p-4">
                        {title && <div className="font-bold text-[15px] text-default">{title}</div>}
                        {children}
                    </div>
                )}
            </div>
            {caret && place && (
                <span
                    aria-hidden
                    className="popup-caret pointer-events-none fixed z-[10000] h-3.5 w-3.5 bg-surface"
                    style={
                        place.above
                            ? {
                                  borderBottomWidth: 1,
                                  borderRightWidth: 1,
                                  left: place.left + place.tail,
                                  top: place.top + place.height - 7,
                                  transform: "rotate(45deg)",
                              }
                            : {
                                  borderLeftWidth: 1,
                                  borderTopWidth: 1,
                                  left: place.left + place.tail,
                                  top: place.top - 7,
                                  transform: "rotate(45deg)",
                              }
                    }
                />
            )}
        </>,
        document.body
    );
}
