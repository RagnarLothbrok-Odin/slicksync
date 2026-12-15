"use client";

// What "Check my setup" found, as a short list: a green tick or a red cross, a
// label and a plain-words detail, with Sign in again under the one it fixes.
// An anchored popup under the button on a computer and a phone; a window on a
// TV, where the remote moves through a window's buttons (components/ui/Modal).
// Closes by its X, Escape, a press outside, or Back.

import { CheckCircleIcon, XCircleIcon } from "@heroicons/react/20/solid";
import type { RefObject } from "react";
import { Modal } from "@/components/ui/Modal";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import { useIsTV } from "@/lib/hooks/useIsTV";
import type { SetupCheckResult } from "@/lib/user-api";

function whenLabel(checkedAt: string): string {
    const mins = Math.floor((Date.now() - new Date(checkedAt).getTime()) / 60_000);
    if (!Number.isFinite(mins) || mins < 1) {
        return "Checked just now";
    }
    return mins === 1 ? "Checked a minute ago" : `Checked ${mins} minutes ago`;
}

function Body({
    result,
    app,
    onSignInAgain,
}: {
    result: SetupCheckResult;
    app: string;
    onSignInAgain: (app: string) => void;
}) {
    return (
        <div>
            <div className="mt-1">
                {result.results.map((r) => (
                    <div className="flex items-start gap-2.5 py-1.5" key={r.key}>
                        {r.ok ? (
                            <CheckCircleIcon
                                aria-label="Fine"
                                className="mt-0.5 h-4 w-4 shrink-0"
                                style={{ color: "var(--color-success)" }}
                            />
                        ) : (
                            <XCircleIcon
                                aria-label="Not working"
                                className="mt-0.5 h-4 w-4 shrink-0"
                                style={{ color: "var(--color-error)" }}
                            />
                        )}
                        <div className="min-w-0 flex-1">
                            <p className="font-medium text-default text-sm">{r.label}</p>
                            <p className="break-words text-muted text-xs">{r.detail}</p>
                            {r.action === "signin" && (
                                <button
                                    className="mt-2 rounded-full px-3 py-1.5 font-medium text-xs"
                                    onClick={() => onSignInAgain(app)}
                                    style={{ background: "var(--color-primary)", color: "white" }}
                                    type="button"
                                >
                                    Sign in again
                                </button>
                            )}
                        </div>
                    </div>
                ))}
            </div>
            {result.adminTold && (
                <p className="mt-2 border-default border-t pt-2 text-muted text-xs">
                    Your admin has been told too.
                </p>
            )}
        </div>
    );
}

export function SetupCheckPopup({
    anchorRef,
    result,
    onClose,
    onSignInAgain,
}: {
    anchorRef: RefObject<HTMLElement | null>;
    result: SetupCheckResult;
    onClose: () => void;
    onSignInAgain: (app: string) => void;
}) {
    const isTV = useIsTV();
    const title = whenLabel(result.checkedAt);
    const app = result.status.app;
    if (isTV) {
        return (
            <Modal isOpen onClose={onClose} size="sm" title={title}>
                <Body app={app} onSignInAgain={onSignInAgain} result={result} />
            </Modal>
        );
    }
    return (
        <AnchoredPopup
            align="end"
            anchorRef={anchorRef}
            caret
            onClose={onClose}
            title={title}
            width={330}
        >
            <Body app={app} onSignInAgain={onSignInAgain} result={result} />
        </AnchoredPopup>
    );
}
