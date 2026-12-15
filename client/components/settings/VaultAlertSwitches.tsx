"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "@/components/ui/Toast";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { V2Rows, V2SetRow, V2Switch } from "@/components/v2/SettingsV2";
import { api } from "@/lib/api";
import { beginSave, SavedTick } from "@/lib/savedTick";

interface Channels {
    bell: boolean;
    discord: boolean;
    push: boolean;
}

// Settings -> Notifications: where Vault alerts go (a key about to expire, a
// failed check). Push and the bell are the main channels; Discord only
// shows once a webhook is set. All start on, which is what happened before
// these switches existed. The master "Vault notifications" switch still
// decides whether Vault alerts are sent at all.

/** `look` picks the row style of the page design it sits in. */
export function VaultAlertSwitches({
    look,
    hasWebhook,
    masterOn,
}: {
    look: "classic" | "v2";
    hasWebhook: boolean;
    masterOn: boolean;
}) {
    const [value, setValue] = useState<Channels | null>(null);

    useEffect(() => {
        api.getVaultAlerts()
            .then(setValue)
            .catch(() => setValue({ bell: true, discord: true, push: true }));
    }, []);

    const flip = useCallback(
        (key: keyof Channels, next: boolean) => {
            const saved = beginSave();
            const before = value;
            setValue((v) => (v ? { ...v, [key]: next } : v));
            api.setVaultAlerts({ [key]: next })
                .then((r) => {
                    setValue(r);
                    saved();
                })
                .catch((e) => {
                    setValue(before);
                    toast.error((e instanceof Error && e.message) || "Failed to save setting");
                });
        },
        [value]
    );

    if (!value) {
        return null;
    }
    const rows: Array<{ key: keyof Channels; title: string; line: string }> = [
        { key: "push", line: "To your phone and browser", title: "Vault alerts by push" },
        { key: "bell", line: "In SlickSync", title: "Vault alerts in the bell" },
        ...(hasWebhook
            ? [
                  {
                      key: "discord" as const,
                      line: "To your webhook",
                      title: "Vault alerts on Discord",
                  },
              ]
            : []),
    ];
    const lead = masterOn
        ? "Choose where a key about to expire, a failed check or a backup key taking over is announced."
        : "Turn on Vault notifications first. Then choose where these alerts go.";

    if (look === "v2") {
        return (
            <div className="mt-3">
                <V2Rows>
                    <V2SetRow line={lead} title="Vault alerts" />
                    {rows.map((r) => (
                        <V2SetRow
                            control={
                                <V2Switch
                                    disabled={!masterOn}
                                    label={`Turn ${r.title.toLowerCase()} ${value[r.key] ? "off" : "on"}`}
                                    on={value[r.key]}
                                    onChange={(v) => flip(r.key, v)}
                                />
                            }
                            disabled={!masterOn}
                            key={r.key}
                            line={r.line}
                            title={r.title}
                        />
                    ))}
                </V2Rows>
            </div>
        );
    }

    return (
        <div className="space-y-3 border-default border-l-2 pl-4">
            <p className="text-muted text-xs">{lead}</p>
            {rows.map((r) => (
                <div
                    className={`flex items-center justify-between rounded-lg bg-subtle p-4 ${masterOn ? "" : "pointer-events-none opacity-50"}`}
                    data-setting={r.title}
                    key={r.key}
                >
                    <div>
                        <p className="font-medium text-default text-sm">{r.title}</p>
                        <p className="text-muted text-xs">{r.line}</p>
                    </div>
                    <SavedTick className="mr-3 ml-auto" id={r.title} />
                    <ToggleSwitch
                        checked={value[r.key]}
                        disabled={!masterOn}
                        onChange={() => flip(r.key, !value[r.key])}
                        title={r.title}
                    />
                </div>
            ))}
        </div>
    );
}
