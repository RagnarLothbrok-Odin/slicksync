"use client";

// The v2 page for one addon (Themes → Page design → v2). The page keeps its
// data and handlers; these are the pieces it draws differently: who has the
// addon, what it gives, how it has been answering, and its address and proxy.

import { closestCenter, DndContext, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
    ArrowPathIcon,
    Bars3Icon,
    CheckIcon,
    DocumentDuplicateIcon,
    MagnifyingGlassIcon,
    PlusIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { ToggleSwitch } from "@/components/ui";
import { avatarColorFill } from "@/components/ui/Avatar";
import { DragOverlay } from "@/components/ui/DragSortable";
import { WorkLine } from "@/components/ui/WorkLine";
import { V2Button } from "@/components/v2/V2Bits";
import { V2Box } from "@/components/v2/V2Detail";

type Sensors = React.ComponentProps<typeof DndContext>["sensors"];

/** What the addon is mostly for, in one word, from the things it gives. */
export function addonKind(resources: string[]): string {
    const has = (r: string) => resources.includes(r);
    if (has("stream")) {
        return "Streams";
    }
    if (has("subtitles")) {
        return "Subtitles";
    }
    if (has("catalog") || has("addon_catalog")) {
        return "Catalogs";
    }
    if (has("meta")) {
        return "Details";
    }
    return "Addon";
}

const chipClass =
    "inline-flex items-center gap-1.5 rounded-full border border-default bg-surface px-3 py-1.5 text-[13.5px]";

// ---------------------------------------------------------------- Given to

export interface V2AddonGroup {
    color?: string;
    colorIndex?: number;
    id: string;
    name: string;
    users?: number;
}

export function GivenToV2({
    groups,
    onAdd,
    onRemove,
    onSync,
}: {
    groups: V2AddonGroup[];
    onAdd: () => void;
    onRemove: (g: V2AddonGroup) => void;
    onSync: (g: V2AddonGroup) => void;
}) {
    return (
        <div className="flex flex-wrap gap-2.5">
            {groups.map((g) => (
                <span className={`${chipClass} pr-1.5`} key={g.id}>
                    <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: g.color || avatarColorFill(g.colorIndex ?? 0) }}
                    />
                    <Link
                        className="font-medium text-default hover:underline"
                        href={`/groups/${g.id}`}
                    >
                        {g.name}
                    </Link>
                    <span className="text-[12.5px] text-muted">
                        · {g.users || 0} {g.users === 1 ? "person" : "people"}
                    </span>
                    <button
                        aria-label={`Sync ${g.name}`}
                        className="rounded-full p-1 text-muted hover:bg-surface-hover hover:text-default"
                        onClick={() => onSync(g)}
                        title={`Sync ${g.name}`}
                        type="button"
                    >
                        <ArrowPathIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                        aria-label={`Remove from ${g.name}`}
                        className="rounded-full p-1 text-muted hover:bg-surface-hover hover:text-error"
                        onClick={() => onRemove(g)}
                        title={`Take it off ${g.name}`}
                        type="button"
                    >
                        <XMarkIcon className="h-3.5 w-3.5" />
                    </button>
                </span>
            ))}
            <button
                className={`${chipClass} border-dashed text-muted hover:bg-surface-hover hover:text-default`}
                onClick={onAdd}
                type="button"
            >
                <PlusIcon className="h-4 w-4" />
                Add to a group
            </button>
        </div>
    );
}

// ------------------------------------------------------------- What it gives

export function ResourcesV2({
    names,
    selected,
    onToggle,
    onReset,
    saving,
}: {
    names: string[];
    selected: Set<string>;
    onToggle: (name: string) => void;
    onReset: () => void;
    saving: boolean;
}) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            {names.length === 0 && <span className="text-muted text-sm">Nothing listed yet.</span>}
            {names.map((name) => {
                const on = selected.has(name);
                return (
                    <button
                        aria-pressed={on}
                        className={`${chipClass} ${on ? "text-default" : "text-subtle"} hover:bg-surface-hover`}
                        key={name}
                        onClick={() => onToggle(name)}
                        type="button"
                    >
                        {on ? (
                            <CheckIcon
                                className="h-3.5 w-3.5"
                                style={{ color: "var(--color-primary)" }}
                            />
                        ) : (
                            <span className="h-3.5 w-3.5 rounded-full border border-default" />
                        )}
                        {name}
                    </button>
                );
            })}
            <span className="flex-1" />
            {saving && (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent text-muted" />
            )}
            <V2Button onClick={onReset}>Reset</V2Button>
        </div>
    );
}

function CatalogRow({
    catalog,
    id,
    isSelected,
    onToggle,
}: {
    catalog: { id?: string; name?: string; type?: string };
    id: string;
    isSelected: boolean;
    onToggle: () => void;
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id,
    });
    return (
        <div
            className="flex items-center gap-2.5 border-default border-t py-2 first:border-t-0"
            ref={setNodeRef}
            style={{
                opacity: isDragging ? 0 : 1,
                transform: CSS.Translate.toString(transform),
                transition: isDragging ? "none" : transition,
            }}
        >
            <button
                type="button"
                {...attributes}
                {...listeners}
                aria-label="Drag to reorder"
                className="cursor-grab rounded p-1 text-subtle active:cursor-grabbing"
                style={{ touchAction: "none" }}
            >
                <Bars3Icon className="h-5 w-5" />
            </button>
            <button
                aria-pressed={isSelected}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={onToggle}
                type="button"
            >
                <span
                    className={`truncate font-medium ${isSelected ? "text-default" : "text-subtle"}`}
                >
                    {catalog.name || catalog.id}
                </span>
                <span className="v2-chip text-muted">{catalog.type}</span>
            </button>
            <button
                aria-label={isSelected ? "Leave this catalog out" : "Include this catalog"}
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2"
                onClick={onToggle}
                style={
                    isSelected
                        ? {
                              background: "var(--color-primary)",
                              borderColor: "var(--color-primary)",
                          }
                        : { borderColor: "var(--color-surface-border)" }
                }
                type="button"
            >
                {isSelected && <CheckIcon className="h-3 w-3 text-white" />}
            </button>
        </div>
    );
}

interface Catalog {
    id?: string;
    name?: string;
    type?: string;
}

export function CatalogsV2({
    regular,
    search,
    selected,
    keyOf,
    sensors,
    saving,
    activeId,
    onToggle,
    onToggleAll,
    onReset,
    onDragStart,
    onDragEnd,
}: {
    regular: Catalog[];
    search: Catalog[];
    selected: Set<string>;
    keyOf: (c: Catalog) => string;
    sensors: Sensors;
    saving: boolean;
    activeId: string | null;
    onToggle: (key: string) => void;
    onToggleAll: (which: "regular" | "search") => void;
    onReset: () => void;
    onDragStart: (e: DragStartEvent) => void;
    onDragEnd: (e: DragEndEvent) => void;
}) {
    const [query, setQuery] = useState("");
    const q = query.trim().toLowerCase();
    const match = (c: Catalog) =>
        !q || `${c.name || ""} ${c.id || ""} ${c.type || ""}`.toLowerCase().includes(q);
    const shownRegular = regular.filter(match);
    const shownSearch = search.filter(match);
    const allRegular = regular.length > 0 && regular.every((c) => selected.has(keyOf(c)));
    const allSearch = search.length > 0 && search.every((c) => selected.has(keyOf(c)));

    const group = (label: string, all: boolean, which: "regular" | "search", shown: Catalog[]) => (
        <div className="min-w-0">
            <div className="flex items-center gap-2 py-1.5">
                <span className="flex-1 font-semibold text-[12.5px] text-muted">{label}</span>
                <button
                    className="font-medium text-[12.5px] text-primary hover:underline"
                    onClick={() => onToggleAll(which)}
                    type="button"
                >
                    {all ? "Leave all out" : "Include all"}
                </button>
            </div>
            {shown.length === 0 && <p className="py-2 text-muted text-sm">No catalogs match.</p>}
            <SortableContext items={shown.map(keyOf)} strategy={verticalListSortingStrategy}>
                {shown.map((c) => (
                    <CatalogRow
                        catalog={c}
                        id={keyOf(c)}
                        isSelected={selected.has(keyOf(c))}
                        key={keyOf(c)}
                        onToggle={() => onToggle(keyOf(c))}
                    />
                ))}
            </SortableContext>
        </div>
    );

    const active = activeId ? [...regular, ...search].find((c) => keyOf(c) === activeId) : null;
    return (
        <V2Box className="mt-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
                <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl border border-default bg-surface-hover px-3 py-1.5">
                    <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-muted" />
                    <input
                        aria-label="Find a catalog"
                        className="min-w-0 flex-1 bg-transparent text-default text-sm"
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Find a catalog"
                        style={{ border: "none", boxShadow: "none", outline: "none" }}
                        value={query}
                    />
                </label>
                {saving && (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent text-muted" />
                )}
                <V2Button onClick={onReset}>Reset</V2Button>
            </div>
            <div className="pb-1 text-[12.5px] text-muted">
                Drag to reorder; untick to leave a catalog out.
            </div>
            {regular.length === 0 && search.length === 0 ? (
                <p className="py-2 text-muted text-sm">No catalogs available</p>
            ) : (
                <DndContext
                    collisionDetection={closestCenter}
                    onDragEnd={onDragEnd}
                    onDragStart={onDragStart}
                    sensors={sensors}
                >
                    <div
                        className="grid grid-cols-1 gap-x-8 gap-y-3 lg:grid-cols-2"
                        style={{ userSelect: "none" }}
                    >
                        {regular.length > 0 &&
                            group("Catalogs", allRegular, "regular", shownRegular)}
                        {search.length > 0 &&
                            group("Search catalogs", allSearch, "search", shownSearch)}
                    </div>
                    <DragOverlay>
                        {active ? (
                            <div className="flex items-center gap-2.5 rounded-xl border border-default bg-surface px-3 py-2 shadow-lg">
                                <Bars3Icon className="h-5 w-5 text-subtle" />
                                <span className="truncate font-medium text-default">
                                    {active.name || active.id}
                                </span>
                                <span className="v2-chip text-muted">{active.type}</span>
                            </div>
                        ) : null}
                    </DragOverlay>
                </DndContext>
            )}
        </V2Box>
    );
}

// -------------------------------------------------------------------- Health

export interface V2HealthCheck {
    checkedAt: string;
    error: string | null;
    id: string;
    isOnline: boolean;
    responseTimeMs: number | null;
}

/** How the last run of checks reads, in words. */
export function healthSummary(history: V2HealthCheck[]): string {
    if (history.length === 0) {
        return "no checks yet";
    }
    const newestFirst = [...history].sort(
        (a, b) => +new Date(b.checkedAt) - +new Date(a.checkedAt)
    );
    const state = newestFirst[0].isOnline;
    let run = 0;
    for (const h of newestFirst) {
        if (h.isOnline === state) {
            run++;
        } else {
            break;
        }
    }
    const n = `${run} check${run === 1 ? "" : "s"}`;
    return state ? `online for ${n} in a row` : `not answering for ${n} in a row`;
}

export function HealthStripV2({
    history,
    loading,
    error,
    aiSummary,
    isChecking,
    onCheck,
}: {
    history: V2HealthCheck[];
    loading: boolean;
    error: string | null;
    aiSummary: string | null;
    isChecking: boolean;
    onCheck: () => void;
}) {
    const [showAll, setShowAll] = useState(false);
    const oldestFirst = [...history].sort(
        (a, b) => +new Date(a.checkedAt) - +new Date(b.checkedAt)
    );
    const misses = history.filter((h) => !h.isOnline);
    const lastMiss = misses.length
        ? [...misses].sort((a, b) => +new Date(b.checkedAt) - +new Date(a.checkedAt))[0]
        : null;
    return (
        <div className="relative">
            <WorkLine on={isChecking} />
            {loading ? (
                <div className="flex gap-0.5">
                    {Array.from({ length: 30 }).map((_, i) => (
                        <span className="skeleton-fill h-[26px] flex-1 rounded-[3px]" key={i} />
                    ))}
                </div>
            ) : error || oldestFirst.length === 0 ? (
                <p className="text-sm text-subtle">
                    {error ? error : "No health checks recorded yet. Choose Check now to run one."}
                </p>
            ) : (
                <>
                    <div
                        aria-label={`Last ${oldestFirst.length} checks, ${healthSummary(history)}`}
                        className="flex gap-0.5"
                        role="img"
                    >
                        {oldestFirst.map((h) => (
                            <span
                                className="h-[26px] min-w-[3px] flex-1 rounded-[3px]"
                                key={h.id}
                                style={{
                                    background: h.isOnline
                                        ? "var(--color-success, #22c55e)"
                                        : "var(--color-error, #ef4444)",
                                }}
                                title={`${new Date(h.checkedAt).toLocaleString()} · ${h.isOnline ? "Online" : `Not answering${h.error ? `: ${h.error}` : ""}`}`}
                            />
                        ))}
                    </div>
                    <div className="mt-2 text-[12.5px] text-muted">
                        Last {oldestFirst.length} checks
                        {lastMiss
                            ? ` · last miss ${new Date(lastMiss.checkedAt).toLocaleString()}`
                            : " · no misses"}
                    </div>
                </>
            )}
            {aiSummary && (
                <p className="mt-3 rounded-xl bg-surface-hover px-3 py-2.5 text-default text-sm">
                    {aiSummary}
                </p>
            )}
            <div className="mt-3.5 flex flex-wrap gap-2.5">
                <V2Button
                    disabled={isChecking}
                    icon={
                        <ArrowPathIcon className={`h-4 w-4 ${isChecking ? "animate-spin" : ""}`} />
                    }
                    onClick={onCheck}
                >
                    {isChecking ? "Checking..." : "Check now"}
                </V2Button>
                {oldestFirst.length > 0 && (
                    <V2Button onClick={() => setShowAll((v) => !v)}>
                        {showAll ? "Hide the list" : "Show every check"}
                    </V2Button>
                )}
            </div>
            {showAll && (
                <div className="mt-3 max-h-[340px] divide-y divide-[var(--color-surface-border)] overflow-y-auto rounded-xl border border-default">
                    {[...oldestFirst].reverse().map((h) => (
                        <div className="flex items-center gap-3 px-3 py-2 text-sm" key={h.id}>
                            <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{
                                    background: h.isOnline
                                        ? "var(--color-success, #22c55e)"
                                        : "var(--color-error, #ef4444)",
                                }}
                            />
                            <span className={h.isOnline ? "text-default" : "text-error"}>
                                {h.isOnline ? "Online" : "Not answering"}
                            </span>
                            <span className="flex-1 truncate text-[12.5px] text-muted">
                                {new Date(h.checkedAt).toLocaleString()}
                                {!h.isOnline && h.error ? ` · ${h.error}` : ""}
                            </span>
                            {h.responseTimeMs != null && (
                                <span className="text-[12.5px] text-muted">
                                    {h.responseTimeMs} ms
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export interface V2BackupLink {
    id: string;
    isOnline?: boolean;
    name: string;
    version?: string;
}

export function BackupChainV2({
    chain,
    activeId,
    message,
    busy,
    onAdd,
    onRemove,
}: {
    chain: V2BackupLink[];
    activeId?: string;
    message?: string;
    busy: boolean;
    onAdd: () => void;
    onRemove: () => void;
}) {
    return (
        <div>
            <div className="mb-2 font-semibold text-[12.5px] text-muted">Backup</div>
            {chain.length === 0 ? (
                <p className="mb-3 text-muted text-sm">
                    No backup yet. Add one to take over when this addon is not answering.
                </p>
            ) : (
                <div className="mb-3 flex flex-col gap-2">
                    {chain.map((b, i) => (
                        <div
                            className="flex items-center gap-2.5 rounded-xl border border-default bg-surface-hover px-3 py-2"
                            key={b.id}
                        >
                            <span className="shrink-0 text-[12.5px] text-muted">
                                Backup {i + 1}
                            </span>
                            <Link
                                className="truncate font-medium text-default hover:underline"
                                href={`/addons/${b.id}`}
                            >
                                {b.name || "Unnamed addon"}
                            </Link>
                            {b.version && <span className="v2-chip text-muted">v{b.version}</span>}
                            <span className="ml-auto shrink-0 text-[12.5px] text-muted">
                                {activeId === b.id
                                    ? "In use now"
                                    : b.isOnline
                                      ? "Online"
                                      : "Not answering"}
                            </span>
                        </div>
                    ))}
                    {message && <p className="text-[12.5px] text-muted">{message}</p>}
                </div>
            )}
            <div className="flex flex-wrap gap-2.5">
                <V2Button disabled={busy} icon={<PlusIcon className="h-4 w-4" />} onClick={onAdd}>
                    {chain.length === 0 ? "Add a backup addon" : "Add another backup"}
                </V2Button>
                {chain.length > 0 && (
                    <V2Button disabled={busy} onClick={onRemove}>
                        Remove the backups
                    </V2Button>
                )}
            </div>
        </div>
    );
}

// ---------------------------------------------------------- Address and proxy

export interface DiffLine {
    text: string;
    type: "same" | "add" | "del";
}

export function ManifestV2({
    lines,
    json,
    open,
    onToggle,
}: {
    lines: DiffLine[] | null;
    json: string;
    open: boolean;
    onToggle: () => void;
}) {
    const hasDiff = !!lines && lines.some((l) => l.type !== "same");
    return (
        <div>
            <div className="flex flex-wrap items-center gap-3">
                <b className="text-[14.5px]">Manifest</b>
                <span className="flex-1 text-[12.5px] text-muted">
                    {lines
                        ? hasDiff
                            ? "What you changed from the original"
                            : "Same as the original"
                        : "The addon’s own description of itself"}
                </span>
                <V2Button onClick={onToggle}>
                    {open ? "Hide" : lines ? "Show changes" : "Show manifest"}
                </V2Button>
            </div>
            {open && (
                <div className="mt-3">
                    {lines ? (
                        <>
                            {!hasDiff && (
                                <p className="mb-2 text-subtle text-xs italic">
                                    No differences — manifests are identical.
                                </p>
                            )}
                            <pre className="max-h-[32rem] overflow-auto rounded-xl border border-default bg-surface p-4 font-mono text-xs leading-5">
                                {lines.map((line, i) => (
                                    <span
                                        className={`block ${line.type === "del" ? "bg-red-500/10 text-red-400" : line.type === "add" ? "bg-green-500/10 text-green-400" : "text-subtle"}`}
                                        key={i}
                                    >
                                        {line.type === "del"
                                            ? "- "
                                            : line.type === "add"
                                              ? "+ "
                                              : "  "}
                                        {line.text}
                                    </span>
                                ))}
                            </pre>
                        </>
                    ) : (
                        <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-xl border border-default bg-surface p-4 font-mono text-subtle text-xs">
                            {json}
                        </pre>
                    )}
                </div>
            )}
        </div>
    );
}

export function ProxyV2({
    enabled,
    onToggle,
    toggling,
    url,
    onCopy,
    uuid,
    onRegenerate,
    regenerating,
    vaultified,
    onVault,
    vaulting,
}: {
    enabled: boolean;
    onToggle: () => void;
    toggling: boolean;
    url: string | null;
    onCopy: () => void;
    uuid?: string | null;
    onRegenerate: () => void;
    regenerating: boolean;
    vaultified: boolean;
    onVault: () => void;
    vaulting: boolean;
}) {
    return (
        <div>
            <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                    <b className="text-[14.5px]">Proxy</b>
                    <div className="text-[12.5px] text-muted">
                        Hide the original addon address behind one of ours.
                    </div>
                </div>
                <span className="text-muted text-sm">{enabled ? "On" : "Off"}</span>
                <ToggleSwitch checked={enabled} disabled={toggling} onChange={onToggle} />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-surface-hover px-3.5 py-3">
                <div className="min-w-[220px] flex-1">
                    <div className="font-medium text-default text-sm">Keys stay in the Vault</div>
                    <div className="mt-0.5 text-muted text-xs">
                        {vaultified
                            ? "The stored address holds a placeholder, not the key. Changing the Vault entry needs no rewrite and no re-sync - the proxy uses the current secret on every request."
                            : "Replace the key inside the addon address with a Vault reference. The real key then never appears in the stored address, synced manifests, or on any device."}
                    </div>
                </div>
                <V2Button disabled={vaulting} onClick={onVault}>
                    {vaulting ? "Working..." : vaultified ? "Restore plain URL" : "Vault-inject"}
                </V2Button>
            </div>

            {enabled && (
                <div className="mt-3 flex flex-col gap-3">
                    <div className="rounded-xl border border-default bg-surface px-3.5 py-3">
                        <div className="mb-2 font-medium text-default text-sm">Proxy address</div>
                        {url ? (
                            <div className="flex items-center gap-2">
                                <code className="min-w-0 flex-1 break-all rounded-lg bg-surface-hover p-2 font-mono text-subtle text-xs">
                                    {url}
                                </code>
                                <button
                                    aria-label="Copy the proxy address"
                                    className="v2-btn"
                                    onClick={onCopy}
                                    style={{ padding: "7px 10px" }}
                                    title="Copy"
                                    type="button"
                                >
                                    <DocumentDuplicateIcon className="h-4 w-4" />
                                </button>
                            </div>
                        ) : (
                            <p className="text-sm text-subtle">
                                The proxy address appears once it is on.
                            </p>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-hover px-3.5 py-2.5">
                        <span className="text-muted text-xs">UUID</span>
                        <code className="min-w-0 flex-1 break-all font-mono text-subtle text-xs">
                            {uuid || "Not generated"}
                        </code>
                        <V2Button
                            disabled={regenerating}
                            icon={
                                <ArrowPathIcon
                                    className={`h-4 w-4 ${regenerating ? "animate-spin" : ""}`}
                                />
                            }
                            onClick={onRegenerate}
                        >
                            Regenerate
                        </V2Button>
                    </div>
                </div>
            )}
        </div>
    );
}

/** A labelled block inside a section's box. */
export function AddonBlock({ children }: { children: ReactNode }) {
    return (
        <div className="border-default border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
            {children}
        </div>
    );
}
