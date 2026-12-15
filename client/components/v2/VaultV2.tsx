"use client";

// The Vault in the v2 page design: whatever needs you (not working, ending
// soon) sits on top; the rest is listed below. Each entry shows one status in
// words and the one button that fits it (Fix, Renew or Test), with Copy
// beside it. Sections move, fold and hide, and single entries hide, through
// Arrange. A note is not a key: its tile has no status and no Test, only its
// hidden text with Copy and Reveal.

import {
    rectSortingStrategy,
    SortableContext,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
    ArrowPathIcon,
    ArrowPathRoundedSquareIcon,
    BellSnoozeIcon,
    ClockIcon,
    DocumentDuplicateIcon,
    DocumentTextIcon,
    EyeIcon,
    EyeSlashIcon,
    KeyIcon,
    PencilSquareIcon,
    PlayIcon,
    PuzzlePieceIcon,
    Square2StackIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { ArrangeSection } from "@/components/ui/Arrange";
import { UsedByChip } from "@/components/vault/VaultBits";
import type { VaultEntry } from "@/lib/api";
import type { PageArrange } from "@/lib/arrange";
import {
    canMarkRenewed,
    daysUntil,
    isNote,
    isSnoozed,
    type Judged,
    judgeEntry,
} from "@/lib/vaultStatus";
import {
    V2Button,
    V2Card,
    type V2CardMenuItem,
    V2Grid,
    V2Grip,
    V2Item,
    V2List,
    V2Status,
} from "./V2Bits";

// The Dashboard reads an entry the same way.
export { judgeEntry } from "@/lib/vaultStatus";

export const VAULT_SECTIONS = [
    { key: "s:needs", label: "Needs you" },
    { key: "s:rest", label: "Working" },
] as const;

export function VaultV2({
    entries,
    labels,
    arrange,
    entryArrange,
    view,
    testing,
    now,
    revealed,
    revealStamp,
    usedBy,
    onOpen,
    onCopy,
    onTest,
    onReveal,
    onSnooze,
    onRotate,
    onMoveToAddons,
    onDelete,
    onHistory,
    onDuplicate,
    onRenewed,
}: {
    entries: VaultEntry[];
    labels: Record<string, string>;
    arrange: PageArrange;
    entryArrange: PageArrange;
    view: "grid" | "list";
    testing: string | null;
    now: number;
    onOpen: (e: VaultEntry) => void;
    onCopy: (e: VaultEntry) => void;
    onTest: (e: VaultEntry) => void;
    /** Secrets shown on screen right now, by entry id. */
    revealed: Record<string, string>;
    /** When each revealed secret was shown; restarts its 30-second line. */
    revealStamp?: Record<string, number>;
    onReveal: (e: VaultEntry) => void;
    onSnooze: (e: VaultEntry) => void;
    /** Opens the provider's dashboard and the edit form together. */
    onRotate: (e: VaultEntry) => void;
    /** Asks first (the page's own confirm). */
    onMoveToAddons: (e: VaultEntry) => void;
    /** Two presses in the menu, then Undo. */
    onDelete: (e: VaultEntry) => void;
    /** The key's History, beside this card's menu button. */
    onHistory: (e: VaultEntry) => void;
    /** How many addons carry each key, by entry id. */
    usedBy?: Record<string, number>;
    /** Opens the add form filled in like this one, without the secret. */
    onDuplicate: (e: VaultEntry) => void;
    /** "I renewed it": moves the end date on one billing period. */
    onRenewed: (e: VaultEntry) => void;
}) {
    const hidden = new Set(entryArrange.hidden);
    const judged = entries.map((e) => ({ e, j: judgeEntry(e, now) }));

    const buttons = (e: VaultEntry, j: Judged) => {
        if (arrange.arranging) {
            return (
                <span className="flex items-center gap-1.5">
                    <V2Grip label={`Drag ${e.name}`} />
                    <button
                        aria-label={`Hide ${e.name}`}
                        className="arrange-icon"
                        onClick={(ev) => {
                            ev.preventDefault();
                            ev.stopPropagation();
                            entryArrange.hide(e.id);
                        }}
                        title="Hide on this page"
                        type="button"
                    >
                        <EyeIcon className="h-4 w-4" />
                    </button>
                </span>
            );
        }
        // A note has nothing to test: its second button shows or hides it.
        if (isNote(e)) {
            return (
                <span className="flex gap-2">
                    <V2Button
                        icon={<DocumentDuplicateIcon className="h-4 w-4" />}
                        onClick={() => onCopy(e)}
                    >
                        Copy
                    </V2Button>
                    <V2Button
                        icon={
                            revealed[e.id] ? (
                                <EyeSlashIcon className="h-4 w-4" />
                            ) : (
                                <EyeIcon className="h-4 w-4" />
                            )
                        }
                        onClick={() => onReveal(e)}
                    >
                        {revealed[e.id] ? "Hide" : "Reveal"}
                    </V2Button>
                </span>
            );
        }
        const main =
            j.need === "fix" ? (
                <V2Button onClick={() => onOpen(e)} primary>
                    Fix
                </V2Button>
            ) : j.need === "renew" ? (
                // A date someone typed moves on one period at a press; anything else is renewed in its form.
                canMarkRenewed(e, now) ? (
                    <V2Button onClick={() => onRenewed(e)} primary>
                        I renewed it
                    </V2Button>
                ) : (
                    <V2Button onClick={() => onOpen(e)}>Renew</V2Button>
                )
            ) : (
                <V2Button
                    disabled={testing === e.id || e.testType === "manual"}
                    icon={
                        <ArrowPathIcon
                            className={`w-4 h-4${testing === e.id ? "animate-spin" : ""}`}
                        />
                    }
                    onClick={() => onTest(e)}
                >
                    Test
                </V2Button>
            );
        return (
            <span className="flex gap-2">
                <V2Button
                    icon={<DocumentDuplicateIcon className="h-4 w-4" />}
                    onClick={() => onCopy(e)}
                >
                    Copy
                </V2Button>
                {main}
            </span>
        );
    };
    const menu = (e: VaultEntry): V2CardMenuItem[] => {
        const days = daysUntil(e.expiresAt, now);
        const snoozed = isSnoozed(e, now);
        const alertWorthy =
            days !== null && !e.autoRenew && (days < 0 || days <= (e.notifyDaysBefore ?? 7));
        const remove: V2CardMenuItem = {
            danger: true,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Delete",
            sub: {
                items: [
                    {
                        danger: true,
                        icon: <TrashIcon className="h-4 w-4" />,
                        label: "Delete?",
                        onClick: () => onDelete(e),
                    },
                ],
                title: isNote(e) ? "Delete this note?" : "Delete this key?",
            },
        };
        const duplicate: V2CardMenuItem = {
            icon: <Square2StackIcon className="h-4 w-4" />,
            label: "Duplicate",
            onClick: () => onDuplicate(e),
        };
        if (isNote(e)) {
            return [
                {
                    icon: <PencilSquareIcon className="h-4 w-4" />,
                    label: "Edit",
                    onClick: () => onOpen(e),
                },
                duplicate,
                {
                    icon: revealed[e.id] ? (
                        <EyeSlashIcon className="h-4 w-4" />
                    ) : (
                        <EyeIcon className="h-4 w-4" />
                    ),
                    label: revealed[e.id] ? "Hide" : "Reveal",
                    onClick: () => onReveal(e),
                },
                {
                    icon: <ClockIcon className="h-4 w-4" />,
                    label: "History",
                    onClick: () => onHistory(e),
                },
                remove,
            ];
        }
        return [
            {
                disabled: e.testType === "manual",
                icon: <PlayIcon className="h-4 w-4" />,
                label: "Run check now",
                onClick: () => onTest(e),
            },
            {
                icon: <PencilSquareIcon className="h-4 w-4" />,
                label: "Edit",
                onClick: () => onOpen(e),
            },
            duplicate,
            {
                icon: revealed[e.id] ? (
                    <EyeSlashIcon className="h-4 w-4" />
                ) : (
                    <EyeIcon className="h-4 w-4" />
                ),
                label: revealed[e.id] ? "Hide value" : "Reveal",
                onClick: () => onReveal(e),
            },
            {
                icon: <ClockIcon className="h-4 w-4" />,
                label: "History",
                onClick: () => onHistory(e),
            },
            {
                disabled: !alertWorthy || snoozed,
                icon: <BellSnoozeIcon className="h-4 w-4" />,
                label: "Snooze 7 days",
                onClick: () => onSnooze(e),
            },
            {
                disabled: !e.dashboardUrl,
                icon: <ArrowPathRoundedSquareIcon className="h-4 w-4" />,
                label: "Rotate now",
                onClick: () => onRotate(e),
            },
            {
                icon: <PuzzlePieceIcon className="h-4 w-4" />,
                label: "Move to Addons",
                onClick: () => onMoveToAddons(e),
            },
            // The menu closes on any pick, so the second press lives in a second
            // list: "Delete?" acts at once and the Undo toast follows.
            remove,
        ];
    };
    const secretLine = (e: VaultEntry) =>
        revealed[e.id] ? (
            <>
                <div
                    className={
                        isNote(e)
                            ? "mt-1 select-all whitespace-pre-wrap break-words text-[13.5px] text-default"
                            : "mt-1 select-all break-all font-mono text-[13px] text-default"
                    }
                >
                    {revealed[e.id]}
                </div>
                <div
                    aria-hidden="true"
                    className="vault-reveal-line"
                    key={revealStamp?.[e.id] ?? 0}
                />
            </>
        ) : null;
    const icon = (size: number, note = false) => (
        <span
            className="flex shrink-0 items-center justify-center rounded-[14px] text-muted"
            style={{
                background: "var(--color-surface-elevated, var(--color-surface-hover))",
                height: size,
                width: size,
            }}
        >
            {note ? (
                <DocumentTextIcon className="h-1/2 w-1/2" />
            ) : (
                <KeyIcon className="h-1/2 w-1/2" />
            )}
        </span>
    );
    const used = (e: VaultEntry) =>
        (usedBy?.[e.id] || 0) > 0 ? (
            <div className="mt-2">
                <UsedByChip count={usedBy?.[e.id] ?? 0} entryId={e.id} name={e.name} />
            </div>
        ) : null;
    const kind = (e: VaultEntry) =>
        [labels[e.category] || e.category, e.provider].filter(Boolean).join(" · ");
    const tile = ({ e, j }: { e: VaultEntry; j: Judged }) => (
        <V2Item
            arranging={arrange.arranging}
            href="/vault"
            items={menu(e)}
            key={e.id}
            menuLabel={`${e.name} options`}
            onOpen={() => onOpen(e)}
            sortId={e.id}
            view="card"
            working={testing === e.id}
        >
            <V2Card action={buttons(e, j)} footer="Tap to edit">
                <div className="flex min-w-0 items-center gap-3.5">
                    {icon(48, isNote(e))}
                    <div className="min-w-0 flex-1">
                        <div className="min-w-0 break-words font-semibold text-[17px] text-default">
                            {e.name}
                        </div>
                        <div className="truncate text-[12.5px] text-muted">{kind(e)}</div>
                    </div>
                </div>
                {isNote(e) ? (
                    <div data-vault-note="">
                        {revealed[e.id] ? (
                            secretLine(e)
                        ) : (
                            <div className="text-[13px] text-muted">Hidden</div>
                        )}
                    </div>
                ) : (
                    <div>
                        <V2Status tone={j.tone}>{j.words}</V2Status>
                        <div className="mt-1 truncate text-[13px] text-muted">{j.line}</div>
                        {secretLine(e)}
                        {used(e)}
                    </div>
                )}
            </V2Card>
        </V2Item>
    );
    const row = ({ e, j }: { e: VaultEntry; j: Judged }) => (
        <V2Item
            arranging={arrange.arranging}
            href="/vault"
            items={menu(e)}
            key={e.id}
            menuLabel={`${e.name} options`}
            onOpen={() => onOpen(e)}
            sortId={e.id}
            view="row"
            working={testing === e.id}
        >
            {icon(38, isNote(e))}
            <div className="min-w-0 flex-1">
                <b className="fx-name block truncate text-default">{e.name}</b>
                <div className="truncate text-[12.5px] text-muted">{kind(e)}</div>
                {secretLine(e)}
            </div>
            <div className="v2-col w-[150px]">
                {isNote(e) ? (
                    <span className="text-[13px] text-muted">Note</span>
                ) : (
                    <V2Status tone={j.tone}>{j.words}</V2Status>
                )}
            </div>
            <div className="v2-col w-[200px] truncate text-[13px] text-muted">
                {isNote(e) ? (revealed[e.id] ? "Showing" : "Hidden") : j.line}
            </div>
            {buttons(e, j)}
        </V2Item>
    );

    return (
        <div>
            {arrange.shown.map((key) => {
                const all = judged.filter(({ j }) =>
                    key === "s:needs" ? j.need !== null : j.need === null
                );
                if (all.length === 0) {
                    return null;
                }
                const shown = all.filter(({ e }) => !hidden.has(e.id));
                const needs = key === "s:needs";
                const notesOnly = !needs && all.every(({ e }) => isNote(e));
                const name = needs ? "Needs you" : notesOnly ? "Notes" : "Working";
                return (
                    <ArrangeSection
                        arrange={arrange}
                        cards
                        id={key}
                        key={key}
                        label={name}
                        meta={`${all.length}`}
                        noun="section"
                        title={
                            <span className="flex items-center gap-2.5">
                                <span
                                    className="h-3 w-3 shrink-0 rounded"
                                    style={{
                                        background: needs
                                            ? "var(--color-error, #ef4444)"
                                            : notesOnly
                                              ? "var(--color-text-muted)"
                                              : "var(--color-success, #22c55e)",
                                    }}
                                />
                                {name}
                            </span>
                        }
                    >
                        {shown.length === 0 ? (
                            <p className="py-2 text-muted text-sm">
                                Every entry here is hidden on this page.
                            </p>
                        ) : (
                            <SortableContext
                                items={shown.map(({ e }) => e.id)}
                                strategy={
                                    view === "grid"
                                        ? rectSortingStrategy
                                        : verticalListSortingStrategy
                                }
                            >
                                {view === "grid" ? (
                                    <V2Grid stretch={{ arrange, id: key }}>
                                        {shown.map(tile)}
                                    </V2Grid>
                                ) : (
                                    <V2List>{shown.map(row)}</V2List>
                                )}
                            </SortableContext>
                        )}
                    </ArrangeSection>
                );
            })}
        </div>
    );
}
