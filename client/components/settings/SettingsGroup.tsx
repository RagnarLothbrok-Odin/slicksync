"use client";

import {
    Bars3Icon,
    ChevronRightIcon,
    CursorArrowRaysIcon,
    PlayIcon,
    RectangleStackIcon,
    SparklesIcon,
} from "@heroicons/react/24/outline";
import { type CSSProperties, type ReactNode, useState } from "react";
import { menuHighlightSummary } from "@/components/settings/MenuHighlightSection";
import { Glide } from "@/components/ui/Glide";
import { arrangeMenu } from "@/lib/adminMenu";
import {
    useDensity,
    useEffectChoices,
    useMenuArrangement,
    useMotionChoice,
    useNowPlayingProgress,
    useNowPlayingWho,
} from "@/lib/arrange";
import { EFFECTS } from "@/lib/effects";
import { useMenuHighlight } from "@/lib/menuHighlight";
import { HELPERS } from "@/lib/quickHelpers";

// Settings → Themes → Layout: its long run of rows sits in named groups that
// are folded when the page opens. The whole strip is the button. One opened
// stays open while Settings is open (the Themes panel stays mounted across its
// tabs) and is folded again once Settings is left: nothing is remembered. A
// folded group's rows stay on the page (hidden), so the Settings search still
// finds them; jumping to one opens its group (see the settings page).
export function SettingsGroup({
    id,
    icon,
    title,
    summary,
    count,
    v2 = false,
    bodyStyle,
    children,
}: {
    id: string;
    icon: ReactNode;
    title: string;
    /** What it is set to right now, in a few words. */
    summary: string;
    count: number;
    v2?: boolean;
    bodyStyle?: CSSProperties;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const toggle = () => setOpen((o) => !o);
    return (
        <div className={`set-fold${open ? "open" : ""}`} data-fold={id}>
            <button aria-expanded={open} className="set-fold-head" onClick={toggle} type="button">
                <span className="set-fold-ic">{icon}</span>
                <span className="set-fold-name">
                    <b className="font-display">{title}</b>
                    <span>{summary}</span>
                </span>
                <span className="set-fold-count">{count} settings</span>
                <ChevronRightIcon className="set-fold-chev h-4 w-4" />
            </button>
            <Glide
                className={`set-fold-body${v2 ? "divide-y" : ""}`}
                data-fold-body=""
                keep
                open={open}
                style={{ borderColor: "var(--color-surface-border)", ...bodyStyle }}
            >
                {children}
            </Glide>
        </div>
    );
}

/** A small colored label that splits a long group. */
export function SettingsLabel({ children }: { children: ReactNode }) {
    return <p className="set-label">{children}</p>;
}

interface GroupProps {
    children: ReactNode;
    v2?: boolean;
}

export function EffectsGroup({ v2, children }: GroupProps) {
    const { motion } = useMotionChoice();
    const { choices } = useEffectChoices();
    const on = choices.filter((c) => c.value).length;
    const how =
        motion === "reduced"
            ? "Motion reduced"
            : motion === "full"
              ? "Full motion"
              : "Motion follows the device";
    return (
        <SettingsGroup
            count={EFFECTS.length + 1}
            icon={<SparklesIcon className="h-5 w-5" />}
            id="effects"
            summary={`${how} · ${on} of ${EFFECTS.length} effects on`}
            title="Effects and motion"
            v2={v2}
        >
            {children}
        </SettingsGroup>
    );
}

// Its tiles and pickers are wide, so they get the whole width of the group.
const WIDE_BODY: CSSProperties = { padding: "14px 16px 18px" };

export function MenuHighlightGroup({ v2, children }: GroupProps) {
    const [mh] = useMenuHighlight();
    return (
        <SettingsGroup
            bodyStyle={WIDE_BODY}
            count={7}
            icon={<CursorArrowRaysIcon className="h-5 w-5" />}
            id="menuHighlight"
            summary={menuHighlightSummary(mh)}
            title="Menu highlight"
            v2={v2}
        >
            {children}
        </SettingsGroup>
    );
}

export function MenuGroup({ v2, count, children }: GroupProps & { count: number }) {
    const { menu } = useMenuArrangement();
    const { shown, more } = arrangeMenu(menu);
    return (
        <SettingsGroup
            count={count}
            icon={<Bars3Icon className="h-5 w-5" />}
            id="menu"
            summary={`${shown.length} page${shown.length === 1 ? "" : "s"} in the bar${more.length ? ` · ${more.length} in More` : ""}`}
            title="Menu"
            v2={v2}
        >
            {children}
        </SettingsGroup>
    );
}

export function WatchGroup({ v2, children }: GroupProps) {
    const { where } = useNowPlayingWho();
    const { where: progress } = useNowPlayingProgress();
    return (
        <SettingsGroup
            count={8}
            icon={<PlayIcon className="h-5 w-5" />}
            id="watch"
            summary={`Names ${where === "under" ? "under the picture" : "on the picture"} · progress ${progress === "under" ? "under it" : "on it"}`}
            title="Now Playing and Continue Watching"
            v2={v2}
        >
            {children}
        </SettingsGroup>
    );
}

// Density, Fold arrows, Tap a name to fold, Start page, Vault opens on, Keep each page's
// filter, Preview before Sync All, Peek at a person, Grid or list, and the helpers.
const PAGES_ROWS = 9 + HELPERS.length;

export function PagesGroup({ v2, grid, children }: GroupProps & { grid: boolean }) {
    const { density } = useDensity();
    return (
        <SettingsGroup
            count={PAGES_ROWS}
            icon={<RectangleStackIcon className="h-5 w-5" />}
            id="pages"
            summary={`${density === "compact" ? "Compact" : "Comfortable"} · ${grid ? "grid" : "list"}`}
            title="Pages and cards"
            v2={v2}
        >
            {children}
        </SettingsGroup>
    );
}
