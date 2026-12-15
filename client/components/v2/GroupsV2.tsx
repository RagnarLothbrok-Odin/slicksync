"use client";

// Groups in the v2 page design: a card per group with who is in it (pictures
// side by side), the addons it gives, whether it is in step (Synced, Unsynced,
// Syncing), and Limits and Sync. A ⋯ on each holds Open, Sync, Clone, Switch
// off and Delete. In Arrange mode each group can be dragged, moved or hidden
// on this page.

import {
    rectSortingStrategy,
    SortableContext,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
    ArrowPathIcon,
    ArrowTopRightOnSquareIcon,
    PowerIcon,
    Square2StackIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { useRouter } from "next/navigation";
import { UserAvatar } from "@/components/ui";
import { ArrangeControls } from "@/components/ui/Arrange";
import { LimitsButton } from "@/components/user/LimitsButton";
import type { LimitsSummary } from "@/lib/api";
import type { PageArrange } from "@/lib/arrange";
import { formatLastSync } from "@/lib/relativeTime";
import { GroupPicture, groupWash } from "./GroupPicture";
import {
    V2Button,
    V2Card,
    type V2CardMenuItem,
    V2Grid,
    V2Grip,
    V2Item,
    V2List,
    V2Status,
} from "./V2Bits";
import { syncWords, useV2Sync } from "./V2Sync";

export interface V2GroupCard {
    addonCount: number;
    /** Addon names, once loaded. */
    addonNames?: string[];
    avatarUrl?: string | null;
    colorIndex?: number;
    id: string;
    isActive: boolean;
    lastSyncedAt?: string | null;
    name: string;
    people: {
        id: string;
        name: string;
        email?: string;
        avatarUrl?: string | null;
        useGravatar?: boolean;
        colorIndex?: number;
    }[];
}

function Faces({ people, size }: { people: V2GroupCard["people"]; size: "xs" | "sm" }) {
    if (people.length === 0) {
        return (
            <span className="text-[13px] text-muted">
                Nobody yet · <b className="text-default">Add a person</b>
            </span>
        );
    }
    return (
        <div className="flex flex-wrap gap-x-3 gap-y-2">
            {people.map((p) => (
                <span
                    className="inline-flex min-w-0 items-center gap-1.5 text-[13px] text-default"
                    key={p.id}
                >
                    <UserAvatar
                        colorIndex={p.colorIndex}
                        email={p.email}
                        name={p.name}
                        size={size}
                        src={p.avatarUrl || undefined}
                        useGravatar={p.useGravatar}
                        userId={p.id}
                    />
                    <span className="max-w-[9rem] truncate">{p.name}</span>
                </span>
            ))}
        </div>
    );
}

function meta(g: V2GroupCard) {
    const synced = g.lastSyncedAt ? `synced ${formatLastSync(g.lastSyncedAt)}` : "not synced yet";
    return `${g.people.length} ${g.people.length === 1 ? "person" : "people"} · ${g.addonCount} addon${g.addonCount === 1 ? "" : "s"} · ${synced}`;
}

/** The group's own state in words: switched off, or whether it is in step. */
function GroupState({ g, syncing }: { g: V2GroupCard; syncing: boolean }) {
    const sync = useV2Sync({ enabled: g.isActive, groupId: g.id, syncing });
    if (!g.isActive) {
        return <V2Status tone="off">Switched off</V2Status>;
    }
    const w = syncWords(sync);
    return w ? <V2Status tone={w.tone}>{w.words}</V2Status> : null;
}

export function GroupsV2({
    groups,
    limits,
    arrange,
    view,
    syncing,
    onSync,
    onClone,
    onToggleActive,
    onDelete,
}: {
    groups: V2GroupCard[];
    /** Which groups set a limit, for their Limits pills (by group id). */
    limits: Record<string, LimitsSummary>;
    arrange: PageArrange;
    view: "grid" | "list";
    syncing: Set<string>;
    onSync: (g: V2GroupCard) => void;
    onClone: (g: V2GroupCard) => void;
    onToggleActive: (g: V2GroupCard) => void;
    onDelete: (g: V2GroupCard) => void;
}) {
    const router = useRouter();
    const byId = new Map(groups.map((g) => [g.id, g]));
    const shown = arrange.shown.map((id) => byId.get(id)).filter((g): g is V2GroupCard => !!g);

    const menuFor = (g: V2GroupCard): V2CardMenuItem[] => [
        {
            icon: <ArrowTopRightOnSquareIcon className="h-4 w-4" />,
            label: "Open",
            onClick: () => router.push(`/groups/${g.id}`),
        },
        {
            disabled: syncing.has(g.id) || !g.isActive,
            icon: <ArrowPathIcon className="h-4 w-4" />,
            label: "Sync",
            onClick: () => onSync(g),
        },
        {
            icon: <Square2StackIcon className="h-4 w-4" />,
            label: "Clone",
            onClick: () => onClone(g),
        },
        {
            icon: <PowerIcon className="h-4 w-4" />,
            label: g.isActive ? "Switch off" : "Switch on",
            onClick: () => onToggleActive(g),
        },
        {
            danger: true,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Delete",
            onClick: () => onDelete(g),
        },
    ];
    const itemProps = (g: V2GroupCard) => ({
        arranging: arrange.arranging,
        href: `/groups/${g.id}`,
        items: menuFor(g),
        menuLabel: `${g.name} options`,
        sortData: { label: g.name },
        sortId: g.id,
    });

    const action = (g: V2GroupCard) => {
        if (arrange.arranging) {
            return (
                <span className="flex shrink-0 items-center gap-1.5">
                    <V2Grip label={`Drag ${g.name}`} />
                    <ArrangeControls arrange={arrange} id={g.id} label={g.name} />
                </span>
            );
        }
        const busy = syncing.has(g.id);
        return (
            <span className="inline-flex shrink-0 items-center gap-2">
                {/* The card is a link: a press on the pill opens its popup, not the
            group. Only the pill's own press - the popup is in a portal, and
            its switches and fields keep their clicks. */}
                <span
                    className="inline-flex"
                    onClickCapture={(e) => {
                        if (e.currentTarget.contains(e.target as Node)) {
                            e.preventDefault();
                        }
                    }}
                >
                    <LimitsButton
                        forGroup
                        id={g.id}
                        name={g.name}
                        size="md"
                        summary={limits[g.id] || null}
                    />
                </span>
                <V2Button
                    disabled={busy || !g.isActive}
                    icon={<ArrowPathIcon className={`w-4 h-4${busy ? "animate-spin" : ""}`} />}
                    onClick={() => onSync(g)}
                >
                    {busy ? "Syncing" : "Sync"}
                </V2Button>
            </span>
        );
    };
    const chips = (g: V2GroupCard, max?: number) => {
        const names = g.addonNames;
        if (!names) {
            return null;
        }
        if (names.length === 0) {
            return (
                <span className="text-[13px] text-muted">
                    No addons yet · <b className="text-default">Add an addon</b>
                </span>
            );
        }
        const list = max ? names.slice(0, max) : names;
        return (
            <div className="flex flex-wrap gap-1.5">
                {list.map((n, i) => (
                    <span className="v2-chip text-default" key={`${n}-${i}`}>
                        {n}
                    </span>
                ))}
                {max && names.length > max && (
                    <span className="v2-chip text-muted">+{names.length - max}</span>
                )}
            </div>
        );
    };
    const picture = (g: V2GroupCard, size: "md" | "lg", ring: boolean) => (
        <GroupPicture
            avatarUrl={g.avatarUrl}
            colorIndex={g.colorIndex}
            dim={!g.isActive}
            name={g.name}
            ring={ring}
            size={size}
        />
    );

    if (view === "list") {
        return (
            <SortableContext items={shown.map((g) => g.id)} strategy={verticalListSortingStrategy}>
                <V2List>
                    {shown.map((g) => (
                        <V2Item key={g.id} view="row" {...itemProps(g)} working={syncing.has(g.id)}>
                            {picture(g, "md", false)}
                            <div className="w-[190px] min-w-0 shrink-0">
                                <b className="fx-name block truncate text-default">{g.name}</b>
                                <div className="mt-0.5 text-[12.5px]">
                                    <GroupState g={g} syncing={syncing.has(g.id)} />
                                </div>
                            </div>
                            <div className="min-w-0 flex-1">
                                <Faces people={g.people} size="xs" />
                            </div>
                            <div className="v2-col w-[230px]">{chips(g, 3)}</div>
                            {action(g)}
                        </V2Item>
                    ))}
                </V2List>
            </SortableContext>
        );
    }
    return (
        <SortableContext items={shown.map((g) => g.id)} strategy={rectSortingStrategy}>
            <V2Grid max={3} stretch={{ arrange, id: "cards", label: "groups" }}>
                {shown.map((g) => (
                    <V2Item
                        key={g.id}
                        view="card"
                        {...itemProps(g)}
                        className="h-full"
                        working={syncing.has(g.id)}
                    >
                        <V2Card action={action(g)} style={groupWash(g.colorIndex)}>
                            <div className="flex min-w-0 items-center gap-3.5">
                                {picture(g, "lg", true)}
                                <div className="min-w-0 flex-1">
                                    <div className="fx-name truncate font-semibold text-default text-lg">
                                        {g.name}
                                    </div>
                                    <div className="truncate text-[13px] text-muted">{meta(g)}</div>
                                </div>
                            </div>
                            <GroupState g={g} syncing={syncing.has(g.id)} />
                            <Faces people={g.people} size="sm" />
                            {chips(g)}
                        </V2Card>
                    </V2Item>
                ))}
            </V2Grid>
        </SortableContext>
    );
}
