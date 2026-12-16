"use client";

// The bottom of a group's Limits popup (ScreenTimePanel with forGroup): who the
// limits cover and who they can't reach, and "Switch everyone off" - every
// member off until it is switched back on (server/utils/groupLimits.js).

import { useEffect, useState } from "react";
import { toast } from "@/components/ui/Toast";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { api } from "@/lib/api";

/** "Maya, Jordan, Noah and Kai", or the first three and "N more" for a big group. */
function nameList(names: string[]): string {
    if (names.length <= 4) {
        return names.length > 1
            ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
            : names[0] || "";
    }
    return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

export function GroupLimitsFooter({
    groupId,
    groupName,
    covers,
    skipped,
}: {
    groupId: string;
    groupName: string;
    covers: string[];
    skipped: { name: string; why: string }[];
}) {
    const [off, setOff] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.getGroupSwitchOff(groupId)
            .then((s) => setOff(s.on))
            .catch(() => undefined);
    }, [groupId]);

    const toggle = async () => {
        if (off === null) {
            return;
        }
        setBusy(true);
        try {
            const next = await api.setGroupSwitchOff(groupId, !off);
            setOff(next.on);
            toast.success(
                next.on
                    ? `Everyone in ${groupName} switched off`
                    : `Everyone in ${groupName} switched back on`
            );
        } catch (e) {
            toast.error((e as Error)?.message || "Could not switch the group");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="border-default border-t pt-3">
            <p className="text-muted text-xs leading-relaxed">
                {covers.length
                    ? `Covers ${nameList(covers)}, and anyone who joins ${groupName}.`
                    : `Covers anyone who joins ${groupName}.`}{" "}
                Someone in two groups gets the stricter limits.
                {skipped.length > 0 &&
                    ` Skipped: ${skipped.map((s) => `${s.name} (${s.why})`).join(", ")}.`}
            </p>
            <div className="mt-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-medium text-default text-sm">Switch everyone off</p>
                    <p className="text-muted text-xs">
                        Their addons come off until you switch them back on
                    </p>
                </div>
                <ToggleSwitch
                    checked={!!off}
                    disabled={off === null || busy}
                    onChange={toggle}
                    title={off ? "Switch everyone back on" : "Switch everyone off"}
                />
            </div>
        </div>
    );
}
