"use client";

// The member home page's lines under the greeting: what is wrong with their
// setup and how to fix it (with Sign in again), the "Your access ends" line,
// and the short notes the admin or an automation left for them. Each is a
// plain line a person can read without hovering anything; the notes are put
// away with their own button. Server side: utils/memberSetup.js.

import {
    CalendarDaysIcon,
    ChatBubbleLeftEllipsisIcon,
    ExclamationCircleIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { useIsTV } from "@/lib/hooks/useIsTV";
import type { HomeStatusResponse } from "@/lib/user-api";

/** Signing in again: their stored sign-in is dead, so the page starts over on the right app. */
export function signInAgainUrl(app: string): string {
    return `/login?app=${encodeURIComponent(app)}`;
}

function Line({
    tone,
    icon,
    children,
}: {
    tone: "error" | "warning" | "primary";
    icon: ReactNode;
    children: ReactNode;
}) {
    const color = tone === "primary" ? "var(--color-text)" : `var(--color-${tone})`;
    return (
        <div
            className="mb-3 flex flex-wrap items-center gap-3 rounded-xl px-4 py-3"
            role="status"
            style={{
                background: `color-mix(in srgb, var(--color-${tone}) 12%, transparent)`,
                border: `1px solid color-mix(in srgb, var(--color-${tone}) 40%, transparent)`,
                color,
            }}
        >
            {icon}
            {children}
        </div>
    );
}

export function HomeStatusBanners({
    home,
    onSignInAgain,
    onDismiss,
}: {
    home: HomeStatusResponse | null;
    onSignInAgain: (app: string) => void;
    onDismiss: (id: string) => void;
}) {
    const isTV = useIsTV();
    if (!home) {
        return null;
    }
    const { status, access, messages } = home;
    const hasAny = status.state !== "ok" || !!access || messages.length > 0;
    if (!hasAny) {
        return null;
    }

    const signInButton = (
        <button
            className="whitespace-nowrap rounded-full px-3 py-1.5 font-medium text-sm transition-opacity hover:opacity-90"
            onClick={() => onSignInAgain(status.app)}
            style={{ background: "var(--color-primary)", color: "white" }}
            type="button"
        >
            Sign in again
        </button>
    );
    const endsOn = access
        ? new Date(access.endsAt).toLocaleDateString(undefined, {
              day: "numeric",
              month: "long",
              weekday: "long",
          })
        : "";

    return (
        <div className="mb-6">
            {status.state !== "ok" && status.reason && (
                <Line icon={<ExclamationCircleIcon className="h-5 w-5 shrink-0" />} tone="error">
                    <p className="min-w-0 flex-1 basis-[12rem] text-sm">{status.reason}</p>
                    {status.signInAgain &&
                        (isTV ? (
                            <TVFocusable onEnterPress={() => onSignInAgain(status.app)}>
                                {signInButton}
                            </TVFocusable>
                        ) : (
                            signInButton
                        ))}
                </Line>
            )}
            {access && (
                <Line icon={<CalendarDaysIcon className="h-5 w-5 shrink-0" />} tone="warning">
                    <p className="min-w-0 flex-1 text-sm">Your access ends {endsOn}.</p>
                </Line>
            )}
            {messages.map((m) => {
                const put = (
                    <button
                        aria-label="Put this away"
                        className="-mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-hover hover:text-default"
                        onClick={() => onDismiss(m.id)}
                        type="button"
                    >
                        <XMarkIcon className="h-4 w-4" />
                    </button>
                );
                return (
                    <Line
                        icon={
                            <ChatBubbleLeftEllipsisIcon className="h-5 w-5 shrink-0 text-muted" />
                        }
                        key={m.id}
                        tone="primary"
                    >
                        <p className="min-w-0 flex-1 break-words text-sm">{m.text}</p>
                        {isTV ? (
                            <TVFocusable onEnterPress={() => onDismiss(m.id)}>{put}</TVFocusable>
                        ) : (
                            put
                        )}
                    </Line>
                );
            })}
        </div>
    );
}
