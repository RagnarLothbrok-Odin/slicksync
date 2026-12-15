// The keyboard shortcuts, in one place: the pop-up that `?` opens
// (components/ui/QuickTouches) and the Keyboard shortcuts guide
// (lib/helpContent) both read this list, so they cannot drift apart.

/** Where `g` then a letter goes. */
export const JUMPS: { key: string; label: string; href: string }[] = [
    { href: "/", key: "d", label: "Dashboard" },
    { href: "/activity", key: "c", label: "Activity" },
    { href: "/users", key: "u", label: "Users" },
    { href: "/addons", key: "a", label: "Addons" },
    { href: "/settings", key: "s", label: "Settings" },
];

/** What each key does, in the order it is listed. `list` is the row that opens this very list. */
export const SHORTCUTS: { what: string; keys: string[]; list?: true }[] = [
    { keys: ["Ctrl", "K"], what: "Search and jump" },
    { keys: ["?"], list: true, what: "This list" },
    { keys: ["/"], what: "Search this page" },
    { keys: ["Esc"], what: "Close a window or menu" },
    { keys: ["Ctrl", "Enter"], what: "Save a window" },
    ...JUMPS.map((j) => ({ keys: ["g", j.key], what: `Go to ${j.label}` })),
];
