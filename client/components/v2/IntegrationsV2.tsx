"use client";

// Settings → Integrations in the v2 page design. Each outside service is one
// tile that says Working, Not working or Not set with one button (Add, Change
// or Fix). The button opens a window with the long "how to get a key" text and
// the same fields Classic shows, saved the same way. SlickSync's own API key
// sits in rows below, and the iPhone Shortcuts are folded until wanted.

import {
    ArrowPathIcon,
    ArrowTopRightOnSquareIcon,
    ClipboardDocumentIcon,
    EyeIcon,
    EyeSlashIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { type Dispatch, type ReactNode, type SetStateAction, useState } from "react";
import { BackupKeyField, PoolKeysField } from "@/components/settings/KeyFields";
import { LumiereDbField } from "@/components/settings/LumiereDbField";
import { ShortcutRecipes } from "@/components/settings/ShortcutRecipes";
import {
    ComboBox,
    Modal,
    ProviderKeyHealthBadge,
    ProviderKeyHealthUnchecked,
} from "@/components/ui";
import { ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import { PasteButton } from "@/components/ui/PasteButton";
import { toast } from "@/components/ui/Toast";
import { api, type SyncSettings } from "@/lib/api";
import type { PageArrange } from "@/lib/arrange";
import { invalidatePersonalFeatures } from "@/lib/hooks/usePersonalFeatures";
import { V2Rows, V2SetRow, V2Switch, V2Word } from "./SettingsV2";
import { V2Button } from "./V2Bits";
import { V2Tiles } from "./V2Detail";

type Sync = Partial<SyncSettings>;
type SaveOne = (key: keyof SyncSettings, value: unknown) => Promise<void>;
interface Option {
    label: string;
    value: string;
}

export const INTEGRATION_KEYS = ["keys", "api", "shortcuts"];

type Tone = "ok" | "off" | "warn" | "bad";
type KeyId =
    | "tmdb"
    | "omdb"
    | "mdblist"
    | "rpdb"
    | "ai"
    | "simkl"
    | "trakt"
    | "mal"
    | "lumiere"
    | "nuvio";
type Health = NonNullable<SyncSettings["keyHealth"]>[string] | undefined;

/** What a provider key says about itself, in one word and the button that fits. */
function judge(
    has: boolean,
    health: Health
): { tone: Tone; word: string; button: "Add" | "Change" | "Fix"; line?: string } {
    if (!has) {
        return { button: "Add", tone: "off", word: "Not set" };
    }
    if (!health) {
        return { button: "Change", tone: "off", word: "Not checked yet" };
    }
    const usage = health.usage
        ? `${health.usage.used.toLocaleString()}/${health.usage.limit.toLocaleString()} used today`
        : undefined;
    if (health.ok) {
        return { button: "Change", line: usage, tone: "ok", word: "Working" };
    }
    if (health.rateLimited) {
        return { button: "Change", line: usage, tone: "warn", word: "Limit reached" };
    }
    return {
        button: "Fix",
        line: health.message && health.message !== "OK" ? health.message : undefined,
        tone: "bad",
        word: "Not working",
    };
}

export interface IntegrationsProps {
    ai: {
        configured: boolean;
        apiKey: string;
        setApiKey: (v: string) => void;
        keyVisible: boolean;
        setKeyVisible: (v: boolean) => void;
        baseUrl: string;
        setBaseUrl: (v: string) => void;
        model: string;
        setModel: (v: string) => void;
        saving: boolean;
        checkStatus: "ok" | "error" | null;
        checkMessage: string | null;
        baseUrlOptions: Option[];
        modelOptions: Option[];
        loadingModels: boolean;
        liveCount: number;
        onBlur: () => void;
        onReveal: () => void;
        onRemove: () => void;
    };
    apiKey: {
        value: string | null;
        visible: boolean;
        setVisible: (v: boolean) => void;
        masked: string;
        hideSensitive: boolean;
        generating: boolean;
        onGenerate: () => void;
        onCopy: () => void;
    };
    arrange: PageArrange;
    checkingKeys: boolean;
    checkSingleKey: (provider: "tmdb" | "omdb" | "mdblist" | "rpdb", value?: string) => void;
    isPublic: boolean;
    nuvio: { discovering: boolean; onDetect: () => void };
    onCheckKeys: () => void;
    save: SaveOne;
    setSync: Dispatch<SetStateAction<Sync>>;
    shortcutsBase?: string | null;
    sync: Sync;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <fieldset>
            <legend className="mb-1.5 block font-medium text-default text-sm">{label}</legend>
            {children}
        </fieldset>
    );
}

const inputClass = "input-base w-full px-3 py-2 text-sm";

export function IntegrationsV2(p: IntegrationsProps) {
    const { arrange, sync, setSync, save, isPublic, ai, apiKey } = p;
    const [open, setOpen] = useState<KeyId | null>(null);
    // A field saves when it loses focus, so let go of it before the window goes.
    const close = () => {
        (document.activeElement as HTMLElement | null)?.blur?.();
        setOpen(null);
    };

    const text = (field: keyof SyncSettings, placeholder: string, after?: () => void) => (
        <input
            aria-label={placeholder}
            autoComplete="off"
            className={inputClass}
            onBlur={async () => {
                await save(field, sync[field]);
                after?.();
            }}
            onChange={(e) => setSync((prev) => ({ ...prev, [field]: e.target.value }))}
            placeholder={placeholder}
            spellCheck={false}
            type="text"
            value={(sync[field] as string | undefined) || ""}
        />
    );

    type Meta = "tmdb" | "omdb" | "mdblist" | "rpdb";
    const metaFields: Record<
        Meta,
        {
            key: keyof SyncSettings;
            backup: keyof SyncSettings;
            pool: keyof SyncSettings;
            label: string;
            howTo: string;
            after?: () => void;
        }
    > = {
        mdblist: {
            backup: "mdblistApiKeyBackup",
            howTo: "Lets you import an MDBList list into Lists. Get a free key at mdblist.com → Preferences → API Access. Leave blank to keep list import to TMDb lists only.",
            key: "mdblistApiKey",
            label: "MDBList API key",
            pool: "mdblistApiKeyPool",
        },
        omdb: {
            backup: "omdbApiKeyBackup",
            howTo: "Adds Rotten Tomatoes and Metacritic ratings. Get a free key at omdbapi.com/apikey.aspx. Paste just the key itself, not the test link OMDb’s confirmation email shows (the one starting “http://www.omdbapi.com/?i=…”). Leave blank to use the server’s own key, if one is set.",
            key: "omdbApiKey",
            label: "OMDb API key",
            pool: "omdbApiKeyPool",
        },
        rpdb: {
            after: () => invalidatePersonalFeatures(),
            backup: "rpdbApiKeyBackup",
            howTo: "Upgrades posters everywhere to rating-embedded art from RatingPosterDB, when Poster ratings (in Features) is also on. The free key works fine. Get one at ratingposterdb.com → API Key. Leave blank to keep today’s posters.",
            key: "rpdbApiKey",
            label: "RPDB API key",
            pool: "rpdbApiKeyPool",
        },
        tmdb: {
            backup: "tmdbApiKeyBackup",
            howTo: "Enables the cast and crew deep-dive: click any actor in a title’s details to see everything else they’re in. Get a free key at themoviedb.org → Settings → API. Leave blank to keep the feature off.",
            key: "tmdbApiKey",
            label: "TMDb API key",
            pool: "tmdbApiKeyPool",
        },
    };

    const metaModal = (id: Meta) => {
        const f = metaFields[id];
        const value = (sync[f.key] as string | undefined) || "";
        const health = sync.keyHealth?.[id];
        return (
            <div className="space-y-3">
                <p className="text-muted text-xs">{f.howTo}</p>
                {value && (
                    <div>
                        {health ? (
                            <ProviderKeyHealthBadge result={health} />
                        ) : (
                            <ProviderKeyHealthUnchecked />
                        )}
                    </div>
                )}
                <div className="relative">
                    <input
                        aria-label={f.label}
                        autoComplete="off"
                        className={inputClass}
                        onBlur={async () => {
                            await save(f.key, sync[f.key]);
                            f.after?.();
                            p.checkSingleKey(id, value);
                        }}
                        onChange={(e) => setSync((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        placeholder={f.label}
                        spellCheck={false}
                        type="text"
                        value={value}
                    />
                    <PasteButton value={value} />
                </div>
                <div>
                    <BackupKeyField
                        field={String(f.backup)}
                        onChange={(v) => setSync((prev) => ({ ...prev, [f.backup]: v }))}
                        onSave={() => save(f.backup, sync[f.backup])}
                        primaryFilled={!!value}
                        value={(sync[f.backup] as string | undefined) || ""}
                    />
                    <PoolKeysField
                        field={String(f.pool)}
                        keys={(sync[f.pool] as string[] | undefined) || []}
                        onSave={async (next) => {
                            setSync((prev) => ({ ...prev, [f.pool]: next }));
                            await api.updateSyncSettings({
                                [f.pool]: next,
                            } as Partial<SyncSettings>);
                        }}
                        primaryFilled={!!value}
                    />
                </div>
            </div>
        );
    };

    const aiModal = (
        <div className="space-y-3">
            <p className="text-muted text-xs">
                Powers natural-language Catalog building (Catalogs → “Describe a catalog”): describe
                what you want in plain English and get a real saved Catalog back. It works without a
                key too, using a built-in keyword reader; a key just helps it understand nuanced
                descriptions. Defaults to OpenAI, but any OpenAI-compatible address works
                (OpenRouter, Groq, a local proxy). The address and model need to match each other: a
                Gemini model name against OpenAI’s own address will fail.
            </p>
            <div className="flex min-h-[1.5rem] items-center gap-2">
                {ai.saving && <span className="text-subtle text-xs">Verifying…</span>}
                {!ai.saving && ai.configured && ai.checkStatus === "ok" && (
                    <span
                        className="rounded-full px-2 py-0.5 font-medium text-xs"
                        style={{
                            background: "var(--color-success-muted)",
                            color: "var(--color-success)",
                        }}
                    >
                        Verified
                    </span>
                )}
                {!ai.saving && ai.configured && ai.checkStatus === "error" && (
                    <span
                        className="rounded-full px-2 py-0.5 font-medium text-xs"
                        style={{
                            background: "var(--color-error-muted)",
                            color: "var(--color-error)",
                        }}
                        title={ai.checkMessage || undefined}
                    >
                        Check failed
                    </span>
                )}
                {!ai.saving && ai.configured && !ai.checkStatus && (
                    <span
                        className="rounded-full px-2 py-0.5 font-medium text-xs"
                        style={{
                            background: "var(--color-surface-border)",
                            color: "var(--color-text-muted)",
                        }}
                    >
                        Not yet verified
                    </span>
                )}
                <span className="flex-1" />
                {ai.configured && (
                    <button
                        className="inline-flex items-center gap-1 text-subtle text-xs transition-colors hover:text-error"
                        onClick={ai.onRemove}
                        title="Remove AI Services"
                        type="button"
                    >
                        <XMarkIcon className="h-4 w-4" />
                        Remove
                    </button>
                )}
            </div>
            {ai.checkStatus === "error" && ai.checkMessage && (
                <p className="text-xs" style={{ color: "var(--color-error)" }}>
                    {ai.checkMessage}
                </p>
            )}
            <div className="relative">
                <input
                    aria-label="AI Services API key"
                    autoComplete="off"
                    className="input-base w-full px-3 py-2 pr-10 text-sm"
                    onBlur={ai.onBlur}
                    onChange={(e) => ai.setApiKey(e.target.value)}
                    placeholder={
                        ai.configured ? "•••••••• (leave blank to keep current)" : "API key"
                    }
                    spellCheck={false}
                    type={ai.keyVisible ? "text" : "password"}
                    value={ai.apiKey}
                />
                <PasteButton right={ai.configured ? 40 : 8} value={ai.apiKey} />
                {ai.configured && (
                    <button
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 transition-colors hover:bg-surface-hover"
                        onClick={() => {
                            if (!ai.keyVisible) {
                                ai.onReveal();
                            }
                            ai.setKeyVisible(!ai.keyVisible);
                        }}
                        onMouseDown={(e) => e.preventDefault()}
                        style={{ color: "var(--color-text-muted)" }}
                        tabIndex={-1}
                        title={ai.keyVisible ? "Hide key" : "Show key"}
                        type="button"
                    >
                        {ai.keyVisible ? (
                            <EyeSlashIcon className="h-4 w-4" />
                        ) : (
                            <EyeIcon className="h-4 w-4" />
                        )}
                    </button>
                )}
            </div>
            <div className="grid grid-cols-1 gap-2">
                <ComboBox
                    onBlur={ai.onBlur}
                    onChange={ai.setBaseUrl}
                    options={ai.baseUrlOptions}
                    placeholder="API base URL (optional, default OpenAI)"
                    value={ai.baseUrl}
                />
                <ComboBox
                    onBlur={ai.onBlur}
                    onChange={ai.setModel}
                    options={ai.modelOptions}
                    placeholder="Model (optional, default gpt-5.2-mini)"
                    value={ai.model}
                />
            </div>
            <p className="text-[11px] text-subtle">
                {ai.loadingModels
                    ? "Loading current models from the provider…"
                    : ai.liveCount > 0
                      ? `${ai.liveCount} models loaded live from the provider.`
                      : "Showing common suggestions. Enter a key to load the provider’s actual current model list."}
            </p>
        </div>
    );

    const link = (href: string) => (
        <a
            className="text-primary hover:underline"
            href={href}
            rel="noopener noreferrer"
            target="_blank"
        >
            {href.replace(/^https?:\/\//, "")}
        </a>
    );

    const modals: Record<KeyId, { title: string; body: ReactNode }> = {
        ai: { body: aiModal, title: "AI services" },
        lumiere: {
            body: (
                <LumiereDbField
                    onChange={(v) => setSync((prev) => ({ ...prev, lumiereDbUrl: v }))}
                    onSave={(v) => save("lumiereDbUrl", v)}
                    value={sync.lumiereDbUrl || ""}
                />
            ),
            title: "LumiereDB",
        },
        mal: {
            body: (
                <div className="space-y-3">
                    <p className="text-muted text-xs">
                        Lets you import a public MyAnimeList anime list by pasting its address into
                        Catalogs → Import. Get one free at{" "}
                        {link("https://myanimelist.net/apiconfig/create")} → any name, App Type
                        “other”, any redirect address → paste the <strong>Client ID</strong> here.
                        This reads public lists only and does not connect your MAL account. AniList
                        lists need no key at all.
                    </p>
                    {text("malClientId", "MyAnimeList Client ID")}
                </div>
            ),
            title: "MyAnimeList Client ID",
        },
        mdblist: { body: metaModal("mdblist"), title: "MDBList API key" },
        nuvio: {
            body: (
                <div className="space-y-3">
                    <p className="text-muted text-xs">
                        Point Nuvio at your own{" "}
                        <a
                            className="text-primary hover:underline"
                            href="https://github.com/NuvioMedia/self-host"
                            rel="noopener noreferrer"
                            target="_blank"
                        >
                            self-hosted backend
                        </a>{" "}
                        instead of the official one. Enter the Backend URL from your deployment (for
                        example https://backend.example.com) and press Detect: it reads that
                        server’s own <code>/.well-known/nuvio</code> to fill in the key for you.
                        Leave blank to use api.nuvio.tv.
                    </p>
                    <Field label="Nuvio backend URL">
                        <div className="flex gap-2">
                            <input
                                aria-label="Nuvio backend URL"
                                autoComplete="off"
                                className="input-base min-w-0 flex-1 px-3 py-2 text-sm"
                                onBlur={() => save("nuvioServerUrl", sync.nuvioServerUrl)}
                                onChange={(e) =>
                                    setSync((prev) => ({ ...prev, nuvioServerUrl: e.target.value }))
                                }
                                placeholder="https://backend.example.com"
                                spellCheck={false}
                                type="text"
                                value={sync.nuvioServerUrl || ""}
                            />
                            <V2Button disabled={p.nuvio.discovering} onClick={p.nuvio.onDetect}>
                                {p.nuvio.discovering ? "Detecting…" : "Detect"}
                            </V2Button>
                        </div>
                    </Field>
                    <input
                        aria-label="Nuvio anon key"
                        autoComplete="off"
                        className={inputClass}
                        onBlur={() => save("nuvioAnonKey", sync.nuvioAnonKey)}
                        onChange={(e) =>
                            setSync((prev) => ({ ...prev, nuvioAnonKey: e.target.value }))
                        }
                        placeholder="Anon key (filled in by Detect, or paste it from ./nuvio credentials)"
                        spellCheck={false}
                        type="text"
                        value={sync.nuvioAnonKey || ""}
                    />
                    <p className="text-subtle text-xs">
                        Both fields are needed for the override to apply. A URL on its own is
                        ignored rather than half-applied.
                    </p>
                </div>
            ),
            title: "Nuvio backend",
        },
        omdb: { body: metaModal("omdb"), title: "OMDb API key" },
        rpdb: { body: metaModal("rpdb"), title: "RPDB API key" },
        simkl: {
            body: (
                <div className="space-y-3">
                    <p className="text-muted text-xs">
                        Lets you link a person’s SIMKL account for watch-history sync. Get one free:
                        sign in at {link("https://simkl.com/settings/developer")} → under “List of
                        your apps”, click <strong>+ Add a New App</strong> → give it any name and
                        redirect address (SlickSync’s SIMKL sign-in uses a PIN, so the redirect is
                        never used; any placeholder like https://slicksync.local works) → paste the{" "}
                        <strong>Client ID</strong> it shows here. The Client Secret isn’t needed.
                        Leave blank to use the server’s own, if one is set.
                    </p>
                    {text("simklClientId", "SIMKL Client ID")}
                </div>
            ),
            title: "SIMKL Client ID",
        },
        tmdb: { body: metaModal("tmdb"), title: "TMDb API key" },
        trakt: {
            body: (
                <div className="space-y-3">
                    <p className="text-muted text-xs">
                        Lets you import a public Trakt list by pasting its address into Catalogs →
                        Import. Get one free at {link("https://trakt.tv/oauth/applications/new")} →
                        any name, any redirect address → paste the <strong>Client ID</strong> here.
                        This reads public lists only; it does not connect a Trakt account, and it
                        does not use up the one connected-app slot a free Trakt account gets.
                    </p>
                    {text("traktClientId", "Trakt Client ID")}
                </div>
            ),
            title: "Trakt Client ID",
        },
    };

    // The tiles, in the order they show.
    interface KeyTile {
        also: string;
        button: "Add" | "Change" | "Fix";
        id: KeyId;
        line: string;
        title: string;
        tone: Tone;
        word: string;
    }
    const meta = (id: Meta, title: string, also: string, line: string): KeyTile => {
        const j = judge(!!sync[metaFields[id].key], sync.keyHealth?.[id]);
        return {
            also,
            button: j.button,
            id,
            line: j.line ? `${line} · ${j.line}` : line,
            title,
            tone: j.tone,
            word: j.word,
        };
    };
    const simple = (
        id: KeyId,
        title: string,
        also: string,
        line: string,
        has: boolean
    ): KeyTile => ({
        also,
        button: has ? "Change" : "Add",
        id,
        line,
        title,
        tone: has ? "ok" : "off",
        word: has ? "Set" : "Not set",
    });
    const aiJudge = ai.configured
        ? ai.checkStatus === "ok"
            ? { button: "Change" as const, tone: "ok" as Tone, word: "Working" }
            : ai.checkStatus === "error"
              ? { button: "Fix" as const, tone: "bad" as Tone, word: "Not working" }
              : { button: "Change" as const, tone: "off" as Tone, word: "Not checked yet" }
        : { button: "Add" as const, tone: "off" as Tone, word: "Not set" };
    const nuvioHas = !!sync.nuvioServerUrl?.trim() && !!sync.nuvioAnonKey?.trim();
    const nuvioHalf = !nuvioHas && (!!sync.nuvioServerUrl?.trim() || !!sync.nuvioAnonKey?.trim());
    const tiles: KeyTile[] = [
        meta("tmdb", "TMDb", "TMDb API key", "Cast and crew, and everything else someone is in"),
        meta("omdb", "OMDb", "OMDb API key", "Rotten Tomatoes and Metacritic scores"),
        meta("mdblist", "MDBList", "MDBList API key", "Import MDBList lists"),
        meta("rpdb", "RPDB", "RPDB API key", "Posters with ratings on them"),
        {
            also: "AI Services",
            id: "ai",
            line: "Describe a catalog in your own words",
            title: "AI services",
            ...aiJudge,
        },
        simple(
            "simkl",
            "SIMKL",
            "SIMKL Client ID",
            "Link people’s SIMKL accounts",
            !!sync.simklClientId?.trim()
        ),
        simple(
            "trakt",
            "Trakt",
            "Trakt Client ID",
            "Import public Trakt lists",
            !!sync.traktClientId?.trim()
        ),
        simple(
            "mal",
            "MyAnimeList",
            "MyAnimeList Client ID",
            "Import MyAnimeList lists",
            !!sync.malClientId?.trim()
        ),
        ...(isPublic
            ? []
            : [
                  simple(
                      "lumiere",
                      "LumiereDB",
                      "LumiereDB address",
                      "Your own copy of IMDb’s data",
                      !!sync.lumiereDbUrl?.trim()
                  ),
              ]),
        nuvioHalf
            ? {
                  also: "Nuvio backend URL",
                  button: "Fix" as const,
                  id: "nuvio" as const,
                  line: "Your own Nuvio server. Both fields are needed.",
                  title: "Nuvio backend",
                  tone: "warn" as Tone,
                  word: "Incomplete",
              }
            : simple(
                  "nuvio",
                  "Nuvio backend",
                  "Nuvio backend URL",
                  "Your own Nuvio server",
                  nuvioHas
              ),
    ];
    const working = tiles.filter((x) => x.word === "Working" || x.word === "Set").length;
    const bad = tiles.filter((x) => x.tone === "bad" || x.tone === "warn").length;
    const notSet = tiles.filter((x) => x.word === "Not set").length;
    const summary = [
        working && `${working} working`,
        bad && `${bad} not working`,
        notSet && `${notSet} not set`,
    ]
        .filter(Boolean)
        .join(" · ");

    const hasPool = (
        ["tmdbApiKeyPool", "omdbApiKeyPool", "mdblistApiKeyPool", "rpdbApiKeyPool"] as const
    ).some((f) => (sync[f] || []).length > 0);
    // A switch that saves at once, and puts itself back if the save fails.
    const flag =
        (
            field: "keyPoolQuotaWeighting" | "quotaAutopilot" | "keyPoolAutoRetire",
            on: [string, string?],
            off: [string, string?]
        ) =>
        async (v: boolean) => {
            setSync((prev) => ({ ...prev, [field]: v }));
            try {
                await api.updateSyncSettings({ [field]: v } as Partial<SyncSettings>);
                const [title, line] = v ? on : off;
                toast.success(title, { line });
            } catch {
                toast.error("Could not save that setting");
                setSync((prev) => ({ ...prev, [field]: !v }));
            }
        };

    const sections: Record<string, ReactNode> = {
        api: (
            <ArrangeSection
                arrange={arrange}
                id="api"
                key="api"
                noun="section"
                title="SlickSync’s own API"
            >
                <V2Rows>
                    <V2SetRow
                        below={
                            <p className="text-muted text-xs">
                                Use this key to sign API requests. Keep it secret.
                            </p>
                        }
                        control={
                            <>
                                <button
                                    aria-label={apiKey.visible ? "Hide the key" : "Show the key"}
                                    className="arrange-icon"
                                    onClick={() => apiKey.setVisible(!apiKey.visible)}
                                    title={apiKey.visible ? "Hide" : "Show"}
                                    type="button"
                                >
                                    {apiKey.visible ? (
                                        <EyeSlashIcon className="h-4 w-4" />
                                    ) : (
                                        <EyeIcon className="h-4 w-4" />
                                    )}
                                </button>
                                <V2Button
                                    disabled={!apiKey.value}
                                    icon={<ClipboardDocumentIcon className="h-4 w-4" />}
                                    onClick={apiKey.onCopy}
                                >
                                    Copy
                                </V2Button>
                                <V2Button
                                    disabled={apiKey.generating}
                                    icon={
                                        <ArrowPathIcon
                                            className={`w-4 h-4${apiKey.generating ? "animate-spin" : ""}`}
                                        />
                                    }
                                    onClick={apiKey.onGenerate}
                                >
                                    {apiKey.value ? "Rotate" : "Generate"}
                                </V2Button>
                            </>
                        }
                        line={
                            <code className="break-all font-mono">
                                {apiKey.visible
                                    ? apiKey.value
                                    : apiKey.hideSensitive
                                      ? "••••••••••••••••"
                                      : apiKey.masked}
                            </code>
                        }
                        title="Your API key"
                    />
                    <V2SetRow
                        also="Interactive API docs"
                        control={
                            <a
                                className="v2-btn"
                                href="/api/docs"
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                Open
                                <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                            </a>
                        }
                        line="Try every call in the browser"
                        title="API docs"
                    />
                </V2Rows>
                <p className="mt-3 text-muted text-xs">
                    Looking for the scrobble-in key or the Public Stats Page switch? Those belong to
                    each person: sign in at{" "}
                    <a className="text-primary hover:underline" href="/login?mode=user">
                        /login?mode=user
                    </a>{" "}
                    with that person’s own Stremio or Nuvio sign-in and open their Settings page.
                    The key above won’t work for either.
                </p>
            </ArrangeSection>
        ),
        keys: (
            <ArrangeSection
                arrange={arrange}
                id="keys"
                key="keys"
                meta={summary}
                noun="section"
                title="Keys"
            >
                <p className="mb-3 text-[12.5px] text-muted">
                    Optional keys for outside services. Yours come first; the server’s own (if it
                    has one) is the fallback.
                </p>
                <V2Tiles wide={2}>
                    {tiles.map((t) => (
                        <div
                            className="v2-tool"
                            data-setting={t.title}
                            data-setting-also={t.also}
                            id={t.id === "ai" ? "provider-key-ai" : `provider-key-${t.id}`}
                            key={t.id}
                            style={{ alignItems: "center" }}
                        >
                            <span className="min-w-0 flex-1">
                                <p className="font-semibold text-[14.5px] text-default">
                                    {t.title}
                                </p>
                                <p className="mt-0.5 text-[12.5px] text-muted">{t.line}</p>
                            </span>
                            <V2Word tone={t.tone}>{t.word}</V2Word>
                            <V2Button
                                label={`${t.button} ${t.title}`}
                                onClick={() => setOpen(t.id)}
                                primary={t.button === "Fix"}
                            >
                                {t.button}
                            </V2Button>
                        </div>
                    ))}
                </V2Tiles>
                <div className="mt-3">
                    <V2Button
                        disabled={p.checkingKeys}
                        icon={
                            <ArrowPathIcon
                                className={`w-4 h-4${p.checkingKeys ? "animate-spin" : ""}`}
                            />
                        }
                        onClick={p.onCheckKeys}
                    >
                        {p.checkingKeys ? "Checking…" : "Check all keys"}
                    </V2Button>
                </div>
                {hasPool && (
                    <div className="mt-4">
                        <V2Rows>
                            <V2SetRow
                                control={
                                    <V2Switch
                                        label="Toggle quota-aware pool weighting"
                                        on={sync.keyPoolQuotaWeighting === true}
                                        onChange={flag(
                                            "keyPoolQuotaWeighting",
                                            [
                                                "Pool favors the fullest key",
                                                "Requests go to the key with the most quota left.",
                                            ],
                                            [
                                                "Pool takes strict turns",
                                                "Each key gets its turn in order.",
                                            ]
                                        )}
                                    />
                                }
                                line="Send requests to the pool key with the most allowance left instead of taking strict turns. Applies where usage is reported (MDBList today)."
                                title="Spread by remaining quota"
                            />
                            <V2SetRow
                                control={
                                    <V2Switch
                                        label="Toggle quota autopilot"
                                        on={sync.quotaAutopilot === true}
                                        onChange={flag(
                                            "quotaAutopilot",
                                            [
                                                "Background lookups ease off",
                                                "They stand down near the daily cap.",
                                            ],
                                            ["Background lookups always run"]
                                        )}
                                    />
                                }
                                line="Once today’s OMDb use passes 90%, background work (decorating notifications) stops fetching ratings until the midnight-UTC reset. Titles you open always fetch."
                                title="Pause background lookups near the cap"
                            />
                            <V2SetRow
                                control={
                                    <V2Switch
                                        label="Toggle auto-retire for failing pool keys"
                                        on={sync.keyPoolAutoRetire === true}
                                        onChange={flag(
                                            "keyPoolAutoRetire",
                                            [
                                                "Dead pool keys retire themselves",
                                                "A key that stays dead for 3 days is dropped.",
                                            ],
                                            [
                                                "Pool keys stay until removed",
                                                "Only you can remove them now.",
                                            ]
                                        )}
                                    />
                                }
                                line="A pool key that has failed for 3 straight days is removed from the pool, with a notification naming it. Your main and backup keys are never touched."
                                title="Auto-retire failing pool keys"
                            />
                        </V2Rows>
                    </div>
                )}
            </ArrangeSection>
        ),
        shortcuts: (
            <ArrangeSection
                arrange={arrange}
                id="shortcuts"
                key="shortcuts"
                meta="3"
                noun="section"
                title="iPhone Shortcuts"
            >
                <ShortcutRecipes apiKey={apiKey.value} bare baseUrl={p.shortcutsBase} />
            </ArrangeSection>
        ),
    };

    const labels: Record<string, string> = {
        api: "SlickSync’s own API",
        keys: "Keys",
        shortcuts: "iPhone Shortcuts",
    };
    const m = open ? modals[open] : null;
    return (
        <>
            {arrange.shown.map((k) => sections[k] ?? null)}
            <HiddenTray arrange={arrange} labelOf={(k) => labels[k] ?? k} />
            <Modal isOpen={!!m} onClose={close} size="md" title={m?.title}>
                {m?.body}
                <div className="mt-4 flex justify-end">
                    <V2Button onClick={close} primary>
                        Done
                    </V2Button>
                </div>
            </Modal>
        </>
    );
}
