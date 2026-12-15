"use client";

// "Notifications on this device", on a person's own Settings page. Off until
// they turn it on; then this device is told when their sign-in stops working
// (with a tap straight to signing in again), ten minutes before a daily limit
// or bedtime pauses their streaming, and when it does. Their devices only -
// the admin's push is separate (server: PersonPushSubscription), so turning
// this off removes this person's registration and never unsubscribes the
// browser itself, which the admin may also be using on this device.

import { useEffect, useState } from "react";
import { urlBase64ToUint8Array } from "@/components/ui/PushNotificationToggle";
import {
    PushBlockedLine,
    PushTestButton,
    PushTestLines,
    usePushTest,
} from "@/components/ui/PushTestLines";
import { toast } from "@/components/ui/Toast";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { nameOf, PersonPushDevices } from "@/components/user/PersonPushDevices";
import { setPushHint } from "@/lib/pushHint";
import { userPush } from "@/lib/user-api";

export function PersonPushRow({
    userId,
    authKey,
}: {
    userId: string | null;
    authKey: string | null;
}) {
    const [supported, setSupported] = useState<boolean | null>(null);
    const [available, setAvailable] = useState<boolean | null>(null);
    const [on, setOn] = useState(false);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        const refresh = () => setRevision((value) => value + 1);
        window.addEventListener("personal-devices-changed", refresh);
        return () => window.removeEventListener("personal-devices-changed", refresh);
    }, []);
    const [busy, setBusy] = useState(false);
    // The browser has notifications blocked for this site: only its own settings can undo that.
    const [blocked, setBlocked] = useState(false);
    const test = usePushTest(
        async () => (await userPush.test(userId as string, authKey as string)).results
    );
    // Turning this device on or off changes the list of devices below it.
    const [devicesVersion, setDevicesVersion] = useState(0);

    // What the server will actually send to this device. Read on load and again
    // after a device is removed below, so the switch never says On for a device
    // the server has dropped.
    const [statusVersion, setStatusVersion] = useState(0);
    useEffect(() => {
        const ok =
            typeof window !== "undefined" &&
            "serviceWorker" in navigator &&
            "PushManager" in window &&
            "Notification" in window;
        setSupported(ok);
        setBlocked(ok && Notification.permission === "denied");
        if (!(ok && userId && authKey)) {
            return;
        }
        (async () => {
            try {
                const reg = await navigator.serviceWorker.getRegistration();
                const sub = await reg?.pushManager.getSubscription();
                const status = await userPush.status(userId, authKey, sub?.endpoint);
                setAvailable(status.enabled && !!status.publicKey);
                setOn(status.subscribed && Notification.permission === "granted");
                // Keep the service worker's note current for devices turned on before it existed.
                if (status.subscribed && status.publicKey) {
                    setPushHint({ authKey, kind: "person", publicKey: status.publicKey, userId });
                }
            } catch {
                setAvailable(false);
            }
        })();
    }, [userId, authKey, statusVersion]);

    const turnOn = async () => {
        if (!(userId && authKey)) {
            return;
        }
        setBusy(true);
        try {
            const status = await userPush.status(userId, authKey);
            if (!(status.enabled && status.publicKey)) {
                throw new Error("Notifications aren’t available on this server");
            }
            const permission = await Notification.requestPermission();
            setBlocked(permission === "denied");
            if (permission !== "granted") {
                throw new Error("Notifications are blocked for this site in your browser");
            }
            const reg = await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;
            const sub =
                (await reg.pushManager.getSubscription()) ||
                (await reg.pushManager.subscribe({
                    applicationServerKey: urlBase64ToUint8Array(status.publicKey),
                    userVisibleOnly: true,
                }));
            await userPush.subscribe(userId, authKey, sub.toJSON());
            setPushHint({ authKey, kind: "person", publicKey: status.publicKey, userId });
            setOn(true);
            setDevicesVersion((v) => v + 1);
            toast.success("Notifications are on for this device");
        } catch (e) {
            toast.error((e as Error)?.message || "Could not turn notifications on");
        } finally {
            setBusy(false);
        }
    };

    const turnOff = async () => {
        if (!(userId && authKey)) {
            return;
        }
        setBusy(true);
        try {
            const reg = await navigator.serviceWorker.getRegistration();
            const sub = await reg?.pushManager.getSubscription();
            if (sub) {
                await userPush.unsubscribe(userId, authKey, sub.endpoint);
            }
            setPushHint(null);
            setOn(false);
            setDevicesVersion((v) => v + 1);
            toast.success("Notifications are off for this device");
        } catch (e) {
            toast.error((e as Error)?.message || "Could not turn notifications off");
        } finally {
            setBusy(false);
        }
    };

    // Nothing to offer: say so only when the browser is the reason.
    if (supported === null || (supported && available === false)) {
        return null;
    }

    return (
        <>
            <div
                className="mb-4 flex items-center justify-between gap-4 rounded-lg p-4"
                style={{ background: "var(--color-surface-elevated)" }}
            >
                <div className="min-w-0 flex-1">
                    <h3 className="mb-1 font-medium" style={{ color: "var(--color-text)" }}>
                        Notifications on this device
                    </h3>
                    <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
                        {supported
                            ? "If your sign-in stops working, and ten minutes before a daily limit or bedtime pauses your streaming."
                            : "This browser can’t show notifications. On an iPhone, add SlickSync to your Home Screen first."}
                    </p>
                    {supported && (
                        <div className="mt-3 space-y-3">
                            <PushTestButton
                                disabled={!(userId && authKey) || available !== true}
                                onClick={test.send}
                                testing={test.testing}
                            />
                            {blocked && <PushBlockedLine />}
                            <PushTestLines
                                error={test.error}
                                nameOf={nameOf}
                                results={test.results}
                            />
                        </div>
                    )}
                </div>
                {supported && (
                    <div className="flex shrink-0 items-center gap-3">
                        <span
                            className={`font-medium text-sm ${on ? "text-success" : "text-muted"}`}
                        >
                            {on ? "On" : "Off"}
                        </span>
                        <ToggleSwitch
                            checked={on}
                            disabled={busy || available !== true}
                            onChange={() => (on ? turnOff() : turnOn())}
                        />
                    </div>
                )}
            </div>
            {/* Their other devices, folded away until opened. */}
            <PersonPushDevices
                authKey={authKey}
                onRemoved={() => setStatusVersion((v) => v + 1)}
                refreshKey={devicesVersion}
                userId={userId}
            />
        </>
    );
}
