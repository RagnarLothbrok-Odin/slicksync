"use client";

// A person's Library in the v2 page design: what they're in the middle of
// first (a bar along each poster shows how far in), then what they've watched,
// then what they've only saved. Search, Everything / Shows / Movies and Select
// sit on one row; picking titles (Select) is how one or many are deleted, so
// nothing the Classic page could do is lost. Grid or list is one choice in
// Settings -> Page design. Sections can be moved, folded and hidden.

import {
    ArrowTopRightOnSquareIcon,
    MagnifyingGlassIcon,
    PlayIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { useRef, useState } from "react";
import { AnchoredConfirm, libraryDeleteLine } from "@/components/ui/AnchoredConfirm";
import { ArrangeBar, ArrangeButton, ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import type { PageArrange } from "@/lib/arrange";
import { useBottomBarUp, useIsPhoneWidth } from "@/lib/pageHeader";
import type { LibraryItem } from "@/lib/user-api";
import { MeHead, MePoster, MeSeg, POSTER_GRID } from "./MeBits";
import { V2Button, V2List } from "./V2Bits";
import { type V2MenuItem, V2MoreMenu } from "./V2Detail";

export type LibraryFilter = "all" | "series" | "movie";

export const LIBRARY_SECTIONS = ["inprogress", "watched", "saved"] as const;
const LABELS: Record<string, string> = {
    inprogress: "In progress",
    saved: "Saved",
    watched: "Watched",
};

/** How far in, as a percentage; null when unknown. */
function percentIn(item: LibraryItem): number | null {
    const s = (item.state || {}) as { timeOffset?: number; duration?: number };
    if (s.duration && s.duration > 0 && s.timeOffset && s.timeOffset > 0) {
        return Math.min(100, (s.timeOffset / s.duration) * 100);
    }
    if (typeof item.progress === "number" && item.progress > 0) {
        return Math.min(100, item.progress);
    }
    return null;
}

function kindOf(item: LibraryItem): "inprogress" | "watched" | "saved" {
    const s = (item.state || {}) as {
        timeOffset?: number;
        timesWatched?: number;
        flaggedWatched?: number;
        overallTimeWatched?: number;
    };
    const pct = percentIn(item);
    if (pct != null && pct < 95) {
        return "inprogress";
    }
    if (pct == null && (s.timeOffset || 0) > 0) {
        return "inprogress";
    }
    if (
        (pct != null && pct >= 95) ||
        (s.timesWatched || 0) > 0 ||
        (s.flaggedWatched || 0) > 0 ||
        (s.overallTimeWatched || 0) > 0
    ) {
        return "watched";
    }
    return "saved";
}

function lineOf(item: LibraryItem, watchTime: string | null, kind: string): string {
    const s = item.state || {};
    const bits: string[] = [];
    if (item.type === "series" && s.season && s.episode) {
        bits.push(`S${s.season} E${s.episode}`);
    } else {
        bits.push(item.type === "series" ? "Show" : "Movie");
    }
    if (kind !== "inprogress" && watchTime) {
        bits.push(watchTime);
    }
    return bits.join(" · ");
}

export function MeLibraryV2({
    items,
    total,
    arrange,
    view,
    search,
    onSearch,
    filter,
    onFilter,
    selecting,
    onSelecting,
    onDetails,
    selected,
    onToggle,
    onSelectAll,
    onClear,
    onDeleteSelected,
    deleting,
    canDelete,
    onDeleteOne,
    linkOf,
    watchTimeOf,
    appName,
    openAppUrl,
    subtitle,
    provider,
}: {
    /** What the search and the Everything / Shows / Movies switch leave. */
    items: LibraryItem[];
    total: number;
    arrange: PageArrange;
    view: "grid" | "list";
    search: string;
    onSearch: (v: string) => void;
    filter: LibraryFilter;
    onFilter: (f: LibraryFilter) => void;
    selecting: boolean;
    onDetails: (item: LibraryItem) => void;
    onSelecting: (on: boolean) => void;
    selected: string[];
    onToggle: (id: string) => void;
    onSelectAll: () => void;
    onClear: () => void;
    onDeleteSelected: () => void;
    deleting: boolean;
    canDelete: boolean;
    /** Deletes one title (the poster's ⋯ menu). */
    onDeleteOne?: (id: string) => void;
    linkOf: (item: LibraryItem) => string | null;
    watchTimeOf: (item: LibraryItem) => string | null;
    appName: string | null;
    openAppUrl: string | null;
    subtitle: string;
    /** Their app, for the line under "Delete …?". */
    provider?: string | null;
}) {
    const groups: Record<string, LibraryItem[]> = { inprogress: [], saved: [], watched: [] };
    for (const it of items) {
        groups[kindOf(it)].push(it);
    }
    const allPicked = items.length > 0 && selected.length === items.length;
    // A phone: the toolbar takes two rows, and the Select bar is pinned to the
    // bottom of the screen while picking.
    const phone = useIsPhoneWidth();
    useBottomBarUp(selecting);
    // Deleting several asks first, in a small question above the Delete button.
    const [askMany, setAskMany] = useState(false);
    const deleteManyRef = useRef<HTMLSpanElement>(null);

    // One title's ⋯: open it in their app, or take it out of the library.
    const menuFor = (it: LibraryItem): V2MenuItem[] => {
        const link = linkOf(it);
        const menuItems: V2MenuItem[] = [{ label: "View details", onClick: () => onDetails(it) }];
        if (link && appName) {
            menuItems.push({
                icon: <ArrowTopRightOnSquareIcon className="h-4 w-4" />,
                label: `Open in ${appName}`,
                onClick: () => {
                    window.location.href = link;
                },
            });
        }
        if (canDelete && onDeleteOne) {
            menuItems.push({
                confirm: { line: libraryDeleteLine(provider), title: `Delete ${it.name}?` },
                danger: true,
                icon: <TrashIcon className="h-4 w-4" />,
                label: "Delete from library",
                onClick: () => onDeleteOne(it._id),
            });
        }
        return menuItems;
    };

    const row = (it: LibraryItem, kind: string) => {
        const link = linkOf(it);
        const pct = percentIn(it);
        const on = selected.includes(it._id);
        return (
            <div
                className="v2-row"
                data-action-area=""
                key={it._id}
                style={on ? { background: "var(--color-primary-muted)" } : undefined}
            >
                <span
                    className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md"
                    style={{ background: "var(--color-surface-elevated)" }}
                >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {it.poster && (
                        <img
                            alt=""
                            className="h-full w-full object-cover"
                            height={300}
                            src={it.poster}
                            width={200}
                        />
                    )}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-[14.5px] text-default">
                        {it.name}
                    </div>
                    <div className="truncate text-[12.5px] text-muted">
                        {lineOf(it, watchTimeOf(it), kind)}
                        {kind === "inprogress" && pct != null ? ` · ${Math.round(pct)}% in` : ""}
                    </div>
                </div>
                {selecting ? (
                    <label className="cursor-pointer" data-extended-action="">
                        <input
                            aria-label={`Pick ${it.name}`}
                            checked={on}
                            onChange={() => onToggle(it._id)}
                            type="checkbox"
                        />
                    </label>
                ) : (
                    <>
                        {link && (
                            <a
                                className="v2-btn"
                                href={link}
                                onClick={(e) => e.stopPropagation()}
                                title="Open in your app"
                            >
                                <PlayIcon className="h-4 w-4" />
                                Open
                            </a>
                        )}
                        <span>
                            <V2MoreMenu items={menuFor(it)} label={`${it.name} options`} />
                        </span>
                    </>
                )}
            </div>
        );
    };

    const body = (list: LibraryItem[], kind: string) =>
        view === "grid" ? (
            <div className={POSTER_GRID}>
                {list.map((it) => (
                    <div className="relative min-w-0" key={it._id}>
                        <MePoster
                            href={linkOf(it)}
                            line={lineOf(it, watchTimeOf(it), kind)}
                            name={it.name}
                            onSelect={() => onToggle(it._id)}
                            poster={it.poster}
                            progress={
                                kind === "inprogress" ? (percentIn(it) ?? undefined) : undefined
                            }
                            selected={selected.includes(it._id)}
                            selecting={selecting}
                            titleId={it._id}
                            type={it.type}
                        />
                        {!selecting && (
                            <span className="[&_button]:!p-1 [&_button]:!rounded-full [&_button]:!bg-black/65 [&_button]:!border-transparent [&_button]:!text-white absolute top-1.5 right-1.5">
                                <V2MoreMenu items={menuFor(it)} label={`${it.name} options`} />
                            </span>
                        )}
                    </div>
                ))}
            </div>
        ) : (
            <V2List>{list.map((it) => row(it, kind))}</V2List>
        );

    return (
        <div>
            <MeHead
                actions={
                    <>
                        <ArrangeButton arrange={arrange} />
                        {openAppUrl && appName && (
                            <a className="v2-btn" href={openAppUrl}>
                                Open in {appName}
                            </a>
                        )}
                    </>
                }
                sub={subtitle}
                title="Your library"
            />
            <ArrangeBar arrange={arrange} />

            {(() => {
                const searchBox = (
                    <label
                        className={`relative ${phone ? "min-w-0 flex-1" : "min-w-[200px] flex-1 sm:w-[320px] sm:flex-none"}`}
                    >
                        <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" />
                        <input
                            aria-label="Find a title"
                            className="w-full min-w-0 rounded-xl py-2 pr-3 pl-9 text-sm"
                            onChange={(e) => onSearch(e.target.value)}
                            placeholder="Find a title"
                            style={{
                                background: "var(--color-surface)",
                                border: "1px solid var(--color-surface-border)",
                                color: "var(--color-text)",
                            }}
                            type="text"
                            value={search}
                        />
                    </label>
                );
                const seg = (
                    <MeSeg
                        onChange={onFilter}
                        options={[
                            { key: "all", label: "Everything" },
                            { key: "series", label: "Shows" },
                            { key: "movie", label: "Movies" },
                        ]}
                        value={filter}
                    />
                );
                const selectBtn = (
                    <button
                        aria-pressed={selecting}
                        className="v2-btn shrink-0"
                        onClick={() => {
                            onSelecting(!selecting);
                            if (selecting) {
                                onClear();
                            }
                        }}
                        type="button"
                    >
                        {selecting ? "Done" : "Select"}
                    </button>
                );
                // Row 1: search. Row 2: the tabs, Select at the end.
                // (There is nothing else to filter here, so no Filters button.)
                if (phone) {
                    return (
                        <>
                            <div className="mb-2.5 flex items-center gap-2">{searchBox}</div>
                            <div className="mb-2 flex items-center gap-2">
                                {seg}
                                <span className="flex-1" />
                                {selectBtn}
                            </div>
                        </>
                    );
                }
                return (
                    <div className="mb-2 flex flex-wrap items-center gap-2.5">
                        {searchBox}
                        <span className="flex-1 max-sm:hidden" />
                        {seg}
                        {selectBtn}
                    </div>
                );
            })()}

            {selecting && (
                <section
                    aria-label="Picked titles"
                    className="fixed right-4 bottom-4 left-4 z-[35] mx-auto flex items-center gap-3 rounded-xl p-3"
                    style={{
                        background:
                            "linear-gradient(var(--color-primary-muted), var(--color-primary-muted)), var(--color-surface)",
                        border: "1px solid var(--color-surface-border)",
                        boxShadow: "0 12px 32px -8px rgba(0,0,0,.65)",
                        maxWidth: "36rem",
                    }}
                >
                    <span className="font-medium text-default text-sm">
                        {selected.length === 0
                            ? "Tap titles to pick them"
                            : `${selected.length} picked`}
                    </span>
                    <button
                        className="text-primary text-sm underline"
                        onClick={allPicked ? onClear : onSelectAll}
                        type="button"
                    >
                        {allPicked ? "Pick none" : "Pick all"}
                    </button>
                    <span className="flex-1" />
                    {canDelete && (
                        <span ref={deleteManyRef}>
                            <V2Button
                                disabled={selected.length === 0 || deleting}
                                icon={<TrashIcon className="h-4 w-4" />}
                                onClick={() => setAskMany((v) => !v)}
                                primary
                            >
                                Delete
                            </V2Button>
                        </span>
                    )}
                    <AnchoredConfirm
                        anchorRef={deleteManyRef}
                        ask={
                            selected.length === 1
                                ? {
                                      line: libraryDeleteLine(provider),
                                      title: "Delete 1 title?",
                                  }
                                : {
                                      confirmLabel: `Delete ${selected.length}`,
                                      keepLabel: "Keep them",
                                      line: libraryDeleteLine(provider, selected.length),
                                      title: `Delete ${selected.length} titles?`,
                                  }
                        }
                        onConfirm={() => {
                            setAskMany(false);
                            onDeleteSelected();
                        }}
                        onKeep={() => setAskMany(false)}
                        open={askMany && selected.length > 0}
                    />
                </section>
            )}

            {arrange.shown.map((key) => {
                const list = groups[key];
                if (!list || list.length === 0) {
                    return null;
                }
                return (
                    <ArrangeSection
                        arrange={arrange}
                        id={key}
                        key={key}
                        meta={`${list.length}`}
                        noun="section"
                        title={LABELS[key]}
                    >
                        {body(list, key)}
                    </ArrangeSection>
                );
            })}
            {total > 0 && <HiddenTray arrange={arrange} labelOf={(id) => LABELS[id] || id} />}
            {/* Keeps the last titles clear of the pinned bar. */}
            {selecting && <div aria-hidden className="h-20" />}
        </div>
    );
}
