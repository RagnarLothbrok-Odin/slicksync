"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PersonalPageHint } from "@/components/user/PersonalPageHint";
import { PersonalPreferencesProvider } from "@/components/user/PersonalPreferences";
import { PersonTopbar } from "@/components/user/PersonTopbar";
import { UserAuthGate } from "@/components/user/UserAuthGate";
import { UserPageContainer } from "@/components/user/UserPageContainer";
import { PersonArrangeProvider } from "@/lib/arrange";
import { UserAuthProvider, useUserAuth } from "@/lib/hooks/useUserAuth";
import { UserMobileMenuContext } from "@/lib/hooks/useUserMobileMenu";

/**
 * User panel layout: the same top bar as the admin pages (PersonTopbar)
 *
 * All user pages (home, library, activity, etc.) use this layout.
 * Requires Stremio OAuth authentication.
 */
export default function UserLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    useEffect(() => {
        if (typeof document === "undefined") {
            return;
        }

        const path = pathname || "/user";

        let section = "Home";
        if (path.startsWith("/user/discover")) {
            section = "Discover";
        } else if (path.startsWith("/user/library")) {
            section = "Library";
        } else if (path.startsWith("/user/activity")) {
            section = "Activity";
        } else if (path.startsWith("/user/addons")) {
            section = "Addons";
        } else if (path.startsWith("/user/shares")) {
            section = "Shares";
        } else if (path.startsWith("/user/settings")) {
            section = "Settings";
        }

        document.title = `SlickSync - ${section}`;
    }, [pathname]);

    // Close mobile menu on route change
    useEffect(() => {
        setIsMobileMenuOpen(false);
    }, [pathname]);

    // globals.css gives the body overflow-x: hidden, which makes it the box a
    // sticky element measures against - and the top bar would scroll away with
    // the page. Unset while these pages are open, as AdminClientLayout does, so
    // the bar stays pinned.
    useEffect(() => {
        document.body.style.overflow = "unset";
        return () => {
            document.body.style.overflow = "";
        };
    }, []);

    const handleOpen = () => setIsMobileMenuOpen(true);
    const handleClose = () => setIsMobileMenuOpen(false);

    return (
        <UserAuthProvider>
            <UserAuthGate>
                <PersonArrange>
                    <PersonalPreferencesProvider>
                        <UserMobileMenuContext.Provider
                            value={{
                                isOpen: isMobileMenuOpen,
                                onClose: handleClose,
                                onOpen: handleOpen,
                            }}
                        >
                            <div className="relative min-h-screen">
                                {/* The collapsed nav opens inside the bar, so nothing locks the page
                behind it the way the old side drawer did. */}
                                <PersonTopbar />
                                <UserPageContainer>
                                    <PersonalPageHint />
                                    {children}
                                </UserPageContainer>
                            </div>
                        </UserMobileMenuContext.Provider>
                    </PersonalPreferencesProvider>
                </PersonArrange>
            </UserAuthGate>
        </UserAuthProvider>
    );
}

// Their own arrangement of their pages, saved to them (lib/arrange.tsx).
function PersonArrange({ children }: { children: React.ReactNode }) {
    const { userId, authKey } = useUserAuth();
    return (
        <PersonArrangeProvider authKey={authKey} userId={userId}>
            {children}
        </PersonArrangeProvider>
    );
}
