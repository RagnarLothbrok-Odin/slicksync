"use client";

// Users in the v2 page design: people grouped by their group, each with one
// status in plain words (their real sync state, or what needs attention) and
// the one button that does the obvious thing (Sync, or Fix sign-in when their
// sign-in stopped working). A ⋯ on every card holds the rest. Groups can be
// moved, folded and hidden, and people hidden, pinned or dragged (into another
// group's section to move them there), through the page's Arrange mode.

import {
    rectSortingStrategy,
    SortableContext,
    type SortingStrategy,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
    ArrowDownTrayIcon,
    ArrowPathIcon,
    ArrowPathRoundedSquareIcon,
    ArrowTopRightOnSquareIcon,
    ClockIcon,
    EyeIcon,
    MapPinIcon,
    PowerIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { MapPinIcon as MapPinSolid } from "@heroicons/react/24/solid";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { UserAvatar } from "@/components/ui";
import { ArrangeSection } from "@/components/ui/Arrange";
import { Highlight } from "@/components/ui/Highlight";
import { SwipeActions } from "@/components/ui/SwipeActions";
import { type ProfileOwner, ProfileOwnerPill } from "@/components/user/ProfileOwnerPill";
import { SyncHistoryPopup } from "@/components/user/SyncHistoryButton";
import type { PageArrange } from "@/lib/arrange";
import { pinFirst } from "@/lib/arrange-core";
import { GroupPicture } from "./GroupPicture";
import {
    V2AppPill,
    V2Button,
    V2Card,
    type V2CardMenuItem,
    V2DragHint,
    V2Grid,
    V2Grip,
    V2Item,
    V2List,
    V2Status,
    type V2Tone,
} from "./V2Bits";
import { syncWords, useV2Sync, type V2Sync } from "./V2Sync";

export interface V2Person {
    addonCount: number;
    appColor: string;
    appLabel: string;
    avatarUrl?: string | null;
    colorIndex?: number;
    connectionError?: string | null;
    email?: string;
    groups: string[];
    /** Whether SlickSync keeps an addon list for them (a Jellyfin server has none to sync). */
    hasAddons?: boolean;
    id: string;
    lastSeen: string;
    name: string;
    /** On a separated profile: whose profile it is. */
    profileOwner?: ProfileOwner | null;
    status: "active" | "expired" | "pending";
    /** What Sync history calls their Stremio/Nuvio account; null = no Sync history for them. */
    syncAccount?: string | null;
    useGravatar?: boolean;
    watchTime: number;
}

export interface V2Group {
    addons?: number;
    avatarUrl?: string | null;
    colorIndex?: number;
    key: string;
    name: string;
}

function watched(minutes: number) {
    if (minutes < 60) {
        return `${minutes} min`;
    }
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
}

/** The one status a person shows, and the line under it. */
function statusOf(
    p: V2Person,
    watching: string | undefined,
    sync: V2Sync
): { tone: V2Tone; words: string; line: string; lineTitle?: string } {
    const seen = p.lastSeen === "Never" ? "Never seen watching" : `Last seen ${p.lastSeen}`;
    if (p.connectionError) {
        return {
            line: `${p.appLabel} sign-in stopped working`,
            lineTitle: p.connectionError,
            tone: "warn",
            words: "Needs a fix",
        };
    }
    if (p.status === "expired") {
        return { line: seen, tone: "off", words: "Switched off" };
    }
    const sw = p.hasAddons === false ? null : syncWords(sync);
    // Only a sync that is off or running is worth saying beside "Watching now".
    const trouble = sw && sync.kind !== "synced" && sync.kind !== "checking" ? sw.words : "";
    if (watching !== undefined) {
        return {
            line: [watching ? `Watching ${watching}` : "Watching now", trouble]
                .filter(Boolean)
                .join(" · "),
            tone: "live",
            words: "Watching now",
        };
    }
    if (!sw) {
        return { line: seen, tone: "ok", words: "Connected" };
    }
    return { ...sw, line: seen };
}

interface Props {
    /** Section order, folding and hiding for the groups. */
    arrange: PageArrange;
    groups: V2Group[];
    onDelete: (p: V2Person) => void;
    onFix: (p: V2Person) => void;
    onImportAddons: (p: V2Person) => void;
    onReloadAddons: (p: V2Person) => void;
    onSync: (p: V2Person) => void;
    onToggleActive: (p: V2Person) => void;
    onToggleSelect?: (id: string, e?: { shiftKey?: boolean }) => void;
    people: V2Person[];
    /** Hiding for single people. */
    peopleArrange: PageArrange;
    /** Pinned people sit first in their group. */
    pins: { isPinned: (id: string) => boolean; toggle: (id: string) => void; pinned: string[] };
    selectedIds?: Set<string>;
    /** Select mode: a tap picks a card instead of opening it. */
    selecting?: boolean;
    /** How a drag list's cards slide while dragging, from its keys (lib/pinnedMove.ts), so they land where they were shown. */
    strategyFor?: (keys: string[]) => SortingStrategy;
    syncing: Set<string>;
    view: "grid" | "list";
    /** Who is watching right now, and what (empty string when the title isn't known). */
    watching: Map<string, string>;
}

export const NO_GROUP_KEY = "g:none";

/** The amber pill that says the sign-in is the problem; a tap starts the fix. */
function SignInPill({ p, onFix }: { p: V2Person; onFix: (p: V2Person) => void }) {
    return (
        <button
            aria-label={`Sign-in problem for ${p.name}: ${p.connectionError || "sign-in stopped working"}`}
            className="v2-chip"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onFix(p);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            style={{
                background: "color-mix(in srgb, var(--color-warning, #f59e0b) 14%, transparent)",
                borderColor: "color-mix(in srgb, var(--color-warning, #f59e0b) 45%, transparent)",
                color: "var(--color-warning, #f59e0b)",
                cursor: "pointer",
            }}
            title={p.connectionError || "Sign-in problem"}
            type="button"
        >
            Sign-in problem
        </button>
    );
}

export function PeopleV2({
    people,
    groups,
    arrange,
    peopleArrange,
    view,
    watching,
    syncing,
    onSync,
    onFix,
    onReloadAddons,
    onImportAddons,
    onToggleActive,
    onDelete,
    selecting = false,
    selectedIds,
    onToggleSelect,
    pins,
    strategyFor,
}: Props) {
    const router = useRouter();
    // Sync history, opened from a card's ⋯ menu: it points at that ⋯.
    const [historyFor, setHistoryFor] = useState<V2Person | null>(null);
    const hiddenPeople = new Set(peopleArrange.hidden);
    const byKey = new Map(groups.map((g) => [g.key, g]));
    const groupKeyOf = (p: V2Person) => {
        const g = groups.find((x) => x.name === p.groups[0]);
        return g ? g.key : NO_GROUP_KEY;
    };
    const peopleById = new Map(people.map((p) => [p.id, p]));
    const dragHint = (activeId: string, overId: string | null) => {
        const a = peopleById.get(activeId);
        const o = overId ? peopleById.get(overId) : undefined;
        if (!(a && o)) {
            return null;
        }
        const to = groupKeyOf(o);
        if (to === groupKeyOf(a)) {
            return null;
        }
        return `Moves ${a.name} to ${byKey.get(to)?.name ?? "No group"}`;
    };

    const menuFor = (p: V2Person): V2CardMenuItem[] => [
        {
            icon: <ArrowTopRightOnSquareIcon className="h-4 w-4" />,
            label: "Open",
            onClick: () => router.push(`/users/${p.id}`),
        },
        ...(p.hasAddons === false
            ? []
            : [
                  {
                      disabled: syncing.has(p.id),
                      icon: <ArrowPathIcon className="h-4 w-4" />,
                      label: "Sync",
                      onClick: () => onSync(p),
                  },
                  ...(p.syncAccount
                      ? [
                            {
                                icon: <ClockIcon className="h-4 w-4" />,
                                label: "Sync history",
                                onClick: () => setHistoryFor(p),
                            },
                        ]
                      : []),
                  {
                      icon: <ArrowPathRoundedSquareIcon className="h-4 w-4" />,
                      label: "Reload addons",
                      onClick: () => onReloadAddons(p),
                  },
                  {
                      icon: <ArrowDownTrayIcon className="h-4 w-4" />,
                      label: "Import addons",
                      onClick: () => onImportAddons(p),
                  },
              ]),
        {
            icon: <PowerIcon className="h-4 w-4" />,
            label: p.status === "expired" ? "Switch on" : "Switch off",
            onClick: () => onToggleActive(p),
        },
        {
            danger: true,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Delete",
            onClick: () => onDelete(p),
        },
    ];

    const pinBtn = (id: string, name: string) => {
        const on = pins.isPinned(id);
        return (
            <button
                aria-label={on ? `Unpin ${name}` : `Pin ${name}`}
                aria-pressed={on}
                className={`arrange-icon${on ? "arrange-icon-on" : ""}`}
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    pins.toggle(id);
                }}
                title={on ? "Unpin" : "Pin to the front"}
                type="button"
            >
                <MapPinIcon className="h-4 w-4" />
            </button>
        );
    };
    const hideBtn = (p: V2Person) => (
        <span className="flex gap-1.5">
            <V2Grip label={`Drag ${p.name}`} />
            {pinBtn(p.id, p.name)}
            <button
                aria-label={`Hide ${p.name}`}
                className="arrange-icon"
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    peopleArrange.hide(p.id);
                }}
                title="Hide on this page"
                type="button"
            >
                <EyeIcon className="h-4 w-4" />
            </button>
        </span>
    );
    const pinMark = (p: V2Person) =>
        pins.isPinned(p.id) ? (
            <MapPinSolid
                aria-label="Pinned"
                className="h-4 w-4 shrink-0"
                style={{ color: "var(--color-primary)" }}
            />
        ) : null;

    const action = (p: V2Person) => {
        if (arrange.arranging) {
            return hideBtn(p);
        }
        if (selecting) {
            return;
        }
        if (p.connectionError) {
            return (
                <V2Button onClick={() => onFix(p)} primary>
                    Fix sign-in
                </V2Button>
            );
        }
        const busy = syncing.has(p.id);
        return (
            <V2Button
                disabled={busy}
                icon={<ArrowPathIcon className={`w-4 h-4${busy ? "animate-spin" : ""}`} />}
                onClick={() => onSync(p)}
            >
                {busy ? "Syncing" : "Sync"}
            </V2Button>
        );
    };

    const itemProps = (p: V2Person) => ({
        arranging: arrange.arranging,
        className: arrange.arranging ? "v2-arranging" : "",
        href: `/users/${p.id}`,
        items: menuFor(p),
        menuLabel: `${p.name} options`,
        onToggle: (e?: { shiftKey?: boolean }) => onToggleSelect?.(p.id, e),
        pickId: p.id,
        selected: !!selectedIds?.has(p.id),
        selecting,
        sortData: { label: p.name },
        sortId: p.id,
    });

    return (
        <div>
            <V2DragHint hint={dragHint} />
            {arrange.shown.map((key) => {
                const members = pinFirst(
                    people.filter((p) => groupKeyOf(p) === key && !hiddenPeople.has(p.id)),
                    (p) => p.id,
                    pins.pinned
                );
                const all = people.filter((p) => groupKeyOf(p) === key);
                if (all.length === 0) {
                    return null;
                }
                const g = byKey.get(key);
                const name = g?.name ?? "No group";
                const addons = g?.addons;
                return (
                    <ArrangeSection
                        arrange={arrange}
                        cards
                        id={key}
                        key={key}
                        label={name}
                        meta={`${all.length} ${all.length === 1 ? "person" : "people"}${addons === undefined ? "" : ` · ${addons} addons`}`}
                        noun="group"
                        title={
                            <span className="flex min-w-0 items-center gap-2.5">
                                {g ? (
                                    <GroupPicture
                                        avatarUrl={g.avatarUrl}
                                        colorIndex={g.colorIndex}
                                        name={name}
                                        ring={false}
                                        size="sm"
                                    />
                                ) : (
                                    <span className="h-8 w-8 shrink-0 rounded-[30%] border border-default border-dashed" />
                                )}
                                <span className="truncate">{name}</span>
                            </span>
                        }
                    >
                        {members.length === 0 ? (
                            <p className="py-2 text-muted text-sm">
                                Everyone in this group is hidden on this page.
                            </p>
                        ) : view === "grid" ? (
                            <SortableContext
                                items={members.map((p) => p.id)}
                                strategy={
                                    strategyFor?.(members.map((p) => p.id)) ?? rectSortingStrategy
                                }
                            >
                                <V2Grid stretch={{ arrange, id: key }}>
                                    {members.map((p) => (
                                        <PersonTile
                                            action={action(p)}
                                            itemProps={itemProps(p)}
                                            key={p.id}
                                            onFix={onFix}
                                            onSync={onSync}
                                            p={p}
                                            pinMark={pinMark(p)}
                                            syncing={syncing.has(p.id)}
                                            watching={watching.get(p.id)}
                                        />
                                    ))}
                                </V2Grid>
                            </SortableContext>
                        ) : (
                            <SortableContext
                                items={members.map((p) => p.id)}
                                strategy={
                                    strategyFor?.(members.map((p) => p.id)) ??
                                    verticalListSortingStrategy
                                }
                            >
                                <V2List>
                                    {members.map((p) => (
                                        <PersonRow
                                            action={action(p)}
                                            itemProps={itemProps(p)}
                                            key={p.id}
                                            onFix={onFix}
                                            p={p}
                                            pinMark={pinMark(p)}
                                            syncing={syncing.has(p.id)}
                                            watching={watching.get(p.id)}
                                        />
                                    ))}
                                </V2List>
                            </SortableContext>
                        )}
                    </ArrangeSection>
                );
            })}
            {historyFor && (
                <SyncHistoryPopup
                    account={historyFor.syncAccount || undefined}
                    anchor={() => menuButtonOf(historyFor.id)}
                    key={historyFor.id}
                    name={historyFor.name}
                    onClose={() => setHistoryFor(null)}
                    pointer="end"
                    userId={historyFor.id}
                />
            )}
        </div>
    );
}

/** Where a person's ⋯ button is now (their card or row, if the ⋯ is hidden). */
function menuButtonOf(id: string): DOMRect | null {
    const href = `/users/${id}`;
    const item = [...document.querySelectorAll<HTMLElement>("[data-v2-item]")].find(
        (el) =>
            el.getAttribute("href") === href || el.querySelector(`a[href="${CSS.escape(href)}"]`)
    );
    const button = item?.querySelector<HTMLElement>('button[aria-haspopup="menu"]');
    return (button ?? item)?.getBoundingClientRect() ?? null;
}

interface CardParts {
    action: React.ReactNode;
    itemProps: Omit<React.ComponentProps<typeof V2Item>, "view" | "children">;
    onFix: (p: V2Person) => void;
    /** Swipe actions on a phone (tiles only). */
    onSync?: (p: V2Person) => void;
    p: V2Person;
    pinMark: React.ReactNode;
    syncing: boolean;
    watching: string | undefined;
}

function usePersonStatus(p: V2Person, watching: string | undefined, syncing: boolean) {
    const sync = useV2Sync({
        enabled: p.hasAddons !== false && p.status !== "expired" && !p.connectionError,
        syncing,
        userId: p.id,
    });
    return statusOf(p, watching, sync);
}

function PersonTile({
    p,
    watching,
    syncing,
    itemProps,
    action,
    pinMark,
    onFix,
    onSync,
}: CardParts) {
    const st = usePersonStatus(p, watching, syncing);
    return (
        <V2Item
            view="card"
            {...itemProps}
            className={`h-full ${itemProps.className ?? ""}`}
            working={syncing}
        >
            {/* Phones: swipe the card to the left for Sync and Open. */}
            <SwipeActions
                actions={[
                    ...(p.hasAddons !== false && !p.connectionError && onSync
                        ? [{ label: "Sync", onClick: () => onSync(p), tone: "main" as const }]
                        : []),
                    {
                        label: "Open",
                        onClick: () => {
                            window.location.assign(`/users/${p.id}`);
                        },
                    },
                ]}
            >
                <V2Card action={action}>
                    {/* Peek at a person reads who this card is from here. */}
                    <span data-peek-id={p.id} hidden />
                    <div className="flex min-w-0 items-center gap-3.5">
                        <UserAvatar
                            colorIndex={p.colorIndex}
                            email={p.email}
                            name={p.name}
                            size="lg"
                            src={p.avatarUrl || undefined}
                            useGravatar={p.useGravatar}
                            userId={p.id}
                        />
                        <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                                <span className="min-w-0 break-words font-semibold text-[17px] text-default">
                                    <Highlight text={p.name} />
                                </span>
                                {pinMark}
                            </div>
                            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                                <V2AppPill color={p.appColor} label={p.appLabel} />
                                {p.profileOwner && (
                                    <ProfileOwnerPill
                                        insideLink
                                        linked={!itemProps.selecting}
                                        look="v2"
                                        name={p.name}
                                        owner={p.profileOwner}
                                    />
                                )}
                                {p.connectionError && <SignInPill onFix={onFix} p={p} />}
                            </div>
                        </div>
                    </div>
                    <div>
                        <V2Status tone={st.tone}>{st.words}</V2Status>
                        <div
                            className="mt-1 break-words text-[13px] text-muted"
                            title={st.lineTitle}
                        >
                            {st.line}
                        </div>
                    </div>
                    <div className="flex gap-4 text-[13px]">
                        <span>
                            <b className="text-[15px] text-default">{watched(p.watchTime)}</b>
                            <span className="text-muted"> watched</span>
                        </span>
                        <span>
                            <b className="text-[15px] text-default">{p.addonCount}</b>
                            <span className="text-muted"> addons</span>
                        </span>
                    </div>
                </V2Card>
            </SwipeActions>
        </V2Item>
    );
}

function PersonRow({ p, watching, syncing, itemProps, action, pinMark, onFix }: CardParts) {
    const st = usePersonStatus(p, watching, syncing);
    return (
        <V2Item view="row" {...itemProps} working={syncing}>
            <UserAvatar
                colorIndex={p.colorIndex}
                email={p.email}
                name={p.name}
                size="md"
                src={p.avatarUrl || undefined}
                useGravatar={p.useGravatar}
                userId={p.id}
            />
            <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                    <b className="fx-name truncate text-default">
                        <Highlight text={p.name} />
                    </b>
                    {pinMark}
                    <V2AppPill color={p.appColor} label={p.appLabel} />
                    {p.profileOwner && (
                        <ProfileOwnerPill
                            insideLink
                            linked={!itemProps.selecting}
                            look="v2"
                            name={p.name}
                            owner={p.profileOwner}
                        />
                    )}
                    {p.connectionError && <SignInPill onFix={onFix} p={p} />}
                </div>
                <div className="truncate text-[12.5px] text-muted" title={st.lineTitle}>
                    {st.line}
                </div>
            </div>
            <div className="v2-col w-[190px]">
                <V2Status tone={st.tone}>{st.words}</V2Status>
            </div>
            <div className="v2-col w-[130px] text-[13px] text-muted">
                {watched(p.watchTime)} watched
            </div>
            <div className="v2-col w-[80px] text-[13px] text-muted">{p.addonCount} addons</div>
            {action}
        </V2Item>
    );
}
