"use client";

// Themes → Layout: the small personal settings - how tight the pages are,
// where Now Playing shows who is watching, which page SlickSync opens on,
// where the Vault opens, and whether pages keep their filter. All
// saved to the account; each has a plain default.

import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { showResetWithUndo } from "@/components/ui/undoToast";
import { V2_SELECT_CLASS, V2Seg, V2SetRow, V2Switch } from "@/components/v2/SettingsV2";
import { ADMIN_MENU } from "@/lib/adminMenu";
import {
    useCardBackground,
    useCwFirst,
    useCwProgress,
    useCwTime,
    useCwWho,
    useDensity,
    useEffectChoices,
    useFoldArrows,
    useHelperChoices,
    useKeepFilters,
    useMotionChoice,
    useNameFolds,
    useNowPlayingProgress,
    useNowPlayingWho,
    useOutNow,
    usePeek,
    useStartPage,
    useSyncAllPreview,
    useTopbarWhere,
    useVaultOpensOn,
} from "@/lib/arrange";
import { switchesBackOn, type TopbarWhere } from "@/lib/quickHelpers";
import { KIND_LABELS } from "@/lib/vaultKinds";

const START_PAGES = [
    ...ADMIN_MENU.map((i) => ({ href: i.href, label: i.label })),
    { href: "/tasks", label: "Tasks" },
];
// Where the Vault opens: See all (the default), the way it was left, or one kind's tab.
const VAULT_OPENS_ON = [
    { id: "all", label: "See all" },
    { id: "last", label: "Where I left it" },
    ...Object.entries(KIND_LABELS).map(([id, label]) => ({ id, label })),
];
const VAULT_OPENS_ON_LINE =
    "See all shows every entry at once. Where I left it opens the Vault the way you left it";

// Pages and cards → Top bar tucks away when you scroll.
const TOPBAR_OPTIONS: { id: TopbarWhere; label: string }[] = [
    { id: "both", label: "Phones and computers" },
    { id: "phones", label: "Phones only" },
    { id: "off", label: "Off" },
];
const MOTION_OPTIONS = [
    { id: "device" as const, label: "Device" },
    { id: "reduced" as const, label: "Reduced" },
    { id: "full" as const, label: "Full" },
];
const MOTION_LINE =
    "Device follows your phone or computer’s reduce-motion setting. Reduced stops sliding, zooming and shimmering.";

/** Themes → Layout → Motion, saved to the account. */
export function MotionRow({ v2 = false }: { v2?: boolean }) {
    const { motion, setMotion } = useMotionChoice();
    if (v2) {
        return (
            <V2SetRow
                control={
                    <V2Seg<"device" | "reduced" | "full">
                        label="Motion"
                        onChange={setMotion}
                        options={MOTION_OPTIONS}
                        value={motion}
                    />
                }
                line={MOTION_LINE}
                title="Motion"
            />
        );
    }
    return (
        <div
            className="mt-5 rounded-xl p-4"
            style={{ border: "1px solid var(--color-surface-border)" }}
        >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-[12rem] flex-1">
                    <p className="font-medium text-default text-sm">Motion</p>
                    <p className="text-muted text-xs">{MOTION_LINE}</p>
                </div>
                <div aria-label="Motion" className="menu-seg" role="radiogroup">
                    {MOTION_OPTIONS.map((o) => (
                        <button
                            aria-checked={motion === o.id}
                            className={motion === o.id ? "on" : ""}
                            key={o.id}
                            onClick={() => setMotion(o.id)}
                            role="radio"
                            type="button"
                        >
                            {o.label}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}

/** Themes → Layout → Effects: a switch for each small motion, and Reset. Saved to the account. */
export function EffectsCard({ v2 = false }: { v2?: boolean }) {
    const { choices, setEffect, reset, restore, saved, changed } = useEffectChoices();
    const { motion } = useMotionChoice();
    const still = motion === "reduced";
    const head = (
        <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
                <p
                    className={
                        v2
                            ? "font-semibold text-[14.5px] text-default"
                            : "font-medium text-default text-sm"
                    }
                >
                    Effects
                </p>
                <p className={v2 ? "mt-0.5 text-[12.5px] text-muted" : "text-muted text-xs"}>
                    {still
                        ? "Motion is set to Reduced, so every effect is off."
                        : "Small motions when you press, remove, clear or switch something. They stay off on a TV, except Long names slide."}
                </p>
            </div>
            <button
                className="v2-btn"
                disabled={changed === 0}
                // Helpers → Undo after Reset: the message says what went back, and Undo sets the switches as they were.
                onClick={() => {
                    const was = saved;
                    reset();
                    showResetWithUndo("Effects reset", switchesBackOn(changed), () => restore(was));
                }}
                type="button"
            >
                Reset
            </button>
        </div>
    );
    return (
        <div
            className={v2 ? "py-3" : "mt-5 rounded-xl p-4"}
            data-setting="Effects"
            style={v2 ? undefined : { border: "1px solid var(--color-surface-border)" }}
        >
            {head}
            <div className={`mt-2 ${still ? "pointer-events-none opacity-50" : ""}`}>
                {choices.map((e) => (
                    <div
                        className="flex items-center gap-3.5 border-t py-2.5"
                        data-fx-row=""
                        key={e.id}
                        style={{ borderColor: "var(--color-surface-border)" }}
                    >
                        <div className="min-w-0 flex-1">
                            <p
                                className={
                                    v2
                                        ? "font-semibold text-[14px] text-default"
                                        : "font-medium text-default text-sm"
                                }
                            >
                                {e.title}
                            </p>
                            <p
                                className={
                                    v2 ? "mt-0.5 text-[12.5px] text-muted" : "text-muted text-xs"
                                }
                            >
                                {e.line}
                            </p>
                        </div>
                        {v2 ? (
                            <V2Switch
                                label={e.title}
                                on={e.value}
                                onChange={(on) => setEffect(e.id, on)}
                            />
                        ) : (
                            <ToggleSwitch
                                checked={e.value}
                                onChange={() => setEffect(e.id, !e.value)}
                            />
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}

/** `part`: only the rows of one group (Themes → Layout folds them into groups); all of them without it. */
export function PersonalTouches({
    v2 = false,
    part,
}: {
    v2?: boolean;
    part?: "np" | "cw" | "pages";
} = {}) {
    const show = (group: "np" | "cw" | "pages") => !part || part === group;
    const { density, setDensity } = useDensity();
    const { startPage, setStartPage } = useStartPage();
    const { opensOn: vaultOpensOn, setOpensOn: setVaultOpensOn } = useVaultOpensOn();
    const { keep, setKeep } = useKeepFilters();
    const { on: peek, setOn: setPeek } = usePeek();
    const { on: syncPreview, setOn: setSyncPreview } = useSyncAllPreview();
    const { where, setWhere } = useNowPlayingWho();
    const { where: cwWhere, setWhere: setCwWhere } = useCwTime();
    const { where: cwWho, setWhere: setCwWho } = useCwWho();
    const { where: cwProgress, setWhere: setCwProgress } = useCwProgress();
    const { first: cwFirst, setFirst: setCwFirst } = useCwFirst();
    const { place: outNow, setPlace: setOutNow } = useOutNow();
    const { bg: cardBg, setBg: setCardBg } = useCardBackground();
    const { where: npProgress, setWhere: setNpProgress } = useNowPlayingProgress();
    const { shown: arrows, setShown: setArrows } = useFoldArrows();
    const { on: nameTap, setOn: setNameTap } = useNameFolds();
    // The small helpers (clear button, tap a setting, paste button, tab name): four more switches after Peek.
    const { choices: helpers, setHelper } = useHelperChoices();
    // Top bar tucks away when you scroll: a three-way choice rather than a switch.
    const { where: barWhere, setWhere: setBarWhere } = useTopbarWhere();
    // The v2 Settings draws these as rows.
    if (v2) {
        return (
            <>
                {show("pages") && (
                    <V2SetRow
                        control={
                            <V2Seg<"comfortable" | "compact">
                                label="Density"
                                onChange={setDensity}
                                options={[
                                    { id: "comfortable" as const, label: "Comfortable" },
                                    { id: "compact" as const, label: "Compact" },
                                ]}
                                value={density as "comfortable" | "compact"}
                            />
                        }
                        line="Compact fits more cards and rows on screen"
                        title="Density"
                    />
                )}
                {show("np") && (
                    <V2SetRow
                        control={
                            <V2Seg<"under" | "on">
                                label="Now Playing"
                                onChange={setWhere}
                                options={[
                                    { id: "under" as const, label: "Under" },
                                    { id: "on" as const, label: "On the picture" },
                                ]}
                                value={where}
                            />
                        }
                        line="Who’s watching: under the picture, or on it"
                        title="Now Playing"
                    />
                )}
                {show("np") && (
                    <V2SetRow
                        control={
                            <V2Seg<"on" | "under">
                                label="Now Playing progress"
                                onChange={setNpProgress}
                                options={[
                                    { id: "on" as const, label: "On the picture" },
                                    { id: "under" as const, label: "Under" },
                                ]}
                                value={npProgress}
                            />
                        }
                        line="How far in and when it ends: on the picture, or under it"
                        title="Now Playing progress"
                    />
                )}
                {show("cw") && (
                    <V2SetRow
                        control={
                            <V2Seg<"under" | "on">
                                label="Continue Watching"
                                onChange={setCwWho}
                                options={[
                                    { id: "under" as const, label: "Under" },
                                    { id: "on" as const, label: "On the picture" },
                                ]}
                                value={cwWho}
                            />
                        }
                        line="Who’s watching: under the card, or on its picture"
                        title="Continue Watching"
                    />
                )}
                {show("cw") && (
                    <V2SetRow
                        control={
                            <V2Seg<"on" | "under">
                                label="Continue Watching progress"
                                onChange={setCwProgress}
                                options={[
                                    { id: "on" as const, label: "On the picture" },
                                    { id: "under" as const, label: "Under" },
                                ]}
                                value={cwProgress}
                            />
                        }
                        line="How far in and where they stopped: on the picture, or under it"
                        title="Continue Watching progress"
                    />
                )}
                {show("cw") && (
                    <V2SetRow
                        control={
                            <V2Seg<"on" | "under">
                                label="Continue Watching time left"
                                onChange={setCwWhere}
                                options={[
                                    { id: "on" as const, label: "On the picture" },
                                    { id: "under" as const, label: "Under" },
                                ]}
                                value={cwWhere}
                            />
                        }
                        line="Time left: on the picture, or under it with the episode name"
                        title="Continue Watching time left"
                    />
                )}
                {show("cw") && (
                    <V2SetRow
                        control={
                            <V2Seg<"wide" | "same">
                                label="Continue Watching first card"
                                onChange={setCwFirst}
                                options={[
                                    { id: "wide" as const, label: "Wide" },
                                    { id: "same" as const, label: "Same size" },
                                ]}
                                value={cwFirst}
                            />
                        }
                        line="The latest title: one wide banner, or the same size as the rest"
                        title="Continue Watching first card"
                    />
                )}
                {show("cw") && (
                    <V2SetRow
                        control={
                            <V2Seg<"corner" | "above">
                                label="Out now"
                                onChange={setOutNow}
                                options={[
                                    { id: "corner" as const, label: "Corner" },
                                    { id: "above" as const, label: "Above the poster" },
                                ]}
                                value={outNow}
                            />
                        }
                        line="An episode that is out: a tag in the card’s corner, or a label above the poster"
                        title="Out now"
                    />
                )}
                {show("pages") && (
                    <V2SetRow
                        control={
                            <V2Seg<"show" | "hide">
                                label="Fold arrows"
                                onChange={setArrows}
                                options={[
                                    { id: "show" as const, label: "Show" },
                                    { id: "hide" as const, label: "Hide" },
                                ]}
                                value={arrows}
                            />
                        }
                        line="The arrow beside each section’s name. Hidden by default; they always show while arranging"
                        title="Fold arrows"
                    />
                )}
                {show("pages") && (
                    <V2SetRow
                        control={
                            <V2Seg<"on" | "off">
                                label="Tap a name to fold"
                                onChange={(v) => setNameTap(v === "on")}
                                options={[
                                    { id: "on" as const, label: "On" },
                                    { id: "off" as const, label: "Off" },
                                ]}
                                value={nameTap ? "on" : "off"}
                            />
                        }
                        line="Tapping a section’s name, its count or “folded” folds and unfolds it"
                        title="Tap a name to fold"
                    />
                )}
                {show("cw") && (
                    <V2SetRow
                        control={
                            <V2Seg<"picture" | "plain">
                                label="Card backgrounds"
                                onChange={setCardBg}
                                options={[
                                    { id: "picture" as const, label: "Picture" },
                                    { id: "plain" as const, label: "Plain" },
                                ]}
                                value={cardBg}
                            />
                        }
                        line="Continue Watching and Coming up: the show’s picture behind the words, or a plain background that’s easier to read"
                        title="Card backgrounds"
                    />
                )}
                {show("pages") && (
                    <V2SetRow
                        control={
                            <select
                                aria-label="Start page"
                                className={V2_SELECT_CLASS}
                                onChange={(e) => setStartPage(e.target.value)}
                                value={startPage}
                            >
                                {START_PAGES.map((p) => (
                                    <option key={p.href} value={p.href}>
                                        {p.label}
                                    </option>
                                ))}
                            </select>
                        }
                        line="Where SlickSync opens when you come back"
                        title="Start page"
                    />
                )}
                {show("pages") && (
                    <V2SetRow
                        control={
                            <select
                                aria-label="Vault opens on"
                                className={V2_SELECT_CLASS}
                                onChange={(e) => setVaultOpensOn(e.target.value)}
                                value={vaultOpensOn}
                            >
                                {VAULT_OPENS_ON.map((o) => (
                                    <option key={o.id} value={o.id}>
                                        {o.label}
                                    </option>
                                ))}
                            </select>
                        }
                        line={VAULT_OPENS_ON_LINE}
                        title="Vault opens on"
                    />
                )}
                {show("pages") && (
                    <V2SetRow
                        control={
                            <V2Switch
                                label="Keep each page’s filter"
                                on={keep}
                                onChange={setKeep}
                            />
                        }
                        line="Users, Groups, Addons and Activity open on the filter and order you last picked. Reset beside the filters puts a page back"
                        title="Keep each page’s filter"
                    />
                )}
                {show("pages") && (
                    <V2SetRow
                        control={
                            <V2Switch
                                label="Preview before Sync All"
                                on={syncPreview}
                                onChange={setSyncPreview}
                            />
                        }
                        line="Sync All on Users and Groups first shows what it will change for each person. Off, it starts at once"
                        title="Preview before Sync All"
                    />
                )}
                {show("pages") && (
                    <V2SetRow
                        control={<V2Switch label="Peek at a person" on={peek} onChange={setPeek} />}
                        line="On a computer, resting the mouse on someone’s card on Users opens a small card with what they’re watching"
                        title="Peek at a person"
                    />
                )}
                {show("pages") &&
                    helpers.map((h) => (
                        <V2SetRow
                            control={
                                h.id === "topbar" ? (
                                    <V2Seg<TopbarWhere>
                                        label={h.title}
                                        onChange={setBarWhere}
                                        options={TOPBAR_OPTIONS}
                                        value={barWhere}
                                    />
                                ) : (
                                    <V2Switch
                                        label={h.title}
                                        on={h.value}
                                        onChange={(on) => setHelper(h.id, on)}
                                    />
                                )
                            }
                            key={h.id}
                            line={h.line}
                            title={h.title}
                        />
                    ))}
            </>
        );
    }
    return (
        <div
            className="mt-5 space-y-4 rounded-xl p-4"
            style={{ border: "1px solid var(--color-surface-border)" }}
        >
            {show("pages") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Density</p>
                        <p className="text-muted text-xs">
                            Compact fits more cards and rows on screen
                        </p>
                    </div>
                    <div aria-label="Density" className="menu-seg" role="radiogroup">
                        {(["comfortable", "compact"] as const).map((d) => (
                            <button
                                aria-checked={density === d}
                                className={density === d ? "on" : ""}
                                key={d}
                                onClick={() => setDensity(d)}
                                role="radio"
                                type="button"
                            >
                                {d === "comfortable" ? "Comfortable" : "Compact"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("np") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Now Playing</p>
                        <p className="text-muted text-xs">
                            Who’s watching: under the picture, or on it
                        </p>
                    </div>
                    <div aria-label="Now Playing" className="menu-seg" role="radiogroup">
                        {(["under", "on"] as const).map((w) => (
                            <button
                                aria-checked={where === w}
                                className={where === w ? "on" : ""}
                                key={w}
                                onClick={() => setWhere(w)}
                                role="radio"
                                type="button"
                            >
                                {w === "under" ? "Under" : "On the picture"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("cw") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Card backgrounds</p>
                        <p className="text-muted text-xs">
                            Continue Watching and Coming up: the show’s picture behind the words, or
                            a plain background that’s easier to read
                        </p>
                    </div>
                    <div aria-label="Card backgrounds" className="menu-seg" role="radiogroup">
                        {(["picture", "plain"] as const).map((b) => (
                            <button
                                aria-checked={cardBg === b}
                                className={cardBg === b ? "on" : ""}
                                key={b}
                                onClick={() => setCardBg(b)}
                                role="radio"
                                type="button"
                            >
                                {b === "picture" ? "Picture" : "Plain"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("np") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Now Playing progress</p>
                        <p className="text-muted text-xs">
                            How far in and when it ends: on the picture, or under it
                        </p>
                    </div>
                    <div aria-label="Now Playing progress" className="menu-seg" role="radiogroup">
                        {(["on", "under"] as const).map((w) => (
                            <button
                                aria-checked={npProgress === w}
                                className={npProgress === w ? "on" : ""}
                                key={w}
                                onClick={() => setNpProgress(w)}
                                role="radio"
                                type="button"
                            >
                                {w === "under" ? "Under" : "On the picture"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("cw") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Continue Watching</p>
                        <p className="text-muted text-xs">
                            Who’s watching: under the card, or on its picture
                        </p>
                    </div>
                    <div aria-label="Continue Watching" className="menu-seg" role="radiogroup">
                        {(["under", "on"] as const).map((w) => (
                            <button
                                aria-checked={cwWho === w}
                                className={cwWho === w ? "on" : ""}
                                key={w}
                                onClick={() => setCwWho(w)}
                                role="radio"
                                type="button"
                            >
                                {w === "under" ? "Under" : "On the picture"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("cw") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">
                            Continue Watching progress
                        </p>
                        <p className="text-muted text-xs">
                            How far in and where they stopped: on the picture, or under it
                        </p>
                    </div>
                    <div
                        aria-label="Continue Watching progress"
                        className="menu-seg"
                        role="radiogroup"
                    >
                        {(["on", "under"] as const).map((w) => (
                            <button
                                aria-checked={cwProgress === w}
                                className={cwProgress === w ? "on" : ""}
                                key={w}
                                onClick={() => setCwProgress(w)}
                                role="radio"
                                type="button"
                            >
                                {w === "on" ? "On the picture" : "Under"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("cw") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">
                            Continue Watching time left
                        </p>
                        <p className="text-muted text-xs">
                            Time left: on the picture, or under it with the episode name
                        </p>
                    </div>
                    <div
                        aria-label="Continue Watching time left"
                        className="menu-seg"
                        role="radiogroup"
                    >
                        {(["on", "under"] as const).map((w) => (
                            <button
                                aria-checked={cwWhere === w}
                                className={cwWhere === w ? "on" : ""}
                                key={w}
                                onClick={() => setCwWhere(w)}
                                role="radio"
                                type="button"
                            >
                                {w === "on" ? "On the picture" : "Under"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("cw") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">
                            Continue Watching first card
                        </p>
                        <p className="text-muted text-xs">
                            The latest title: one wide banner, or the same size as the rest
                        </p>
                    </div>
                    <div
                        aria-label="Continue Watching first card"
                        className="menu-seg"
                        role="radiogroup"
                    >
                        {(["wide", "same"] as const).map((w) => (
                            <button
                                aria-checked={cwFirst === w}
                                className={cwFirst === w ? "on" : ""}
                                key={w}
                                onClick={() => setCwFirst(w)}
                                role="radio"
                                type="button"
                            >
                                {w === "wide" ? "Wide" : "Same size"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("cw") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Out now</p>
                        <p className="text-muted text-xs">
                            An episode that is out: a tag in the card’s corner, or a label above the
                            poster
                        </p>
                    </div>
                    <div aria-label="Out now" className="menu-seg" role="radiogroup">
                        {(["corner", "above"] as const).map((w) => (
                            <button
                                aria-checked={outNow === w}
                                className={outNow === w ? "on" : ""}
                                key={w}
                                onClick={() => setOutNow(w)}
                                role="radio"
                                type="button"
                            >
                                {w === "corner" ? "Corner" : "Above the poster"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("pages") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Fold arrows</p>
                        <p className="text-muted text-xs">
                            The arrow beside each section’s name. Hidden by default; they always
                            show while arranging
                        </p>
                    </div>
                    <div aria-label="Fold arrows" className="menu-seg" role="radiogroup">
                        {(["show", "hide"] as const).map((v) => (
                            <button
                                aria-checked={arrows === v}
                                className={arrows === v ? "on" : ""}
                                key={v}
                                onClick={() => setArrows(v)}
                                role="radio"
                                type="button"
                            >
                                {v === "show" ? "Show" : "Hide"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("pages") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Tap a name to fold</p>
                        <p className="text-muted text-xs">
                            Tapping a section’s name, its count or “folded” folds and unfolds it
                        </p>
                    </div>
                    <div aria-label="Tap a name to fold" className="menu-seg" role="radiogroup">
                        {([true, false] as const).map((v) => (
                            <button
                                aria-checked={nameTap === v}
                                className={nameTap === v ? "on" : ""}
                                key={String(v)}
                                onClick={() => setNameTap(v)}
                                role="radio"
                                type="button"
                            >
                                {v ? "On" : "Off"}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {show("pages") && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Start page</p>
                        <p className="text-muted text-xs">
                            Where SlickSync opens when you come back
                        </p>
                    </div>
                    <select
                        aria-label="Start page"
                        className="input-base rounded-lg px-3 py-2 text-sm"
                        onChange={(e) => setStartPage(e.target.value)}
                        style={{
                            background: "var(--color-surface-hover)",
                            border: "1px solid var(--color-surface-border)",
                            color: "var(--color-text)",
                            width: "11rem",
                        }}
                        value={startPage}
                    >
                        {START_PAGES.map((p) => (
                            <option key={p.href} value={p.href}>
                                {p.label}
                            </option>
                        ))}
                    </select>
                </div>
            )}
            {show("pages") && (
                <div
                    className="flex flex-wrap items-center gap-x-4 gap-y-2"
                    data-setting="Vault opens on"
                >
                    <div className="min-w-[12rem] flex-1">
                        <p className="font-medium text-default text-sm">Vault opens on</p>
                        <p className="text-muted text-xs">{VAULT_OPENS_ON_LINE}</p>
                    </div>
                    <select
                        aria-label="Vault opens on"
                        className="input-base rounded-lg px-3 py-2 text-sm"
                        onChange={(e) => setVaultOpensOn(e.target.value)}
                        style={{
                            background: "var(--color-surface-hover)",
                            border: "1px solid var(--color-surface-border)",
                            color: "var(--color-text)",
                            width: "11rem",
                        }}
                        value={vaultOpensOn}
                    >
                        {VAULT_OPENS_ON.map((o) => (
                            <option key={o.id} value={o.id}>
                                {o.label}
                            </option>
                        ))}
                    </select>
                </div>
            )}
            {show("pages") && (
                <div className="flex items-center gap-4" data-fx-row="">
                    <div className="min-w-0 flex-1">
                        <p className="font-medium text-default text-sm">
                            Keep each page&apos;s filter
                        </p>
                        <p className="text-muted text-xs">
                            Users, Groups, Addons and Activity open on the filter and order you last
                            picked. Reset beside the filters puts a page back
                        </p>
                    </div>
                    <ToggleSwitch checked={keep} onChange={() => setKeep(!keep)} />
                </div>
            )}
            {show("pages") && (
                <div className="flex items-center gap-4" data-setting="Preview before Sync All">
                    <div className="min-w-0 flex-1">
                        <p className="font-medium text-default text-sm">Preview before Sync All</p>
                        <p className="text-muted text-xs">
                            Sync All on Users and Groups first shows what it will change for each
                            person. Off, it starts at once
                        </p>
                    </div>
                    <ToggleSwitch
                        checked={syncPreview}
                        onChange={() => setSyncPreview(!syncPreview)}
                    />
                </div>
            )}
            {show("pages") && (
                <div className="flex items-center gap-4" data-setting="Peek at a person">
                    <div className="min-w-0 flex-1">
                        <p className="font-medium text-default text-sm">Peek at a person</p>
                        <p className="text-muted text-xs">
                            On a computer, resting the mouse on someone&apos;s card on Users opens a
                            small card with what they&apos;re watching
                        </p>
                    </div>
                    <ToggleSwitch checked={peek} onChange={() => setPeek(!peek)} />
                </div>
            )}
            {show("pages") &&
                helpers.map((h) => (
                    <div
                        className={
                            h.id === "topbar"
                                ? "flex flex-wrap items-center gap-x-4 gap-y-2"
                                : "flex items-center gap-4"
                        }
                        data-setting={h.title}
                        key={h.id}
                    >
                        <div
                            className={
                                h.id === "topbar" ? "min-w-[12rem] flex-1" : "min-w-0 flex-1"
                            }
                        >
                            <p className="font-medium text-default text-sm">{h.title}</p>
                            <p className="text-muted text-xs">{h.line}</p>
                        </div>
                        {h.id === "topbar" ? (
                            <div aria-label={h.title} className="menu-seg" role="radiogroup">
                                {TOPBAR_OPTIONS.map((o) => (
                                    <button
                                        aria-checked={barWhere === o.id}
                                        className={barWhere === o.id ? "on" : ""}
                                        key={o.id}
                                        onClick={() => setBarWhere(o.id)}
                                        role="radio"
                                        type="button"
                                    >
                                        {o.label}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <ToggleSwitch
                                checked={h.value}
                                onChange={() => setHelper(h.id, !h.value)}
                            />
                        )}
                    </div>
                ))}
        </div>
    );
}
