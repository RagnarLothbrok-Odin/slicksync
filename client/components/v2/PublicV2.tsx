"use client";

// The pieces the public pages are built from in the v2 design: signing in,
// creating the account, an invite link and how it can end, removing your own
// account, the public stats page and Superadmin. Nobody is signed in on these,
// so there is no Classic choice: this is simply how they look. The pages keep
// their own data, handlers and errors.

import {
    CheckIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    ClipboardIcon,
} from "@heroicons/react/24/outline";
import { motion } from "framer-motion";
import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";
import { SlickSyncLogo } from "@/components/ui/SlickSyncLogo";
import { useWrongEntry } from "@/lib/effects";

/** The page: the app's background with the soft glow, the content centred in a narrow column (or a wide one). */
export function PubFrame({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
    return (
        <div
            className="relative min-h-screen overflow-x-hidden"
            style={{ background: "var(--color-bg)" }}
        >
            <div className="pointer-events-none fixed inset-0 overflow-hidden">
                <div className="glow glow-corner-a" />
                <div className="glow glow-corner-b" />
            </div>
            <div
                className="relative mx-auto px-4 py-9 sm:py-16"
                style={{ maxWidth: wide ? 1212 : 492, width: "100%" }}
            >
                {children}
            </div>
        </div>
    );
}

/** The SlickSync mark, the name and one line saying what this page is for. */
export function PubLogo({ sub }: { sub: ReactNode }) {
    return (
        <div className="mb-6 text-center">
            <motion.div
                animate={{ opacity: 1, scale: 1 }}
                className="inline-flex h-14 w-14 items-center justify-center rounded-2xl"
                initial={{ opacity: 0, scale: 0.85 }}
                style={{ background: "var(--color-primary)" }}
                transition={{ delay: 0.05 }}
            >
                <SlickSyncLogo className="h-9 w-9" />
            </motion.div>
            <h1
                className="mt-2.5 font-bold font-display text-[26px]"
                style={{ color: "var(--color-text)" }}
            >
                SlickSync
            </h1>
            <p className="mt-1 text-sm" style={{ color: "var(--color-text-muted)" }}>
                {sub}
            </p>
        </div>
    );
}

/** The card a page's form or choices sit in. */
export function PubCard({
    children,
    className = "",
    style,
}: {
    children: ReactNode;
    className?: string;
    style?: CSSProperties;
}) {
    return (
        <div
            className={`pub-card ${className}`}
            style={{
                background: "var(--color-surface)",
                border: "1px solid var(--color-surface-border)",
                borderRadius: 22,
                padding: 22,
                ...style,
            }}
        >
            {children}
        </div>
    );
}

/** Two plain choices side by side (I watch here / I run this). */
export function PubSeg<T extends string>({
    value,
    onChange,
    options,
}: {
    value: T;
    onChange: (v: T) => void;
    options: { value: T; label: string }[];
}) {
    return (
        <div
            className="mb-4 flex rounded-xl p-1"
            role="tablist"
            style={{
                background: "var(--color-bg)",
                border: "1px solid var(--color-surface-border)",
            }}
        >
            {options.map((o) => (
                <button
                    aria-selected={value === o.value}
                    className={`flex-1 rounded-lg px-3 py-2.5 font-medium text-sm transition-all ${value === o.value ? "seg-on" : "seg-off"}`}
                    key={o.value}
                    onClick={() => onChange(o.value)}
                    role="tab"
                    type="button"
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

/** One way to sign in: a mark, its name, one line saying what it is for. */
export function PubTile({
    name,
    line,
    color,
    onClick,
}: {
    name: string;
    line: string;
    color: string;
    onClick: () => void;
}) {
    return (
        <button
            className="flex w-full items-center gap-3.5 rounded-2xl px-4 py-3.5 text-left transition-colors hover:border-[color:var(--color-primary)]"
            onClick={onClick}
            style={{
                background: "var(--color-bg)",
                border: "1px solid var(--color-surface-border)",
                color: "var(--color-text)",
            }}
            type="button"
        >
            <span
                className="flex h-10 w-10 flex-none items-center justify-center rounded-xl font-bold text-base text-white"
                style={{ background: color }}
            >
                {name.slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block font-semibold">{name}</span>
                <span className="block text-[12.5px]" style={{ color: "var(--color-text-muted)" }}>
                    {line}
                </span>
            </span>
            <ChevronRightIcon
                className="h-4 w-4 flex-none"
                style={{ color: "var(--color-text-muted)" }}
            />
        </button>
    );
}

/** A full-width button: the one obvious action is `primary`, the rest are plain. */
export function PubButton({
    children,
    primary = false,
    danger = false,
    icon,
    ...rest
}: {
    children: ReactNode;
    primary?: boolean;
    danger?: boolean;
    icon?: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
    const style: CSSProperties = primary
        ? {
              background: "var(--color-primary-solid)",
              border: "1px solid transparent",
              color: "var(--color-on-primary-solid, #fff)",
          }
        : danger
          ? { background: "var(--color-error)", border: "1px solid transparent", color: "#fff" }
          : {
                background: "transparent",
                border: "1px solid var(--color-surface-border)",
                color: "var(--color-text)",
            };
    return (
        <button
            type="button"
            {...rest}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 font-medium transition-all disabled:opacity-50 ${rest.className || ""}`}
            style={{ ...style, ...rest.style }}
        >
            {icon}
            {children}
        </button>
    );
}

/** A small text-only button (Back, New code). */
export function PubLink({
    children,
    icon,
    ...rest
}: { children: ReactNode; icon?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
    return (
        <button
            type="button"
            {...rest}
            className={`inline-flex items-center justify-center gap-1.5 text-sm hover:underline disabled:opacity-50 ${rest.className || ""}`}
            style={{ color: "var(--color-text-muted)", ...rest.style }}
        >
            {icon}
            {children}
        </button>
    );
}

/** "Back" at the top of a step that was opened from a list of choices. */
export function PubBack({
    onClick,
    children = "Back",
}: {
    onClick: () => void;
    children?: ReactNode;
}) {
    return (
        <div className="mb-3">
            <PubLink icon={<ChevronLeftIcon className="h-4 w-4" />} onClick={onClick}>
                {children}
            </PubLink>
        </div>
    );
}

/** What the card is about to ask: a bold line and a quiet one under it. */
export function PubHeading({ title, line }: { title: ReactNode; line?: ReactNode }) {
    return (
        <div className="mb-4 text-center">
            <h2 className="font-bold text-lg" style={{ color: "var(--color-text)" }}>
                {title}
            </h2>
            {line && (
                <p className="mt-1.5 text-[13.5px]" style={{ color: "var(--color-text-muted)" }}>
                    {line}
                </p>
            )}
        </div>
    );
}

/** The input look every public form shares. */
export const pubInputStyle: CSSProperties = {
    background: "var(--color-bg)",
    border: "1px solid var(--color-surface-border)",
    color: "var(--color-text)",
};

export function PubField({
    label,
    htmlFor,
    children,
}: {
    label: string;
    htmlFor?: string;
    children: ReactNode;
}) {
    return (
        <div>
            <label
                className="mb-1.5 block font-semibold text-[13px]"
                htmlFor={htmlFor}
                style={{ color: "var(--color-text)" }}
            >
                {label}
            </label>
            {children}
        </div>
    );
}

/** "or" between a form and the other ways in. */
export function PubOr() {
    return (
        <div
            className="my-1 flex items-center gap-2.5"
            style={{ color: "var(--color-text-muted)", fontSize: 12.5 }}
        >
            <span className="h-px flex-1" style={{ background: "var(--color-surface-border)" }} />
            or
            <span className="h-px flex-1" style={{ background: "var(--color-surface-border)" }} />
        </div>
    );
}

/** A problem, in words, in the page's error colour. */
export function PubError({ children }: { children: ReactNode }) {
    // Effects → Wrong entry shake: the box the message is about (the one being typed in, else the last one in its form) shakes once and the message drops in.
    const message = useRef<HTMLParagraphElement>(null);
    const field = useRef<HTMLElement | null>(null);
    useEffect(() => {
        const scope = message.current?.closest("form") ?? message.current?.parentElement;
        const inputs = Array.from(
            scope?.querySelectorAll<HTMLInputElement>(
                'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])'
            ) ?? []
        );
        field.current = inputs.find((i) => i === document.activeElement) ?? inputs.at(-1) ?? null;
    });
    useWrongEntry(typeof children === "string" ? children : "error", field, message, true);
    return (
        <p
            className="text-center text-sm"
            ref={message}
            role="alert"
            style={{ color: "var(--color-error)" }}
        >
            {children}
        </p>
    );
}

/** "Waiting for you to approve it…" with a dot that breathes. */
export function PubWaiting({
    children,
    tone = "var(--color-warning, #f59e0b)",
}: {
    children: ReactNode;
    tone?: string;
}) {
    return (
        <div
            className="flex items-center justify-center gap-2"
            style={{ color: "var(--color-text-muted)" }}
        >
            <motion.span
                animate={{ opacity: [0.4, 1, 0.4], scale: [1, 1.25, 1] }}
                className="h-2 w-2 rounded-full"
                style={{ background: tone }}
                transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY }}
            />
            <span className="text-[13px]">{children}</span>
        </div>
    );
}

/** A code to type somewhere else, large, with a copy button. */
export function PubCode({
    code,
    copied,
    onCopy,
}: {
    code: string;
    copied: boolean;
    onCopy: () => void;
}) {
    return (
        <button
            aria-label="Copy the code"
            className="inline-flex items-center gap-3 rounded-xl px-4 py-2.5 transition-all"
            disabled={!code}
            onClick={onCopy}
            style={{
                background: "var(--color-bg)",
                border: "1px solid var(--color-surface-border)",
            }}
            type="button"
        >
            <span
                className="font-mono text-[22px] tracking-[0.2em]"
                style={{ color: "var(--color-text)" }}
            >
                {code || "----"}
            </span>
            {copied ? (
                <CheckIcon className="h-4 w-4" style={{ color: "var(--color-success)" }} />
            ) : (
                <ClipboardIcon className="h-4 w-4" style={{ color: "var(--color-text-muted)" }} />
            )}
        </button>
    );
}

/** The QR code for a link, on white so a phone can read it in any theme. */
export function PubQr({ data, alt }: { data: string; alt: string }) {
    return (
        <div className="mx-auto inline-block rounded-2xl p-3" style={{ background: "#fff" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
                alt={alt}
                height={150}
                src={`/api/qr?data=${encodeURIComponent(data)}`}
                width={150}
            />
        </div>
    );
}

export type PubTone = "warn" | "ok" | "bad" | "off";
const OUTCOME_DOT: Record<PubTone, string> = {
    bad: "var(--color-error, #ef4444)",
    off: "#9ca3af",
    ok: "var(--color-success, #22c55e)",
    warn: "var(--color-warning, #f59e0b)",
};

/** How something ended: a coloured dot, a title, a line in plain words and, where it helps, one button. */
export function PubOutcome({
    tone,
    title,
    children,
    action,
    pulse = false,
}: {
    tone: PubTone;
    title: ReactNode;
    children?: ReactNode;
    action?: ReactNode;
    pulse?: boolean;
}) {
    return (
        <motion.div
            animate={{ opacity: 1, y: 0 }}
            className="flex items-start gap-3.5"
            initial={{ opacity: 0, y: 8 }}
            style={{
                background: "var(--color-surface)",
                border: "1px solid var(--color-surface-border)",
                borderRadius: 18,
                padding: 18,
            }}
        >
            {pulse ? (
                <motion.span
                    animate={{ opacity: [0.45, 1, 0.45], scale: [1, 1.2, 1] }}
                    className="mt-[5px] h-3 w-3 flex-none rounded-full"
                    style={{ background: OUTCOME_DOT[tone] }}
                    transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY }}
                />
            ) : (
                <span
                    className="mt-[5px] h-3 w-3 flex-none rounded-full"
                    style={{ background: OUTCOME_DOT[tone] }}
                />
            )}
            <div className="min-w-0 flex-1">
                <h2 className="font-bold text-[17px]" style={{ color: "var(--color-text)" }}>
                    {title}
                </h2>
                {children && (
                    <div
                        className="mt-1 text-[13.5px]"
                        style={{ color: "var(--color-text-muted)" }}
                    >
                        {children}
                    </div>
                )}
                {action && <div className="mt-3">{action}</div>}
            </div>
        </motion.div>
    );
}
