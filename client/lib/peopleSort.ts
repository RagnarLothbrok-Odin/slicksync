// The Users page's Sort pill: how the list is shown. 'order' is the arranged
// order exactly as saved; the others only change what is on screen, never the
// saved order. The choice is not kept: the page opens on Your order each time.

import type { SortOption } from "@/components/ui/SortPill";

export type PeopleSort = "order" | "name" | "watched" | "ends" | "newest";

export const PEOPLE_SORTS: SortOption[] = [
    { hint: "as arranged", key: "order", label: "Your order" },
    { key: "name", label: "Name" },
    { key: "watched", label: "Last watched" },
    { key: "ends", label: "Membership ends" },
    { key: "newest", label: "Newest" },
];

export interface SortFacts {
    createdAt?: string | null;
    expiresAt?: string | null;
    lastActive?: string | null;
    name: string;
}

function time(v?: string | null): number | null {
    if (!v) {
        return null;
    }
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? t : null;
}

/** A new list in the chosen order; ties and missing values keep the arranged order. */
export function sortPeople<T>(list: T[], key: PeopleSort, facts: (x: T) => SortFacts): T[] {
    if (key === "order") {
        return list;
    }
    const by = (value: (f: SortFacts) => number | null, dir: 1 | -1) => (a: T, b: T) => {
        const x = value(facts(a));
        const y = value(facts(b));
        if (x === null && y === null) {
            return 0;
        }
        if (x === null) {
            return 1; // nothing to compare goes last, whichever way it runs
        }
        if (y === null) {
            return -1;
        }
        return (x - y) * dir;
    };
    const cmp =
        key === "name"
            ? (a: T, b: T) =>
                  facts(a).name.localeCompare(facts(b).name, undefined, {
                      numeric: true,
                      sensitivity: "base",
                  })
            : key === "watched"
              ? by((f) => time(f.lastActive), -1)
              : key === "ends"
                ? by((f) => time(f.expiresAt), 1)
                : by((f) => time(f.createdAt), -1);
    // Array.prototype.sort is stable, so equal people stay where they were.
    return [...list].sort(cmp);
}
