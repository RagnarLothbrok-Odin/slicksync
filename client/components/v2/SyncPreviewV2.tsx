"use client";

// The v2 look of the sync preview (SyncPreviewDialog draws this when Page
// design is v2): who it's for with their picture, what would change as chips
// and one row per change with a coloured word, what stays folded away, and
// Sync as the one button. When nothing would change it says so in a green box
// and the button becomes a plain "Sync anyway".

import { CheckCircleIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { type ReactNode, useState } from "react";
import { Glide } from "@/components/ui/Glide";
import { UserAvatar } from "@/components/ui/UserAvatar";

interface Entry {
    name: string;
    transportUrl: string;
}

export interface SyncPreviewPerson {
    /** "Nuvio", "Stremio"... */
    appLabel?: string;
    avatarUrl?: string | null;
    colorIndex?: number;
    email?: string;
    /** The group they are in, if any. */
    groupName?: string;
    id: string;
    name: string;
    useGravatar?: boolean;
}

const GOOD = "var(--color-success, #22c55e)";
const BAD = "var(--color-error, #ef4444)";
const NEUTRAL = "var(--color-primary)";

function Chip({ color, children }: { color: string; children: ReactNode }) {
    return (
        <span
            className="inline-flex items-center rounded-full px-2.5 py-0.5 font-semibold text-[12.5px]"
            style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
        >
            {children}
        </span>
    );
}

function Mark({ name }: { name: string }) {
    // A small tile with the addon's first letter; the plan carries no logo.
    const letter = (name.trim()[0] || "?").toUpperCase();
    return (
        <span
            aria-hidden="true"
            className="flex shrink-0 items-center justify-center rounded-lg font-bold text-[12px]"
            style={{
                background: "var(--color-surface-hover)",
                color: "var(--color-text-muted)",
                height: 28,
                width: 28,
            }}
        >
            {letter}
        </span>
    );
}

function ChangeRow({ entry, word, color }: { entry: Entry; word: string; color: string }) {
    return (
        <div
            className="flex items-center gap-3 border-t py-2.5"
            style={{ borderColor: "var(--color-surface-border)" }}
        >
            <Mark name={entry.name} />
            <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-sm">{entry.name}</div>
            </div>
            <span
                className="rounded-full px-2.5 py-0.5 font-semibold text-[12.5px]"
                style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}
            >
                {word}
            </span>
        </div>
    );
}

export function SyncPreviewV2Body({
    person,
    loading,
    error,
    ready,
    added,
    removed,
    reordered,
    stay,
    nothingToDo,
    confirming,
    onClose,
    onConfirm,
}: {
    person: SyncPreviewPerson;
    loading: boolean;
    error: string | null;
    ready: boolean;
    added: Entry[];
    removed: Entry[];
    reordered: boolean;
    stay: Entry[];
    nothingToDo: boolean;
    confirming: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) {
    const [showStay, setShowStay] = useState(false);
    const sub = [
        person.appLabel ? `${person.name}’s ${person.appLabel}` : null,
        person.groupName ? `in the ${person.groupName} group` : null,
    ]
        .filter(Boolean)
        .join(" · ");
    return (
        <div className="v2-sync">
            <div className="flex items-center gap-3 pr-8">
                <UserAvatar
                    className="h-[42px] w-[42px] rounded-full"
                    colorIndex={person.colorIndex || 0}
                    email={person.email}
                    name={person.name}
                    size="lg"
                    src={person.avatarUrl ?? undefined}
                    useGravatar={person.useGravatar}
                    userId={person.id}
                />
                <div className="min-w-0 flex-1">
                    <div className="truncate font-bold text-xl leading-tight">
                        Sync {person.name}?
                    </div>
                    {sub && <div className="mt-0.5 truncate text-[13px] text-muted">{sub}</div>}
                </div>
            </div>

            {loading && (
                <p className="py-5 text-center text-muted text-sm">
                    Working out what would change...
                </p>
            )}

            {error && (
                <div
                    className="mt-4 rounded-xl p-3 text-sm"
                    style={{
                        background: "color-mix(in srgb, var(--color-error) 12%, transparent)",
                    }}
                >
                    {error}
                    <p className="mt-1 text-muted text-xs">
                        You can still sync - this preview just could not be built.
                    </p>
                </div>
            )}

            {ready && nothingToDo && (
                <div
                    className="mt-4 flex items-center gap-3 rounded-2xl p-3.5"
                    style={{ background: `color-mix(in srgb, ${GOOD} 10%, transparent)` }}
                >
                    <CheckCircleIcon className="h-6 w-6 shrink-0" style={{ color: GOOD }} />
                    <div>
                        <div className="font-semibold text-sm">Already up to date</div>
                        <div className="mt-0.5 text-[12.5px] text-muted">
                            {stay.length > 0
                                ? `${person.name}’s ${stay.length} addon${stay.length === 1 ? "" : "s"} match. `
                                : ""}
                            Syncing won’t change anything.
                        </div>
                    </div>
                </div>
            )}

            {ready && !nothingToDo && (
                <>
                    <div className="mt-4 mb-1.5 flex flex-wrap gap-1.5">
                        {added.length > 0 && <Chip color={GOOD}>{added.length} to add</Chip>}
                        {removed.length > 0 && <Chip color={BAD}>{removed.length} to remove</Chip>}
                        {reordered && <Chip color={NEUTRAL}>New order</Chip>}
                    </div>
                    <div className="max-h-72 overflow-y-auto">
                        {added.map((a) => (
                            <ChangeRow
                                color={GOOD}
                                entry={a}
                                key={`a:${a.transportUrl}`}
                                word="Adds"
                            />
                        ))}
                        {removed.map((a) => (
                            <ChangeRow
                                color={BAD}
                                entry={a}
                                key={`r:${a.transportUrl}`}
                                word="Removes"
                            />
                        ))}
                        {reordered && (
                            <div
                                className="flex items-center gap-3 border-t py-2.5"
                                style={{ borderColor: "var(--color-surface-border)" }}
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-sm">Addon order</div>
                                    <div className="text-[12.5px] text-muted">
                                        The same addons, in a different order.
                                    </div>
                                </div>
                                <span
                                    className="rounded-full px-2.5 py-0.5 font-semibold text-[12.5px]"
                                    style={{
                                        background: `color-mix(in srgb, ${NEUTRAL} 14%, transparent)`,
                                        color: NEUTRAL,
                                    }}
                                >
                                    Reorders
                                </span>
                            </div>
                        )}
                    </div>
                </>
            )}

            {ready && stay.length > 0 && !nothingToDo && (
                <div className="border-t" style={{ borderColor: "var(--color-surface-border)" }}>
                    <button
                        aria-expanded={showStay}
                        className="flex w-full items-center gap-2.5 py-3 text-left"
                        onClick={() => setShowStay((v) => !v)}
                        type="button"
                    >
                        <ChevronRightIcon
                            className="h-4 w-4 text-muted transition-transform"
                            style={{ transform: showStay ? "rotate(90deg)" : undefined }}
                        />
                        <span className="flex-1 text-[13.5px] text-muted">
                            {stay.length} stay as they are
                        </span>
                        {!showStay && (
                            <span className="flex">
                                {stay.slice(0, 4).map((a, i) => (
                                    <span key={a.transportUrl} style={{ marginLeft: i ? -6 : 0 }}>
                                        <Mark name={a.name} />
                                    </span>
                                ))}
                            </span>
                        )}
                    </button>
                    <Glide open={showStay}>
                        <ul className="space-y-1 pb-2">
                            {stay.map((a) => (
                                <li className="truncate pl-6 text-sm" key={a.transportUrl}>
                                    {a.name}
                                </li>
                            ))}
                        </ul>
                    </Glide>
                </div>
            )}

            <div className="mt-5 flex flex-row gap-2 sm:justify-end">
                <button
                    className="v2-btn v2-fill justify-center"
                    disabled={confirming}
                    onClick={onClose}
                    style={{ padding: "10px 16px" }}
                    type="button"
                >
                    Cancel
                </button>
                <button
                    className={`${nothingToDo ? "v2-btn" : "v2-btn v2-btn-main"} v2-fill-2 justify-center`}
                    disabled={loading || confirming}
                    onClick={onConfirm}
                    style={{ padding: "10px 18px" }}
                    type="button"
                >
                    {confirming ? "Syncing..." : nothingToDo ? "Sync anyway" : "Sync"}
                </button>
            </div>
        </div>
    );
}
