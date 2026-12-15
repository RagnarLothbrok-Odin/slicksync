"use client";

import type { ReactNode } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVLink } from "@/components/tv/TVLink";
import { useTVStops } from "@/components/tv/useTVModal";
import { PubButton, PubOutcome, type PubTone } from "@/components/v2/PublicV2";

type StatusType =
    | "pending"
    | "accepted"
    | "rejected"
    | "completed"
    | "error"
    | "disabled"
    | "expired"
    | "email-mismatch"
    | "not-found";

interface StatusCardProps {
    children?: ReactNode;
    footer?: ReactNode;
    title: string;
    type: StatusType;
}

// One coloured dot per way an invite (or a removal) can end.
const TONE: Record<StatusType, PubTone> = {
    accepted: "ok",
    completed: "ok",
    disabled: "off",
    "email-mismatch": "warn",
    error: "bad",
    expired: "warn",
    "not-found": "off",
    pending: "warn",
    rejected: "bad",
};

/**
 * Status card for displaying various states in the invite flow: a coloured
 * dot, the title, a line in plain words and, where it helps, one button.
 */
export function StatusCard({ type, title, children, footer }: StatusCardProps) {
    return (
        <PubOutcome action={footer} pulse={type === "pending"} title={title} tone={TONE[type]}>
            {children}
        </PubOutcome>
    );
}

/** A card's one button; on a TV a remote stop, OK doing what a click does. */
function RetryButton({ onRetry, children }: { onRetry: () => void; children: ReactNode }) {
    const isTV = useTVStops();
    const button = (
        <PubButton onClick={onRetry} tabIndex={isTV ? -1 : undefined}>
            {children}
        </PubButton>
    );
    return isTV ? (
        <TVFocusable className="block" onEnterPress={onRetry}>
            {button}
        </TVFocusable>
    ) : (
        button
    );
}

/**
 * Preset status cards for common states
 */
export const StatusCards = {
    Completed: () => (
        <StatusCard
            footer={
                <TVLink className="block" href="/login">
                    <PubButton primary>Open SlickSync</PubButton>
                </TVLink>
            }
            title="You’re in"
            type="completed"
        >
            <p>Your addons are on their way to your app.</p>
        </StatusCard>
    ),

    Disabled: () => (
        <StatusCard title="This link has ended" type="disabled">
            <p>Ask for a new one.</p>
        </StatusCard>
    ),

    EmailMismatch: ({ onRetry }: { onRetry?: () => void } = {}) => (
        <StatusCard
            footer={onRetry ? <RetryButton onRetry={onRetry}>Try again</RetryButton> : undefined}
            title="That’s a different account"
            type="email-mismatch"
        >
            <p>Sign in with the account you started with.</p>
        </StatusCard>
    ),

    NotFound: () => (
        <StatusCard title="This link isn’t right" type="not-found">
            <p>It doesn&rsquo;t exist, or was switched off.</p>
        </StatusCard>
    ),

    OAuthExpired: ({ onRetry }: { onRetry?: () => void } = {}) => (
        <StatusCard
            footer={onRetry ? <RetryButton onRetry={onRetry}>New link</RetryButton> : undefined}
            title="The sign-in link ran out"
            type="expired"
        >
            <p>Get a fresh one and try again.</p>
        </StatusCard>
    ),
    Pending: () => (
        <StatusCard title="Waiting for a yes" type="pending">
            <p>We&rsquo;ll let you in as soon as they approve. You can close this page.</p>
        </StatusCard>
    ),

    Rejected: () => (
        <StatusCard title="Not this time" type="rejected">
            <p>The person who runs it said no. Ask them if you think it&rsquo;s a mistake.</p>
        </StatusCard>
    ),
};
