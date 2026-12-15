"use client";

// The pieces of Jellyfin Collections (the list page) in the v2 page design:
// the header's picture, the one button that says which server or AIOStreams
// sign-in (and profile) this is, the choices before one is picked, and a
// collection as a tile with its cover. The page and its modals own the data
// and handlers; this only draws them.

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
    ChevronDownIcon,
    EyeIcon,
    EyeSlashIcon,
    ServerStackIcon,
    Squares2X2Icon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import type { AioCollection, AioCollectionAccount, JellyfinCollectionServer } from "@/lib/api";
import { usePersonalFeatures } from "@/lib/hooks/usePersonalFeatures";
import { cachedImageUrl, posterUrl } from "@/lib/posterUrl";
import { V2AppPill } from "./V2Bits";
import { V2MoreMenu, V2Tiles } from "./V2Detail";

/** The header's picture: a small server tile in Jellyfin's blue. */
export function JfLead() {
    return (
        <span
            className="flex h-[58px] w-[58px] items-center justify-center rounded-2xl"
            style={{ background: "#0b2447", border: "1px solid #38bdf8", color: "#38bdf8" }}
        >
            <Squares2X2Icon className="h-7 w-7" />
        </span>
    );
}

interface SwitcherProps {
    accountId: string;
    accounts: AioCollectionAccount[];
    onPickAccount: (id: string) => void;
    onPickProfile: (id: string | null) => void;
    onPickServer: (key: string) => void;
    profileId: string | null;
    serverKey: string;
    servers: JellyfinCollectionServer[];
}

/** Which server or AIOStreams sign-in (and which profile) this page is about, as one button. */
export function JfSwitcher({
    servers,
    accounts,
    serverKey,
    accountId,
    profileId,
    onPickServer,
    onPickAccount,
    onPickProfile,
}: SwitcherProps) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) {
            return;
        }
        const onDown = (e: PointerEvent) => {
            if (!ref.current?.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpen(false);
            }
        };
        document.addEventListener("pointerdown", onDown);
        window.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            window.removeEventListener("keydown", onKey);
        };
    }, [open]);

    const server = servers.find((s) => s.key === serverKey) || null;
    const account = server ? null : accounts.find((a) => a.id === accountId) || null;
    const profile = account?.profiles.find((p) => p.id === profileId) || null;
    const choices = servers.length + accounts.length;
    const switchable = choices > 1 || (account?.profiles.length ?? 0) > 0;
    if (!(server || account)) {
        return null;
    }

    const lead = account ? (
        <Avatar
            colorIndex={account.colorIndex ?? undefined}
            email={account.email || undefined}
            name={account.name}
            size="sm"
            src={account.avatarUrl || undefined}
            useGravatar={account.useGravatar}
        />
    ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-surface-hover">
            <ServerStackIcon className="h-[18px] w-[18px] text-muted" />
        </span>
    );
    const name = server?.name ?? account?.name ?? "";
    const sub = server
        ? `Jellyfin · ${server.people.map((p) => p.username).join(", ")}`
        : `AIOStreams${profile ? ` · ${profile.name}` : ""}`;

    const body = (
        <>
            {lead}
            <span className="min-w-0 text-left">
                <b className="block truncate text-[13.5px]">{name}</b>
                <span className="block truncate text-[12px] text-muted">{sub}</span>
            </span>
            {switchable && <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted" />}
        </>
    );

    return (
        <div className="relative inline-block max-w-full" ref={ref}>
            {switchable ? (
                <button
                    aria-expanded={open}
                    aria-haspopup="menu"
                    className="v2-btn"
                    onClick={() => setOpen((v) => !v)}
                    style={{ gap: 10, maxWidth: "100%", padding: "6px 12px 6px 6px" }}
                    title="Switch server, account or profile"
                    type="button"
                >
                    {body}
                </button>
            ) : (
                <span
                    className="v2-btn"
                    style={{
                        cursor: "default",
                        gap: 10,
                        maxWidth: "100%",
                        padding: "6px 12px 6px 6px",
                    }}
                >
                    {body}
                </span>
            )}
            {open && (
                <div
                    className="arrange-menu"
                    role="menu"
                    style={{
                        left: 0,
                        maxHeight: "60vh",
                        maxWidth: "86vw",
                        overflowY: "auto",
                        position: "absolute",
                        right: "auto",
                        top: "calc(100% + 6px)",
                        width: 290,
                        zIndex: 40,
                    }}
                >
                    {servers.map((s) => (
                        <button
                            className="arrange-menu-item"
                            key={s.key}
                            onClick={() => {
                                setOpen(false);
                                if (s.key !== serverKey) {
                                    onPickServer(s.key);
                                }
                            }}
                            role="menuitem"
                            type="button"
                        >
                            <ServerStackIcon className="h-4 w-4" />
                            <span className="flex-1 truncate text-left">{s.name}</span>
                            <span className="text-[12px] text-muted">
                                {s.key === serverKey ? "Current" : "Jellyfin"}
                            </span>
                        </button>
                    ))}
                    {accounts.map((a) => {
                        const here = !server && a.id === accountId;
                        return (
                            <div key={a.id}>
                                <button
                                    className="arrange-menu-item"
                                    onClick={() => {
                                        if (here) {
                                            return;
                                        }
                                        setOpen(false);
                                        onPickAccount(a.id);
                                    }}
                                    role="menuitem"
                                    type="button"
                                >
                                    <Avatar
                                        colorIndex={a.colorIndex ?? undefined}
                                        email={a.email || undefined}
                                        name={a.name}
                                        size="xs"
                                        src={a.avatarUrl || undefined}
                                        useGravatar={a.useGravatar}
                                    />
                                    <span className="flex-1 truncate text-left">{a.name}</span>
                                    <span className="text-[12px] text-muted">
                                        {here ? "Current" : "AIOStreams"}
                                    </span>
                                </button>
                                {here && a.profiles.length > 0 && (
                                    <div className="pl-5">
                                        {[
                                            { id: null as string | null, name: a.name, own: true },
                                            ...a.profiles,
                                        ].map((p) => {
                                            const on = (p.id || null) === (profileId || null);
                                            return (
                                                <button
                                                    aria-checked={on}
                                                    className="arrange-menu-item"
                                                    key={p.id || "main"}
                                                    onClick={() => {
                                                        setOpen(false);
                                                        onPickProfile(p.id);
                                                    }}
                                                    role="menuitemradio"
                                                    type="button"
                                                >
                                                    <Avatar name={p.name} size="xs" />
                                                    <span className="flex-1 truncate text-left">
                                                        {p.id ? p.name : `${p.name} (main)`}
                                                    </span>
                                                    {on ? (
                                                        <span className="text-[12px] text-muted">
                                                            Open
                                                        </span>
                                                    ) : p.id && !p.own ? (
                                                        <span className="text-[12px] text-muted">
                                                            shared
                                                        </span>
                                                    ) : null}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/** Before anything is picked: the servers and AIOStreams sign-ins as tiles. */
export function JfChoices({
    loading,
    servers,
    accounts,
    onPickServer,
    onPickAccount,
}: {
    loading: boolean;
    servers: JellyfinCollectionServer[];
    accounts: AioCollectionAccount[];
    onPickServer: (key: string) => void;
    onPickAccount: (id: string) => void;
}) {
    const total = servers.length + accounts.length;
    return (
        <section aria-label="Server or sign-in" className="arrange-section">
            <h2 className="mb-3 font-semibold text-lg">Choose a server or sign-in</h2>
            {loading ? (
                <V2Tiles wide={3}>
                    {Array.from({ length: 3 }).map((_, i) => (
                        <div className="skeleton-fill h-[66px] rounded-2xl" key={i} />
                    ))}
                </V2Tiles>
            ) : total === 0 ? (
                <p className="text-muted text-sm">
                    Nobody here signs in with AIOStreams or to a Jellyfin server of their own yet.
                    Add someone with Users &rarr; Add &rarr; Jellyfin.{" "}
                    <Link
                        className="text-primary hover:underline"
                        href="/guides/add-jellyfin-account"
                    >
                        How
                    </Link>
                </p>
            ) : (
                <V2Tiles wide={3}>
                    {servers.map((s) => (
                        <button
                            className="v2-tool"
                            key={s.key}
                            onClick={() => onPickServer(s.key)}
                            type="button"
                        >
                            <span className="v2-tool-icon">
                                <ServerStackIcon className="h-[18px] w-[18px]" />
                            </span>
                            <span className="min-w-0 flex-1 text-left">
                                <b className="block truncate text-[14.5px] text-default">
                                    {s.name}
                                </b>
                                <span className="block truncate text-[12.5px] text-muted">
                                    {s.people.map((p) => p.username).join(", ")}
                                </span>
                            </span>
                            <V2AppPill color="#38bdf8" label="Jellyfin" />
                        </button>
                    ))}
                    {accounts.map((a) => (
                        <button
                            className="v2-tool"
                            key={a.id}
                            onClick={() => onPickAccount(a.id)}
                            type="button"
                        >
                            <Avatar
                                colorIndex={a.colorIndex ?? undefined}
                                email={a.email || undefined}
                                name={a.name}
                                size="md"
                                src={a.avatarUrl || undefined}
                                useGravatar={a.useGravatar}
                            />
                            <span className="min-w-0 flex-1 text-left">
                                <b className="block truncate text-[14.5px] text-default">
                                    {a.name}
                                </b>
                                {a.profiles.length > 0 && (
                                    <span className="block truncate text-[12.5px] text-muted">
                                        {a.profiles.map((p) => p.name).join(", ")}
                                    </span>
                                )}
                            </span>
                            <V2AppPill color="#a78bfa" label="AIOStreams" />
                        </button>
                    ))}
                </V2Tiles>
            )}
        </section>
    );
}

/** A collection: its cover, its name and how many titles. Click opens it, drag reorders; Hide and Remove in ⋯. */
export function JfCollectionTile({
    c,
    onOpen,
    onToggle,
    onRemove,
}: {
    c: AioCollection;
    onOpen: () => void;
    onToggle: () => void;
    onRemove: () => void;
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: c.id,
    });
    const { rpdbEnabled } = usePersonalFeatures();
    const coverSrc = c.coverTitleId
        ? posterUrl({ id: c.coverTitleId, poster: c.cover }, rpdbEnabled)
        : cachedImageUrl(c.cover, 342);
    const stop = (e: React.SyntheticEvent) => e.stopPropagation();
    const items: { label: string; icon: ReactNode; onClick: () => void; danger?: boolean }[] = [
        {
            icon: c.hidden ? <EyeIcon className="h-4 w-4" /> : <EyeSlashIcon className="h-4 w-4" />,
            label: c.hidden ? "Show" : "Hide",
            onClick: onToggle,
        },
        {
            danger: true,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Remove",
            onClick: onRemove,
        },
    ];
    return (
        <div
            ref={setNodeRef}
            style={{
                transform: CSS.Translate.toString(transform),
                transition: isDragging ? "none" : transition,
                zIndex: isDragging ? 10 : undefined,
            }}
            {...attributes}
            {...listeners}
            aria-label={`Open ${c.name}`}
            className={`v2-box cursor-pointer p-3 transition-colors hover:border-[var(--color-primary)] active:cursor-grabbing ${isDragging ? "shadow-lg ring-2 ring-primary" : ""}`}
            onClick={onOpen}
            onKeyDown={(e) => {
                if (e.key === "Enter" && e.target === e.currentTarget) {
                    onOpen();
                }
            }}
            role="button"
            tabIndex={0}
            title="Open, or drag to reorder"
        >
            <div className="relative h-[110px] overflow-hidden rounded-lg bg-[var(--color-surface-hover)]">
                {coverSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        alt=""
                        className={`absolute inset-0 h-full w-full object-cover ${c.hidden ? "opacity-40" : ""}`}
                        draggable={false}
                        height={300}
                        src={coverSrc}
                        width={200}
                    />
                ) : (
                    <div className="absolute inset-0 flex items-center justify-center">
                        <Squares2X2Icon className="h-8 w-8 text-muted" />
                    </div>
                )}
            </div>
            <div className="mt-2.5 flex items-start gap-2">
                <div className="min-w-0 flex-1">
                    <b className="block truncate text-default">{c.name}</b>
                    <span className="block truncate text-[12.5px] text-muted">
                        {c.titles} title{c.titles === 1 ? "" : "s"}
                        {c.catalogIds.length > 1 ? ` · ${c.catalogIds.length} catalogs` : ""}
                        {c.hidden ? " · hidden" : ""}
                    </span>
                </div>
                <span onClick={stop} onKeyDown={stop} onPointerDown={stop}>
                    <V2MoreMenu items={items} label={`${c.name} options`} />
                </span>
            </div>
        </div>
    );
}
