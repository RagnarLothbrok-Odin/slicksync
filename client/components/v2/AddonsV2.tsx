"use client";

// Addons in the v2 page design: every addon together in one grid or list (the
// page's filter tabs narrow it), with health in words, what each one gives
// under its name and which groups have it. Pinned addons come first; single
// addons can be pinned or hidden through the page's Arrange mode.

import {
    rectSortingStrategy,
    SortableContext,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
    ArrowPathIcon,
    ArrowTopRightOnSquareIcon,
    Cog6ToothIcon,
    EyeIcon,
    LockClosedIcon,
    MapPinIcon,
    PencilIcon,
    PlusIcon,
    PowerIcon,
    PuzzlePieceIcon,
    ShieldCheckIcon,
    ShieldExclamationIcon,
    Square2StackIcon,
    TagIcon,
    TrashIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { MapPinIcon as MapPinSolid } from "@heroicons/react/24/solid";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { avatarColorFill } from "@/components/ui/Avatar";
import { Highlight } from "@/components/ui/Highlight";
import type { PageArrange } from "@/lib/arrange";
import { pinFirst } from "@/lib/arrange-core";
import { GroupPicture } from "./GroupPicture";
import {
    V2Button,
    V2Card,
    type V2CardMenuItem,
    V2DragHint,
    V2Grid,
    V2Grip,
    V2Item,
    V2List,
    V2NameField,
    V2Status,
} from "./V2Bits";

export interface V2Addon {
    /** The addon's own configuration page, when it has one. */
    configUrl?: string | null;
    groupCount: number;
    groups: { name: string; colorIndex?: number; avatarUrl?: string | null }[];
    hasCatalogs: boolean;
    healthError?: string;
    id: string;
    isActive: boolean;
    isOnline?: boolean;
    isProtected?: boolean;
    logo?: string | null;
    name: string;
    resources: string[];
    /** Its label (a tag), if it has one. */
    tag?: string | null;
    version?: string;
}

/** What the ⋯ menu does; the page owns every handler and modal. */
export interface V2AddonActions {
    clone: (a: V2Addon) => void;
    createTag: (a: V2Addon, name: string) => void;
    moveToVault: (a: V2Addon) => void;
    remove: (a: V2Addon) => void;
    rename: (a: V2Addon, name: string) => Promise<void>;
    setTag: (a: V2Addon, tag: string | null) => void;
    toggleActive: (a: V2Addon) => void;
    toggleProtect: (a: V2Addon) => void;
}

/** What an addon mainly gives, in a word. */
export function addonKind(a: V2Addon) {
    if (a.resources.includes("stream")) {
        return "Streams";
    }
    if (a.hasCatalogs || a.resources.includes("catalog")) {
        return "Catalogs";
    }
    if (a.resources.includes("subtitles")) {
        return "Subtitles";
    }
    return "Other";
}

/** "v1.2.0 · Streams" */
const kindLine = (a: V2Addon) =>
    [a.version && `v${a.version.replace(/^v/i, "")}`, addonKind(a)].filter(Boolean).join(" · ");

function Health({ a }: { a: V2Addon }) {
    if (!a.isActive) {
        return <V2Status tone="off">Switched off</V2Status>;
    }
    if (a.isOnline === false) {
        return <V2Status tone="bad">Not answering</V2Status>;
    }
    if (a.isOnline === true) {
        return <V2Status tone="live">Online</V2Status>;
    }
    return <V2Status tone="ok">Not checked yet</V2Status>;
}

function Logo({ a, size }: { a: V2Addon; size: number }) {
    return (
        <span
            className="flex shrink-0 items-center justify-center overflow-hidden rounded-[14px] text-muted"
            style={{
                background: "var(--color-surface-elevated, var(--color-surface-hover))",
                height: size,
                width: size,
            }}
        >
            {a.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    alt=""
                    className="h-full w-full object-contain p-1.5"
                    height={64}
                    loading="lazy"
                    onErrorCapture={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                    src={a.logo}
                    width={64}
                />
            ) : (
                <PuzzlePieceIcon className="h-1/2 w-1/2" />
            )}
        </span>
    );
}

function Groups({ a, max }: { a: V2Addon; max?: number }) {
    if (a.groups.length === 0) {
        return (
            <span className="text-[13px] text-muted">
                {a.groupCount
                    ? `${a.groupCount} group${a.groupCount === 1 ? "" : "s"}`
                    : "No group yet"}
            </span>
        );
    }
    const list = max ? a.groups.slice(0, max) : a.groups;
    return (
        <span className="flex flex-wrap items-center gap-1.5">
            {list.map((g, i) => (
                <span
                    className="v2-chip !pl-[3px] gap-1.5 text-default"
                    key={`${g.name}-${i}`}
                    style={{
                        borderColor: `color-mix(in srgb, ${avatarColorFill(g.colorIndex ?? 0)} 55%, transparent)`,
                    }}
                >
                    <GroupPicture
                        avatarUrl={g.avatarUrl}
                        colorIndex={g.colorIndex}
                        name={g.name}
                        ring={false}
                        size="xs"
                    />
                    {g.name}
                </span>
            ))}
            {max && a.groups.length > max && (
                <span className="v2-chip text-muted">+{a.groups.length - max}</span>
            )}
        </span>
    );
}

export function AddonsV2({
    addons,
    arrange,
    addonArrange,
    view,
    reloading,
    onReload,
    pins,
    tags,
    tagColors,
    actions,
    selecting,
    selectedIds,
    onToggleSelect,
}: {
    addons: V2Addon[];
    tags: string[];
    tagColors: Record<string, string>;
    actions: V2AddonActions;
    /** Select mode: a circle on each card and a tap picks. */
    selecting: boolean;
    selectedIds: Set<string>;
    onToggleSelect: (id: string, e?: { shiftKey?: boolean }) => void;
    arrange: PageArrange;
    addonArrange: PageArrange;
    view: "grid" | "list";
    reloading: Set<string>;
    onReload: (a: V2Addon) => void;
    /** Pinned addons sit first. */
    pins: { isPinned: (id: string) => boolean; toggle: (id: string) => void; pinned: string[] };
}) {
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
    const pinMark = (a: V2Addon) =>
        pins.isPinned(a.id) ? (
            <MapPinSolid
                aria-label="Pinned"
                className="h-4 w-4 shrink-0"
                style={{ color: "var(--color-primary)" }}
            />
        ) : null;
    const hidden = new Set(addonArrange.hidden);
    const router = useRouter();
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const action = (a: V2Addon) => {
        if (arrange.arranging) {
            return (
                <span className="flex gap-1.5">
                    <V2Grip label={`Drag ${a.name}`} />
                    {pinBtn(a.id, a.name)}
                    <button
                        aria-label={`Hide ${a.name}`}
                        className="arrange-icon"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            addonArrange.hide(a.id);
                        }}
                        title="Hide on this page"
                        type="button"
                    >
                        <EyeIcon className="h-4 w-4" />
                    </button>
                </span>
            );
        }
        const busy = reloading.has(a.id);
        return (
            <V2Button
                disabled={busy}
                icon={<ArrowPathIcon className={`w-4 h-4${busy ? "animate-spin" : ""}`} />}
                onClick={() => onReload(a)}
            >
                {busy ? "Reloading" : "Reload"}
            </V2Button>
        );
    };

    const menuOf = (a: V2Addon): V2CardMenuItem[] => {
        const none = "var(--color-text-muted)";
        return [
            {
                icon: <ArrowTopRightOnSquareIcon className="h-4 w-4" />,
                label: "Open",
                onClick: () => router.push(`/addons/${a.id}`),
            },
            {
                icon: <PencilIcon className="h-4 w-4" />,
                label: "Rename",
                onClick: () => setRenamingId(a.id),
            },
            {
                disabled: !a.configUrl,
                icon: <Cog6ToothIcon className="h-4 w-4" />,
                label: "Configure",
                onClick: () => {
                    if (a.configUrl) {
                        window.open(a.configUrl, "_blank", "noopener,noreferrer");
                    }
                },
            },
            {
                disabled: reloading.has(a.id),
                icon: <ArrowPathIcon className="h-4 w-4" />,
                label: "Reload",
                onClick: () => onReload(a),
            },
            {
                icon: <Square2StackIcon className="h-4 w-4" />,
                label: "Clone",
                onClick: () => actions.clone(a),
            },
            {
                icon: a.isProtected ? (
                    <ShieldExclamationIcon className="h-4 w-4" />
                ) : (
                    <ShieldCheckIcon className="h-4 w-4" />
                ),
                label: a.isProtected ? "Unprotect" : "Protect",
                onClick: () => actions.toggleProtect(a),
            },
            {
                icon: <TagIcon className="h-4 w-4" />,
                label: "Label",
                sub: {
                    items: [
                        ...tags.map(
                            (t): V2CardMenuItem => ({
                                checked: a.tag === t,
                                dot: tagColors[t] || none,
                                label: t,
                                onClick: () => actions.setTag(a, a.tag === t ? null : t),
                            })
                        ),
                        {
                            divider: tags.length > 0,
                            icon: <PlusIcon className="h-4 w-4" />,
                            input: {
                                onSubmit: (text) => actions.createTag(a, text),
                                placeholder: "Tag name…",
                            },
                            label: "New tag…",
                        },
                        {
                            disabled: !a.tag,
                            icon: <XMarkIcon className="h-4 w-4" />,
                            label: "No tag",
                            onClick: () => actions.setTag(a, null),
                        },
                    ],
                    title: "Label",
                },
            },
            {
                icon: <PowerIcon className="h-4 w-4" />,
                label: a.isActive ? "Switch off" : "Switch on",
                onClick: () => actions.toggleActive(a),
            },
            {
                icon: <LockClosedIcon className="h-4 w-4" />,
                label: "Move to Vault",
                onClick: () => actions.moveToVault(a),
            },
            {
                danger: true,
                icon: <TrashIcon className="h-4 w-4" />,
                label: "Delete",
                onClick: () => actions.remove(a),
            },
        ];
    };

    /** Its label: colour and dot. */
    const tagChip = (a: V2Addon) => {
        if (!a.tag) {
            return null;
        }
        const c = tagColors[a.tag] || "var(--color-text-muted)";
        return (
            <span
                className="v2-chip gap-1.5"
                data-tag={a.tag}
                // The same tint as the tag's pill above the grid (hex + alpha), so the two always match.
                style={
                    /^#[0-9a-f]{6}$/i.test(c)
                        ? { background: `${c}26`, borderColor: "transparent", color: c }
                        : {
                              background: "var(--color-surface-hover)",
                              borderColor: "transparent",
                              color: c,
                          }
                }
            >
                <span
                    style={{
                        background: c,
                        borderRadius: 99,
                        display: "inline-block",
                        height: 8,
                        width: 8,
                    }}
                />
                {a.tag}
            </span>
        );
    };
    const shield = (a: V2Addon) =>
        a.isProtected ? (
            <ShieldCheckIcon
                aria-label="Protected"
                className="h-4 w-4 shrink-0 text-muted"
                title="Protected"
            />
        ) : null;

    /** The name: a field while renaming, a link to the addon's own configuration page when it has one, else plain. */
    const nameOf = (a: V2Addon, cls: string) => {
        if (renamingId === a.id) {
            return (
                <V2NameField
                    label={`Name for ${a.name}`}
                    onCancel={() => setRenamingId(null)}
                    onSave={(name) => {
                        setRenamingId(null);
                        actions.rename(a, name).catch(() => undefined);
                    }}
                    size={16}
                    value={a.name}
                />
            );
        }
        if (!a.configUrl) {
            return (
                <span className={cls}>
                    <Highlight text={a.name} />
                </span>
            );
        }
        return (
            <button
                className={`${cls} text-left underline-offset-2 hover:underline`}
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!a.configUrl) {
                        return;
                    }
                    window.open(a.configUrl, "_blank", "noopener,noreferrer");
                }}
                onPointerDown={(e) => e.stopPropagation()}
                title="Open configuration"
                type="button"
            >
                <Highlight text={a.name} />
            </button>
        );
    };

    const itemProps = (a: V2Addon, v: "card" | "row") => ({
        arranging: arrange.arranging,
        href: `/addons/${a.id}`,
        items: menuOf(a),
        menuLabel: `${a.name} options`,
        onToggle: (e?: { shiftKey?: boolean }) => onToggleSelect(a.id, e),
        pickId: a.id,
        selected: selectedIds.has(a.id),
        selecting,
        sortId: a.id,
        view: v,
    });
    const tile = (a: V2Addon) => (
        <V2Item key={a.id} {...itemProps(a, "card")}>
            <V2Card
                action={selecting ? undefined : action(a)}
                footer={selecting ? "Tap to pick" : undefined}
            >
                <div className="flex min-w-0 items-center gap-3.5">
                    <Logo a={a} size={48} />
                    <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                            {nameOf(
                                a,
                                "text-[17px] font-semibold text-default break-words min-w-0"
                            )}
                            {shield(a)}
                            {pinMark(a)}
                        </div>
                        <div className="truncate text-[12.5px] text-muted">{kindLine(a)}</div>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    <Health a={a} />
                    {tagChip(a)}
                </div>
                <Groups a={a} />
            </V2Card>
        </V2Item>
    );
    const row = (a: V2Addon) => (
        <V2Item key={a.id} {...itemProps(a, "row")}>
            <Logo a={a} size={38} />
            <div className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                    {nameOf(a, "fx-name font-bold text-default truncate")}
                    {shield(a)}
                    {pinMark(a)}
                </span>
                <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-muted">
                    <span className="truncate">{kindLine(a)}</span>
                    {tagChip(a)}
                </div>
            </div>
            <div className="v2-col w-[170px]">
                <Health a={a} />
            </div>
            <div className="v2-col w-[220px]">
                <Groups a={a} max={3} />
            </div>
            {selecting ? null : action(a)}
        </V2Item>
    );

    const members = pinFirst(
        addons.filter((a) => !hidden.has(a.id)),
        (a) => a.id,
        pins.pinned
    );
    if (addons.length === 0) {
        return null;
    }
    if (members.length === 0) {
        return <p className="py-2 text-muted text-sm">Every addon here is hidden on this page.</p>;
    }
    const hint = (_active: string, over: string | null) => {
        if (!over) {
            return null;
        }
        if (over === "addon-filter-protected") {
            return "Drop to protect it";
        }
        if (over.startsWith("addon-tag-")) {
            return `Drop to label it ${decodeURIComponent(over.replace("addon-tag-", ""))}`;
        }
        return null;
    };
    return (
        <>
            <SortableContext
                items={members.map((a) => a.id)}
                strategy={view === "grid" ? rectSortingStrategy : verticalListSortingStrategy}
            >
                {view === "grid" ? (
                    <V2Grid stretch={{ arrange: addonArrange, id: "cards", label: "addons" }}>
                        {members.map(tile)}
                    </V2Grid>
                ) : (
                    <V2List>{members.map(row)}</V2List>
                )}
            </SortableContext>
            <V2DragHint hint={hint} />
        </>
    );
}
