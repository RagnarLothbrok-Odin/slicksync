"use client";

// The v2 look of every "are you sure" window (ConfirmModal in ui/Modal.tsx
// draws this when Page design is v2): an icon for what kind of question it
// is, the title, what happens, an optional note on how to undo it, and
// buttons that name the thing. On a phone the buttons stack with the safe one
// at the bottom, nearest the thumb.

import {
    ClockIcon,
    ExclamationTriangleIcon,
    QuestionMarkCircleIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import type { ReactNode } from "react";

type Variant = "danger" | "warning" | "default";

const GENERIC_CONFIRM = /^(confirm|delete|remove|yes|ok|continue)$/i;
const GENERIC_CANCEL = /^cancel$/i;

/** "Delete Sarah?" -> "Delete Sarah". Long titles are not worth a button. */
function nameFromTitle(title: string): string | null {
    const t = title.replace(/[?!.…]+$/, "").trim();
    return t && t.length <= 30 ? t : null;
}

/**
 * Buttons that name the thing. Only a generic label the caller passed
 * ("Confirm", "Delete", "Remove") is replaced, using the title's own words;
 * anything specific is left exactly as the caller wrote it.
 */
export function v2ConfirmLabels(
    title: string,
    confirmText: string,
    cancelText: string,
    variant: Variant
) {
    let confirm = confirmText;
    let cancel = cancelText;
    const named = nameFromTitle(title);
    if (
        named &&
        GENERIC_CONFIRM.test(confirmText.trim()) &&
        /^(delete|remove|reset|clear|undo|export)\b/i.test(named)
    ) {
        confirm = named;
    }
    if (named && variant === "danger" && GENERIC_CANCEL.test(cancelText.trim())) {
        const m = named.match(/^(?:delete|remove)\s+(.+)$/i);
        if (m) {
            cancel = `Keep ${m[1]}`;
        }
    }
    return { cancel, confirm };
}

export function ConfirmV2Body({
    title,
    description,
    note,
    icon,
    variant,
    confirmText,
    cancelText,
    isLoading,
    onClose,
    onConfirm,
}: {
    title: string;
    description: string;
    note?: string;
    icon?: ReactNode;
    variant: Variant;
    confirmText: string;
    cancelText: string;
    isLoading?: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) {
    const tone =
        variant === "danger"
            ? "var(--color-error, #ef4444)"
            : variant === "warning"
              ? "var(--color-warning, #f59e0b)"
              : "var(--color-primary)";
    const labels = v2ConfirmLabels(title, confirmText, cancelText, variant);
    const Icon =
        variant === "danger"
            ? TrashIcon
            : variant === "warning"
              ? ExclamationTriangleIcon
              : QuestionMarkCircleIcon;
    return (
        <div className="v2-confirm">
            <div className="flex items-start gap-3.5">
                <span
                    aria-hidden="true"
                    className="flex shrink-0 items-center justify-center rounded-xl"
                    style={{
                        background: `color-mix(in srgb, ${tone} 16%, transparent)`,
                        color: tone,
                        height: 42,
                        width: 42,
                    }}
                >
                    {icon ?? <Icon className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1 pr-6">
                    <div
                        className="font-bold text-[19px] leading-snug"
                        style={{ color: "var(--color-text)" }}
                    >
                        {title}
                    </div>
                    <p
                        className="mt-2 text-sm leading-relaxed"
                        style={{ color: "var(--color-text)" }}
                    >
                        {description}
                    </p>
                    {note && (
                        <div
                            className="mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-[13px]"
                            style={{ background: "var(--color-surface-hover)" }}
                        >
                            <ClockIcon
                                className="mt-0.5 h-4 w-4 shrink-0"
                                style={{ color: "var(--color-text-muted)" }}
                            />
                            <span>{note}</span>
                        </div>
                    )}
                </div>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                    className="v2-btn justify-center"
                    disabled={isLoading}
                    onClick={onClose}
                    style={{ padding: "10px 16px" }}
                    type="button"
                >
                    {labels.cancel}
                </button>
                <button
                    className="v2-btn justify-center"
                    disabled={isLoading}
                    onClick={onConfirm}
                    style={{
                        background: tone,
                        borderColor: "transparent",
                        color: "#fff",
                        padding: "10px 16px",
                    }}
                    type="button"
                >
                    {isLoading ? "Processing..." : labels.confirm}
                </button>
            </div>
        </div>
    );
}
