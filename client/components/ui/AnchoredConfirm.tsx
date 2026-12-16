"use client";

// A small "are you sure" question that opens right next to the button it
// came from (the ⋯ on a poster, a Delete button), instead of a window in the
// middle of the screen. Built on AnchoredPopup (placing, caret, closing on
// Escape or a press outside). The safe choice ("Keep it") is on the left and
// has focus when it opens, so a second accidental tap or OK press does
// nothing harmful. On a TV the two buttons are remote stops and the remote
// lands on the safe one.

import { TrashIcon } from "@heroicons/react/24/outline";
import { FocusContext, setFocus, useFocusable } from "@noriginmedia/norigin-spatial-navigation";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import { useIsTV } from "@/lib/hooks/useIsTV";

export interface ConfirmAsk {
    /** Default "Delete". */
    confirmLabel?: string;
    /** Default "Keep it". */
    keepLabel?: string;
    /** One short line under the title: what else happens. */
    line?: string;
    /** "Delete Copper Sky?" */
    title: string;
}

/** TV only: keeps the remote inside the question while it is open, on Keep it. */
function TVScope({ keepKey, children }: { keepKey: string; children: ReactNode }) {
    const { ref, focusKey } = useFocusable<object, HTMLDivElement>({
        isFocusBoundary: true,
        trackChildren: true,
    });
    useEffect(() => {
        // The buttons register a moment after this mounts.
        const timers = [0, 60, 200].map((d) =>
            setTimeout(() => {
                try {
                    setFocus(keepKey);
                } catch {
                    // The target may already be unmounted.
                }
            }, d)
        );
        return () => timers.forEach(clearTimeout);
    }, [keepKey]);
    return (
        <FocusContext.Provider value={focusKey}>
            <div ref={ref}>{children}</div>
        </FocusContext.Provider>
    );
}

function Question({
    anchorRef,
    ask,
    onKeep,
    onConfirm,
    returnFocusKey,
}: {
    anchorRef: React.RefObject<HTMLElement | null>;
    ask: ConfirmAsk;
    onKeep: () => void;
    onConfirm: () => void;
    returnFocusKey?: string;
}) {
    const isTV = useIsTV();
    const keepKey = `confirm-keep-${useId()}`;
    const keepRef = useRef<HTMLButtonElement>(null);

    // TV: AnchoredPopup hands native focus back to the trigger when it goes. A
    // TV moves with the remote's own focus, and a native focus as well would let
    // one OK press the button twice - so drop it, and put the remote back on
    // the button the question came from.
    useEffect(() => {
        if (!isTV) {
            return;
        }
        return () => {
            setTimeout(() => {
                (document.activeElement as HTMLElement | null)?.blur?.();
                if (returnFocusKey) {
                    try {
                        setFocus(returnFocusKey);
                    } catch {
                        // The target may already be unmounted.
                    }
                }
            }, 0);
        };
    }, [isTV, returnFocusKey]);

    const keep = (
        <button
            className="v2-btn w-full justify-center"
            onClick={onKeep}
            ref={keepRef}
            style={{ padding: "9px 12px" }}
            tabIndex={isTV ? -1 : undefined}
            type="button"
        >
            {ask.keepLabel || "Keep it"}
        </button>
    );
    const del = (
        <button
            className="v2-btn w-full justify-center"
            onClick={onConfirm}
            style={{
                background: "var(--color-error, #ef4444)",
                borderColor: "transparent",
                color: "#fff",
                padding: "9px 12px",
            }}
            tabIndex={isTV ? -1 : undefined}
            type="button"
        >
            {ask.confirmLabel || "Delete"}
        </button>
    );
    const body = (
        <div onClick={(e) => e.stopPropagation()} role="none">
            <div className="flex items-start gap-2.5">
                <span
                    aria-hidden="true"
                    className="inline-flex shrink-0 items-center justify-center rounded-[10px]"
                    style={{
                        background:
                            "color-mix(in srgb, var(--color-error, #ef4444) 16%, transparent)",
                        color: "var(--color-error, #ef4444)",
                        height: 32,
                        width: 32,
                    }}
                >
                    <TrashIcon className="h-[17px] w-[17px]" />
                </span>
                <div className="min-w-0">
                    <div className="break-words font-bold text-[15px] text-default leading-snug">
                        {ask.title}
                    </div>
                    {ask.line && (
                        <div className="mt-[3px] text-[13px] text-muted leading-snug">
                            {ask.line}
                        </div>
                    )}
                </div>
            </div>
            <div className="mt-3 flex gap-2">
                {isTV ? (
                    <>
                        <TVFocusable className="flex-1" focusKey={keepKey} onEnterPress={onKeep}>
                            {keep}
                        </TVFocusable>
                        <TVFocusable className="flex-1" onEnterPress={onConfirm}>
                            {del}
                        </TVFocusable>
                    </>
                ) : (
                    <>
                        <span className="flex-1">{keep}</span>
                        <span className="flex-1">{del}</span>
                    </>
                )}
            </div>
        </div>
    );

    return (
        <AnchoredPopup
            align="end"
            anchorRef={anchorRef}
            caret
            closeButton={false}
            initialFocusRef={isTV ? undefined : keepRef}
            label={ask.title}
            onClose={onKeep}
            width={300}
        >
            {isTV ? <TVScope keepKey={keepKey}>{body}</TVScope> : body}
        </AnchoredPopup>
    );
}

export function AnchoredConfirm({
    open,
    ...rest
}: {
    /** The button the question points at. */
    anchorRef: React.RefObject<HTMLElement | null>;
    open: boolean;
    ask: ConfirmAsk;
    /** Closed without deleting: Keep it, Escape, or a press elsewhere. */
    onKeep: () => void;
    onConfirm: () => void;
    /** TV: the remote stop to go back to once it closes (the button it came from). */
    returnFocusKey?: string;
}) {
    return open ? <Question {...rest} /> : null;
}

/** What deleting a library title also does, in the person's own app. */
export function libraryDeleteLine(
    provider: string | null | undefined,
    count = 1
): string | undefined {
    const it = count === 1 ? "It comes" : "They come";
    if (provider === "jellyfin") {
        return `${it} off your favorites and Continue Watching on your Jellyfin server.`;
    }
    if (provider === "stremio") {
        return `${it} out of your library in Stremio too.`;
    }
    return undefined;
}
