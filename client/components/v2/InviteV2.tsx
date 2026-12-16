"use client";

// An invite's page in the v2 design: the link front and centre with how many
// uses are left and a QR code, then everyone who used it, each row with its own
// buttons. The header (code, one status, Copy link / Edit / ⋯) comes from
// V2DetailHead; the page keeps the data, the handlers and the modals.

import { ArrowTopRightOnSquareIcon, CheckIcon, ClipboardIcon } from "@heroicons/react/24/outline";
import { formatDistanceToNow } from "date-fns";
import { UserAvatar } from "@/components/ui";
import { ArrangeSection } from "@/components/ui/Arrange";
import { toast } from "@/components/ui/Toast";
import type { InviteRequest } from "@/lib/api";
import type { PageArrange } from "@/lib/arrange";
import { copyToClipboard } from "@/lib/clipboard";
import { displayEmail } from "@/lib/providers";
import { V2Button, V2Status, type V2Tone } from "./V2Bits";

export type InviteState = "open" | "ended" | "full" | "off";

export const INVITE_STATE_WORDS: Record<InviteState, { tone: V2Tone; words: string }> = {
    ended: { tone: "bad", words: "Ended" },
    full: { tone: "warn", words: "All used" },
    off: { tone: "off", words: "Switched off" },
    open: { tone: "live", words: "Open" },
};

export function InviteStatus({ state }: { state: InviteState }) {
    const s = INVITE_STATE_WORDS[state];
    return <V2Status tone={s.tone}>{s.words}</V2Status>;
}

/** "ends in 3 days", "ended 2 days ago" or "never ends". */
export function inviteEnds(expiresAt: string | null | undefined): string {
    if (!expiresAt) {
        return "never ends";
    }
    const d = new Date(expiresAt);
    const rel = formatDistanceToNow(d, { addSuffix: true });
    return d.getTime() < Date.now() ? `ended ${rel}` : `ends ${rel}`;
}

function ago(iso: string | undefined | null): string {
    if (!iso) {
        return "";
    }
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
}

/** The status of one person's request, in words. */
function requestWords(r: InviteRequest): {
    words: string;
    tone: "warn" | "muted" | "bad";
    when: string;
} {
    switch (r.status) {
        case "pending":
            return { tone: "warn", when: `asked ${ago(r.createdAt)}`, words: "Wants to join" };
        case "joined":
            return { tone: "muted", when: ago(r.respondedAt || r.createdAt), words: "Joined" };
        case "accepted":
            return {
                tone: "muted",
                when: ago(r.respondedAt || r.createdAt),
                words: "Approved, not signed in yet",
            };
        case "rejected":
            return { tone: "bad", when: ago(r.respondedAt || r.createdAt), words: "Rejected" };
        default:
            return { tone: "muted", when: ago(r.createdAt), words: String(r.status) };
    }
}

const TONE_COLOR = {
    bad: "var(--color-error, #ef4444)",
    muted: "var(--color-text-muted)",
    warn: "var(--color-warning, #f59e0b)",
};

interface Props {
    arrange: PageArrange;
    inviteUrl: string;
    max: number | null;
    onAccept: (id: string) => void;
    onReject: (id: string) => void;
    onRemove: (request: InviteRequest) => void;
    requests: InviteRequest[];
    used: number;
}

export function InviteV2({
    arrange,
    inviteUrl,
    used,
    max,
    requests,
    onAccept,
    onReject,
    onRemove,
}: Props) {
    const pct = max ? Math.min(100, (used / max) * 100) : 0;
    const people = requests;

    const rowButtons = (r: InviteRequest) => {
        if (r.status === "pending") {
            return (
                <>
                    <V2Button onClick={() => onReject(r.id)}>Reject</V2Button>
                    <V2Button
                        icon={<CheckIcon className="h-4 w-4" />}
                        onClick={() => onAccept(r.id)}
                        primary
                    >
                        Approve
                    </V2Button>
                </>
            );
        }
        if (r.status === "rejected") {
            return <V2Button onClick={() => onAccept(r.id)}>Undo</V2Button>;
        }
        if (r.status === "accepted" || r.status === "joined") {
            return (
                <>
                    {r.status === "accepted" && r.oauthLink && (
                        <V2Button
                            icon={<ClipboardIcon className="h-4 w-4" />}
                            onClick={() => {
                                if (r.oauthLink) {
                                    copyToClipboard(r.oauthLink);
                                }
                                toast.success("Sign-in link copied");
                            }}
                        >
                            Copy sign-in link
                        </V2Button>
                    )}
                    <V2Button onClick={() => onRemove(r)}>Remove</V2Button>
                </>
            );
        }
        return null;
    };

    return (
        <div className="flex flex-col gap-6">
            {arrange.shown.map((id) =>
                id === "link" ? (
                    <ArrangeSection
                        arrange={arrange}
                        id="link"
                        key={id}
                        label="Invite link"
                        noun="section"
                        title="Invite link"
                    >
                        <div className="v2-box v2-box-pad flex flex-wrap items-center gap-4">
                            <div className="min-w-[240px] flex-1">
                                <div className="text-[12.5px] text-muted">Send this link</div>
                                <div
                                    className="mt-1 break-all font-mono text-[15px] text-default"
                                    data-testid="invite-url"
                                >
                                    {inviteUrl}
                                </div>
                                {max ? (
                                    <div
                                        aria-valuemax={max}
                                        aria-valuemin={0}
                                        aria-valuenow={used}
                                        className="mt-3.5 h-2 overflow-hidden rounded-full"
                                        role="progressbar"
                                        style={{ background: "var(--color-surface-elevated)" }}
                                    >
                                        <div
                                            className="h-full"
                                            style={{
                                                background:
                                                    "linear-gradient(90deg, var(--color-primary), var(--color-secondary))",
                                                width: `${pct}%`,
                                            }}
                                        />
                                    </div>
                                ) : null}
                                <div className="mt-1.5 text-[12.5px] text-muted">
                                    {max ? `${used} of ${max} used` : `${used} used · no limit`}
                                </div>
                            </div>
                            {/* Served by /api/qr; white behind it keeps it scannable on dark themes. */}
                            <div className="shrink-0 rounded-xl bg-white p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    alt="QR code for this invite link"
                                    height={96}
                                    src={`/api/qr?data=${encodeURIComponent(inviteUrl)}`}
                                    width={96}
                                />
                            </div>
                        </div>
                    </ArrangeSection>
                ) : (
                    <ArrangeSection
                        arrange={arrange}
                        id="people"
                        key={id}
                        label="People who used it"
                        meta={String(people.length)}
                        noun="section"
                        title="People who used it"
                    >
                        {people.length > 0 ? (
                            <div className="v2-list">
                                {people.map((r) => {
                                    const name = r.username || displayEmail(r.email);
                                    const w = requestWords(r);
                                    return (
                                        <div className="v2-row flex-wrap" key={r.id}>
                                            <UserAvatar
                                                email={r.email}
                                                name={name}
                                                size="md"
                                                userId={r.id}
                                            />
                                            <div className="min-w-[140px] flex-1">
                                                <div className="truncate font-semibold text-default">
                                                    {name}
                                                </div>
                                                <div
                                                    className="text-[12.5px]"
                                                    style={{ color: TONE_COLOR[w.tone] }}
                                                >
                                                    {w.words}
                                                    {w.when && (
                                                        <span className="text-muted">
                                                            {" "}
                                                            · {w.when}
                                                        </span>
                                                    )}
                                                </div>
                                                {r.oauthCode && r.status === "accepted" && (
                                                    <div className="mt-1 flex items-center gap-2">
                                                        <code className="rounded bg-surface-hover px-2 py-0.5 font-mono text-default text-xs">
                                                            {r.oauthCode}
                                                        </code>
                                                        {r.oauthLink && (
                                                            <a
                                                                className="flex items-center gap-1 text-primary text-xs"
                                                                href={r.oauthLink}
                                                                rel="noopener noreferrer"
                                                                target="_blank"
                                                            >
                                                                Open link{" "}
                                                                <ArrowTopRightOnSquareIcon className="h-3 w-3" />
                                                            </a>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                {rowButtons(r)}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="v2-box v2-box-pad py-8 text-center text-muted">
                                Nobody has used this invite yet
                            </div>
                        )}
                    </ArrangeSection>
                )
            )}
        </div>
    );
}
