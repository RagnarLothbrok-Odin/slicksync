"use client";

// The "Open titles with" list: pick the app this device opens titles in,
// "Any app (through a Shortcut)" and - on a real Jellyfin or AIOMetadata 4.0
// - "Play on a device". The inside of a panel, so the admin's title popup
// (OpenWithButton, in a ContextMenu) and a member's Continue Watching card
// (in an AnchoredPopup) show the very same thing.

import { CheckIcon, PlayIcon } from "@heroicons/react/24/outline";
import { Fragment, useState } from "react";
import {
    OPEN_WITH_APPS,
    type OpenTargets,
    type OpenWithApp,
    type OpenWithAppId,
    rememberedShortcut,
    rememberShortcut,
    SHORTCUT_APP,
    WEB_APP,
} from "@/lib/openWith";

const row =
    "w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-surface-hover text-left";

// The servers Play on a device goes through, in the order they're listed.
const DEVICE_KINDS = [
    { kind: "jellyfin", label: "JELLYFIN" },
    { kind: "aiometadata", label: "AIOMETADATA" },
] as const;

type Device = OpenTargets["devices"][number];

/** "Play on a device": one heading per kind of server the devices play
 *  through. Also the whole of the TV title popup's Play on a device list. */
export function PlayOnDeviceList({
    devices,
    onPlayOn,
}: {
    devices: Device[];
    onPlayOn: (device: Device) => void;
}) {
    return (
        <>
            {DEVICE_KINDS.map(({ kind, label }) => {
                const list = devices.filter(
                    (d) => (d.kind === "aiometadata" ? "aiometadata" : "jellyfin") === kind
                );
                if (!list.length) {
                    return null;
                }
                return (
                    <Fragment key={kind}>
                        <div className="px-2 pt-2.5 pb-1 text-[12px] text-muted tracking-wide">
                            PLAY ON A DEVICE · {label}
                        </div>
                        {list.map((d) => (
                            <button
                                className={row}
                                key={`${d.address}|${d.sessionId}`}
                                onClick={() => onPlayOn(d)}
                                type="button"
                            >
                                <span
                                    className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] text-white"
                                    style={{ background: "var(--color-success)" }}
                                >
                                    <PlayIcon className="h-3.5 w-3.5" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] text-default">
                                        {d.device}
                                    </span>
                                    <span className="block truncate text-[13px] text-muted">
                                        {[d.client, d.person].filter(Boolean).join(" · ")}
                                    </span>
                                </span>
                            </button>
                        ))}
                    </Fragment>
                );
            })}
        </>
    );
}

export function OpenWithPicker({
    targets,
    apps,
    currentId,
    onPick,
    onShortcutSaved,
    onPlayOn,
    hrefFor,
}: {
    targets: OpenTargets;
    /** The apps that can open this title (availableApps). */
    apps: OpenWithApp[];
    /** The one ticked: this device's pick, when it can open the title. */
    currentId: OpenWithAppId | null;
    onPick: (id: OpenWithAppId) => void;
    /** Where each app opens this title. Given, picking an app opens it there
     *  too - as a plain link, since an app address opened from script is
     *  unreliable on phones. */
    hrefFor?: (id: OpenWithAppId) => string | null;
    /** The Shortcut's names were just saved, so lists built from them are stale. */
    onShortcutSaved: () => void;
    onPlayOn: (device: OpenTargets["devices"][number]) => void;
}) {
    const [setup, setSetup] = useState(false);
    // The Shortcut's names while they're being typed.
    const [scDraft, setScDraft] = useState({ app: "", shortcut: "" });

    const startShortcut = () => {
        const sc = rememberedShortcut();
        setScDraft({ app: sc?.app || "", shortcut: sc?.shortcut || "" });
        setSetup(true);
    };
    const saveShortcut = () => {
        const app = scDraft.app.trim();
        const shortcut = scDraft.shortcut.trim() || (app ? `Open ${app}` : "");
        if (!shortcut) {
            return;
        }
        rememberShortcut({ app: app || "your app", shortcut });
        onShortcutSaved();
        onPick("shortcut");
    };

    if (setup) {
        return (
            <div className="px-2 py-1">
                <div className="font-semibold text-[15px] text-default">
                    Any app (through a Shortcut)
                </div>
                <div className="mb-2 text-[13px] text-muted">Remembered on this device only</div>
                <label className="mb-1 block text-[13px] text-muted" htmlFor="shortcut-app-name">
                    App name, for the button
                </label>
                <input
                    className="input-base mb-2.5 w-full px-3 py-2 text-[15px]"
                    id="shortcut-app-name"
                    onChange={(e) => setScDraft((d) => ({ ...d, app: e.target.value }))}
                    placeholder="Odin"
                    value={scDraft.app}
                />
                <label className="mb-1 block text-[13px] text-muted" htmlFor="shortcut-name">
                    Shortcut name
                </label>
                <input
                    className="input-base w-full px-3 py-2 text-[15px]"
                    id="shortcut-name"
                    onChange={(e) => setScDraft((d) => ({ ...d, shortcut: e.target.value }))}
                    placeholder={scDraft.app ? `Open ${scDraft.app}` : "Open Odin"}
                    value={scDraft.shortcut}
                />
                <div className="mt-3 text-[13px] text-muted leading-relaxed">
                    <span className="font-medium text-default">Make the Shortcut once:</span>
                    <br />
                    1. Open the Shortcuts app and tap +.
                    <br />
                    2. Add the action <span className="font-medium text-default">Open App</span> and
                    choose {scDraft.app.trim() || "the app"}.<br />
                    3. Name it{" "}
                    <span className="font-medium text-default">
                        {scDraft.shortcut.trim() ||
                            (scDraft.app.trim() ? `Open ${scDraft.app.trim()}` : "Open Odin")}
                    </span>
                    .
                </div>
                <div className="mt-3 flex justify-end gap-2">
                    <button
                        className="rounded-lg px-3 text-default hover:bg-surface-hover"
                        onClick={() => setSetup(false)}
                        type="button"
                    >
                        Back
                    </button>
                    <button
                        className="rounded-lg px-3 font-semibold text-white disabled:opacity-50"
                        disabled={!(scDraft.app.trim() || scDraft.shortcut.trim())}
                        onClick={saveShortcut}
                        style={{ background: "var(--color-primary-solid)" }}
                        type="button"
                    >
                        Use it
                    </button>
                </div>
            </div>
        );
    }

    return (
        <>
            <div className="px-2 pt-1 pb-2">
                <div className="font-semibold text-[15px] text-default">Open titles with</div>
                <div className="text-[13px] text-muted">
                    Your pick is remembered on this device only - each phone, tablet or TV keeps its
                    own
                </div>
            </div>
            {[...OPEN_WITH_APPS, WEB_APP]
                .filter((a) => apps.some((x) => x.id === a.id))
                .map((a) => {
                    const inner = (
                        <>
                            <span
                                className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] font-extrabold text-white text-xs"
                                style={{ background: a.color }}
                            >
                                {a.letter}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[15px] text-default">
                                    {a.name}
                                </span>
                                <span className="block truncate text-[13px] text-muted">
                                    {a.platforms}
                                </span>
                            </span>
                            {a.id === currentId && (
                                <CheckIcon
                                    className="h-4 w-4 shrink-0"
                                    style={{ color: "var(--color-primary)" }}
                                />
                            )}
                        </>
                    );
                    const cls = `${row} ${a.id === currentId ? "bg-surface-hover" : ""}`;
                    const href = hrefFor?.(a.id) || null;
                    if (href) {
                        const page = /^https?:/i.test(href);
                        return (
                            <a
                                className={cls}
                                href={href}
                                key={a.id}
                                onClick={() => onPick(a.id)}
                                rel={page ? "noopener noreferrer" : undefined}
                                target={page ? "_blank" : undefined}
                            >
                                {inner}
                            </a>
                        );
                    }
                    return (
                        <button
                            className={cls}
                            key={a.id}
                            onClick={() => onPick(a.id)}
                            type="button"
                        >
                            {inner}
                        </button>
                    );
                })}
            {(targets.servers?.length ?? 0) > 0 && (
                <button
                    className={`${row} ${currentId === "shortcut" ? "bg-surface-hover" : ""}`}
                    onClick={startShortcut}
                    type="button"
                >
                    <span
                        className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] font-extrabold text-white text-xs"
                        style={{ background: SHORTCUT_APP.color }}
                    >
                        {SHORTCUT_APP.letter}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] text-default">
                            {currentId === "shortcut"
                                ? `${rememberedShortcut()?.app || "Your app"} (through a Shortcut)`
                                : SHORTCUT_APP.name}
                        </span>
                        <span className="block truncate text-[13px] text-muted">
                            {SHORTCUT_APP.platforms}
                        </span>
                    </span>
                    {currentId === "shortcut" && (
                        <CheckIcon
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--color-primary)" }}
                        />
                    )}
                </button>
            )}
            <PlayOnDeviceList devices={targets.devices} onPlayOn={onPlayOn} />
            {apps.some((a) => a.id === "swiftfin" || a.id === "streamyfin") && (
                <div className="mt-1.5 border-default border-t px-2 pt-2 text-[13px] text-muted">
                    The app needs to be signed in to that server already.
                </div>
            )}
        </>
    );
}
