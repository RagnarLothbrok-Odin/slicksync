"use client";

// A person's page in the v2 page design: small pieces the page puts together
// (the tool tile that wraps an existing popup button, the Copy watch history
// tile, a row of titles) and the header of the Copy watch history page. The
// page itself (app/(admin)/users/[id]/page.tsx) keeps all the data and handlers.

import { ShareIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { UserAvatar } from "@/components/ui";
import { api, type User, type WatchCopySide } from "@/lib/api";
import { V2ToolTile } from "./V2Detail";

/**
 * A tool tile whose control is an existing popup button (Sign in a TV, Devices,
 * AIOStreams health...). The whole tile is the target: a click anywhere on it
 * presses that button, so the popup opens anchored to it as before.
 */
export function PillTool({
    icon,
    title,
    line,
    children,
}: {
    icon: ReactNode;
    title: string;
    line?: ReactNode;
    children: ReactNode;
}) {
    const ref = useRef<HTMLDivElement>(null);
    return (
        <div
            className="cursor-pointer"
            onClick={(e) => {
                const box = ref.current;
                const t = e.target as HTMLElement;
                // Popups render in a portal: only clicks that landed on the tile itself count.
                if (!box?.contains(t) || t.closest('button,a,input,select,[role="dialog"]')) {
                    return;
                }
                box.querySelector<HTMLButtonElement>("button")?.click();
            }}
            ref={ref}
        >
            <V2ToolTile
                icon={icon}
                line={line}
                state={<span className="inline-flex">{children}</span>}
                title={title}
            />
        </div>
    );
}

/** The Copy watch history tile: only for someone with a sign-in to copy from or to. */
export function CopyHistoryTool({ userId, icon }: { userId: string; icon: ReactNode }) {
    const [sides, setSides] = useState<WatchCopySide[] | null>(null);
    const [inStep, setInStep] = useState(false);
    useEffect(() => {
        api.getWatchCopySides(userId)
            .then((r) => setSides(r.sides))
            .catch(() => setSides([]));
        api.getKeepInStep(userId)
            .then((k) => setInStep(k.enabled))
            .catch(() => undefined);
    }, [userId]);
    if (!sides || sides.length === 0) {
        return null;
    }
    return (
        <Link
            className="v2-tool hover:border-primary"
            href={`/users/${encodeURIComponent(userId)}/copy-history`}
            style={{ textDecoration: "none" }}
        >
            <span className="v2-tool-icon">{icon}</span>
            <span className="min-w-0 flex-1 text-left">
                <span className="block font-semibold text-[14.5px] text-default">
                    Copy watch history
                </span>
                <span className="mt-0.5 block text-[12.5px] text-muted">
                    To or from another sign-in (AIOSync)
                </span>
            </span>
            {inStep && (
                <span className="shrink-0 text-[12.5px]" style={{ color: "var(--color-success)" }}>
                    Keep in step: on
                </span>
            )}
        </Link>
    );
}

/** A short list of titles with a poster, a name and one line under it. */
export function TitleRows({
    rows,
    empty,
}: {
    rows: {
        key: string;
        name: string;
        poster?: string | null;
        type?: string;
        line: ReactNode;
        live?: boolean;
    }[];
    empty: string;
}) {
    if (rows.length === 0) {
        return <div className="py-4 text-muted text-sm">{empty}</div>;
    }
    return (
        <div>
            {rows.map((r, i) => (
                <div
                    className="flex items-center gap-3 py-2.5"
                    key={r.key}
                    style={i ? { borderTop: "1px solid var(--color-surface-border)" } : undefined}
                >
                    <div
                        className="flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg"
                        style={{ background: "var(--color-surface-hover)" }}
                    >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {r.poster ? (
                            <img
                                alt=""
                                className="h-full w-full object-cover"
                                height={300}
                                src={r.poster}
                                width={200}
                            />
                        ) : (
                            <span className="text-subtle text-xs">
                                {r.type === "movie" ? "Film" : "Show"}
                            </span>
                        )}
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="break-words font-medium text-default">{r.name}</div>
                        <div className="break-words text-[12.5px] text-muted">{r.line}</div>
                    </div>
                    {r.live && (
                        <span
                            className="v2-chip"
                            style={{ color: "var(--color-success, #22c55e)" }}
                        >
                            Live
                        </span>
                    )}
                </div>
            ))}
        </div>
    );
}

/** The header of the Copy watch history page: whose history, and that nothing is removed. */
export function copyHistoryHeadV2(user: User | null) {
    const name = user?.username || user?.name || "their";
    return {
        facts: "nothing is removed from where it comes from",
        lead: user ? (
            <UserAvatar
                avatarClassName="rounded-2xl"
                className="h-16 w-16 rounded-2xl"
                colorIndex={user.colorIndex || 0}
                email={user.email}
                name={user.username || user.name || "User"}
                size="2xl"
                src={user.avatarUrl ?? undefined}
                useGravatar={user.useGravatar}
                userId={user.id}
            />
        ) : (
            <span
                className="h-16 w-16 rounded-2xl"
                style={{ background: "var(--color-surface-hover)" }}
            >
                <ShareIcon className="h-6 w-6" />
            </span>
        ),
        status: <span className="text-[14px] text-muted">From one sign-in to another</span>,
        title: user ? `Copy ${name}’s watch history` : "Copy watch history",
    };
}
