"use client";

import { ShieldCheckIcon, Squares2X2Icon, XMarkIcon } from "@heroicons/react/24/outline";
import { useEffect, useRef, useState } from "react";

// Optional failover key paired with one of the four metadata providers.
// Only offered once a primary key exists (a backup with nothing to back up
// is just a confusing second box), and collapsed behind a link until asked
// for, so the common one-key setup looks exactly as it always did.
// The backup is used only when the health check has actually found the
// primary failing or rate-limited - see server/utils/listImport.js.

// Key Pool editor - extra keys beyond the primary/backup pair. Same compact
// chip-then-expand pattern as BackupKeyField above (and the same click-away
// collapse), because the page's sizing complaints were heard: nothing here
// takes space until asked for. With any pool keys present, lookups rotate
// across every healthy key instead of hammering the primary - three free
// MDBList keys become one pooled allowance.
export function PoolKeysField({
    field,
    keys,
    primaryFilled,
    onSave,
}: {
    field: string;
    keys: string[];
    primaryFilled: boolean;
    onSave: (next: string[]) => Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState("");
    const [saving, setSaving] = useState(false);
    const wrapRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) {
            return;
        }
        const onPointerDown = (e: MouseEvent | TouchEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("touchstart", onPointerDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onPointerDown);
            document.removeEventListener("touchstart", onPointerDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (!primaryFilled) {
        return null;
    }

    const commit = async (next: string[]) => {
        setSaving(true);
        try {
            await onSave(next);
        } finally {
            setSaving(false);
        }
    };

    if (!open) {
        return (
            <button
                className={`ml-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors ${keys.length > 0 ? "keyset-on" : "keyset-off"}`}
                onClick={() => setOpen(true)}
                type="button"
            >
                <Squares2X2Icon className="h-3.5 w-3.5" />
                {keys.length > 0 ? `Key pool (${keys.length})` : "Add key pool"}
            </button>
        );
    }

    return (
        <div
            className="mt-2 inline-block rounded-lg p-2.5 align-top"
            ref={wrapRef}
            style={{
                background: "var(--color-surface-hover)",
                border: "1px solid var(--color-surface-border)",
                maxWidth: "22rem",
            }}
        >
            <p className="mb-1.5 text-[11px]" style={{ color: "var(--color-text-subtle)" }}>
                Extra keys - lookups rotate across every healthy key, spreading the quota
            </p>
            {keys.map((k, i) => (
                <div className="mb-1 flex items-center gap-1.5" key={`${k}-${i}`}>
                    <code
                        className="flex-1 truncate text-xs"
                        style={{ color: "var(--color-text-muted)" }}
                    >
                        {"\u2022".repeat(6)}
                        {k.slice(-4)}
                    </code>
                    <button
                        aria-label="Remove this key"
                        className="shrink-0 rounded p-1 transition-colors"
                        disabled={saving}
                        onClick={() => commit(keys.filter((_, idx) => idx !== i))}
                        style={{ color: "var(--color-text-muted)" }}
                        title="Remove this key"
                        type="button"
                    >
                        <XMarkIcon className="h-3.5 w-3.5" />
                    </button>
                </div>
            ))}
            <div className="mt-1.5 flex items-center gap-1.5">
                <input
                    autoComplete="off"
                    autoFocus
                    className="input-base w-52 px-2 py-1 text-xs"
                    data-field={field}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && draft.trim()) {
                            commit([...keys, draft.trim()]);
                            setDraft("");
                        }
                    }}
                    placeholder="Paste a key, press Enter"
                    spellCheck={false}
                    type="text"
                    value={draft}
                />
            </div>
        </div>
    );
}

export function BackupKeyField({
    field,
    value,
    primaryFilled,
    onChange,
    onSave,
}: {
    field: string;
    value: string;
    primaryFilled: boolean;
    onChange: (v: string) => void;
    onSave: () => void;
}) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLDivElement>(null);
    const hasValue = !!value.trim();

    // Collapses when focus or a click goes elsewhere on the page. This is a
    // secondary field most people never touch, so leaving it expanded until
    // manually closed just left clutter behind on a page that already has a
    // lot of it. The input's own onBlur saves first, so collapsing never
    // discards a value that was being typed.
    useEffect(() => {
        if (!open) {
            return;
        }
        const onPointerDown = (e: MouseEvent | TouchEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("touchstart", onPointerDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onPointerDown);
            document.removeEventListener("touchstart", onPointerDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (!primaryFilled) {
        return null;
    }

    return (
        <div className="mt-1.5" ref={wrapRef}>
            {open ? (
                <div className="inline-flex max-w-full items-center gap-1.5">
                    <input
                        autoComplete="off"
                        autoFocus
                        className="input-base w-56 max-w-full px-2.5 py-1.5 text-xs"
                        data-field={field}
                        onBlur={onSave}
                        onChange={(e) => onChange(e.target.value)}
                        placeholder="Backup key"
                        spellCheck={false}
                        type="text"
                        value={value}
                    />
                    {hasValue && (
                        <button
                            aria-label="Remove backup key"
                            className="shrink-0 rounded-md p-1.5 transition-colors"
                            onClick={() => {
                                onChange("");
                                setTimeout(onSave, 0);
                            }}
                            style={{ color: "var(--color-text-muted)" }}
                            title="Remove backup key"
                            type="button"
                        >
                            <XMarkIcon className="h-3.5 w-3.5" />
                        </button>
                    )}
                    <span
                        className="shrink-0 text-[11px]"
                        style={{ color: "var(--color-text-subtle)" }}
                    >
                        used if the key above fails
                    </span>
                </div>
            ) : (
                // Sized to its content rather than the full panel width - it is a
                // secondary control and should not read as another key field.
                <button
                    className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors ${hasValue ? "keyset-ok" : "keyset-off"}`}
                    onClick={() => setOpen(true)}
                    type="button"
                >
                    <ShieldCheckIcon className="h-3.5 w-3.5" />
                    {hasValue ? "Backup key set" : "Add backup key"}
                </button>
            )}
        </div>
    );
}
