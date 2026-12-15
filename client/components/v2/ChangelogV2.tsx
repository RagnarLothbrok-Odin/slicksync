"use client";

// What's New in the v2 page design: each release as a box with its version,
// a Latest chip (it copies the update command), its title and date. The
// newest is open, the rest folded. The page loads the releases and owns the
// copy handler; this draws them.

import {
    CheckIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    ClipboardDocumentIcon,
} from "@heroicons/react/24/outline";
import { useState } from "react";
import { Glide } from "@/components/ui/Glide";

export interface ChangelogV2Release {
    bugFixes: string[];
    date: string;
    features: string[];
    htmlUrl: string;
    isPreRelease: boolean;
    miscChores: string[];
    otherSections: { title: string; items: string[] }[];
    tagName: string;
    title?: string;
    version: string;
}

const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

function Group({ title, items }: { title: string; items: string[] }) {
    if (items.length === 0) {
        return null;
    }
    return (
        <div>
            <div className="mb-1.5 font-semibold text-[14px] text-default">{title}</div>
            <ul className="space-y-1.5">
                {items.map((it, i) => (
                    <li
                        className="relative pl-4 text-muted text-sm before:absolute before:left-0 before:content-['•']"
                        key={i}
                    >
                        {cap(it)}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function ReleaseBox({
    release,
    latest,
    current,
    open,
    onToggle,
    copied,
    onCopy,
}: {
    release: ChangelogV2Release;
    latest: boolean;
    current: boolean;
    open: boolean;
    onToggle: () => void;
    copied: boolean;
    onCopy: () => void;
}) {
    const stop = (e: React.SyntheticEvent) => e.stopPropagation();
    return (
        <div
            className="v2-box"
            style={current ? { borderColor: "var(--color-primary)" } : undefined}
        >
            <div
                aria-expanded={open}
                className="flex cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1 px-[18px] py-3.5"
                onClick={onToggle}
                onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
                        e.preventDefault();
                        onToggle();
                    }
                }}
                role="button"
                tabIndex={0}
            >
                <a
                    className="font-bold text-[17px] transition-colors hover:text-primary"
                    href={release.htmlUrl}
                    onClick={stop}
                    rel="noopener noreferrer"
                    target="_blank"
                    title="Open this release on GitHub"
                >
                    v{release.version}
                </a>
                {latest && (
                    <button
                        className="v2-chip"
                        onClick={(e) => {
                            stop(e);
                            onCopy();
                        }}
                        style={{
                            borderColor: "color-mix(in srgb, #22c55e 35%, transparent)",
                            color: "#22c55e",
                            cursor: "pointer",
                            gap: 5,
                        }}
                        title="Copy the command that updates this server"
                        type="button"
                    >
                        {copied ? (
                            <CheckIcon className="h-3 w-3" />
                        ) : (
                            <ClipboardDocumentIcon className="h-3 w-3" />
                        )}
                        {copied ? "Copied!" : "Latest"}
                    </button>
                )}
                {current && (
                    <span
                        className="v2-chip"
                        style={{
                            borderColor:
                                "color-mix(in srgb, var(--color-primary) 35%, transparent)",
                            color: "var(--color-primary)",
                        }}
                    >
                        Installed
                    </span>
                )}
                {release.isPreRelease && (
                    <span
                        className="v2-chip"
                        style={{
                            borderColor:
                                "color-mix(in srgb, var(--color-warning, #f59e0b) 35%, transparent)",
                            color: "var(--color-warning, #f59e0b)",
                        }}
                    >
                        Pre-release
                    </span>
                )}
                <span className="text-[13px] text-muted">
                    {release.title ? `${release.title} · ` : ""}
                    {/* A plain YYYY-MM-DD date is read as UTC midnight; showing it in
              UTC keeps it on the day it says, wherever the viewer is. */}
                    {new Date(release.date).toLocaleDateString("en-US", {
                        day: "numeric",
                        month: "long",
                        timeZone: "UTC",
                        year: "numeric",
                    })}
                </span>
                <span className="flex-1" />
                <span className="text-muted">
                    {open ? (
                        <ChevronDownIcon className="h-5 w-5" />
                    ) : (
                        <ChevronRightIcon className="h-5 w-5" />
                    )}
                </span>
            </div>
            <Glide open={open}>
                <div className="space-y-4 border-[var(--color-surface-border)] border-t px-[18px] pt-1 pb-4">
                    <div className="space-y-4 pt-3">
                        <Group items={release.features} title="New" />
                        <Group items={release.bugFixes} title="Fixed" />
                        <Group items={release.miscChores} title="Behind the scenes" />
                        {release.otherSections.map((s) => (
                            <Group
                                items={s.items}
                                key={`${release.version}-${s.title}`}
                                title={cap(s.title)}
                            />
                        ))}
                        {release.features.length +
                            release.bugFixes.length +
                            release.miscChores.length +
                            release.otherSections.reduce((n, s) => n + s.items.length, 0) ===
                            0 && <p className="text-muted text-sm">No notes for this release.</p>}
                    </div>
                </div>
            </Glide>
        </div>
    );
}

export function ChangelogV2({
    releases,
    appVersion,
    copied,
    onCopy,
}: {
    releases: ChangelogV2Release[];
    appVersion: string;
    copied: boolean;
    onCopy: () => void;
}) {
    // The newest release starts open; each box opens and folds on its own.
    const [opened, setOpened] = useState<Record<string, boolean>>({});
    return (
        <div className="space-y-3">
            {releases.map((r, i) => {
                const open = opened[r.version] ?? i === 0;
                return (
                    <ReleaseBox
                        copied={copied}
                        current={r.version === appVersion}
                        key={r.tagName || r.version}
                        latest={i === 0}
                        onCopy={onCopy}
                        onToggle={() => setOpened((prev) => ({ ...prev, [r.version]: !open }))}
                        open={open}
                        release={r}
                    />
                );
            })}
        </div>
    );
}
