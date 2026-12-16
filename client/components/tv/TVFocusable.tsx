"use client";

import { setFocus, useFocusable } from "@noriginmedia/norigin-spatial-navigation";
import type { CSSProperties, ReactNode } from "react";
import { initSpatialNav } from "./spatialInit";
import { box, pick } from "./TVControlZone";

// Inside a card marked data-tv-rows, Up and Down go a row at a time through
// the card's own stops. The library measures from the middle of the stop it
// leaves, so from a heading as wide as the page it ranked the next heading
// nearer than the buttons at the card's far side, and skipped them (the
// SIMKL and SlickTrax buttons on a person's page). Off the card's first or
// last row the remote carries on as usual.
function rowStep(el: HTMLElement | null, direction: string): string | null {
    if (!el || (direction !== "up" && direction !== "down")) {
        return null;
    }
    const stopsIn = (root: ParentNode) =>
        Array.from(root.querySelectorAll<HTMLElement>("[data-tv-stop][data-tv-key]"))
            .filter(
                (s) =>
                    s !== el &&
                    !s.contains(el) &&
                    !el.contains(s) &&
                    s.getClientRects().length > 0 &&
                    !s.closest("[inert]")
            )
            .map((s) => ({ b: box(s), el: s }));
    const home = el.closest<HTMLElement>("[data-tv-rows]");
    // A page without such cards keeps the library's own moves, untouched.
    if (!(home || document.querySelector("[data-tv-rows]"))) {
        return null;
    }
    if (home) {
        const next = pick(box(el), stopsIn(home), direction);
        if (next) {
            return next.el.getAttribute("data-tv-key");
        }
    }
    // Into such a card from outside it: its nearest row, so Up from below lands
    // on its last row, not on its wide heading.
    const near = pick(
        box(el),
        stopsIn(document).filter((s) => !home?.contains(s.el)),
        direction
    );
    const card = near?.el.closest<HTMLElement>("[data-tv-rows]");
    return near && card && card !== home ? near.el.getAttribute("data-tv-key") : null;
}

interface TVFocusableProps {
    children: ReactNode;
    className?: string;
    focusKey?: string;
    /** A span instead of a div, for a stop inside a line of text (a <p>). */
    inline?: boolean;
    /**
     * A row in a pop-up menu: the ring is drawn inside the row's own edge and
     * the row tints, never grows - grown, its ring ran past the menu's edge and
     * was cut off (.tv-row, globals.css).
     */
    menuRow?: boolean;
    /** Return false to stop the remote's own move (to send it somewhere else). */
    onArrowPress?: (direction: string) => boolean;
    /** The remote moved off it. */
    onBlur?: () => void;
    onEnterPress?: () => void;
    onFocus?: () => void;
    /**
     * Picture cards: focus draws a ring inside the card's own edge and
     * brightens it, rather than growing it - a wide banner grown 5% ran past
     * its panel and lost its edges and ... button (.tv-ring-inside, globals.css).
     */
    ringInside?: boolean;
    style?: CSSProperties;
}

// D-pad-focusable wrapper for anything that has an onClick today - poster
// tiles, the detail modal's action buttons, catalog tabs. Visible focus
// ring via inline style (not a Tailwind ring-* utility) so it correctly
// picks up the active theme's own accent color instead of a hardcoded one.
// Enter/OK on the remote fires onEnterPress, same handler the onClick
// would've called on PC/mobile - no separate TV-only logic to keep in sync.
export function TVFocusable({
    onEnterPress,
    onFocus,
    onBlur,
    onArrowPress,
    className = "",
    style,
    focusKey,
    inline = false,
    ringInside = false,
    menuRow = false,
    children,
}: TVFocusableProps) {
    // Norigin moves the focus KEY, not the viewport - nothing scrolls on its
    // own. A poster a few rows down gains focus exactly like one on-screen,
    // just invisibly, which reads as "the remote stopped working" (confirmed:
    // this is why Down out of the catalog/genre row looked like a dead end -
    // focus was almost certainly landing in the grid below the fold every
    // time, just never scrolled into view). block/inline: 'nearest' so an
    // already-visible element doesn't get yanked to an edge unnecessarily.
    initSpatialNav();
    const {
        ref,
        focused,
        focusKey: key,
    } = useFocusable<object, HTMLElement>({
        focusKey,
        onArrowPress: (direction) => {
            if (onArrowPress && !onArrowPress(direction)) {
                return false;
            }
            const next = rowStep(ref.current, direction);
            if (next) {
                setFocus(next);
                return false;
            }
            return true;
        },
        onBlur: onBlur ? () => onBlur() : undefined,
        onEnterPress,
        onFocus: () => {
            // 'smooth' looked buttery for a single press, but D-pad repeat-fires
            // much faster than that animation can finish - each new keypress
            // interrupts the last one mid-scroll, which is the "choppy/glitchy"
            // motion confirmed live on an actual TV. 'auto' (instant) is also
            // just how TV UIs normally behave - Netflix/YouTube TV snap, they
            // don't ease - so this isn't a downgrade, it's the correct behavior.
            ref.current?.scrollIntoView({ behavior: "auto", block: "nearest", inline: "nearest" });
            onFocus?.();
        },
    });

    const Tag = inline ? "span" : "div";
    if (menuRow) {
        return (
            <Tag
                className={`tv-row outline-none ${className}`}
                data-tv-focused={focused ? "" : undefined}
                data-tv-key={key}
                data-tv-stop=""
                ref={ref as React.Ref<HTMLDivElement & HTMLSpanElement>}
                style={style}
            >
                {children}
            </Tag>
        );
    }
    if (ringInside) {
        return (
            <Tag
                className={`tv-ring-inside outline-none ${inline ? "inline-block" : ""} ${className}`}
                data-tv-focused={focused ? "" : undefined}
                data-tv-key={key}
                data-tv-stop=""
                ref={ref as React.Ref<HTMLDivElement & HTMLSpanElement>}
                style={style}
            >
                {children}
            </Tag>
        );
    }
    return (
        <Tag
            className={`outline-none transition-transform duration-150 ${inline ? "inline-block" : ""} ${focused ? "scale-105" : ""} ${className}`}
            data-tv-key={key}
            data-tv-stop=""
            ref={ref as React.Ref<HTMLDivElement & HTMLSpanElement>}
            style={{
                ...style,
                borderRadius: focused ? "12px" : style?.borderRadius,
                boxShadow: focused ? "0 0 0 4px var(--color-primary)" : "none",
            }}
        >
            {children}
        </Tag>
    );
}
