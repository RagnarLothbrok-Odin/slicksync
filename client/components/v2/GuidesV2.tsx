"use client";

// The Guides index in the v2 page design: a big search first, then "Start
// here", then every category as a section of guide tiles (title and one line).
// Categories fold, so all the guides are one tap away without a wall of text.
// Searching swaps the sections for one ranked list. Sections move, fold and
// hide through Arrange.

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { ArrangeSection } from "@/components/ui/Arrange";
import type { PageArrange } from "@/lib/arrange";
import type { HelpEntry } from "@/lib/helpContent";
import { V2Box, V2Tiles } from "./V2Detail";

export const GUIDES_START_KEY = "s:start";
export const guideCategoryKey = (category: string) => `c:${category}`;

// Real guides that answer what people ask first. Any id that goes missing is
// simply left out.
export const GUIDES_START_IDS = [
    "onboarding-wizard",
    "groups",
    "arrange-pages",
    "history-not-updating",
];

/** One guide: its title and a line on what it covers. */
export function GuideTile({
    entry,
    showCategory = false,
}: {
    entry: HelpEntry;
    showCategory?: boolean;
}) {
    return (
        <Link
            className="v2-box v2-box-pad block hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2"
            href={`/guides/${entry.id}`}
            style={{ borderRadius: 16, outlineColor: "var(--color-primary)" }}
        >
            <b className="block text-[14.5px] text-default">{entry.title}</b>
            {showCategory && <span className="v2-chip mt-1.5">{entry.category}</span>}
            <span className="mt-1 line-clamp-2 block text-[12.5px] text-muted">{entry.answer}</span>
        </Link>
    );
}

export function GuidesV2({
    query,
    onQuery,
    results,
    grouped,
    byId,
    arrange,
}: {
    query: string;
    onQuery: (q: string) => void;
    /** Ranked search results, or null when nothing has been asked. */
    results: HelpEntry[] | null;
    grouped: { category: string; entries: HelpEntry[] }[];
    byId: (id: string) => HelpEntry | undefined;
    arrange: PageArrange;
}) {
    const start = GUIDES_START_IDS.map(byId).filter((e): e is HelpEntry => Boolean(e));
    return (
        <div>
            <div
                className="v2-box flex items-center gap-3 px-4 py-3.5"
                style={{ borderRadius: 16 }}
            >
                <MagnifyingGlassIcon className="h-[18px] w-[18px] shrink-0 text-muted" />
                <input
                    aria-label="Search guides"
                    className="min-w-0 flex-1 bg-transparent text-[15px] text-default outline-none"
                    onChange={(e) => onQuery(e.target.value)}
                    placeholder="Search help, like “history missing”"
                    type="text"
                    value={query}
                />
                {query && (
                    <button
                        className="shrink-0 text-muted text-xs hover:opacity-80"
                        onClick={() => onQuery("")}
                        type="button"
                    >
                        Clear
                    </button>
                )}
            </div>
            {/* A keyboard shortcut means nothing on a touch screen. */}
            <p className="mt-2 mb-1 text-muted text-xs [@media(pointer:coarse)]:hidden">
                Tip: press{" "}
                <kbd
                    className="rounded px-1.5 py-0.5 font-mono text-[10px]"
                    style={{ background: "var(--color-subtle)" }}
                >
                    Ctrl
                </kbd>
                {" + "}
                <kbd
                    className="rounded px-1.5 py-0.5 font-mono text-[10px]"
                    style={{ background: "var(--color-subtle)" }}
                >
                    K
                </kbd>{" "}
                anywhere to search this from any page.
            </p>

            {results === null ? (
                arrange.shown.map((key) => {
                    if (key === GUIDES_START_KEY) {
                        if (start.length === 0) {
                            return null;
                        }
                        return (
                            <ArrangeSection
                                arrange={arrange}
                                id={key}
                                key={key}
                                label="Start here"
                                meta={`${start.length}`}
                                title="Start here"
                            >
                                <V2Tiles wide={4}>
                                    {start.map((entry) => (
                                        <GuideTile entry={entry} key={entry.id} />
                                    ))}
                                </V2Tiles>
                            </ArrangeSection>
                        );
                    }
                    const group = grouped.find((g) => guideCategoryKey(g.category) === key);
                    if (!group) {
                        return null;
                    }
                    return (
                        <ArrangeSection
                            arrange={arrange}
                            id={key}
                            key={key}
                            meta={`${group.entries.length} guide${group.entries.length === 1 ? "" : "s"}`}
                            title={group.category}
                        >
                            <V2Tiles wide={3}>
                                {group.entries.map((entry) => (
                                    <GuideTile entry={entry} key={entry.id} />
                                ))}
                            </V2Tiles>
                        </ArrangeSection>
                    );
                })
            ) : (
                <section aria-label="Search results" className="arrange-section">
                    <h2 className="font-semibold text-lg">
                        {results.length > 0
                            ? `${results.length} result${results.length === 1 ? "" : "s"}`
                            : "No results"}
                    </h2>
                    <div className="mt-3">
                        {results.length === 0 ? (
                            <V2Box>
                                <p className="text-muted text-sm">
                                    Nothing matched “{query}”. Try a shorter or more general term -
                                    or clear the search to browse everything by category.
                                </p>
                            </V2Box>
                        ) : (
                            <V2Tiles wide={3}>
                                {results.map((entry) => (
                                    <GuideTile entry={entry} key={entry.id} showCategory />
                                ))}
                            </V2Tiles>
                        )}
                    </div>
                </section>
            )}
        </div>
    );
}
