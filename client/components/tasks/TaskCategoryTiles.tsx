"use client";

// The four category tiles at the top of Tasks. Each tile is one click target
// (the whole tile), shows how many tools sit behind it, and the open one is
// filled. On a D-pad (TV) each tile takes focus and OK picks it.

import { TVFocusable } from "@/components/tv/TVFocusable";

/** A tile's remote stop: where Back and Left come to from the tools under it. */
export const taskTileTVKey = (key: string) => `tasks-tile-${key}`;

export interface TaskCategory {
    /** How many tools (cards) the category holds. */
    count: number;
    description: string;
    icon: React.ComponentType<React.ComponentProps<"svg">>;
    key: string;
    label: string;
}

export function TaskCategoryTiles({
    categories,
    active,
    onSelect,
    isTV,
}: {
    categories: readonly TaskCategory[];
    active: string;
    onSelect: (key: string) => void;
    isTV: boolean;
}) {
    return (
        <nav aria-label="Task categories" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {categories.map((c) => {
                const on = active === c.key;
                const Icon = c.icon;
                const tile = (
                    <button
                        aria-pressed={on}
                        className={`flex h-full w-full flex-col items-start gap-1 rounded-2xl p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? "" : "[@media(hover:hover)]:hover:bg-surface-hover"}`}
                        onClick={(e) => {
                            onSelect(c.key);
                            e.currentTarget.blur();
                        }}
                        style={
                            on
                                ? {
                                      background: "var(--color-primary-muted)",
                                      border: "1px solid var(--color-primary)",
                                  }
                                : {
                                      background: "var(--color-surface)",
                                      border: "1px solid var(--color-surface-border)",
                                  }
                        }
                        type="button"
                    >
                        <span className="flex w-full items-center justify-between gap-2">
                            <Icon
                                className={`h-5 w-5 shrink-0 ${on ? "text-primary" : "text-muted"}`}
                            />
                            <span className="text-[11px] text-muted">
                                {c.count} {c.count === 1 ? "tool" : "tools"}
                            </span>
                        </span>
                        <span
                            className={`font-semibold text-sm ${on ? "text-primary" : "text-default"}`}
                        >
                            {c.label}
                        </span>
                        <span className="text-muted text-xs leading-snug">{c.description}</span>
                    </button>
                );
                return isTV ? (
                    <TVFocusable
                        className="h-full"
                        focusKey={taskTileTVKey(c.key)}
                        key={c.key}
                        onEnterPress={() => onSelect(c.key)}
                    >
                        {tile}
                    </TVFocusable>
                ) : (
                    <div className="h-full" key={c.key}>
                        {tile}
                    </div>
                );
            })}
        </nav>
    );
}
