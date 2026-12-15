"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MembershipPickPopup } from "@/components/ui/MembershipPicker";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { fxBuzz, fxLeaveRow } from "@/lib/effects";

// Recently deleted things, restorable for 30 days - grown from catalogs and
// addons to the full destructive set: users, groups, group memberships,
// vault entries, graveyard wipes and history imports.
//
// The undo toast (see undoToast.tsx) covers the "I just did that by mistake"
// case; this covers "I deleted that last week and want it back". Same
// archive behind both.

type TrashRow = Awaited<ReturnType<typeof api.getTrash>>[number];

// The stored kind keys are compact - render them as words. An import entry
// inverts the verb: "restoring" it REMOVES the rows that import created.
const KIND_LABELS: Record<string, string> = {
    addon: "Addon",
    catalog: "Catalog",
    group: "Group",
    import: "History import",
    membership: "Group removal",
    user: "User",
    vault: "Vault entry",
    viewing: "Removed viewing",
    wipe: "Graveyard wipe",
};

export function TrashPanel() {
    const [items, setItems] = useState<TrashRow[] | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    // Each row's element, for the way it leaves: aside when it is restored, red when it is deleted for good.
    const rows = useRef(new Map<string, HTMLDivElement>());
    // Someone whose membership ended comes back with a new end date, picked in a
    // popup under their Bring back button.
    const [picking, setPicking] = useState<string | null>(null);
    const pickAnchor = useRef<HTMLElement | null>(null);

    const load = useCallback(async () => {
        try {
            setItems(await api.getTrash());
        } catch {
            // A trash list that cannot load is not worth an error banner - the
            // panel simply shows nothing.
            setItems([]);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const restore = async (item: TrashRow, days?: number) => {
        setBusyId(item.id);
        try {
            await api.restoreFromTrash(item.id, days === undefined ? undefined : { days });
            setPicking(null);
            toast.success(
                item.kind === "import"
                    ? `Import undone - ${item.label} removed again`
                    : item.membershipEnded
                      ? `Brought back ${item.label}`
                      : `Restored ${item.label}`
            );
            await fxLeaveRow(rows.current.get(item.id), "away");
            setItems((prev) => (prev || []).filter((i) => i.id !== item.id));
        } catch (e) {
            const message = e instanceof Error ? e.message : "Restore failed";
            toast.error(message);
            // Already back, or gone from here: the list is out of date.
            if (/already brought back/i.test(message)) {
                setPicking(null);
                load();
            }
        } finally {
            setBusyId(null);
        }
    };

    const purge = async (item: TrashRow) => {
        // This is the one delete with nothing behind it, so it asks first.
        if (!confirm(`Permanently delete "${item.label}"? This cannot be undone.`)) {
            return;
        }
        setBusyId(item.id);
        try {
            await api.purgeTrashItem(item.id);
            fxBuzz();
            await fxLeaveRow(rows.current.get(item.id), "gone");
            setItems((prev) => (prev || []).filter((i) => i.id !== item.id));
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not remove that item");
        } finally {
            setBusyId(null);
        }
    };

    if (!items || items.length === 0) {
        return null;
    }

    return (
        <Card padding="lg">
            <h3 className="mb-1 font-semibold text-base text-default">Recently deleted</h3>
            <p className="mb-4 text-muted text-xs">
                Deleted users, people whose membership ended, groups, addons, catalogs, vault
                entries, graveyard wipes and history imports are kept for 30 days. Restoring puts
                one back as it was; someone whose membership ended comes back with a new end date.
            </p>
            <div className="space-y-2">
                {items.map((item) => (
                    <div
                        // Phones: the buttons go under the text, so a name is not squeezed to "P...".
                        className="flex flex-wrap items-center gap-3 rounded-xl p-3 sm:flex-nowrap"
                        key={item.id}
                        ref={(el) => {
                            if (el) {
                                rows.current.set(item.id, el);
                            } else {
                                rows.current.delete(item.id);
                            }
                        }}
                        style={{ background: "var(--color-surface-hover)" }}
                    >
                        <TrashIcon className="h-4 w-4 shrink-0 text-subtle" />
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate font-medium text-default text-sm">
                                    {item.label}
                                </span>
                                <Badge size="sm" variant="muted">
                                    {KIND_LABELS[item.kind] || item.kind}
                                </Badge>
                            </div>
                            <p className="mt-0.5 text-muted text-xs">
                                {item.membershipEnded && item.endedOn
                                    ? `Membership ended ${new Date(item.endedOn).toLocaleDateString("en-US", { day: "numeric", month: "short" })} · watch history kept · ${item.expiresInDays} day${item.expiresInDays === 1 ? "" : "s"} left`
                                    : `Deleted ${new Date(item.deletedAt).toLocaleDateString()} · ${item.expiresInDays} day${item.expiresInDays === 1 ? "" : "s"} left`}
                            </p>
                        </div>
                        <div className="flex shrink-0 gap-2 max-sm:basis-full max-sm:pl-7">
                            {item.membershipEnded ? (
                                <Button
                                    aria-expanded={picking === item.id}
                                    aria-haspopup="dialog"
                                    className="whitespace-nowrap"
                                    isLoading={busyId === item.id}
                                    onClick={(e) => {
                                        pickAnchor.current = e.currentTarget;
                                        setPicking(picking === item.id ? null : item.id);
                                    }}
                                    size="sm"
                                    variant="secondary"
                                >
                                    Bring back
                                </Button>
                            ) : (
                                <Button
                                    className="whitespace-nowrap"
                                    isLoading={busyId === item.id}
                                    onClick={() => restore(item)}
                                    size="sm"
                                    variant="secondary"
                                >
                                    {item.kind === "import" ? "Undo import" : "Restore"}
                                </Button>
                            )}
                            <Button
                                className="whitespace-nowrap"
                                disabled={busyId === item.id}
                                onClick={() => purge(item)}
                                size="sm"
                                variant="ghost"
                            >
                                Delete forever
                            </Button>
                        </div>
                    </div>
                ))}
            </div>
            {picking &&
                (() => {
                    const item = items.find((i) => i.id === picking);
                    if (!item) {
                        return null;
                    }
                    return (
                        <MembershipPickPopup
                            anchorRef={pickAnchor}
                            busy={busyId === item.id}
                            confirmLabel="Bring back"
                            from={new Date()}
                            note="Their addons go back on at the next sync."
                            onClose={() => setPicking(null)}
                            onConfirm={(days) => restore(item, days)}
                            title={`Bring ${item.label} back for`}
                        />
                    );
                })()}
        </Card>
    );
}
