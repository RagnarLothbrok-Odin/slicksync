"use client";

// A person's own pages in the Original layout: the same sidebar the admin
// pages use, with their links and their account at its foot.

import {
    ClockIcon,
    Cog6ToothIcon,
    FilmIcon,
    HomeIcon,
    PuzzlePieceIcon,
} from "@heroicons/react/24/outline";
import { usePathname } from "next/navigation";
import { PanelSwitcher } from "@/components/layout/PanelSwitcher";
import { SidebarFrame } from "@/components/layout/Sidebar";
import { useUserAuth } from "@/lib/hooks/useUserAuth";

const ITEMS = [
    { href: "/user", icon: HomeIcon, name: "Home" },
    { href: "/user/library", icon: FilmIcon, name: "Library" },
    { href: "/user/activity", icon: ClockIcon, name: "Activity" },
    { href: "/user/addons", icon: PuzzlePieceIcon, name: "Addons" },
    { href: "/user/settings", icon: Cog6ToothIcon, name: "Settings" },
];

export function PersonSidebar() {
    const pathname = usePathname() || "/user";
    const { userInfo, logout, provider } = useUserAuth();
    // A Jellyfin sign-in has no addon list of its own (same as the top bar).
    const items = ITEMS.filter((i) => provider !== "jellyfin" || i.href !== "/user/addons");
    const isItemActive = (href: string) =>
        href === "/user"
            ? pathname === "/user"
            : pathname === href || pathname.startsWith(`${href}/`);
    const handleLogout = () => {
        logout();
        window.location.href = "/login?mode=user";
    };
    return (
        <div className="hidden md:block">
            <SidebarFrame
                account={<PanelSwitcher mode="user" onLogout={handleLogout} userInfo={userInfo} />}
                homeHref="/user"
                isItemActive={isItemActive}
                sections={[{ id: "mine", items, label: "My space" }]}
            />
        </div>
    );
}
