"use client";

// Invitations in the v2 page design: people waiting to join come first with
// Approve and Reject; open invites show their code, the group they join,
// uses left and when they end, with Copy link. Both sections can be moved,
// folded and hidden, and single invites hidden, through Arrange.

import {
    ArrowTopRightOnSquareIcon,
    ClipboardDocumentIcon,
    DocumentDuplicateIcon,
    EyeIcon,
    LinkIcon,
    PencilSquareIcon,
    QrCodeIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserAvatar } from "@/components/ui";
import { ArrangeSection } from "@/components/ui/Arrange";
import { ShareButton } from "@/components/ui/ShareButton";
import type { PageArrange } from "@/lib/arrange";
import { formatRelativeTime } from "@/lib/relativeTime";
import { GroupPicture } from "./GroupPicture";
import { V2Button, V2Card, type V2CardMenuItem, V2Grid, V2Item, V2List, V2Status } from "./V2Bits";

export interface V2Request {
    createdAt: string;
    email?: string;
    groupName?: string;
    id: string;
    invitationId: string;
    name: string;
    status: "pending" | "accepted";
}

export interface V2Invite {
    /** Approves a sign-in at once (the server only allows it with a limit or an end date). */
    autoApprove?: boolean;
    code: string;
    expiresAt?: string;
    groupAvatarUrl?: string | null;
    groupColorIndex?: number;
    groupMissing?: boolean;
    groupName?: string;
    id: string;
    isActive: boolean;
    maxUses?: number;
    name?: string;
    uses: number;
}

export const INVITE_SECTIONS = [
    { key: "s:waiting", label: "Waiting for you" },
    { key: "s:invites", label: "Invites" },
] as const;

function ends(inv: V2Invite, now: number) {
    if (!inv.expiresAt) {
        return { over: false, text: "Never ends" };
    }
    const t = new Date(inv.expiresAt).getTime();
    if (!Number.isFinite(t)) {
        return { over: false, text: "Never ends" };
    }
    if (t <= now) {
        return { over: true, text: "Ended" };
    }
    const days = Math.round((t - now) / 86_400_000);
    if (days >= 2) {
        return { over: false, text: `Ends in ${days} days` };
    }
    const hours = Math.round((t - now) / 3_600_000);
    if (hours >= 20) {
        return { over: false, text: "Ends tomorrow" };
    }
    return { over: false, text: hours >= 1 ? `Ends in ${hours} h` : "Ends within the hour" };
}

function usesText(inv: V2Invite) {
    return inv.maxUses ? `${inv.uses} of ${inv.maxUses} used` : `${inv.uses} used`;
}

export function InvitationsV2({
    requests,
    invites,
    arrange,
    inviteArrange,
    view,
    busy,
    onApprove,
    onReject,
    onCopy,
    onEdit,
    onDuplicate,
    onCopyCode,
    onShowQr,
    onDelete,
    now,
}: {
    requests: V2Request[];
    invites: V2Invite[];
    arrange: PageArrange;
    inviteArrange: PageArrange;
    view: "grid" | "list";
    busy: Set<string>;
    onApprove: (r: V2Request) => void;
    onReject: (r: V2Request) => void;
    onCopy: (i: V2Invite) => void;
    onEdit: (i: V2Invite) => void;
    onDuplicate: (i: V2Invite) => void;
    onCopyCode: (i: V2Invite) => void;
    onShowQr: (i: V2Invite) => void;
    /** Asks first (the page's own confirm). */
    onDelete: (i: V2Invite) => void;
    now: number;
}) {
    const router = useRouter();
    const menu = (i: V2Invite): V2CardMenuItem[] => [
        {
            icon: <ArrowTopRightOnSquareIcon className="h-4 w-4" />,
            label: "Open",
            onClick: () => router.push(`/invitations/${i.id}`),
        },
        { icon: <PencilSquareIcon className="h-4 w-4" />, label: "Edit", onClick: () => onEdit(i) },
        {
            icon: <DocumentDuplicateIcon className="h-4 w-4" />,
            label: "Duplicate",
            onClick: () => onDuplicate(i),
        },
        {
            icon: <ClipboardDocumentIcon className="h-4 w-4" />,
            label: "Copy code",
            onClick: () => onCopyCode(i),
        },
        { icon: <QrCodeIcon className="h-4 w-4" />, label: "Show QR", onClick: () => onShowQr(i) },
        // The menu closes on any pick, so the second press is a second list: "Delete?" acts at once, then Undo.
        {
            danger: true,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Delete",
            sub: {
                items: [
                    {
                        danger: true,
                        icon: <TrashIcon className="h-4 w-4" />,
                        label: "Delete?",
                        onClick: () => onDelete(i),
                    },
                ],
                title: "Delete this invitation?",
            },
        },
    ];
    const hidden = new Set(inviteArrange.hidden);
    const hideBtn = (i: V2Invite) => (
        <button
            aria-label={`Hide ${i.code}`}
            className="arrange-icon"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                inviteArrange.hide(i.id);
            }}
            title="Hide on this page"
            type="button"
        >
            <EyeIcon className="h-4 w-4" />
        </button>
    );
    const reqButtons = (r: V2Request) =>
        r.status === "pending" ? (
            <span className="flex gap-2">
                <V2Button disabled={busy.has(r.id)} onClick={() => onReject(r)}>
                    Reject
                </V2Button>
                <V2Button disabled={busy.has(r.id)} onClick={() => onApprove(r)} primary>
                    Approve
                </V2Button>
            </span>
        ) : (
            <V2Button>Open</V2Button>
        );
    const asked = (r: V2Request) => formatRelativeTime(r.createdAt) ?? "just now";

    const reqTile = (r: V2Request) => (
        <Link className="v2-link" href={`/invitations/${r.invitationId}`} key={r.id}>
            <V2Card action={reqButtons(r)} footer="">
                <div className="flex min-w-0 items-center gap-3.5">
                    <UserAvatar email={r.email} name={r.name} size="lg" userId={r.id} />
                    <div className="min-w-0 flex-1">
                        <div className="min-w-0 break-words font-semibold text-[17px] text-default">
                            {r.name}
                        </div>
                        {r.status === "accepted" ? (
                            <div className="mt-1">
                                <V2Status tone="ok">Approved, waiting for them to sign in</V2Status>
                            </div>
                        ) : (
                            <div className="mt-1">
                                <V2Status tone="warn">Wants to join</V2Status>
                            </div>
                        )}
                    </div>
                </div>
                <div className="text-[13px] text-muted">
                    {r.groupName ? (
                        <>
                            Joins <b className="text-default">{r.groupName}</b> ·{" "}
                        </>
                    ) : null}
                    asked {asked(r)}
                </div>
            </V2Card>
        </Link>
    );
    const reqRow = (r: V2Request) => (
        <Link className="v2-row" href={`/invitations/${r.invitationId}`} key={r.id}>
            <UserAvatar email={r.email} name={r.name} size="md" userId={r.id} />
            <b className="fx-name w-[160px] shrink-0 truncate text-default">{r.name}</b>
            <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
                {r.status === "accepted"
                    ? "Approved, waiting for them to sign in"
                    : `wants to join${r.groupName ? ` ${r.groupName}` : ""}`}{" "}
                · {asked(r)}
            </span>
            {reqButtons(r)}
        </Link>
    );

    const inviteAction = (i: V2Invite) =>
        arrange.arranging ? (
            hideBtn(i)
        ) : (
            <>
                <V2Button icon={<LinkIcon className="h-4 w-4" />} onClick={() => onCopy(i)}>
                    Copy link
                </V2Button>
                <ShareButton
                    look="v2"
                    payload={{
                        text: i.name ? `Join ${i.name} on SlickSync` : "Join me on SlickSync",
                        title: "Join my SlickSync",
                        url: `${typeof window === "undefined" ? "" : window.location.origin}/invite/${i.code}`,
                    }}
                />
            </>
        );
    const bar = (i: V2Invite, h: string) =>
        i.groupName && !i.groupMissing ? (
            <GroupPicture
                avatarUrl={i.groupAvatarUrl}
                colorIndex={i.groupColorIndex}
                name={i.groupName}
                ring={false}
                size={h === "h-8" ? "md" : "lg"}
            />
        ) : (
            <span
                className={`${h === "h-8" ? "h-10 w-10" : "h-12 w-12"} shrink-0 rounded-[30%] border border-default border-dashed`}
            />
        );
    const joins = (i: V2Invite) =>
        i.groupMissing
            ? "Its group is gone"
            : i.groupName
              ? `Joins ${i.groupName}`
              : "Joins no group";
    const status = (i: V2Invite) => {
        const e = ends(i, now);
        if (!i.isActive) {
            return <V2Status tone="off">Switched off</V2Status>;
        }
        if (e.over) {
            return <V2Status tone="off">Ended</V2Status>;
        }
        if (i.maxUses && i.uses >= i.maxUses) {
            return <V2Status tone="off">All used</V2Status>;
        }
        return <V2Status tone="live">Open</V2Status>;
    };
    const invTile = (i: V2Invite) => (
        <V2Item
            arranging={arrange.arranging}
            href={`/invitations/${i.id}`}
            items={menu(i)}
            key={i.id}
            menuLabel={`${i.code} options`}
            view="card"
        >
            <V2Card action={inviteAction(i)}>
                <div className="flex min-w-0 items-center gap-3">
                    {bar(i, "h-10")}
                    <div className="min-w-0 flex-1">
                        <div className="truncate font-mono font-semibold text-default text-lg tracking-wider">
                            {i.code}
                        </div>
                        <div className="truncate text-[13px] text-muted">{joins(i)}</div>
                    </div>
                </div>
                {status(i)}
                <div className="flex flex-wrap gap-4 text-[13px]">
                    {i.autoApprove && (
                        <span className="font-medium text-default">Lets people straight in</span>
                    )}
                    <span className="text-default">{usesText(i)}</span>
                    <span className="text-muted">{ends(i, now).text}</span>
                </div>
            </V2Card>
        </V2Item>
    );
    const invRow = (i: V2Invite) => (
        <V2Item
            arranging={arrange.arranging}
            href={`/invitations/${i.id}`}
            items={menu(i)}
            key={i.id}
            menuLabel={`${i.code} options`}
            view="row"
        >
            {bar(i, "h-8")}
            <b className="w-[150px] shrink-0 truncate font-mono text-default">{i.code}</b>
            <span className="w-[140px] shrink-0 truncate text-[13px] text-muted max-sm:hidden">
                {joins(i)}
            </span>
            <span className="v2-col w-[110px]">{status(i)}</span>
            <span className="v2-col w-[120px] text-[13px]">{usesText(i)}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
                {i.autoApprove
                    ? `Lets people straight in · ${ends(i, now).text}`
                    : ends(i, now).text}
            </span>
            {inviteAction(i)}
        </V2Item>
    );

    return (
        <div>
            {arrange.shown.map((key) => {
                if (key === "s:waiting") {
                    if (requests.length === 0) {
                        return null;
                    }
                    const waiting = requests.filter((r) => r.status === "pending").length;
                    return (
                        <ArrangeSection
                            arrange={arrange}
                            cards
                            id={key}
                            key={key}
                            label="Waiting for you"
                            meta={`${waiting} request${waiting === 1 ? "" : "s"}`}
                            noun="section"
                            title={
                                <span className="flex items-center gap-2.5">
                                    <span
                                        className="h-3 w-3 shrink-0 rounded"
                                        style={{ background: "var(--color-warning, #f59e0b)" }}
                                    />
                                    Waiting for you
                                </span>
                            }
                        >
                            {view === "grid" ? (
                                <V2Grid stretch={{ arrange, id: key }}>
                                    {requests.map(reqTile)}
                                </V2Grid>
                            ) : (
                                <V2List>{requests.map(reqRow)}</V2List>
                            )}
                        </ArrangeSection>
                    );
                }
                if (invites.length === 0) {
                    return null;
                }
                const shown = invites.filter((i) => !hidden.has(i.id));
                const open = invites.filter((i) => i.isActive && !ends(i, now).over).length;
                return (
                    <ArrangeSection
                        arrange={arrange}
                        cards
                        id={key}
                        key={key}
                        meta={`${open} open`}
                        noun="section"
                        title="Invites"
                    >
                        {shown.length === 0 ? (
                            <p className="py-2 text-muted text-sm">
                                Every invite is hidden on this page.
                            </p>
                        ) : view === "grid" ? (
                            <V2Grid stretch={{ arrange, id: key }}>{shown.map(invTile)}</V2Grid>
                        ) : (
                            <V2List>{shown.map(invRow)}</V2List>
                        )}
                    </ArrangeSection>
                );
            })}
        </div>
    );
}
