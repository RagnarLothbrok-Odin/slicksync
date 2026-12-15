"use client";

// The pieces the Dashboard (and Activity's Watched tab) are built from in the
// v2 page design: Now Playing as the same big banner a person sees on their
// own Home, what needs the admin, and the rows of people.

import { XMarkIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { type ReactNode, useRef } from "react";
import { UnknownDeviceMark, UnknownDevicePill } from "@/components/dashboard/UnknownDevicePill";
import { Avatar, UserAvatar } from "@/components/ui";
import { StretchHandle } from "@/components/ui/Arrange";
import { NowPlayingBanner } from "@/components/user/home/NowPlayingBanner";
import type { MetricsData } from "@/lib/api";
import type { PageArrange } from "@/lib/arrange";
import { useListEffect } from "@/lib/effects";
import { V2Status, type V2Tone } from "./V2Bits";
import { V2MoreMenu } from "./V2Detail";

export type NowPlayingRows = MetricsData["nowPlaying"];

/** Which app a viewing is in: the person's own, else what the row's links say. */
export function appOfRow(np: NowPlayingRows[number], providerByUser: Map<string, string>): string {
    const known = providerByUser.get(np.user.id);
    if (known) {
        return known;
    }
    if (np.source === "jellyfin") {
        return "jellyfin";
    }
    if (np.nuvioAppUrl && !np.stremioAppUrl) {
        return "nuvio";
    }
    return "stremio";
}

function Who({ np }: { np: NowPlayingRows[number] }) {
    // Not one of their people: no picture, no profile to open.
    if (np.unknownDevice) {
        return (
            <span className="inline-flex min-w-0 items-center gap-2">
                <UnknownDeviceMark />
                <b className="min-w-0 break-words">Unknown device</b>
                <span aria-hidden="true">·</span>
            </span>
        );
    }
    return (
        <Link
            aria-label={`Open ${np.user.username}’s profile`}
            className="inline-flex min-w-0 items-center gap-2 hover:underline"
            href={`/users/${np.user.id}`}
            style={{ color: "inherit" }}
        >
            <UserAvatar
                colorIndex={np.user.colorIndex}
                email={np.user.email}
                name={np.user.username}
                size="xs"
                src={np.user.useGravatar ? undefined : (np.user.avatarUrl ?? undefined)}
                useGravatar={np.user.useGravatar}
                userId={np.user.id}
            />
            <b className="min-w-0 break-words">{np.user.username.split(" ")[0]}</b>
            <span aria-hidden="true">·</span>
        </Link>
    );
}

/**
 * Who is watching right now, as the Now Playing banner from a person’s Home:
 * the first one large, everyone else in smaller banners beside and under it.
 */
export function NowPlayingV2({
    rows: allRows,
    providerByUser,
    max = 6,
    moreHref,
    detail,
}: {
    rows: NowPlayingRows;
    providerByUser: Map<string, string>;
    /** How many banners before pointing at the rest. */
    max?: number;
    moreHref?: string;
    /** A small line under each banner (live-updated time, how long they have watched). */
    detail?: (np: NowPlayingRows[number]) => ReactNode;
}) {
    // A stream whose title isn't known yet is dropped while the same person
    // has a known one playing - it is usually the same viewing, still resolving.
    // Effects → Now Playing: banners drop in and shrink away, the rest glide.
    const others$ = useRef<HTMLDivElement>(null);
    useListEffect(others$, false, "playing");
    const known = new Set(allRows.filter((r) => !r.item.titlePending).map((r) => r.user.id));
    const rows = allRows.filter((r) => !(r.item.titlePending && known.has(r.user.id)));
    if (rows.length === 0) {
        return (
            <div className="v2-box v2-box-pad py-6 text-center text-muted text-sm">
                No one is watching right now.
            </div>
        );
    }
    const [first, ...others] = rows;
    const shown = others.slice(0, Math.max(0, max - 1));
    const left = rows.length - 1 - shown.length;
    const banner = (np: NowPlayingRows[number], compact: boolean) => {
        const key = `${np.user.id}-${np.item.id}-${np.item.season ?? ""}-${np.item.episode ?? ""}`;
        const el = (
            <NowPlayingBanner
                compact={compact}
                flush
                key={detail ? undefined : key}
                profileLabel={np.profileLabel}
                provider={appOfRow(np, providerByUser)}
                row={np}
                through={np.unknownDevice ? "your AIOStreams login" : undefined}
                who={<Who np={np} />}
            />
        );
        // Under a stranger's card, "Who is this?" - beside the detail line when there is one.
        if (!detail) {
            if (!np.unknownDevice) {
                return (
                    <div className="min-w-0" data-v2-item="" key={key}>
                        {el}
                    </div>
                );
            }
            return (
                <div className="min-w-0" data-v2-item="" key={key}>
                    {el}
                    <div className="px-2 pt-1.5">
                        <UnknownDevicePill device={np.unknownDevice} />
                    </div>
                </div>
            );
        }
        const line = detail(np);
        return (
            <div className="min-w-0" data-v2-item="" key={key}>
                {el}
                {line && <div className="px-2 pt-1.5">{line}</div>}
            </div>
        );
    };
    return (
        <div className="flex flex-col gap-3">
            {banner(first, false)}
            {/* Always there (hidden while empty), so the first one to arrive can be seen arriving. */}
            <div
                className="grid grid-cols-1 gap-3 empty:hidden sm:grid-cols-2 xl:grid-cols-3"
                ref={others$}
            >
                {shown.map((np) => banner(np, true))}
            </div>
            {left > 0 && moreHref && (
                <Link
                    className="self-start font-medium text-sm"
                    href={moreHref}
                    style={{ color: "var(--color-secondary)" }}
                >
                    {left} more on Activity →
                </Link>
            )}
        </div>
    );
}

export interface NeedsYouItem {
    actions: ReactNode;
    /** Shown when there is no person (a service). */
    icon?: ReactNode;
    key: string;
    /** What kind of tile this is ('signin', 'request', 'vault'): "don't show this kind again" acts on it. */
    kind: string;
    line: string;
    /** A person of ours (picture from their account) or just a name. */
    person: {
        id?: string;
        name: string;
        email?: string;
        colorIndex?: number;
        avatarUrl?: string | null;
        useGravatar?: boolean;
    } | null;
    /** The tile's state: a put-away tile comes back when this changes. */
    sig: string;
    title: string;
}

/**
 * What needs the admin: one tile each, with the button that fixes it. Given
 * `onPutAway`, every tile has an ✕ with a menu: dismiss it, snooze it for a
 * week, or stop showing that kind. `stretch` lets the tiles be stretched to size while arranging.
 */
export function NeedsYouTiles({
    items,
    onPutAway,
    stretch,
}: {
    items: NeedsYouItem[];
    onPutAway?: (item: NeedsYouItem, how: "dismiss" | "snooze" | "kind") => void;
    stretch?: { arrange: PageArrange; id: string };
}) {
    return (
        <div
            className="v2-tiles v2-tiles-3"
            {...(stretch ? stretch.arrange.cardAttrs(stretch.id) : {})}
        >
            {items.map((it) => (
                <div
                    className="v2-tool flex-wrap"
                    key={it.key}
                    style={{
                        alignItems: "center",
                        borderColor:
                            "color-mix(in srgb, var(--color-warning, #f59e0b) 35%, var(--color-surface-border))",
                    }}
                >
                    {it.person ? (
                        it.person.id ? (
                            <UserAvatar
                                colorIndex={it.person.colorIndex}
                                email={it.person.email}
                                name={it.person.name}
                                size="md"
                                src={
                                    it.person.useGravatar
                                        ? undefined
                                        : (it.person.avatarUrl ?? undefined)
                                }
                                useGravatar={it.person.useGravatar}
                                userId={it.person.id}
                            />
                        ) : (
                            <Avatar email={it.person.email} name={it.person.name} size="md" />
                        )
                    ) : (
                        <span className="v2-tool-icon">{it.icon}</span>
                    )}
                    {/* Too narrow for the name beside the buttons: the buttons drop under it. */}
                    <span className="min-w-[10rem] flex-1 text-left">
                        <span className="block break-words font-semibold text-[14.5px] text-default">
                            {it.title}
                        </span>
                        <span
                            className="block break-words text-[12.5px]"
                            style={{ color: "var(--color-warning, #f59e0b)" }}
                        >
                            {it.line}
                        </span>
                    </span>
                    {/* The buttons and the × move as one, so the × never sits on a line alone. */}
                    <span className="ml-auto flex shrink-0 items-center gap-3">
                        <span className="flex gap-2">{it.actions}</span>
                        {onPutAway && (
                            <V2MoreMenu
                                icon={<XMarkIcon className="h-4 w-4" />}
                                items={[
                                    {
                                        label: "Dismiss this one",
                                        onClick: () => onPutAway(it, "dismiss"),
                                    },
                                    {
                                        label: "Snooze for a week",
                                        onClick: () => onPutAway(it, "snooze"),
                                    },
                                    {
                                        label: "Don’t show this kind again",
                                        onClick: () => onPutAway(it, "kind"),
                                    },
                                ]}
                                label={`Put away ${it.title}`}
                                menuLabel="Bring it back from Settings → Notifications, or while arranging this page."
                                small
                            />
                        )}
                    </span>
                </div>
            ))}
            {stretch && (
                <StretchHandle arrange={stretch.arrange} id={stretch.id} label="Needs you" />
            )}
        </div>
    );
}

/** One line in a list of people: picture, what they did, when. */
export function PersonRow({
    href,
    avatar,
    children,
    when,
    extra,
}: {
    href?: string;
    avatar: ReactNode;
    children: ReactNode;
    when?: ReactNode;
    extra?: ReactNode;
}) {
    const lead = href ? (
        <Link className="shrink-0 rounded-full" href={href}>
            {avatar}
        </Link>
    ) : (
        <span className="shrink-0">{avatar}</span>
    );
    return (
        <div className="v2-row">
            {lead}
            <div className="min-w-0 flex-1">
                <div className="break-words text-[14px]">{children}</div>
                {when && <div className="break-words text-[12px] text-muted">{when}</div>}
            </div>
            {extra}
        </div>
    );
}

/** One row of a status list: what it is, a line under it, one status in words, and its button. */
export function StatusRow({
    tone,
    words,
    title,
    line,
    actions,
}: {
    tone: V2Tone;
    words: string;
    title: ReactNode;
    line?: ReactNode;
    actions?: ReactNode;
}) {
    return (
        <div className="v2-row">
            <div className="min-w-0 flex-1">
                <div className="break-words font-semibold text-[14.5px]">{title}</div>
                {line && <div className="break-words text-[12.5px] text-muted">{line}</div>}
            </div>
            <V2Status tone={tone}>{words}</V2Status>
            {actions}
        </div>
    );
}
