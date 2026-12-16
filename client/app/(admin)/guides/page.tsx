"use client";

import {
    ChevronRightIcon,
    LifebuoyIcon,
    MagnifyingGlassIcon,
    SparklesIcon,
} from "@heroicons/react/24/outline";
import { Fragment, useMemo, useRef, useState } from "react";
import { Breadcrumbs, Header } from "@/components/layout/Header";
import { NebulaPageHeading } from "@/components/layout/NebulaTopbar";
import { PageSection } from "@/components/layout/PageContainer";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVLink } from "@/components/tv/TVLink";
import { TVPageProvider } from "@/components/tv/TVPageProvider";
import { Card } from "@/components/ui";
import { ArrangeBar, ArrangeButton, ArrangePanel, HiddenTray } from "@/components/ui/Arrange";
import { GUIDES_START_KEY, GuidesV2, guideCategoryKey } from "@/components/v2/GuidesV2";
import { usePageArrangement, usePageDesign } from "@/lib/arrange";
import {
    getHelpEntry,
    HELP_ENTRIES,
    type HelpEntry,
    helpEntriesByCategory,
    searchHelp,
} from "@/lib/helpContent";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useLayoutMode } from "@/lib/layout-mode";

// The Guides index - the "browse everything" counterpart to the command
// palette's search-as-you-type. The palette answers a question you already
// know how to ask; this page is for when you don't know what to search for
// yet, which is exactly when a flat search box is useless and a categorised
// list isn't.
export default function GuidesPage() {
    const { layoutMode } = useLayoutMode();
    const [query, setQuery] = useState("");

    // With a query we show a flat ranked list (relevance beats category
    // grouping when you've actually asked for something specific); without
    // one, the full categorised browse.
    const results: HelpEntry[] | null = useMemo(() => {
        const q = query.trim();
        if (!q) {
            return null;
        }
        return searchHelp(q, 30);
    }, [query]);

    const grouped = useMemo(() => helpEntriesByCategory(), []);

    // v2: Start here, then every category as a section that folds, moves and
    // hides. The first three categories start open, the rest folded.
    const { design } = usePageDesign();
    const isTV = useIsTV();
    const v2 = design === "v2" && !isTV;
    const Wrapper = isTV ? TVPageProvider : Fragment;
    const searchRef = useRef<HTMLInputElement>(null);
    const sectionKeys = useMemo(
        () => [GUIDES_START_KEY, ...grouped.map((g) => guideCategoryKey(g.category))],
        [grouped]
    );
    const defaultFolded = useMemo(
        () => grouped.slice(3).map((g) => guideCategoryKey(g.category)),
        [grouped]
    );
    const arrange = usePageArrangement("guides", sectionKeys, { defaultFolded });
    // Classic has no Start here block, so it keeps its own arrangement of the same categories.
    const classicKeys = useMemo(() => grouped.map((g) => guideCategoryKey(g.category)), [grouped]);
    const classicArrange = usePageArrangement("guides-classic", classicKeys);
    const pageArrange = v2 ? arrange : classicArrange;
    const canArrange = !isTV;
    const subtitle = `${HELP_ENTRIES.length} guides covering every page, setting, and the things that most often go wrong.`;

    return (
        <Wrapper>
            {layoutMode !== "nebula" && (
                <Header
                    actions={canArrange ? <ArrangeButton arrange={pageArrange} /> : undefined}
                    title={
                        <Breadcrumbs
                            className="font-semibold text-xl"
                            items={[{ label: "Guides" }]}
                        />
                    }
                />
            )}
            <div className={layoutMode === "nebula" ? "px-4 pt-6 pb-8 md:px-6" : "p-8"}>
                <div
                    className={layoutMode === "nebula" ? "mx-auto" : ""}
                    style={
                        layoutMode === "nebula"
                            ? { maxWidth: "var(--interface-content-width)" }
                            : undefined
                    }
                >
                    {layoutMode === "nebula" && (
                        <NebulaPageHeading
                            actions={
                                canArrange ? <ArrangeButton arrange={pageArrange} /> : undefined
                            }
                            subtitle={subtitle}
                            title="Guides"
                        />
                    )}

                    {v2 && (
                        <>
                            <ArrangeBar arrange={arrange} />
                            <GuidesV2
                                arrange={arrange}
                                byId={getHelpEntry}
                                grouped={grouped}
                                onQuery={setQuery}
                                query={query}
                                results={results}
                            />
                            {results === null && (
                                <HiddenTray
                                    arrange={arrange}
                                    labelOf={(key) => {
                                        const cat = grouped.find(
                                            (g) => guideCategoryKey(g.category) === key
                                        )?.category;
                                        return `${key === GUIDES_START_KEY ? "Start here" : (cat ?? "Section")} (section)`;
                                    }}
                                    note="Hidden only here: the guides are still there, and search still finds them. Tap one to bring it back."
                                />
                            )}
                        </>
                    )}

                    {/* Search */}
                    {!v2 && (
                        <>
                            <PageSection className="mb-6" delay={0.05}>
                                <Card padding="lg">
                                    <div className="flex items-center gap-3">
                                        <MagnifyingGlassIcon
                                            className="h-5 w-5 shrink-0"
                                            style={{ color: "var(--color-text-muted)" }}
                                        />
                                        {(() => {
                                            const searchBox = (
                                                <input
                                                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                                                    onChange={(e) => setQuery(e.target.value)}
                                                    placeholder="Search help - try &quot;history missing&quot;, &quot;2fa&quot;, or &quot;auto remove&quot;"
                                                    ref={searchRef}
                                                    style={{ color: "var(--color-text)" }}
                                                    type="text"
                                                    value={query}
                                                />
                                            );
                                            return isTV ? (
                                                <TVFocusable
                                                    className="flex min-w-0 flex-1"
                                                    onEnterPress={() => searchRef.current?.focus()}
                                                >
                                                    {searchBox}
                                                </TVFocusable>
                                            ) : (
                                                searchBox
                                            );
                                        })()}
                                        {query &&
                                            (() => {
                                                const clear = (
                                                    <button
                                                        className="shrink-0 text-xs hover:opacity-80"
                                                        onClick={() => setQuery("")}
                                                        style={{ color: "var(--color-text-muted)" }}
                                                        type="button"
                                                    >
                                                        Clear
                                                    </button>
                                                );
                                                return isTV ? (
                                                    <TVFocusable onEnterPress={() => setQuery("")}>
                                                        {clear}
                                                    </TVFocusable>
                                                ) : (
                                                    clear
                                                );
                                            })()}
                                    </div>
                                    <p
                                        className="mt-3 text-xs"
                                        style={{ color: "var(--color-text-muted)" }}
                                    >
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
                                </Card>
                            </PageSection>

                            {/* Search results */}
                            {results !== null && (
                                <PageSection delay={0.1}>
                                    <Card padding="lg">
                                        <p
                                            className="mb-4 font-semibold text-xs uppercase tracking-wider"
                                            style={{ color: "var(--color-text-muted)" }}
                                        >
                                            {results.length > 0
                                                ? `${results.length} result${results.length === 1 ? "" : "s"}`
                                                : "No results"}
                                        </p>
                                        {results.length === 0 ? (
                                            <p
                                                className="text-sm"
                                                style={{ color: "var(--color-text-muted)" }}
                                            >
                                                Nothing matched &quot;{query}&quot;. Try a shorter
                                                or more general term - or clear the search to browse
                                                everything by category.
                                            </p>
                                        ) : (
                                            <div className="flex flex-col gap-1">
                                                {results.map((entry) => (
                                                    <HelpRow
                                                        entry={entry}
                                                        key={entry.id}
                                                        showCategory
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </Card>
                                </PageSection>
                            )}

                            {/* Categorised browse.
              CSS multi-column rather than a grid: category cards have wildly
              different heights (10 guides vs. 2), and in a 2-col grid every
              row is as tall as its tallest card, which left large dead gaps
              under the short ones. Columns let the cards flow and pack
              tightly instead. break-inside-avoid keeps a card from being
              split across the column boundary. */}
                        </>
                    )}
                    {!v2 && results === null && (
                        <>
                            {!isTV && <ArrangeBar arrange={classicArrange} />}
                            <div className="columns-1 gap-4 lg:columns-2">
                                {(isTV
                                    ? grouped.map((g) => guideCategoryKey(g.category))
                                    : classicArrange.shown
                                ).map((key) => {
                                    const group = grouped.find(
                                        (g) => guideCategoryKey(g.category) === key
                                    );
                                    if (!group) {
                                        return null;
                                    }
                                    return (
                                        <div
                                            className="mb-4 break-inside-avoid"
                                            key={group.category}
                                        >
                                            <ArrangePanel
                                                arrange={classicArrange}
                                                id={key}
                                                label={group.category}
                                                ownHeading={false}
                                            >
                                                <Card padding="lg">
                                                    <div className="mb-4 flex items-center gap-3">
                                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-muted">
                                                            {group.category ===
                                                            "Troubleshooting" ? (
                                                                <LifebuoyIcon className="h-5 w-5 text-primary" />
                                                            ) : (
                                                                <SparklesIcon className="h-5 w-5 text-primary" />
                                                            )}
                                                        </div>
                                                        <div className="min-w-0">
                                                            <h3 className="truncate font-display font-semibold text-base text-default">
                                                                {group.category}
                                                            </h3>
                                                            <p
                                                                className="text-xs"
                                                                style={{
                                                                    color: "var(--color-text-muted)",
                                                                }}
                                                            >
                                                                {group.entries.length} guide
                                                                {group.entries.length === 1
                                                                    ? ""
                                                                    : "s"}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-col gap-1">
                                                        {group.entries.map((entry) => (
                                                            <HelpRow entry={entry} key={entry.id} />
                                                        ))}
                                                    </div>
                                                </Card>
                                            </ArrangePanel>
                                        </div>
                                    );
                                })}
                            </div>
                            {!isTV && (
                                <HiddenTray
                                    arrange={classicArrange}
                                    labelOf={(key) =>
                                        `${grouped.find((g) => guideCategoryKey(g.category) === key)?.category ?? "Section"} (section)`
                                    }
                                    note="Hidden only here: the guides are still there, and search still finds them. Tap one to bring it back."
                                />
                            )}
                        </>
                    )}
                </div>
            </div>
        </Wrapper>
    );
}

function HelpRow({ entry, showCategory = false }: { entry: HelpEntry; showCategory?: boolean }) {
    return (
        <TVLink
            className="group flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-surface-hover"
            href={`/guides/${entry.id}`}
        >
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-default text-sm">{entry.title}</span>
                    {showCategory && (
                        <span
                            className="shrink-0 rounded px-1.5 py-0.5 font-semibold text-[10px] uppercase tracking-wider"
                            style={{
                                background: "var(--color-bg-muted)",
                                color: "var(--color-text-muted)",
                            }}
                        >
                            {entry.category}
                        </span>
                    )}
                </span>
                <span
                    className="mt-1 line-clamp-2 block text-xs"
                    style={{ color: "var(--color-text-muted)" }}
                >
                    {entry.answer}
                </span>
            </span>
            <ChevronRightIcon
                className="mt-0.5 h-4 w-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                style={{ color: "var(--color-text-muted)" }}
            />
        </TVLink>
    );
}
