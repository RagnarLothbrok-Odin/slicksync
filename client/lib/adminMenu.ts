// The admin pages' menu: one list, in Top Navi's default order, that both the
// top bar (NebulaTopbar) and the Original sidebar arrange from. The account's
// own arrangement (Themes → Layout → Arrange the menu) reorders it and moves
// hidden pages into More; with no arrangement, each bar keeps its own default.

import {
    ChartBarIcon,
    ClockIcon,
    EnvelopeIcon,
    HomeIcon,
    MagnifyingGlassIcon,
    PuzzlePieceIcon,
    RectangleStackIcon,
    ShieldCheckIcon,
    UserGroupIcon,
    UsersIcon,
} from "@heroicons/react/24/outline";
import type { ComponentType } from "react";
import { arrangeKeys, type MenuArrangement } from "@/lib/arrange-core";

export interface MenuItem {
    href: string;
    icon: ComponentType<{ className?: string }>;
    label: string;
}

export const ADMIN_MENU: MenuItem[] = [
    { href: "/", icon: HomeIcon, label: "Dashboard" },
    { href: "/activity", icon: ClockIcon, label: "Activity" },
    { href: "/metrics", icon: ChartBarIcon, label: "Metrics" },
    { href: "/users", icon: UsersIcon, label: "Users" },
    { href: "/groups", icon: UserGroupIcon, label: "Groups" },
    { href: "/discover", icon: MagnifyingGlassIcon, label: "Discover" },
    { href: "/catalogs", icon: RectangleStackIcon, label: "Catalogs" },
    { href: "/addons", icon: PuzzlePieceIcon, label: "Addons" },
    { href: "/vault", icon: ShieldCheckIcon, label: "Vault" },
    { href: "/invitations", icon: EnvelopeIcon, label: "Invitations" },
];

/** Whether the menu has been arranged at all (order or hidden pages). */
export function menuIsArranged(menu: MenuArrangement) {
    return !!(menu.order?.length || menu.hidden?.length);
}

/** The menu in the arranged order, split into the bar and More. */
export function arrangeMenu(menu: MenuArrangement, items: MenuItem[] = ADMIN_MENU) {
    const byHref = new Map(items.map((i) => [i.href, i]));
    const { shown, hidden } = arrangeKeys(
        items.map((i) => i.href),
        { hidden: menu.hidden, order: menu.order }
    );
    return {
        more:
            menu.more === false
                ? []
                : hidden.map((h) => byHref.get(h)).filter((entry) => entry !== undefined),
        shown: shown.map((h) => byHref.get(h)).filter((entry) => entry !== undefined),
    };
}
