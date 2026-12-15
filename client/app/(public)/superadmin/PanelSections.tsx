"use client";

// The Superadmin page's Alerts and Panel sign-ins sections. Both start closed,
// like the Audit log. Same privacy boundary as the rest of the page: alerts
// carry counts and a short account id, sign-ins a shortened address and the
// browser family - see server/utils/superadminAlerts.js.
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Button, ToggleSwitch } from "@/components/ui";
import { urlBase64ToUint8Array } from "@/components/ui/PushNotificationToggle";
import { toast } from "@/components/ui/Toast";
import { V2Status } from "@/components/v2/V2Bits";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api";
const WARN = "var(--color-warning, #f59e0b)";

type AlertType = "signupSurge" | "fastGrowth" | "wrongPasswords";
interface AlertSettings {
    discord: boolean;
    fastGrowth: boolean;
    signupSurge: boolean;
    wrongPasswords: boolean;
}
interface AlertEntry {
    address: string | null;
    at: string | null;
    count: number;
    day: string;
    id: string;
    shortId: string | null;
    type: AlertType;
}
interface AlertsState {
    discordConfigured: boolean;
    push: { available: boolean; publicKey: string | null };
    recent: AlertEntry[];
    settings: AlertSettings;
    today: string;
}
interface SigninEntry {
    address: string;
    browser: string;
    count: number;
    current: boolean;
    firstAt: string;
    id: string;
    lastAt: string;
    ok: boolean;
}

/** A YYYY-MM-DD day as a date, e.g. 11/17/2026. */
export function formatDay(day: string): string {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { timeZone: "UTC" });
}
const formatWhen = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        month: "numeric",
        year: "numeric",
    });
const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

// "11/16/2026, 9:58–10:02 PM" for a run of wrong passwords.
function formatRun(firstAt: string, lastAt: string): string {
    const start = formatWhen(firstAt);
    if (new Date(lastAt).getTime() - new Date(firstAt).getTime() < 60 * 1000) {
        return start;
    }
    if (new Date(firstAt).toDateString() !== new Date(lastAt).toDateString()) {
        return `${start} – ${formatWhen(lastAt)}`;
    }
    const end = formatTime(lastAt);
    const suffix = end.split(" ").pop() || "";
    const trimmed =
        suffix && /[^\d:]/.test(suffix) && start.endsWith(` ${suffix}`)
            ? start.slice(0, -suffix.length - 1)
            : start;
    return `${trimmed}–${end}`;
}

function SectionToggle({
    open,
    onClick,
    label,
    extra,
}: {
    open: boolean;
    onClick: () => void;
    label: string;
    extra?: ReactNode;
}) {
    return (
        <button
            aria-expanded={open}
            className="font-medium text-muted text-sm transition-colors hover:text-default"
            onClick={onClick}
            type="button"
        >
            {open ? "▾" : "▸"} {label}
            {extra}
        </button>
    );
}

function SettingRow({
    title,
    text,
    children,
}: {
    title: string;
    text: ReactNode;
    children?: ReactNode;
}) {
    return (
        <div className="v2-row">
            <div className="min-w-0 flex-1">
                <p className="font-semibold text-default text-sm">{title}</p>
                <p className="text-muted text-xs">{text}</p>
            </div>
            {children}
        </div>
    );
}

function EntryRow({
    title,
    text,
    when,
    warn,
}: {
    title: ReactNode;
    text: string;
    when: string;
    warn?: boolean;
}) {
    return (
        <div className="v2-row">
            <div className="min-w-0 flex-1">
                <p
                    className="font-semibold text-default text-sm"
                    style={warn ? { color: WARN } : undefined}
                >
                    {title}
                </p>
                <p className="text-muted text-xs">{text}</p>
            </div>
            <span className="shrink-0 text-subtle text-xs">{when}</span>
        </div>
    );
}

const ALERT_TITLE: Record<AlertType, string> = {
    fastGrowth: "Fast-growing account",
    signupSurge: "Sign-up surge",
    wrongPasswords: "Wrong passwords",
};

function alertDetail(a: AlertEntry): string {
    if (a.type === "signupSurge") {
        return `${a.count} new accounts within an hour`;
    }
    if (a.type === "fastGrowth") {
        return `${a.shortId} added ${a.count} records`;
    }
    return `${a.count} tries from ${a.address || "several addresses"}`;
}

async function post(path: string, body: unknown) {
    return fetch(`${API_BASE}/superadmin${path}`, {
        body: JSON.stringify(body),
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        method: "POST",
    });
}

export function AlertsSection() {
    const [open, setOpen] = useState(false);
    const [data, setData] = useState<AlertsState | null>(null);
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState<keyof AlertSettings | null>(null);
    // Only ever rendered in the browser (the page waits for the sign-in check).
    const [pushSupported] = useState(
        () =>
            typeof window !== "undefined" &&
            "serviceWorker" in navigator &&
            "PushManager" in window &&
            "Notification" in window
    );
    const [pushOn, setPushOn] = useState(false);
    const [pushBusy, setPushBusy] = useState(false);

    // Loaded with the page (it's small) so the closed heading can say how many
    // came today; load() is the retry when that failed.
    const load = useCallback(async () => {
        try {
            const res = await fetch(`${API_BASE}/superadmin/alerts`, { credentials: "include" });
            if (!res.ok) {
                throw new Error("Failed");
            }
            setData(await res.json());
            setFailed(false);
        } catch {
            setFailed(true);
        }
    }, []);
    useEffect(() => {
        let live = true;
        fetch(`${API_BASE}/superadmin/alerts`, { credentials: "include" })
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Failed"))))
            .then((d) => {
                if (live) {
                    setData(d);
                    setFailed(false);
                }
            })
            .catch(() => {
                if (live) {
                    setFailed(true);
                }
            });
        return () => {
            live = false;
        };
    }, []);

    // Is this browser already getting the alerts?
    useEffect(() => {
        if (!pushSupported) {
            return;
        }
        navigator.serviceWorker
            .getRegistration()
            .then((reg) => reg?.pushManager.getSubscription())
            .then(async (sub) => {
                if (!sub) {
                    return;
                }
                const res = await post("/alerts/push/status", { endpoint: sub.endpoint });
                try {
                    const d = await res.json();
                    setPushOn(!!d.subscribed);
                } catch {
                    setPushOn(false);
                }
            })
            .catch(() => undefined);
    }, [pushSupported]);

    const flip = async (key: keyof AlertSettings) => {
        if (!data || saving) {
            return;
        }
        const next = !data.settings[key];
        setData({ ...data, settings: { ...data.settings, [key]: next } });
        setSaving(key);
        try {
            const res = await fetch(`${API_BASE}/superadmin/alerts`, {
                body: JSON.stringify({ [key]: next }),
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                method: "PUT",
            });
            if (!res.ok) {
                throw new Error("Failed");
            }
            const d = await res.json();
            setData((cur) => (cur ? { ...cur, settings: d.settings } : cur));
        } catch {
            setData((cur) => (cur ? { ...cur, settings: { ...cur.settings, [key]: !next } } : cur));
            toast.error("Couldn’t save that switch");
        } finally {
            setSaving(null);
        }
    };

    const turnOnPush = async () => {
        if (!(data?.push.available && data.push.publicKey)) {
            toast.error("Push isn’t available on this server");
            return;
        }
        setPushBusy(true);
        try {
            const permission = await Notification.requestPermission();
            if (permission !== "granted") {
                toast.error("This browser didn’t allow notifications");
                return;
            }
            const reg = await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;
            // A browser has one push subscription for this site. Reuse it if the
            // account signed in here already turned push on, so both keep working.
            const sub =
                (await reg.pushManager.getSubscription()) ||
                (await reg.pushManager.subscribe({
                    applicationServerKey: urlBase64ToUint8Array(data.push.publicKey),
                    userVisibleOnly: true,
                }));
            const res = await post("/alerts/push", { subscription: sub.toJSON() });
            if (!res.ok) {
                throw new Error(
                    (await res.json().catch(() => ({})))?.message || "Couldn’t turn on push"
                );
            }
            setPushOn(true);
            toast.success("Alerts will pop up on this browser");
        } catch (e) {
            toast.error(e instanceof Error && e.message ? e.message : "Couldn’t turn on push");
        } finally {
            setPushBusy(false);
        }
    };

    // Only stops the panel's alerts here; the browser's subscription stays for
    // the account's own notifications.
    const turnOffPush = async () => {
        setPushBusy(true);
        try {
            const reg = await navigator.serviceWorker.getRegistration();
            const sub = await reg?.pushManager.getSubscription();
            if (sub) {
                const res = await post("/alerts/push/remove", { endpoint: sub.endpoint });
                if (!res.ok) {
                    throw new Error("Failed");
                }
            }
            setPushOn(false);
        } catch {
            toast.error("Couldn’t turn off push");
        } finally {
            setPushBusy(false);
        }
    };

    const todayCount = data ? data.recent.filter((r) => r.day === data.today).length : 0;

    let pushText = "Alerts pop up on this device, even with the page closed.";
    let pushControl: ReactNode = pushOn ? (
        <ToggleSwitch checked disabled={pushBusy} onChange={turnOffPush} />
    ) : (
        <Button isLoading={pushBusy} onClick={turnOnPush} size="sm" variant="ghost">
            Turn on
        </Button>
    );
    if (!pushSupported) {
        pushText = "This browser can’t show push alerts.";
        pushControl = null;
    } else if (data && !data.push.available) {
        pushText = "Push isn’t available on this server.";
        pushControl = null;
    }

    return (
        <div className="mt-6">
            <SectionToggle
                extra={
                    todayCount > 0 ? (
                        <>
                            {" "}
                            <span className="font-normal text-subtle">· {todayCount} today</span>
                        </>
                    ) : null
                }
                label="Alerts"
                onClick={() => {
                    setOpen(!open);
                    if (!open && failed) {
                        load();
                    }
                }}
                open={open}
            />
            {open &&
                (data ? (
                    <>
                        <p className="mt-1 mb-2.5 text-muted text-xs">
                            Counts and short account IDs only. Never names, emails or what anyone
                            watches.
                        </p>
                        <div className="v2-list">
                            <SettingRow
                                text="10 or more new accounts within an hour."
                                title="Sign-up surge"
                            >
                                <ToggleSwitch
                                    checked={data.settings.signupSurge}
                                    disabled={!!saving}
                                    onChange={() => flip("signupSurge")}
                                />
                            </SettingRow>
                            <SettingRow
                                text="An account adds 200 or more records in a day. Watch history isn’t counted."
                                title="Fast-growing account"
                            >
                                <ToggleSwitch
                                    checked={data.settings.fastGrowth}
                                    disabled={!!saving}
                                    onChange={() => flip("fastGrowth")}
                                />
                            </SettingRow>
                            <SettingRow
                                text="5 or more wrong passwords for this page within 15 minutes."
                                title="Wrong passwords"
                            >
                                <ToggleSwitch
                                    checked={data.settings.wrongPasswords}
                                    disabled={!!saving}
                                    onChange={() => flip("wrongPasswords")}
                                />
                            </SettingRow>
                            <SettingRow text={pushText} title="Push to this browser">
                                {pushControl}
                            </SettingRow>
                            {data.discordConfigured ? (
                                <SettingRow
                                    text="Uses the webhook you already have for new sign-ups."
                                    title="Discord"
                                >
                                    <ToggleSwitch
                                        checked={data.settings.discord}
                                        disabled={!!saving}
                                        onChange={() => flip("discord")}
                                    />
                                </SettingRow>
                            ) : (
                                <SettingRow
                                    text="Not set up. Add SUPERADMIN_NOTIFY_WEBHOOK_URL to the server’s settings to use it."
                                    title="Discord"
                                >
                                    <V2Status tone="off">Not set up</V2Status>
                                </SettingRow>
                            )}
                        </div>
                        <p
                            className="mt-4 mb-2 font-semibold text-[13px]"
                            style={{ color: "var(--color-text)" }}
                        >
                            Recent
                        </p>
                        <div className="v2-list">
                            {data.recent.length === 0 ? (
                                <p className="p-6 text-center text-muted text-sm">No alerts yet.</p>
                            ) : (
                                data.recent.map((a) => (
                                    <EntryRow
                                        key={a.id}
                                        text={alertDetail(a)}
                                        title={ALERT_TITLE[a.type] || "Alert"}
                                        when={a.at ? formatWhen(a.at) : formatDay(a.day)}
                                    />
                                ))
                            )}
                        </div>
                    </>
                ) : (
                    <p className="mt-2 text-muted text-sm">
                        {failed ? "Couldn’t load alerts." : "Loading…"}
                    </p>
                ))}
        </div>
    );
}

export function PanelSigninsSection() {
    const [open, setOpen] = useState(false);
    const [entries, setEntries] = useState<SigninEntry[] | null>(null);
    const [failed, setFailed] = useState(false);

    // Loaded the first time it's opened, like the Audit log.
    const load = useCallback(async () => {
        try {
            const res = await fetch(`${API_BASE}/superadmin/signins`, { credentials: "include" });
            if (!res.ok) {
                throw new Error("Failed");
            }
            const d = await res.json();
            setEntries(d.entries || []);
            setFailed(false);
        } catch {
            setFailed(true);
        }
    }, []);

    const toggle = () => {
        const next = !open;
        setOpen(next);
        if (next && (entries === null || failed)) {
            load();
        }
    };

    return (
        <div className="mt-6">
            <SectionToggle label="Panel sign-ins" onClick={toggle} open={open} />
            {open &&
                (entries === null ? (
                    <p className="mt-2 text-muted text-sm">
                        {failed ? "Couldn’t load the sign-ins." : "Loading…"}
                    </p>
                ) : (
                    <>
                        <p className="mt-1 mb-2.5 text-muted text-xs">
                            Sign-ins to this page, kept for 90 days. The end of each address is
                            hidden.
                        </p>
                        <div className="v2-list">
                            {entries.length === 0 ? (
                                <p className="p-6 text-center text-muted text-sm">
                                    No sign-ins recorded yet.
                                </p>
                            ) : (
                                entries.map((e) => (
                                    <EntryRow
                                        key={e.id}
                                        text={`${e.address} · ${e.browser}`}
                                        title={
                                            e.ok ? (
                                                <>
                                                    Signed in
                                                    {e.current && (
                                                        <span className="font-normal text-subtle text-xs">
                                                            {" "}
                                                            · this browser
                                                        </span>
                                                    )}
                                                </>
                                            ) : e.count > 1 ? (
                                                `${e.count} wrong passwords`
                                            ) : (
                                                "Wrong password"
                                            )
                                        }
                                        warn={!e.ok}
                                        when={
                                            e.ok
                                                ? formatWhen(e.firstAt)
                                                : formatRun(e.firstAt, e.lastAt)
                                        }
                                    />
                                ))
                            )}
                        </div>
                    </>
                ))}
        </div>
    );
}
