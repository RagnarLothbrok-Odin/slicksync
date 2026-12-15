"use client";

// Adding to the Vault, and editing what is there.
//
// Step one: pick what it is, as tiles. Step two: only the boxes that kind
// has, the ones that must be filled marked. Billing and the extras sit in
// two folded strips. SlickSync says in one line how it will check the entry,
// or says plainly when it cannot. Editing opens straight on step two.
//
// What each kind asks for, and how it is stored, lives in lib/vaultKinds.

import { ArrowTopRightOnSquareIcon, ChevronLeftIcon } from "@heroicons/react/24/outline";
import { type ClipboardEvent, type ReactNode, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, Input, ToggleSwitch } from "@/components/ui";
import { DraftBar } from "@/components/ui/DraftBar";
import { Glide } from "@/components/ui/Glide";
import type { VaultEntry, VaultTestType } from "@/lib/api";
import { useFirstFieldOn, useHelperOn } from "@/lib/arrange";
import { dropDraft, readDraft, useDraftSaver } from "@/lib/drafts";
import { goToField, helperOn } from "@/lib/effects";
import type { ProblemAt } from "@/lib/vaultKinds";
import {
    AUTO_DATE_SOURCES,
    type Billing,
    datedByService,
    EMPTY_VALUES,
    type FieldDef,
    type FieldKey,
    formOf,
    fromEntry,
    KINDS,
    type KindDef,
    kindOf,
    problemOf,
    splitPasted,
    startValues,
    testTypeOf,
    toPayload,
    type VaultFormValues,
    type VaultPayload,
} from "@/lib/vaultKinds";

const BILLING: { id: Billing; label: string }[] = [
    { id: "none", label: "Not tracked" },
    { id: "monthly", label: "Monthly" },
    { id: "yearly", label: "Yearly" },
    { id: "once", label: "One-time" },
    { id: "free", label: "Free" },
];
const BILLING_WORDS: Record<Billing, string> = {
    free: "Free",
    monthly: "Monthly",
    none: "Not tracked",
    once: "One-time · lifetime",
    yearly: "Yearly",
};

// The checks someone can pick for a key of their own, in plain words.
const OWN_CHECKS: { id: VaultTestType; label: string }[] = [
    { id: "manual", label: "Don’t check it, just keep it" },
    { id: "generic_http", label: "Open an address and expect an answer" },
    { id: "tcp_reachability", label: "See that a server answers" },
];

const SELECT_CLASS = "w-full px-4 py-3 rounded-xl focus:outline-none";
const SELECT_STYLE = {
    background: "var(--color-surface-hover)",
    border: "1px solid var(--color-surface-border)",
    color: "var(--color-text)",
} as const;

function formatDay(ymd: string): string {
    const [y, m, d] = ymd.split("-").map(Number);
    if (!(y && m && d)) {
        return ymd;
    }
    return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${d}, ${y}`;
}

/** A kind's own mark: the service's logo where it has one, an emoji otherwise. */
export function KindMark({ kind, size = 28 }: { kind: KindDef; size?: number }) {
    if (kind.logo) {
        const file =
            kind.logo === "stremio" || kind.logo === "jellyfin"
                ? `${kind.logo}.svg`
                : `${kind.logo}.png`;
        // eslint-disable-next-line @next/next/no-img-element -- a 28px mark from /public; nothing for the image optimizer to do
        return (
            <img
                alt=""
                className="vault-kind-mark"
                height={size}
                src={`/logos/${file}`}
                style={{ height: size, width: size }}
                width={size}
            />
        );
    }
    return (
        <span
            aria-hidden="true"
            className="vault-kind-mark"
            style={{ fontSize: Math.round(size * 0.78), height: size, width: size }}
        >
            {kind.emoji}
        </span>
    );
}

function Label({ children, required }: { children: ReactNode; required?: boolean }) {
    return (
        <label
            className="mb-2 block font-medium text-sm"
            style={{ color: "var(--color-text-muted)" }}
        >
            {children}
            {required && (
                <span aria-hidden="true" style={{ color: "var(--color-error)" }}>
                    {" "}
                    *
                </span>
            )}
        </label>
    );
}

function Fold({
    title,
    summary,
    open,
    onToggle,
    children,
}: {
    title: string;
    summary: string;
    open: boolean;
    onToggle: () => void;
    children: ReactNode;
}) {
    return (
        <div className="vault-fold">
            <button aria-expanded={open} onClick={onToggle} type="button">
                {title}
                <small>
                    {summary} {open ? "▾" : "▸"}
                </small>
            </button>
            <Glide className="vault-fold-body" open={open}>
                {children}
            </Glide>
        </div>
    );
}

const VAULT_DRAFT = "vault-add";

// An address with a login or a key in it (user:pass@host, ?apikey=…).
const HOLDS_SECRET = /\/\/[^/?#]*@|[?&#][^=]*(key|token|pass|secret|auth|uuid)[^=]*=/i;

const ADDRESS_KEYS = ["url", "checkUrl", "aiBaseUrl", "dashboardUrl"] as const;
type AddressKey = (typeof ADDRESS_KEYS)[number];
// A kept draft also says which addresses it left out, so their boxes can say why they are empty.
type VaultDraft = VaultFormValues & { dropped?: AddressKey[] };

/** What a Vault draft may keep: never the password, key or note, the UUID, or an address with a login or key in it. */
function keepable(v: VaultFormValues): VaultDraft {
    const out: VaultDraft = { ...v, secret: "", uuid: "" };
    const dropped = ADDRESS_KEYS.filter((k) => HOLDS_SECRET.test(out[k]));
    for (const k of dropped) {
        out[k] = "";
    }
    if (dropped.length) {
        out.dropped = dropped;
    }
    return out;
}

const ADDRESS_HINT = "Addresses with a key or login in them are never kept: paste it again.";

export function VaultEntryForm({
    editing,
    startWith,
    currency,
    planOffer,
    arrivedViaAlert,
    saving,
    onCancel,
    onSubmit,
    onRevealSecret,
}: {
    /** The entry being edited, with its details (api.getVaultEntry); null when adding. */
    editing: VaultEntry | null;
    /** Adding, but starting from these (Duplicate). */
    startWith?: VaultFormValues | null;
    currency: string;
    /** TorBox's plan and list price, offered once for an empty Cost box. */
    planOffer?: { name: string; monthlyUsd: number } | null;
    /** Opened from an alert's "Fix now": the link to the provider goes on top. */
    arrivedViaAlert?: boolean;
    saving: boolean;
    onCancel: () => void;
    /** `test`: run its check straight after adding. */
    onSubmit: (payload: VaultPayload, opts: { test: boolean }) => void;
    /** Editing: fetch the secret on file, for the eye in the box. */
    onRevealSecret?: () => Promise<string | null>;
}) {
    // Pages and cards → Half-filled windows come back: adding opens with what was typed last time, if it was closed by accident.
    const adding = !(editing || startWith);
    const [kept] = useState<VaultDraft | null>(() =>
        adding && helperOn("drafts") ? readDraft<VaultDraft>(VAULT_DRAFT) : null
    );
    const [restored, setRestored] = useState(!!kept);
    const draftsOn = useHelperOn("drafts");
    const [v, setV] = useState<VaultFormValues | null>(() => {
        if (editing) {
            return fromEntry(editing);
        }
        if (startWith) {
            return startWith;
        }
        if (!kept) {
            return null;
        }
        const values: VaultDraft = { ...EMPTY_VALUES, ...kept };
        delete values.dropped;
        return values;
    });
    // An address the draft left out, still empty: its box says why.
    const addressLeftOut = (k: AddressKey) =>
        restored && !!kept?.dropped?.includes(k) && !!v && !v[k];
    const draft = useMemo(() => (v ? keepable(v) : null), [v]);
    useDraftSaver(
        VAULT_DRAFT,
        adding,
        draft,
        (d) => !d || JSON.stringify(d) === JSON.stringify(keepable(startValues(d.kind, d.form))),
        draftsOn
    );
    const startOver = () => {
        dropDraft(VAULT_DRAFT);
        setRestored(false);
        setProblem(null);
        setPastedNote(null);
        setV(null);
    };
    const cancel = () => {
        if (adding) {
            dropDraft(VAULT_DRAFT);
        }
        onCancel();
    };
    const [open, setOpen] = useState<{ billing: boolean; more: boolean }>({
        billing: false,
        more: false,
    });
    // What stops it being saved, and the box it is about: null there when the message goes down by the buttons.
    const [problem, setProblem] = useState<{ text: string; at: ProblemAt | null } | null>(null);
    const atField = useFirstFieldOn();
    const rootRef = useRef<HTMLDivElement>(null);
    const [pastedNote, setPastedNote] = useState<string | null>(null);
    // Boxes an older entry never filled may stay empty when it is edited.
    const wasEmpty = useMemo(() => {
        const out: Partial<Record<FieldKey, boolean>> = {};
        if (!editing) {
            return out;
        }
        const start = fromEntry(editing);
        for (const f of formOf(start).fields) {
            if (f.type !== "switch" && !String(start[f.key] ?? "").trim()) {
                out[f.key] = true;
            }
        }
        return out;
    }, [editing]);

    const set = (patch: Partial<VaultFormValues>) => {
        setProblem(null);
        setV((prev) => (prev ? { ...prev, ...patch } : prev));
    };

    // ---------- step one: what is it? ----------
    if (!v) {
        return (
            <div>
                <h2 className="pr-10 font-display font-semibold text-default text-xl">
                    Add to the Vault
                </h2>
                <p className="mt-1 mb-4 text-muted text-sm">What is it?</p>
                <div className="vault-tiles">
                    {KINDS.map((k) => {
                        const pick = () => {
                            setV(startValues(k.id));
                            setOpen({ billing: false, more: false });
                            setPastedNote(null);
                        };
                        return (
                            <button
                                className={k.wide ? "vault-tile wide" : "vault-tile"}
                                key={k.id}
                                onClick={pick}
                                type="button"
                            >
                                <KindMark kind={k} />
                                <span>{k.title}</span>
                                <small>{k.line}</small>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }

    // ---------- step two: what that kind has ----------
    const kind = kindOf(v.kind);
    const form = formOf(v);
    const checkText = form.pickCheck ? null : form.check(v);
    const willCheck = form.pickCheck ? v.check !== "manual" : !!checkText;
    const byService = datedByService(v);
    const source = AUTO_DATE_SOURCES[testTypeOf(v)];
    const tracked = v.billing === "monthly" || v.billing === "yearly";
    const per = v.billing === "yearly" ? "year" : "month";
    // The date on file came from the service only while the entry still uses the check it was saved with.
    const dateOnFile =
        editing?.expiresAt && editing.testType === testTypeOf(v)
            ? editing.expiresAt.split("T")[0]
            : "";

    // A link with a key or a login in it is split into its boxes, whether it is pasted or comes from the Paste button.
    const pasteText = (text: string): boolean => {
        const parts = splitPasted(v, text);
        if (!parts) {
            return false;
        }
        set(parts);
        setPastedNote(
            v.kind === "usenet_indexer"
                ? "Found a key in what you pasted and moved it to its own box."
                : "Found a login in what you pasted and moved it to its own boxes."
        );
        return true;
    };
    const paste = (f: FieldDef) => (e: ClipboardEvent<HTMLInputElement>) => {
        if (f.key !== "url") {
            return;
        }
        if (pasteText(e.clipboardData.getData("text"))) {
            e.preventDefault();
        }
    };

    const reveal = async () => {
        if (!onRevealSecret || v.secret) {
            return;
        }
        const secret = await onRevealSecret();
        if (secret == null) {
            return;
        }
        // A usenet provider's username and password are kept as one piece.
        if (v.kind === "usenet_provider") {
            try {
                const both = JSON.parse(secret) as { username?: string; password?: string };
                set({ secret: both.password || "", username: both.username || "" });
                return;
            } catch {
                /* an older entry: the secret is the password alone */
            }
        }
        set({ secret });
    };

    const field = (f: FieldDef) => {
        if (f.when && !f.when(v)) {
            return null;
        }
        const label = typeof f.label === "function" ? f.label(v) : f.label;
        const value = v[f.key];
        if (f.type === "switch") {
            return (
                <div
                    className="flex items-center justify-between rounded-xl p-3"
                    key={f.key}
                    style={{ background: "var(--color-subtle)" }}
                >
                    <span className="text-sm" style={{ color: "var(--color-text)" }}>
                        {label}
                    </span>
                    <ToggleSwitch
                        checked={!!value}
                        onChange={() => set({ [f.key]: !value } as Partial<VaultFormValues>)}
                    />
                </div>
            );
        }
        const keepNote =
            editing && (f.type === "secret" || f.type === "note")
                ? " (leave blank to keep what is saved)"
                : "";
        let box: ReactNode;
        if (f.type === "pick") {
            box = (
                <select
                    aria-label={label}
                    className={SELECT_CLASS}
                    onChange={(e) => set({ [f.key]: e.target.value } as Partial<VaultFormValues>)}
                    style={SELECT_STYLE}
                    value={String(value)}
                >
                    {(f.options || []).map((o) => (
                        <option key={o} value={o}>
                            {o}
                        </option>
                    ))}
                </select>
            );
        } else if (f.type === "note") {
            box = (
                <textarea
                    aria-label={label}
                    className="slicksync-input w-full rounded-xl border px-4 py-3 focus:outline-none"
                    onChange={(e) => set({ [f.key]: e.target.value } as Partial<VaultFormValues>)}
                    placeholder={
                        editing ? "Type a new note to replace the one that is saved" : f.placeholder
                    }
                    rows={4}
                    style={{
                        backgroundColor: "var(--color-surface-hover)",
                        borderColor: "var(--color-surface-border)",
                        color: "var(--color-text)",
                        resize: "vertical",
                    }}
                    value={String(value)}
                />
            );
        } else {
            box = (
                <Input
                    aria-label={label}
                    autoComplete="off"
                    error={errorAt(f.key)}
                    onChange={(e) => set({ [f.key]: e.target.value } as Partial<VaultFormValues>)}
                    onPaste={paste(f)}
                    onPasteButton={f.key === "url" ? pasteText : undefined}
                    onRevealClick={
                        editing && f.type === "secret" && f.key === "secret"
                            ? () => {
                                  void reveal();
                              }
                            : undefined
                    }
                    pasteButton={f.type === "secret" || f.key === "url"}
                    placeholder={editing && f.type === "secret" ? "••••••••" : f.placeholder}
                    type={f.type === "secret" ? "password" : "text"}
                    value={String(value)}
                />
            );
        }
        return (
            <div className="min-w-0" data-field={f.key} key={f.key}>
                <Label required={f.required}>
                    {label}
                    {keepNote}
                </Label>
                {box}
                {(f.type === "pick" || f.type === "note") && errorAt(f.key) && (
                    <p className="mt-2 text-error text-sm" role="alert">
                        {errorAt(f.key)}
                    </p>
                )}
                {f.hint && (
                    <p className="mt-1.5 text-xs" style={{ color: "var(--color-text-muted)" }}>
                        {f.hint}
                    </p>
                )}
                {restored && (f.type === "secret" || f.type === "note") && !String(value) && (
                    <span className="draft-hint">
                        Passwords and keys are never kept: type it again.
                    </span>
                )}
                {(ADDRESS_KEYS as readonly string[]).includes(f.key) &&
                    addressLeftOut(f.key as AddressKey) && (
                        <span className="draft-hint">{ADDRESS_HINT}</span>
                    )}
                {f.key === "url" && pastedNote && (
                    <p className="mt-1.5 text-xs" style={{ color: "var(--color-secondary)" }}>
                        {pastedNote}
                    </p>
                )}
            </div>
        );
    };
    // Two boxes marked `half` in a row share a line on wide screens.
    const fields = (list: FieldDef[]) => {
        const out: ReactNode[] = [];
        const shown = list.filter((f) => !f.when || f.when(v));
        for (let i = 0; i < shown.length; i++) {
            const a = shown[i],
                b = shown[i + 1];
            if (a.half && b?.half) {
                out.push(
                    <div
                        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                        key={`${a.key}+${b.key}`}
                    >
                        {field(a)}
                        {field(b)}
                    </div>
                );
                i++;
            } else {
                out.push(field(a));
            }
        }
        return out;
    };

    const billingSummary = (() => {
        const base = BILLING_WORDS[v.billing];
        if ((tracked || v.billing === "once") && v.cost.trim() && Number(v.cost) >= 0) {
            try {
                return `${base} · ${new Intl.NumberFormat(undefined, { currency, style: "currency" }).format(Number(v.cost))}`;
            } catch {
                return base;
            }
        }
        return base;
    })();

    const submit = () => {
        const what = problemOf(v, { editing: !!editing, wasEmpty });
        if (!what) {
            if (adding) {
                dropDraft(VAULT_DRAFT);
            }
            onSubmit(toPayload(v), { test: !editing && willCheck });
            return;
        }
        // Pages and cards → Go to the field that needs fixing: drawn at once (a
        // folded Billing opens), so the cursor goes in while the press that asked
        // still counts - a phone only opens its keyboard then.
        flushSync(() => {
            setProblem({ at: atField ? what.at : null, text: what.text });
            if (atField && what.at === "cost") {
                setOpen((o) => ({ ...o, billing: true }));
            }
        });
        if (!atField) {
            return;
        }
        const box = rootRef.current?.querySelector(
            `[data-field="${what.at}"] :is(input, textarea, select)`
        );
        if (!goToField(box)) {
            setProblem({ at: null, text: what.text });
        }
    };
    /** The message under a box, when it is the one that needs fixing. */
    const errorAt = (at: ProblemAt) => (problem && problem.at === at ? problem.text : undefined);

    return (
        <div className="space-y-4" ref={rootRef}>
            <div className="flex items-center gap-3 pr-10">
                {!(editing || startWith) && (
                    <button
                        aria-label="Back to the kinds"
                        className="shrink-0 rounded-lg p-2"
                        onClick={() => {
                            setV(null);
                            setProblem(null);
                        }}
                        style={{
                            background: "var(--color-surface-hover)",
                            color: "var(--color-text)",
                        }}
                        type="button"
                    >
                        <ChevronLeftIcon className="h-4 w-4" />
                    </button>
                )}
                <KindMark kind={kind} />
                <h2 className="min-w-0 break-words font-display font-semibold text-default text-xl">
                    {kind.title}
                </h2>
            </div>

            {restored && <DraftBar onStartOver={startOver} />}

            {arrivedViaAlert && v.dashboardUrl && (
                <button
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors"
                    onClick={() => window.open(v.dashboardUrl, "_blank", "noopener,noreferrer")}
                    style={{
                        background: "var(--color-primaryMuted)",
                        border: "1px solid var(--color-primary)",
                    }}
                    type="button"
                >
                    <span className="font-medium text-sm" style={{ color: "var(--color-primary)" }}>
                        Get the new value from the provider, then paste it below
                    </span>
                    <ArrowTopRightOnSquareIcon
                        className="h-4 w-4 shrink-0"
                        style={{ color: "var(--color-primary)" }}
                    />
                </button>
            )}

            {kind.forms.length > 1 && (
                <div aria-label="Which form" className="vault-seg" role="group">
                    {kind.forms.map((f) => {
                        const on = f.id === form.id;
                        // Switching the form keeps the name and the billing, and starts the boxes over.
                        const go = () => {
                            if (!on) {
                                setPastedNote(null);
                                setProblem(null);
                                setV({
                                    ...startValues(v.kind, f.id),
                                    autoRenew: v.autoRenew,
                                    billing: v.billing,
                                    cost: v.cost,
                                    dashboardUrl: v.dashboardUrl,
                                    expiresAt: v.expiresAt,
                                    name: v.name,
                                    notifyDaysBefore: v.notifyDaysBefore,
                                });
                            }
                        };
                        return (
                            <button
                                aria-pressed={on}
                                className={on ? "on" : ""}
                                key={f.id}
                                onClick={go}
                                type="button"
                            >
                                {f.tab}
                            </button>
                        );
                    })}
                </div>
            )}
            {form.intro && (
                <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
                    {form.intro}
                </p>
            )}

            <div data-field="name">
                <Label required>Name</Label>
                <Input
                    aria-label="Name"
                    autoComplete="off"
                    error={errorAt("name")}
                    onChange={(e) => set({ name: e.target.value })}
                    placeholder="What you call it"
                    value={v.name}
                />
            </div>
            {fields(form.fields)}

            {form.pickCheck ? (
                <>
                    <div>
                        <Label>How should SlickSync check it?</Label>
                        <select
                            aria-label="How should SlickSync check it?"
                            className={SELECT_CLASS}
                            onChange={(e) => set({ check: e.target.value as VaultTestType })}
                            style={SELECT_STYLE}
                            value={v.check}
                        >
                            {OWN_CHECKS.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.label}
                                </option>
                            ))}
                            {/* An older entry may carry a check this list no longer offers; it keeps it until changed. */}
                            {!OWN_CHECKS.some((c) => c.id === v.check) && (
                                <option value={v.check}>Keep its current check</option>
                            )}
                        </select>
                    </div>
                    {v.check === "generic_http" && (
                        <div data-field="checkUrl">
                            <Label required>Address to open</Label>
                            <Input
                                aria-label="Address to open"
                                error={errorAt("checkUrl")}
                                onChange={(e) => set({ checkUrl: e.target.value })}
                                placeholder="https://…"
                                value={v.checkUrl}
                            />
                            {addressLeftOut("checkUrl") && (
                                <span className="draft-hint">{ADDRESS_HINT}</span>
                            )}
                        </div>
                    )}
                    {v.check === "tcp_reachability" && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div data-field="checkHost">
                                <Label required>Server</Label>
                                <Input
                                    aria-label="Server"
                                    error={errorAt("checkHost")}
                                    onChange={(e) => set({ checkHost: e.target.value })}
                                    placeholder="server.example.com"
                                    value={v.checkHost}
                                />
                            </div>
                            <div data-field="checkPort">
                                <Label required>Port</Label>
                                <Input
                                    aria-label="Port"
                                    error={errorAt("checkPort")}
                                    onChange={(e) => set({ checkPort: e.target.value })}
                                    placeholder="443"
                                    value={v.checkPort}
                                />
                            </div>
                        </div>
                    )}
                </>
            ) : checkText ? (
                <div className="vault-check">
                    <span aria-hidden="true" style={{ color: "var(--color-success)" }}>
                        ✓
                    </span>
                    <span>
                        SlickSync checks this <b>{checkText}</b>
                    </span>
                </div>
            ) : (
                <div className="vault-check none">
                    <span aria-hidden="true">•</span>
                    <span>{form.none}</span>
                </div>
            )}

            {!form.noBilling && (
                <Fold
                    onToggle={() => setOpen((o) => ({ ...o, billing: !o.billing }))}
                    open={open.billing}
                    summary={billingSummary}
                    title="Billing"
                >
                    <div>
                        <Label>How do you pay for it?</Label>
                        <div aria-label="How do you pay for it?" className="vault-seg" role="group">
                            {BILLING.map((b) => (
                                <button
                                    aria-pressed={v.billing === b.id}
                                    className={v.billing === b.id ? "on" : ""}
                                    key={b.id}
                                    onClick={() => set({ billing: b.id })}
                                    type="button"
                                >
                                    {b.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    {tracked && (
                        <>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div data-field="cost">
                                    <Label>Cost per {per}</Label>
                                    <Input
                                        aria-label={`Cost per ${per}`}
                                        error={errorAt("cost")}
                                        onChange={(e) => set({ cost: e.target.value })}
                                        placeholder="e.g. 5.00"
                                        type="number"
                                        value={v.cost}
                                    />
                                </div>
                                <div>
                                    <Label>Next renewal</Label>
                                    {byService ? (
                                        <div
                                            className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-sm"
                                            style={{
                                                ...SELECT_STYLE,
                                                color: dateOnFile
                                                    ? "var(--color-text)"
                                                    : "var(--color-text-muted)",
                                            }}
                                        >
                                            <span>
                                                {dateOnFile
                                                    ? formatDay(dateOnFile)
                                                    : `Read from ${source || "the service"} at every check`}
                                            </span>
                                            {dateOnFile && source && (
                                                <span
                                                    className="ml-auto whitespace-nowrap rounded-full px-2 py-0.5 text-[11px]"
                                                    style={{
                                                        background: "var(--color-primary-muted)",
                                                        color: "var(--color-primary)",
                                                    }}
                                                >
                                                    From {source.replace(/^the /, "")}
                                                </span>
                                            )}
                                        </div>
                                    ) : (
                                        <Input
                                            aria-label="Next renewal"
                                            onChange={(e) => set({ expiresAt: e.target.value })}
                                            type="date"
                                            value={v.expiresAt}
                                        />
                                    )}
                                </div>
                            </div>
                            {/* Offered, never filled in by itself, and only in dollars: the price is TorBox's US list price. */}
                            {planOffer &&
                                !v.cost &&
                                v.service === "TorBox" &&
                                currency === "USD" && (
                                    <div
                                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs"
                                        style={{
                                            background: "var(--color-surface-hover)",
                                            border: "1px solid var(--color-surface-border)",
                                            color: "var(--color-text-muted)",
                                        }}
                                    >
                                        <span>
                                            TorBox {planOffer.name} is ${planOffer.monthlyUsd} a
                                            month
                                        </span>
                                        <Button
                                            className="ml-auto"
                                            onClick={() =>
                                                set({
                                                    billing: "monthly",
                                                    cost: String(planOffer.monthlyUsd),
                                                })
                                            }
                                            size="sm"
                                            type="button"
                                            variant="primary"
                                        >
                                            Use
                                        </Button>
                                    </div>
                                )}
                            {!byService && (
                                <>
                                    <div
                                        className="flex items-center justify-between gap-3 rounded-xl p-3"
                                        style={{ background: "var(--color-subtle)" }}
                                    >
                                        <span className="min-w-0">
                                            <span
                                                className="block font-medium text-sm"
                                                style={{ color: "var(--color-text)" }}
                                            >
                                                It renews by itself
                                            </span>
                                            <span
                                                className="block text-xs"
                                                style={{ color: "var(--color-text-muted)" }}
                                            >
                                                The date moves on a {per} each time. No warning
                                                unless a check fails.
                                            </span>
                                        </span>
                                        <ToggleSwitch
                                            checked={v.autoRenew}
                                            onChange={() => set({ autoRenew: !v.autoRenew })}
                                        />
                                    </div>
                                    {!v.autoRenew && (
                                        <div style={{ maxWidth: "12rem" }}>
                                            <Label>Warn me this many days before</Label>
                                            <Input
                                                aria-label="Warn me this many days before"
                                                onChange={(e) =>
                                                    set({ notifyDaysBefore: e.target.value })
                                                }
                                                type="number"
                                                value={v.notifyDaysBefore}
                                            />
                                        </div>
                                    )}
                                </>
                            )}
                        </>
                    )}
                    {v.billing === "once" && (
                        <>
                            <div data-field="cost">
                                <Label>What you paid (optional)</Label>
                                <Input
                                    aria-label="What you paid"
                                    error={errorAt("cost")}
                                    onChange={(e) => set({ cost: e.target.value })}
                                    placeholder="e.g. 30.00"
                                    type="number"
                                    value={v.cost}
                                />
                            </div>
                            <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                                A lifetime plan: it never expires, never warns, and is left out of
                                the monthly and yearly totals. Its card says Lifetime.
                            </p>
                        </>
                    )}
                    {v.billing === "free" && (
                        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                            Free: no cost, no renewal, no warnings.
                        </p>
                    )}
                    {v.billing === "none" && (
                        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                            SlickSync keeps it{willCheck ? " and checks it" : ""}, and leaves money
                            out of it.
                            {byService
                                ? ` The end date is still read from ${source || "the service"}.`
                                : ""}
                        </p>
                    )}
                    {(tracked || v.billing === "once") && (
                        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                            Amounts are in {currency}; change the currency at the top of the Vault.
                        </p>
                    )}
                </Fold>
            )}

            {!form.noMore && (
                <Fold
                    onToggle={() => setOpen((o) => ({ ...o, more: !o.more }))}
                    open={open.more}
                    summary="Optional"
                    title="More"
                >
                    {fields(form.more || [])}
                    <div>
                        <Label>Dashboard link</Label>
                        <Input
                            aria-label="Dashboard link"
                            onChange={(e) => set({ dashboardUrl: e.target.value })}
                            placeholder="Where you manage it, https://…"
                            value={v.dashboardUrl}
                        />
                        {addressLeftOut("dashboardUrl") && (
                            <span className="draft-hint">{ADDRESS_HINT}</span>
                        )}
                    </div>
                </Fold>
            )}

            {problem && !problem.at && (
                <p className="text-sm" role="alert" style={{ color: "var(--color-error)" }}>
                    {problem.text}
                </p>
            )}

            <div className="flex gap-3 pt-1">
                <button
                    className="flex-1 rounded-xl py-3 font-medium text-sm transition-colors"
                    onClick={cancel}
                    style={{ background: "var(--color-surface-hover)", color: "var(--color-text)" }}
                    type="button"
                >
                    Cancel
                </button>
                <Button
                    className="flex-1"
                    data-save-window=""
                    isLoading={saving}
                    onClick={submit}
                    variant="primary"
                >
                    {editing ? "Save changes" : willCheck ? "Add and test" : "Add"}
                </Button>
            </div>
        </div>
    );
}
