"use client";

// Settings → Themes → Menu highlight: the ten styles as tiles (the picked one
// is a live example), the light panel for Orbit and Aurora, colour, strength
// and Reset. The choice itself lives in lib/menuHighlight.tsx.

import {
    ArrowPathIcon,
    CheckIcon,
    InformationCircleIcon,
    PlayIcon,
    PlusIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import { showResetWithUndo } from "@/components/ui/undoToast";
import {
    type MenuHighlight,
    MH_DEFAULT,
    MH_EDGES,
    MH_FILLS,
    MH_WARM_GRADIENT,
    type MhStyle,
    menuHighlightFxMarkup,
    useMenuHighlight,
} from "@/lib/menuHighlight";

const STYLES: Record<MhStyle, [string, string]> = {
    aurora: ["Aurora", "A glow of colors runs round the edge"],
    bar: ["Side bar", "A tint and a bar on the left"],
    edge: ["Edge", "A bright edge that fades out"],
    edgeGlow: ["Edge and glow", "The edge, with a glow inside"],
    orbit: ["Orbit", "A light goes round a thin ring"],
    outline: ["Outline", "A ring around it"],
    ringGlow: ["Ring and glow", "A full ring, with a glow inside"],
    soft: ["Soft", "A tint of the color behind it"],
    softRing: ["Soft ring", "A full ring that softens"],
    solid: ["Solid", "Filled with the color"],
};

export function menuHighlightName(style: MhStyle) {
    return STYLES[style][0];
}

const COLOURS: { id: MenuHighlight["colour"]; name: string; c: string; dark: boolean }[] = [
    { c: "var(--color-primary)", dark: false, id: "accent", name: "Theme accent" },
    { c: "#ffffff", dark: true, id: "white", name: "White" },
    { c: "#60a5fa", dark: false, id: "blue", name: "Blue" },
    { c: "#34d399", dark: true, id: "green", name: "Green" },
    { c: "#fbbf24", dark: true, id: "amber", name: "Amber" },
    { c: "#f472b6", dark: false, id: "pink", name: "Pink" },
];

/** What it is set to, for its folded row: "Aurora · warm to cool", "Soft · theme accent". */
export function menuHighlightSummary(mh: MenuHighlight) {
    const colour =
        mh.style === "aurora" && mh.aucolours === "warm"
            ? "Warm to cool"
            : mh.colour === "custom"
              ? "Custom color"
              : COLOURS.find((c) => c.id === mh.colour)?.name || "Theme accent";
    return `${STYLES[mh.style][0]} · ${colour.toLowerCase()}`;
}

const MUTED = "var(--color-text-muted)";
const BORDER = "var(--color-surface-border)";

function CircleArrow({ acw }: { acw?: boolean }) {
    return (
        <svg
            aria-hidden="true"
            className="h-[15px] w-[15px] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
        >
            <path
                d={
                    acw
                        ? "M5.94 8.5A7 7 0 1 0 12 5M12 5 14.5 2.5M12 5 14.5 7.5"
                        : "M18.06 8.5A7 7 0 1 1 12 5M12 5 9.5 2.5M12 5 9.5 7.5"
                }
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function Label({ text, hint }: { text: string; hint?: string }) {
    return (
        <div className="mb-2.5 flex flex-wrap items-baseline gap-2">
            <span className="font-semibold text-default text-sm">{text}</span>
            {hint && <span className="text-muted text-xs">{hint}</span>}
        </div>
    );
}

function Group({ children }: { children: ReactNode }) {
    return (
        <div className="mb-2 font-semibold text-[11px] text-muted uppercase tracking-[.06em]">
            {children}
        </div>
    );
}

/** A row lit in a style, drawn by React (the tiles); live menus are lit by lib/menuHighlight.
 *  `still` shows Orbit and Aurora as they look once they stop; `now` starts them without the wait. */
function Lit({
    style,
    r,
    className,
    children,
    still,
    now,
    ...row
}: {
    style: MhStyle;
    r: number;
    className: string;
    children: ReactNode;
    "data-row": number;
    onPointerEnter: () => void;
    still?: boolean;
    now?: boolean;
}) {
    return (
        <div
            {...row}
            className={className}
            data-mh={style}
            data-mh-still={still || undefined}
            style={
                {
                    "--mh-r": `${r}px`,
                    "--mh-rx": `${r - 0.75}px`,
                    borderRadius: r,
                    ...(now ? { "--mh-auwait": "0s", "--mh-wait": "0s" } : {}),
                } as CSSProperties
            }
        >
            {children}
            {!MH_FILLS.includes(style) && (
                <span
                    aria-hidden="true"
                    className="mh-fx"
                    dangerouslySetInnerHTML={{ __html: menuHighlightFxMarkup() }}
                />
            )}
        </div>
    );
}

function Pills<T extends string>({
    label,
    value,
    options,
    onChange,
    disabled,
}: {
    label: string;
    value: T;
    options: [T, ReactNode][];
    onChange: (v: T) => void;
    disabled?: boolean;
}) {
    return (
        <div
            aria-disabled={disabled || undefined}
            aria-label={label}
            className="inline-flex max-w-full flex-wrap gap-0.5 rounded-full p-[3px]"
            role="radiogroup"
            style={{
                background: "var(--color-bg-subtle)",
                border: `1px solid ${BORDER}`,
                opacity: disabled ? 0.45 : undefined,
            }}
        >
            {options.map(([id, name]) => {
                const on = id === value;
                return (
                    <button
                        aria-checked={on}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-[7px] text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? "font-semibold" : "font-medium"} ${disabled ? "cursor-default" : "cursor-pointer"}`}
                        disabled={disabled}
                        key={id}
                        onClick={() => onChange(id)}
                        role="radio"
                        style={{
                            background: on ? "var(--color-primary-solid)" : "transparent",
                            color: on ? "var(--color-on-primary-solid, #fff)" : MUTED,
                        }}
                        type="button"
                    >
                        {name}
                    </button>
                );
            })}
        </div>
    );
}

function Tile({
    id,
    on,
    again,
    onPick,
}: {
    id: MhStyle;
    on: boolean;
    again: string;
    onPick: () => void;
}) {
    const [name, blurb] = STYLES[id];
    const moves = id === "orbit" || id === "aurora";
    // The picked tile is the example: the option under the pointer or finger is
    // lit, as in a real menu. Each tap and each change lights it afresh, so
    // Orbit and Aurora start again. The other tiles keep Details lit.
    const [at, setAt] = useState(1);
    const [taps, setTaps] = useState(0);
    const lit = on ? at : 1;
    // Orbit and Aurora when not picked: they rest as they look once they stop,
    // and play from the start, straight away, while pointed at or focused.
    const [shows, setShows] = useState(0);
    const preview = moves && !on;
    const showing = preview && shows > 0;
    const show = () => {
        if (preview) {
            setShows((n) => n + 1);
        }
    };
    const rest = () => setShows(0);
    return (
        <button
            aria-checked={on}
            className="relative flex cursor-pointer flex-col gap-2.5 rounded-[14px] p-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onBlur={rest}
            onClick={(e) => {
                if (e.detail === 0) {
                    setAt(1); // TV remote or keyboard
                }
                setTaps((n) => n + 1);
                onPick();
            }}
            onFocus={show}
            onPointerDown={(e) => {
                const row = (e.target as Element).closest("[data-row]");
                setAt(row ? Number(row.getAttribute("data-row")) : 1);
            }}
            onPointerEnter={(e) => {
                if (e.pointerType !== "touch") {
                    show();
                }
            }}
            onPointerLeave={(e) => {
                if (e.pointerType !== "touch") {
                    rest();
                }
            }}
            role="radio"
            style={{
                background: on ? "var(--color-primary-muted)" : "var(--color-bg-subtle)",
                border: on ? "2px solid var(--color-primary)" : `1px solid ${BORDER}`,
            }}
            type="button"
        >
            <div
                aria-hidden="true"
                className="flex w-full flex-col gap-[3px] rounded-[10px] p-[5px]"
                // A finger lifting keeps its option lit; a mouse leaving goes back to Details.
                onPointerLeave={(e) => {
                    if (on && e.pointerType !== "touch") {
                        setAt(1);
                    }
                }}
                style={{ background: "var(--color-surface)", border: `1px solid ${BORDER}` }}
            >
                {(["Resume", "Details", "Remove"] as const).map((t, i) => {
                    const Icon = i === 0 ? PlayIcon : i === 1 ? InformationCircleIcon : XMarkIcon;
                    const body = (
                        <>
                            <Icon className="h-[13px] w-[13px] shrink-0" style={{ color: MUTED }} />
                            {t}
                        </>
                    );
                    const cls = "flex items-center gap-[7px] px-2 py-1.5 text-xs text-default";
                    const enter = () => {
                        if (on) {
                            setAt(i);
                        }
                    };
                    return i === lit ? (
                        <Lit
                            className={cls}
                            data-row={i}
                            key={
                                on
                                    ? `${t}:${taps}:${again}`
                                    : preview
                                      ? `${t}:show${shows}:${again}`
                                      : t
                            }
                            now={showing}
                            onPointerEnter={enter}
                            r={7}
                            still={preview && !showing}
                            style={id}
                        >
                            {body}
                        </Lit>
                    ) : (
                        <div
                            className={cls}
                            data-row={i}
                            key={t}
                            onPointerEnter={enter}
                            style={{ borderRadius: 7 }}
                        >
                            {body}
                        </div>
                    );
                })}
            </div>
            <div className="flex flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-1.5 font-semibold text-default text-sm">
                    {name}
                    {id === MH_DEFAULT.style && (
                        <span
                            className="rounded-full px-1.5 py-px font-semibold text-[10px] text-muted uppercase tracking-[.04em]"
                            style={{ border: `1px solid ${BORDER}` }}
                        >
                            Default
                        </span>
                    )}
                    {moves && (
                        <span
                            className="rounded-full px-1.5 py-px font-semibold text-[10px] uppercase tracking-[.04em]"
                            style={{
                                border: "1px solid color-mix(in srgb, var(--color-secondary) 40%, transparent)",
                                color: "var(--color-secondary)",
                            }}
                        >
                            Moves
                        </span>
                    )}
                </span>
                <span className="text-muted text-xs leading-[1.35]">{blurb}</span>
            </div>
            {on && (
                <span
                    className="absolute top-2 right-2 z-[2] flex h-5 w-5 items-center justify-center rounded-full"
                    style={{ background: "var(--color-primary-solid)" }}
                >
                    <CheckIcon
                        className="h-3 w-3"
                        strokeWidth={2.5}
                        style={{ color: "var(--color-on-primary-solid, #fff)" }}
                    />
                </span>
            )}
        </button>
    );
}

function Swatch({
    name,
    c,
    dark,
    on,
    onPick,
    extra,
}: {
    name: string;
    c: string;
    dark: boolean;
    on: boolean;
    onPick: () => void;
    extra?: ReactNode;
}) {
    return (
        <button
            aria-checked={on}
            aria-label={name}
            className="flex w-20 cursor-pointer flex-col items-center gap-1.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            onClick={onPick}
            role="radio"
            type="button"
        >
            <span
                className="flex h-[34px] w-[34px] items-center justify-center rounded-full"
                style={{
                    background: c,
                    boxShadow: on
                        ? "0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-primary)"
                        : "inset 0 0 0 1px rgba(255,255,255,.18)",
                }}
            >
                {on && (
                    <CheckIcon
                        className="h-[15px] w-[15px]"
                        strokeWidth={2.5}
                        style={{ color: dark ? "#0b0b10" : "#fff" }}
                    />
                )}
            </span>
            <span
                className={`whitespace-nowrap text-center text-[11.5px] leading-[1.25] ${on ? "font-semibold text-default" : "text-muted"}`}
            >
                {name}
                {extra}
            </span>
        </button>
    );
}

/** The bright half of a custom colour decides the check mark's colour. */
function isLight(hex: string) {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

export function MenuHighlightSettings() {
    const [mh, set] = useMenuHighlight();
    const isFill = MH_FILLS.includes(mh.style);
    const picker = useRef<HTMLInputElement>(null);
    // A new choice lights the picked tile again from the start.
    const again = JSON.stringify(mh);
    // Aurora has its own colours, Warm to cool, as the first swatch; any other
    // swatch turns the whole comet that colour.
    const aurora = mh.style === "aurora";
    const ownColour = !aurora || mh.aucolours === "own";
    const colour = (c: Partial<MenuHighlight>) => set(aurora ? { ...c, aucolours: "own" } : c);

    const waitOptions: [MenuHighlight["wait"], string][] = [
        ["now", "Right away"],
        ["half", "After a moment"],
        ["long", "After a longer wait"],
    ];
    const speedOptions: [MenuHighlight["speed"], string][] = [
        ["slow", "Slow"],
        ["normal", "Normal"],
        ["fast", "Fast"],
    ];
    const cw: ReactNode = (
        <>
            <CircleArrow />
            Clockwise
        </>
    );
    const acw: ReactNode = (
        <>
            <CircleArrow acw />
            Counterclockwise
        </>
    );

    return (
        <div className="flex flex-col gap-[26px]">
            <div>
                <Label text="Style" />
                <Group>Fills</Group>
                <div
                    aria-label="Fills"
                    className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4"
                    role="radiogroup"
                >
                    {MH_FILLS.map((id) => (
                        <Tile
                            again={again}
                            id={id}
                            key={id}
                            on={mh.style === id}
                            onPick={() => set({ style: id })}
                        />
                    ))}
                </div>
                <Group>Edges and lights</Group>
                <div
                    aria-label="Edges and lights"
                    className="grid grid-cols-2 gap-3 md:grid-cols-4"
                    role="radiogroup"
                >
                    {MH_EDGES.map((id) => (
                        <Tile
                            again={again}
                            id={id}
                            key={id}
                            on={mh.style === id}
                            onPick={() => set({ style: id })}
                        />
                    ))}
                </div>

                {(mh.style === "orbit" || mh.style === "aurora") && (
                    <div
                        className="mt-3.5 flex flex-col gap-3.5 rounded-[14px] px-4 py-3.5"
                        style={{
                            background: "var(--color-bg-subtle)",
                            border: `1px solid ${BORDER}`,
                        }}
                    >
                        <div className="font-semibold text-[13px] text-default">
                            {mh.style === "orbit" ? "Orbit" : "Aurora"} light
                        </div>
                        {mh.style === "orbit" ? (
                            <>
                                <div>
                                    <Label
                                        hint="how long the pointer rests before the light comes on"
                                        text="Light starts"
                                    />
                                    <Pills
                                        label="Light starts"
                                        onChange={(v) => set({ wait: v })}
                                        options={waitOptions}
                                        value={mh.wait}
                                    />
                                </div>
                                <div>
                                    <Label text="Goes round" />
                                    <Pills
                                        label="Goes round"
                                        onChange={(v) => set({ laps: v })}
                                        options={[
                                            ["four", "4 times, then a still ring"],
                                            ["always", "The whole time"],
                                        ]}
                                        value={mh.laps}
                                    />
                                </div>
                                <div>
                                    <Label text="Direction" />
                                    <Pills
                                        label="Direction"
                                        onChange={(v) => set({ dir: v })}
                                        options={[
                                            ["cw", cw],
                                            ["acw", acw],
                                        ]}
                                        value={mh.dir}
                                    />
                                </div>
                                <div>
                                    <Label
                                        hint="one lap takes 4, 2.6 or 1.6 seconds"
                                        text="Speed"
                                    />
                                    <Pills
                                        label="Speed"
                                        onChange={(v) => set({ speed: v })}
                                        options={speedOptions}
                                        value={mh.speed}
                                    />
                                </div>
                            </>
                        ) : (
                            <>
                                <div>
                                    <Label
                                        hint="how long the pointer rests before the light comes on"
                                        text="Light starts"
                                    />
                                    <Pills
                                        label="Light starts"
                                        onChange={(v) => set({ auwait: v })}
                                        options={waitOptions}
                                        value={mh.auwait}
                                    />
                                </div>
                                <div>
                                    <Label text="Goes round" />
                                    <Pills
                                        label="Goes round"
                                        onChange={(v) => set({ aulaps: v })}
                                        options={[
                                            ["always", "The whole time"],
                                            ["four", "4 times, then a still glow"],
                                        ]}
                                        value={mh.aulaps}
                                    />
                                </div>
                                <div>
                                    <Label text="Direction" />
                                    <Pills
                                        label="Direction"
                                        onChange={(v) => set({ audir: v })}
                                        options={[
                                            ["acw", acw],
                                            ["cw", cw],
                                        ]}
                                        value={mh.audir}
                                    />
                                </div>
                                <div>
                                    <Label
                                        hint="one lap takes 3.2, 2 or 1.25 seconds"
                                        text="Speed"
                                    />
                                    <Pills
                                        label="Speed"
                                        onChange={(v) => set({ auspeed: v })}
                                        options={speedOptions}
                                        value={mh.auspeed}
                                    />
                                </div>
                            </>
                        )}
                    </div>
                )}
            </div>

            <div>
                <Label
                    hint={aurora ? "Warm to cool, or one color for the whole comet" : undefined}
                    text="Color"
                />
                <div
                    aria-label="Color"
                    className="flex flex-wrap gap-x-1.5 gap-y-2.5"
                    role="radiogroup"
                >
                    {aurora && (
                        <Swatch
                            c={MH_WARM_GRADIENT}
                            dark={false}
                            extra={
                                <>
                                    <br />
                                    <span className="font-normal text-[10px] text-muted">
                                        default
                                    </span>
                                </>
                            }
                            name="Warm to cool"
                            on={!ownColour}
                            onPick={() => set({ aucolours: "warm" })}
                        />
                    )}
                    {COLOURS.map((x) => (
                        <Swatch
                            c={x.c}
                            dark={x.dark}
                            extra={
                                x.id === "accent" && !aurora ? (
                                    <>
                                        <br />
                                        <span className="font-normal text-[10px] text-muted">
                                            default
                                        </span>
                                    </>
                                ) : undefined
                            }
                            key={x.id}
                            name={x.name}
                            on={ownColour && mh.colour === x.id}
                            onPick={() => colour({ colour: x.id })}
                        />
                    ))}
                    {mh.colour === "custom" ? (
                        <Swatch
                            c={mh.custom}
                            dark={isLight(mh.custom)}
                            name="Custom"
                            on={ownColour}
                            onPick={() => picker.current?.click()}
                        />
                    ) : (
                        <button
                            aria-checked={false}
                            aria-label="Custom color"
                            className="flex w-20 cursor-pointer flex-col items-center gap-1.5 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            onClick={() => picker.current?.click()}
                            role="radio"
                            type="button"
                        >
                            <span
                                className="flex h-[34px] w-[34px] items-center justify-center rounded-full"
                                style={{
                                    background:
                                        "conic-gradient(#f87171,#fbbf24,#34d399,#60a5fa,#a78bfa,#f472b6,#f87171)",
                                }}
                            >
                                <span
                                    className="flex h-5 w-5 items-center justify-center rounded-full"
                                    style={{ background: "var(--color-surface)" }}
                                >
                                    <PlusIcon
                                        className="h-[13px] w-[13px] text-default"
                                        strokeWidth={2.2}
                                    />
                                </span>
                            </span>
                            <span className="text-[11.5px] text-muted">Custom</span>
                        </button>
                    )}
                    <input
                        aria-hidden="true"
                        className="sr-only"
                        onChange={(e) => colour({ colour: "custom", custom: e.target.value })}
                        ref={picker}
                        tabIndex={-1}
                        type="color"
                        value={mh.custom}
                    />
                </div>
            </div>

            <div>
                <Label
                    hint={
                        isFill
                            ? "How much color shows"
                            : "For the fills; edges and lights always use the full color"
                    }
                    text="Strength"
                />
                <Pills
                    disabled={!isFill || mh.style === "solid"}
                    label="Strength"
                    onChange={(v) => set({ strength: v })}
                    options={[
                        ["subtle", "Subtle"],
                        ["medium", "Medium"],
                        ["strong", "Strong"],
                    ]}
                    value={mh.strength}
                />
            </div>

            <div>
                <div className="flex flex-col items-start gap-3">
                    <p className="m-0 max-w-[420px] text-[13px] text-muted leading-[1.5]">
                        Used in every menu that pops up: right-click or press-and-hold on a poster,
                        Open in, user and addon menus, pickers. On a phone it shows while your
                        finger is on an option; with a TV remote or keyboard, on the option you are
                        on.
                    </p>
                    <p className="m-0 max-w-[420px] text-[13px] text-muted leading-[1.5]">
                        Orbit and Aurora move only on the option you are on, and stand still if your
                        device asks for less motion. Saved to your account, so it follows you to
                        every device.
                    </p>
                    <button
                        className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] px-3.5 py-2 font-medium text-[13px] text-default focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        onClick={() => {
                            // Helpers → Undo after Reset: only a highlight that was changed has anything to go back from.
                            const was = mh;
                            const changed = JSON.stringify(was) !== JSON.stringify(MH_DEFAULT);
                            set(null);
                            if (changed) {
                                showResetWithUndo(
                                    "Menu highlight reset",
                                    "The highlight is back to the default look.",
                                    () => set(was)
                                );
                            }
                        }}
                        style={{
                            background: "var(--color-bg-subtle)",
                            border: `1px solid ${BORDER}`,
                        }}
                        type="button"
                    >
                        <ArrowPathIcon className="h-4 w-4" style={{ color: MUTED }} />
                        Reset to default
                    </button>
                </div>
            </div>
        </div>
    );
}
