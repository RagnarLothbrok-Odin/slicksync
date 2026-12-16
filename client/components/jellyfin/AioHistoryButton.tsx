"use client";

// "AIOStreams history": every version of this person's AIOStreams
// configuration SlickSync has seen, what changed between them, and putting
// an earlier one back (server/utils/aioConfigHistory.js).
//
// Ways in: History in AioStreamsButton's box (the person page's AIOStreams
// pill, or its tile in the v2 design - the change alert opens it there with
// ?aioHistory=1), and AioHistoryPill - "History" on their Users card, in the
// same spot and the same box as Sync history on everyone else's card.

import { ClockIcon } from "@heroicons/react/24/outline";
import { useEffect, useRef, useState } from "react";
import { Button, Modal } from "@/components/ui";
import { HistoryPopup } from "@/components/ui/HistoryPopup";
import { LoadErrorInline } from "@/components/ui/LoadState";
import { toast } from "@/components/ui/Toast";
import { ActionPill } from "@/components/user/ActionPill";
import { type AioHistory, api } from "@/lib/api";
import { readErrorMessage } from "@/lib/errors";

const REASON: Record<string, string> = {
    pause: "Streaming paused by SlickSync",
    restore: "Put back",
    seen: "Seen",
    slicksync: "Changed by SlickSync",
    unpause: "Streaming back on",
};

const TITLE = (name: string) => `AIOStreams history for ${name}`;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const LINE = "Every version of their configuration SlickSync has seen, newest first.";

export type Version = AioHistory["versions"][number];

/** Reads the history each time it opens, and again on Try again. */
export function useAioHistory(userId: string, open: boolean) {
    const [state, setState] = useState<AioHistory | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!open) {
            return;
        }
        setError(null);
        api.getAioHistory(userId)
            .then(setState)
            .catch((e: unknown) =>
                setError(readErrorMessage(e, "") || "Could not read the history")
            );
    }, [open, userId, attempt]);
    return { error, retry: () => setAttempt((n) => n + 1), setState, state };
}

export function AioHistoryBody({
    state,
    error,
    retry,
    onPutBack,
}: {
    state: AioHistory | null;
    error: string | null;
    retry: () => void;
    onPutBack: (v: Version) => void;
}) {
    if (error) {
        return <LoadErrorInline error={error} onRetry={retry} />;
    }
    if (!state) {
        return <div className="skeleton-fill h-24 rounded-xl" />;
    }
    if (!state.available) {
        return (
            <p className="text-default text-xs">
                Only for someone added with their AIOStreams configuration password.
            </p>
        );
    }
    if (state.versions.length === 0) {
        return (
            <p className="text-subtle text-xs">
                Nothing kept yet - the configuration is read every 30 minutes.
            </p>
        );
    }
    return (
        <div className="space-y-2">
            {state.versions.map((v) => (
                <div
                    className="space-y-1 rounded-xl px-3 py-2 text-xs"
                    key={v.id}
                    style={{ background: "var(--color-surface-hover)" }}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-default">
                            {new Date(v.at).toLocaleString(undefined, {
                                dateStyle: "medium",
                                timeStyle: "short",
                            })}{" "}
                            · {REASON[v.reason] || v.reason}
                        </span>
                        {/* The date is when it was first seen; this one is still the setup today. */}
                        {v.current && (
                            <span
                                className="shrink-0 whitespace-nowrap font-medium text-[11px]"
                                style={{ color: "var(--color-success, #22c55e)" }}
                            >
                                In use now
                            </span>
                        )}
                        {!v.current && (
                            <button
                                className="shrink-0 whitespace-nowrap rounded-md border border-default px-2 py-0.5 text-[11px] text-default hover:bg-surface"
                                onClick={() => onPutBack(v)}
                                type="button"
                            >
                                Put back
                            </button>
                        )}
                    </div>
                    <p className="text-subtle">
                        {plural(v.addons, "addon")} · {plural(v.services, "service")} ·{" "}
                        {plural(v.users, "profile")}
                    </p>
                    {v.changes.length > 0 && (
                        <p className="text-muted">Since the one before: {v.changes.join(", ")}</p>
                    )}
                </div>
            ))}
        </div>
    );
}

/** "Put it back?" - choosing what to keep as it is now, then putting the version back. */
export function PutBackDialog({
    userId,
    name,
    version,
    onClose,
    onDone,
}: {
    userId: string;
    name: string;
    version: Version | null;
    onClose: () => void;
    onDone: (state: AioHistory) => void;
}) {
    const [keep, setKeep] = useState({ apiKeys: true, services: true, users: true });
    const [busy, setBusy] = useState(false);
    const doRestore = async () => {
        if (!version) {
            return;
        }
        setBusy(true);
        try {
            onDone(await api.restoreAioVersion(userId, version.id, keep));
            toast.success(`${name}'s AIOStreams configuration is back to how it was`);
            onClose();
        } catch (e) {
            toast.error(readErrorMessage(e, "Could not put that version back"));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Modal
            isOpen={!!version}
            onClose={() => {
                if (!busy) {
                    onClose();
                }
            }}
            title={
                version
                    ? `Put ${name}'s configuration back to ${new Date(version.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}?`
                    : ""
            }
        >
            <div className="space-y-4">
                <p className="text-muted text-sm">
                    Its addons, filters and settings come back. Keep what is there now for:
                </p>
                <div className="space-y-2">
                    {(
                        [
                            ["services", "Debrid services and their keys"],
                            ["users", "Profiles and PINs"],
                            ["apiKeys", "API keys"],
                        ] as const
                    ).map(([k, label]) => (
                        <label className="flex items-center gap-2 text-default text-sm" key={k}>
                            <input
                                checked={keep[k]}
                                onChange={(e) =>
                                    setKeep((cur) => ({ ...cur, [k]: e.target.checked }))
                                }
                                type="checkbox"
                            />
                            {label}
                        </label>
                    ))}
                </div>
                <div className="flex justify-end gap-3">
                    <Button disabled={busy} onClick={onClose} type="button" variant="secondary">
                        Cancel
                    </Button>
                    <Button isLoading={busy} onClick={doRestore} type="button" variant="primary">
                        Put it back
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

/**
 * "History" on an AIOStreams person's Users card: the same pill and box as
 * Sync history on the other cards, between Limits and Caught up.
 */
export function AioHistoryPill({ userId, name }: { userId: string; name: string }) {
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const [restoring, setRestoring] = useState<Version | null>(null);
    const history = useAioHistory(userId, open);
    const hasVersions = !!history.state?.available && history.state.versions.length > 0;
    return (
        // The card itself opens the person on a click; nothing done here - in
        // the pill, its popup or the Put back dialog - reaches it (React passes
        // a portal's events up through the component that rendered it).
        <span
            className="inline-flex min-w-0 max-w-full"
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            role="none"
        >
            <ActionPill
                icon={ClockIcon}
                onClick={() => setOpen((v) => !v)}
                open={open}
                ref={button}
                size="sm"
            >
                History
            </ActionPill>
            <HistoryPopup
                anchor={() => button.current?.getBoundingClientRect() ?? null}
                line={LINE}
                note={hasVersions ? "Read every 30 minutes." : undefined}
                onClose={() => setOpen(false)}
                open={open}
                pointer="start"
                title={TITLE(name)}
            >
                <AioHistoryBody
                    {...history}
                    onPutBack={(v) => {
                        setRestoring(v);
                        setOpen(false);
                    }}
                />
            </HistoryPopup>
            <PutBackDialog
                name={name}
                onClose={() => setRestoring(null)}
                onDone={history.setState}
                userId={userId}
                version={restoring}
            />
        </span>
    );
}
