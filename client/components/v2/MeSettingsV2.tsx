"use client";

// A person's Settings in the v2 page design: short rows grouped into You,
// Appearance, Privacy, Notifications and Apps that track for you. Deleting the
// account sits folded at the bottom, still behind its confirmation. Each group
// can be moved, folded and hidden.

import {
    ArrowPathIcon,
    BeakerIcon,
    ClipboardDocumentIcon,
    EyeIcon,
    EyeSlashIcon,
} from "@heroicons/react/24/outline";
import { type ReactNode, useState } from "react";
import { ToggleSwitch } from "@/components/ui";
import { ArrangeBar, ArrangeButton, ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import {
    type PageArrange,
    useCwFirst,
    useCwProgress,
    useCwTime,
    useCwWho,
    useFoldArrows,
    useNameFolds,
    useNowPlayingProgress,
    useNowPlayingWho,
    useOutNow,
    usePageDesign,
} from "@/lib/arrange";
import { useLayoutMode } from "@/lib/layout-mode";
import { useDefaultViewMode } from "@/lib/viewMode";
import { MeHead, MeRow, MeRows, MeSeg } from "./MeBits";
import { V2Button } from "./V2Bits";

export const SETTINGS_SECTIONS = [
    "you",
    "appearance",
    "privacy",
    "notifications",
    "apps",
    "leave",
] as const;
const LABELS: Record<string, string> = {
    appearance: "Appearance",
    apps: "Apps that track for you",
    leave: "Leave SlickSync",
    notifications: "Notifications",
    privacy: "Privacy",
    you: "You",
};

export interface SettingsV2Props {
    // Apps that track for you
    apiKey: {
        value: string | null;
        masked: string;
        visible: boolean;
        toggleVisible: () => void;
        copy: () => void;
        generate: () => void;
        generating: boolean;
        scrobbleUrl: string;
    };
    arrange: PageArrange;
    expires: string | null;
    exportData: { busy: boolean; run: () => void };
    /** "Update my rows when catalogs change" - renders nothing without SlickTrax. */
    followCatalogs?: ReactNode;
    groupName?: string | null;
    historyImport: ReactNode;
    memberSince: string;
    // Leave
    onDelete: () => void;
    // You
    picture: ReactNode;
    providerLabel: string;
    publicStats: {
        loaded: boolean;
        enabled: boolean;
        busy: boolean;
        url: string | null;
        toggle: () => void;
        copy: () => void;
    };
    // Notifications
    pushRow: ReactNode;
    themeGrid: ReactNode;
    // Appearance
    themeName: string;
    // Privacy
    visibility: { loaded: boolean; isPublic: boolean; busy: boolean; toggle: () => void };
    watchNotify: { loaded: boolean; on: boolean; busy: boolean; toggle: () => void };
    webhook: {
        url: string;
        setUrl: (v: string) => void;
        save: () => void;
        test: () => void;
        testing: boolean;
    };
}

export function MeSettingsV2(p: SettingsV2Props) {
    const { layoutMode, setLayoutMode } = useLayoutMode();
    const { design, setDesign } = usePageDesign();
    const { where, setWhere } = useNowPlayingWho();
    const { where: cwWhere, setWhere: setCwWhere } = useCwTime();
    const { where: cwWho, setWhere: setCwWho } = useCwWho();
    const { where: cwProgress, setWhere: setCwProgress } = useCwProgress();
    const { first: cwFirst, setFirst: setCwFirst } = useCwFirst();
    const { place: outNow, setPlace: setOutNow } = useOutNow();
    const { where: npProgress, setWhere: setNpProgress } = useNowPlayingProgress();
    const { shown: arrows, setShown: setArrows } = useFoldArrows();
    const { on: nameTap, setOn: setNameTap } = useNameFolds();
    const { viewMode, setViewMode, isPhone } = useDefaultViewMode();
    const [themesOpen, setThemesOpen] = useState(false);

    const section = (key: string): ReactNode => {
        switch (key) {
            case "you":
                return (
                    <ArrangeSection
                        arrange={p.arrange}
                        id={key}
                        key={key}
                        noun="section"
                        title="You"
                    >
                        <MeRows>
                            <MeRow line="Shown on your account button" title="Your picture">
                                {p.picture}
                            </MeRow>
                            <MeRow line={`Member since ${p.memberSince}`} title="Group">
                                <b className="text-[14px]">{p.groupName || "No group"}</b>
                            </MeRow>
                            <MeRow
                                line={
                                    p.expires
                                        ? "When your access ends"
                                        : "Your access doesn’t run out"
                                }
                                title="Access"
                            >
                                {p.expires ? (
                                    <b
                                        className="text-[14px]"
                                        style={{ color: "var(--color-warning)" }}
                                    >
                                        {p.expires}
                                    </b>
                                ) : (
                                    <span className="text-[13px] text-muted">Never ends</span>
                                )}
                            </MeRow>
                            {p.followCatalogs}
                        </MeRows>
                        <p className="mt-2.5 text-[12.5px] text-muted">
                            Your name and email come from your {p.providerLabel} account. To change
                            them, change them in {p.providerLabel}.
                        </p>
                    </ArrangeSection>
                );
            case "appearance":
                return (
                    <ArrangeSection
                        arrange={p.arrange}
                        id={key}
                        key={key}
                        noun="section"
                        title="Appearance"
                    >
                        <MeRows>
                            <MeRow line={p.themeName} title="Theme">
                                <V2Button onClick={() => setThemesOpen((v) => !v)}>
                                    {themesOpen ? "Done" : "Change"}
                                </V2Button>
                            </MeRow>
                            {themesOpen && (
                                <div
                                    className="border-t py-3"
                                    style={{ borderColor: "var(--color-surface-border)" }}
                                >
                                    {p.themeGrid}
                                </div>
                            )}
                            <MeRow line="Top Navi or the sidebar" title="Layout">
                                <MeSeg
                                    onChange={setLayoutMode}
                                    options={[
                                        { key: "nebula", label: "Top Navi" },
                                        { key: "current", label: "Sidebar" },
                                    ]}
                                    value={layoutMode}
                                />
                            </MeRow>
                            <MeRow
                                line="Your app and room: under the picture, or on it"
                                title="Now Playing"
                            >
                                <MeSeg
                                    onChange={(w) => setWhere(w === "on" ? "on" : "under")}
                                    options={[
                                        { key: "under", label: "Under" },
                                        { key: "on", label: "On the picture" },
                                    ]}
                                    value={where}
                                />
                            </MeRow>
                            <MeRow
                                line="How far in and when it ends: on the picture, or under it"
                                title="Now Playing progress"
                            >
                                <MeSeg
                                    onChange={(w) => setNpProgress(w === "under" ? "under" : "on")}
                                    options={[
                                        { key: "on", label: "On the picture" },
                                        { key: "under", label: "Under" },
                                    ]}
                                    value={npProgress}
                                />
                            </MeRow>
                            <MeRow
                                line="Your app and profile: under the card, or on its picture"
                                title="Continue Watching"
                            >
                                <MeSeg
                                    onChange={(w) => setCwWho(w === "on" ? "on" : "under")}
                                    options={[
                                        { key: "under", label: "Under" },
                                        { key: "on", label: "On the picture" },
                                    ]}
                                    value={cwWho}
                                />
                            </MeRow>
                            <MeRow
                                line="How far in and where they stopped: on the picture, or under it"
                                title="Continue Watching progress"
                            >
                                <MeSeg
                                    onChange={(w) => setCwProgress(w === "under" ? "under" : "on")}
                                    options={[
                                        { key: "on", label: "On the picture" },
                                        { key: "under", label: "Under" },
                                    ]}
                                    value={cwProgress}
                                />
                            </MeRow>
                            <MeRow
                                line="Time left: on the picture, or under it with the episode name"
                                title="Continue Watching time left"
                            >
                                <MeSeg
                                    onChange={(w) => setCwWhere(w === "under" ? "under" : "on")}
                                    options={[
                                        { key: "on", label: "On the picture" },
                                        { key: "under", label: "Under" },
                                    ]}
                                    value={cwWhere}
                                />
                            </MeRow>
                            <MeRow
                                line="The latest title: one wide banner, or the same size as the rest"
                                title="Continue Watching first card"
                            >
                                <MeSeg
                                    onChange={(f) => setCwFirst(f === "wide" ? "wide" : "same")}
                                    options={[
                                        { key: "wide", label: "Wide" },
                                        { key: "same", label: "Same size" },
                                    ]}
                                    value={cwFirst}
                                />
                            </MeRow>
                            <MeRow
                                line="An episode that is out: a tag in the card’s corner, or a label above the poster"
                                title="Out now"
                            >
                                <MeSeg
                                    onChange={(placement) =>
                                        setOutNow(placement === "above" ? "above" : "corner")
                                    }
                                    options={[
                                        { key: "corner", label: "Corner" },
                                        { key: "above", label: "Above the poster" },
                                    ]}
                                    value={outNow}
                                />
                            </MeRow>
                            <MeRow
                                line="The arrow beside each section’s name. Hidden by default; they always show while arranging"
                                title="Fold arrows"
                            >
                                <MeSeg
                                    onChange={(v) => setArrows(v === "hide" ? "hide" : "show")}
                                    options={[
                                        { key: "show", label: "Show" },
                                        { key: "hide", label: "Hide" },
                                    ]}
                                    value={arrows}
                                />
                            </MeRow>
                            <MeRow
                                line="Tapping a section’s name, its count or “folded” folds and unfolds it"
                                title="Tap a name to fold"
                            >
                                <MeSeg
                                    onChange={(v) => setNameTap(v === "on")}
                                    options={[
                                        { key: "on", label: "On" },
                                        { key: "off", label: "Off" },
                                    ]}
                                    value={nameTap ? "on" : "off"}
                                />
                            </MeRow>
                            <MeRow
                                line={
                                    isPhone
                                        ? "How Activity and Library show your titles. Phones always use grid."
                                        : "How Activity and Library show your titles. Starts on grid."
                                }
                                title="Grid or list"
                            >
                                <MeSeg
                                    onChange={(v) => {
                                        if (!(isPhone && v === "list")) {
                                            setViewMode(v === "list" ? "list" : "grid");
                                        }
                                    }}
                                    options={[
                                        { key: "grid", label: "Grid" },
                                        { key: "list", label: "List" },
                                    ]}
                                    value={viewMode}
                                />
                            </MeRow>
                            <MeRow line="Classic, or v2’s grouped sections" title="Page design">
                                <MeSeg
                                    onChange={(d) => setDesign(d === "v2" ? "v2" : "classic")}
                                    options={[
                                        { key: "classic", label: "Classic" },
                                        { key: "v2", label: "v2" },
                                    ]}
                                    value={design}
                                />
                            </MeRow>
                        </MeRows>
                    </ArrangeSection>
                );
            case "privacy":
                return (
                    <ArrangeSection
                        arrange={p.arrange}
                        id={key}
                        key={key}
                        noun="section"
                        title="Privacy"
                    >
                        <MeRows>
                            {p.visibility.loaded && (
                                <MeRow
                                    line={
                                        p.visibility.isPublic
                                            ? "Everyone in your household"
                                            : "Only you"
                                    }
                                    title="Who sees what you watch"
                                >
                                    <MeSeg
                                        onChange={(v) => {
                                            if (
                                                (v === "household") !== p.visibility.isPublic &&
                                                !p.visibility.busy
                                            ) {
                                                p.visibility.toggle();
                                            }
                                        }}
                                        options={[
                                            { key: "me", label: "Only me" },
                                            { key: "household", label: "Household" },
                                        ]}
                                        value={p.visibility.isPublic ? "household" : "me"}
                                    />
                                </MeRow>
                            )}
                            {p.publicStats.loaded && (
                                <MeRow
                                    line={
                                        p.publicStats.enabled
                                            ? "Anyone with the link can see your watch stats, no sign-in needed"
                                            : "A link anyone can open, no sign-in needed"
                                    }
                                    title="Public stats page"
                                >
                                    {p.publicStats.enabled && p.publicStats.url && (
                                        <>
                                            <code
                                                className="max-w-[200px] truncate rounded px-2 py-1 text-xs"
                                                style={{
                                                    background: "var(--color-subtle)",
                                                    color: "var(--color-text)",
                                                }}
                                            >
                                                {p.publicStats.url}
                                            </code>
                                            <V2Button onClick={p.publicStats.copy}>Copy</V2Button>
                                        </>
                                    )}
                                    <ToggleSwitch
                                        checked={p.publicStats.enabled}
                                        disabled={p.publicStats.busy}
                                        onChange={p.publicStats.toggle}
                                        title="Public stats page"
                                    />
                                </MeRow>
                            )}
                            <MeRow
                                line="Download your watch history and the household watchlist as a file"
                                title="Your data"
                            >
                                <V2Button disabled={p.exportData.busy} onClick={p.exportData.run}>
                                    {p.exportData.busy ? "Exporting…" : "Download"}
                                </V2Button>
                            </MeRow>
                        </MeRows>
                        {p.historyImport}
                    </ArrangeSection>
                );
            case "notifications":
                return (
                    <ArrangeSection
                        arrange={p.arrange}
                        id={key}
                        key={key}
                        noun="section"
                        title="Notifications"
                    >
                        {p.pushRow}
                        <div className="mt-3">
                            <MeRows>
                                {p.watchNotify.loaded && (
                                    <MeRow
                                        line="Tell people (Discord and push) when you start or finish something"
                                        title="Watch notifications"
                                    >
                                        <span
                                            className="font-medium text-[13px]"
                                            style={{
                                                color: p.watchNotify.on
                                                    ? "var(--color-success, #22c55e)"
                                                    : "var(--color-text-muted)",
                                            }}
                                        >
                                            {p.watchNotify.on ? "On" : "Off"}
                                        </span>
                                        <ToggleSwitch
                                            checked={p.watchNotify.on}
                                            disabled={p.watchNotify.busy}
                                            onChange={p.watchNotify.toggle}
                                            title="Watch notifications"
                                        />
                                    </MeRow>
                                )}
                                <MeRow
                                    line="Your own channel for share notifications. Set it and your watch notifications go here too; leave it blank to keep the shared channel."
                                    stack
                                    title="Discord"
                                >
                                    <div className="flex w-full gap-2">
                                        <input
                                            aria-label="Discord webhook"
                                            className="min-w-0 flex-1 rounded-lg px-3 py-2 text-sm"
                                            onBlur={() => {
                                                if (p.webhook.url) {
                                                    p.webhook.save();
                                                }
                                            }}
                                            onChange={(e) => p.webhook.setUrl(e.target.value)}
                                            placeholder="https://discord.com/api/webhooks/…"
                                            style={{
                                                background: "var(--color-surface-elevated)",
                                                border: "1px solid var(--color-surface-border)",
                                                color: "var(--color-text)",
                                            }}
                                            type="url"
                                            value={p.webhook.url}
                                        />
                                        <V2Button
                                            disabled={p.webhook.testing || !p.webhook.url.trim()}
                                            icon={
                                                p.webhook.testing ? (
                                                    <ArrowPathIcon className="h-4 w-4 animate-spin" />
                                                ) : (
                                                    <BeakerIcon className="h-4 w-4" />
                                                )
                                            }
                                            onClick={p.webhook.test}
                                        >
                                            Test
                                        </V2Button>
                                    </div>
                                </MeRow>
                            </MeRows>
                        </div>
                    </ArrangeSection>
                );
            case "apps":
                return (
                    <ArrangeSection
                        arrange={p.arrange}
                        id={key}
                        key={key}
                        noun="section"
                        title="Apps that track for you"
                    >
                        <MeRows>
                            <MeRow
                                line="For your metrics and for scrobbling from other apps"
                                stack
                                title="Your API key"
                            >
                                <div className="flex w-full flex-wrap gap-2">
                                    <div
                                        className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg px-3 py-2"
                                        style={{
                                            background: "var(--color-surface-elevated)",
                                            border: "1px solid var(--color-surface-border)",
                                        }}
                                    >
                                        <code className="min-w-0 flex-1 break-all font-mono text-muted text-sm">
                                            {p.apiKey.masked}
                                        </code>
                                        <button
                                            aria-label={p.apiKey.visible ? "Hide key" : "Show key"}
                                            className="rounded p-1 text-muted"
                                            onClick={p.apiKey.toggleVisible}
                                            title={p.apiKey.visible ? "Hide" : "Show"}
                                            type="button"
                                        >
                                            {p.apiKey.visible ? (
                                                <EyeSlashIcon className="h-4 w-4" />
                                            ) : (
                                                <EyeIcon className="h-4 w-4" />
                                            )}
                                        </button>
                                        <button
                                            aria-label="Copy key"
                                            className="rounded p-1 text-muted"
                                            disabled={!p.apiKey.value}
                                            onClick={p.apiKey.copy}
                                            title="Copy"
                                            type="button"
                                        >
                                            <ClipboardDocumentIcon className="h-4 w-4" />
                                        </button>
                                    </div>
                                    <V2Button
                                        disabled={p.apiKey.generating}
                                        icon={
                                            <ArrowPathIcon
                                                className={`h-4 w-4 ${p.apiKey.generating ? "animate-spin" : ""}`}
                                            />
                                        }
                                        onClick={p.apiKey.generate}
                                    >
                                        {p.apiKey.value ? "Rotate" : "Generate"}
                                    </V2Button>
                                </div>
                            </MeRow>
                            <MeRow
                                line={
                                    <>
                                        Apps that can scrobble to a Trakt-compatible server (Infuse,
                                        Kodi’s Trakt add-on and others) can write into your
                                        SlickTrax history. Point the app’s custom Trakt server at{" "}
                                        <code
                                            className="rounded px-1 py-0.5"
                                            style={{ background: "var(--color-surface-elevated)" }}
                                        >
                                            {p.apiKey.scrobbleUrl}
                                        </code>{" "}
                                        and use your API key as the token.
                                    </>
                                }
                                title="Scrobble from other apps"
                            />
                        </MeRows>
                    </ArrangeSection>
                );
            default:
                return (
                    <ArrangeSection
                        arrange={p.arrange}
                        id={key}
                        key={key}
                        meta="delete your account"
                        noun="section"
                        title="Leave SlickSync"
                    >
                        <div
                            className="v2-box v2-box-pad flex flex-wrap items-center gap-4"
                            style={{ background: "var(--color-error-muted)" }}
                        >
                            <div className="min-w-[200px] flex-1">
                                <div className="font-semibold text-[14.5px] text-default">
                                    Delete my account
                                </div>
                                <div className="mt-0.5 text-[12.5px] text-muted">
                                    Deletes your own watch history, watchlist and account. It
                                    doesn’t touch the shared addons, groups or anyone else’s data.
                                    There is no undo.
                                </div>
                            </div>
                            <button
                                className="v2-btn"
                                onClick={p.onDelete}
                                style={{ color: "var(--color-error, #ef4444)" }}
                                type="button"
                            >
                                Delete account
                            </button>
                        </div>
                    </ArrangeSection>
                );
        }
    };

    return (
        <div>
            <MeHead
                actions={<ArrangeButton arrange={p.arrange} />}
                sub="Your own preferences"
                title="Settings"
            />
            <ArrangeBar arrange={p.arrange} />
            {p.arrange.shown.map((k) => section(k))}
            <HiddenTray arrange={p.arrange} labelOf={(id) => LABELS[id] || id} />
        </div>
    );
}
