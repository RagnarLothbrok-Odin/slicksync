"use client";

// The v2 look of the command palette (CommandPalette draws this when Page
// design is v2): results come back grouped (People with a status word, Pages,
// Settings, Addons, Catalogs, Titles, then Guides), the keys sit in the foot,
// and before you type there are your recent places, every page as a tile and a
// hint that questions open the right guide. What it searches, what it opens
// and how the arrow keys walk the list are the palette's own.

import {
    ArrowUpRightIcon,
    BookOpenIcon,
    MagnifyingGlassIcon,
    QuestionMarkCircleIcon,
    SparklesIcon,
} from "@heroicons/react/24/outline";
import type { ComponentType, CSSProperties, KeyboardEvent, RefObject } from "react";
import { Highlight } from "@/components/ui/Highlight";
import type { HelpEntry } from "@/lib/helpContent";
import { V2Status, type V2Tone } from "./V2Bits";

export interface PaletteResult {
    href: string;
    icon: ComponentType<{ className?: string; style?: CSSProperties }>;
    id: string;
    label: string;
    /** A person's state in a word. */
    person?: { tone: V2Tone; words: string };
    poster?: string | null;
    /** Shown under Recent (before you type). */
    recent?: boolean;
    sublabel?: string;
}

export type PaletteHelp = HelpEntry;

const GROUPS: { prefix: string; title: string }[] = [
    { prefix: "user-", title: "People" },
    { prefix: "nav-", title: "Pages" },
    { prefix: "setting-", title: "Settings" },
    { prefix: "addon-", title: "Addons" },
    { prefix: "list-", title: "Catalogs" },
    { prefix: "title-", title: "Titles" },
];

function groupOf(id: string) {
    return GROUPS.find((g) => id.startsWith(g.prefix))?.title || "Results";
}

function Kbd({ children }: { children: React.ReactNode }) {
    return (
        <kbd
            className="inline-flex items-center justify-center rounded-md font-semibold text-[11.5px]"
            style={{
                background: "var(--color-surface-hover)",
                border: "1px solid var(--color-surface-border)",
                color: "var(--color-text-muted)",
                height: 22,
                minWidth: 22,
                padding: "0 6px",
            }}
        >
            {children}
        </kbd>
    );
}

const LABEL = "text-[11.5px] font-semibold uppercase tracking-wider text-muted px-3 pt-2.5 pb-1";

// The active row is lit with the menu highlight (CommandPalette lights the
// element carrying its data-mh-index).
function Row({
    r,
    i,
    active,
    onPick,
    onHover,
    q,
}: {
    r: PaletteResult;
    i: number;
    active: boolean;
    onPick: () => void;
    onHover: () => void;
    q: string;
}) {
    const Icon = r.icon;
    return (
        <button
            className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors"
            data-mh-index={i}
            onClick={onPick}
            onFocus={onHover}
            onMouseEnter={onHover}
            type="button"
        >
            {r.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    alt=""
                    className="h-7 w-5 shrink-0 rounded-sm object-cover"
                    decoding="async"
                    height={28}
                    loading="lazy"
                    src={r.poster}
                    width={20}
                />
            ) : (
                <Icon
                    className="h-[18px] w-[18px] shrink-0"
                    style={{ color: "var(--color-text-muted)" }}
                />
            )}
            <span className="flex min-w-0 flex-1 items-center gap-2.5 text-sm">
                <span className="truncate">
                    <Highlight q={q} text={r.label} />
                </span>
                {r.person && <V2Status tone={r.person.tone}>{r.person.words}</V2Status>}
            </span>
            {r.sublabel && <span className="shrink-0 text-muted text-xs">{r.sublabel}</span>}
            {active && <Kbd>↵</Kbd>}
        </button>
    );
}

export function PaletteV2Panel({
    query,
    onQuery,
    inputRef,
    onKeyDown,
    results,
    helpResults,
    activeIndex,
    onActive,
    onPick,
    onPickHelp,
    onBrowse,
    onClose,
    loading,
}: {
    query: string;
    onQuery: (q: string) => void;
    inputRef: RefObject<HTMLInputElement | null>;
    onKeyDown: (e: KeyboardEvent) => void;
    results: PaletteResult[];
    helpResults: PaletteHelp[];
    activeIndex: number;
    onActive: (i: number) => void;
    onPick: (r: PaletteResult) => void;
    onPickHelp: (h: PaletteHelp) => void;
    onBrowse: () => void;
    onClose: () => void;
    loading: boolean;
}) {
    const typing = query.trim().length > 0;
    const none = typing && results.length === 0 && helpResults.length === 0;

    // Consecutive results of one kind share a heading.
    const sections: { title: string; items: { r: PaletteResult; i: number }[] }[] = [];
    if (typing) {
        results.forEach((r, i) => {
            const title = groupOf(r.id);
            const last = sections.at(-1);
            if (last && last.title === title) {
                last.items.push({ i, r });
            } else {
                sections.push({ items: [{ i, r }], title });
            }
        });
    }
    const recent = results.map((r, i) => ({ i, r })).filter((x) => x.r.recent);
    const pages = results.map((r, i) => ({ i, r })).filter((x) => !x.r.recent);

    return (
        <div className="popup-panel overflow-hidden" data-mh-list="" style={{ borderRadius: 22 }}>
            <div className="px-3.5 pt-3.5 pb-1.5">
                <div
                    className="flex items-center gap-2.5 rounded-xl px-3.5 py-3"
                    style={{
                        background: "var(--color-surface-hover)",
                        border: "1px solid var(--color-surface-border)",
                    }}
                >
                    <MagnifyingGlassIcon
                        className="h-[18px] w-[18px] shrink-0"
                        style={{ color: "var(--color-text-muted)" }}
                    />
                    <input
                        aria-label="Search"
                        className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
                        onChange={(e) => onQuery(e.target.value)}
                        onKeyDown={onKeyDown}
                        placeholder="Search pages, people, addons…"
                        ref={inputRef}
                        style={{ color: "var(--color-text)" }}
                        type="text"
                        value={query}
                    />
                    <span className="hidden sm:inline-flex">
                        <Kbd>Esc</Kbd>
                    </span>
                </div>
            </div>

            <div className="max-h-[26rem] overflow-y-auto px-2 pb-2.5">
                {none && (
                    <div className="px-4 py-6 text-center">
                        <p className="mb-3 text-muted text-sm">No matches for “{query}”</p>
                        <button
                            className="font-medium text-xs hover:opacity-80"
                            onClick={onBrowse}
                            style={{ color: "var(--color-secondary)" }}
                            type="button"
                        >
                            Browse all guides →
                        </button>
                    </div>
                )}

                {typing &&
                    sections.map((s) => (
                        <div key={s.title}>
                            <p className={LABEL}>{s.title}</p>
                            {s.items.map(({ r, i }) => (
                                <Row
                                    active={i === activeIndex}
                                    i={i}
                                    key={r.id}
                                    onHover={() => onActive(i)}
                                    onPick={() => onPick(r)}
                                    q={query}
                                    r={r}
                                />
                            ))}
                        </div>
                    ))}

                {typing && helpResults.length > 0 && (
                    <div>
                        <p className={LABEL}>Guides</p>
                        {helpResults.map((h, hi) => {
                            const idx = results.length + hi;
                            const on = idx === activeIndex;
                            return (
                                <button
                                    className="flex w-full items-start gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors"
                                    data-mh-index={idx}
                                    key={h.id}
                                    onClick={() => onPickHelp(h)}
                                    onFocus={() => onActive(idx)}
                                    onMouseEnter={() => onActive(idx)}
                                    type="button"
                                >
                                    <SparklesIcon
                                        className="mt-0.5 h-[18px] w-[18px] shrink-0"
                                        style={{ color: "var(--color-primary)" }}
                                    />
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-2">
                                            <span className="truncate font-medium text-sm">
                                                {h.title}
                                            </span>
                                            <span
                                                className="shrink-0 rounded px-1.5 py-0.5 font-semibold text-[10px] uppercase tracking-wider"
                                                style={{
                                                    background: "var(--color-bg-muted)",
                                                    color: "var(--color-text-muted)",
                                                }}
                                            >
                                                {h.category}
                                            </span>
                                        </span>
                                        <span className="mt-0.5 line-clamp-2 block text-muted text-xs">
                                            {h.answer}
                                        </span>
                                    </span>
                                    {on ? (
                                        <Kbd>↵</Kbd>
                                    ) : (
                                        <ArrowUpRightIcon className="mt-1 h-3.5 w-3.5 shrink-0 opacity-0" />
                                    )}
                                </button>
                            );
                        })}
                        <button
                            className="flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left hover:bg-surface-hover"
                            data-mh-item=""
                            onClick={onBrowse}
                            type="button"
                        >
                            <BookOpenIcon
                                className="h-[18px] w-[18px] shrink-0"
                                style={{ color: "var(--color-text-muted)" }}
                            />
                            <span
                                className="font-medium text-xs"
                                style={{ color: "var(--color-secondary)" }}
                            >
                                Browse all guides
                            </span>
                        </button>
                    </div>
                )}

                {!typing && (
                    <>
                        {recent.length > 0 && (
                            <div>
                                <p className={LABEL}>Recent</p>
                                {recent.map(({ r, i }) => (
                                    <Row
                                        active={i === activeIndex}
                                        i={i}
                                        key={r.id}
                                        onHover={() => onActive(i)}
                                        onPick={() => onPick(r)}
                                        q={query}
                                        r={r}
                                    />
                                ))}
                            </div>
                        )}
                        <div>
                            <p className={LABEL}>Pages</p>
                            <div className="grid grid-cols-2 gap-1.5 px-1 pt-0.5 sm:grid-cols-3">
                                {pages.map(({ r, i }) => {
                                    const Icon = r.icon;
                                    return (
                                        <button
                                            className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors"
                                            data-mh-index={i}
                                            key={r.id}
                                            onClick={() => onPick(r)}
                                            onFocus={() => onActive(i)}
                                            onMouseEnter={() => onActive(i)}
                                            style={{ background: "var(--color-surface-hover)" }}
                                            type="button"
                                        >
                                            <Icon
                                                className="h-4 w-4 shrink-0"
                                                style={{ color: "var(--color-text-muted)" }}
                                            />
                                            <span className="truncate">{r.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        <div
                            className="mx-1 mt-3 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px]"
                            style={{ border: "1px dashed var(--color-surface-border)" }}
                        >
                            <QuestionMarkCircleIcon
                                className="h-[18px] w-[18px] shrink-0"
                                style={{ color: "var(--color-primary)" }}
                            />
                            <span className="text-muted">
                                Type a question, like{" "}
                                <b style={{ color: "var(--color-text)" }}>
                                    how do I limit watch time
                                </b>
                                , to open the guide
                            </span>
                        </div>
                        {loading && (
                            <div className="px-3 pt-3 text-muted text-xs">
                                Loading people, addons, catalogs…
                            </div>
                        )}
                    </>
                )}
            </div>

            <div
                className="hidden items-center gap-4 px-4 py-2.5 text-muted text-xs sm:flex"
                style={{ borderTop: "1px solid var(--color-surface-border)" }}
            >
                <span className="inline-flex items-center gap-1.5">
                    <Kbd>↑</Kbd>
                    <Kbd>↓</Kbd> move
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <Kbd>↵</Kbd> open
                </span>
                <button
                    className="inline-flex items-center gap-1.5"
                    onClick={onClose}
                    type="button"
                >
                    <Kbd>Esc</Kbd> close
                </button>
            </div>
        </div>
    );
}
