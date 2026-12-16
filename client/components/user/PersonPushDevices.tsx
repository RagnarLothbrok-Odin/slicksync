"use client";

// "Your devices", under the notifications switch on a person's Settings page:
// every device that gets their alerts, as tiles, so each can be given a name
// ("Kitchen tablet") or removed. Folded away until opened. Rename turns the
// tile itself into the name box (no popup); the bin removes it after asking.
// Their own devices only, whichever sign-in they have - notifications belong to
// the person, not to Stremio, Nuvio, Jellyfin or AIOStreams.

import {
    ChevronDownIcon,
    ChevronRightIcon,
    ComputerDesktopIcon,
    DevicePhoneMobileIcon,
    PencilIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { useEffect, useState } from "react";
import { Button, ConfirmModal, Input } from "@/components/ui";
import { Glide } from "@/components/ui/Glide";
import { toast } from "@/components/ui/Toast";
import { formatRelativeTime } from "@/lib/relativeTime";
import { type PersonPushDevice, userPush } from "@/lib/user-api";

// A friendly guess from the browser's own description, for a device that has
// never been named.
export function guessDeviceName(userAgent: string | null): string {
    if (!userAgent) {
        return "Unknown device";
    }
    const ua = userAgent;
    const browser = /Firefox/.test(ua)
        ? "Firefox"
        : /Edg\//.test(ua)
          ? "Edge"
          : /Chrome|CriOS/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : "Browser";
    if (/iPhone|iPod/.test(ua)) {
        return `iPhone - ${browser}`;
    }
    if (/iPad/.test(ua)) {
        return `iPad - ${browser}`;
    }
    if (/Android/.test(ua)) {
        return `Android - ${browser}`;
    }
    if (/Macintosh/.test(ua)) {
        return `Mac - ${browser}`;
    }
    if (/Windows/.test(ua)) {
        return `Windows - ${browser}`;
    }
    if (/Linux/.test(ua)) {
        return `Linux - ${browser}`;
    }
    return browser;
}
const isPhone = (ua: string | null) => !!ua && /iPhone|iPad|iPod|Android/.test(ua);
export const nameOf = (d: Pick<PersonPushDevice, "label" | "userAgent">) =>
    d.label || guessDeviceName(d.userAgent);

function seenLine(d: PersonPushDevice): string {
    const seen = formatRelativeTime(d.lastSeenAt);
    if (seen) {
        return `Last seen ${seen.charAt(0).toLowerCase()}${seen.slice(1)}`;
    }
    return `Added ${new Date(d.createdAt).toLocaleDateString()}`;
}

export function PersonPushDevices({
    userId,
    authKey,
    refreshKey,
    onRemoved,
}: {
    userId: string | null;
    authKey: string | null;
    /** Changes when this device turns notifications on or off, so the list is read again. */
    refreshKey: unknown;
    /** A device was removed: the switch above asks the server again, in case it was this one. */
    onRemoved: () => void;
}) {
    const [devices, setDevices] = useState<PersonPushDevice[] | null>(null);
    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState<string | null>(null);
    const [removing, setRemoving] = useState<PersonPushDevice | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!(userId && authKey)) {
            return;
        }
        let stale = false;
        (async () => {
            try {
                let endpoint: string | undefined;
                try {
                    // Time-boxed: Safari can leave this lookup pending, and the list
                    // must still show (it is where you remove your other devices).
                    const lookup = (async () => {
                        const reg =
                            typeof navigator !== "undefined" && "serviceWorker" in navigator
                                ? await navigator.serviceWorker.getRegistration()
                                : undefined;
                        return (await reg?.pushManager?.getSubscription())?.endpoint;
                    })();
                    endpoint = await Promise.race([
                        lookup,
                        new Promise<undefined>((resolveDelay) =>
                            setTimeout(() => resolveDelay(undefined), 2000)
                        ),
                    ]);
                } catch {
                    /* this browser has no registration to mark */
                }
                const r = await userPush.devices(userId, authKey, endpoint);
                if (!stale) {
                    setDevices(r.devices);
                }
            } catch {
                if (!stale) {
                    setDevices((cur) => cur ?? []);
                }
            }
        })();
        return () => {
            stale = true;
        };
    }, [userId, authKey, refreshKey]);

    const remove = async () => {
        if (!(removing && userId && authKey)) {
            return;
        }
        setBusy(true);
        try {
            await userPush.removeDevice(userId, authKey, removing.id);
            setDevices((cur) => (cur || []).filter((d) => d.id !== removing.id));
            toast.success(
                removing.current
                    ? `Removed ${nameOf(removing)}. Notifications are off on this device.`
                    : `Removed ${nameOf(removing)}`
            );
            setRemoving(null);
            onRemoved();
        } catch (e) {
            toast.error((e as Error)?.message || "Could not remove that device");
        } finally {
            setBusy(false);
        }
    };

    // Nothing registered: nothing to manage.
    if (!devices || devices.length === 0) {
        return null;
    }

    return (
        <div className="mb-4">
            <button
                aria-controls="person-devices"
                aria-expanded={open}
                className="flex w-full items-center gap-3 rounded-lg px-4 py-3.5 text-left"
                onClick={() => {
                    setOpen((o) => !o);
                    setEditing(null);
                }}
                style={{ background: "var(--color-surface-elevated)" }}
                type="button"
            >
                <span className="font-medium" style={{ color: "var(--color-text)" }}>
                    Your devices
                </span>
                <span
                    className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full border border-default px-1.5 text-xs"
                    style={{ color: "var(--color-text-muted)" }}
                >
                    {devices.length}
                </span>
                <span className="flex-1" />
                {open ? (
                    <ChevronDownIcon className="h-5 w-5 text-muted" />
                ) : (
                    <ChevronRightIcon className="h-5 w-5 text-muted" />
                )}
            </button>

            <Glide open={open}>
                <ul className="mt-2 space-y-2" id="person-devices">
                    {devices.map((d) => (
                        <li key={d.id}>
                            {editing === d.id && userId && authKey ? (
                                <RenameTile
                                    authKey={authKey}
                                    device={d}
                                    onDone={(label) => {
                                        if (label !== undefined) {
                                            setDevices((cur) =>
                                                (cur || []).map((x) =>
                                                    x.id === d.id ? { ...x, label } : x
                                                )
                                            );
                                        }
                                        setEditing(null);
                                    }}
                                    userId={userId}
                                />
                            ) : (
                                <DeviceTile
                                    device={d}
                                    onRemove={() => setRemoving(d)}
                                    onRename={() => setEditing(d.id)}
                                />
                            )}
                        </li>
                    ))}
                </ul>
            </Glide>

            <ConfirmModal
                confirmText="Remove"
                description={
                    removing?.current
                        ? "This is the device you are using. It stops getting your alerts and its switch turns off. You can turn it on again any time."
                        : "It stops getting your alerts. Turning notifications on from that device adds it again."
                }
                isLoading={busy}
                isOpen={!!removing}
                onClose={() => {
                    if (!busy) {
                        setRemoving(null);
                    }
                }}
                onConfirm={remove}
                title={removing ? `Remove ${nameOf(removing)}?` : ""}
                variant="danger"
            />
        </div>
    );
}

function DeviceTile({
    device,
    onRename,
    onRemove,
}: {
    device: PersonPushDevice;
    onRename: () => void;
    onRemove: () => void;
}) {
    const Icon = isPhone(device.userAgent) ? DevicePhoneMobileIcon : ComputerDesktopIcon;
    return (
        <div
            className={`flex w-full items-center gap-3 rounded-xl border p-3 ${device.current ? "border-[var(--color-primary)]" : "border-default"}`}
            style={{ background: "var(--color-surface-elevated)" }}
        >
            <span
                className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg sm:flex"
                style={{ background: "var(--color-surface)" }}
            >
                <Icon className="h-5 w-5 text-muted" />
            </span>
            <span className="min-w-0 flex-1">
                <span
                    className="block truncate font-medium text-sm"
                    style={{ color: "var(--color-text)" }}
                >
                    {nameOf(device)}
                </span>
                <span
                    className="block truncate text-xs"
                    style={{ color: "var(--color-text-muted)" }}
                >
                    {device.current && (
                        <span className="font-medium" style={{ color: "var(--color-primary)" }}>
                            This device ·{" "}
                        </span>
                    )}
                    {seenLine(device)}
                </span>
            </span>
            <button
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-default px-2.5 py-1.5 font-medium text-sm transition-colors hover:bg-surface-hover sm:gap-1.5 sm:px-3"
                onClick={onRename}
                style={{ color: "var(--color-text)" }}
                type="button"
            >
                <PencilIcon className="h-4 w-4" />
                Rename
            </button>
            <button
                aria-label={`Remove ${nameOf(device)}`}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-default transition-colors hover:bg-surface-hover"
                onClick={onRemove}
                style={{ color: "var(--color-error)" }}
                title="Remove"
                type="button"
            >
                <TrashIcon className="h-4 w-4" />
            </button>
        </div>
    );
}

function RenameTile({
    device,
    userId,
    authKey,
    onDone,
}: {
    device: PersonPushDevice;
    userId: string;
    authKey: string;
    /** The new label (null = back to the guessed name), or undefined when cancelled. */
    onDone: (label?: string | null) => void;
}) {
    const [name, setName] = useState(nameOf(device));
    const [busy, setBusy] = useState(false);

    const save = async () => {
        if (busy || !name.trim()) {
            return;
        }
        const label = name.trim();
        // Left as the guess it is no name at all: back to the default.
        const store = label === guessDeviceName(device.userAgent) ? "" : label;
        setBusy(true);
        try {
            await userPush.renameDevice(userId, authKey, device.id, store);
            toast.success("Device renamed");
            onDone(store || null);
        } catch (e) {
            toast.error((e as Error)?.message || "Could not rename that device");
            setBusy(false);
        }
    };

    return (
        <div
            className="rounded-xl border border-[var(--color-primary)] p-3"
            style={{ background: "var(--color-surface-elevated)" }}
        >
            <label
                className="mb-1.5 block text-xs"
                htmlFor={`device-name-${device.id}`}
                style={{ color: "var(--color-text-muted)" }}
            >
                Name this device
            </label>
            {/* 16px text: anything smaller makes a phone zoom in while typing. */}
            <Input
                autoFocus
                className="text-base"
                id={`device-name-${device.id}`}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        save();
                    }
                    if (e.key === "Escape") {
                        onDone();
                    }
                }}
                value={name}
            />
            <p className="mt-1.5 text-xs" style={{ color: "var(--color-text-subtle)" }}>
                A name you will recognize, like Kitchen tablet.
            </p>
            <div className="mt-3 flex justify-end gap-2">
                <Button
                    disabled={busy}
                    onClick={() => onDone()}
                    size="md"
                    type="button"
                    variant="secondary"
                >
                    Cancel
                </Button>
                <Button
                    disabled={busy || !name.trim()}
                    isLoading={busy}
                    onClick={save}
                    size="md"
                    type="button"
                    variant="primary"
                >
                    Save name
                </Button>
            </div>
        </div>
    );
}
