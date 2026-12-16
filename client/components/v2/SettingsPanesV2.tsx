"use client";

// Settings in the v2 page design, one pane per tab: General, Sync,
// Notifications, Features and Security. (Integrations, Themes and About have
// their own files.) Each pane gets the same state and handlers the Classic
// page uses - nothing is saved any differently - and lays them out as short
// rows and tiles in sections that can be moved, folded and hidden.

import {
    CheckIcon,
    ClipboardDocumentIcon,
    ComputerDesktopIcon,
    DevicePhoneMobileIcon,
    PencilIcon,
    TrashIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { type Dispatch, type ReactNode, type SetStateAction, useState } from "react";
import { openOnboardingWizard } from "@/components/onboarding/OnboardingWizard";
import { BellFoldSetting } from "@/components/settings/BellFoldSetting";
import { NotificationSound } from "@/components/settings/NotificationSound";
import { VaultAlertSwitches } from "@/components/settings/VaultAlertSwitches";
import { WatchTrackingSettings } from "@/components/settings/WatchTrackingSettings";
import { Avatar } from "@/components/ui";
import { ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import { PushNotificationToggle } from "@/components/ui/PushNotificationToggle";
import { toast } from "@/components/ui/Toast";
import { api, type PasskeyRow, type PushDevice, type SyncSettings } from "@/lib/api";
import { NEEDS_KIND_NAMES, type PageArrange, useNeedsDismiss } from "@/lib/arrange";
import { DIGEST_HOURS, digestHourOf } from "@/lib/digestHours";
import { invalidatePersonalFeatures } from "@/lib/hooks/usePersonalFeatures";
import { V2_SELECT_CLASS, V2Rows, V2SetRow, V2Switch, V2ToggleTile, V2Word } from "./SettingsV2";
import { V2Button } from "./V2Bits";
import { V2Tiles } from "./V2Detail";

type Sync = Partial<SyncSettings>;
type SaveOne = (key: keyof SyncSettings, value: unknown) => Promise<void>;

/** Draws a pane's sections in the account's order, then what is hidden. */
function Sections({
    arrange,
    sections,
    labels,
    note,
}: {
    arrange: PageArrange;
    sections: Record<string, ReactNode>;
    labels: Record<string, string>;
    note?: string;
}) {
    return (
        <>
            {arrange.shown.map((k) => sections[k] ?? null)}
            <HiddenTray arrange={arrange} labelOf={(k) => labels[k] ?? k} note={note} />
        </>
    );
}

/** The word on a button that does something risky. */
const DANGER = {
    borderColor: "color-mix(in srgb, var(--color-error, #ef4444) 40%, transparent)",
    color: "var(--color-error, #ef4444)",
} as const;

function DangerButton({
    children,
    onClick,
    disabled,
}: {
    children: ReactNode;
    onClick: () => void;
    disabled?: boolean;
}) {
    return (
        <button
            className="v2-btn"
            disabled={disabled}
            onClick={onClick}
            style={DANGER}
            type="button"
        >
            {children}
        </button>
    );
}

// ---------------------------------------------------------------- General

export const GENERAL_KEYS = ["you", "privacy", "time"];
const GENERAL_LABELS = { privacy: "Privacy and display", time: "Time and finishing", you: "You" };

export function GeneralV2({
    arrange,
    isPublic,
    accountInfo,
    onPickAvatar,
    nickname,
    beginner,
    hideSensitive,
    onToggleHideSensitive,
    sync,
    save,
    timezones,
}: {
    arrange: PageArrange;
    isPublic: boolean;
    accountInfo: { uuid?: string | null; email?: string | null; avatarUrl?: string | null } | null;
    onPickAvatar: () => void;
    nickname: { draft: string; setDraft: (v: string) => void; onSave: () => void; saving: boolean };
    beginner: { on: boolean; set: (v: boolean) => void };
    hideSensitive: boolean;
    onToggleHideSensitive: () => void;
    sync: Sync;
    save: SaveOne;
    timezones: string[];
}) {
    const name = isPublic ? accountInfo?.uuid || accountInfo?.email || "Admin" : "Administrator";
    const sections: Record<string, ReactNode> = {
        privacy: (
            <ArrangeSection
                arrange={arrange}
                id="privacy"
                key="privacy"
                noun="section"
                title="Privacy and display"
            >
                <V2Rows>
                    <V2SetRow
                        also="Beginner Mode"
                        control={
                            <V2Switch
                                label="Toggle beginner mode"
                                on={beginner.on}
                                onChange={beginner.set}
                            />
                        }
                        line="A short explanation on each page, linking to its guide. Only for this device."
                        title="Beginner mode"
                    />
                    <V2SetRow
                        also="Private Mode"
                        control={
                            <V2Switch
                                label="Toggle private mode"
                                on={hideSensitive}
                                onChange={onToggleHideSensitive}
                            />
                        }
                        line="Hide emails, addresses and keys on screen"
                        title="Private mode"
                    />
                    <V2SetRow
                        also="Custom Addon Names"
                        control={
                            <V2Switch
                                label="Toggle custom addon names"
                                on={sync.useCustomFields || false}
                                onChange={(v) => save("useCustomFields", v)}
                            />
                        }
                        line="Show the names you gave addons instead of the originals"
                        title="Custom addon names"
                    />
                </V2Rows>
            </ArrangeSection>
        ),
        time: (
            <ArrangeSection
                arrange={arrange}
                id="time"
                key="time"
                noun="section"
                title="Time and finishing"
            >
                <V2Rows>
                    <V2SetRow
                        control={
                            <select
                                aria-label="Timezone"
                                className={V2_SELECT_CLASS}
                                onChange={(e) => save("accountTimezone", e.target.value)}
                                style={{ width: "12rem" }}
                                value={sync.accountTimezone || ""}
                            >
                                {sync.accountTimezone &&
                                    !timezones.includes(sync.accountTimezone) && (
                                        <option value={sync.accountTimezone}>
                                            {sync.accountTimezone}
                                        </option>
                                    )}
                                {timezones.map((tz) => (
                                    <option key={tz} value={tz}>
                                        {tz}
                                    </option>
                                ))}
                            </select>
                        }
                        line="What counts as “today” for watch time and streaks. Found from this browser the first time; change it here if you travel or move."
                        title="Timezone"
                    />
                    <WatchTrackingSettings rows />
                </V2Rows>
            </ArrangeSection>
        ),
        you: (
            <ArrangeSection arrange={arrange} id="you" key="you" noun="section" title="You">
                <V2Rows>
                    <V2SetRow
                        also="Profile Picture"
                        control={
                            <>
                                <Avatar
                                    email={accountInfo?.email || undefined}
                                    name={name}
                                    size="md"
                                    src={accountInfo?.avatarUrl || undefined}
                                />
                                <V2Button onClick={onPickAvatar}>Change</V2Button>
                            </>
                        }
                        line="Shown on your account button and its menu"
                        title="Your picture"
                    />
                    {isPublic && (
                        <V2SetRow
                            below={
                                <div className="flex max-w-sm items-center gap-2">
                                    <input
                                        aria-label="Nickname"
                                        autoComplete="off"
                                        className="input-base w-full px-3 py-2 text-sm"
                                        maxLength={60}
                                        onBlur={nickname.onSave}
                                        onChange={(e) => nickname.setDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                (e.target as HTMLInputElement).blur();
                                            }
                                        }}
                                        placeholder="e.g. Movie Night"
                                        spellCheck={false}
                                        type="text"
                                        value={nickname.draft}
                                    />
                                    {nickname.saving && (
                                        <span className="shrink-0 text-muted text-xs">Saving…</span>
                                    )}
                                </div>
                            }
                            line="Your own name for this account, shown next to your UUID wherever this instance needs to tell accounts apart."
                            title="Nickname"
                        />
                    )}
                    <V2SetRow
                        control={<V2Button onClick={openOnboardingWizard}>Replay</V2Button>}
                        line="Walk through SlickSync again"
                        title="Welcome tour"
                    />
                </V2Rows>
            </ArrangeSection>
        ),
    };
    return <Sections arrange={arrange} labels={GENERAL_LABELS} sections={sections} />;
}

// ------------------------------------------------------------------- Sync

export const SYNC_KEYS = ["push"];

export function SyncV2({
    arrange,
    sync,
    save,
}: {
    arrange: PageArrange;
    sync: Sync;
    save: SaveOne;
}) {
    const sections: Record<string, ReactNode> = {
        push: (
            <ArrangeSection
                arrange={arrange}
                id="push"
                key="push"
                noun="section"
                title="How addons are pushed"
            >
                <V2Rows>
                    <V2SetRow
                        also="Advanced Sync"
                        control={
                            <V2Switch
                                label="Toggle fresh manifests"
                                on={sync.mode === "advanced"}
                                onChange={(v) => save("mode", v ? "advanced" : "normal")}
                            />
                        }
                        line="Re-read each addon’s live manifest before every sync, so new catalogs and updated resources get pushed too, not just what’s saved. Slower, because it asks every addon."
                        title="Fresh manifests"
                    />
                    <V2SetRow
                        also="Unsafe Mode"
                        control={
                            <>
                                {!sync.safe && <V2Word tone="bad">On</V2Word>}
                                <V2Switch
                                    label="Toggle skipping confirmations"
                                    on={!sync.safe}
                                    onChange={(v) => save("safe", !v)}
                                />
                            </>
                        }
                        line="Do destructive things without asking first. Not recommended."
                        title="Skip confirmations"
                    />
                </V2Rows>
            </ArrangeSection>
        ),
    };
    return (
        <Sections
            arrange={arrange}
            labels={{ push: "How addons are pushed" }}
            sections={sections}
        />
    );
}

// ---------------------------------------------------------- Notifications

export const NOTIFICATION_KEYS = [
    "where",
    "needsHidden",
    "people",
    "syncing",
    "safe",
    "recaps",
    "devices",
];
const NOTIFICATION_LABELS = {
    devices: "Devices",
    needsHidden: "Hidden from Needs you",
    people: "People",
    recaps: "Recaps",
    safe: "Keeping safe",
    syncing: "Syncing and addons",
    where: "Where they go",
};

interface Tile {
    also: string;
    def?: boolean;
    hint?: string;
    key: keyof SyncSettings;
    line: string;
    title: string;
}

const PEOPLE_TILES: Tile[] = [
    {
        also: "Activity notifications",
        key: "notifyOnActivity",
        line: "When a person starts something",
        title: "Someone starts watching",
    },
    {
        also: "Connection problem notifications",
        def: true,
        hint: "When someone’s Stremio, Nuvio or Jellyfin sign-in stops working (and again when it’s back), so their watching doesn’t go untracked unnoticed.",
        key: "notifyOnConnectionHealth",
        line: "And again when it’s back",
        title: "Sign-in stopped working",
    },
    {
        also: "New device notifications",
        hint: "When a person’s stream is seen from an IP address we haven’t confirmed for them before.",
        key: "notifyOnNewDevice",
        line: "A stream from somewhere new",
        title: "New device",
    },
    {
        also: "Invite notifications",
        key: "notifyOnInvite",
        line: "Requests and joins",
        title: "Invites",
    },
    {
        also: "Membership notifications",
        def: true,
        hint: "A push a few days before someone’s access ends, and when it ends. The bell shows these either way.",
        key: "notifyOnMembership",
        line: "A few days before, and when it ends",
        title: "Memberships ending",
    },
];
const SYNCING_TILES: Tile[] = [
    {
        also: "Sync notifications",
        key: "notifyOnSync",
        line: "When a sync completes",
        title: "Sync finished",
    },
    {
        also: "Addon health notifications",
        key: "notifyOnAddonHealth",
        line: "When an addon fails over to its backup, and when it’s back",
        title: "Addon down",
    },
    {
        also: "Proxy connectivity notifications",
        hint: "When the AIOStreams proxy (Now Playing polling) goes unreachable or recovers.",
        key: "notifyOnProxyHealth",
        line: "Now Playing stops updating, and when it recovers",
        title: "Proxy unreachable",
    },
];
const SAFE_TILES: Tile[] = [
    {
        also: "Vault notifications",
        key: "notifyOnVault",
        line: "A key ending soon or failing its check",
        title: "Vault",
    },
    {
        also: "Backup notifications",
        hint: "Only if an automatic backup fails its check. A good backup stays silent; see its badge on Tasks.",
        key: "notifyOnBackup",
        line: "A good backup stays quiet",
        title: "Backup failed",
    },
    {
        also: "Recovery Kit reminders",
        hint: "A reminder when the Disaster Recovery Kit is over 60 days old (or was never exported) while the Vault holds credentials. Nothing is uploaded; the kit is only made when you export it yourself.",
        key: "notifyOnRecoveryKitStale",
        line: "When it’s over 60 days old",
        title: "Recovery kit reminder",
    },
    {
        also: "Update available notifications",
        hint: "When a newer stable SlickSync release is published (checked every 6 hours). It is also always shown on Metrics → Health.",
        key: "notifyOnUpdateAvailable",
        line: "A new SlickSync release",
        title: "Update available",
    },
];

export function NotificationsV2({
    arrange,
    sync,
    setSync,
    save,
    saveMany,
    webhook,
    mosaic,
    devices,
}: {
    arrange: PageArrange;
    sync: Sync;
    setSync: Dispatch<SetStateAction<Sync>>;
    save: SaveOne;
    saveMany: (patch: Sync) => Promise<void>;
    webhook: { testing: boolean; onTest: () => void };
    mosaic: { generating: boolean; onGenerate: () => void };
    devices: {
        list: PushDevice[];
        editingId: string | null;
        setEditingId: (id: string | null) => void;
        label: string;
        setLabel: (v: string) => void;
        onRename: (id: string) => void;
        onRevoke: (id: string) => void;
        nameOf: (d: PushDevice) => string;
        guessName: (d: PushDevice) => string;
        isMobile: (d: PushDevice) => boolean;
        seenOf: (d: PushDevice) => string;
    };
}) {
    const isOn = (t: Tile) => (t.def ? sync[t.key] !== false : !!sync[t.key]);
    // What the Dashboard's Needs you was told to stop showing, to bring back.
    const needsAway = useNeedsDismiss();
    // Read once: a snooze that ends while the page is open just stays listed until the next visit.
    const [now] = useState(() => Date.now());
    const putAway = [
        ...[...needsAway.muted].map((k) => ({
            how: "not shown",
            id: `kind-${k}`,
            name: NEEDS_KIND_NAMES[k] || k,
            show: () => needsAway.mute(k, false),
        })),
        ...Object.entries(needsAway.dismissed)
            .filter(([, d]) => d.until === undefined || d.until > now)
            .map(([key, d]) => ({
                how: d.until
                    ? `snoozed until ${new Date(d.until).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
                    : "dismissed",
                id: key,
                name: d.label || "Something you dismissed",
                show: () => needsAway.restore(key),
            })),
    ];
    const group = (
        id: string,
        title: string,
        tiles: Tile[],
        extraFor?: (t: Tile) => ReactNode,
        after?: ReactNode
    ) => (
        <ArrangeSection
            arrange={arrange}
            id={id}
            key={id}
            meta={`${tiles.filter(isOn).length} of ${tiles.length} on`}
            noun="section"
            title={title}
        >
            <V2Tiles wide={2}>
                {tiles.map((t) => (
                    <V2ToggleTile
                        also={t.also}
                        extra={extraFor?.(t)}
                        hint={t.hint}
                        key={t.key}
                        line={t.line}
                        on={isOn(t)}
                        onChange={(v) => save(t.key, v)}
                        title={t.title}
                    />
                ))}
            </V2Tiles>
            {after}
        </ArrangeSection>
    );

    const hasHook = !!sync.webhookUrl?.trim();
    const digest = sync.notifyDigestEnabled ? sync.notifyDigestFrequency || "daily" : "off";
    const onDigest = (v: string) => {
        if (v === "off") {
            save("notifyDigestEnabled", false);
        } else {
            saveMany({
                notifyDigestEnabled: true,
                notifyDigestFrequency: v === "weekly" ? "weekly" : "daily",
            });
        }
    };

    const sections: Record<string, ReactNode> = {
        devices:
            devices.list.length > 0 ? (
                <ArrangeSection
                    arrange={arrange}
                    id="devices"
                    key="devices"
                    meta={String(devices.list.length)}
                    noun="section"
                    title="Devices"
                >
                    <p className="mb-3 text-[12.5px] text-muted">
                        Every browser or phone currently subscribed to push notifications on this
                        account.
                    </p>
                    <V2Tiles wide={3}>
                        {devices.list.map((d) => {
                            const editing = devices.editingId === d.id;
                            return (
                                <div
                                    className="v2-tool"
                                    key={d.id}
                                    style={{ alignItems: "center" }}
                                >
                                    <span className="v2-tool-icon">
                                        {devices.isMobile(d) ? (
                                            <DevicePhoneMobileIcon className="h-[18px] w-[18px]" />
                                        ) : (
                                            <ComputerDesktopIcon className="h-[18px] w-[18px]" />
                                        )}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        {editing ? (
                                            <span className="flex items-center gap-1">
                                                <input
                                                    aria-label="Device name"
                                                    autoFocus
                                                    className="input-base w-full px-2 py-1 text-xs"
                                                    onChange={(e) =>
                                                        devices.setLabel(e.target.value)
                                                    }
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter") {
                                                            devices.onRename(d.id);
                                                        }
                                                        if (e.key === "Escape") {
                                                            devices.setEditingId(null);
                                                        }
                                                    }}
                                                    placeholder={devices.guessName(d)}
                                                    value={devices.label}
                                                />
                                                <button
                                                    aria-label="Save name"
                                                    className="shrink-0 text-success"
                                                    onClick={() => devices.onRename(d.id)}
                                                    type="button"
                                                >
                                                    <CheckIcon className="h-4 w-4" />
                                                </button>
                                                <button
                                                    aria-label="Cancel"
                                                    className="shrink-0 text-subtle"
                                                    onClick={() => devices.setEditingId(null)}
                                                    type="button"
                                                >
                                                    <XMarkIcon className="h-4 w-4" />
                                                </button>
                                            </span>
                                        ) : (
                                            <button
                                                className="flex max-w-full items-center gap-1.5 text-left"
                                                onClick={() => {
                                                    devices.setEditingId(d.id);
                                                    devices.setLabel(d.label || "");
                                                }}
                                                title="Rename this device"
                                                type="button"
                                            >
                                                <span className="truncate font-semibold text-[14.5px] text-default">
                                                    {devices.nameOf(d)}
                                                </span>
                                                <PencilIcon className="h-3.5 w-3.5 shrink-0 text-subtle" />
                                            </button>
                                        )}
                                        <span className="mt-0.5 block text-[12.5px] text-muted">
                                            {devices.seenOf(d)}
                                        </span>
                                    </span>
                                    <button
                                        aria-label={`Revoke ${devices.nameOf(d)}`}
                                        className="arrange-icon"
                                        onClick={() => devices.onRevoke(d.id)}
                                        title="Revoke this device"
                                        type="button"
                                    >
                                        <TrashIcon className="h-4 w-4" />
                                    </button>
                                </div>
                            );
                        })}
                    </V2Tiles>
                </ArrangeSection>
            ) : null,
        needsHidden:
            putAway.length > 0 ? (
                <ArrangeSection
                    arrange={arrange}
                    id="needsHidden"
                    key="needsHidden"
                    meta={String(putAway.length)}
                    noun="section"
                    title="Hidden from Needs you"
                >
                    <V2Rows>
                        <V2SetRow
                            below={
                                <div className="flex flex-col gap-2">
                                    {putAway.map((p) => (
                                        <div
                                            className="flex items-center gap-3 rounded-xl px-3 py-2"
                                            key={p.id}
                                            style={{ background: "var(--color-surface-hover)" }}
                                        >
                                            <span
                                                className="min-w-0 flex-1 break-words text-[13.5px]"
                                                style={{ color: "var(--color-text)" }}
                                            >
                                                {p.name} ·{" "}
                                                <span className="whitespace-nowrap text-muted">
                                                    {p.how}
                                                </span>
                                            </span>
                                            <V2Button onClick={p.show}>Show again</V2Button>
                                        </div>
                                    ))}
                                </div>
                            }
                            line="Things you dismissed or chose not to see. A dismissed one shows again by itself if something about it changes."
                            title="On the Dashboard"
                        />
                    </V2Rows>
                </ArrangeSection>
            ) : null,
        people: group("people", "People", PEOPLE_TILES),
        recaps: (
            <ArrangeSection
                arrange={arrange}
                id="recaps"
                key="recaps"
                meta={`${sync.notifyOnMosaic ? 1 : 0} of 1 on`}
                noun="section"
                title="Recaps"
            >
                <V2Tiles wide={2}>
                    <V2ToggleTile
                        also="Monthly poster mosaic"
                        extra={
                            <V2Button disabled={mosaic.generating} onClick={mosaic.onGenerate}>
                                {mosaic.generating ? "Working…" : "Generate now"}
                            </V2Button>
                        }
                        line={
                            hasHook
                                ? "On the 1st, last month's recap in the bell and as a push, and the poster collage on Discord"
                                : "On the 1st, last month's recap in the bell and as a push. Add a Discord webhook for the poster collage."
                        }
                        on={!!sync.notifyOnMosaic}
                        onChange={(v) => save("notifyOnMosaic", v)}
                        title="Monthly poster mosaic"
                    />
                </V2Tiles>
            </ArrangeSection>
        ),
        safe: group(
            "safe",
            "Keeping safe",
            SAFE_TILES,
            undefined,
            <VaultAlertSwitches hasWebhook={hasHook} look="v2" masterOn={!!sync.notifyOnVault} />
        ),
        syncing: group("syncing", "Syncing and addons", SYNCING_TILES),
        where: (
            <ArrangeSection
                arrange={arrange}
                id="where"
                key="where"
                noun="section"
                title="Where they go"
            >
                <V2Rows>
                    <V2SetRow
                        also="Phone notifications (PWA)"
                        below={<PushNotificationToggle />}
                        line="Native notifications on this device, even when SlickSync is closed. Install SlickSync to your home screen first."
                        title="This phone"
                    />
                    <div className="py-3">
                        <NotificationSound />
                    </div>
                    <div className="py-3">
                        <BellFoldSetting />
                    </div>
                    <V2SetRow
                        also="Webhook URL"
                        below={
                            <input
                                aria-label="Webhook URL"
                                className="input-base w-full px-3 py-2 text-sm"
                                onBlur={() => save("webhookUrl", sync.webhookUrl)}
                                onChange={(e) =>
                                    setSync((prev) => ({ ...prev, webhookUrl: e.target.value }))
                                }
                                placeholder="https://discord.com/api/webhooks/..."
                                type="url"
                                value={sync.webhookUrl || ""}
                            />
                        }
                        control={
                            <V2Button
                                disabled={webhook.testing || !hasHook}
                                onClick={webhook.onTest}
                            >
                                {webhook.testing ? "Sending…" : "Test"}
                            </V2Button>
                        }
                        line="Also post to a Discord channel (optional). Create a webhook in your Discord server’s settings and paste it here."
                        title="Discord"
                    />
                    <V2SetRow
                        also="Digest mode"
                        control={
                            <div className="flex flex-nowrap items-center gap-2">
                                <select
                                    aria-label="Digest"
                                    className={V2_SELECT_CLASS}
                                    onChange={(e) => onDigest(e.target.value)}
                                    value={digest}
                                >
                                    <option value="off">Off</option>
                                    <option value="daily">Daily</option>
                                    <option value="weekly">Weekly</option>
                                </select>
                                {digest !== "off" && (
                                    <>
                                        <span className="text-[13px] text-muted">at</span>
                                        <select
                                            aria-label="Hour"
                                            className={V2_SELECT_CLASS}
                                            onChange={(e) =>
                                                save("notifyDigestHour", Number(e.target.value))
                                            }
                                            value={digestHourOf(sync.notifyDigestHour)}
                                        >
                                            {DIGEST_HOURS.map((h) => (
                                                <option key={h.value} value={h.value}>
                                                    {h.label}
                                                </option>
                                            ))}
                                        </select>
                                    </>
                                )}
                            </div>
                        }
                        line="Every notification above in one summary at the hour you pick, in the bell and as a push (also posts to Discord if a webhook is set). Who’s watching and access requests still come right away."
                        title="Digest"
                    />
                </V2Rows>
            </ArrangeSection>
        ),
    };
    return <Sections arrange={arrange} labels={NOTIFICATION_LABELS} sections={sections} />;
}

// --------------------------------------------------------------- Features

export const FEATURE_KEYS = ["discover", "details", "catalogs"];

interface FeatureTile {
    also: string;
    hint: string;
    key: keyof SyncSettings;
    line: string;
    on: (s: Sync) => boolean;
    title: string;
}

const DISCOVER_TILES: FeatureTile[] = [
    {
        also: "Watchlist",
        hint: "Bookmark items to watch later. Adds a ★ Watchlist source in Discover and an Add-to-Watchlist button on every detail page. Off: everything watchlist-related is hidden; saved items stay until you turn it back on.",
        key: "enableWatchlist",
        line: "Save titles for later",
        on: (s) => s.enableWatchlist !== false,
        title: "Watchlist",
    },
    {
        also: "Watched indicators",
        hint: "Show ✓ badges on Discover posters for things already watched (from either provider), the Unwatched / Watched filter, and the Mark-as-watched menu option. Off: none of those.",
        key: "enableWatchedIndicators",
        line: "Mark what someone here has seen",
        on: (s) => s.enableWatchedIndicators !== false,
        title: "Watched ticks",
    },
    {
        also: "Recommendations",
        hint: "The “Because you watched X” rows on the Dashboard, computed from your watch-history genres. Off: no recommendations panel and no genre computation.",
        key: "enableRecommendations",
        line: "“Because you watched” rows",
        on: (s) => s.enableRecommendations !== false,
        title: "Recommendations",
    },
    {
        also: "Seasonal anime row",
        hint: "Adds an “Airing this season” row to Discover with each show’s next-episode countdown, from AniList. No API key needed. Off unless someone in the household watches anime.",
        key: "animeSeasonalRow",
        line: "What’s airing this season",
        on: (s) => s.animeSeasonalRow === true,
        title: "Seasonal anime",
    },
    {
        also: "Poster ratings",
        hint: "Show IMDb, Rotten Tomatoes and Metacritic score badges on every poster in Discover and Catalogs. Also the master switch for RPDB’s rating-embedded posters, if you’ve set a key.",
        key: "enablePosterRatings",
        line: "IMDb and Rotten Tomatoes on posters",
        on: (s) => s.enablePosterRatings === true,
        title: "Poster ratings",
    },
    {
        also: "Streaming availability",
        hint: "The “Also streaming on” row in a title’s details, showing subscription and free services that carry it (via TMDb / JustWatch).",
        key: "enableWatchProviders",
        line: "Which services carry a title",
        on: (s) => s.enableWatchProviders !== false,
        title: "Where to stream",
    },
];
const DETAIL_TILES: FeatureTile[] = [
    {
        also: "Spoiler guard",
        hint: "The watch-ahead alarm: say on a show’s details who is watching it together, and anyone starting an episode another member hasn’t seen triggers a household alert. Off: the section disappears and no alerts fire.",
        key: "enableWatchTogether",
        line: "Warn when someone watches ahead",
        on: (s) => s.enableWatchTogether !== false,
        title: "Spoiler guard",
    },
    {
        also: "Reactions",
        hint: "Thumbs up or down on a title’s details. It feeds what SlickTrax recommends: titles like the ones you liked go up, ones like what you didn’t go down.",
        key: "enableReactions",
        line: "Thumbs up or down that shape picks",
        on: (s) => s.enableReactions !== false,
        title: "Reactions",
    },
    {
        also: "Autoplay trailer",
        hint: "When you open a title, its trailer starts playing instead of waiting for a Play Trailer click.",
        key: "enableAutoplayTrailer",
        line: "Starts the trailer when you open a title",
        on: (s) => s.enableAutoplayTrailer === true,
        title: "Autoplay trailer",
    },
];

export function FeaturesV2({
    arrange,
    sync,
    setSync,
    save,
}: {
    arrange: PageArrange;
    sync: Sync;
    setSync: Dispatch<SetStateAction<Sync>>;
    save: SaveOne;
}) {
    // Same saving as Classic: save it, then tell the rest of the app to re-read.
    const personal = async (key: keyof SyncSettings, v: boolean) => {
        await save(key, v);
        invalidatePersonalFeatures();
    };
    const seasonal = async (v: boolean) => {
        setSync((prev) => ({ ...prev, animeSeasonalRow: v }));
        try {
            await api.updateSyncSettings({ animeSeasonalRow: v });
            toast.success(v ? "Seasonal anime row added to Discover" : "Seasonal anime row hidden");
        } catch {
            toast.error("Could not save that setting");
            setSync((prev) => ({ ...prev, animeSeasonalRow: !v }));
        }
    };
    const tile = (t: FeatureTile) => (
        <V2ToggleTile
            also={t.also}
            hint={t.hint}
            key={t.key}
            line={t.line}
            on={t.on(sync)}
            onChange={(v) => (t.key === "animeSeasonalRow" ? seasonal(v) : personal(t.key, v))}
            title={t.title}
        />
    );
    const autoplayOn = sync.enableAutoplayTrailer === true;
    const sections: Record<string, ReactNode> = {
        catalogs: (
            <ArrangeSection
                arrange={arrange}
                id="catalogs"
                key="catalogs"
                meta={`${sync.enableAutoThemedCatalogs === true ? 1 : 0} of 1 on`}
                noun="section"
                title="Catalogs"
            >
                <V2Tiles wide={3}>
                    <V2ToggleTile
                        also="Auto-generated catalogs"
                        hint="Finds a real taste cluster in your watch history (a genre, or a genre and decade like “90s Action”) and saves it as an actual Catalog, such as “Your 90s Action Pack”. Checked daily; deleting a generated catalog stops it coming back. Off by default."
                        line="Real catalogs from your tastes, checked daily"
                        on={sync.enableAutoThemedCatalogs === true}
                        onChange={(v) => personal("enableAutoThemedCatalogs", v)}
                        title="Made from what you watch"
                    />
                </V2Tiles>
            </ArrangeSection>
        ),
        details: (
            <ArrangeSection
                arrange={arrange}
                id="details"
                key="details"
                meta={`${DETAIL_TILES.filter((t) => t.on(sync)).length + (sync.autoplayTrailerStartMuted === false && autoplayOn ? 1 : 0)} of ${DETAIL_TILES.length + 1} on`}
                noun="section"
                title="A title’s details"
            >
                <V2Tiles wide={3}>
                    {DETAIL_TILES.map(tile)}
                    <V2ToggleTile
                        also="Autoplay with sound"
                        disabled={!autoplayOn}
                        hint="Whether the autoplayed trailer starts muted (the default) or with sound. A Play Trailer click always has sound."
                        line="Only when autoplay is on"
                        on={sync.autoplayTrailerStartMuted === false}
                        onChange={(v) => personal("autoplayTrailerStartMuted", !v)}
                        title="… with sound"
                    />
                </V2Tiles>
            </ArrangeSection>
        ),
        discover: (
            <ArrangeSection
                arrange={arrange}
                id="discover"
                key="discover"
                meta={`${DISCOVER_TILES.filter((t) => t.on(sync)).length} of ${DISCOVER_TILES.length} on`}
                noun="section"
                title="Discover"
            >
                <V2Tiles wide={3}>{DISCOVER_TILES.map(tile)}</V2Tiles>
            </ArrangeSection>
        ),
    };
    return (
        <Sections
            arrange={arrange}
            labels={{ catalogs: "Catalogs", details: "A title’s details", discover: "Discover" }}
            sections={sections}
        />
    );
}

// --------------------------------------------------------------- Security

export const SECURITY_KEYS = ["signin", "danger"];

export interface SecurityProps {
    accountUuid: string | null;
    arrange: PageArrange;
    isPublic: boolean;
    onCopyUuid: () => void;
    onDeleteAccount: () => void;
    onReset: () => void;
    passkeys: {
        list: PasskeyRow[];
        rpId: string | null;
        busy: boolean;
        supported: boolean;
        onAdd: () => void;
        onRemove: (id: string) => void;
    };
    twoFa: {
        enabled: boolean | null;
        setup: { secret: string; qrCodeDataUrl: string } | null;
        setupCode: string;
        setSetupCode: (v: string) => void;
        enabling: boolean;
        startingSetup: boolean;
        onStart: () => void;
        onConfirm: () => void;
        onCancel: () => void;
        disablePrompt: boolean;
        setDisablePrompt: (v: boolean) => void;
        disableCode: string;
        setDisableCode: (v: string) => void;
        disabling: boolean;
        onDisable: () => void;
        regenPrompt: boolean;
        setRegenPrompt: (v: boolean) => void;
        regenCode: string;
        setRegenCode: (v: string) => void;
        regenerating: boolean;
        onRegenerate: () => void;
    };
    uuidCopied: boolean;
}

export function SecurityV2({
    arrange,
    isPublic,
    accountUuid,
    passkeys,
    twoFa,
    uuidCopied,
    onCopyUuid,
    onReset,
    onDeleteAccount,
}: SecurityProps) {
    const digits =
        (setter: (v: string) => void, max: number) => (e: React.ChangeEvent<HTMLInputElement>) =>
            setter(e.target.value.replace(/\D/g, "").slice(0, max));

    const passkeyRow = (
        <V2SetRow
            below={
                passkeys.supported ? (
                    <div className="space-y-2">
                        <p className="text-muted text-xs">
                            A passkey belongs to the exact address you made it on
                            {passkeys.rpId ? (
                                <>
                                    {" "}
                                    (this one is <span className="font-mono">{passkeys.rpId}</span>)
                                </>
                            ) : null}
                            , so add one on each address you sign in from.
                        </p>
                        {passkeys.list.map((pk) => (
                            <div
                                className="flex items-center justify-between gap-3 rounded-xl p-3"
                                key={pk.id}
                                style={{
                                    background: "var(--color-surface-hover)",
                                    border: "1px solid var(--color-surface-border)",
                                }}
                            >
                                <div className="min-w-0">
                                    <p className="truncate font-medium text-default text-sm">
                                        {pk.name}
                                    </p>
                                    <p className="text-muted text-xs">
                                        {pk.rpId ? (
                                            <span className="font-mono">{pk.rpId}</span>
                                        ) : (
                                            "unknown address"
                                        )}
                                        {pk.rpId && passkeys.rpId && pk.rpId !== passkeys.rpId
                                            ? " - not offered on this address"
                                            : ""}
                                        {pk.lastUsedAt
                                            ? ` - last used ${new Date(pk.lastUsedAt).toLocaleDateString()}`
                                            : " - never used"}
                                    </p>
                                </div>
                                <V2Button onClick={() => passkeys.onRemove(pk.id)}>Remove</V2Button>
                            </div>
                        ))}
                    </div>
                ) : undefined
            }
            control={
                passkeys.supported ? (
                    <>
                        <V2Word tone={passkeys.list.length ? "ok" : "off"}>
                            {passkeys.list.length ? `${passkeys.list.length} added` : "None yet"}
                        </V2Word>
                        <V2Button disabled={passkeys.busy} onClick={passkeys.onAdd}>
                            {passkeys.busy ? "Adding…" : "Add"}
                        </V2Button>
                    </>
                ) : (
                    <V2Word tone="off">Not on this browser</V2Word>
                )
            }
            line="Face ID, a fingerprint, a PIN or a security key. A passkey never replaces the password, so losing a device can never lock you out."
            title="Passkeys"
        />
    );

    const codeInput = (
        value: string,
        onChange: (e: React.ChangeEvent<HTMLInputElement>) => void,
        onEnter: () => void,
        placeholder: string,
        label: string
    ) => (
        <input
            aria-label={label}
            autoFocus
            className="input-base w-40 px-3 py-2 font-mono text-sm"
            inputMode="numeric"
            onChange={onChange}
            onKeyDown={(e) => {
                if (e.key === "Enter") {
                    onEnter();
                }
            }}
            placeholder={placeholder}
            type="text"
            value={value}
        />
    );

    let twoFaControl: ReactNode = null;
    let twoFaBelow: ReactNode = null;
    if (twoFa.enabled === null) {
        twoFaControl = <V2Word tone="off">Loading…</V2Word>;
    } else if (twoFa.setup) {
        twoFaBelow = (
            <div className="space-y-4">
                <div className="flex flex-col items-start gap-4 sm:flex-row">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        alt="2FA QR code"
                        className="h-40 w-40 shrink-0 rounded-lg border border-default bg-white p-2"
                        height={160}
                        src={twoFa.setup.qrCodeDataUrl}
                        width={160}
                    />
                    <div className="min-w-0 space-y-2">
                        <p className="text-default text-sm">
                            Scan this with your authenticator app (Google Authenticator, Authy,
                            1Password, etc.), or enter the code manually:
                        </p>
                        <code className="block break-all rounded border border-default bg-subtle px-2 py-1.5 font-mono text-muted text-xs">
                            {twoFa.setup.secret}
                        </code>
                    </div>
                </div>
                <div>
                    <label
                        className="mb-1.5 block font-medium text-default text-sm"
                        htmlFor="account-verify-code"
                    >
                        Enter the 6-digit code it shows
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            autoFocus
                            className="input-base w-32 px-3 py-2 font-mono text-sm tracking-widest"
                            id="account-verify-code"
                            inputMode="numeric"
                            onChange={digits(twoFa.setSetupCode, 6)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    twoFa.onConfirm();
                                }
                            }}
                            placeholder="123456"
                            type="text"
                            value={twoFa.setupCode}
                        />
                        <V2Button
                            disabled={twoFa.setupCode.length !== 6 || twoFa.enabling}
                            onClick={twoFa.onConfirm}
                            primary
                        >
                            {twoFa.enabling ? "Checking…" : "Confirm"}
                        </V2Button>
                        <V2Button disabled={twoFa.enabling} onClick={twoFa.onCancel}>
                            Cancel
                        </V2Button>
                    </div>
                </div>
            </div>
        );
    } else if (twoFa.enabled) {
        twoFaControl = (
            <>
                <V2Word>On</V2Word>
                {!(twoFa.disablePrompt || twoFa.regenPrompt) && (
                    <>
                        <V2Button onClick={() => twoFa.setRegenPrompt(true)}>
                            New backup codes
                        </V2Button>
                        <DangerButton onClick={() => twoFa.setDisablePrompt(true)}>
                            Turn off
                        </DangerButton>
                    </>
                )}
            </>
        );
        if (twoFa.disablePrompt) {
            twoFaBelow = (
                <div className="flex flex-wrap items-center gap-2">
                    {codeInput(
                        twoFa.disableCode,
                        digits(twoFa.setDisableCode, 8),
                        twoFa.onDisable,
                        "Code or backup code",
                        "Code or backup code"
                    )}
                    <DangerButton
                        disabled={!twoFa.disableCode.trim() || twoFa.disabling}
                        onClick={twoFa.onDisable}
                    >
                        {twoFa.disabling ? "Turning off…" : "Confirm turn off"}
                    </DangerButton>
                    <V2Button
                        disabled={twoFa.disabling}
                        onClick={() => {
                            twoFa.setDisablePrompt(false);
                            twoFa.setDisableCode("");
                        }}
                    >
                        Cancel
                    </V2Button>
                </div>
            );
        } else if (twoFa.regenPrompt) {
            twoFaBelow = (
                <div className="flex flex-wrap items-center gap-2">
                    {codeInput(
                        twoFa.regenCode,
                        digits(twoFa.setRegenCode, 8),
                        twoFa.onRegenerate,
                        "Current code",
                        "Current code"
                    )}
                    <V2Button
                        disabled={!twoFa.regenCode.trim() || twoFa.regenerating}
                        onClick={twoFa.onRegenerate}
                        primary
                    >
                        {twoFa.regenerating ? "Making…" : "Confirm"}
                    </V2Button>
                    <V2Button
                        disabled={twoFa.regenerating}
                        onClick={() => {
                            twoFa.setRegenPrompt(false);
                            twoFa.setRegenCode("");
                        }}
                    >
                        Cancel
                    </V2Button>
                </div>
            );
        }
    } else {
        twoFaControl = (
            <>
                <V2Word tone="off">Off</V2Word>
                <V2Button disabled={twoFa.startingSetup} onClick={twoFa.onStart} primary>
                    {twoFa.startingSetup ? "Starting…" : "Turn on"}
                </V2Button>
            </>
        );
    }

    const sections: Record<string, ReactNode> = {
        danger: (
            <ArrangeSection
                arrange={arrange}
                id="danger"
                key="danger"
                meta={isPublic ? "reset or delete" : "reset"}
                noun="section"
                title="Danger zone"
            >
                <V2Rows>
                    <V2SetRow
                        also="Reset All Settings"
                        control={<DangerButton onClick={onReset}>Reset</DangerButton>}
                        line="Put every setting back to its default"
                        title="Reset all settings"
                    />
                    {isPublic && (
                        <V2SetRow
                            also="Delete Account"
                            control={
                                <DangerButton onClick={onDeleteAccount}>
                                    Delete account
                                </DangerButton>
                            }
                            line="Permanently delete your SlickSync account and everything in it"
                            title="Delete account"
                        />
                    )}
                </V2Rows>
            </ArrangeSection>
        ),
        signin: (
            <ArrangeSection
                arrange={arrange}
                id="signin"
                key="signin"
                noun="section"
                title="Signing in"
            >
                <V2Rows>
                    {passkeyRow}
                    <V2SetRow
                        also="Two-Factor Authentication"
                        below={twoFaBelow}
                        control={twoFaControl}
                        line={
                            twoFa.enabled
                                ? "You’ll be asked for a code from your authenticator app each time you sign in."
                                : "Ask for a code from an authenticator app when you sign in, on top of your password."
                        }
                        title="Two-step sign-in"
                    />
                    {isPublic && accountUuid && (
                        <V2SetRow
                            below={
                                <div
                                    className="truncate rounded-xl px-3 py-2 font-mono text-default text-sm"
                                    style={{
                                        background: "var(--color-surface-hover)",
                                        border: "1px solid var(--color-surface-border)",
                                    }}
                                >
                                    {accountUuid}
                                </div>
                            }
                            control={
                                <V2Button
                                    icon={
                                        uuidCopied ? (
                                            <CheckIcon className="h-4 w-4" />
                                        ) : (
                                            <ClipboardDocumentIcon className="h-4 w-4" />
                                        )
                                    }
                                    onClick={onCopyUuid}
                                >
                                    {uuidCopied ? "Copied" : "Copy"}
                                </V2Button>
                            }
                            line="What you sign in with. Keep it handy for support."
                            title="Account ID"
                        />
                    )}
                </V2Rows>
            </ArrangeSection>
        ),
    };
    return (
        <Sections
            arrange={arrange}
            labels={{ danger: "Danger zone", signin: "Signing in" }}
            sections={sections}
        />
    );
}
