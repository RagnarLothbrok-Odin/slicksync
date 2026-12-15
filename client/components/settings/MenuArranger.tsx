"use client";

// Themes → Layout → Arrange the menu: the order of the admin pages, which ones
// sit in More, and how the bar is laid out. The bar above updates as you go,
// and the choice is saved to the account (lib/arrange.tsx).

import { ChevronDownIcon, ChevronUpIcon, EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { showResetWithUndo } from "@/components/ui/undoToast";
import { ADMIN_MENU, arrangeMenu, menuIsArranged } from "@/lib/adminMenu";
import { useMenuArrangement } from "@/lib/arrange";
import { type MenuArrangement, orderKeys } from "@/lib/arrange-core";

function Segment<T extends string | number>({
    label,
    value,
    options,
    onChange,
    disabled,
    note,
}: {
    label: string;
    value: T;
    options: { id: T; label: string }[];
    onChange: (v: T) => void;
    disabled?: boolean;
    note?: string;
}) {
    return (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="w-28 shrink-0 text-default text-sm">{label}</span>
            <div aria-disabled={disabled} aria-label={label} className="menu-seg" role="radiogroup">
                {options.map((o) => (
                    <button
                        aria-checked={value === o.id}
                        className={value === o.id ? "on" : ""}
                        disabled={disabled}
                        key={String(o.id)}
                        onClick={() => onChange(o.id)}
                        role="radio"
                        type="button"
                    >
                        {o.label}
                    </button>
                ))}
            </div>
            {note && <span className="text-muted text-xs">{note}</span>}
        </div>
    );
}

export function MenuArranger({ topNavi }: { topNavi: boolean }) {
    const { menu, setMenu } = useMenuArrangement();
    const keys = ADMIN_MENU.map((i) => i.href);
    const ordered = orderKeys(keys, menu.order);
    const hidden = new Set(menu.hidden || []);
    const byHref = new Map(ADMIN_MENU.map((i) => [i.href, i]));
    const { shown } = arrangeMenu(menu);
    const rows = menu.rows ?? 2;

    const set = (patch: Partial<MenuArrangement>) => setMenu((m) => ({ ...m, ...patch }));
    const move = (href: string, dir: -1 | 1) => {
        const i = ordered.indexOf(href);
        const j = i + dir;
        if (j < 0 || j >= ordered.length) {
            return;
        }
        const next = ordered.slice();
        [next[i], next[j]] = [next[j], next[i]];
        set({ order: next });
    };
    const toggleHidden = (href: string) => {
        const next = new Set(hidden);
        if (next.has(href)) {
            next.delete(href);
        } else {
            next.add(href);
        }
        set({ hidden: [...next] });
    };
    const moreOn = menu.more !== false;
    const isDefault =
        !menuIsArranged(menu) &&
        menu.rows === undefined &&
        menu.logo === undefined &&
        menu.align === undefined &&
        moreOn;

    return (
        <div
            className="mt-5 rounded-xl p-4"
            style={{ border: "1px solid var(--color-surface-border)" }}
        >
            <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                    <h4 className="font-semibold text-default text-sm">Arrange the menu</h4>
                    <p className="mt-0.5 text-muted text-xs">
                        Move pages into your order. Hidden pages go into a More menu, or leave the
                        menu if you turn More off; they still open from search. The bar changes as
                        you go, and the Original sidebar follows the same order.
                    </p>
                </div>
                <button
                    className="arrange-pill"
                    disabled={isDefault}
                    onClick={() => {
                        // Helpers → Undo after Reset.
                        const was = menu;
                        setMenu(() => ({}));
                        showResetWithUndo(
                            "Menu reset",
                            "The menu is back in its original order.",
                            () => setMenu(() => was)
                        );
                    }}
                    type="button"
                >
                    Reset
                </button>
            </div>

            <ol
                className="mt-3 overflow-hidden rounded-xl"
                style={{ border: "1px solid var(--color-surface-border)" }}
            >
                {ordered.map((href, i) => {
                    const item = byHref.get(href);
                    if (!item) {
                        return null;
                    }
                    const Icon = item.icon;
                    const off = hidden.has(href);
                    return (
                        <li
                            className="flex items-center gap-3 px-3 py-2"
                            key={href}
                            style={{
                                borderTop:
                                    i === 0 ? undefined : "1px solid var(--color-surface-border)",
                                opacity: off ? 0.6 : 1,
                            }}
                        >
                            <Icon className="h-[18px] w-[18px] shrink-0 text-muted" />
                            <span className="min-w-0 flex-1 truncate text-default text-sm">
                                {item.label}
                            </span>
                            <span className="menu-where">
                                {off ? (moreOn ? "In More" : "Hidden") : "In the bar"}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                                <button
                                    aria-label={`Move ${item.label} up`}
                                    className="arrange-icon"
                                    disabled={i === 0}
                                    onClick={() => move(href, -1)}
                                    title="Move up"
                                    type="button"
                                >
                                    <ChevronUpIcon className="h-4 w-4" />
                                </button>
                                <button
                                    aria-label={`Move ${item.label} down`}
                                    className="arrange-icon"
                                    disabled={i === ordered.length - 1}
                                    onClick={() => move(href, 1)}
                                    title="Move down"
                                    type="button"
                                >
                                    <ChevronDownIcon className="h-4 w-4" />
                                </button>
                                <button
                                    aria-label={
                                        off
                                            ? `Put ${item.label} back in the bar`
                                            : moreOn
                                              ? `Move ${item.label} into More`
                                              : `Hide ${item.label}`
                                    }
                                    aria-pressed={off}
                                    className="arrange-icon"
                                    // Keep at least one page in the bar.
                                    disabled={!off && shown.length <= 1}
                                    onClick={() => toggleHidden(href)}
                                    title={off ? "Back in the bar" : moreOn ? "Into More" : "Hide"}
                                    type="button"
                                >
                                    {off ? (
                                        <EyeSlashIcon className="h-4 w-4" />
                                    ) : (
                                        <EyeIcon className="h-4 w-4" />
                                    )}
                                </button>
                            </span>
                        </li>
                    );
                })}
            </ol>

            <div
                className="mt-3.5 flex items-center gap-4 rounded-xl px-3.5 py-3"
                style={{ border: "1px solid var(--color-surface-border)" }}
            >
                <div className="min-w-0 flex-1">
                    <p className="font-medium text-default text-sm">More menu</p>
                    <p className="mt-0.5 text-muted text-xs">
                        Pages you hide go into a More menu at the end of the bar. Turn it off to
                        hide them completely; they still open from search.
                    </p>
                </div>
                <ToggleSwitch
                    checked={moreOn}
                    onChange={() => set({ more: moreOn ? false : undefined })}
                />
            </div>

            {topNavi && (
                <>
                    <Segment
                        label="Rows"
                        onChange={(v) => set({ rows: v === 2 ? undefined : 1 })}
                        options={[
                            { id: 1, label: "One" },
                            { id: 2, label: "Two" },
                        ]}
                        value={rows}
                    />
                    <Segment
                        label="Logo"
                        onChange={(v) => set({ logo: v === "large" ? undefined : v })}
                        options={[
                            { id: "large", label: "Large" },
                            { id: "small", label: "Small" },
                            { id: "hidden", label: "Hidden" },
                        ]}
                        value={menu.logo ?? "large"}
                    />
                    <Segment
                        disabled={rows !== 1}
                        label="Position"
                        note={rows === 1 ? "Logo on the left, pages beside it" : "With one row"}
                        onChange={(v) => set({ align: v === "center" ? undefined : v })}
                        options={[
                            { id: "center", label: "Centered" },
                            { id: "left", label: "Left" },
                        ]}
                        value={menu.align ?? "center"}
                    />
                </>
            )}
            <p className="mt-3 text-muted text-xs">
                {topNavi ? "" : "Rows, logo and position are for Top Navi. "}On a phone the menu
                keeps its stacked shape; your order and More still apply. A TV always uses the
                standard menu.
            </p>
        </div>
    );
}
