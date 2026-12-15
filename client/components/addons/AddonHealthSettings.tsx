"use client";

import { BoltIcon } from "@heroicons/react/24/outline";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { type AddonHealthConfig, api } from "@/lib/api";
import { useIsTV } from "@/lib/hooks/useIsTV";

// TV: every button and field here is a remote stop - OK on a field opens the
// TV's keyboard, OK on a button does what a click does.
function Stop({
    on,
    onEnter,
    className,
    children,
}: {
    on: boolean;
    onEnter: () => void;
    className?: string;
    children: React.ReactNode;
}) {
    return on ? (
        <TVFocusable className={className} onEnterPress={onEnter}>
            {children}
        </TVFocusable>
    ) : (
        <>{children}</>
    );
}
const focusIn = (e: HTMLElement | null) => e?.querySelector<HTMLElement>("input")?.focus();

// Per-addon health-check overrides, shown inside the Backup Addon card -
// the two belong together: the health check is what DECIDES a failover,
// so how it decides should be configurable next to what it fails over to.
// Consumed by server/utils/addonHealthCheck.js:
//   - probeUrl: check this URL instead of the manifest. A manifest served
//     from cache while the addon's backend is dead reads as "online" - a
//     catalog/stream endpoint is often the truer signal.
//   - failureThreshold: consecutive failed runs before the addon flips
//     offline (and failover/alerts fire). Default 1 = today's behavior.
//   - intervalMinutes: probe this addon less often than the global cadence.
//
// The Automate button hands off to the existing automation engine (which
// already has addon.offline/addon.online triggers) with a rule pre-filled
// for THIS addon - discoverability for plumbing that already existed.
interface AddonHealthSettingsProps {
    addonId: string;
    addonName: string;
    healthConfig: AddonHealthConfig | null | undefined;
    onSaved: (next: AddonHealthConfig | null) => void;
}

export function AddonHealthSettings({
    addonId,
    addonName,
    healthConfig,
    onSaved,
}: AddonHealthSettingsProps) {
    const fieldId1 = useId();
    const router = useRouter();
    const [expanded, setExpanded] = useState(false);
    const [probeUrl, setProbeUrl] = useState(healthConfig?.probeUrl || "");
    const [threshold, setThreshold] = useState(
        healthConfig?.failureThreshold ? String(healthConfig.failureThreshold) : ""
    );
    const [interval, setIntervalMin] = useState(
        healthConfig?.intervalMinutes ? String(healthConfig.intervalMinutes) : ""
    );
    const [saving, setSaving] = useState(false);

    const customized = !!(
        healthConfig &&
        (healthConfig.probeUrl || healthConfig.failureThreshold || healthConfig.intervalMinutes)
    );

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await api.setAddonHealthConfig(addonId, {
                failureThreshold: threshold.trim(),
                intervalMinutes: interval.trim(),
                probeUrl: probeUrl.trim(),
            });
            onSaved(res.data?.healthConfig ?? null);
            toast.success("Health check settings saved");
            setExpanded(false);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Failed to save health settings");
        } finally {
            setSaving(false);
        }
    };

    const handleAutomate = () => {
        // Handoff read by AutomationPanel on the Tasks page - a new rule opens
        // pre-scoped to this addon going offline; the user picks the action.
        try {
            sessionStorage.setItem(
                "slicksync-automation-prefill",
                JSON.stringify({
                    conditions: [{ field: "addonId", op: "eq", value: addonId }],
                    name: `${addonName} went offline`,
                    triggerType: "addon.offline",
                })
            );
            // Closing the automation panel returns HERE rather than leaving the
            // user parked on the Tasks page they never chose - read by the Tasks
            // page's modal onClose.
            sessionStorage.setItem("slicksync-automation-return", `/addons/${addonId}`);
        } catch {
            /* private mode - the panel just opens blank */
        }
        router.push("/tasks?open=automation");
    };

    const tv = useIsTV();
    const toggle = () => setExpanded((v) => !v);
    const field = (node: React.ReactNode, id: string) =>
        tv ? (
            <TVFocusable onEnterPress={() => focusIn(document.getElementById(id))}>
                <div id={id}>{node}</div>
            </TVFocusable>
        ) : (
            node
        );
    const inputClass =
        "w-full px-3 py-2 rounded-lg text-sm border border-transparent focus:border-primary focus:outline-none";
    const inputStyle = { background: "var(--color-surface)", color: "var(--color-text)" } as const;

    return (
        <div className="mt-5 pt-4" style={{ borderTop: "1px solid var(--color-surface-border)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <Stop on={tv} onEnter={toggle}>
                    <button className="text-left" onClick={toggle} type="button">
                        <span
                            className="font-medium text-sm"
                            style={{ color: "var(--color-text)" }}
                        >
                            Health check settings
                            {customized && (
                                <span
                                    className="ml-2 rounded-full px-1.5 py-0.5 align-middle font-medium text-[10px]"
                                    style={{
                                        background: "var(--color-primaryMuted)",
                                        color: "var(--color-primary)",
                                    }}
                                >
                                    Customized
                                </span>
                            )}
                        </span>
                        <span
                            className="mt-0.5 block text-[11px]"
                            style={{ color: "var(--color-text-subtle)" }}
                        >
                            {expanded
                                ? 'What counts as "offline" for this addon'
                                : "Custom probe URL, failure threshold, check interval"}
                        </span>
                    </button>
                </Stop>
                <div className="flex items-center gap-2">
                    <Stop on={tv} onEnter={handleAutomate}>
                        <Button
                            leftIcon={<BoltIcon className="h-4 w-4" />}
                            onClick={handleAutomate}
                            size="sm"
                            title="Create an automation rule that fires when this addon goes offline"
                            variant="secondary"
                        >
                            Automate
                        </Button>
                    </Stop>
                    <Stop on={tv} onEnter={toggle}>
                        <Button onClick={toggle} size="sm" variant="ghost">
                            {expanded ? "Hide" : "Edit"}
                        </Button>
                    </Stop>
                </div>
            </div>

            {expanded && (
                <div className="mt-4 space-y-3">
                    <div>
                        <label
                            className="mb-1 block font-medium text-xs"
                            htmlFor={`${fieldId1}-1`}
                            style={{ color: "var(--color-text-muted)" }}
                        >
                            Custom probe URL{" "}
                            <span style={{ color: "var(--color-text-subtle)" }}>
                                (optional — default probes the manifest)
                            </span>
                        </label>
                        {field(
                            <input
                                className={inputClass}
                                onChange={(e) => setProbeUrl(e.target.value)}
                                placeholder="https://… a catalog or status endpoint that only answers when the addon truly works"
                                spellCheck={false}
                                style={inputStyle}
                                type="text"
                                value={probeUrl}
                            />,
                            "health-probe-url"
                        )}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label
                                className="mb-1 block font-medium text-xs"
                                htmlFor={`${fieldId1}-2`}
                                style={{ color: "var(--color-text-muted)" }}
                            >
                                Failures before offline{" "}
                                <span style={{ color: "var(--color-text-subtle)" }}>(1–10)</span>
                            </label>
                            {field(
                                <input
                                    className={inputClass}
                                    max={10}
                                    min={1}
                                    onChange={(e) => setThreshold(e.target.value)}
                                    placeholder="1"
                                    style={inputStyle}
                                    type="number"
                                    value={threshold}
                                />,
                                "health-threshold"
                            )}
                        </div>
                        <div>
                            <label
                                className="mb-1 block font-medium text-xs"
                                htmlFor={`${fieldId1}-3`}
                                style={{ color: "var(--color-text-muted)" }}
                            >
                                Check interval, minutes{" "}
                                <span style={{ color: "var(--color-text-subtle)" }}>(5–1440)</span>
                            </label>
                            {field(
                                <input
                                    className={inputClass}
                                    max={1440}
                                    min={5}
                                    onChange={(e) => setIntervalMin(e.target.value)}
                                    placeholder="global default"
                                    style={inputStyle}
                                    type="number"
                                    value={interval}
                                />,
                                "health-interval"
                            )}
                        </div>
                    </div>
                    <p className="text-[11px]" style={{ color: "var(--color-text-subtle)" }}>
                        Failures-before-offline stops one network blip from triggering failover and
                        alerts; the raw result of every probe still lands in Health History either
                        way. Clearing a field returns it to the default.
                    </p>
                    <div className="flex justify-end">
                        <Stop
                            on={tv}
                            onEnter={() => {
                                if (!saving) {
                                    handleSave();
                                }
                            }}
                        >
                            <Button
                                disabled={saving}
                                onClick={handleSave}
                                size="sm"
                                variant="primary"
                            >
                                {saving ? "Saving…" : "Save settings"}
                            </Button>
                        </Stop>
                    </div>
                </div>
            )}
        </div>
    );
}
