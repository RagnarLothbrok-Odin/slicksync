"use client";

// The page every guide topic opens in, in the v2 page design. The title sits
// in the page heading with the one obvious button (where the guide points to,
// or Open Automation here); under it the one-line answer, then Step by step,
// How it works and Worth knowing as sections. On a wide screen "On this page"
// and the related guides sit in a column on the right; on a phone they follow
// at the end. Sections move, fold and hide through Arrange.

import { ArrowLeftIcon, LightBulbIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { ArrangeSection } from "@/components/ui/Arrange";
import { KeyTable } from "@/components/ui/KeyTable";
import type { PageArrange } from "@/lib/arrange";
import type { HelpEntry } from "@/lib/helpContent";
import { GuideTile } from "./GuidesV2";
import { V2Box } from "./V2Detail";

export const GUIDE_TOPIC_SECTIONS = [
    { key: "steps", label: "Step by step" },
    { key: "details", label: "How it works" },
    { key: "tips", label: "Worth knowing" },
] as const;

export function GuideTopicV2({
    entry,
    related,
    arrange,
    backLabel,
    onBack,
}: {
    entry: HelpEntry;
    related: HelpEntry[];
    arrange: PageArrange;
    backLabel: string;
    onBack: () => void;
}) {
    const has: Record<string, boolean> = {
        details: Boolean(entry.details?.length),
        steps: Boolean(entry.steps?.length),
        tips: Boolean(entry.tips?.length),
    };
    const shown = arrange.shown.filter((k) => has[k]);
    const label = (k: string) => GUIDE_TOPIC_SECTIONS.find((s) => s.key === k)?.label ?? k;

    const body = (key: string) => {
        if (key === "steps") {
            return (
                <V2Box pad={false}>
                    <ol className="px-[18px] py-1">
                        {entry.steps!.map((step, i) => (
                            <li
                                className="flex items-start gap-3.5 py-3"
                                key={i}
                                style={
                                    i === 0
                                        ? undefined
                                        : { borderTop: "1px solid var(--color-surface-border)" }
                                }
                            >
                                <span
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-bold text-[13px]"
                                    style={{
                                        background: "var(--color-primary-muted)",
                                        color: "var(--color-primary)",
                                    }}
                                >
                                    {i + 1}
                                </span>
                                <span
                                    className="min-w-0 flex-1 text-[14.5px] text-default leading-relaxed"
                                    style={{ overflowWrap: "anywhere" }}
                                >
                                    {step}
                                </span>
                            </li>
                        ))}
                    </ol>
                </V2Box>
            );
        }
        if (key === "details") {
            return (
                <V2Box>
                    <div className="flex flex-col gap-3">
                        {entry.details!.map((d, i) => (
                            <p
                                className="text-[14.5px] text-muted leading-relaxed"
                                key={i}
                                style={{ overflowWrap: "anywhere" }}
                            >
                                {d}
                            </p>
                        ))}
                    </div>
                </V2Box>
            );
        }
        return (
            <div
                className="rounded-[18px] px-[18px] py-3.5"
                style={{
                    background: "color-mix(in srgb, var(--color-warning, #f59e0b) 8%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--color-warning, #f59e0b) 40%, transparent)",
                }}
            >
                <ul className="flex flex-col gap-2.5">
                    {entry.tips!.map((tip, i) => (
                        <li className="flex items-start gap-2.5" key={i}>
                            <LightBulbIcon
                                className="mt-[3px] h-4 w-4 shrink-0"
                                style={{ color: "var(--color-warning, #f59e0b)" }}
                            />
                            <span
                                className="min-w-0 flex-1 text-[14.5px] text-default leading-relaxed"
                                style={{ overflowWrap: "anywhere" }}
                            >
                                {tip}
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        );
    };

    const jump = (key: string) =>
        document
            .getElementById(`guide-${key}`)
            ?.scrollIntoView({ behavior: "smooth", block: "start" });

    return (
        <div>
            <div className="mt-1 mb-3">
                <button
                    className="inline-flex items-center gap-1.5 font-medium text-[13px] transition-opacity hover:opacity-80"
                    onClick={onBack}
                    style={{ color: "var(--color-secondary)" }}
                    type="button"
                >
                    <ArrowLeftIcon className="h-4 w-4" />
                    {backLabel}
                    <span className="font-normal text-muted">&middot; {entry.category}</span>
                </button>
            </div>
            <p className="mb-2 max-w-[760px] text-[15px] text-default leading-relaxed">
                {entry.answer}
            </p>
            {/* A table of keys (the Keyboard shortcuts guide). */}
            {entry.keys && entry.keys.length > 0 && (
                <div className="mt-3 mb-4 max-w-[860px]">
                    <V2Box>
                        <KeyTable rows={entry.keys} />
                    </V2Box>
                </div>
            )}

            <div className="flex flex-col items-stretch gap-x-7 lg:flex-row lg:items-start">
                <div className="min-w-0 max-w-[860px] flex-1">
                    {shown.map((key) => (
                        <div id={`guide-${key}`} key={key} style={{ scrollMarginTop: 16 }}>
                            <ArrangeSection
                                arrange={arrange}
                                id={key}
                                label={label(key)}
                                meta={
                                    key === "steps"
                                        ? `${entry.steps!.length} step${entry.steps!.length === 1 ? "" : "s"}`
                                        : key === "tips"
                                          ? `${entry.tips!.length}`
                                          : undefined
                                }
                                title={label(key)}
                            >
                                {body(key)}
                            </ArrangeSection>
                        </div>
                    ))}
                </div>
                {(related.length > 0 || shown.length > 1) && (
                    <aside
                        aria-label="On this page and related guides"
                        className="mt-2 w-full lg:sticky lg:top-5 lg:mt-[26px] lg:w-[300px] lg:flex-none"
                    >
                        {shown.length > 1 && (
                            <div className="mb-5 hidden lg:block">
                                <b className="text-sm">On this page</b>
                                <div className="mt-1.5 flex flex-col items-start">
                                    {shown.map((key) => (
                                        <button
                                            className="py-1 text-[13.5px] text-muted hover:text-default"
                                            key={key}
                                            onClick={() => jump(key)}
                                            type="button"
                                        >
                                            {label(key)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {related.length > 0 && (
                            <div>
                                <h2 className="mb-2.5 font-semibold text-lg lg:font-bold lg:text-sm">
                                    Related
                                </h2>
                                <div className="flex flex-col gap-2.5">
                                    {related.map((r) => (
                                        <GuideTile entry={r} key={r.id} />
                                    ))}
                                </div>
                            </div>
                        )}
                    </aside>
                )}
            </div>

            <div className="mt-6">
                <Link className="text-[13px] text-muted hover:text-default" href="/guides">
                    Browse all guides
                </Link>
            </div>
        </div>
    );
}
