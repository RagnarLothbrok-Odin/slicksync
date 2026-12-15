"use client";

// Themes → Layout → Page design: Classic, or v2 (people grouped by their
// group, one status in plain words, one obvious button). Works with either
// layout; saved to the account.

import { CheckIcon } from "@heroicons/react/24/outline";
import { V2Seg, V2SetRow } from "@/components/v2/SettingsV2";
import { usePageDesign } from "@/lib/arrange";
import type { PageDesign } from "@/lib/arrange-core";

const CHOICES: { id: PageDesign; name: string; blurb: string }[] = [
    { blurb: "The pages as they have always been.", id: "classic", name: "Classic" },
    {
        blurb: "Grouped cards: one status in plain words and one obvious button. Users, Groups, Addons, Invitations, Catalogs and Vault.",
        id: "v2",
        name: "v2",
    },
];

export function PageDesignChoice({ v2 = false }: { v2?: boolean } = {}) {
    const { design, setDesign } = usePageDesign();
    // The v2 Settings draws this as one row.
    if (v2) {
        return (
            <V2SetRow
                control={
                    <V2Seg
                        label="Page design"
                        onChange={setDesign}
                        options={CHOICES.map((c) => ({ id: c.id, label: c.name }))}
                        value={design}
                    />
                }
                line="Classic, or v2’s grouped cards: one status in plain words and one obvious button, on Users, Groups, Addons and more."
                title="Page design"
            />
        );
    }
    return (
        <>
            <div className="mt-5 mb-2 flex flex-wrap items-baseline gap-x-2">
                <h4 className="font-semibold text-default text-sm">Page design</h4>
                <p className="text-muted text-xs">
                    How the pages lay out their people, groups and addons, in either layout
                </p>
            </div>
            <div
                aria-label="Page design"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                role="radiogroup"
            >
                {CHOICES.map((c) => {
                    const on = design === c.id;
                    return (
                        <button
                            aria-checked={on}
                            className="rounded-xl p-4 text-left transition-colors"
                            key={c.id}
                            onClick={() => setDesign(c.id)}
                            role="radio"
                            style={{
                                background: on
                                    ? "var(--color-primary-muted)"
                                    : "var(--color-surface)",
                                border: `1px solid ${on ? "var(--color-primary)" : "var(--color-surface-border)"}`,
                            }}
                            type="button"
                        >
                            <span className="flex items-center gap-2">
                                <b className="flex-1 text-default text-sm">{c.name}</b>
                                {on && (
                                    <CheckIcon
                                        className="h-4 w-4"
                                        style={{ color: "var(--color-primary)" }}
                                    />
                                )}
                            </span>
                            <span className="mt-1 block text-muted text-xs">{c.blurb}</span>
                        </button>
                    );
                })}
            </div>
        </>
    );
}
