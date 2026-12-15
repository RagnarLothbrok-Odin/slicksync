"use client";

// The v2 look of Add a person (CreateUserModal draws these when Page design
// is v2): two steps you can see - which app they watch on, as four tiles with
// a letter mark each, then how they sign in, as whole tiles to tap with the
// easiest first. The sign-in flows themselves are the modal's own.

import { CheckIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";

export type AddPersonApp = "stremio" | "nuvio" | "jellyfin" | "aiostreams";

export const ADD_PERSON_APPS: {
    id: AddPersonApp;
    name: string;
    line: string;
    letter: string;
    gradient: string;
}[] = [
    {
        gradient: "linear-gradient(135deg,#8b5cf6,#6d28d9)",
        id: "stremio",
        letter: "S",
        line: "The Stremio app",
        name: "Stremio",
    },
    {
        gradient: "linear-gradient(135deg,#6366f1,#a855f7)",
        id: "nuvio",
        letter: "N",
        line: "The Nuvio app",
        name: "Nuvio",
    },
    {
        gradient: "linear-gradient(135deg,#aa5cc3,#00a4dc)",
        id: "jellyfin",
        letter: "J",
        line: "Their own Jellyfin account",
        name: "Jellyfin",
    },
    {
        gradient: "linear-gradient(135deg,#2dd4bf,#0e7490)",
        id: "aiostreams",
        letter: "A",
        line: "Or AIOMetadata, as a server",
        name: "AIOStreams",
    },
];

export function appName(id: AddPersonApp) {
    return ADD_PERSON_APPS.find((a) => a.id === id)?.name || "their app";
}

/** The title and the two steps, the current one lit. */
export function AddPersonHead({ step2 }: { step2: boolean }) {
    const step = (n: number, label: string, on: boolean) => (
        <span
            className="inline-flex items-center gap-2 text-[13px]"
            style={{ color: on ? "var(--color-text)" : "var(--color-text-muted)" }}
        >
            <span
                className="inline-flex items-center justify-center rounded-full font-bold text-[11.5px]"
                style={{
                    background: on ? "var(--color-primary)" : "var(--color-surface-hover)",
                    color: on ? "#fff" : undefined,
                    height: 20,
                    width: 20,
                }}
            >
                {n}
            </span>
            {label}
        </span>
    );
    return (
        <div className="mb-4 pr-8">
            <h2 className="font-bold text-xl" style={{ color: "var(--color-text)" }}>
                Add a person
            </h2>
            <div className="mt-2.5 flex items-center gap-3.5">
                {step(1, "Their app", !step2)}
                <span className="text-muted">→</span>
                {step(2, "How they sign in", step2)}
            </div>
        </div>
    );
}

/** Step 1: four tiles with a letter mark each. */
export function AppTiles({
    value,
    onPick,
}: {
    value: AddPersonApp;
    onPick: (a: AddPersonApp) => void;
}) {
    return (
        <div aria-label="Which app do they watch on?" role="radiogroup">
            <p className="mb-2 text-[13px] text-muted">Which app do they watch on?</p>
            <div className="grid grid-cols-2 gap-2">
                {ADD_PERSON_APPS.map((a) => {
                    const on = a.id === value;
                    return (
                        <button
                            aria-checked={on}
                            className="v2-tool flex items-center gap-2.5 text-left"
                            key={a.id}
                            onClick={() => onPick(a.id)}
                            role="radio"
                            style={{
                                cursor: "pointer",
                                outline: on ? "2px solid var(--color-primary)" : undefined,
                                outlineOffset: on ? 1 : undefined,
                                padding: "10px 12px",
                            }}
                            type="button"
                        >
                            <span
                                aria-hidden="true"
                                className="flex shrink-0 items-center justify-center rounded-[10px] font-extrabold text-[15px] text-white"
                                style={{ background: a.gradient, height: 34, width: 34 }}
                            >
                                {a.letter}
                            </span>
                            <span className="min-w-0 flex-1">
                                <b className="block truncate text-sm">{a.name}</b>
                                <span className="hidden truncate text-muted text-xs sm:block">
                                    {a.line}
                                </span>
                            </span>
                            {on && (
                                <CheckIcon
                                    className="h-4 w-4 shrink-0"
                                    style={{ color: "var(--color-primary)" }}
                                />
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/** The step 2 question. */
export function SignInQuestion({ app }: { app: AddPersonApp }) {
    return (
        <p className="mt-5 mb-1 text-[13px] text-muted">How do they sign in to {appName(app)}?</p>
    );
}

/** One way to sign in: the whole tile is the button. */
export function MethodTile({
    icon,
    title,
    line,
    easiest,
    selected,
    onClick,
}: {
    icon: ReactNode;
    title: string;
    line: string;
    easiest?: boolean;
    selected?: boolean;
    onClick: () => void;
}) {
    return (
        <button
            aria-pressed={selected}
            className="v2-tool mt-2 flex w-full items-center gap-3 text-left"
            onClick={onClick}
            style={{
                borderColor:
                    easiest || selected
                        ? "color-mix(in srgb, var(--color-primary) 55%, transparent)"
                        : undefined,
                cursor: "pointer",
                outline: selected ? "2px solid var(--color-primary)" : undefined,
                outlineOffset: selected ? 1 : undefined,
                padding: "13px 14px",
            }}
            type="button"
        >
            <span
                aria-hidden="true"
                className="flex shrink-0 items-center justify-center rounded-[11px]"
                style={{
                    background: easiest
                        ? "color-mix(in srgb, var(--color-primary) 22%, transparent)"
                        : "var(--color-surface-hover)",
                    color: easiest ? "var(--color-primary)" : "var(--color-text-muted)",
                    height: 36,
                    width: 36,
                }}
            >
                {icon}
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                    <b className="text-[14.5px]">{title}</b>
                    {easiest && (
                        <span
                            className="rounded-full px-2 py-0.5 font-semibold text-[11.5px]"
                            style={{
                                background:
                                    "color-mix(in srgb, var(--color-success, #22c55e) 14%, transparent)",
                                color: "var(--color-success, #22c55e)",
                            }}
                        >
                            Easiest
                        </span>
                    )}
                </span>
                <span className="mt-0.5 block text-[12.5px] text-muted">{line}</span>
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" />
        </button>
    );
}
