"use client";

// What Reload All found, said once it finishes: a toast with the counts, and a
// small popup under the button listing each addon that changed or failed.
// Shared by the Addons page and the Tasks page (both call POST
// /addons/reload-all, one server path that runs a few addons at a time).

import { CheckIcon, MinusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { toast } from "@/components/ui/Toast";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import type { ReloadAllResult } from "@/lib/api";
import { useIsTV } from "@/lib/hooks/useIsTV";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Gained 2 catalogs: A, B" / "Lost 1 catalog: C", joined when an addon did both. */
function changeLine(r: ReloadAllResult["results"][number]): string {
    const parts: string[] = [];
    if (r.gained.length > 0) {
        parts.push(`Gained ${plural(r.gained.length, "catalog")}: ${r.gained.join(", ")}`);
    }
    if (r.lost.length > 0) {
        parts.push(`Lost ${plural(r.lost.length, "catalog")}: ${r.lost.join(", ")}`);
    }
    return parts.length > 0 ? parts.join(". ") : "Updated";
}

/** The toast: "Reloaded 3 addons: 2 changed, 1 failed", or "..., nothing changed". */
export function showReloadAllToast(result: ReloadAllResult) {
    if (result.total === 0) {
        toast.success("Nothing to reload", {
            line: result.skipped > 0 ? "Every addon is switched off." : "There are no addons yet.",
        });
        return;
    }
    const counts: string[] = [];
    if (result.changed > 0) {
        counts.push(`${result.changed} changed`);
    }
    if (result.failed > 0) {
        counts.push(`${result.failed} failed`);
    }
    const message =
        counts.length > 0
            ? `Reloaded ${plural(result.total, "addon")}: ${counts.join(", ")}`
            : `Reloaded ${plural(result.total, "addon")}, nothing changed`;
    if (result.failed === result.total) {
        toast.error(message);
    } else {
        toast.success(message);
    }
}

export function ReloadAllPopup({
    anchorRef,
    result,
    onClose,
}: {
    anchorRef: React.RefObject<HTMLElement | null>;
    result: ReloadAllResult;
    onClose: () => void;
}) {
    const isTV = useIsTV();
    const rows = result.results.filter((r) => !r.ok || r.changed);
    const sub = `Just now · all ${plural(result.total, "addon")}, a few at a time${result.skipped > 0 ? `, ${result.skipped} switched off and skipped` : ""}`;
    return (
        <AnchoredPopup
            align="end"
            anchorRef={anchorRef}
            caret
            closeButton={false}
            label="Reload All"
            onClose={onClose}
            remote
            width={360}
        >
            <div className="font-bold text-[15px] text-default">Reload All</div>
            <div className="mt-0.5 border-default border-b pb-3 text-subtle text-xs">{sub}</div>
            <ul className="mt-2.5 flex flex-col gap-2.5">
                {rows.length === 0 && <li className="text-[13px] text-muted">Nothing changed.</li>}
                {rows.map((r, i) => (
                    <li className="flex items-start gap-2.5" key={`${r.name}-${i}`}>
                        {r.ok ? (
                            <CheckIcon
                                aria-label="Changed"
                                className="mt-0.5 h-4 w-4 shrink-0 text-success"
                            />
                        ) : (
                            <XMarkIcon
                                aria-label="Failed"
                                className="mt-0.5 h-4 w-4 shrink-0 text-error"
                            />
                        )}
                        <div className="min-w-0">
                            <div className="break-words font-semibold text-[13.5px] text-default">
                                {r.name}
                            </div>
                            <div className="break-words text-muted text-xs">
                                {r.ok ? changeLine(r) : `Failed: ${r.reason || "it didn’t reload"}`}
                            </div>
                        </div>
                    </li>
                ))}
                {result.synced && (
                    <li className="flex items-start gap-2.5 text-[13px] text-muted">
                        <MinusIcon aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>Groups synced once at the end</span>
                    </li>
                )}
            </ul>
            {isTV && (
                <button
                    className="mt-3 w-full rounded-xl bg-surface-hover px-3 py-2 font-semibold text-default text-sm"
                    onClick={onClose}
                    type="button"
                >
                    Close
                </button>
            )}
        </AnchoredPopup>
    );
}
