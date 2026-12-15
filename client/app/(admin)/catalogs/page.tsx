"use client";

import { useDndMonitor, useDroppable } from "@dnd-kit/core";
import {
    ArrowDownTrayIcon,
    EyeIcon,
    MapPinIcon,
    PencilSquareIcon,
    PhotoIcon,
    PlusIcon,
    RectangleStackIcon,
    ShieldExclamationIcon,
    SparklesIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { MapPinIcon as MapPinIconSolid, PlayIcon } from "@heroicons/react/24/solid";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    type CSSProperties,
    Fragment,
    type Ref,
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from "react";
import { JellyfinLogo } from "@/components/jellyfin/JellyfinLogo";
import { Breadcrumbs, Header } from "@/components/layout/Header";
import { NebulaPageHeading } from "@/components/layout/NebulaTopbar";
import { PageSection } from "@/components/layout/PageContainer";
import { AvatarPickerModal } from "@/components/modals/AvatarPickerModal";
import { useVaultDrag } from "@/components/providers/VaultDragContext";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVPageProvider } from "@/components/tv/TVPageProvider";
import {
    Badge,
    Button,
    Card,
    ContextMenu,
    MediaDetailModal,
    Modal,
    PosterThumb,
    useContextMenu,
} from "@/components/ui";
import { ArrangeBar, ArrangeButton, ArrangeGrip, HiddenTray } from "@/components/ui/Arrange";
import { avatarColorFill } from "@/components/ui/Avatar";
import { BeginnerHint } from "@/components/ui/BeginnerHint";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/components/ui/Toast";
import { showDeletedWithUndo } from "@/components/ui/undoToast";
import { CatalogsV2 } from "@/components/v2/CatalogsV2";
import { api, type CustomList, type CustomListItem, type DescribedCatalogPreview } from "@/lib/api";
import { SortableItem, usePageArrangement, usePageDesign } from "@/lib/arrange";
import { readErrorMessage } from "@/lib/errors";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useLastKnown } from "@/lib/hooks/useLastKnown";
import { useLayoutMode } from "@/lib/layout-mode";
import { useListRefresh } from "@/lib/listRefresh";
import { useIsPhoneWidth } from "@/lib/pageHeader";
import { decodeShareCode, looksLikeShareCode } from "@/lib/shareCodes";
import { useDefaultViewMode } from "@/lib/viewMode";

// Matches AvatarPickerModal's own color-swatch formula exactly, so a
// catalog's solid-color cover reads as the same color the picker showed.
function coverColorStyle(colorIndex: number): React.CSSProperties {
    return { background: avatarColorFill(colorIndex) };
}

// Custom Lists (roadmap #7): named collections of titles. Create/rename/delete
// a list here; click one to open its own page at /catalogs/[id] (a real page, not
// a popup - browsing a list's contents is a destination, not a transient
// action). Titles are ADDED to a list from the "Add to list" control on a
// title's detail modal elsewhere.

// Catalogs' Collections pills: the logo's size sets the whole pill (the default
// is the full size), and each side of the title is a drop area while arranging.
const PILL_MIN = 26;
const PILL_MAX = 44;
// A drop spot's id: which row (PC: left / right of the title; phone: above / below it) and where in it.
const SPOT = "catalog-spot:";

function useDragRegistry() {
    try {
        return useVaultDrag();
    } catch {
        return null;
    }
}

type PillAlign = "left" | "center" | "right";
type PillRowId = "left" | "right" | "above" | "below";
const JUSTIFY: Record<PillAlign, string> = {
    center: "justify-center",
    left: "justify-start",
    right: "justify-end",
};
const SPOT_ALIGNS: PillAlign[] = ["left", "center", "right"];
/** A stacked row lines its pills up the same way, one under the other. */
const ITEMS: Record<PillAlign, string> = {
    center: "items-center",
    left: "items-start",
    right: "items-end",
};
const SPOT_LABEL: Record<PillAlign, string> = { center: "Center", left: "Left", right: "Right" };

/** One place a dragged pill can land; it lights up while the pill is over it. */
function PillSpot({ row, align }: { row: PillRowId; align: PillAlign }) {
    const { setNodeRef, isOver } = useDroppable({ id: `${SPOT}${row}:${align}` });
    return (
        <div className={`collection-spot${isOver ? "collection-spot-on" : ""}`} ref={setNodeRef}>
            {SPOT_LABEL[align]}
        </div>
    );
}

/**
 * A row of Collections pills. While a pill is being dragged it shows three
 * spots to drop on (Left, Center, Right); otherwise just the pills, lined up
 * the way the last drop said. An empty row only shows while dragging.
 */
function PillRow({
    row,
    align,
    dragging,
    wide,
    empty,
    stacked,
    onStack,
    children,
}: {
    row: PillRowId;
    align: PillAlign;
    dragging: boolean;
    /** One pill under the other instead of side by side. */
    stacked: boolean;
    /** Set while arranging a row of two or more pills: shows the Side by side / One under the other switch. */
    onStack?: (stacked: boolean) => void;
    /** A row of its own (left of the title, or a phone): it spans the width, so alignment shows. */
    wide: boolean;
    empty: boolean;
    children: React.ReactNode;
}) {
    if (empty && !dragging) {
        return null;
    }
    // On a computer the rows sit under the title, left row taking the spare width and the right row at the end.
    const width = wide
        ? "w-full"
        : row === "left"
          ? "flex-1 min-w-0"
          : dragging || align !== "right"
            ? "shrink-0 md:w-[clamp(16rem,30vw,32rem)]"
            : "shrink-0 md:min-w-max";
    return (
        <div className={`collection-pills flex flex-col gap-2 ${width}`} data-ph-keep>
            {!empty && (
                <div
                    className={
                        stacked
                            ? `flex flex-col gap-3 ${ITEMS[align]}`
                            : `flex flex-wrap items-start gap-3 ${JUSTIFY[align]}`
                    }
                >
                    {children}
                </div>
            )}
            {onStack && !dragging && (
                <fieldset
                    aria-label="How the pills sit"
                    className={`flex ${align === "center" ? "justify-center" : align === "right" ? "justify-end" : "justify-start"}`}
                >
                    <div
                        className="inline-flex rounded-full border p-[3px]"
                        style={{
                            background: "var(--color-surface)",
                            borderColor: "var(--color-surface-border)",
                        }}
                    >
                        {(
                            [
                                [false, "⇆ Side by side"],
                                [true, "⇅ One under the other"],
                            ] as const
                        ).map(([value, label]) => (
                            <button
                                aria-pressed={stacked === value}
                                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 font-semibold text-[13px] transition-colors ${stacked === value ? "seg-on" : "seg-off"}`}
                                key={label}
                                onClick={() => onStack(value)}
                                type="button"
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </fieldset>
            )}
            {dragging && (
                <div className="grid w-full grid-cols-3 gap-2">
                    {SPOT_ALIGNS.map((a) => (
                        <PillSpot align={a} key={a} row={row} />
                    ))}
                </div>
            )}
        </div>
    );
}

/** The ↔ button beside a pill's grip and eye: drag it sideways (or press the arrows) to make that pill bigger or smaller. */
function PillResize({
    size,
    label,
    onLive,
    onDone,
}: {
    size: number;
    label: string;
    onLive: (n: number | null) => void;
    onDone: (n: number) => void;
}) {
    const fit = (n: number) => Math.max(PILL_MIN, Math.min(PILL_MAX, Math.round(n)));
    return (
        <button
            aria-label={`Size of ${label}: drag sideways, or press the left and right arrows`}
            className="arrange-icon"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
            }}
            onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                onDone(fit(size + (e.key === "ArrowRight" ? 2 : -2)));
            }}
            onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const btn = e.currentTarget;
                btn.setPointerCapture(e.pointerId);
                const x0 = e.clientX;
                let now = size;
                const move = (ev: PointerEvent) => {
                    now = fit(size + (ev.clientX - x0) / 5);
                    onLive(now);
                };
                const up = () => {
                    btn.removeEventListener("pointermove", move);
                    btn.removeEventListener("pointerup", up);
                    btn.removeEventListener("pointercancel", up);
                    onLive(null);
                    if (now !== size) {
                        onDone(now);
                    }
                };
                btn.addEventListener("pointermove", move);
                btn.addEventListener("pointerup", up);
                btn.addEventListener("pointercancel", up);
            }}
            style={{ cursor: "ew-resize", touchAction: "none" }}
            title="Drag sideways to resize"
            type="button"
        >
            <svg
                aria-hidden="true"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                viewBox="0 0 24 24"
            >
                <path d="M7 8l-4 4 4 4M17 8l4 4-4 4M3 12h18" />
            </svg>
        </button>
    );
}

export default function ListsPage() {
    const fieldId1 = useId();
    const { layoutMode } = useLayoutMode();
    const router = useRouter();
    const [lists, setLists] = useState<CustomList[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [showCreate, setShowCreate] = useState(false);
    const [newName, setNewName] = useState("");
    const [renaming, setRenaming] = useState<CustomList | null>(null);
    const [renameValue, setRenameValue] = useState("");
    const [deleting, setDeleting] = useState<CustomList | null>(null);
    const [showImport, setShowImport] = useState(false);
    const [showDescribe, setShowDescribe] = useState(false);
    const [importUrl, setImportUrl] = useState("");
    const [importName, setImportName] = useState("");
    const [importing, setImporting] = useState(false);
    const [coverPicker, setCoverPicker] = useState<CustomList | null>(null);
    // SIMKL has no named-list URL to paste (see server/utils/simklLists.js) -
    // import instead picks one of this account's SIMKL-linked users and pulls
    // their Plan to Watch, so this needs its own picker state alongside the
    // URL-based flow above.
    const [simklUsers, setSimklUsers] = useState<
        Array<{ id: string; username: string; avatarUrl: string | null; colorIndex: number | null }>
    >([]);
    const [simklUsersLoaded, setSimklUsersLoaded] = useState(false);
    const [selectedSimklUserId, setSelectedSimklUserId] = useState("");
    const [importingSimkl, setImportingSimkl] = useState(false);

    // Instant navigation: last-known catalogs shown immediately while load()
    // refreshes them - see useLastKnown's own comment.
    useLastKnown<CustomList[]>("/lists", (cached) => {
        if (Array.isArray(cached)) {
            setLists(cached);
            setLoaded(true);
        }
    });

    const load = useCallback(() => {
        api.getLists()
            .then((r) => setLists(Array.isArray(r) ? r : []))
            .catch(() => setLists([]))
            .finally(() => setLoaded(true));
    }, []);
    useEffect(() => {
        load();
    }, [load]);

    // Pages and cards → Lists refresh when you come back: the lists again, quietly (a failed fetch keeps what shows).
    useListRefresh(
        async () => {
            const r = await api.getLists();
            setLists(Array.isArray(r) ? r : []);
        },
        { busy: !loaded }
    );

    useEffect(() => {
        if (!showImport || simklUsersLoaded) {
            return;
        }
        api.getSimklLinkedUsers()
            .then((users) => {
                // No auto-select, even with exactly one linked user - starting on
                // the "Select a SIMKL-linked user…" placeholder makes it explicit
                // that pressing Import here acts on a specific person's SIMKL
                // account; pre-filling it read as if the choice had already been
                // made somewhere else.
                setSimklUsers(users);
            })
            .catch(() => setSimklUsers([]))
            .finally(() => setSimklUsersLoaded(true));
    }, [showImport, simklUsersLoaded]);

    const handleCreate = async () => {
        const name = newName.trim();
        if (!name) {
            return;
        }
        try {
            const list = await api.createList(name);
            setNewName("");
            setShowCreate(false);
            toast.success(`Created "${name}"`);
            router.push(`/catalogs/${list.id}`);
        } catch {
            toast.error("Failed to create catalog");
        }
    };

    const handleRename = async () => {
        if (!renaming) {
            return;
        }
        const name = renameValue.trim();
        if (!name) {
            return;
        }
        try {
            const updated = await api.updateList(renaming.id, { name });
            setLists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
            setRenaming(null);
            toast.success("Renamed");
        } catch {
            toast.error("Failed to rename");
        }
    };

    const handleImport = async () => {
        const url = importUrl.trim();
        if (!url) {
            return;
        }
        setImporting(true);

        // A pasted share code takes the same field as a URL - it's the same
        // intent ("bring this catalog in"), and making people find a second
        // input for it would be pure ceremony. Creates the catalog, then bulk-
        // adds its titles in one write.
        if (looksLikeShareCode(url)) {
            try {
                const decoded = decodeShareCode(url);
                if (decoded?.kind !== "catalog") {
                    throw new Error("That code isn't a catalog share code");
                }
                const created = await api.createList(
                    importName.trim() || decoded.payload.name,
                    decoded.payload.description
                );
                const result = await api.addToListBulk(created.id, decoded.payload.items);
                setImportUrl("");
                setImportName("");
                setShowImport(false);
                toast.success(`Imported ${created.name}`, {
                    line: `${result.added} title${result.added === 1 ? "" : "s"} added.`,
                });
                router.push(`/catalogs/${created.id}`);
            } catch (e) {
                toast.error(e instanceof Error ? e.message : "Failed to import that code");
            } finally {
                setImporting(false);
            }
            return;
        }

        try {
            const list = await api.importList(url, importName.trim() || undefined);
            setImportUrl("");
            setImportName("");
            setShowImport(false);
            if (list.truncated) {
                toast.warning(`Imported ${list.name}`, {
                    line: `Only the first ${list.items.length} of ${list.totalAvailable} titles fit.`,
                });
            } else {
                toast.success(`Imported ${list.name}`, {
                    line: `${list.items.length} title${list.items.length === 1 ? "" : "s"} added.`,
                });
            }
            router.push(`/catalogs/${list.id}`);
        } catch (e) {
            toast.error(readErrorMessage(e, "Failed to import catalog"));
        } finally {
            setImporting(false);
        }
    };

    const handleImportSimkl = async () => {
        if (!selectedSimklUserId) {
            return;
        }
        setImportingSimkl(true);
        try {
            const list = await api.importListFromSimkl(
                selectedSimklUserId,
                importName.trim() || undefined
            );
            setImportName("");
            setSelectedSimklUserId("");
            setShowImport(false);
            toast.success(`Imported ${list.name}`, {
                line: `${list.items.length} title${list.items.length === 1 ? "" : "s"} added.`,
            });
            router.push(`/catalogs/${list.id}`);
        } catch (e) {
            toast.error(readErrorMessage(e, "Failed to import from SIMKL"));
        } finally {
            setImportingSimkl(false);
        }
    };

    const handleTogglePin = async (list: CustomList) => {
        const next = !list.pinned;
        setLists((prev) => prev.map((l) => (l.id === list.id ? { ...l, pinned: next } : l)));
        try {
            await api.updateList(list.id, { pinned: next });
        } catch {
            toast.error("Failed to update");
            setLists((prev) => prev.map((l) => (l.id === list.id ? { ...l, pinned: !next } : l)));
        }
    };

    const handleDelete = async () => {
        if (!deleting) {
            return;
        }
        const list = deleting;
        setLists((prev) => prev.filter((l) => l.id !== list.id));
        setDeleting(null);
        try {
            const res = await api.deleteList(list.id);
            // Offers Undo when the catalog was archived to Trash first.
            showDeletedWithUndo(list.name, res?.trashId, load);
        } catch {
            toast.error("Failed to delete");
            load();
        }
    };

    // Right-click context menu - one shared instance for every card, tracking
    // which list it's currently open for, rather than a per-card hook
    // instance (cards render inline in a .map() here, not as their own
    // component, so a per-card useContextMenu()/useLongPress() isn't an
    // option - hooks can't be called a variable number of times per render).
    const {
        isOpen: menuOpen,
        position: menuPosition,
        handleContextMenu,
        close: closeMenu,
    } = useContextMenu();
    const [menuTarget, setMenuTarget] = useState<CustomList | null>(null);
    const openContextMenuFor = (list: CustomList, e: React.MouseEvent) => {
        if (!list.isOwner) {
            return; // read-only shared catalog - nothing to mutate
        }
        setMenuTarget(list);
        handleContextMenu(e, e.clientX, e.clientY);
    };

    // AvatarPickerModal's onSave only includes the key(s) for the tab that was
    // actually saved (color tab sends both colorIndex + a clearing avatarUrl,
    // URL/upload tabs send only avatarUrl) - forward exactly that presence
    // through to the PATCH so the untouched field is left alone server-side.
    const handleCoverSave = async (data: { avatarUrl?: string | null; colorIndex?: number }) => {
        if (!coverPicker) {
            return;
        }
        const patch: { coverImageUrl?: string | null; coverColorIndex?: number | null } = {};
        if ("avatarUrl" in data) {
            patch.coverImageUrl = data.avatarUrl ?? null;
        }
        if ("colorIndex" in data) {
            patch.coverColorIndex = data.colorIndex ?? null;
        }
        const updated = await api.updateList(coverPicker.id, patch);
        setLists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    };

    // v2: posters first, one card per catalog; Arrange moves and hides them
    // on this page (lib/arrange.tsx). Pinned catalogs start at the front.
    // On a TV the page starts the remote's focus tracking first, and gets the
    // Classic page like every other page (v2's drag and menus need a pointer).
    const isTV = useIsTV();
    const Wrapper = isTV ? TVPageProvider : Fragment;
    const { design } = usePageDesign();
    const v2 = design === "v2" && !isTV;
    // Something the remote can land on and press; elsewhere it is drawn as it is.
    const onTV = (node: React.ReactNode, onEnter: () => void, key?: string) =>
        isTV ? (
            <TVFocusable key={key} onEnterPress={onEnter}>
                {node}
            </TVFocusable>
        ) : (
            node
        );
    const { viewMode } = useDefaultViewMode();
    const catalogKeys = useMemo(
        () =>
            [...lists.filter((l) => l.pinned), ...lists.filter((l) => !l.pinned)].map((l) => l.id),
        [lists]
    );
    const catalogArrangeOwn = usePageArrangement("catalogs", catalogKeys);
    // The two collection pills are arranged too: moved and hidden one by one,
    // by their own keys, while the page is being arranged.
    const collectionKeys = useMemo(() => ["nuvio", "jellyfin"], []);
    const collectionArrange = usePageArrangement("catalogs-collections", collectionKeys, {
        layout: "grid",
    });
    const catalogArrange = {
        ...catalogArrangeOwn,
        // Cancel puts everything back (both arrangements share one Undo history) and ends arranging for both.
        cancel: () => {
            catalogArrangeOwn.cancel();
            collectionArrange.setArranging(false);
        },
        isDefault: catalogArrangeOwn.isDefault && collectionArrange.isDefault,
        reset: () => {
            catalogArrangeOwn.reset();
            collectionArrange.reset();
        },
        setArranging: (v: React.SetStateAction<boolean>) => {
            const on = typeof v === "function" ? v(catalogArrangeOwn.arranging) : v;
            catalogArrangeOwn.setArranging(on);
            collectionArrange.setArranging(on);
        },
    };

    const heading = {
        subtitle:
            v2 && loaded
                ? `${lists.length} catalog${lists.length === 1 ? "" : "s"} of your own`
                : "Your custom collections of movies and shows.",
        title: "Catalogs",
    };

    // Nuvio Collections entry point - deliberately not a card in the page
    // body (was too easy to miss as a full-width button there, then too
    // long as a full-width card). Lives in the header's `leading` slot
    // instead - opposite side from the bell/actions, compact, always visible
    // regardless of scroll position. Colors mirror the app's existing
    // two-tone Nuvio identity (Badge's `nuvio` variant) rather than the
    // generic primary/secondary palette, since this manages a connected
    // Nuvio account's own real external data, not a local catalog.
    const nuvioCollectionsButton = (
        <button
            className="collection-pill flex min-w-0 flex-[0_1_19rem] items-center gap-3 rounded-full py-2.5 pr-6 pl-3 transition-transform hover:scale-105"
            onClick={() => router.push("/catalogs/nuvio-collections")}
            style={{
                // A logo lockup (icon chip + wordmark), same shape as the app's own
                // Sidebar branding, sized up and given real breathing room per
                // feedback that the old plain-text pill read as an afterthought.
                // Dark fill + amber glow (rather than the theme's own primary/
                // secondary gradient) so this reads as Nuvio's own identity, not a
                // generic SlickSync nav pill - same reasoning as Badge's dedicated
                // `nuvio` variant elsewhere.
                background: "linear-gradient(180deg, rgba(12,8,4,0.92), rgba(24,14,4,0.92))",
                border: "1.5px solid rgba(255,152,0,0.55)",
                boxShadow: "0 0 20px -4px rgba(255,152,0,0.45)",
            }}
            type="button"
        >
            <span
                className="flex shrink-0 items-center justify-center rounded-2xl"
                style={{
                    background: "linear-gradient(135deg, #2E9FE0 0%, #6C5CE7 55%, #C24FE0 100%)",
                    height: "var(--ps, 44px)",
                    width: "var(--ps, 44px)",
                }}
            >
                <PlayIcon className="ml-0.5 h-5 w-5 text-white" />
            </span>
            <span
                className="collection-pill-word truncate font-bold font-display text-lg tracking-tight sm:text-xl"
                style={{ color: "rgb(147, 197, 253)" }}
            >
                Nuvio Collections
            </span>
        </button>
    );

    // Jellyfin collections (Jellyfin servers and AIOStreams), next to Nuvio's: which catalogs show
    // up as collections in AIOStreams' apps and on a household's own Jellyfin
    // server. Jellyfin's mark and colours; AIOStreams runs a Jellyfin server, so
    // "Jellyfin" covers both.
    const aiostreamsCollectionsButton = (
        <button
            className="collection-pill flex min-w-0 flex-[0_1_19rem] items-center gap-3 rounded-full py-2.5 pr-6 pl-3 transition-transform hover:scale-105"
            onClick={() => router.push("/catalogs/aiostreams-collections")}
            style={{
                background:
                    "linear-gradient(rgba(0, 11, 37, 0.94), rgba(6, 16, 46, 0.94)) padding-box, linear-gradient(115deg, rgba(190, 110, 215, 0.95), rgba(0, 180, 235, 0.95)) border-box",
                border: "1.5px solid transparent",
                boxShadow:
                    "-8px 0 24px -6px rgba(170, 92, 195, 0.55), 8px 0 24px -6px rgba(0, 164, 220, 0.55)",
            }}
            type="button"
        >
            <span
                className="flex shrink-0 items-center justify-center rounded-2xl"
                style={{
                    background: "#000B25",
                    border: "1px solid rgba(120, 130, 220, 0.35)",
                    height: "var(--ps, 44px)",
                    width: "var(--ps, 44px)",
                }}
            >
                <JellyfinLogo />
            </span>
            <span className="collection-pill-word truncate font-bold font-display text-lg tracking-tight sm:text-xl">
                {/* A plain colour, not gradient-clipped text: page-recolouring
            extensions darken the gradient "background" behind the letters. */}
                <span style={{ color: "rgb(220, 226, 255)" }}>Jellyfin Collections</span>
            </span>
        </button>
    );

    // The pills share one width so they read as a set: side by side when the
    // header's left column has room, wrapping and left-aligned when it doesn't
    // (half-width windows, phones), shrinking on the narrowest phones.
    const collectionPills: Record<string, { label: string; node: React.ReactNode }> = {
        jellyfin: { label: "Jellyfin Collections", node: aiostreamsCollectionsButton },
        nuvio: { label: "Nuvio Collections", node: nuvioCollectionsButton },
    };
    // Each pill sits in a row (wide screens: left or right of the title; a phone:
    // above or below it), at its own size; each row lines up as its last drop said.
    const phone = useIsPhoneWidth();
    const sharedSize = collectionArrange.cardSizing("pills").w ?? null; // one size for both, from before
    const [pillLive, setPillLive] = useState<{ key: string; size: number } | null>(null);
    const sizeOf = (key: string) =>
        pillLive?.key === key
            ? pillLive.size
            : (collectionArrange.cardSizing(`pill-${key}`).w ?? sharedSize);
    const setPillSize = (key: string, n: number) =>
        collectionArrange.setCardSizing(`pill-${key}`, { w: n >= PILL_MAX ? undefined : n });
    const sideDefaultRow = (key: string): PillRowId => {
        const side = collectionArrange.sideOf(key);
        // A phone puts both under the title by default, lined up left like a computer.
        return collectionArrange.placeOf<"above" | "below">(`phone-pos-${side}`, "below");
    };
    const rowOf = (key: string): PillRowId =>
        phone
            ? collectionArrange.placeOf<PillRowId>(`phone-row-${key}`, sideDefaultRow(key))
            : collectionArrange.sideOf(key);
    const alignDefault = (row: PillRowId): PillAlign => (row === "right" ? "right" : "left");
    const alignOf = (row: PillRowId) =>
        collectionArrange.placeOf<PillAlign>(
            `${phone ? "phone-" : ""}align-${row}`,
            alignDefault(row)
        );
    // Side by side unless the row was set to one under the other (phone and wider screens saved apart).
    const stackKey = (row: PillRowId) => `${phone ? "phone-" : ""}stack-${row}`;
    const stackedOf = (row: PillRowId) =>
        collectionArrange.placeOf<"side" | "stack">(stackKey(row), "side") === "stack";
    // While a pill is being dragged, every row shows where it can land.
    const [pillDragging, setPillDragging] = useState(false);
    const pillPrefix = collectionArrange.sort.prefix;
    useDndMonitor({
        onDragCancel: () => setPillDragging(false),
        onDragEnd: () => setPillDragging(false),
        onDragStart: (e) => {
            if (String(e.active.id).startsWith(pillPrefix)) {
                setPillDragging(true);
            }
        },
    });
    // Dropping on a spot puts the pill in that row and lines the row up that way;
    // dropping on another pill puts it in that pill's row.
    const dragRegistry = useDragRegistry();
    const pillState = useRef({ arrange: collectionArrange, phone, rowOf });
    useEffect(() => {
        pillState.current = { arrange: collectionArrange, phone, rowOf };
    });
    useEffect(() => {
        if (!dragRegistry) {
            return;
        }
        return dragRegistry.registerDragEndHandler((e) => {
            const active = String(e.active.id);
            const over = e.over ? String(e.over.id) : "";
            if (!(active.startsWith(pillPrefix) && over)) {
                return;
            }
            const key = active.slice(pillPrefix.length);
            const { arrange: arr, phone: onPhone, rowOf: rowNow } = pillState.current;
            let row: PillRowId | null = null;
            if (over.startsWith(SPOT)) {
                const [r, a] = over.slice(SPOT.length).split(":") as [PillRowId, PillAlign];
                row = r;
                arr.setPlace(
                    `${onPhone ? "phone-" : ""}align-${r}`,
                    a,
                    r === "right" ? "right" : "left"
                );
            } else if (over.startsWith(pillPrefix)) {
                row = rowNow(over.slice(pillPrefix.length));
            }
            if (!row || row === rowNow(key)) {
                return;
            }
            if (onPhone) {
                arr.setPlace(`phone-row-${key}`, row, "");
            } else {
                arr.setSide(key, row as "left" | "right");
            }
        });
    }, [dragRegistry, pillPrefix]);
    const pillItem = (key: string) => {
        const pill = collectionPills[key];
        if (!pill) {
            return null;
        }
        const size = sizeOf(key);
        return (
            <SortableItem itemKey={key} key={key} scope={collectionArrange.sort}>
                {(d) => (
                    <div
                        className={`flex min-w-0 max-w-full flex-col items-center gap-1.5 ${d.className}`}
                        ref={d.ref as Ref<HTMLDivElement>}
                        style={d.style}
                    >
                        <span
                            className="collection-pill-size relative inline-flex min-w-0 max-w-full"
                            {...(size == null ? {} : { "data-ps": "" })}
                            style={
                                size == null
                                    ? undefined
                                    : ({ "--ps": `${size}px` } as CSSProperties)
                            }
                        >
                            {pill.node}
                        </span>
                        {collectionArrange.arranging && (
                            <span className="flex shrink-0 items-center gap-1.5">
                                <ArrangeGrip drag={d} label={pill.label} />
                                <button
                                    aria-label={`Hide ${pill.label}`}
                                    className="arrange-icon"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        collectionArrange.hide(key);
                                    }}
                                    title="Hide on this page"
                                    type="button"
                                >
                                    <EyeIcon className="h-4 w-4" />
                                </button>
                                {!isTV && (
                                    <PillResize
                                        label={pill.label}
                                        onDone={(n) => setPillSize(key, n)}
                                        onLive={(n) =>
                                            setPillLive(n == null ? null : { key, size: n })
                                        }
                                        size={size ?? PILL_MAX}
                                    />
                                )}
                            </span>
                        )}
                    </div>
                )}
            </SortableItem>
        );
    };
    const rowsOf = (rows: PillRowId[]) =>
        rows.map((row) => (
            <PillRow
                align={alignOf(row)}
                dragging={pillDragging && collectionArrange.arranging}
                empty={!collectionArrange.shown.some((k) => rowOf(k) === row)}
                key={row}
                onStack={
                    collectionArrange.arranging &&
                    collectionArrange.shown.filter((k) => rowOf(k) === row).length >= 2
                        ? (on) =>
                              collectionArrange.setPlace(
                                  stackKey(row),
                                  on ? "stack" : "side",
                                  "side"
                              )
                        : undefined
                }
                row={row}
                stacked={stackedOf(row)}
                wide={phone}
            >
                {collectionArrange.shown.filter((k) => rowOf(k) === row).map(pillItem)}
            </PillRow>
        ));
    const anyIn = (row: PillRowId) =>
        collectionArrange.shown.some((k) => rowOf(k) === row) ||
        (pillDragging && collectionArrange.arranging);
    // A computer keeps the title where every other page has it: the pills get their own line under it.
    const pillsUnderTitle =
        !(isTV || phone) && (anyIn("left") || anyIn("right")) ? (
            <div className="mb-5 flex flex-wrap items-start gap-4">{rowsOf(["left", "right"])}</div>
        ) : undefined;
    const collectionsButtons = isTV ? (
        <div className="flex w-full flex-wrap items-center gap-3">
            {onTV(nuvioCollectionsButton, () => router.push("/catalogs/nuvio-collections"))}
            {onTV(aiostreamsCollectionsButton, () =>
                router.push("/catalogs/aiostreams-collections")
            )}
        </div>
    ) : phone && anyIn("above") ? (
        <div className="flex w-full flex-col gap-3">{rowsOf([phone ? "above" : "left"])}</div>
    ) : undefined;
    const rightPills = !isTV && phone && anyIn("below") ? rowsOf(["below"])[0] : undefined;

    return (
        <Wrapper>
            {layoutMode !== "nebula" && (
                <Header
                    subtitle={heading.subtitle}
                    title={
                        <Breadcrumbs
                            className="font-semibold text-xl"
                            items={[{ label: "Catalogs" }]}
                        />
                    }
                />
            )}

            <div className={layoutMode === "nebula" ? "px-4 pt-6 pb-8 md:px-6" : "p-8"}>
                <div
                    className={layoutMode === "nebula" ? "mx-auto" : ""}
                    style={
                        layoutMode === "nebula"
                            ? { maxWidth: "var(--interface-content-width)" }
                            : undefined
                    }
                >
                    {layoutMode === "nebula" && (
                        <NebulaPageHeading subtitle={heading.subtitle} title={heading.title} />
                    )}
                    {phone && rightPills && (
                        <div className={layoutMode === "nebula" ? "-mt-2 mb-5" : "mb-5"}>
                            {rightPills}
                        </div>
                    )}

                    <section
                        aria-label="Connected collections"
                        className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-default bg-surface px-4 py-3"
                    >
                        <div>
                            <h2 className="font-semibold text-default text-sm">
                                Connected collections
                            </h2>
                            <p className="mt-0.5 text-muted text-xs">
                                Organize the collections shown in your apps.
                            </p>
                        </div>
                        {collectionsButtons}
                    </section>
                    <BeginnerHint guideId="catalog-create">
                        Catalogs are your own named lists of titles - separate from the Watchlist -
                        that you can share with a code or push to a user's app.
                    </BeginnerHint>
                    <PageSection>
                        {pillsUnderTitle}
                        {/* Wraps on a phone: the three buttons are wider than one line there. */}
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex shrink-0 items-center gap-2">
                                <RectangleStackIcon className="h-5 w-5 text-primary" />
                                <h3 className="font-display font-semibold text-base text-default">
                                    {loaded
                                        ? `${lists.length} catalog${lists.length === 1 ? "" : "s"}`
                                        : "Catalogs"}
                                </h3>
                            </div>
                            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                                {onTV(
                                    <Button
                                        leftIcon={<ArrowDownTrayIcon className="h-4 w-4" />}
                                        onClick={() => setShowImport(true)}
                                        size="sm"
                                        variant="ghost"
                                    >
                                        Import
                                    </Button>,
                                    () => setShowImport(true)
                                )}
                                {onTV(
                                    <Button
                                        leftIcon={<SparklesIcon className="h-4 w-4" />}
                                        onClick={() => setShowDescribe(true)}
                                        size="sm"
                                        variant="ghost"
                                    >
                                        Describe a catalog
                                    </Button>,
                                    () => setShowDescribe(true)
                                )}
                                {onTV(
                                    <Button
                                        leftIcon={<PlusIcon className="h-4 w-4" />}
                                        onClick={() => setShowCreate(true)}
                                        size="sm"
                                        variant="secondary"
                                    >
                                        New catalog
                                    </Button>,
                                    () => setShowCreate(true)
                                )}
                                {!isTV && <ArrangeButton arrange={catalogArrange} />}
                            </div>
                        </div>
                        {!isTV && <ArrangeBar arrange={catalogArrange} />}

                        {loaded && lists.length === 0 && (
                            <EmptyState
                                action={
                                    <Button onClick={() => setShowCreate(true)} variant="primary">
                                        New catalog
                                    </Button>
                                }
                                art="catalog"
                                line="Group movies and shows into rows you can send to your people's home screens. Make one, then add titles from any title's details."
                                title="No catalogs yet"
                            />
                        )}

                        {v2 && lists.length > 0 && (
                            <CatalogsV2
                                arrange={catalogArrangeOwn}
                                coverStyle={coverColorStyle}
                                lists={lists}
                                onCover={setCoverPicker}
                                onDelete={setDeleting}
                                onRename={(l) => {
                                    setRenaming(l);
                                    setRenameValue(l.name);
                                }}
                                onTogglePin={handleTogglePin}
                                view={viewMode === "list" ? "list" : "grid"}
                            />
                        )}
                        {v2 && (
                            <HiddenTray
                                arrange={catalogArrangeOwn}
                                extra={collectionArrange.hidden.map((key) => ({
                                    id: `c:${key}`,
                                    label: collectionPills[key]?.label ?? "A collection",
                                    show: () => collectionArrange.show(key),
                                }))}
                                labelOf={(id) =>
                                    lists.find((l) => l.id === id)?.name ?? "A catalog"
                                }
                                note="Hidden only here: the catalog keeps working everywhere it's used. Tap one to bring it back."
                            />
                        )}

                        {/* Classic arranges only the Collections pills; its catalog list stays as it is. */}
                        {!(v2 || isTV) && (
                            <HiddenTray
                                arrange={collectionArrange}
                                labelOf={(key) => collectionPills[key]?.label ?? "A collection"}
                            />
                        )}
                        {!v2 &&
                            lists.length > 0 &&
                            (() => {
                                // At most one hero - the pinned catalog with the most recent
                                // activity if more than one happens to be pinned (see the
                                // pinned field's own schema comment).
                                const pinned = lists
                                    .filter((l) => l.pinned)
                                    .sort(
                                        (a, b) =>
                                            new Date(b.updatedAt).getTime() -
                                            new Date(a.updatedAt).getTime()
                                    );
                                const hero = pinned[0] || null;
                                const rest = hero ? lists.filter((l) => l.id !== hero.id) : lists;

                                // Action row is always visible (not hover-only) - hover has no
                                // touch equivalent, so the original opacity-0 group-hover
                                // treatment made Cover art/Rename/Delete completely unreachable
                                // on mobile. Small enough not to compete with the title/count.
                                // A catalog someone else shared with you is read-only here - no
                                // pin/cover/rename/delete, since those all mutate a list you
                                // don't own (the server already blocks the write, this just
                                // avoids showing a control that would 404).
                                const actionRow = (list: CustomList, size: "sm" | "lg") =>
                                    list.isOwner ? (
                                        <div
                                            className={`flex items-center gap-1 ${size === "lg" ? "rounded-lg bg-black/40 p-1 backdrop-blur-sm" : ""}`}
                                        >
                                            <button
                                                className={`rounded-lg p-1.5 transition-colors ${list.pinned ? "text-primary" : `${size === "lg" ? "text-white/80 hover:text-white" : "text-muted hover:text-default"} hover:bg-surface-hover`}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleTogglePin(list);
                                                }}
                                                title={
                                                    list.pinned ? "Unpin from top" : "Pin to top"
                                                }
                                                type="button"
                                            >
                                                {list.pinned ? (
                                                    <MapPinIconSolid className="h-4 w-4" />
                                                ) : (
                                                    <MapPinIcon className="h-4 w-4" />
                                                )}
                                            </button>
                                            <button
                                                className={`rounded-lg p-1.5 transition-colors ${size === "lg" ? "text-white/80 hover:text-white" : "text-muted hover:text-default"} hover:bg-surface-hover`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setCoverPicker(list);
                                                }}
                                                title="Cover art"
                                                type="button"
                                            >
                                                <PhotoIcon className="h-4 w-4" />
                                            </button>
                                            <button
                                                className={`rounded-lg p-1.5 transition-colors ${size === "lg" ? "text-white/80 hover:text-white" : "text-muted hover:text-default"} hover:bg-surface-hover`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setRenaming(list);
                                                    setRenameValue(list.name);
                                                }}
                                                title="Rename"
                                                type="button"
                                            >
                                                <PencilSquareIcon className="h-4 w-4" />
                                            </button>
                                            <button
                                                className={`rounded-lg p-1.5 transition-colors hover:text-error ${size === "lg" ? "text-white/80" : "text-muted"} hover:bg-surface-hover`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDeleting(list);
                                                }}
                                                title="Delete catalog"
                                                type="button"
                                            >
                                                <TrashIcon className="h-4 w-4" />
                                            </button>
                                        </div>
                                    ) : (
                                        <Badge size="sm" variant="muted">
                                            Shared with you
                                        </Badge>
                                    );

                                return (
                                    <div className="space-y-4">
                                        {hero &&
                                            onTV(
                                                <Card
                                                    className="overflow-hidden"
                                                    onContextMenu={(e) =>
                                                        openContextMenuFor(hero, e)
                                                    }
                                                    padding="none"
                                                >
                                                    {/* A div, not a button: the card holds its own buttons (pin, cover, rename, delete). */}
                                                    <div
                                                        className="group relative block w-full cursor-pointer text-left"
                                                        onClick={() =>
                                                            router.push(`/catalogs/${hero.id}`)
                                                        }
                                                        onKeyDown={(e) => {
                                                            if (e.key === "Enter") {
                                                                router.push(`/catalogs/${hero.id}`);
                                                            }
                                                        }}
                                                        role="link"
                                                        tabIndex={0}
                                                    >
                                                        <div className="relative h-48 bg-black md:h-72">
                                                            {hero.coverImageUrl ? (
                                                                <>
                                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                    <img
                                                                        alt=""
                                                                        aria-hidden
                                                                        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-xl"
                                                                        height={360}
                                                                        src={hero.coverImageUrl}
                                                                        width={640}
                                                                    />
                                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                    <img
                                                                        alt=""
                                                                        className="relative h-full w-full object-contain"
                                                                        height={360}
                                                                        src={hero.coverImageUrl}
                                                                        width={640}
                                                                    />
                                                                </>
                                                            ) : hero.coverColorIndex !== null &&
                                                              hero.coverColorIndex !== undefined ? (
                                                                <div
                                                                    className="h-full w-full"
                                                                    style={coverColorStyle(
                                                                        hero.coverColorIndex
                                                                    )}
                                                                />
                                                            ) : hero.items.length > 0 ? (
                                                                <div className="flex h-full w-full gap-1">
                                                                    {hero.items
                                                                        .slice(0, 4)
                                                                        .map((it) => (
                                                                            <PosterThumb
                                                                                className="h-full flex-1"
                                                                                item={it}
                                                                                key={it.id}
                                                                            />
                                                                        ))}
                                                                </div>
                                                            ) : (
                                                                <div className="flex h-full w-full items-center justify-center">
                                                                    <RectangleStackIcon className="h-10 w-10 text-subtle" />
                                                                </div>
                                                            )}
                                                            <div
                                                                className="absolute inset-0"
                                                                style={{
                                                                    background:
                                                                        "linear-gradient(0deg, rgba(0,0,0,0.75) 0%, transparent 45%)",
                                                                }}
                                                            />
                                                            <div className="absolute top-3 right-3">
                                                                {actionRow(hero, "lg")}
                                                            </div>
                                                            <div className="absolute right-0 bottom-0 left-0 p-4 md:p-5">
                                                                <div className="mb-1 flex items-center gap-2">
                                                                    <Badge
                                                                        size="sm"
                                                                        variant="primary"
                                                                    >
                                                                        Featured
                                                                    </Badge>
                                                                    {hero.isOwner &&
                                                                        hero.shared && (
                                                                            <Badge
                                                                                size="sm"
                                                                                title="Visible (read-only) to other accounts on this instance"
                                                                                variant="muted"
                                                                            >
                                                                                Shared
                                                                            </Badge>
                                                                        )}
                                                                    {!hero.isOwner && (
                                                                        <Badge
                                                                            size="sm"
                                                                            variant="muted"
                                                                        >
                                                                            Shared with you
                                                                        </Badge>
                                                                    )}
                                                                    {hero.autoGenerated && (
                                                                        <Badge
                                                                            size="sm"
                                                                            title="Auto-generated from your watch history"
                                                                            variant="muted"
                                                                        >
                                                                            Auto
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                <p className="truncate font-display font-semibold text-white text-xl md:text-2xl">
                                                                    {hero.name}
                                                                </p>
                                                                <p className="text-sm text-white/70">
                                                                    {hero.items.length} title
                                                                    {hero.items.length === 1
                                                                        ? ""
                                                                        : "s"}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </Card>,
                                                () => router.push(`/catalogs/${hero.id}`)
                                            )}

                                        {rest.length > 0 && (
                                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                                {rest.map((list) =>
                                                    onTV(
                                                        <Card
                                                            key={list.id}
                                                            onContextMenu={(e) =>
                                                                openContextMenuFor(list, e)
                                                            }
                                                            padding="md"
                                                        >
                                                            <button
                                                                className="w-full text-left"
                                                                onClick={() =>
                                                                    router.push(
                                                                        `/catalogs/${list.id}`
                                                                    )
                                                                }
                                                                type="button"
                                                            >
                                                                {/* Custom cover (image or solid color) takes over the whole
                              strip; otherwise the up-to-4-poster collage / empty
                              placeholder from before. h-40 (was h-24) on the image
                              variant specifically - object-contain on a 2:3 poster
                              needs real height to readthing but a tiny
                              centered sliver; the other two variants match it so
                              cards in the same grid row stay the same height. */}
                                                                {list.coverImageUrl ? (
                                                                    // object-contain (not cover) - a tall poster jammed into
                                                                    // this wide/short strip via object-cover crops down to
                                                                    // an unrecognizable sliver of the middle of the image.
                                                                    // The blurred duplicate behind it fills the letterbox
                                                                    // bars instead of leaving them flat black.
                                                                    <div className="relative mb-3 h-40 overflow-hidden rounded-md bg-black">
                                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                        <img
                                                                            alt=""
                                                                            aria-hidden
                                                                            className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-xl"
                                                                            height={360}
                                                                            src={list.coverImageUrl}
                                                                            width={640}
                                                                        />
                                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                        <img
                                                                            alt=""
                                                                            className="relative h-full w-full object-contain"
                                                                            height={360}
                                                                            src={list.coverImageUrl}
                                                                            width={640}
                                                                        />
                                                                    </div>
                                                                ) : list.coverColorIndex !== null &&
                                                                  list.coverColorIndex !==
                                                                      undefined ? (
                                                                    <div
                                                                        className="mb-3 h-40 rounded-md"
                                                                        style={coverColorStyle(
                                                                            list.coverColorIndex
                                                                        )}
                                                                    />
                                                                ) : (
                                                                    <div className="mb-3 flex h-40 gap-1">
                                                                        {list.items.length === 0 ? (
                                                                            <div className="flex flex-1 items-center justify-center rounded-md bg-surface-hover">
                                                                                <RectangleStackIcon className="h-6 w-6 text-subtle" />
                                                                            </div>
                                                                        ) : (
                                                                            list.items
                                                                                .slice(0, 4)
                                                                                .map((it) => (
                                                                                    <PosterThumb
                                                                                        className="h-full flex-1"
                                                                                        item={it}
                                                                                        key={it.id}
                                                                                    />
                                                                                ))
                                                                        )}
                                                                    </div>
                                                                )}
                                                                <div className="flex items-center gap-1.5">
                                                                    <p className="truncate font-semibold text-default text-sm">
                                                                        {list.name}
                                                                    </p>
                                                                    {list.isOwner &&
                                                                        list.shared && (
                                                                            <Badge
                                                                                size="sm"
                                                                                title="Visible (read-only) to other accounts on this instance"
                                                                                variant="primary"
                                                                            >
                                                                                Shared
                                                                            </Badge>
                                                                        )}
                                                                    {list.autoGenerated && (
                                                                        <Badge
                                                                            size="sm"
                                                                            title="Auto-generated from your watch history"
                                                                            variant="muted"
                                                                        >
                                                                            Auto
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                <p className="text-muted text-xs">
                                                                    {list.items.length} title
                                                                    {list.items.length === 1
                                                                        ? ""
                                                                        : "s"}
                                                                </p>
                                                            </button>
                                                            <div className="mt-2 flex items-center gap-1">
                                                                {actionRow(list, "sm")}
                                                            </div>
                                                        </Card>,
                                                        () => router.push(`/catalogs/${list.id}`),
                                                        list.id
                                                    )
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}
                    </PageSection>
                </div>
            </div>

            {/* Right-click actions - same set the always-visible icon row already
          offers (Pin/Cover art/Rename/Delete), plus Content Rating, which
          only lived on the catalog's own detail page before. Content Rating
          navigates there with a query flag that auto-opens the policy modal
          on load, reusing that page's existing modal instead of duplicating
          it here. */}
            <ContextMenu isOpen={menuOpen} onClose={closeMenu} position={menuPosition}>
                {menuTarget && (
                    <>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                            onClick={() => {
                                handleTogglePin(menuTarget);
                                closeMenu();
                            }}
                            type="button"
                        >
                            {menuTarget.pinned ? (
                                <MapPinIconSolid className="h-4 w-4 text-primary" />
                            ) : (
                                <MapPinIcon className="h-4 w-4" />
                            )}
                            {menuTarget.pinned ? "Unpin from top" : "Pin to top"}
                        </button>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                            onClick={() => {
                                setCoverPicker(menuTarget);
                                closeMenu();
                            }}
                            type="button"
                        >
                            <PhotoIcon className="h-4 w-4" />
                            Cover art
                        </button>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                            onClick={() => {
                                setRenaming(menuTarget);
                                setRenameValue(menuTarget.name);
                                closeMenu();
                            }}
                            type="button"
                        >
                            <PencilSquareIcon className="h-4 w-4" />
                            Rename
                        </button>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                            onClick={() => {
                                router.push(`/catalogs/${menuTarget.id}?openRating=1`);
                                closeMenu();
                            }}
                            type="button"
                        >
                            <ShieldExclamationIcon className="h-4 w-4" />
                            Content Rating
                        </button>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-error text-sm transition-colors hover:bg-surface-hover"
                            onClick={() => {
                                setDeleting(menuTarget);
                                closeMenu();
                            }}
                            type="button"
                        >
                            <TrashIcon className="h-4 w-4" />
                            Delete catalog
                        </button>
                    </>
                )}
            </ContextMenu>

            {/* Create catalog */}
            <Modal
                isOpen={showCreate}
                onClose={() => setShowCreate(false)}
                size="sm"
                title="New catalog"
            >
                <div className="space-y-4">
                    <input
                        autoFocus
                        className="w-full rounded-lg border border-transparent bg-surface-hover px-3 py-2 text-default text-sm focus:border-primary focus:outline-none"
                        onChange={(e) => setNewName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                handleCreate();
                            }
                        }}
                        placeholder="e.g. Halloween Marathon"
                        type="text"
                        value={newName}
                    />
                    <div className="flex justify-end gap-2">
                        <Button onClick={() => setShowCreate(false)} size="sm" variant="ghost">
                            Cancel
                        </Button>
                        <Button
                            disabled={!newName.trim()}
                            onClick={handleCreate}
                            size="sm"
                            variant="primary"
                        >
                            Create
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Import catalog from TMDb, MDBList, another SlickSync instance's share
          link, or a linked user's SIMKL Plan to Watch. The first three are all
          URL-based with the provider auto-detected (detectProvider in
          server/utils/listImport.js); SIMKL has no named-list API yet (see
          server/utils/simklLists.js) so it picks a linked user instead. */}
            <Modal
                isOpen={showImport}
                onClose={() => setShowImport(false)}
                size="sm"
                title="Import a catalog"
            >
                <div className="space-y-4">
                    <div>
                        <label
                            className="mb-1.5 block font-medium text-muted text-xs"
                            htmlFor={`${fieldId1}-1`}
                        >
                            Catalog URL
                        </label>
                        <input
                            autoFocus
                            className="w-full rounded-lg border border-transparent bg-surface-hover px-3 py-2 text-default text-sm focus:border-primary focus:outline-none"
                            id={`${fieldId1}-1`}
                            onChange={(e) => setImportUrl(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    handleImport();
                                }
                            }}
                            placeholder="A list URL from MDBList, TMDb, Trakt, AniList or MAL - or a SlickSync share link"
                            type="text"
                            value={importUrl}
                        />
                        <p className="mt-1.5 text-subtle text-xs">
                            Supports MDBList and TMDb lists (movies only for TMDb), public Trakt
                            lists, and anime lists from AniList (anilist.co/user/NAME/animelist -
                            add the section, e.g. /Planning, to import just that one) and
                            MyAnimeList (myanimelist.net/animelist/NAME). Anime lists carry no IMDb
                            ids, so those are matched through TMDb and need that key; anything TMDb
                            cannot place is left out rather than imported broken. Also takes share
                            links from another household&apos;s SlickSync and pasted{" "}
                            <span className="font-mono">SSC1:</span> share codes, neither of which
                            needs a key. Either way this copies the titles now; turn on Auto-refresh
                            on the catalog afterwards to keep it following its source.
                        </p>
                    </div>

                    {simklUsers.length > 0 && (
                        <div>
                            <label
                                className="mb-1.5 block font-medium text-muted text-xs"
                                htmlFor={`${fieldId1}-2`}
                            >
                                Or import from SIMKL
                            </label>
                            <select
                                className="w-full rounded-lg border border-transparent bg-surface-hover px-3 py-2 text-default text-sm focus:border-primary focus:outline-none"
                                id={`${fieldId1}-2`}
                                onChange={(e) => setSelectedSimklUserId(e.target.value)}
                                value={selectedSimklUserId}
                            >
                                <option value="">Select a SIMKL-linked user…</option>
                                {simklUsers.map((u) => (
                                    <option key={u.id} value={u.id}>
                                        {u.username}
                                    </option>
                                ))}
                            </select>
                            <p className="mt-1.5 text-subtle text-xs">
                                Pulls that user&apos;s SIMKL Plan to Watch — SIMKL doesn&apos;t
                                expose named lists via API yet, this is the closest equivalent.
                            </p>
                        </div>
                    )}

                    <div>
                        <label
                            className="mb-1.5 block font-medium text-muted text-xs"
                            htmlFor={`${fieldId1}-3`}
                        >
                            Name{" "}
                            <span className="font-normal text-subtle">
                                (optional — uses the source&apos;s name if blank)
                            </span>
                        </label>
                        <input
                            className="w-full rounded-lg border border-transparent bg-surface-hover px-3 py-2 text-default text-sm focus:border-primary focus:outline-none"
                            id={`${fieldId1}-3`}
                            onChange={(e) => setImportName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    handleImport();
                                }
                            }}
                            placeholder="e.g. Halloween Marathon"
                            type="text"
                            value={importName}
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button
                            disabled={importing || importingSimkl}
                            onClick={() => setShowImport(false)}
                            size="sm"
                            variant="ghost"
                        >
                            Cancel
                        </Button>
                        {selectedSimklUserId ? (
                            <Button
                                disabled={importingSimkl}
                                onClick={handleImportSimkl}
                                size="sm"
                                variant="primary"
                            >
                                {importingSimkl ? "Importing…" : "Import from SIMKL"}
                            </Button>
                        ) : (
                            <Button
                                disabled={!importUrl.trim() || importing}
                                onClick={handleImport}
                                size="sm"
                                variant="primary"
                            >
                                {importing ? "Importing…" : "Import"}
                            </Button>
                        )}
                    </div>
                </div>
            </Modal>

            {showDescribe && (
                <DescribeCatalogModal
                    onClose={() => setShowDescribe(false)}
                    onSaved={(saved) => {
                        setLists((prev) => [saved, ...prev]);
                        setShowDescribe(false);
                        toast.success(`Created "${saved.name}"`);
                    }}
                />
            )}

            {/* Rename catalog */}
            <Modal
                isOpen={!!renaming}
                onClose={() => setRenaming(null)}
                size="sm"
                title="Rename catalog"
            >
                <div className="space-y-4">
                    <input
                        autoFocus
                        className="w-full rounded-lg border border-transparent bg-surface-hover px-3 py-2 text-default text-sm focus:border-primary focus:outline-none"
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                handleRename();
                            }
                        }}
                        type="text"
                        value={renameValue}
                    />
                    <div className="flex justify-end gap-2">
                        <Button onClick={() => setRenaming(null)} size="sm" variant="ghost">
                            Cancel
                        </Button>
                        <Button
                            disabled={!renameValue.trim()}
                            onClick={handleRename}
                            size="sm"
                            variant="primary"
                        >
                            Save
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Delete confirm */}
            <Modal
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                size="sm"
                title="Delete catalog"
            >
                <div className="space-y-4">
                    <p className="text-muted text-sm">
                        Delete <span className="font-medium text-default">{deleting?.name}</span>?
                        This removes the catalog only — nothing about your watch history changes.
                    </p>
                    <div className="flex justify-end gap-2">
                        <Button onClick={() => setDeleting(null)} size="sm" variant="ghost">
                            Cancel
                        </Button>
                        <Button onClick={handleDelete} size="sm" variant="danger">
                            Delete
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* Cover art - same picker Settings/Users/Groups already use for
          avatars, repurposed for a catalog's own cover. */}
            {coverPicker && (
                <AvatarPickerModal
                    currentAvatarUrl={coverPicker.coverImageUrl}
                    currentColorIndex={coverPicker.coverColorIndex ?? 0}
                    isOpen={!!coverPicker}
                    name={coverPicker.name}
                    onClose={() => setCoverPicker(null)}
                    onSave={handleCoverSave}
                    previewShape="rect"
                    size="lg"
                    title=""
                />
            )}
        </Wrapper>
    );
}

// ---- Describe a catalog (natural-language) ---------------------------------
//
// Two steps, deliberately never collapsed into one: describe -> preview
// (nothing saved) -> review what the parser actually understood + the real
// results -> save. Skipping straight to save would mean the first time an
// admin learns the AI (or the keyword fallback) misread their request is
// after a wrong catalog already exists.
function DescribeCatalogModal({
    onClose,
    onSaved,
}: {
    onClose: () => void;
    onSaved: (list: CustomList) => void;
}) {
    const [description, setDescription] = useState("");
    const [name, setName] = useState("");
    const [preview, setPreview] = useState<DescribedCatalogPreview | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [detailItem, setDetailItem] = useState<CustomListItem | null>(null);

    const handlePreview = async () => {
        if (!description.trim()) {
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const result = await api.previewDescribedCatalog(description.trim());
            setPreview(result);
            if (!name.trim()) {
                // A short default name from the description itself - trimmed to a
                // sane title length rather than dumping the whole sentence as the
                // catalog's name. Still just a starting point; the input below it
                // stays fully editable before save.
                const words = description.trim().split(/\s+/).slice(0, 6).join(" ");
                setName(words.charAt(0).toUpperCase() + words.slice(1));
            }
        } catch (err) {
            setError(readErrorMessage(err, "Failed to generate a preview"));
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async () => {
        if (!(name.trim() && preview)) {
            return;
        }
        setSaving(true);
        try {
            const saved = await api.saveDescribedCatalog({
                description: description.trim(),
                items: preview.items,
                name: name.trim(),
            });
            onSaved(saved);
        } catch (err) {
            toast.error(readErrorMessage(err, "Failed to save catalog"));
        } finally {
            setSaving(false);
        }
    };

    const queryParts: string[] = [];
    if (preview?.summary) {
        queryParts.push(preview.summary);
    } else if (preview) {
        if (preview.query.genres.length) {
            queryParts.push(preview.query.genres.join("/"));
        }
        if (
            preview.query.yearFrom &&
            preview.query.yearTo &&
            preview.query.yearFrom !== preview.query.yearTo
        ) {
            queryParts.push(`${preview.query.yearFrom}-${preview.query.yearTo}`);
        } else if (preview.query.yearFrom) {
            queryParts.push(String(preview.query.yearFrom));
        }
        if (preview.query.maxRuntimeMinutes) {
            queryParts.push(`under ${preview.query.maxRuntimeMinutes}m`);
        }
        queryParts.push(preview.mediaType === "tv" ? "series" : "movies");
    }

    return (
        <>
            <Modal isOpen onClose={onClose} size="lg" title="Describe a catalog">
                <div className="space-y-4">
                    <div>
                        <textarea
                            autoFocus
                            className="w-full resize-none rounded-xl px-4 py-3 focus:outline-none"
                            maxLength={500}
                            onChange={(e) => {
                                setDescription(e.target.value);
                                setPreview(null);
                            }}
                            placeholder='e.g. "A 90s neo-noir under two hours" or "cozy horror series"'
                            rows={2}
                            style={{
                                background: "var(--color-surface-hover)",
                                border: "1px solid var(--color-surface-border)",
                                color: "var(--color-text)",
                            }}
                            value={description}
                        />
                        <p className="mt-1.5 text-muted text-xs">
                            Genre, decade, runtime, actors, directors, movie or series - whatever
                            you mention gets used. Already-watched titles are always excluded.
                        </p>
                    </div>

                    {!preview && (
                        <div className="flex justify-end">
                            <Button
                                disabled={!description.trim()}
                                isLoading={loading}
                                onClick={handlePreview}
                                variant="primary"
                            >
                                Preview
                            </Button>
                        </div>
                    )}

                    {error && (
                        <p className="rounded-lg bg-error-muted p-3 text-error text-sm">{error}</p>
                    )}

                    {preview && (
                        <div className="space-y-4">
                            <div className="rounded-xl bg-surface-hover p-3">
                                <p className="mb-1 text-subtle text-xs uppercase tracking-wide">
                                    {preview.usedAi ? "AI understood this as" : "Understood as"}
                                </p>
                                <p className="text-default text-sm">
                                    {queryParts.length > 0
                                        ? queryParts.join(" · ")
                                        : "No specific filters detected - showing top-rated results"}
                                </p>
                                {!preview.usedAi && preview.aiError && (
                                    <p
                                        className="mt-1.5 text-xs"
                                        style={{ color: "var(--color-error)" }}
                                    >
                                        Your configured AI key didn&apos;t work ({preview.aiError})
                                        - used the built-in keyword parser instead. Check the
                                        model/base URL pairing in{" "}
                                        <Link
                                            className="underline hover:text-default"
                                            href="/settings"
                                        >
                                            Settings
                                        </Link>
                                        .
                                    </p>
                                )}
                                {!(preview.usedAi || preview.aiError) && (
                                    <p className="mt-1.5 text-subtle text-xs">
                                        Using the built-in keyword parser.{" "}
                                        <Link
                                            className="underline hover:text-default"
                                            href="/settings"
                                        >
                                            Add an AI key in Settings
                                        </Link>{" "}
                                        for better understanding of nuanced descriptions.
                                    </p>
                                )}
                            </div>

                            {preview.items.length === 0 ? (
                                <p className="text-muted text-sm">
                                    No matches found - try rephrasing, or widening the
                                    runtime/decade.
                                </p>
                            ) : (
                                <div className="grid max-h-96 grid-cols-4 gap-3 overflow-y-auto p-1 sm:grid-cols-5">
                                    {preview.items.map((item) => (
                                        <button
                                            className="group text-left"
                                            key={item.id}
                                            onClick={() => setDetailItem(item)}
                                            type="button"
                                        >
                                            <PosterThumb
                                                className="aspect-[2/3] transition-transform group-hover:scale-[1.03] group-hover:ring-2 group-hover:ring-primary"
                                                item={item}
                                            />
                                            <p
                                                className="mt-1 truncate text-muted text-xs transition-colors group-hover:text-default"
                                                title={item.name}
                                            >
                                                {item.name}
                                            </p>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {preview.items.length > 0 && (
                                <input
                                    className="w-full rounded-xl px-4 py-3 focus:outline-none"
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder="Catalog name"
                                    style={{
                                        background: "var(--color-surface-hover)",
                                        border: "1px solid var(--color-surface-border)",
                                        color: "var(--color-text)",
                                    }}
                                    value={name}
                                />
                            )}

                            <div className="flex justify-between gap-3">
                                <Button onClick={() => setPreview(null)} variant="ghost">
                                    Try again
                                </Button>
                                <div className="flex gap-3">
                                    <Button onClick={onClose} variant="secondary">
                                        Cancel
                                    </Button>
                                    {preview.items.length > 0 && (
                                        <Button
                                            disabled={!name.trim()}
                                            isLoading={saving}
                                            onClick={handleSave}
                                            variant="primary"
                                        >
                                            Save as Catalog
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </Modal>
            {detailItem && (
                <MediaDetailModal
                    fallbackPoster={detailItem.poster || undefined}
                    fallbackTitle={detailItem.name}
                    isOpen={!!detailItem}
                    itemId={detailItem.id}
                    itemType={detailItem.type}
                    onClose={() => setDetailItem(null)}
                />
            )}
        </>
    );
}
