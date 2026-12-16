"use client";

// The one screen a page shows when it couldn't load (LoadError), and the one
// it shows when there's nothing to list yet (EmptyState). Same layout for
// both: an icon tile, a plain title, one line, and an optional button.
// LoadError keeps the technical text folded away under Details, so a
// provider's own message or an address never sits on the page by default.

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { Button } from "@/components/ui/Button";
import { useIsTV } from "@/lib/hooks/useIsTV";

function StateFrame({
    icon,
    tone,
    title,
    line,
    note,
    action,
    children,
}: {
    icon: ReactNode;
    tone: "error" | "neutral";
    title: string;
    line?: ReactNode;
    /** A small line between the sentence and the button. */
    note?: ReactNode;
    action?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <div className="px-4 py-14 text-center">
            <div
                className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${tone === "error" ? "bg-error-muted text-error" : "bg-surface-hover text-subtle"}`}
            >
                {icon}
            </div>
            <h3 className="mt-4 mb-1.5 font-semibold text-default text-lg">{title}</h3>
            {line && <p className="mx-auto max-w-sm text-muted text-sm leading-relaxed">{line}</p>}
            {note}
            {action && <div className="mt-5 flex justify-center">{action}</div>}
            {children}
        </div>
    );
}

// A failed load tries again on its own a few times (5, 10, then 15 seconds),
// then waits for Try again. The count lives in sessionStorage so a retry that
// remounts this screen, or the default page reload, keeps counting; it starts
// over once two minutes pass without an automatic try.
const AUTO_TRIES = 3;
const STREAK_MS = 2 * 60 * 1000;

function triesSoFar(key: string): number {
    try {
        const s = JSON.parse(sessionStorage.getItem(key) || "null") as {
            n?: number;
            at?: number;
        } | null;
        if (
            s &&
            typeof s.n === "number" &&
            typeof s.at === "number" &&
            Date.now() - s.at < STREAK_MS
        ) {
            return s.n;
        }
    } catch {
        /* storage blocked: every screen starts fresh */
    }
    return 0;
}

/** Seconds until the next automatic try, or null when there is none to come. */
function useAutoRetry(what: string, retry: () => void): number | null {
    const [left, setLeft] = useState<number | null>(null);
    const retryRef = useRef(retry);
    useEffect(() => {
        retryRef.current = retry;
    }, [retry]);
    useEffect(() => {
        const key = `slicksync-autoretry:${what}`;
        const n = triesSoFar(key);
        if (n >= AUTO_TRIES) {
            return;
        }
        let s = 5 * (n + 1);
        const start = window.setTimeout(() => setLeft(s), 0);
        const tick = window.setInterval(() => {
            s -= 1;
            if (s > 0) {
                setLeft(s);
                return;
            }
            window.clearInterval(tick);
            setLeft(null);
            try {
                sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), n: n + 1 }));
            } catch {
                /* fine */
            }
            retryRef.current();
        }, 1000);
        return () => {
            window.clearTimeout(start);
            window.clearInterval(tick);
        };
    }, [what]);
    return left;
}

/** "Couldn't load your …" with Try again, and the raw error folded under Details. */
export function LoadError({
    what,
    error,
    onRetry,
    line,
}: {
    /** Finishes the title: "Couldn't load {what}", e.g. "your addons". */
    what: string;
    /** The underlying error; only its text is shown, and only under Details. */
    error?: unknown;
    /** Defaults to reloading the page. */
    onRetry?: () => void;
    /** Replaces the default "what to try" sentence. */
    line?: ReactNode;
}) {
    const isTV = useIsTV();
    const retry = onRetry ?? (() => window.location.reload());
    const details = error instanceof Error ? error.message : typeof error === "string" ? error : "";
    const button = (
        <Button onClick={retry} variant="primary">
            Try again
        </Button>
    );
    const left = useAutoRetry(what, retry);
    return (
        <StateFrame
            action={
                isTV ? (
                    <TVFocusable className="inline-block" onEnterPress={retry}>
                        {button}
                    </TVFocusable>
                ) : (
                    button
                )
            }
            icon={<ExclamationTriangleIcon className="h-7 w-7" />}
            line={
                line ??
                "SlickSync couldn’t reach what it needed. Check your connection, then try again."
            }
            note={
                left !== null && (
                    <p className="mt-3 flex items-center justify-center gap-1.5 text-muted text-xs">
                        <svg
                            aria-hidden
                            className="h-3.5 w-3.5 animate-spin"
                            fill="none"
                            viewBox="0 0 24 24"
                        >
                            <circle
                                cx="12"
                                cy="12"
                                r="9"
                                stroke="currentColor"
                                strokeOpacity=".25"
                                strokeWidth="3"
                            />
                            <path
                                d="M21 12a9 9 0 0 0-9-9"
                                stroke="currentColor"
                                strokeLinecap="round"
                                strokeWidth="3"
                            />
                        </svg>
                        Trying again in {left} s…
                    </p>
                )
            }
            title={`Couldn’t load ${what}`}
            tone="error"
        >
            {details && !isTV && (
                <details className="load-details mx-auto mt-4 max-w-md text-left">
                    <summary className="cursor-pointer select-none text-center text-muted text-xs">
                        Details
                    </summary>
                    <code className="mt-2 block whitespace-pre-wrap break-all rounded-lg border border-default bg-surface-hover px-3 py-2 font-mono text-muted text-xs">
                        {details}
                    </code>
                </details>
            )}
        </StateFrame>
    );
}

function errorText(error: unknown): string {
    return error instanceof Error ? error.message : typeof error === "string" ? error : "";
}

function DetailsFold({ text, className = "" }: { text: string; className?: string }) {
    return (
        <details className={`load-details ${className}`}>
            <summary className="cursor-pointer select-none text-muted text-xs">Details</summary>
            <code className="mt-1.5 block whitespace-pre-wrap break-all rounded-lg border border-default bg-surface-hover px-2.5 py-1.5 font-mono text-muted text-xs">
                {text}
            </code>
        </details>
    );
}

/** A page that still shows what it has, but part of it failed: a banner on top. */
export function LoadBanner({
    title,
    line,
    error,
    onRetry,
    className = "",
}: {
    title: string;
    line?: ReactNode;
    error?: unknown;
    onRetry: () => void;
    className?: string;
}) {
    const isTV = useIsTV();
    const details = errorText(error);
    const button = (
        <Button onClick={onRetry} size="sm" variant="ghost">
            Try again
        </Button>
    );
    return (
        <div
            className={`flex flex-wrap items-start gap-3 rounded-xl border border-error bg-error-muted p-4 text-sm sm:flex-nowrap ${className}`}
        >
            <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-error" />
            <div className="min-w-0 flex-1">
                <p className="font-semibold text-error">{title}</p>
                {line && <p className="mt-0.5 text-muted">{line}</p>}
                {details && !isTV && <DetailsFold className="mt-2" text={details} />}
            </div>
            <div className="ml-8 shrink-0 sm:ml-0">
                {isTV ? <TVFocusable onEnterPress={onRetry}>{button}</TVFocusable> : button}
            </div>
        </div>
    );
}

/** A small panel or popup that couldn't load: one line, Try again, folded Details. */
export function LoadErrorInline({
    error,
    onRetry,
    what = "this",
}: {
    error?: unknown;
    onRetry?: () => void;
    /** "Couldn't load {what}." */
    what?: string;
}) {
    const isTV = useIsTV();
    const details = errorText(error);
    return (
        <div className="flex items-start gap-2 text-default text-sm">
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-error" />
            <div className="min-w-0">
                <span>Couldn’t load {what}.</span>
                {onRetry &&
                    (isTV ? (
                        <TVFocusable inline onEnterPress={onRetry}>
                            <button
                                className="ml-1.5 font-medium text-primary"
                                onClick={onRetry}
                                type="button"
                            >
                                Try again
                            </button>
                        </TVFocusable>
                    ) : (
                        <button
                            className="ml-1.5 font-medium text-primary hover:underline"
                            onClick={onRetry}
                            type="button"
                        >
                            Try again
                        </button>
                    ))}
                {details && !isTV && <DetailsFold className="mt-1.5" text={details} />}
            </div>
        </div>
    );
}

/** Nothing to list yet: neutral colours, the page's own wording. */
export function EmptyState({
    icon,
    title,
    line,
    action,
}: {
    icon: ReactNode;
    title: string;
    line?: ReactNode;
    action?: ReactNode;
}) {
    return <StateFrame action={action} icon={icon} line={line} title={title} tone="neutral" />;
}
