"use client";

// The v2 look of the notifications bell panel (NotificationsDropdown draws
// this when Page design is v2): Today and Earlier, an icon for the kind of
// thing in a tinted circle, a dot for unread, the button that deals with it
// where there is one, and links to the notification settings and Activity in
// the foot. What is listed, what a tap opens, Mark all read, Clear and
// dismissing one are the dropdown's own.

import { ChevronDownIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Glide } from "@/components/ui/Glide";
import {
    MembershipBellActions,
    type MembershipRowData,
} from "@/components/ui/MembershipBellActions";
import { SwipeToDismiss } from "@/components/ui/SwipeToDismiss";
import { TwoStepButton } from "@/components/ui/TwoStepButton";
import type { FoldEntry } from "@/lib/bellFold";
import { fxOn } from "@/lib/effects";

// Clear: how many rows leave one after another (the rest go with the last), and how far apart.
const SWEEP_ROWS = 8;
const SWEEP_STEP_MS = 45;

export interface BellItem {
    data?: { id?: string; membership?: MembershipRowData } | null;
    id: string;
    message: string;
    poster?: string;
    read: boolean;
    timestamp: Date;
    title: string;
    type: string;
}

// One tint per kind, so a glance says what sort of thing it is.
const TINT: Record<string, string> = {
    activity: "#60a5fa",
    addon: "#f59e0b",
    announcement: "#a78bfa",
    device: "#60a5fa",
    episode: "#22c55e",
    invite: "#a78bfa",
    mismatch: "#f59e0b",
    recap: "#a78bfa",
    request: "#a78bfa",
    sync: "#60a5fa",
    task: "#22c55e",
    update: "#22c55e",
    user: "#60a5fa",
    vault: "#f59e0b",
};

export function NotificationsPanelV2({
    items,
    entries,
    openFolds,
    onToggleFold,
    onDismissMany,
    icon,
    when,
    canOpen,
    swipe,
    tv = false,
    onOpen,
    onDismiss,
    onAccept,
    onReject,
    onMarkAll,
    onClear,
    onSettings,
    onActivity,
}: {
    items: BellItem[];
    /** The list as drawn: a person's rows for one show folded into one (Settings → Notifications → One notification for several episodes). */
    entries?: FoldEntry<BellItem>[];
    openFolds?: Set<string>;
    onToggleFold?: (id: string) => void;
    onDismissMany?: (ids: string[]) => void;
    icon: (type: string) => ReactNode;
    when: (d: Date) => string;
    canOpen: (n: BellItem) => boolean;
    swipe: boolean;
    /** A TV remote stops on each row, and OK opens it. */
    tv?: boolean;
    onOpen: (n: BellItem) => void;
    onDismiss: (id: string) => void;
    onAccept: (e: MouseEvent, reqId: string) => void;
    onReject: (e: MouseEvent, reqId: string) => void;
    onMarkAll: () => void;
    /** `stay`: the bell is left open (the panel shows it worked itself). */
    onClear: (stay?: boolean) => void;
    onSettings: () => void;
    onActivity: () => void;
}) {
    // Clear (Effects → Clearing lists): the rows sweep away one after another,
    // then "All clear" stands in the open bell until something new arrives.
    const [sweeping, setSweeping] = useState(false);
    const [cleared, setCleared] = useState(false);
    const sweepTimer = useRef<number | null>(null);
    useEffect(
        () => () => {
            if (sweepTimer.current) {
                window.clearTimeout(sweepTimer.current);
            }
        },
        []
    );
    const clear = () => {
        if (tv || !fxOn("clear")) {
            onClear();
            return;
        }
        if (sweeping) {
            return;
        }
        setSweeping(true);
        sweepTimer.current = window.setTimeout(
            () => {
                setSweeping(false);
                setCleared(true);
                onClear(true);
            },
            Math.min(items.length, SWEEP_ROWS) * SWEEP_STEP_MS + 200
        );
    };
    let rowIndex = 0;

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const drawn: FoldEntry<BellItem>[] = entries ?? items.map((item) => ({ item, kind: "one" }));
    const at = (e: FoldEntry<BellItem>) =>
        (e.kind === "one" ? e.item.timestamp : e.timestamp).getTime();
    const today = drawn.filter((e) => at(e) >= startOfToday.getTime());
    const earlier = drawn.filter((e) => at(e) < startOfToday.getTime());
    const entry = (e: FoldEntry<BellItem>) => (e.kind === "one" ? row(e.item) : foldRow(e));

    const label = (t: string) => (
        <p className="px-4 pt-2.5 pb-1.5 font-semibold text-[11.5px] text-muted uppercase tracking-wider">
            {t}
        </p>
    );

    const row = (n: BellItem) => {
        const tint = TINT[n.type] || "#60a5fa";
        const requestId = n.type === "request" && typeof n.data?.id === "string" ? n.data.id : null;
        const order = rowIndex++;
        return (
            <div
                className={sweeping ? "fx-sweep" : undefined}
                key={n.id}
                style={
                    sweeping
                        ? { animationDelay: `${Math.min(order, SWEEP_ROWS) * SWEEP_STEP_MS}ms` }
                        : undefined
                }
            >
                <SwipeToDismiss
                    className="rounded-[14px]"
                    enabled={swipe && n.type !== "request"}
                    onDismiss={() => onDismiss(n.id)}
                >
                    {/* Set in from the panel's edge and rounded, like the options in
            other menus; the one you are on lights with the menu highlight. */}
                    <div
                        className={`flex items-start gap-3 rounded-[14px] px-4 py-3 transition-colors duration-500 ${canOpen(n) ? "cursor-pointer" : ""} ${n.read ? "notif-read" : "notif-lit"}`}
                        data-mh-item=""
                        onClick={() => onOpen(n)}
                        onKeyDown={
                            tv
                                ? (e) => {
                                      if (e.key === "Enter" && e.target === e.currentTarget) {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          onOpen(n);
                                      }
                                  }
                                : undefined
                        }
                        tabIndex={tv ? 0 : undefined}
                    >
                        {n.poster ? (
                            <div className="h-[52px] w-9 shrink-0 overflow-hidden rounded-lg border border-default">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    alt=""
                                    className="h-full w-full object-cover"
                                    height={300}
                                    onErrorCapture={(e) => {
                                        (
                                            e.currentTarget.parentElement as HTMLElement | null
                                        )?.remove();
                                    }}
                                    src={n.poster}
                                    width={200}
                                />
                            </div>
                        ) : (
                            <span
                                aria-hidden="true"
                                className="flex shrink-0 items-center justify-center rounded-full"
                                style={{
                                    background: `color-mix(in srgb, ${tint} 16%, transparent)`,
                                    color: tint,
                                    height: 34,
                                    width: 34,
                                }}
                            >
                                {icon(n.type)}
                            </span>
                        )}
                        <div className="min-w-0 flex-1">
                            <div className="flex items-start gap-2">
                                <p className="line-clamp-3 min-w-0 flex-1 break-words font-semibold text-sm">
                                    {n.title}
                                </p>
                                {!n.read && (
                                    <span
                                        aria-label="Unread"
                                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                                        role="img"
                                        style={{ background: "var(--color-primary)" }}
                                    />
                                )}
                            </div>
                            <p className="mt-0.5 line-clamp-2 break-words text-[12.5px] text-muted">
                                {n.message} · {when(n.timestamp)}
                            </p>
                            {n.data?.membership && (
                                <MembershipBellActions data={n.data.membership} rowId={n.id} v2 />
                            )}
                            {requestId && (
                                <div className="mt-2.5 flex gap-1.5">
                                    <button
                                        className="v2-btn v2-btn-main"
                                        onClick={(e) => onAccept(e, requestId)}
                                        type="button"
                                    >
                                        Accept
                                    </button>
                                    <button
                                        className="v2-btn"
                                        onClick={(e) => onReject(e, requestId)}
                                        type="button"
                                    >
                                        Reject
                                    </button>
                                </div>
                            )}
                        </div>
                        {n.type !== "request" && !swipe && (
                            <button
                                aria-label="Dismiss notification"
                                className="shrink-0 rounded-md p-1 text-subtle transition-colors hover:bg-surface hover:text-default"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDismiss(n.id);
                                }}
                                title="Dismiss"
                                type="button"
                            >
                                <XMarkIcon className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                </SwipeToDismiss>
            </div>
        );
    };

    // One notification for several episodes: the person's rows for one show as one row, its count
    // and an arrow; pressing it shows each one, set in under it.
    const foldRow = (f: Extract<FoldEntry<BellItem>, { kind: "fold" }>) => {
        const open = !!openFolds?.has(f.id);
        const ids = f.items.map((n) => n.id);
        const order = rowIndex++;
        const tint = TINT.activity;
        return (
            <div
                className={sweeping ? "fx-sweep" : undefined}
                key={f.id}
                style={
                    sweeping
                        ? { animationDelay: `${Math.min(order, SWEEP_ROWS) * SWEEP_STEP_MS}ms` }
                        : undefined
                }
            >
                <SwipeToDismiss
                    className="rounded-[14px]"
                    enabled={swipe}
                    onDismiss={() => onDismissMany?.(ids)}
                >
                    <div
                        aria-expanded={open}
                        className={`flex cursor-pointer items-start gap-3 rounded-[14px] px-4 py-3 transition-colors duration-500 ${f.read ? "notif-read" : "notif-lit"}${open ? "bell-fold-open" : ""}`}
                        data-mh-item=""
                        onClick={() => onToggleFold?.(f.id)}
                        onKeyDown={(e) => {
                            if (
                                (e.key === "Enter" || e.key === " ") &&
                                e.target === e.currentTarget
                            ) {
                                e.preventDefault();
                                e.stopPropagation();
                                onToggleFold?.(f.id);
                            }
                        }}
                        role="button"
                        tabIndex={0}
                    >
                        {f.poster ? (
                            <div className="h-[52px] w-9 shrink-0 overflow-hidden rounded-lg border border-default">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    alt=""
                                    className="h-full w-full object-cover"
                                    height={300}
                                    onErrorCapture={(e) => {
                                        (
                                            e.currentTarget.parentElement as HTMLElement | null
                                        )?.remove();
                                    }}
                                    src={f.poster}
                                    width={200}
                                />
                            </div>
                        ) : (
                            <span
                                aria-hidden="true"
                                className="flex shrink-0 items-center justify-center rounded-full"
                                style={{
                                    background: `color-mix(in srgb, ${tint} 16%, transparent)`,
                                    color: tint,
                                    height: 34,
                                    width: 34,
                                }}
                            >
                                {icon("activity")}
                            </span>
                        )}
                        <div className="min-w-0 flex-1">
                            <div className="flex items-start gap-2">
                                <p className="line-clamp-3 min-w-0 flex-1 break-words font-semibold text-sm">
                                    {f.title}
                                </p>
                                {!f.read && (
                                    <span
                                        aria-label="Unread"
                                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                                        role="img"
                                        style={{ background: "var(--color-primary)" }}
                                    />
                                )}
                            </div>
                            <p className="mt-0.5 break-words text-[12.5px] text-muted">
                                {f.message} · {when(f.timestamp)}
                                <span
                                    aria-label={`${f.items.length} notifications`}
                                    className="bell-count"
                                    role="img"
                                >
                                    {f.items.length}
                                </span>
                                <ChevronDownIcon
                                    aria-hidden="true"
                                    className="bell-chev h-3.5 w-3.5"
                                />
                            </p>
                        </div>
                        {!swipe && (
                            <button
                                aria-label={`Dismiss these ${f.items.length} notifications`}
                                className="shrink-0 rounded-md p-1 text-subtle transition-colors hover:bg-surface hover:text-default"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDismissMany?.(ids);
                                }}
                                title="Dismiss all of them"
                                type="button"
                            >
                                <XMarkIcon className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                </SwipeToDismiss>
                <Glide open={open}>
                    <div className="bell-sub flex flex-col gap-1.5 pt-1.5">{f.items.map(row)}</div>
                </Glide>
            </div>
        );
    };

    return (
        <div className="popup-panel flex max-h-[min(560px,80dvh)] flex-col overflow-hidden rounded-[22px] max-sm:rounded-b-none!">
            <div className="flex shrink-0 items-center gap-3 px-4 py-3.5">
                <h3 className="flex-1 font-bold text-base">Notifications</h3>
                {items.length > 0 && (
                    <>
                        <button
                            className="text-[13px]"
                            onClick={onMarkAll}
                            style={{ color: "var(--color-primary)" }}
                            type="button"
                        >
                            Mark all read
                        </button>
                        <TwoStepButton
                            armedLabel="Clear?"
                            className="text-[13px] text-muted hover:text-default"
                            label="Clear"
                            onConfirm={clear}
                        />
                    </>
                )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
                {items.length === 0 && cleared ? (
                    <div className="fx-allclear p-8 text-center" role="status">
                        <div
                            className="fx-tick mx-auto mb-2.5 grid place-items-center rounded-full"
                            style={{
                                background:
                                    "color-mix(in srgb, var(--color-success, #22c55e) 18%, transparent)",
                                height: 46,
                                width: 46,
                            }}
                        >
                            <svg
                                aria-hidden
                                fill="none"
                                height="22"
                                stroke="var(--color-success, #22c55e)"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2.6"
                                viewBox="0 0 24 24"
                                width="22"
                            >
                                <path d="M5 12.5l4.5 4.5L19 7.5" />
                            </svg>
                        </div>
                        <p className="font-semibold text-default text-sm">All clear</p>
                    </div>
                ) : items.length === 0 ? (
                    <EmptyState
                        art="bell"
                        line="New episodes, sync results and alerts land here."
                        tight
                        title="No new notifications"
                    />
                ) : (
                    <>
                        {today.length > 0 && (
                            <>
                                {label("Today")}
                                <div className="flex flex-col gap-1.5 px-1.5 pb-1.5">
                                    {today.map(entry)}
                                </div>
                            </>
                        )}
                        {earlier.length > 0 && (
                            <>
                                {label("Earlier")}
                                <div className="flex flex-col gap-1.5 px-1.5 pb-1.5">
                                    {earlier.map(entry)}
                                </div>
                            </>
                        )}
                    </>
                )}
            </div>

            {/* On a phone this foot is the bottom of a sheet: the extra padding keeps it above an iPhone's home bar. */}
            <div
                className="flex shrink-0 items-center justify-between gap-3 border-t px-4 py-3 text-[12.5px] text-muted max-sm:pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
                style={{ borderColor: "var(--color-surface-border)" }}
            >
                <button className="hover:text-default" onClick={onSettings} type="button">
                    Notification settings
                </button>
                <button className="hover:text-default" onClick={onActivity} type="button">
                    See everything in Activity →
                </button>
            </div>
        </div>
    );
}
