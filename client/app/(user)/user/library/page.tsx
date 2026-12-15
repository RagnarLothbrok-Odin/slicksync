"use client";

import {
    CheckIcon,
    ClockIcon,
    FilmIcon,
    MagnifyingGlassIcon,
    PlayIcon,
    TrashIcon,
    TvIcon,
} from "@heroicons/react/24/outline";
import { setFocus } from "@noriginmedia/norigin-spatial-navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVPageProvider } from "@/components/tv/TVPageProvider";
import { AnchoredConfirm, libraryDeleteLine } from "@/components/ui/AnchoredConfirm";
import type { PosterCardItem } from "@/components/ui/PosterCard";
import { PersonalMediaDetailModal } from "@/components/user/PersonalMediaDetailModal";
import { UserPageHeader } from "@/components/user/UserPageContainer";
import { LIBRARY_SECTIONS, type LibraryFilter, MeLibraryV2 } from "@/components/v2/MeLibraryV2";
import { type V2MenuItem, V2MoreMenu } from "@/components/v2/V2Detail";
import { buildNuvioAppUrl, buildStremioAppUrl } from "@/lib/appLinks";
import { usePageArrangement, usePageDesign } from "@/lib/arrange";
import { readErrorMessage } from "@/lib/errors";
import { useArtworkFallback } from "@/lib/hooks/useArtworkFallback";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useUserAuth, useUserAuthHeaders } from "@/lib/hooks/useUserAuth";
import { providerTypeLabel } from "@/lib/providers";
import { type LibraryItem, userLibrary } from "@/lib/user-api";
import { useDefaultViewMode } from "@/lib/viewMode";

// Format watch time from milliseconds to human-readable string
function formatWatchTime(ms: number | undefined | null): string | null {
    if (!ms || ms <= 0) {
        return null;
    }

    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    if (minutes > 0) {
        return `${minutes}m`;
    }
    return null;
}

// The poster the library gave, then the same title's poster by its IMDb id.
function posterCandidates(item: LibraryItem): string[] {
    const imdbId = /^tt\d+$/.test(item._id) ? item._id : null;
    return [
        item.poster,
        imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : null,
    ].filter((u): u is string => !!u);
}

// Card item component
interface LibraryCardItemProps {
    /** "Open in Stremio" in the ⋯ menu; null when their app has no link. */
    appName: string | null;
    // Nuvio's API has no library-removal capability (see server/providers/
    // nuvio.js's removeLibraryItem stub) - defaults true so every existing
    // Stremio call site is unaffected.
    canDelete?: boolean;
    /** The line under "Delete …?" that names their app. */
    deleteLine?: string;
    isDeleting: boolean;
    isSelected: boolean;
    isTV: boolean;
    item: LibraryItem;
    onDelete: () => void;
    onSelect?: () => void;
    onToggle: () => void;
    stremioLink: string | null;
    watchTime: string | null;
}

function LibraryCardItem({
    item,
    isSelected,
    isDeleting,
    onToggle,
    onDelete,
    canDelete = true,
    onSelect,
    stremioLink,
    watchTime,
    appName,
    deleteLine,
    isTV,
}: LibraryCardItemProps) {
    const { url: poster, onError: onPosterError } = useArtworkFallback(posterCandidates(item));
    const menuKey = `library-more-${item._id}`;

    // The ⋯ on every poster, always showing (a hover-only bin could not be
    // found on a phone or reached with a TV remote). Deleting asks first.
    const menu: V2MenuItem[] = [];
    if (stremioLink && appName) {
        menu.push({
            icon: <PlayIcon className="h-4 w-4" />,
            label: `Open in ${appName}`,
            onClick: () => {
                window.location.href = stremioLink;
            },
        });
    }
    if (canDelete) {
        menu.push({
            icon: <CheckIcon className="h-4 w-4" />,
            label: isSelected ? "Deselect" : "Select",
            onClick: onSelect ?? onToggle,
        });
        menu.push({
            confirm: { line: deleteLine, title: `Delete ${item.name}?` },
            danger: true,
            disabled: isDeleting,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Delete from library",
            onClick: onDelete,
        });
    }

    const card = (
        <>
            {/* Poster Card */}
            <div
                className={`relative aspect-[2/3] overflow-hidden rounded-xl shadow-xl ${isSelected ? "bd3-sel" : "bd-ok"}`}
            >
                {poster ? (
                    <>
                        {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: Image load failures choose fallback artwork; this is not a user action. */}
                        <img
                            alt={item.name}
                            className="h-full w-full object-cover transition-all duration-700 group-hover:scale-110"
                            height={300}
                            onErrorCapture={onPosterError}
                            src={poster}
                            width={200}
                        />
                        {/* Gradient overlay - subtle */}
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/50 to-transparent opacity-40 transition-opacity group-hover:opacity-60" />
                    </>
                ) : (
                    <div
                        className="flex h-full w-full items-center justify-center"
                        style={{ background: "var(--color-surface-elevated)" }}
                    >
                        {item.type === "movie" ? (
                            <FilmIcon
                                className="h-12 w-12"
                                style={{ color: "var(--color-text-subtle)" }}
                            />
                        ) : (
                            <TvIcon
                                className="h-12 w-12"
                                style={{ color: "var(--color-text-subtle)" }}
                            />
                        )}
                    </div>
                )}

                {/* Selection indicator - top left */}
                {isSelected && (
                    <div
                        className="absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full"
                        style={{ background: "var(--color-primary)" }}
                    >
                        <CheckIcon className="h-4 w-4 text-white" />
                    </div>
                )}

                {/* Stremio link - top right */}
                {stremioLink && (
                    <a
                        className="absolute top-2 right-2 rounded-full p-1.5 opacity-80 transition-opacity hover:opacity-100"
                        href={stremioLink}
                        onClick={(e) => e.stopPropagation()}
                        style={{ background: "rgba(0,0,0,0.7)" }}
                        tabIndex={isTV ? -1 : undefined}
                        title="Open"
                    >
                        <PlayIcon className="h-4 w-4 text-white" />
                    </a>
                )}

                {isDeleting && (
                    <div
                        className="absolute bottom-2 left-2 rounded-full p-1.5"
                        style={{ background: "rgba(0,0,0,0.65)" }}
                    >
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    </div>
                )}
            </div>

            {/* Content Info - Below the poster */}
            <div className="mt-2 space-y-0.5 text-center">
                {/* Content title */}
                <h4
                    className="line-clamp-3 break-words font-semibold text-sm leading-tight"
                    style={{ color: "var(--color-text-muted)" }}
                    title={item.name}
                >
                    {item.name}
                </h4>

                {/* Watch time */}
                {watchTime && (
                    <div
                        className="flex items-center justify-center gap-1 text-xs"
                        style={{ color: "var(--color-text-subtle)" }}
                    >
                        <ClockIcon className="h-3 w-3" />
                        <span>{watchTime}</span>
                    </div>
                )}
            </div>
        </>
    );

    return (
        <motion.div
            animate={{ opacity: 1, scale: 1 }}
            className="group relative cursor-pointer"
            initial={{ opacity: 0, scale: 0.9 }}
            onClick={onToggle}
            whileHover={{ y: -4 }}
        >
            {/* TV: Right from a poster goes to its own ⋯ first, then on to the next poster. */}
            {isTV ? (
                <TVFocusable
                    onArrowPress={(dir) => {
                        if (dir !== "right" || menu.length === 0) {
                            return true;
                        }
                        setFocus(menuKey);
                        return false;
                    }}
                    onEnterPress={onToggle}
                >
                    {card}
                </TVFocusable>
            ) : (
                card
            )}

            {/* The ⋯, over the poster's bottom-right corner. A sibling of the
          poster (not inside it) so on a TV it is its own remote stop. */}
            {menu.length > 0 && (
                <div className="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3]">
                    <span
                        className="[&_button]:!p-1.5 [&_button]:!rounded-full [&_button]:!bg-black/65 [&_button]:!border-transparent [&_button]:!text-white pointer-events-auto absolute right-2 bottom-2"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <V2MoreMenu
                            focusKey={menuKey}
                            items={menu}
                            label={`${item.name} options`}
                        />
                    </span>
                </div>
            )}
        </motion.div>
    );
}

// List item component
interface LibraryListItemProps {
    canDelete?: boolean;
    deleteLine?: string;
    isDeleting: boolean;
    isSelected: boolean;
    isTV: boolean;
    item: LibraryItem;
    onDelete: () => void;
    onToggle: () => void;
    stremioLink: string | null;
    watchTime: string | null;
}

function LibraryListItem({
    item,
    isSelected,
    isDeleting,
    onToggle,
    onDelete,
    canDelete = true,
    stremioLink,
    watchTime,
    deleteLine,
    isTV,
}: LibraryListItemProps) {
    const { url: poster, onError: onPosterError } = useArtworkFallback(posterCandidates(item));
    // The bin asks first, in a small question right under it.
    const [asking, setAsking] = useState(false);
    const binRef = useRef<HTMLButtonElement>(null);
    const binKey = `library-bin-${item._id}`;

    const about = (
        <>
            {/* Poster */}
            <div className="relative h-16 w-12 flex-shrink-0 overflow-hidden rounded-lg">
                {poster ? (
                    <img
                        alt={item.name}
                        className="h-full w-full object-cover"
                        height={300}
                        onErrorCapture={onPosterError}
                        src={poster}
                        width={200}
                    />
                ) : (
                    <div
                        className="flex h-full w-full items-center justify-center"
                        style={{ background: "var(--color-surface-elevated)" }}
                    >
                        {item.type === "movie" ? (
                            <FilmIcon
                                className="h-5 w-5"
                                style={{ color: "var(--color-text-subtle)" }}
                            />
                        ) : (
                            <TvIcon
                                className="h-5 w-5"
                                style={{ color: "var(--color-text-subtle)" }}
                            />
                        )}
                    </div>
                )}
            </div>

            {/* Info */}
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    {item.type === "movie" ? (
                        <FilmIcon
                            className="h-4 w-4 flex-shrink-0"
                            style={{ color: "var(--color-primary)" }}
                        />
                    ) : (
                        <TvIcon
                            className="h-4 w-4 flex-shrink-0"
                            style={{ color: "var(--color-secondary)" }}
                        />
                    )}
                    <span className="truncate font-medium" style={{ color: "var(--color-text)" }}>
                        {item.name}
                    </span>
                </div>

                {/* Watch time */}
                {watchTime && (
                    <div
                        className="mt-2 flex items-center gap-1 text-xs"
                        style={{ color: "var(--color-text-muted)" }}
                    >
                        <ClockIcon className="h-3 w-3" />
                        <span>{watchTime}</span>
                    </div>
                )}
            </div>
        </>
    );

    const open = stremioLink && (
        <a
            className="rounded-lg p-2 transition-colors"
            href={stremioLink}
            style={{
                background: "var(--color-surface-elevated)",
                color: "var(--color-text-muted)",
            }}
            tabIndex={isTV ? -1 : undefined}
            title="Open"
        >
            <PlayIcon className="h-4 w-4" />
        </a>
    );
    const askDelete = () => {
        if (!isDeleting) {
            setAsking((v) => !v);
        }
    };
    const bin = canDelete && (
        <button
            aria-label={`Delete ${item.name}`}
            className="rounded-lg p-2 transition-all"
            disabled={isDeleting}
            onClick={askDelete}
            ref={binRef}
            style={{ background: "var(--color-error-muted)", color: "var(--color-error)" }}
            tabIndex={isTV ? -1 : undefined}
            title="Delete"
            type="button"
        >
            {isDeleting ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
                <TrashIcon className="h-4 w-4" />
            )}
        </button>
    );

    return (
        <motion.div
            animate={{ opacity: 1, x: 0 }}
            className={`flex cursor-pointer items-start gap-4 rounded-xl p-4 transition-colors ${isSelected ? "bd2-sel" : "bd-ok"}`}
            initial={{ opacity: 0, x: -20 }}
            onClick={onToggle}
            style={{
                background: "var(--color-surface)",
            }}
            whileHover={{ x: 4 }}
        >
            {isTV ? (
                <TVFocusable
                    className="flex min-w-0 flex-1 items-start gap-4"
                    onEnterPress={onToggle}
                >
                    {about}
                </TVFocusable>
            ) : (
                about
            )}

            {/* Actions */}
            <div
                className="flex flex-shrink-0 items-center gap-2"
                onClick={(e) => e.stopPropagation()}
                role="none"
            >
                {open &&
                    (isTV ? (
                        <TVFocusable
                            onEnterPress={() => {
                                if (stremioLink) {
                                    window.location.href = stremioLink;
                                }
                            }}
                        >
                            {open}
                        </TVFocusable>
                    ) : (
                        open
                    ))}
                {bin &&
                    (isTV ? (
                        <TVFocusable focusKey={binKey} onEnterPress={askDelete}>
                            {bin}
                        </TVFocusable>
                    ) : (
                        bin
                    ))}
                <AnchoredConfirm
                    anchorRef={binRef}
                    ask={{ line: deleteLine, title: `Delete ${item.name}?` }}
                    onConfirm={() => {
                        setAsking(false);
                        onDelete();
                    }}
                    onKeep={() => setAsking(false)}
                    open={asking}
                    returnFocusKey={binKey}
                />
            </div>

            {/* Selection indicator */}
            {isSelected && (
                <div
                    className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full"
                    style={{ background: "var(--color-primary)" }}
                >
                    <CheckIcon className="h-4 w-4 text-white" />
                </div>
            )}
        </motion.div>
    );
}

// Get watch date from item (used for sorting)
function getWatchDate(item: LibraryItem): Date | null {
    const dates: number[] = [];
    if (item._mtime) {
        const d = new Date(item._mtime).getTime();
        if (!Number.isNaN(d)) {
            dates.push(d);
        }
    }
    if (item.state?.lastWatched) {
        const d = new Date(item.state.lastWatched).getTime();
        if (!Number.isNaN(d)) {
            dates.push(d);
        }
    }
    if (dates.length === 0) {
        return null;
    }
    return new Date(Math.max(...dates)); // Most recent date
}

export default function UserLibraryPage() {
    const { userId, provider } = useUserAuth();
    const { authKey, isReady } = useUserAuthHeaders();
    // Nuvio's API has no library-removal capability - hide the delete
    // controls entirely for a Nuvio-provider user rather than show them and
    // fail (the server already guards this too, see publicLibrary.js's
    // DELETE /library/:itemId).
    const canDeleteLibraryItems = provider !== "nuvio";
    const [selecting, setSelecting] = useState(false);
    const [detailItem, setDetailItem] = useState<PosterCardItem | null>(null);
    const [library, setLibrary] = useState<LibraryItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    // Grid or list is one choice in Settings -> Page design; no switch here.
    const { viewMode } = useDefaultViewMode();
    const [selectedItems, setSelectedItems] = useState<string[]>([]);
    const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());

    // v2 (Themes -> Page design): one design for their own pages too.
    const { design } = usePageDesign();
    const isTV = useIsTV();
    const v2 = design === "v2" && !isTV;
    const v2Arrange = usePageArrangement("library", [...LIBRARY_SECTIONS]);
    const [typeFilter, setTypeFilter] = useState<LibraryFilter>("all");
    const Wrapper = isTV ? TVPageProvider : Fragment;
    // Deleting what's picked asks first, in a small question by the Delete button.
    const [askMany, setAskMany] = useState(false);
    const deleteManyRef = useRef<HTMLButtonElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);

    // Fetch library
    useEffect(() => {
        if (!(isReady && userId)) {
            return;
        }

        const fetchLibrary = async () => {
            setLoading(true);
            setError(null);
            try {
                const result = await userLibrary.getLibrary(userId, authKey || undefined);
                // Filter to only show items that are in the library (not removed)
                // !item.removed handles false, 0, null, undefined
                const activeItems = (result.library || []).filter((item) => !item.removed);
                setLibrary(activeItems);
            } catch (err) {
                console.error("Failed to load library:", err);
                setError(readErrorMessage(err, "Failed to load library"));
            } finally {
                setLoading(false);
            }
        };

        fetchLibrary();
    }, [userId, authKey, isReady]);

    // Filter, search, and sort library (most recent first)
    const filteredLibrary = useMemo(() => {
        let filtered = library.filter((item) => {
            // Only show items with valid IDs (tt* format)
            const itemId = item._id;
            return typeof itemId === "string" && itemId.startsWith("tt");
        });

        if (search) {
            const searchLower = search.toLowerCase();
            filtered = filtered.filter((item) => item.name?.toLowerCase().includes(searchLower));
        }

        // Sort by watch date (most recent first)
        filtered.sort((a, b) => {
            const dateA = getWatchDate(a)?.getTime() || 0;
            const dateB = getWatchDate(b)?.getTime() || 0;
            return dateB - dateA;
        });

        return filtered;
    }, [library, search]);

    // Handle item selection
    const handleItemToggle = useCallback(
        (itemId: string) => {
            if (!canDeleteLibraryItems) {
                return;
            }
            setSelectedItems((prev) =>
                prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
            );
        },
        [canDeleteLibraryItems]
    );

    const openTitle = (item: LibraryItem) =>
        setDetailItem({
            id: item._id.split(":")[0],
            name: item.name,
            poster: item.poster || null,
            type: item.type,
        });
    const openOrSelect = (item: LibraryItem) => {
        if (selecting && canDeleteLibraryItems) {
            handleItemToggle(item._id);
        } else {
            openTitle(item);
        }
    };

    // Select/Deselect all
    const handleSelectAll = useCallback(() => {
        const allIds = filteredLibrary.map((item) => item._id).filter(Boolean);
        setSelectedItems(allIds);
    }, [filteredLibrary]);

    const handleDeselectAll = useCallback(() => {
        setSelectedItems([]);
    }, []);

    // Clear selection when search changes
    useEffect(() => {
        setSelectedItems([]);
    }, [search]);

    // Delete single item
    const handleDeleteItem = async (itemId: string) => {
        if (!userId || deletingIds.has(itemId)) {
            return;
        }

        setDeletingIds((prev) => new Set(prev).add(itemId));
        try {
            await userLibrary.deleteItem(userId, itemId, authKey || undefined);
            setLibrary((prev) => prev.filter((item) => item._id !== itemId));
            setSelectedItems((prev) => prev.filter((id) => id !== itemId));
        } catch (err) {
            setError(readErrorMessage(err, "Failed to delete item"));
        } finally {
            setDeletingIds((prev) => {
                const next = new Set(prev);
                next.delete(itemId);
                return next;
            });
        }
    };

    // Delete selected items
    const handleDeleteSelected = async () => {
        if (!userId || selectedItems.length === 0) {
            return;
        }

        const toDelete = [...selectedItems];
        setDeletingIds(new Set(toDelete));

        try {
            await Promise.all(
                toDelete.map((itemId) =>
                    userLibrary.deleteItem(userId, itemId, authKey || undefined)
                )
            );
            setLibrary((prev) => prev.filter((item) => !toDelete.includes(item._id)));
            setSelectedItems([]);
        } catch (err) {
            setError(readErrorMessage(err, "Failed to delete items"));
        } finally {
            setDeletingIds(new Set());
        }
    };

    // Open in the user's own provider app
    const getStremioLink = (item: LibraryItem): string | null => {
        const itemId = item._id;
        if (!itemId) {
            return null;
        }
        const type = item.type === "series" ? "series" : "movie";
        // Jellyfin apps share no link scheme to open a title with.
        if (provider === "jellyfin") {
            return null;
        }
        return provider === "nuvio"
            ? buildNuvioAppUrl(itemId, type)
            : buildStremioAppUrl(itemId, type);
    };

    // v2: the search and Everything / Shows / Movies, applied together.
    const v2Items = useMemo(
        () =>
            typeFilter === "all"
                ? filteredLibrary
                : filteredLibrary.filter((i) => i.type === typeFilter),
        [filteredLibrary, typeFilter]
    );
    const appLabel =
        provider === "nuvio" || provider === "stremio" ? providerTypeLabel(provider) : null;
    const deleteLine = libraryDeleteLine(provider);
    const openAppUrl =
        provider === "nuvio" ? "nuvio://" : provider === "stremio" ? "stremio:///" : null;

    return (
        <Wrapper>
            {detailItem && userId && authKey && (
                <PersonalMediaDetailModal
                    authKey={authKey}
                    item={detailItem}
                    key={detailItem.id}
                    onChange={() => undefined}
                    onClose={() => setDetailItem(null)}
                    userId={userId}
                />
            )}
            <div className="p-4 sm:p-8">
                {v2 ? (
                    <MeLibraryV2
                        appName={appLabel}
                        arrange={v2Arrange}
                        canDelete={canDeleteLibraryItems}
                        deleting={deletingIds.size > 0}
                        filter={typeFilter}
                        items={v2Items}
                        linkOf={getStremioLink}
                        onClear={handleDeselectAll}
                        onDeleteOne={handleDeleteItem}
                        onDeleteSelected={handleDeleteSelected}
                        onDetails={openTitle}
                        onFilter={setTypeFilter}
                        onSearch={setSearch}
                        onSelectAll={() =>
                            setSelectedItems(v2Items.map((i) => i._id).filter(Boolean))
                        }
                        onSelecting={setSelecting}
                        onToggle={handleItemToggle}
                        openAppUrl={openAppUrl}
                        provider={provider}
                        search={search}
                        selected={selectedItems}
                        selecting={selecting}
                        subtitle={`${filteredLibrary.length} ${filteredLibrary.length === 1 ? "title" : "titles"}`}
                        total={filteredLibrary.length}
                        view={viewMode}
                        watchTimeOf={(item) => formatWatchTime(item.state?.overallTimeWatched)}
                    />
                ) : (
                    <>
                        <UserPageHeader
                            subtitle={`${filteredLibrary.length} items in your library`}
                            title="My Library"
                        />

                        {/* Toolbar */}
                        <motion.div
                            animate={{ opacity: 1, y: 0 }}
                            className="mb-6 flex flex-wrap items-center gap-2 sm:gap-4"
                            initial={{ opacity: 0, y: 20 }}
                        >
                            {/* Search */}
                            <div className="relative min-w-0 flex-1">
                                <MagnifyingGlassIcon
                                    className="absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2"
                                    style={{ color: "var(--color-text-muted)" }}
                                />
                                {(() => {
                                    const input = (
                                        <input
                                            className="w-full rounded-xl py-2.5 pr-4 pl-10 text-sm"
                                            onChange={(e) => setSearch(e.target.value)}
                                            placeholder="Search by title..."
                                            ref={searchRef}
                                            style={{
                                                background: "var(--color-surface)",
                                                border: "1px solid var(--color-surface-border)",
                                                color: "var(--color-text)",
                                            }}
                                            tabIndex={isTV ? -1 : undefined}
                                            type="text"
                                            value={search}
                                        />
                                    );
                                    return isTV ? (
                                        <TVFocusable
                                            onEnterPress={() => searchRef.current?.focus()}
                                        >
                                            {input}
                                        </TVFocusable>
                                    ) : (
                                        input
                                    );
                                })()}
                            </div>

                            {canDeleteLibraryItems && filteredLibrary.length > 0 && (
                                <button
                                    aria-pressed={selecting}
                                    className="rounded-xl bg-surface px-4 py-2 text-sm"
                                    onClick={() => {
                                        setSelecting(!selecting);
                                        handleDeselectAll();
                                    }}
                                    type="button"
                                >
                                    {selecting ? "Done selecting" : "Select to remove"}
                                </button>
                            )}
                            {/* Selection actions */}
                            {selectedItems.length > 0 && (
                                <div className="flex items-center gap-2 max-sm:order-last max-sm:w-full">
                                    <span
                                        className="text-sm"
                                        style={{ color: "var(--color-text-muted)" }}
                                    >
                                        {selectedItems.length} selected
                                    </span>
                                    {(() => {
                                        const clear = (
                                            <button
                                                className="rounded-lg px-3 py-2 font-medium text-sm"
                                                onClick={handleDeselectAll}
                                                style={{
                                                    background: "var(--color-surface)",
                                                    color: "var(--color-text-muted)",
                                                }}
                                                tabIndex={isTV ? -1 : undefined}
                                                type="button"
                                            >
                                                Clear
                                            </button>
                                        );
                                        return isTV ? (
                                            <TVFocusable onEnterPress={handleDeselectAll}>
                                                {clear}
                                            </TVFocusable>
                                        ) : (
                                            clear
                                        );
                                    })()}
                                    {canDeleteLibraryItems &&
                                        (() => {
                                            const ask = () => {
                                                if (deletingIds.size === 0) {
                                                    setAskMany((v) => !v);
                                                }
                                            };
                                            const del = (
                                                <button
                                                    className="flex items-center gap-2 rounded-lg px-3 py-2 font-medium text-sm"
                                                    disabled={deletingIds.size > 0}
                                                    onClick={ask}
                                                    ref={deleteManyRef}
                                                    style={{
                                                        background: "var(--color-error)",
                                                        color: "white",
                                                    }}
                                                    tabIndex={isTV ? -1 : undefined}
                                                    type="button"
                                                >
                                                    <TrashIcon className="h-4 w-4" />
                                                    Delete
                                                </button>
                                            );
                                            return isTV ? (
                                                <TVFocusable
                                                    focusKey="library-delete-picked"
                                                    onEnterPress={ask}
                                                >
                                                    {del}
                                                </TVFocusable>
                                            ) : (
                                                del
                                            );
                                        })()}
                                    <AnchoredConfirm
                                        anchorRef={deleteManyRef}
                                        ask={
                                            selectedItems.length === 1
                                                ? { line: deleteLine, title: "Delete 1 title?" }
                                                : {
                                                      confirmLabel: `Delete ${selectedItems.length}`,
                                                      keepLabel: "Keep them",
                                                      line: libraryDeleteLine(
                                                          provider,
                                                          selectedItems.length
                                                      ),
                                                      title: `Delete ${selectedItems.length} titles?`,
                                                  }
                                        }
                                        onConfirm={() => {
                                            setAskMany(false);
                                            handleDeleteSelected();
                                        }}
                                        onKeep={() => setAskMany(false)}
                                        open={askMany && selectedItems.length > 0}
                                        returnFocusKey="library-delete-picked"
                                    />
                                </div>
                            )}
                        </motion.div>

                        {/* Select all / Deselect all - selection only exists to enable bulk
          delete above, which isn't available for Nuvio users */}
                        {canDeleteLibraryItems && selecting && filteredLibrary.length > 0 && (
                            <motion.div
                                animate={{ opacity: 1 }}
                                className="mb-4 flex items-center gap-4"
                                initial={{ opacity: 0 }}
                            >
                                {(() => {
                                    const all = selectedItems.length === filteredLibrary.length;
                                    const btn = (
                                        <button
                                            className="font-medium text-sm transition-colors hover:opacity-80"
                                            onClick={all ? handleDeselectAll : handleSelectAll}
                                            style={{ color: "var(--color-primary)" }}
                                            tabIndex={isTV ? -1 : undefined}
                                            type="button"
                                        >
                                            {all ? "Deselect All" : "Select All"}
                                        </button>
                                    );
                                    return isTV ? (
                                        <TVFocusable
                                            onEnterPress={all ? handleDeselectAll : handleSelectAll}
                                        >
                                            {btn}
                                        </TVFocusable>
                                    ) : (
                                        btn
                                    );
                                })()}
                            </motion.div>
                        )}
                    </>
                )}

                {/* Loading */}
                {loading && (
                    <div className="flex items-center justify-center py-20">
                        <div
                            className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
                            style={{
                                borderColor: "var(--color-primary)",
                                borderTopColor: "transparent",
                            }}
                        />
                    </div>
                )}

                {/* Error */}
                {error && (
                    <motion.div
                        animate={{ opacity: 1 }}
                        className="mb-6 rounded-xl p-4 text-center"
                        initial={{ opacity: 0 }}
                        style={{
                            background: "var(--color-error-muted)",
                            color: "var(--color-error)",
                        }}
                    >
                        {error}
                    </motion.div>
                )}

                {/* Empty state */}
                {!(loading || error) && filteredLibrary.length === 0 && (
                    <motion.div
                        animate={{ opacity: 1, y: 0 }}
                        className="py-20 text-center"
                        initial={{ opacity: 0, y: 20 }}
                    >
                        <FilmIcon
                            className="mx-auto mb-4 h-16 w-16"
                            style={{ color: "var(--color-text-subtle)" }}
                        />
                        <h3
                            className="mb-2 font-semibold text-lg"
                            style={{ color: "var(--color-text)" }}
                        >
                            {search ? "No matching items" : "Your library is empty"}
                        </h3>
                        <p style={{ color: "var(--color-text-muted)" }}>
                            {search
                                ? "Try adjusting your search terms"
                                : "Start watching content on Stremio to see it here"}
                        </p>
                    </motion.div>
                )}

                {/* Library - flat list, no date grouping */}
                {!(v2 || loading || error) &&
                    filteredLibrary.length > 0 &&
                    (viewMode === "grid" ? (
                        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8">
                            <AnimatePresence mode="popLayout">
                                {filteredLibrary.map((item) => (
                                    <LibraryCardItem
                                        appName={appLabel}
                                        canDelete={canDeleteLibraryItems}
                                        deleteLine={deleteLine}
                                        isDeleting={deletingIds.has(item._id)}
                                        isSelected={selectedItems.includes(item._id)}
                                        isTV={isTV}
                                        item={item}
                                        key={item._id}
                                        onDelete={() => handleDeleteItem(item._id)}
                                        onSelect={() => {
                                            setSelecting(true);
                                            handleItemToggle(item._id);
                                        }}
                                        onToggle={() => openOrSelect(item)}
                                        stremioLink={getStremioLink(item)}
                                        watchTime={formatWatchTime(item.state?.overallTimeWatched)}
                                    />
                                ))}
                            </AnimatePresence>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <AnimatePresence mode="popLayout">
                                {filteredLibrary.map((item) => (
                                    <LibraryListItem
                                        canDelete={canDeleteLibraryItems}
                                        deleteLine={deleteLine}
                                        isDeleting={deletingIds.has(item._id)}
                                        isSelected={selectedItems.includes(item._id)}
                                        isTV={isTV}
                                        item={item}
                                        key={item._id}
                                        onDelete={() => handleDeleteItem(item._id)}
                                        onToggle={() => openOrSelect(item)}
                                        stremioLink={getStremioLink(item)}
                                        watchTime={formatWatchTime(item.state?.overallTimeWatched)}
                                    />
                                ))}
                            </AnimatePresence>
                        </div>
                    ))}
            </div>
        </Wrapper>
    );
}
