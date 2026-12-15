// What each kind of Vault entry is and what it asks for.
//
// Adding to the Vault starts with picking a kind; the form then shows only
// what that kind has (a login asks for a username and a password, a note
// only for the note). Some kinds come in more than one form: an IPTV login
// or a playlist address, an AIOStreams configuration or an app sign-in.
// Everything here is plain data and pure functions, so the form
// (components/vault/VaultEntryForm) only draws it, and editing an entry
// reads the same definitions back.
//
// How a kind is stored (server/routes/vault.js keeps one row per entry):
//   secret           the key, password, playlist address or note (encrypted)
//   provider         the username a check signs in with (Stremio, Nuvio,
//                    Jellyfin, IPTV, AIOStreams app), or the service's name
//   testType         which check runs ('manual' = none)
//   testConfig       everything else that is not secret: address, host and
//                    port, UUID, the form picked, a login's username

import type { VaultCategory, VaultEntry, VaultTestType } from "@/lib/api";

export type Billing = "none" | "monthly" | "yearly" | "once" | "free";

export interface VaultFormValues {
    aiBaseUrl: string;
    aiModel: string;
    autoRenew: boolean;
    billing: Billing;
    /** Something else → a key: how it is checked. */
    check: VaultTestType;
    checkHost: string;
    checkPort: string;
    checkUrl: string;
    cost: string;
    dashboardUrl: string;
    dataCap: string;
    expiresAt: string;
    /** Which form of the kind ('' when the kind has only one). */
    form: string;
    host: string;
    kind: VaultCategory;
    name: string;
    notifyDaysBefore: string;
    port: string;
    secret: string;
    /** Something else → a key: what the key is called. */
    secretLabel: string;
    /** The service picked (debrid, metadata) or typed (VPN, a login's website). */
    service: string;
    /** Typed when the picked service is "Another one". */
    serviceName: string;
    ssl: boolean;
    /** Indexer address, IPTV / Jellyfin server, AIOStreams instance or app server. */
    url: string;
    username: string;
    uuid: string;
}

export const EMPTY_VALUES: VaultFormValues = {
    aiBaseUrl: "",
    aiModel: "",
    autoRenew: false,
    billing: "none",
    check: "manual",
    checkHost: "",
    checkPort: "",
    checkUrl: "",
    cost: "",
    dashboardUrl: "",
    dataCap: "",
    expiresAt: "",
    form: "",
    host: "",
    kind: "custom",
    name: "",
    notifyDaysBefore: "3",
    port: "",
    secret: "",
    secretLabel: "",
    service: "",
    serviceName: "",
    ssl: true,
    url: "",
    username: "",
    uuid: "",
};

export type FieldKey =
    | "service"
    | "serviceName"
    | "secret"
    | "username"
    | "url"
    | "host"
    | "port"
    | "ssl"
    | "dataCap"
    | "uuid"
    | "secretLabel"
    | "aiBaseUrl"
    | "aiModel";

export interface FieldDef {
    /** Sits beside the next field on wide screens. */
    half?: boolean;
    hint?: string;
    key: FieldKey;
    label: string | ((v: VaultFormValues) => string);
    options?: string[];
    placeholder?: string;
    required?: boolean;
    type: "text" | "secret" | "pick" | "switch" | "note";
    /** Shown only when this says so (a "which service?" box under "Another one"). */
    when?: (v: VaultFormValues) => boolean;
}

export interface FormDef {
    /** The end date is read from the service, so there is none to type. */
    autoDate?: (v: VaultFormValues) => boolean;
    /** How SlickSync checks it, ending the sentence "SlickSync checks this ...". Null: it cannot. */
    check: (v: VaultFormValues) => string | null;
    fields: FieldDef[];
    id: string;
    intro?: string;
    /** Optional extras, under More. */
    more?: FieldDef[];
    noBilling?: boolean;
    noMore?: boolean;
    /** Said instead, when there is no check. */
    none?: string;
    /** The person picks the check (Something else → a key). */
    pickCheck?: boolean;
    /** Its name on the switch at the top, when the kind has more than one form. */
    tab?: string;
}

export interface KindDef {
    emoji?: string;
    forms: FormDef[];
    id: VaultCategory;
    line: string;
    /** A file under /logos, for the services that have a mark of their own. */
    logo?: string;
    title: string;
    /** Takes the whole last row of the tiles. */
    wide?: boolean;
}

const OTHER = "Another one";
const NOTHING_TO_CHECK = "SlickSync keeps this one. It has nothing to check it against.";
const VPN_NONE =
    "SlickSync keeps this and reminds you before it runs out. A VPN cannot be checked from here.";

/** Debrid services SlickSync can ask directly, and the check each uses. */
export const DEBRID_CHECKS: Record<string, VaultTestType> = {
    AllDebrid: "alldebrid",
    "Debrid-Link": "debrid_link",
    Premiumize: "premiumize",
    "Real-Debrid": "real_debrid",
    TorBox: "torbox",
};
/** Metadata services SlickSync can ask directly. */
export const METADATA_CHECKS: Record<string, VaultTestType> = {
    MDBList: "mdblist_key",
    OMDb: "omdb_key",
    RPDB: "rpdb_key",
    TMDb: "tmdb_key",
};
const METADATA_SERVICES = [
    "TMDb",
    "OMDb",
    "MDBList",
    "RPDB",
    "Trakt",
    "SIMKL",
    "MyAnimeList",
    OTHER,
];
const CLIENT_ID_SERVICES = /^(Trakt|SIMKL|MyAnimeList)$/;

/** Checks that read the end date from the service, and what to call that service. */
export const AUTO_DATE_SOURCES: Partial<Record<VaultTestType, string>> = {
    alldebrid: "AllDebrid",
    debrid_link: "Debrid-Link",
    m3u_playlist: "the playlist’s server",
    premiumize: "Premiumize",
    real_debrid: "Real-Debrid",
    torbox: "TorBox",
    xtream_auth: "the IPTV server",
};

const otherName = (v: VaultFormValues) => v.service === OTHER;

export const KINDS: KindDef[] = [
    {
        emoji: "⚡",
        forms: [
            {
                autoDate: (v) => !!DEBRID_CHECKS[v.service],
                check: (v) =>
                    DEBRID_CHECKS[v.service]
                        ? `by asking ${v.service}. It also reads the day your plan ends, so there is no date to type.`
                        : null,
                fields: [
                    {
                        key: "service",
                        label: "Service",
                        options: [...Object.keys(DEBRID_CHECKS), OTHER],
                        required: true,
                        type: "pick",
                    },
                    {
                        key: "serviceName",
                        label: "Which service",
                        placeholder: "Its name",
                        type: "text",
                        when: otherName,
                    },
                    {
                        key: "secret",
                        label: "API key",
                        placeholder: "Paste the API key",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "",
                none: "SlickSync keeps this key. It has no check for a service it does not know.",
            },
        ],
        id: "debrid",
        line: "Real-Debrid, TorBox, AllDebrid…",
        title: "Debrid service",
    },
    {
        emoji: "🗂️",
        forms: [
            {
                check: () =>
                    "by asking the indexer: it has to answer and accept the key. When the indexer reports it, you also see how many API calls you have used today.",
                fields: [
                    {
                        key: "url",
                        label: "Indexer address",
                        placeholder: "https://indexer.example.com",
                        required: true,
                        type: "text",
                    },
                    {
                        key: "secret",
                        label: "API key",
                        placeholder: "Indexer API key",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "",
            },
        ],
        id: "usenet_indexer",
        line: "Where NZBs are found",
        title: "Usenet indexer",
    },
    {
        emoji: "📡",
        forms: [
            {
                check: () => "by signing in to the news server with this username and password.",
                fields: [
                    {
                        half: true,
                        key: "host",
                        label: "Host",
                        placeholder: "news.example.com",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "port",
                        label: "Port",
                        placeholder: "563",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "username",
                        label: "Username",
                        placeholder: "Account username",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "secret",
                        label: "Password",
                        placeholder: "Account password",
                        required: true,
                        type: "secret",
                    },
                    { key: "ssl", label: "Use SSL", type: "switch" },
                ],
                id: "",
                more: [
                    {
                        key: "dataCap",
                        label: "Data cap in GB",
                        placeholder: "Leave blank for no cap",
                        type: "text",
                    },
                ],
            },
        ],
        id: "usenet_provider",
        line: "Where downloads come from",
        title: "Usenet provider",
    },
    {
        emoji: "📺",
        forms: [
            {
                autoDate: () => true,
                check: () =>
                    "by signing in to the server. It also reads the day the login runs out, so there is no date to type.",
                fields: [
                    {
                        key: "url",
                        label: "Server address",
                        placeholder: "http://iptv.example.com:8080",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "username",
                        label: "Username",
                        placeholder: "Your IPTV username",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "secret",
                        label: "Password",
                        placeholder: "Your IPTV password",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "login",
                tab: "A login",
            },
            {
                autoDate: () => true,
                check: () =>
                    "by loading the playlist and making sure it lists channels. When the address carries a login, it also reads the day it runs out.",
                fields: [
                    {
                        hint: "Kept hidden like a password, because a playlist address usually has the login inside it.",
                        key: "secret",
                        label: "Playlist address",
                        placeholder: "An M3U address",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "playlist",
                tab: "A playlist address",
            },
        ],
        id: "iptv",
        line: "A login, or a playlist address",
        title: "IPTV / Live TV",
    },
    {
        forms: [
            {
                check: () => "by signing in to Stremio.",
                fields: [
                    {
                        key: "username",
                        label: "Email",
                        placeholder: "you@example.com",
                        required: true,
                        type: "text",
                    },
                    {
                        key: "secret",
                        label: "Password",
                        placeholder: "Account password",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "",
            },
        ],
        id: "stremio",
        line: "An account’s email and password",
        logo: "stremio",
        title: "Stremio sign-in",
    },
    {
        forms: [
            {
                check: () => "by signing in to Nuvio.",
                fields: [
                    {
                        key: "username",
                        label: "Email",
                        placeholder: "you@example.com",
                        required: true,
                        type: "text",
                    },
                    {
                        key: "secret",
                        label: "Password",
                        placeholder: "Account password",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "",
            },
        ],
        id: "nuvio",
        line: "An account’s email and password",
        logo: "nuvio",
        title: "Nuvio sign-in",
    },
    {
        forms: [
            {
                check: () => "by signing in to the server.",
                fields: [
                    {
                        key: "url",
                        label: "Server address",
                        placeholder: "https://jellyfin.example.com",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "username",
                        label: "Username",
                        placeholder: "Your Jellyfin username",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "secret",
                        label: "Password",
                        placeholder: "Your Jellyfin password",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "",
            },
        ],
        id: "jellyfin",
        line: "A server, a username and a password",
        logo: "jellyfin",
        title: "Jellyfin sign-in",
    },
    {
        forms: [
            {
                check: (v) =>
                    v.url.trim() && v.uuid.trim()
                        ? "by opening the configuration with it, the same way it already reads people’s AIOStreams setups."
                        : null,
                fields: [
                    {
                        key: "url",
                        label: "Instance address",
                        placeholder: "https://aiostreams.example.com",
                        required: true,
                        type: "text",
                    },
                    {
                        key: "uuid",
                        label: "UUID",
                        placeholder: "00000000-0000-4000-8000-000000000000",
                        required: true,
                        type: "text",
                    },
                    {
                        key: "secret",
                        label: "Password",
                        placeholder: "The configuration password",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "config",
                intro: "The UUID and password you use on AIOStreams’ own Configure page. This is the setup itself: the addons, services and filters.",
                none: "Add the instance address and the UUID, and SlickSync can check the password opens the configuration.",
                tab: "A configuration",
            },
            {
                check: () => "by signing in the way the app does.",
                fields: [
                    {
                        key: "url",
                        label: "Server address",
                        placeholder: "https://aiostreams.example.com/jellyfin",
                        required: true,
                        type: "text",
                    },
                    {
                        key: "username",
                        label: "Username",
                        placeholder: "The UUID, or UUID/name for a household member",
                        required: true,
                        type: "text",
                    },
                    {
                        key: "secret",
                        label: "Password",
                        placeholder: "The configuration password, or password/PIN",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "app",
                intro: "What you type into the AIOStreams app on a phone, computer or TV to sign in.",
                tab: "An app sign-in",
            },
        ],
        id: "aiostreams",
        line: "A configuration, or an app sign-in",
        logo: "aiostreams",
        title: "AIOStreams",
    },
    {
        emoji: "🎬",
        forms: [
            {
                check: (v) =>
                    METADATA_CHECKS[v.service]
                        ? `by asking ${v.service} whether it accepts the key.`
                        : null,
                fields: [
                    {
                        key: "service",
                        label: "Service",
                        options: METADATA_SERVICES,
                        required: true,
                        type: "pick",
                    },
                    {
                        key: "serviceName",
                        label: "Which service",
                        placeholder: "Its name",
                        type: "text",
                        when: otherName,
                    },
                    {
                        key: "secret",
                        label: (v) =>
                            CLIENT_ID_SERVICES.test(v.service) ? "Client ID" : "API key",
                        placeholder: "Paste it",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "",
                none: NOTHING_TO_CHECK,
            },
        ],
        id: "metadata",
        line: "TMDb, OMDb, MDBList, RPDB, Trakt, SIMKL…",
        title: "Metadata or tracker",
    },
    {
        emoji: "✨",
        forms: [
            {
                check: () => "by asking the service whether it accepts the key.",
                fields: [
                    {
                        key: "secret",
                        label: "API key",
                        placeholder: "Paste the API key",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "",
                more: [
                    {
                        key: "aiBaseUrl",
                        label: "API address",
                        placeholder: "Leave blank for OpenAI’s own",
                        type: "text",
                    },
                    {
                        key: "aiModel",
                        label: "Model",
                        placeholder: "Leave blank for a small, fast one",
                        type: "text",
                    },
                ],
            },
        ],
        id: "ai",
        line: "A key for an AI model",
        title: "AI service",
    },
    {
        emoji: "🛡️",
        forms: [
            {
                check: () => null,
                fields: [
                    {
                        key: "service",
                        label: "Service",
                        placeholder: "Your VPN’s name",
                        type: "text",
                    },
                    {
                        half: true,
                        key: "username",
                        label: "Username",
                        placeholder: "VPN username",
                        required: true,
                        type: "text",
                    },
                    {
                        half: true,
                        key: "secret",
                        label: "Password",
                        placeholder: "VPN password",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "login",
                none: VPN_NONE,
                tab: "Username and password",
            },
            {
                check: () => null,
                fields: [
                    {
                        key: "service",
                        label: "Service",
                        placeholder: "Your VPN’s name",
                        type: "text",
                    },
                    {
                        key: "secret",
                        label: "Account number or key",
                        placeholder: "Paste it",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "account",
                none: VPN_NONE,
                tab: "Account number or key",
            },
        ],
        id: "vpn",
        line: "A VPN subscription",
        title: "VPN",
    },
    {
        emoji: "📝",
        forms: [
            {
                check: () => null,
                fields: [
                    {
                        hint: "Kept hidden like a password until you press Reveal.",
                        key: "secret",
                        label: "Note",
                        placeholder:
                            "A recovery code, a PIN, the answer to a security question, a Wi-Fi password, an address… anything.",
                        required: true,
                        type: "note",
                    },
                ],
                id: "",
                noBilling: true,
                noMore: true,
                none: "A note is only kept. Nothing to check, no dates, no billing.",
            },
        ],
        id: "note",
        line: "Anything you want kept safe",
        title: "A note",
    },
    {
        emoji: "➕",
        forms: [
            {
                check: () => null,
                fields: [
                    {
                        key: "secretLabel",
                        label: "What it is called",
                        placeholder: "API key",
                        type: "text",
                    },
                    {
                        key: "secret",
                        label: "The key",
                        placeholder: "Paste the key or token",
                        required: true,
                        type: "secret",
                    },
                ],
                id: "key",
                pickCheck: true,
                tab: "A key or token",
            },
            {
                check: () => null,
                fields: [
                    {
                        key: "service",
                        label: "Website or service",
                        placeholder: "Where this login is for",
                        type: "text",
                    },
                    { key: "username", label: "Username or email", required: true, type: "text" },
                    { key: "secret", label: "Password", required: true, type: "secret" },
                ],
                id: "login",
                none: "SlickSync keeps this login. There is nothing to check it against.",
                tab: "A login",
            },
        ],
        id: "custom",
        line: "Any other key, token or login",
        title: "Something else",
        wide: true,
    },
];

export const kindOf = (id: VaultCategory): KindDef =>
    KINDS.find((k) => k.id === id) ?? KINDS.at(-1) ?? KINDS[0];
export const formOf = (v: Pick<VaultFormValues, "kind" | "form">): FormDef => {
    const kind = kindOf(v.kind);
    return kind.forms.find((f) => f.id === v.form) || kind.forms[0];
};

/** The values a kind starts with when its tile is picked. */
export function startValues(kind: VaultCategory, form?: string): VaultFormValues {
    const k = kindOf(kind);
    const f = k.forms.find((x) => x.id === form) || k.forms[0];
    const pick = f.fields.find((x) => x.type === "pick");
    return { ...EMPTY_VALUES, form: f.id, kind, service: pick?.options?.[0] ?? "" };
}

/** The check a saved entry runs. */
export function testTypeOf(v: VaultFormValues): VaultTestType {
    switch (v.kind) {
        case "debrid":
            return DEBRID_CHECKS[v.service] || "manual";
        case "usenet_indexer":
            return "newznab_caps";
        case "usenet_provider":
            return "nntp_auth";
        case "iptv":
            return v.form === "playlist" ? "m3u_playlist" : "xtream_auth";
        case "stremio":
            return "stremio_auth";
        case "nuvio":
            return "nuvio_auth";
        case "jellyfin":
            return "jellyfin_auth";
        case "aiostreams":
            return v.form === "app"
                ? "jellyfin_auth"
                : v.url.trim() && v.uuid.trim()
                  ? "aiostreams_config"
                  : "manual";
        case "metadata":
            return METADATA_CHECKS[v.service] || "manual";
        case "ai":
            return "openai_compatible";
        case "custom":
            return v.form === "login" ? "manual" : v.check;
        default:
            return "manual";
    }
}

/** True when the entry's end date is read from the service. */
export const datedByService = (v: VaultFormValues): boolean => !!formOf(v).autoDate?.(v);

const text = (s: string) => s.trim();
const serviceLabel = (v: VaultFormValues) =>
    v.service === OTHER ? text(v.serviceName) : text(v.service);

/**
 * What is missing, in words, or null when the form can be saved. When
 * editing, the secret may stay blank (it keeps the one on file), and a box
 * that was empty on an older entry may stay empty.
 */
/** Which box a problem is about: a form field, or one of the boxes every form has. */
export type ProblemAt = FieldKey | "name" | "checkUrl" | "checkHost" | "checkPort" | "cost";

/**
 * What stops the form being saved, and the box it is about (so the form can
 * put the cursor there and the message under it), or null when it can be saved.
 */
export function problemOf(
    v: VaultFormValues,
    opts: { editing: boolean; wasEmpty?: Partial<Record<FieldKey, boolean>> } = { editing: false }
): { text: string; at: ProblemAt } | null {
    if (!text(v.name)) {
        return { at: "name", text: "Give it a name" };
    }
    const form = formOf(v);
    for (const f of form.fields) {
        if (!f.required || f.type === "switch") {
            continue;
        }
        if (f.when && !f.when(v)) {
            continue;
        }
        const value = String(v[f.key] ?? "");
        if (text(value)) {
            continue;
        }
        if (opts.editing && (f.type === "secret" || f.type === "note")) {
            continue;
        }
        // A usenet provider's username lives inside its secret, so it too may stay blank on an edit.
        if (opts.editing && v.kind === "usenet_provider" && f.key === "username") {
            continue;
        }
        if (opts.editing && opts.wasEmpty?.[f.key]) {
            continue;
        }
        const label = typeof f.label === "function" ? f.label(v) : f.label;
        return { at: f.key, text: `${label} is needed` };
    }
    if (v.kind === "usenet_provider") {
        if (!/^\d{1,5}$/.test(text(v.port)) || Number(v.port) < 1 || Number(v.port) > 65_535) {
            return { at: "port", text: "Port is a number, like 563" };
        }
        // Its username and password are saved as one piece, so changing one means typing both.
        if (opts.editing && (text(v.username) !== "") !== (v.secret !== "")) {
            return {
                at: text(v.username) ? "secret" : "username",
                text: "To change the login, type both the username and the password",
            };
        }
    }
    if (form.pickCheck) {
        if (v.check === "generic_http" && !text(v.checkUrl)) {
            return { at: "checkUrl", text: "The address to open is needed" };
        }
        if (v.check === "tcp_reachability" && !(text(v.checkHost) && text(v.checkPort))) {
            return {
                at: text(v.checkHost) ? "checkPort" : "checkHost",
                text: "The server and its port are needed",
            };
        }
    }
    if (
        (v.billing === "monthly" || v.billing === "yearly" || v.billing === "once") &&
        text(v.cost) &&
        !(Number(v.cost) >= 0)
    ) {
        return { at: "cost", text: "Cost is a number, like 5.00" };
    }
    return null;
}

/** What stops the form being saved, or null. */
export function missing(
    v: VaultFormValues,
    opts: { editing: boolean; wasEmpty?: Partial<Record<FieldKey, boolean>> } = { editing: false }
): string | null {
    return problemOf(v, opts)?.text ?? null;
}

export interface VaultPayload {
    autoRenew: boolean;
    category: VaultCategory;
    cost: number | null;
    costCycle: "monthly" | "yearly" | "once" | "free";
    dashboardUrl: string | null;
    expiresAt?: string | null;
    name: string;
    notifyDaysBefore: number;
    provider: string | null;
    secret?: string;
    secretLabel: string;
    testConfig: Record<string, unknown> | null;
    testType: VaultTestType;
}

/** What is sent to the server for these values. The secret is left out when it was not typed (an edit keeps the one on file). */
export function toPayload(v: VaultFormValues): VaultPayload {
    const form = formOf(v);
    const cfg: Record<string, unknown> = {};
    let provider: string | null = null;
    let secretLabel = "API Key";
    let secret: string | undefined = v.secret === "" ? undefined : v.secret;
    if (form.id) {
        cfg.form = form.id;
    }

    switch (v.kind) {
        case "debrid":
            provider = serviceLabel(v) || null;
            break;
        case "usenet_indexer":
            cfg.url = text(v.url);
            break;
        case "usenet_provider":
            cfg.host = text(v.host);
            cfg.port = Number(v.port);
            cfg.ssl = v.ssl;
            if (text(v.dataCap) && Number(v.dataCap) > 0) {
                cfg.dataCapGB = Number(v.dataCap);
            }
            secretLabel = "Password";
            secret =
                text(v.username) && v.secret !== ""
                    ? JSON.stringify({ password: v.secret, username: text(v.username) })
                    : undefined;
            break;
        case "iptv":
            if (form.id === "playlist") {
                secretLabel = "Playlist address";
                secret = secret?.trim();
            } else {
                cfg.url = text(v.url);
                provider = text(v.username) || null;
                secretLabel = "Password";
            }
            break;
        case "stremio":
        case "nuvio":
            provider = text(v.username) || null;
            secretLabel = "Password";
            break;
        case "jellyfin":
            cfg.url = text(v.url);
            provider = text(v.username) || null;
            secretLabel = "Password";
            break;
        case "aiostreams":
            if (text(v.url)) {
                cfg.url = text(v.url);
            }
            secretLabel = "Password";
            if (form.id === "app") {
                provider = text(v.username) || null;
            } else if (text(v.uuid)) {
                cfg.uuid = text(v.uuid);
            }
            break;
        case "metadata":
            provider = serviceLabel(v) || null;
            secretLabel = CLIENT_ID_SERVICES.test(v.service) ? "Client ID" : "API Key";
            break;
        case "ai":
            if (text(v.aiBaseUrl)) {
                cfg.baseUrl = text(v.aiBaseUrl);
            }
            if (text(v.aiModel)) {
                cfg.model = text(v.aiModel);
            }
            break;
        case "vpn":
            provider = text(v.service) || null;
            if (form.id === "login") {
                cfg.username = text(v.username);
                secretLabel = "Password";
            } else {
                secretLabel = "Account number or key";
            }
            break;
        case "note":
            secretLabel = "Note";
            break;
        case "custom":
            if (form.id === "login") {
                provider = text(v.service) || null;
                cfg.username = text(v.username);
                secretLabel = "Password";
            } else {
                secretLabel = text(v.secretLabel) || "API Key";
                if (v.check === "generic_http") {
                    cfg.url = text(v.checkUrl);
                }
                if (v.check === "tcp_reachability") {
                    cfg.host = text(v.checkHost);
                    cfg.port = Number(v.checkPort);
                }
            }
            break;
    }

    const tracked = v.billing === "monthly" || v.billing === "yearly";
    const cost =
        (tracked || v.billing === "once") && text(v.cost) !== "" && Number(v.cost) >= 0
            ? Number(v.cost)
            : null;
    const byService = datedByService(v);
    const payload: VaultPayload = {
        autoRenew: tracked && !byService && v.autoRenew,
        category: v.kind,
        cost,
        costCycle: v.billing === "none" ? "monthly" : v.billing,
        dashboardUrl: form.noMore ? null : text(v.dashboardUrl) || null,
        name: text(v.name),
        notifyDaysBefore: /^\d+$/.test(text(v.notifyDaysBefore))
            ? Math.min(365, Number(v.notifyDaysBefore))
            : 3,
        provider,
        secretLabel,
        testConfig: Object.keys(cfg).length ? cfg : null,
        testType: testTypeOf(v),
    };
    if (secret !== undefined) {
        payload.secret = secret;
    }
    // A date read from the service is the service's to set; every other date is what was typed, or nothing.
    if (!byService) {
        payload.expiresAt = tracked && v.expiresAt ? v.expiresAt : null;
    } else if (!tracked && v.billing !== "none") {
        payload.expiresAt = null;
    }
    return payload;
}

const pickByValue = (map: Record<string, VaultTestType>, type: VaultTestType) =>
    Object.keys(map).find((k) => map[k] === type);
const matchService = (options: string[], name: string) =>
    options.find(
        (o) =>
            o.toLowerCase().replace(/[^a-z0-9]/g, "") ===
            name.toLowerCase().replace(/[^a-z0-9]/g, "")
    );

/** The form filled in from a saved entry (for editing, or for making another like it). The secret is never part of it. */
export function fromEntry(e: VaultEntry): VaultFormValues {
    const cfg = (e.testConfig || {}) as Record<string, unknown>;
    const str = (x: unknown) => (typeof x === "string" ? x : x == null ? "" : String(x));
    const kind = kindOf(e.category).id;
    const v: VaultFormValues = {
        ...EMPTY_VALUES,
        dashboardUrl: e.dashboardUrl || "",
        kind,
        name: e.name,
    };
    const provider = e.provider || "";

    switch (kind) {
        case "debrid": {
            const known =
                pickByValue(DEBRID_CHECKS, e.testType) ||
                matchService(Object.keys(DEBRID_CHECKS), provider);
            v.service = known || OTHER;
            v.serviceName = known ? "" : provider;
            break;
        }
        case "usenet_indexer":
            v.url = str(cfg.url);
            break;
        case "usenet_provider":
            v.host = str(cfg.host);
            v.port = str(cfg.port);
            v.ssl = cfg.ssl !== false;
            v.dataCap = str(cfg.dataCapGB);
            break;
        case "iptv":
            if (e.testType === "m3u_playlist" || cfg.form === "playlist") {
                v.form = "playlist";
            } else {
                v.form = "login";
                v.url = str(cfg.url);
                v.username = provider;
            }
            break;
        case "stremio":
        case "nuvio":
            v.username = provider;
            break;
        case "jellyfin":
            v.url = str(cfg.url);
            v.username = provider;
            break;
        case "aiostreams":
            v.url = str(cfg.url);
            if (cfg.form === "app") {
                v.form = "app";
                v.username = provider;
            } else {
                v.form = "config";
                v.uuid = str(cfg.uuid);
            }
            break;
        case "metadata": {
            const known =
                pickByValue(METADATA_CHECKS, e.testType) ||
                matchService(METADATA_SERVICES, provider);
            v.service = known && known !== OTHER ? known : OTHER;
            v.serviceName = v.service === OTHER ? provider : "";
            break;
        }
        case "ai":
            v.aiBaseUrl = str(cfg.baseUrl);
            v.aiModel = str(cfg.model);
            break;
        case "vpn":
            v.service = provider;
            if (cfg.form === "login") {
                v.form = "login";
                v.username = str(cfg.username);
            } else {
                v.form = "account";
            }
            break;
        case "note":
            break;
        default:
            if (cfg.form === "login") {
                v.form = "login";
                v.service = provider;
                v.username = str(cfg.username);
            } else {
                v.form = "key";
                v.secretLabel = e.secretLabel && e.secretLabel !== "API Key" ? e.secretLabel : "";
                v.check = e.testType;
                v.checkUrl = str(cfg.url);
                v.checkHost = str(cfg.host);
                v.checkPort = str(cfg.port);
            }
    }

    const cycle = e.costCycle || "monthly";
    const typedDate = !!e.expiresAt && !AUTO_DATE_SOURCES[e.testType];
    v.billing =
        cycle === "once" || cycle === "free" ? cycle : e.cost != null || typedDate ? cycle : "none";
    v.cost = e.cost == null ? "" : String(e.cost);
    v.expiresAt = e.expiresAt ? e.expiresAt.split("T")[0] : "";
    v.notifyDaysBefore = String(e.notifyDaysBefore ?? 3);
    v.autoRenew = !!e.autoRenew;
    return v;
}

/**
 * A whole address pasted into one box, taken apart: an indexer address with
 * its key inside, or an IPTV address with the login inside. Returns the
 * boxes to fill, or null when the text is an ordinary address.
 */
export function splitPasted(
    v: Pick<VaultFormValues, "kind" | "form">,
    pasted: string
): Partial<VaultFormValues> | null {
    let url: URL;
    try {
        url = new URL(pasted.trim());
    } catch {
        return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        return null;
    }
    if (v.kind === "usenet_indexer") {
        const key = url.searchParams.get("apikey") || url.searchParams.get("api_key");
        if (!key) {
            return null;
        }
        const path = url.pathname.replace(/\/api\/?$/i, "").replace(/\/+$/, "");
        return { secret: key, url: `${url.origin}${path}` };
    }
    if (v.kind === "iptv" && v.form !== "playlist") {
        const username = url.searchParams.get("username");
        const password = url.searchParams.get("password");
        if (!(username && password)) {
            return null;
        }
        const path = url.pathname
            .replace(/\/(get|player_api|xmltv)\.php$/i, "")
            .replace(/\/+$/, "");
        return { secret: password, url: `${url.origin}${path}`, username };
    }
    return null;
}

/** What a kind is called on its tab and on a card. */
export const KIND_LABELS: Record<VaultCategory, string> = {
    ai: "AI Services",
    aiostreams: "AIOStreams",
    custom: "Custom",
    debrid: "Debrid Services",
    iptv: "IPTV",
    jellyfin: "Jellyfin",
    metadata: "Metadata & Trackers",
    note: "Notes",
    nuvio: "Nuvio",
    stremio: "Stremio",
    usenet_indexer: "Usenet Indexers",
    usenet_provider: "Usenet Providers",
    vpn: "VPN",
};
