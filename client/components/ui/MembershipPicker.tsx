"use client";

// The lengths popup shared by the bell's "Other length…" (add time to someone's
// end date), the bell's and Recently deleted's "Bring back" (a new end date for
// someone whose membership ended). It opens under the button that asked for it
// (AnchoredPopup); `inline` draws the same thing in place instead, for the
// bell's panel on a TV, where the remote moves between the panel's own controls.
// On a TV the remote starts on the length already picked, stays inside the
// lengths until they close (Back or Escape closes them, not the bell or the
// window behind), and goes back to the button that opened them.
//
// The picks are the ones Edit User Details offers (lib/membershipPicks.ts);
// Lifetime means no end date.

import { useEffect, useRef, useState } from "react";
import { useTVModal } from "@/components/tv/useTVModal";
import { Button } from "@/components/ui/Button";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { MEMBERSHIP_PICKS } from "@/lib/membershipPicks";

const DAY_MS = 86_400_000;

/** "January 1, 2027" for `days` after `from`; Lifetime is no end date. */
export function endsOnLabel(from: Date, days: number): string {
    if (days === 0) {
        return "No end date.";
    }
    const at = new Date(from.getTime() + days * DAY_MS);
    return `Ends ${at.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" })}.`;
}

export function MembershipPickPopup({
    anchorRef,
    title,
    from,
    note,
    confirmLabel,
    busy = false,
    inline = false,
    onConfirm,
    onClose,
}: {
    anchorRef: React.RefObject<HTMLElement | null>;
    /** "Bring Priya back for" */
    title: string;
    /** What the picked length is counted from: now, or the current end date. */
    from: Date;
    /** A line after the date, e.g. what happens to their addons. */
    note?: string;
    confirmLabel: string;
    busy?: boolean;
    inline?: boolean;
    /** The picked length in days; 0 = no end date. */
    onConfirm: (days: number) => void;
    onClose: () => void;
}) {
    const [days, setDays] = useState(30);
    const isTV = useIsTV();
    const boxRef = useRef<HTMLDivElement>(null);
    useTVModal(isTV && inline, boxRef, onClose, true);

    // In place: shown whole, and the remote goes back to the button once it closes.
    useEffect(() => {
        if (!inline) {
            return;
        }
        const box = boxRef.current;
        const anchor = anchorRef.current;
        box?.scrollIntoView({ behavior: "auto", block: "nearest", inline: "nearest" });
        return () => {
            const at = document.activeElement;
            if (at && at !== document.body && !box?.contains(at)) {
                return;
            }
            // Gone already when the change went through: the row takes the remote then.
            if (anchor?.isConnected) {
                anchor.focus({ preventScroll: true });
            }
        };
    }, [inline, anchorRef]);

    const body = (
        <div>
            <div aria-label="Lengths" className="mt-3 flex flex-wrap gap-1.5" role="group">
                {MEMBERSHIP_PICKS.map((p) => {
                    const on = days === p.days;
                    return (
                        <button
                            aria-pressed={on}
                            className={
                                on
                                    ? "seg-on whitespace-nowrap rounded-lg px-3 py-1.5 font-medium text-xs transition-colors"
                                    : "seg-off-subtle whitespace-nowrap rounded-lg px-3 py-1.5 font-medium text-xs transition-colors"
                            }
                            data-tv-initial={on ? "" : undefined}
                            key={p.label}
                            onClick={() => setDays(p.days)}
                            type="button"
                        >
                            {p.label}
                        </button>
                    );
                })}
            </div>
            <p className="mt-3 text-muted text-xs">
                {endsOnLabel(from, days)}
                {note ? ` ${note}` : ""}
            </p>
            <div className="mt-3 flex justify-end gap-2">
                {inline && (
                    <Button
                        className="whitespace-nowrap"
                        onClick={onClose}
                        size="sm"
                        variant="ghost"
                    >
                        Cancel
                    </Button>
                )}
                <Button
                    className="whitespace-nowrap"
                    isLoading={busy}
                    onClick={() => onConfirm(days)}
                    size="sm"
                    variant="primary"
                >
                    {confirmLabel}
                </Button>
            </div>
        </div>
    );

    if (inline) {
        return (
            <div
                aria-label={title}
                className="mt-2 rounded-xl border border-default p-3"
                data-membership-pick=""
                ref={boxRef}
                role="group"
                style={{ background: "var(--color-surface)" }}
            >
                <p className="font-semibold text-default text-sm">{title}</p>
                {body}
            </div>
        );
    }
    return (
        <AnchoredPopup
            align="start"
            anchorRef={anchorRef}
            caret
            closeButton={false}
            label={title}
            onClose={onClose}
            remote
            title={title}
            width={340}
        >
            {body}
        </AnchoredPopup>
    );
}
