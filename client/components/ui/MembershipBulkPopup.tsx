"use client";

// "Membership" in the Users selection bar: the same quick picks as Edit User
// Details (lib/membershipPicks.ts), counted from today, each with the date it
// gives. "Pick a date…" opens a date field for any other day. It opens under
// the button that asked for it; Lifetime means no end date (null).

import { addDays, endOfDay } from "date-fns";
import { useState } from "react";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import { MEMBERSHIP_PICKS } from "@/lib/membershipPicks";

/** "Dec 14", or "Dec 7, 2027" when it is another year. */
function shortDate(d: Date, now: Date): string {
    return d.toLocaleDateString(
        "en-US",
        d.getFullYear() === now.getFullYear()
            ? { day: "numeric", month: "short" }
            : { day: "numeric", month: "short", year: "numeric" }
    );
}

export function MembershipBulkPopup({
    anchorRef,
    onPick,
    onClose,
}: {
    anchorRef: React.RefObject<HTMLElement | null>;
    /** The new end date; null = Lifetime (no end date). */
    onPick: (endsAt: Date | null) => void;
    onClose: () => void;
}) {
    const [now] = useState(() => new Date());
    const [picking, setPicking] = useState(false);
    const [date, setDate] = useState("");
    const today = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0"),
    ].join("-");
    // A date field gives yyyy-mm-dd: it ends at the close of that day, local time.
    const chosen = date ? endOfDay(new Date(`${date}T00:00:00`)) : null;

    return (
        <AnchoredPopup
            align="end"
            anchorRef={anchorRef}
            caret
            closeButton={false}
            label="Membership"
            onClose={onClose}
            remote
            width={260}
        >
            <div aria-label="Membership" role="menu">
                <p className="px-1 pb-1 text-muted text-xs">Ends after… counted from today</p>
                {MEMBERSHIP_PICKS.map((p) => (
                    <button
                        className="pop-row"
                        key={p.label}
                        onClick={() => onPick(p.days === 0 ? null : addDays(new Date(), p.days))}
                        role="menuitem"
                        type="button"
                    >
                        <span className="text-default">{p.label}</span>
                        <span className="ml-auto text-muted text-xs">
                            {p.days === 0 ? "never ends" : shortDate(addDays(now, p.days), now)}
                        </span>
                    </button>
                ))}
                <div className="my-1 h-px bg-default/50" />
                {picking ? (
                    <div className="px-1 pt-1">
                        <input
                            aria-label="Membership ends on"
                            className="input-base w-full"
                            data-tv-initial=""
                            min={today}
                            onChange={(e) => setDate(e.target.value)}
                            type="date"
                            value={date}
                        />
                        <button
                            className="seg-on mt-2 h-9 w-full rounded-lg font-semibold text-sm disabled:opacity-50"
                            disabled={!chosen || Number.isNaN(chosen.getTime())}
                            onClick={() => {
                                if (chosen) {
                                    onPick(chosen);
                                }
                            }}
                            type="button"
                        >
                            {chosen && !Number.isNaN(chosen.getTime())
                                ? `Apply ${shortDate(chosen, now)}`
                                : "Apply"}
                        </button>
                    </div>
                ) : (
                    <button
                        className="pop-row"
                        onClick={() => setPicking(true)}
                        role="menuitem"
                        type="button"
                    >
                        <span className="text-default">Pick a date…</span>
                    </button>
                )}
            </div>
        </AnchoredPopup>
    );
}
