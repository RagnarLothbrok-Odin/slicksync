// Which Vault keys fit an addon setting, judged from the setting's name.
//
// The addon settings window (components/addons/AddonConfigModal) offers "From
// Vault" on every key-like field. A field called tmdbApiKey wants a TMDb key;
// realdebrid_key wants a Real-Debrid one. The Vault stores the service by
// name in an entry's provider (debrid and metadata kinds, see vaultKinds.ts)
// and, for the services SlickSync can ask directly, in its check (testType).
// A field whose service cannot be guessed (apiKey, token) lists every key.
//
// This only matches what is already in the Vault. It never looks at the
// addons themselves for keys (the Vault's Magic Import scan was removed on
// purpose, see lib/addonConfig.ts).

import type { VaultPickerKey } from "@/lib/api";

interface KeyKind {
    /** An entry's provider, name or check (lowercase, letters and digits only) is this service. */
    entry: RegExp;
    /** The setting's name (lowercase, letters and digits only) is for this service. */
    field: RegExp;
    /** Said in "<label> keys in your Vault". */
    label: string;
    /** Matched against the entry's words too, for short names like "RD". */
    words?: RegExp;
}

// Specific services first; the generic "debrid" last.
const KINDS: KeyKind[] = [
    { entry: /tmdb|themoviedb/, field: /tmdb|themoviedb/, label: "TMDB" },
    { entry: /rpdb|ratingposterdb/, field: /rpdb|ratingposterdb/, label: "RPDB" },
    { entry: /omdb/, field: /omdb/, label: "OMDb" },
    { entry: /mdblist/, field: /mdblist/, label: "MDBList" },
    { entry: /trakt/, field: /trakt/, label: "Trakt" },
    { entry: /simkl/, field: /simkl/, label: "SIMKL" },
    { entry: /fanart/, field: /fanart/, label: "Fanart" },
    {
        entry: /realdebrid/,
        field: /realdebrid|^rd(key|token|apikey|api)?$/,
        label: "Real-Debrid",
        words: /\brd\b/,
    },
    { entry: /torbox/, field: /torbox/, label: "TorBox" },
    { entry: /alldebrid/, field: /alldebrid|^ad(key|apikey)$/, label: "AllDebrid" },
    { entry: /premiumize/, field: /premiumize/, label: "Premiumize" },
    { entry: /debridlink/, field: /debridlink/, label: "Debrid-Link" },
    { entry: /offcloud/, field: /offcloud/, label: "Offcloud" },
    { entry: /putio/, field: /putio/, label: "Put.io" },
    { entry: /debrid/, field: /debrid/, label: "Debrid" },
];

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The service a setting's name points at, or null when it cannot be told. */
export function keyKindFor(fieldKey: string): KeyKind | null {
    const k = flat(fieldKey);
    return KINDS.find((kind) => kind.field.test(k)) ?? null;
}

function entryFits(kind: KeyKind, e: VaultPickerKey): boolean {
    const hay = flat(`${e.provider ?? ""} ${e.name} ${e.testType ?? ""}`);
    if (kind.entry.test(hay)) {
        return true;
    }
    if (kind.label === "Debrid") {
        return e.category === "debrid";
    }
    return !!kind.words && kind.words.test(`${e.provider ?? ""} ${e.name}`.toLowerCase());
}

/** What the "From Vault" list shows for one setting: its title, whether the kind was guessed, and the fitting keys. */
export function vaultKeysFor(
    fieldKey: string,
    all: VaultPickerKey[]
): { kind: string | null; keys: VaultPickerKey[] } {
    const kind = keyKindFor(fieldKey);
    if (!kind) {
        return { keys: all, kind: null };
    }
    return { keys: all.filter((e) => entryFits(kind, e)), kind: kind.label };
}
