"use client";

// One catalog's page in the v2 page design: the catalog's own cover as its
// picture, its name with a pill, a line of facts, Suggest titles and Share up
// top (everything else in ⋯), then a toolbar to find, sort and select titles
// over the poster grid (the grid itself stays in the page).

import {
    ArrowPathIcon,
    ArrowUpTrayIcon,
    CheckCircleIcon,
    ClipboardDocumentIcon,
    EyeIcon,
    EyeSlashIcon,
    FunnelIcon,
    GlobeAltIcon,
    MagnifyingGlassIcon,
    PencilSquareIcon,
    PhotoIcon,
    RectangleStackIcon,
    ShareIcon,
    ShieldExclamationIcon,
    SparklesIcon,
    TrashIcon,
    XCircleIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { type ReactNode, useState } from "react";
import { Modal, PosterThumb, SelectAllCheckbox } from "@/components/ui";
import type { CustomList } from "@/lib/api";
import { V2Button } from "./V2Bits";
import { V2DetailHead, type V2MenuItem } from "./V2Detail";

// A solid-colour cover is drawn by the page (same formula as the Catalogs
// index), so the caller hands in how to paint it.
function Cover({
    list,
    coverStyle,
}: {
    list: CustomList;
    coverStyle: (i: number) => React.CSSProperties;
}) {
    const box = "w-[118px] h-16 rounded-lg shrink-0";
    if (list.coverImageUrl) {
        return (
            <div className={`${box} relative overflow-hidden bg-black`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    alt=""
                    className="h-full w-full object-cover"
                    height={300}
                    src={list.coverImageUrl}
                    width={200}
                />
            </div>
        );
    }
    if (list.coverColorIndex !== null && list.coverColorIndex !== undefined) {
        return <div className={box} style={coverStyle(list.coverColorIndex)} />;
    }
    if (list.items.length === 0) {
        return (
            <div className={`${box} flex items-center justify-center bg-surface-hover`}>
                <RectangleStackIcon className="h-6 w-6 text-subtle" />
            </div>
        );
    }
    return (
        <div className={`${box} flex gap-1`}>
            {list.items.slice(0, 4).map((it) => (
                <PosterThumb className="h-full flex-1 rounded-md" item={it} key={it.id} />
            ))}
        </div>
    );
}

interface Handlers {
    onContentRating: () => void;
    onCoverArt: () => void;
    onDelete: () => void;
    onExportMdblist: () => void;
    onExportSimkl: () => void;
    onPublish: () => void;
    onRefresh: () => void;
    onRename: () => void;
    onRestoreRemoval: () => void;
    onShareCode: () => void;
    onSmartRule: () => void;
    onSuggest: () => void;
    onToggleShared: () => void;
}

export function CatalogV2Head({
    list,
    coverStyle,
    handlers: h,
}: {
    list: CustomList;
    coverStyle: (i: number) => React.CSSProperties;
    handlers: Handlers;
}) {
    const [shareOpen, setShareOpen] = useState(false);
    const n = list.items.length;
    const refreshes =
        list.smartRuleJson || (list.importSourceUrl && list.autoRefresh)
            ? `refreshes ${list.smartRuleJson ? "daily" : list.autoRefreshFrequency || "daily"}`
            : null;
    const facts = [`${n} title${n === 1 ? "" : "s"}`, refreshes].filter(Boolean).join(" · ");

    const pill = (
        <span className="flex flex-wrap items-center gap-1.5">
            {!list.isOwner && <span className="v2-chip">Shared with you - read only</span>}
            {list.isOwner && list.shared && <span className="v2-chip">Shared</span>}
            {list.smartRuleJson && <span className="v2-chip">Smart</span>}
        </span>
    );

    const more: V2MenuItem[] = list.isOwner
        ? [
              {
                  icon: <PencilSquareIcon className="h-4 w-4" />,
                  label: "Rename",
                  onClick: h.onRename,
              },
              {
                  icon: <PhotoIcon className="h-4 w-4" />,
                  label: "Cover art",
                  onClick: h.onCoverArt,
              },
              {
                  icon: <ShieldExclamationIcon className="h-4 w-4" />,
                  label:
                      list.keptRatings.length > 0
                          ? `Content rating (${list.keptRatings.length})`
                          : "Content rating",
                  onClick: h.onContentRating,
              },
              {
                  icon: <FunnelIcon className="h-4 w-4" />,
                  label: list.smartRuleJson ? "Smart rule on" : "Smart rule",
                  onClick: h.onSmartRule,
              },
              ...(list.importSourceUrl
                  ? [
                        {
                            icon: <ArrowPathIcon className="h-4 w-4" />,
                            label: "Refresh from source",
                            onClick: h.onRefresh,
                        },
                    ]
                  : []),
              ...(list.lastRemovalAt
                  ? [
                        {
                            icon: <ArrowPathIcon className="h-4 w-4" />,
                            label: "Restore last removal",
                            onClick: h.onRestoreRemoval,
                        },
                    ]
                  : []),
              {
                  icon: list.shared ? (
                      <EyeSlashIcon className="h-4 w-4" />
                  ) : (
                      <EyeIcon className="h-4 w-4" />
                  ),
                  label: list.shared
                      ? "Stop sharing with other accounts"
                      : "Show to other accounts (read only)",
                  onClick: h.onToggleShared,
              },
              {
                  danger: true,
                  icon: <TrashIcon className="h-4 w-4" />,
                  label: "Delete catalog",
                  onClick: h.onDelete,
              },
          ]
        : [];

    const closeThen = (fn: () => void) => () => {
        setShareOpen(false);
        fn();
    };
    const empty = n === 0;
    const shareRow = (
        icon: ReactNode,
        title: string,
        line: string,
        onClick: () => void,
        disabled = false
    ) => (
        <button
            className="v2-tool disabled:cursor-not-allowed disabled:opacity-40"
            disabled={disabled}
            key={title}
            onClick={onClick}
            title={disabled ? "Add titles first" : undefined}
            type="button"
        >
            <span className="v2-tool-icon">{icon}</span>
            <span className="min-w-0 flex-1 text-left">
                <span className="block font-semibold text-[14.5px] text-default">{title}</span>
                <span className="mt-0.5 block text-[12.5px] text-muted">{line}</span>
            </span>
        </button>
    );

    return (
        <>
            <V2DetailHead
                actions={
                    list.isOwner ? (
                        <>
                            <V2Button
                                icon={<SparklesIcon className="h-4 w-4" />}
                                onClick={h.onSuggest}
                                primary
                            >
                                Suggest titles
                            </V2Button>
                            <V2Button
                                icon={<ShareIcon className="h-4 w-4" />}
                                onClick={() => setShareOpen(true)}
                            >
                                Share
                            </V2Button>
                        </>
                    ) : undefined
                }
                facts={facts}
                lead={<Cover coverStyle={coverStyle} list={list} />}
                more={more}
                pill={pill}
                title={list.name}
            />
            <Modal
                isOpen={shareOpen}
                onClose={() => setShareOpen(false)}
                size="sm"
                title="Share this catalog"
            >
                <div className="space-y-2.5">
                    {shareRow(
                        <ClipboardDocumentIcon className="h-5 w-5" />,
                        "Share as code",
                        "A copy-paste code any SlickSync can import",
                        closeThen(h.onShareCode),
                        empty
                    )}
                    {shareRow(
                        <GlobeAltIcon className="h-5 w-5" />,
                        list.federationPublished
                            ? "Published (manage link)"
                            : "Publish to other instances",
                        list.federationPublished
                            ? "Other SlickSync instances can subscribe. View or revoke the link."
                            : "Let another household subscribe from their own SlickSync",
                        closeThen(h.onPublish)
                    )}
                    {shareRow(
                        <ArrowUpTrayIcon className="h-5 w-5" />,
                        "Export to MDBList",
                        "Make a separate MDBList list from these titles",
                        closeThen(h.onExportMdblist),
                        empty
                    )}
                    {shareRow(
                        <ArrowUpTrayIcon className="h-5 w-5" />,
                        "Export to SIMKL",
                        "Add these titles to someone’s Plan to Watch",
                        closeThen(h.onExportSimkl),
                        empty
                    )}
                </div>
            </Modal>
        </>
    );
}

/** Find a title, sort, and select - one row above the poster grid. */
export function CatalogV2Toolbar({
    isOwner,
    query,
    onQuery,
    sortControl,
    selectMode,
    onEnterSelect,
    onExitSelect,
    totalCount,
    selectedCount,
    onSelectAll,
    onDeselectAll,
}: {
    isOwner: boolean;
    query: string;
    onQuery: (q: string) => void;
    sortControl: ReactNode;
    selectMode: boolean;
    onEnterSelect: () => void;
    onExitSelect: () => void;
    totalCount: number;
    selectedCount: number;
    onSelectAll: () => void;
    onDeselectAll: () => void;
}) {
    return (
        <div className="mt-1.5 mb-4 flex flex-wrap items-center gap-2.5">
            <label className="relative w-full sm:w-[280px]">
                <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-subtle" />
                <input
                    aria-label="Find a title"
                    className="w-full rounded-xl border border-default bg-surface py-2 pr-8 pl-9 text-default text-sm focus:border-primary focus:outline-none"
                    onChange={(e) => onQuery(e.target.value)}
                    placeholder="Find a title"
                    type="search"
                    value={query}
                />
                {query && (
                    <button
                        aria-label="Clear search"
                        className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-subtle hover:text-default"
                        onClick={() => onQuery("")}
                        type="button"
                    >
                        <XMarkIcon className="h-4 w-4" />
                    </button>
                )}
            </label>
            <span className="flex-1 max-sm:hidden" />
            {selectMode && isOwner && (
                <span className="flex items-center gap-2">
                    <SelectAllCheckbox
                        onDeselectAll={onDeselectAll}
                        onSelectAll={onSelectAll}
                        selectedCount={selectedCount}
                        totalCount={totalCount}
                    />
                    <span className="text-muted text-xs">
                        {selectedCount} of {totalCount} selected
                    </span>
                </span>
            )}
            {sortControl}
            {isOwner &&
                (selectMode ? (
                    <button className="v2-btn" onClick={onExitSelect} type="button">
                        <XCircleIcon className="h-4 w-4" />
                        Cancel
                    </button>
                ) : (
                    <button className="v2-btn" onClick={onEnterSelect} type="button">
                        <CheckCircleIcon className="h-4 w-4" />
                        Select
                    </button>
                ))}
        </div>
    );
}
