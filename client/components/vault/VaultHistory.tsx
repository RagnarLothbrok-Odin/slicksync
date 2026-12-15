"use client";

// A Vault key's History: each time it was shown, copied, changed or added,
// from which device and address, newest first (server/utils/vaultAccess.js).
// The clock button on a Classic card opens it; in v2 it is History in the
// card's menu. Either way the box opens next to the card, not on it.

import { ClockIcon } from "@heroicons/react/24/outline";
import { useEffect, useRef, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { HistoryPopup, HistoryRow } from "@/components/ui/HistoryPopup";
import { LoadErrorInline } from "@/components/ui/LoadState";
import { api, type VaultHistoryEntry } from "@/lib/api";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { formatWhen } from "@/lib/relativeTime";

const ACTION: Record<VaultHistoryEntry["action"], string> = {
    added: "Added",
    changed: "Key changed",
    copied: "Copied",
    moved: "Moved to Addons",
    shown: "Shown",
    swapped: "Swapped with its backup key",
};

function useVaultHistory(entryId: string, open: boolean) {
    const [entries, setEntries] = useState<VaultHistoryEntry[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!open) {
            return;
        }
        setError(null);
        api.getVaultHistory(entryId)
            .then((r) => setEntries(r.entries))
            .catch((e: Error) => setError(e?.message || "Could not read the history"));
    }, [open, entryId, attempt]);
    return { entries, error, retry: () => setAttempt((n) => n + 1) };
}

/** The box itself, beside whatever `anchor` points at. */
export function VaultHistoryPopup({
    entryId,
    name,
    open,
    anchor,
    around,
    onClose,
}: {
    entryId: string;
    name: string;
    open: boolean;
    anchor: () => DOMRect | null;
    /** The key's card: the box opens beside it, never on it. */
    around?: () => HTMLElement | null;
    onClose: () => void;
}) {
    const { entries, error, retry } = useVaultHistory(entryId, open);
    return (
        <HistoryPopup
            anchor={anchor}
            around={around}
            line="Each time it was shown, copied or changed, newest first."
            note="Kept for a year."
            onClose={onClose}
            open={open}
            title={`History of ${name}’s key`}
        >
            {error ? (
                <LoadErrorInline error={error} onRetry={retry} />
            ) : entries ? (
                entries.length === 0 ? (
                    <p className="text-subtle text-xs">
                        Nothing yet. A line appears here the next time this key is shown, copied or
                        changed.
                    </p>
                ) : (
                    <div className="space-y-2">
                        {entries.map((e) => {
                            const where =
                                [e.device, e.ip].filter(Boolean).join(" · ") ||
                                (e.action === "swapped"
                                    ? "By SlickSync, after a failed check"
                                    : "");
                            return (
                                <HistoryRow
                                    head={`${formatWhen(e.at)} · ${ACTION[e.action] || e.action}`}
                                    key={e.id}
                                >
                                    {where && <p className="text-subtle">{where}</p>}
                                </HistoryRow>
                            );
                        })}
                    </div>
                )
            ) : (
                <div className="skeleton-fill h-24 rounded-xl" />
            )}
        </HistoryPopup>
    );
}

/** The clock button on a Classic Vault card. */
export function VaultHistoryButton({ entryId, name }: { entryId: string; name: string }) {
    const isTV = useIsTV();
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const toggle = () => setOpen((v) => !v);
    const btn = (
        <button
            aria-expanded={open}
            aria-label={`History of ${name}’s key`}
            className="rounded-lg p-2 transition-colors"
            onClick={toggle}
            ref={button}
            style={{ background: "var(--color-surface-hover)" }}
            title="History"
            type="button"
        >
            <ClockIcon className="h-4 w-4" style={{ color: "var(--color-text)" }} />
        </button>
    );
    return (
        <>
            {isTV ? <TVFocusable onEnterPress={toggle}>{btn}</TVFocusable> : btn}
            <VaultHistoryPopup
                anchor={() => button.current?.getBoundingClientRect() ?? null}
                around={() => button.current?.closest<HTMLElement>("[data-vault-card]") ?? null}
                entryId={entryId}
                name={name}
                onClose={() => setOpen(false)}
                open={open}
            />
        </>
    );
}
