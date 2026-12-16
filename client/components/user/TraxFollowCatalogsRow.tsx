"use client";

// Under SlickTrax on a person's page: "Update Maya's rows when catalogs
// change". Their choice, off by default (server/utils/traxCatalogFollow.js);
// the same switch is in their own Settings. On, adding, renaming or removing
// a catalog reaches the rows on their Stremio or Nuvio home within a minute.

import { useEffect, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { ToggleSwitch } from "@/components/ui";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/api";

export function TraxFollowCatalogsRow({
    userId,
    name,
    isTV,
}: {
    userId: string;
    name: string;
    isTV?: boolean;
}) {
    const [on, setOn] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.getTraxFollowCatalogs(userId)
            .then((r) => setOn(r.on))
            .catch(() => setOn(null));
    }, [userId]);

    if (on === null) {
        return null;
    }

    const title = `Update ${name}’s rows when catalogs change`;
    const toggle = async () => {
        if (busy) {
            return;
        }
        setBusy(true);
        try {
            const next = await api.setTraxFollowCatalogs(userId, !on);
            setOn(next.on === true);
            toast.success(
                next.on
                    ? `${name}’s rows will follow catalog changes`
                    : `${name}’s rows stay as they are`
            );
        } catch (e) {
            toast.error((e as Error)?.message || "Could not change that");
        } finally {
            setBusy(false);
        }
    };

    const sw = <ToggleSwitch checked={on} disabled={busy} onChange={toggle} title={title} />;
    return (
        <div
            className="mt-3 ml-0 flex items-start justify-between gap-4 rounded-xl p-3 sm:ml-[52px]"
            style={{ background: "var(--color-surface-hover)" }}
        >
            <div className="min-w-0">
                <p className="font-medium text-default text-sm">{title}</p>
                <p className="mt-0.5 text-muted text-xs">
                    Add, rename or remove a catalog and the rows on {name}’s Stremio or Nuvio home
                    change to match within a minute. Off: {name}’s rows stay as they are.
                </p>
            </div>
            <div className="shrink-0">
                {isTV ? <TVFocusable onEnterPress={toggle}>{sw}</TVFocusable> : sw}
            </div>
        </div>
    );
}
