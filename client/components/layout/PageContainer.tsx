"use client";

import { motion } from "framer-motion";
import { type ReactNode, useRef } from "react";
import { useListEffect } from "@/lib/effects";

interface PageContainerProps {
    children: ReactNode;
    className?: string;
    // Set by AdminClientLayout when Nebula layout mode is rendering its own
    // top-nav chrome instead of the sidebar for this page - without this, the
    // page content would still be offset by the sidebar's width even though
    // nothing is actually reserving that space.
    noSidebarOffset?: boolean;
}

export function PageContainer({ children, className, noSidebarOffset }: PageContainerProps) {
    const offsetClass = noSidebarOffset ? "" : "ml-0 md:ml-60";
    return (
        <motion.main
            animate={{ opacity: 1 }}
            className={`${offsetClass} min-h-screen ${className || ""}`}
            initial={false} // shown at once - no fade on every page open
            style={{ background: "var(--color-bg)" }}
            transition={{ duration: 0.3 }}
        >
            {/* Content */}
            <div className="relative" data-page-content="">
                {children}
            </div>
        </motion.main>
    );
}

// Page section with animation
interface PageSectionProps {
    children: ReactNode;
    className?: string;
    delay?: number;
}

export function PageSection({ children, delay = 0, className }: PageSectionProps) {
    return (
        <motion.section
            animate={{ opacity: 1, y: 0 }}
            className={className}
            initial={false} // at once, not one section after another
            transition={{ delay, duration: 0.4 }}
        >
            {children}
        </motion.section>
    );
}

// Staggered list container - only animates on first mount
interface StaggerContainerProps {
    children: ReactNode;
    className?: string;
}

export function StaggerContainer({ children, className }: StaggerContainerProps) {
    // Effects → Removing and putting back: the rows left behind glide over, and one that returns gets a ring.
    const box = useRef<HTMLDivElement>(null);
    useListEffect(box, true);
    return (
        <div className={className} ref={box}>
            {children}
        </div>
    );
}

// Stagger item - the wrapper around individual rows/cards in most lists.
interface StaggerItemProps {
    /** Opt in to Framer's layout animation, which smoothly slides siblings
      when an item is reordered or removed.
     
      Off by default, and that default is load-bearing. `layout` makes
      Framer measure EVERY element carrying it on any layout change
      anywhere in the tree, then animate each one. This component wraps
      every row on a dozen pages, so on a list of any real size a single
      unrelated change - closing a modal, a filter toggling, a route
      transition - turned into hundreds of getBoundingClientRect calls plus
      hundreds of concurrent animations. On desktop that reads as a stutter;
      on an iPhone it's a multi-second freeze, and it got steadily worse as
      more list pages were added.
     
      Turn it on only for a list that genuinely reorders in place AND is
      short. Note that it actively fights dnd-kit, which applies its own
      transforms to the same element during a drag. */
    animateLayout?: boolean;
    children: ReactNode;
    className?: string;
}

export function StaggerItem({ children, className, animateLayout = false }: StaggerItemProps) {
    return (
        <motion.div
            animate={{ opacity: 1, scale: 1 }}
            className={className}
            exit={{ opacity: 0, scale: 0.95 }}
            initial={false} // at once; the exit below still plays when a row is removed
            layout={animateLayout}
            transition={{ duration: 0.2 }}
        >
            {children}
        </motion.div>
    );
}
