"use client";

// A person's Addons in the v2 page design: the two tabs become two sections.
// What their group gives them (each with Leave out / Bring back) and their
// own on their app (with Remove, and Keep / Stop keeping in ⋯), ending in an
// Add an addon tile. Sections can be moved, folded and hidden.

import {
    PlusIcon,
    PuzzlePieceIcon,
    ShieldCheckIcon,
    ShieldExclamationIcon,
} from "@heroicons/react/24/outline";
import { type ReactNode, useState } from "react";
import { ArrangeBar, ArrangeButton, ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import type { PageArrange } from "@/lib/arrange";
import type { GroupAddon, StremioAddon } from "@/lib/user-api";
import { MeHead } from "./MeBits";
import { V2Button, V2Status, type V2Tone } from "./V2Bits";
import { V2MoreMenu } from "./V2Detail";

export const ADDON_SECTIONS = ["group", "own"] as const;

function Tile({
    logo,
    name,
    line,
    status,
    tone,
    button,
    menu,
}: {
    logo?: string;
    name: string;
    line?: string;
    status: string;
    tone: V2Tone;
    button?: ReactNode;
    menu?: ReactNode;
}) {
    return (
        <div className="v2-tool" style={{ cursor: "default" }}>
            <span className="v2-tool-icon">
                {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        alt=""
                        className="h-6 w-6 object-contain"
                        height={24}
                        src={logo}
                        width={24}
                    />
                ) : (
                    <PuzzlePieceIcon className="h-5 w-5" />
                )}
            </span>
            <span className="min-w-0 flex-1 text-left">
                <span className="block truncate font-semibold text-[14.5px] text-default">
                    {name}
                </span>
                <span className="block truncate text-[12.5px] text-muted">{line || " "}</span>
                <span className="mt-1 block">
                    <V2Status tone={tone}>{status}</V2Status>
                </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
                {button}
                {menu}
            </span>
        </div>
    );
}

export function MeAddonsV2({
    arrange,
    groupName,
    providerLabel,
    groupAddons,
    excludedIds,
    stremioAddons,
    protectedNames,
    busy,
    onToggleExclude,
    onToggleProtect,
    onRemove,
    onAdd,
}: {
    arrange: PageArrange;
    groupName?: string | null;
    providerLabel: string;
    groupAddons: GroupAddon[];
    excludedIds: string[];
    stremioAddons: StremioAddon[];
    protectedNames: string[];
    busy: string | null;
    onToggleExclude: (id: string, excluded: boolean) => void;
    onToggleProtect: (name: string, isProtected: boolean) => void;
    onRemove: (name: string) => void;
    onAdd: (url: string) => Promise<boolean>;
}) {
    const [adding, setAdding] = useState(false);
    const [url, setUrl] = useState("");
    const [saving, setSaving] = useState(false);
    const on = groupAddons.filter((a) => !excludedIds.includes(a.id)).length;
    const labels: Record<string, string> = {
        group: groupName ? `From ${groupName}` : "From your group",
        own: `Your own, on ${providerLabel}`,
    };

    const submit = async () => {
        const value = url.trim();
        if (!value || saving) {
            return;
        }
        setSaving(true);
        const ok = await onAdd(value);
        setSaving(false);
        if (ok) {
            setUrl("");
            setAdding(false);
        }
    };

    return (
        <div>
            <MeHead
                actions={<ArrangeButton arrange={arrange} />}
                sub={`${on} from ${groupName || "your group"} · ${stremioAddons.length} of your own`}
                title="Your addons"
            />
            <ArrangeBar arrange={arrange} />

            {arrange.shown.map((key) => {
                if (key === "group") {
                    return (
                        <ArrangeSection
                            arrange={arrange}
                            id={key}
                            key={key}
                            meta="kept in step for you"
                            noun="section"
                            title={labels.group}
                        >
                            {groupAddons.length === 0 ? (
                                <p className="py-1 text-muted text-sm">
                                    Your group doesn’t have any addons yet.
                                </p>
                            ) : (
                                <>
                                    <div className="v2-tiles v2-tiles-2">
                                        {groupAddons.map((a) => {
                                            const left = excludedIds.includes(a.id);
                                            return (
                                                <Tile
                                                    button={
                                                        <V2Button
                                                            disabled={busy === a.id}
                                                            onClick={() =>
                                                                onToggleExclude(a.id, left)
                                                            }
                                                        >
                                                            {left ? "Bring back" : "Leave out"}
                                                        </V2Button>
                                                    }
                                                    key={a.id}
                                                    line={a.description}
                                                    logo={a.logo}
                                                    name={a.name}
                                                    status={
                                                        left
                                                            ? "Left out"
                                                            : a.isProtected
                                                              ? "On, protected"
                                                              : "On"
                                                    }
                                                    tone={left ? "off" : "ok"}
                                                />
                                            );
                                        })}
                                    </div>
                                    <p className="mt-2.5 text-[12.5px] text-muted">
                                        Addons you leave out aren’t put on your {providerLabel}{" "}
                                        account.
                                    </p>
                                </>
                            )}
                        </ArrangeSection>
                    );
                }
                return (
                    <ArrangeSection
                        arrange={arrange}
                        id={key}
                        key={key}
                        meta={`${stremioAddons.length}`}
                        noun="section"
                        title={labels.own}
                    >
                        <div className="v2-tiles v2-tiles-2">
                            {stremioAddons.map((a) => {
                                const name = a.manifest?.name || "";
                                const kept = protectedNames.includes(name);
                                const official = !!a.flags?.official;
                                return (
                                    <Tile
                                        button={
                                            kept || official ? undefined : (
                                                <span
                                                    className="inline-flex"
                                                    data-remove-addon={name}
                                                >
                                                    <V2Button
                                                        disabled={busy === name}
                                                        onClick={() => onRemove(name)}
                                                    >
                                                        Remove
                                                    </V2Button>
                                                </span>
                                            )
                                        }
                                        key={a.manifest.id}
                                        line={a.manifest.description}
                                        logo={a.manifest.logo}
                                        menu={
                                            <V2MoreMenu
                                                items={[
                                                    {
                                                        disabled: busy === name,
                                                        icon: kept ? (
                                                            <ShieldExclamationIcon className="h-4 w-4" />
                                                        ) : (
                                                            <ShieldCheckIcon className="h-4 w-4" />
                                                        ),
                                                        label: kept
                                                            ? "Stop keeping it"
                                                            : "Keep it through syncs",
                                                        onClick: () => onToggleProtect(name, kept),
                                                    },
                                                ]}
                                                label={`More for ${name}`}
                                            />
                                        }
                                        name={name}
                                        status={official ? "Official" : kept ? "Kept" : "Not kept"}
                                        tone={official || kept ? "ok" : "off"}
                                    />
                                );
                            })}
                            {adding ? (
                                <div
                                    className="v2-tool"
                                    style={{ cursor: "default", flexWrap: "wrap" }}
                                >
                                    <input
                                        aria-label="Addon link"
                                        autoFocus
                                        className="min-w-[160px] flex-1 rounded-lg px-3 py-2 text-sm"
                                        onChange={(e) => setUrl(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                submit();
                                            }
                                            if (e.key === "Escape") {
                                                setAdding(false);
                                            }
                                        }}
                                        placeholder="Paste the addon’s link"
                                        style={{
                                            background: "var(--color-surface-elevated)",
                                            border: "1px solid var(--color-surface-border)",
                                            color: "var(--color-text)",
                                        }}
                                        type="url"
                                        value={url}
                                    />
                                    <V2Button
                                        onClick={() => {
                                            setAdding(false);
                                            setUrl("");
                                        }}
                                    >
                                        Cancel
                                    </V2Button>
                                    <V2Button
                                        disabled={!url.trim() || saving}
                                        onClick={submit}
                                        primary
                                    >
                                        {saving ? "Adding…" : "Add"}
                                    </V2Button>
                                </div>
                            ) : (
                                <button
                                    className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl px-3.5 py-3 text-muted hover:text-default"
                                    onClick={() => setAdding(true)}
                                    style={{ border: "1px dashed var(--color-surface-border)" }}
                                    type="button"
                                >
                                    <PlusIcon className="h-4 w-4" />
                                    Add an addon
                                </button>
                            )}
                        </div>
                        <p className="mt-2.5 text-[12.5px] text-muted">
                            Kept addons aren’t removed when SlickSync syncs.
                        </p>
                    </ArrangeSection>
                );
            })}
            <HiddenTray arrange={arrange} labelOf={(id) => labels[id] || id} />
        </div>
    );
}
