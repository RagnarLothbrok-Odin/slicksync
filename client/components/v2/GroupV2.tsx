"use client";

// A group in the v2 page design: its colour, name and one status with the
// facts under it, Sync and Edit up top (the rest in ⋯), a strip of numbers,
// then People, Addons and Watching as sections that can be moved, folded and
// hidden. Every action the Classic page has is still here: the page owns the
// data, handlers and modals, this only draws them.

import type { DragEndEvent } from "@dnd-kit/core";
import { rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
    ArrowPathIcon,
    ArrowUturnLeftIcon,
    Bars3Icon,
    PencilIcon,
    PhotoIcon,
    PlusIcon,
    PowerIcon,
    PuzzlePieceIcon,
    TrashIcon,
    UserMinusIcon,
    UsersIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo } from "react";
import { useVaultDrag } from "@/components/providers/VaultDragContext";
import { UserAvatar } from "@/components/ui";
import { ArrangeBar, ArrangeButton, ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import { LimitsButton } from "@/components/user/LimitsButton";
import type { Addon, Group, User } from "@/lib/api";
import { usePageArrangement } from "@/lib/arrange";
import { formatLastSync } from "@/lib/relativeTime";
import { GroupPicture, groupWash } from "./GroupPicture";
import { V2Button, V2Status } from "./V2Bits";
import { V2DetailHead, type V2MenuItem, V2MoreMenu, V2Numbers, V2Tiles } from "./V2Detail";
import { type TitlePatch, V2TitleEdit } from "./V2TitleEdit";

export interface GroupV2Watch {
    /** Share of movies out of movies and shows that week, as a whole percent (null with none). */
    moviePercent: number | null;
    /** The member who watched most that week, and how long. */
    top: { name: string; minutes: number } | null;
    /** Minutes watched in the last seven days, all members together. */
    weekMinutes: number;
}

interface Props {
    addons: Addon[];
    /** The charts, drawn by the page. */
    charts: ReactNode;
    group: (Group & { colorIndex?: number; avatarUrl?: string | null }) | null;
    isLoading: boolean;
    isSyncing: boolean;
    onAddAddon: () => void;
    onAddPerson: () => void;
    onChangePicture: () => void;
    onClearAddons: () => void;
    onClearMembers: () => void;
    onDelete: () => void;
    onEdit: () => void;
    onRemoveAddon: (id: string) => void;
    onRemoveUser: (id: string, name: string) => void;
    /** Saves a new name and/or description (the pencil on the title); false when it failed. */
    onRename: (patch: TitlePatch) => Promise<boolean>;
    onReorder: (event: DragEndEvent) => void;
    onSync: () => void;
    onSyncUser: (id: string, name: string) => void;
    onToggleActive: () => void;
    people: User[];
    /** Members being synced right now (one by one, or everyone after a change). */
    syncingUsers: Set<string>;
    usersSyncing: boolean;
    watch: GroupV2Watch;
}

const SECTION_KEYS = ["people", "addons", "watching"];

function minutesText(minutes: number) {
    if (minutes < 60) {
        return `${minutes} min`;
    }
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
}

function kindOf(addon: Addon) {
    const names: Record<string, string> = {
        addon_catalog: "Addon catalogs",
        catalog: "Catalogs",
        meta: "Details",
        stream: "Streams",
        subtitles: "Subtitles",
    };
    const kinds = Array.from(
        new Set((addon.resources || []).map((r) => names[r] || "").filter(Boolean))
    );
    return kinds.slice(0, 2).join(" · ") || "Addon";
}

const TILE =
    "flex items-center gap-3 min-w-0 rounded-2xl border border-[var(--color-surface-border)] bg-[var(--color-surface)] px-3.5 py-3";
const ADD_TILE =
    "flex items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--color-surface-border)] px-3.5 py-3 min-h-[64px] text-muted hover:text-default hover:border-[var(--color-primary)] transition-colors cursor-pointer";

function AddonTile({ addon, onRemove }: { addon: Addon; onRemove: (id: string) => void }) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: String(addon.id),
    });
    const any = addon as unknown as {
        customLogo?: string;
        manifest?: { logo?: string };
        iconUrl?: string;
    };
    const logo = any.customLogo || any.manifest?.logo || addon.logo || any.iconUrl;
    return (
        <div
            className={`${TILE}${isDragging ? "shadow-lg ring-2 ring-primary" : ""}`}
            ref={setNodeRef}
            style={{
                isolation: "isolate",
                transform: CSS.Translate.toString(transform),
                transition: isDragging ? "none" : transition,
                zIndex: isDragging ? 100 : undefined,
            }}
        >
            <button
                type="button"
                {...attributes}
                {...listeners}
                aria-label={`Drag ${addon.name || "addon"} to reorder`}
                className="shrink-0 cursor-grab rounded p-1 text-subtle active:cursor-grabbing"
                style={{ touchAction: "none" }}
                title="Drag to reorder"
            >
                <Bars3Icon className="h-4 w-4" />
            </button>
            <Link className="flex min-w-0 flex-1 items-center gap-3" href={`/addons/${addon.id}`}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--color-surface-elevated)] text-muted">
                    {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            alt=""
                            className="h-7 w-7 object-contain"
                            height={28}
                            src={logo}
                            width={28}
                        />
                    ) : (
                        <PuzzlePieceIcon className="h-[18px] w-[18px]" />
                    )}
                </span>
                <span className="min-w-0 flex-1">
                    <b className="block break-words text-default">
                        {addon.name || "Unnamed addon"}
                    </b>
                    <span className="block truncate text-[12.5px] text-muted">{kindOf(addon)}</span>
                </span>
            </Link>
            <V2MoreMenu
                items={[
                    {
                        danger: true,
                        icon: <XMarkIcon className="h-4 w-4" />,
                        label: "Remove from group",
                        onClick: () => addon.id && onRemove(addon.id),
                    },
                ]}
                label={`${addon.name || "Addon"} options`}
            />
        </div>
    );
}

export function GroupV2(p: Props) {
    const { group } = p;
    const arrange = usePageArrangement("group", SECTION_KEYS);
    const { registerDragEndHandler } = useVaultDrag();
    const { onReorder } = p;
    useEffect(() => registerDragEndHandler(onReorder), [onReorder, registerDragEndHandler]);

    const active = group?.isActive !== false;
    const nPeople = p.people.length;
    const nAddons = p.addons.length;
    const addonIds = useMemo(
        () => p.addons.filter((a) => a.id).map((a) => String(a.id)),
        [p.addons]
    );

    const more: V2MenuItem[] = [
        {
            icon: <PowerIcon className="h-4 w-4" />,
            label: active ? "Switch off" : "Switch on",
            onClick: p.onToggleActive,
        },
        {
            icon: <PhotoIcon className="h-4 w-4" />,
            label: "Change picture or color",
            onClick: p.onChangePicture,
        },
        {
            disabled: nPeople === 0,
            icon: <UserMinusIcon className="h-4 w-4" />,
            label: "Clear all members",
            onClick: p.onClearMembers,
        },
        {
            disabled: nAddons === 0,
            icon: <ArrowUturnLeftIcon className="h-4 w-4" />,
            label: "Clear all addons",
            onClick: p.onClearAddons,
        },
        {
            danger: true,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Delete",
            onClick: p.onDelete,
        },
    ];

    const lead = (
        <GroupPicture
            avatarUrl={group?.avatarUrl}
            colorIndex={group?.colorIndex}
            dim={!active}
            name={group?.name || "Group"}
            size="xl"
        />
    );

    const head = (
        <V2TitleEdit
            canEdit={!!group}
            description={group?.description}
            label="name"
            name={group?.name || "Group"}
            onSave={p.onRename}
        >
            {(edit) => (
                <V2DetailHead
                    actions={
                        <>
                            <ArrangeButton arrange={arrange} />
                            {/* Daily limit, bedtime and age limit for everyone in the group, in one popup. */}
                            {group?.id && (
                                <LimitsButton
                                    forGroup
                                    id={group.id}
                                    name={group.name || "this group"}
                                    size="md"
                                />
                            )}
                            <V2Button
                                disabled={p.isSyncing}
                                icon={
                                    <ArrowPathIcon
                                        className={`w-4 h-4${p.isSyncing ? "animate-spin" : ""}`}
                                    />
                                }
                                onClick={p.onSync}
                                primary
                            >
                                {p.isSyncing ? "Syncing" : "Sync"}
                            </V2Button>
                            <V2Button icon={<PencilIcon className="h-4 w-4" />} onClick={p.onEdit}>
                                Edit
                            </V2Button>
                        </>
                    }
                    facts={`${nPeople} ${nPeople === 1 ? "person" : "people"} · ${nAddons} ${nAddons === 1 ? "addon" : "addons"} · synced ${formatLastSync(group?.lastSyncedAt)}`}
                    lead={lead}
                    more={more}
                    status={
                        <>
                            {edit.description && (
                                <div className="mb-0.5 min-w-0 basis-full">{edit.description}</div>
                            )}
                            <V2Status tone={active ? "ok" : "off"}>
                                {active ? "All synced" : "Switched off"}
                            </V2Status>
                        </>
                    }
                    style={groupWash(group?.colorIndex)}
                    title={p.isLoading && !group ? "Loading..." : edit.title}
                />
            )}
        </V2TitleEdit>
    );

    const numbers = (
        <div className="mb-6">
            <V2Numbers
                items={[
                    { label: "Watched this week", value: minutesText(p.watch.weekMinutes) },
                    {
                        label: "Most active",
                        sub: p.watch.top ? minutesText(p.watch.top.minutes) : undefined,
                        value: p.watch.top ? p.watch.top.name : "–",
                    },
                    {
                        label: "Movies / shows",
                        value:
                            p.watch.moviePercent === null
                                ? "–"
                                : `${p.watch.moviePercent}% / ${100 - p.watch.moviePercent}%`,
                    },
                ]}
            />
        </div>
    );

    const personTile = (u: User) => {
        const name = u.name || u.username || "Unknown";
        const busy = p.syncingUsers.has(u.id) || p.usersSyncing;
        const broken = !!(u as unknown as { providerConnectionError?: string | null })
            .providerConnectionError;
        const off = u.status === "inactive";
        const st = off ? (
            <V2Status tone="off">Switched off</V2Status>
        ) : broken ? (
            <V2Status tone="warn">Needs a fix</V2Status>
        ) : busy ? (
            <V2Status tone="ok">Syncing</V2Status>
        ) : (
            <V2Status tone="ok">All synced</V2Status>
        );
        return (
            <div className={TILE} key={u.id}>
                <Link className="flex min-w-0 flex-1 items-center gap-3" href={`/users/${u.id}`}>
                    <UserAvatar
                        colorIndex={u.colorIndex}
                        email={u.email}
                        name={name}
                        size="md"
                        src={u.avatarUrl ?? undefined}
                        useGravatar={u.useGravatar}
                        userId={u.id}
                    />
                    <span className="min-w-0 flex-1">
                        <b className="block truncate text-default">{name}</b>
                        <span className="mt-0.5 block">{st}</span>
                    </span>
                </Link>
                <V2MoreMenu
                    items={[
                        {
                            disabled: busy,
                            icon: <ArrowPathIcon className="h-4 w-4" />,
                            label: "Sync",
                            onClick: () => p.onSyncUser(u.id, name),
                        },
                        {
                            danger: true,
                            icon: <UserMinusIcon className="h-4 w-4" />,
                            label: "Remove from group",
                            onClick: () => p.onRemoveUser(u.id, name),
                        },
                    ]}
                    label={`${name} options`}
                />
            </div>
        );
    };

    const addTile = (text: string, onClick: () => void) => (
        <button className={ADD_TILE} onClick={onClick} type="button">
            <PlusIcon className="h-4 w-4" />
            {text}
        </button>
    );

    const sections: Record<string, ReactNode> = {
        addons: (
            <ArrangeSection
                arrange={arrange}
                id="addons"
                key="addons"
                meta={nAddons > 0 ? `${nAddons}, in this order on their apps` : "0"}
                noun="section"
                title="Addons"
            >
                <SortableContext items={addonIds} strategy={rectSortingStrategy}>
                    <V2Tiles wide={3}>
                        {p.addons
                            .filter((a) => a.id)
                            .map((a) => (
                                <AddonTile addon={a} key={a.id} onRemove={p.onRemoveAddon} />
                            ))}
                        {addTile("Add an addon", p.onAddAddon)}
                    </V2Tiles>
                </SortableContext>
                {nAddons === 0 && !p.isLoading && (
                    <p className="mt-3 flex items-center gap-2 text-muted text-sm">
                        <PuzzlePieceIcon className="h-4 w-4" />
                        No addons in this group yet.
                    </p>
                )}
            </ArrangeSection>
        ),
        people: (
            <ArrangeSection
                arrange={arrange}
                id="people"
                key="people"
                meta={String(nPeople)}
                noun="section"
                title="People"
            >
                <V2Tiles wide={3}>
                    {p.people.map(personTile)}
                    {addTile("Add a person", p.onAddPerson)}
                </V2Tiles>
                {nPeople === 0 && !p.isLoading && (
                    <p className="mt-3 flex items-center gap-2 text-muted text-sm">
                        <UsersIcon className="h-4 w-4" />
                        Nobody is in this group yet.
                    </p>
                )}
            </ArrangeSection>
        ),
        watching: (
            <ArrangeSection
                arrange={arrange}
                id="watching"
                key="watching"
                meta="per person, last 30 days"
                noun="section"
                title="Watching"
            >
                {p.charts}
            </ArrangeSection>
        ),
    };

    return (
        <>
            {head}
            <ArrangeBar arrange={arrange} />
            {numbers}
            <div className="space-y-6">{arrange.shown.map((k) => sections[k] ?? null)}</div>
            <div className="mt-4">
                <HiddenTray
                    arrange={arrange}
                    labelOf={(id) =>
                        id === "people" ? "People" : id === "addons" ? "Addons" : "Watching"
                    }
                />
            </div>
        </>
    );
}
