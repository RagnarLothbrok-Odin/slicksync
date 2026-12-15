"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import {
    rectSortingStrategy,
    SortableContext,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Dialog, DialogPanel } from "@headlessui/react";
import {
    ArrowPathIcon,
    Bars3Icon,
    CheckIcon,
    DocumentDuplicateIcon,
    EyeIcon,
    PlusIcon,
    PuzzlePieceIcon,
    TrashIcon,
    UsersIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import Head from "next/head";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Header } from "@/components/layout/Header";
import {
    NEBULA_GLASS_CLASS,
    NebulaCompactStatCard,
    NebulaGlassStripe,
    NebulaPageHeading,
    nebulaGlassStyle,
} from "@/components/layout/NebulaTopbar";
import { StaggerContainer, StaggerItem } from "@/components/layout/PageContainer";
import { useVaultDrag } from "@/components/providers/VaultDragContext";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVLink } from "@/components/tv/TVLink";
import { TVPageProvider } from "@/components/tv/TVPageProvider";
import {
    Avatar,
    AvatarColorSwatches,
    Button,
    Card,
    ConfirmModal,
    ContextMenu,
    PageToolbar,
    SelectionCheckbox,
    SyncBadge,
    ToggleSwitch,
    useContextMenu,
} from "@/components/ui";
import { ArmedFloat, findLinkTo, findMenuButton } from "@/components/ui/ArmedButton";
import { ArrangeBar, ArrangeButton, HiddenTray } from "@/components/ui/Arrange";
import { DraftBar } from "@/components/ui/DraftBar";
import { useSortableDragState } from "@/components/ui/DragSortable";
import { FieldNeed, useFieldNeed } from "@/components/ui/FieldNeed";
import { EmptyState, LoadError } from "@/components/ui/LoadState";
import { CardsSkeleton } from "@/components/ui/Skeleton";
import { type SyncAllPerson, SyncAllPreview } from "@/components/ui/SyncAllPreview";
import { toast } from "@/components/ui/Toast";
import { showUndoable } from "@/components/ui/undoToast";
import { WorkLine } from "@/components/ui/WorkLine";
import { LimitsButton } from "@/components/user/LimitsButton";
import { GroupsV2, type V2GroupCard } from "@/components/v2/GroupsV2";
import { api, type Group, type LimitsSummary, type User } from "@/lib/api";
import { useHelperOn, usePageArrangement, usePageDesign, useSyncAllPreview } from "@/lib/arrange";
import { dropDraft, readDraft, useDraftSaver } from "@/lib/drafts";
import { helperOn } from "@/lib/effects";
import { readErrorMessage } from "@/lib/errors";
import { useBackCloses } from "@/lib/hooks/useBackCloses";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useKeyboardLift } from "@/lib/hooks/useKeyboardLift";
import { useLastKnown } from "@/lib/hooks/useLastKnown";
import { useArriveOnce } from "@/lib/hooks/useListTouches";
import { useLongPress } from "@/lib/hooks/useLongPress";
import { usePickToggle } from "@/lib/hooks/usePickToggle";
import { useLayoutMode } from "@/lib/layout-mode";
import { useListRefresh } from "@/lib/listRefresh";
import { hasAddonList } from "@/lib/providers";
import { useSyncTitle } from "@/lib/tabTitle";
import { useDefaultViewMode } from "@/lib/viewMode";

// Group display type
interface GroupDisplay {
    addonCount: number;
    avatarUrl?: string | null;
    color?: string;
    colorIndex?: number;
    description?: string;
    id: string;
    isActive?: boolean;
    name: string;
    userCount: number; // Total user count from API
    users: Array<{ name: string; id: string }>;
}

const colorOptions = [
    "#7c3aed", // violet
    "#06b6d4", // cyan
    "#10b981", // emerald
    "#f59e0b", // amber
    "#f43f5e", // rose
    "#8b5cf6", // purple
    "#ec4899", // pink
    "#14b8a6", // teal
];

export default function GroupsPage() {
    const { layoutMode } = useLayoutMode();
    const isTV = useIsTV();
    const Wrapper = isTV ? TVPageProvider : Fragment;
    const [searchQuery, setSearchQuery] = useState("");
    const { viewMode, setViewMode: _setViewMode } = useDefaultViewMode();
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

    // Data state
    const [groups, setGroups] = useState<Group[]>([]);
    const [users, setUsers] = useState<User[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // Instant navigation: last-known groups and users shown at once while
    // the fetch below refreshes them - see useLastKnown's comment.
    useLastKnown<Group[]>("/groups", (cached) => {
        setGroups(cached);
        setIsLoading(false);
    });
    useLastKnown<User[]>("/users", (cached) => setUsers(cached));
    const [error, setError] = useState<Error | null>(null);
    // Which groups set a limit, for each group's Limits pill: asked once for the
    // whole list, not once per group.
    const [limits, setLimits] = useState<Record<string, LimitsSummary>>({});

    // Cards arrive in order the first time the list shows.
    const listBoxRef = useRef<HTMLDivElement>(null);
    useArriveOnce(listBoxRef, !(isLoading || error));

    // Multi-select state - NO isSelectMode, just selectedIds
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    // Single item delete state (for quick action menu)
    const [deleteTarget, setDeleteTarget] = useState<GroupDisplay | null>(null);

    // Clone state
    const [cloneTarget, setCloneTarget] = useState<GroupDisplay | null>(null);

    // Fetch groups and users
    useEffect(() => {
        const fetchData = async () => {
            setIsLoading(true);
            setError(null);
            try {
                const [groupsData, usersData] = await Promise.all([
                    api.getGroups(),
                    api.getUsers(),
                ]);
                setGroups(groupsData);
                setUsers(usersData);
            } catch (err) {
                setError(err as Error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchData();
    }, []);

    // Pages and cards → Lists refresh when you come back: the groups and people again, quietly.
    useListRefresh(
        async () => {
            const [groupsData, usersData] = await Promise.all([api.getGroups(), api.getUsers()]);
            setGroups(groupsData);
            setUsers(usersData);
            api.getGroupLimitsOverview()
                .then(setLimits)
                .catch(() => undefined);
        },
        { busy: isLoading || selectedIds.size > 0 || isSyncing || isDeleting }
    );

    // Transform groups for display
    const groupsDisplay = useMemo<GroupDisplay[]>(() => {
        const userMap = new Map(users.map((u) => [u.id, u]));

        return groups.map((group) => {
            // Parse userIds (can be JSON string or array) and get user names
            let userIds: string[] = [];
            try {
                if (typeof group.userIds === "string") {
                    userIds = JSON.parse(group.userIds);
                } else if (Array.isArray(group.userIds)) {
                    userIds = group.userIds;
                }
            } catch (e) {
                console.error("Error parsing group userIds:", e);
                userIds = [];
            }

            const groupUsers = userIds
                .map((id) => {
                    const user = userMap.get(id);
                    return user
                        ? {
                              email: user.email,
                              id: user.id,
                              name: user.name || user.username || "Unknown",
                          }
                        : null;
                })
                .filter(Boolean) as Array<{ name: string; id: string; email?: string }>;

            // Derive color from colorIndex if color is not provided
            const groupColor =
                group.color ||
                (group.colorIndex === undefined
                    ? colorOptions[0]
                    : colorOptions[group.colorIndex % colorOptions.length]);

            return {
                addonCount: group.addons || 0, // Use count from API
                avatarUrl: group.avatarUrl,
                color: groupColor,
                colorIndex: group.colorIndex,
                description: group.description,
                id: group.id,
                // Carried through explicitly. This object is what the card renders
                // from, and without it every card read an undefined status - drawn
                // as active whatever the group really was, and a click always sent
                // "activate", so no group could be switched off from this page.
                isActive: group.isActive !== false,
                name: group.name,
                userCount: group.users || groupUsers.length, // Use API count, fallback to parsed list length
                users: groupUsers,
            };
        });
    }, [groups, users]);

    const filteredGroups = groupsDisplay.filter(
        (group) =>
            group.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
            group.description?.toLowerCase().includes(searchQuery.toLowerCase())
    );

    // v2: a card per group with its people and addons; Arrange moves and hides
    // groups on this page (lib/arrange.tsx).
    const { design } = usePageDesign();
    const v2 = design === "v2" && !isTV;
    const groupArrange = usePageArrangement(
        "groups",
        useMemo(() => filteredGroups.map((g) => g.id), [filteredGroups])
    );

    // Register this page's drag-end logic with the layout-level DndContext,
    // same shared mechanism Addons/Users/Vault already use.
    const { registerDragEndHandler } = useVaultDrag();
    useEffect(() => {
        const handleDragEnd = (event: DragEndEvent) => {
            const { active, over } = event;
            if (!over || active.id === over.id) {
                return;
            }
            const oldIndex = filteredGroups.findIndex((g) => g.id === active.id);
            const newIndex = filteredGroups.findIndex((g) => g.id === over.id);
            if (oldIndex === -1 || newIndex === -1) {
                return;
            }
            const reorderedIds = filteredGroups.map((g) => g.id);
            const [movedId] = reorderedIds.splice(oldIndex, 1);
            reorderedIds.splice(newIndex, 0, movedId);
            setGroups((prev) => {
                const byId = new Map(prev.map((g) => [g.id, g]));
                const reorderedGroups = reorderedIds
                    .map((id) => byId.get(id))
                    .filter((g): g is Group => !!g);
                const rest = prev.filter((g) => !reorderedIds.includes(g.id));
                return [...reorderedGroups, ...rest];
            });
            api.reorderGroups(reorderedIds).catch((err: unknown) => {
                toast.error(readErrorMessage(err, "Failed to save new order"));
            });
            // v2 draws groups in the page's arranged order once one is saved, so a
            // drop keeps that in step with the server's order.
            if (v2 && !groupArrange.isDefault) {
                groupArrange.moveTo(String(active.id), String(over.id));
            }
        };
        return registerDragEndHandler(handleDragEnd);
    }, [filteredGroups, registerDragEndHandler, v2, groupArrange]);

    // Nebula's stat row - real totals from the same groupsDisplay data already rendered.
    const totalMembers = groupsDisplay.reduce((sum, g) => sum + (g.userCount || 0), 0);

    const [groupAddonNames, setGroupAddonNames] = useState<Record<string, string[]>>({});
    const [syncingGroupIds, setSyncingGroupIds] = useState<Set<string>>(new Set());
    const groupIdsKey = groups.map((g) => g.id).join(",");
    useEffect(() => {
        if (groupIdsKey) {
            api.getGroupLimitsOverview()
                .then(setLimits)
                .catch(() => undefined);
        }
    }, [groupIdsKey]);
    useEffect(() => {
        if (!(v2 && groupIdsKey)) {
            return;
        }
        let cancelled = false;
        Promise.all(
            groupIdsKey.split(",").map((id) =>
                api
                    .getGroupAddons(id)
                    .then((list) => [id, list.map((a) => a.name)] as const)
                    .catch(() => [id, null] as const)
            )
        ).then((pairs) => {
            if (cancelled) {
                return;
            }
            const next: Record<string, string[]> = {};
            for (const [id, names] of pairs) {
                if (names) {
                    next[id] = names;
                }
            }
            setGroupAddonNames(next);
        });
        return () => {
            cancelled = true;
        };
    }, [v2, groupIdsKey]);
    const v2Groups = useMemo<V2GroupCard[]>(() => {
        const userById = new Map(users.map((u) => [u.id, u]));
        const rawById = new Map(groups.map((g) => [g.id, g]));
        return filteredGroups.map((g) => ({
            addonCount: g.addonCount,
            addonNames: groupAddonNames[g.id],
            avatarUrl: g.avatarUrl,
            colorIndex: g.colorIndex,
            id: g.id,
            isActive: g.isActive !== false,
            lastSyncedAt: rawById.get(g.id)?.lastSyncedAt ?? null,
            name: g.name,
            people: g.users.map((p) => {
                const u = userById.get(p.id);
                return {
                    avatarUrl: (u as { avatarUrl?: string | null } | undefined)?.avatarUrl,
                    colorIndex: u?.colorIndex,
                    email: u?.email,
                    id: p.id,
                    name: u?.username || p.name,
                    useGravatar: u?.useGravatar,
                };
            }),
        }));
    }, [filteredGroups, users, groups, groupAddonNames]);
    const v2Subtitle = `${groups.length} group${groups.length === 1 ? "" : "s"} · ${totalMembers} ${totalMembers === 1 ? "person" : "people"}`;
    const totalGroupAddons = groupsDisplay.reduce((sum, g) => sum + (g.addonCount || 0), 0);

    // One card, or with Shift a run of them (Pages and cards → Shift-click picks a range).
    const toggleSelect = usePickToggle(setSelectedIds);

    const selectAll = useCallback(() => {
        setSelectedIds(new Set(filteredGroups.map((g) => g.id)));
    }, [filteredGroups]);

    const deselectAll = useCallback(() => {
        setSelectedIds(new Set());
    }, []);

    const handleSyncSelected = useCallback(async () => {
        setIsSyncing(true);
        const ids = Array.from(selectedIds);
        let success = 0;

        for (const id of ids) {
            try {
                await api.syncGroup(id);
                success++;
            } catch (err) {
                console.error("Failed to sync group:", err);
            }
        }

        setIsSyncing(false);
        if (success > 0) {
            toast.success(`Synced ${success} group${success === 1 ? "" : "s"} successfully`);
        }
        setSelectedIds(new Set());
        // Refresh groups
        try {
            const groupsData = await api.getGroups();
            setGroups(groupsData);
        } catch (err) {
            console.error("Failed to refresh groups:", err);
        }
    }, [selectedIds]);

    const handleDeleteSelected = useCallback(async () => {
        setIsDeleting(true);
        const ids = Array.from(selectedIds);
        let success = 0;

        for (const id of ids) {
            try {
                await api.deleteGroup(id);
                success++;
            } catch (err) {
                console.error("Failed to delete group:", err);
            }
        }

        setIsDeleting(false);
        setIsDeleteModalOpen(false);
        if (success > 0) {
            toast.success(`Deleted ${success} group${success === 1 ? "" : "s"} successfully`);
            // Refresh groups
            try {
                const groupsData = await api.getGroups();
                setGroups(groupsData);
            } catch (err) {
                console.error("Failed to refresh groups:", err);
            }
        }
        setSelectedIds(new Set());
    }, [selectedIds]);

    // Delete one group, with an Undo that restores it (and its people and
    // addons) from the Trash.
    const deleteGroupNow = useCallback(async (id: string, name: string) => {
        setIsDeleting(true);
        try {
            const res = (await api.deleteGroup(id)) as { trashId?: string | null } | undefined;
            const refresh = () => {
                api.getGroups()
                    .then(setGroups)
                    .catch(() => undefined);
            };
            showUndoable(`${name} deleted`, res?.trashId, `${name} is back`, refresh);
            // Refresh groups
            try {
                const groupsData = await api.getGroups();
                setGroups(groupsData);
            } catch (err) {
                console.error("Failed to refresh groups:", err);
            }
        } catch (err) {
            toast.error(`Failed to delete ${name}`);
            console.error("Failed to delete group:", err);
        } finally {
            setIsDeleting(false);
        }
    }, []);

    // The window (TV, or when there is nothing to point at).
    const handleDeleteSingle = useCallback(async () => {
        if (!deleteTarget) {
            return;
        }
        const target = deleteTarget;
        await deleteGroupNow(target.id, target.name);
        setDeleteTarget(null);
    }, [deleteTarget, deleteGroupNow]);

    // Two steps: the first press turns a red "Delete?" on at the group's ⋯ (or
    // its name), the second deletes. The TV keeps the window.
    const [armed, setArmed] = useState<{ id: string; name: string; anchor: HTMLElement } | null>(
        null
    );
    const askDelete = useCallback(
        (g: { id: string; name: string }, anchor: HTMLElement | null) => {
            if (isTV || !anchor) {
                const d = groupsDisplay.find((x) => x.id === g.id);
                if (d) {
                    setDeleteTarget(d);
                }
                return;
            }
            setArmed({ anchor, id: g.id, name: g.name });
        },
        [isTV, groupsDisplay]
    );

    const hasSelection = selectedIds.size > 0;

    // Sync All counts as it goes.
    const [syncAllAt, setSyncAllAt] = useState<{
        done: number;
        total: number;
        worked: number;
    } | null>(null);
    // Helpers → Sync progress in the tab name.
    useSyncTitle(syncAllAt);
    const syncAllPreview = useSyncAllPreview();
    const syncAllRef = useRef<HTMLButtonElement>(null);
    const [syncAllPreviewOpen, setSyncAllPreviewOpen] = useState(false);
    const runSyncAllGroups = async (groupIds: string[]) => {
        setIsSyncing(true);
        try {
            let success = 0;
            let done = 0;
            for (const id of groupIds) {
                setSyncAllAt({ done, total: groupIds.length, worked: success });
                // Whose turn it is: that card shows the working line.
                setSyncingGroupIds(new Set([id]));
                try {
                    await api.syncGroup(id);
                    success++;
                } catch (err) {
                    console.error("Failed to sync group:", err);
                }
                done++;
            }
            // The final count, so the tab can say how it went.
            if (groupIds.length) {
                setSyncAllAt({ done, total: groupIds.length, worked: success });
            }
            if (success > 0) {
                toast.success(`Synced ${success} group${success === 1 ? "" : "s"} successfully`);
            }
            const groupsData = await api.getGroups();
            setGroups(groupsData);
        } catch (err) {
            toast.error(readErrorMessage(err, "Failed to sync all groups"));
        } finally {
            setIsSyncing(false);
            setSyncAllAt(null);
            setSyncingGroupIds(new Set());
        }
    };

    // The people a Sync All of groups would touch: everyone in a group that is switched on.
    const syncAllPeople = (): SyncAllPerson[] => {
        const byId = new Map(users.map((u) => [u.id, u]));
        const seen = new Set<string>();
        const out: SyncAllPerson[] = [];
        for (const g of groupsDisplay) {
            if (g.isActive === false) {
                continue;
            }
            for (const p of g.users) {
                const u = byId.get(p.id);
                if (!u || seen.has(u.id)) {
                    continue;
                }
                seen.add(u.id);
                out.push({
                    hasAddons: hasAddonList(u),
                    id: u.id,
                    name: u.username || u.name || p.name,
                });
            }
        }
        return out;
    };
    const handleSyncAllGroups = () => {
        if (!isTV && syncAllPreview.on && groups.length > 0 && syncAllPeople().length > 0) {
            setSyncAllPreviewOpen((open) => !open);
            return;
        }
        void runSyncAllGroups(groups.map((g) => g.id));
    };

    const syncAllGroupsButtonInner = (
        <Button
            className={syncAllAt ? "sync-all-run" : undefined}
            disabled={isSyncing}
            leftIcon={<ArrowPathIcon className={`h-5 w-5 ${isSyncing ? "animate-spin" : ""}`} />}
            onClick={handleSyncAllGroups}
            ref={syncAllRef}
            style={
                syncAllAt
                    ? ({
                          "--done": `${(syncAllAt.done / Math.max(1, syncAllAt.total)) * 100}%`,
                      } as React.CSSProperties)
                    : undefined
            }
            variant="secondary"
        >
            {syncAllAt
                ? `Syncing ${Math.min(syncAllAt.done + 1, syncAllAt.total)} of ${syncAllAt.total}`
                : isSyncing
                  ? "Syncing..."
                  : "Sync All"}
        </Button>
    );
    const syncAllGroupsButton = isTV ? (
        <TVFocusable onEnterPress={handleSyncAllGroups}>{syncAllGroupsButtonInner}</TVFocusable>
    ) : v2 ? (
        <div className="flex items-center gap-2">
            <ArrangeButton arrange={groupArrange} />
            {syncAllGroupsButtonInner}
        </div>
    ) : (
        syncAllGroupsButtonInner
    );
    const subtitle = isLoading
        ? "Loading..."
        : v2
          ? v2Subtitle
          : `${groups.length} group${groups.length === 1 ? "" : "s"}`;

    return (
        <Wrapper>
            <Head>
                <title>SlickSync - Groups</title>
            </Head>
            {layoutMode !== "nebula" && (
                <Header actions={syncAllGroupsButton} subtitle={subtitle} title="Groups" />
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
                        <NebulaPageHeading
                            actions={syncAllGroupsButton}
                            subtitle={subtitle}
                            title="Groups"
                        />
                    )}
                    {layoutMode === "nebula" && !v2 && (
                        <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-4">
                            <NebulaCompactStatCard
                                colorIndex={0}
                                icon={<UsersIcon className="h-4 w-4 md:h-6 md:w-6" />}
                                label="Total Groups"
                                value={isLoading ? "..." : groups.length}
                            />
                            <NebulaCompactStatCard
                                colorIndex={1}
                                icon={<UsersIcon className="h-4 w-4 md:h-6 md:w-6" />}
                                label="Total Members"
                                value={isLoading ? "..." : totalMembers}
                            />
                            <NebulaCompactStatCard
                                colorIndex={0}
                                icon={<PuzzlePieceIcon className="h-4 w-4 md:h-6 md:w-6" />}
                                label="Addons Assigned"
                                value={isLoading ? "..." : totalGroupAddons}
                            />
                        </div>
                    )}
                    {v2 && <ArrangeBar arrange={groupArrange} />}
                    <div
                        className={
                            layoutMode === "nebula" && !v2 ? `${NEBULA_GLASS_CLASS} p-5` : ""
                        }
                        style={layoutMode === "nebula" && !v2 ? nebulaGlassStyle : undefined}
                    >
                        {layoutMode === "nebula" && !v2 && <NebulaGlassStripe />}
                        {/* Filters */}
                        <PageToolbar
                            primaryAction={(() => {
                                const btn = (
                                    <Button
                                        leftIcon={<PlusIcon className="h-5 w-5" />}
                                        onClick={() => setIsCreateModalOpen(true)}
                                        variant="primary"
                                    >
                                        Add
                                    </Button>
                                );
                                return isTV ? (
                                    <TVFocusable onEnterPress={() => setIsCreateModalOpen(true)}>
                                        {btn}
                                    </TVFocusable>
                                ) : (
                                    btn
                                );
                            })()}
                            searchConfig={{
                                onChange: (value) => setSearchQuery(value),
                                placeholder: "Search groups...",
                                recentKey: "groups",
                                value: searchQuery,
                            }}
                            selectionConfig={{
                                onDeselectAll: deselectAll,
                                onSelectAll: selectAll,
                                selectedCount: selectedIds.size,
                                totalCount: filteredGroups.length,
                            }}
                        />

                        <div ref={listBoxRef}>
                            {/* Loading state: grey outlines shaped like the cards that are coming. */}
                            {isLoading ? (
                                <CardsSkeleton
                                    kind="groups"
                                    label="Loading groups"
                                    v2={v2}
                                    view={viewMode === "list" ? "list" : "grid"}
                                />
                            ) : error ? (
                                <LoadError error={error} what="your groups" />
                            ) : (
                                <>
                                    {/* Groups Grid/List - v2 draws its own cards. */}
                                    {v2 ? (
                                        <div className="mt-4">
                                            <GroupsV2
                                                arrange={groupArrange}
                                                groups={v2Groups}
                                                limits={limits}
                                                onClone={(g) => {
                                                    const d = groupsDisplay.find(
                                                        (x) => x.id === g.id
                                                    );
                                                    if (d) {
                                                        setCloneTarget(d);
                                                    }
                                                }}
                                                onDelete={(g) =>
                                                    askDelete(
                                                        g,
                                                        findMenuButton(`${g.name} options`)
                                                    )
                                                }
                                                onSync={async (g) => {
                                                    setSyncingGroupIds((prev) =>
                                                        new Set(prev).add(g.id)
                                                    );
                                                    try {
                                                        await api.syncGroup(g.id);
                                                        toast.success(`Synced ${g.name}`);
                                                        setGroups(await api.getGroups());
                                                    } catch (err) {
                                                        toast.error(`Couldn’t sync ${g.name}`, {
                                                            line:
                                                                err instanceof Error
                                                                    ? err.message
                                                                    : undefined,
                                                        });
                                                    } finally {
                                                        setSyncingGroupIds((prev) => {
                                                            const n = new Set(prev);
                                                            n.delete(g.id);
                                                            return n;
                                                        });
                                                    }
                                                }}
                                                onToggleActive={async (g) => {
                                                    const on = !g.isActive;
                                                    try {
                                                        await api.toggleGroupStatus(g.id, on);
                                                        toast.success(
                                                            `${g.name} switched ${on ? "on" : "off"}`
                                                        );
                                                        setGroups((prev) =>
                                                            prev.map((x) =>
                                                                x.id === g.id
                                                                    ? { ...x, isActive: on }
                                                                    : x
                                                            )
                                                        );
                                                    } catch (err) {
                                                        toast.error(
                                                            err instanceof Error && err.message
                                                                ? err.message
                                                                : `Couldn’t switch ${g.name} ${on ? "on" : "off"}`
                                                        );
                                                    }
                                                }}
                                                syncing={syncingGroupIds}
                                                view={viewMode === "list" ? "list" : "grid"}
                                            />
                                            <HiddenTray
                                                arrange={groupArrange}
                                                labelOf={(id) =>
                                                    groupsDisplay.find((g) => g.id === id)?.name ??
                                                    "A group"
                                                }
                                                note="Hidden only here: the group keeps syncing as normal. Tap one to bring it back."
                                            />
                                        </div>
                                    ) : (
                                        <LayoutGroup>
                                            <AnimatePresence mode="popLayout">
                                                {viewMode === "grid" ? (
                                                    <StaggerContainer
                                                        className="fx-grid grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3"
                                                        key="grid"
                                                    >
                                                        <AnimatePresence mode="popLayout">
                                                            <SortableContext
                                                                items={filteredGroups.map(
                                                                    (g) => g.id
                                                                )}
                                                                strategy={rectSortingStrategy}
                                                            >
                                                                {filteredGroups.map((group) => (
                                                                    <SortableGroupWrapper
                                                                        id={group.id}
                                                                        key={group.id}
                                                                    >
                                                                        {(dragHandleProps) => (
                                                                            <StaggerItem>
                                                                                <GroupCard
                                                                                    dragHandleProps={
                                                                                        dragHandleProps
                                                                                    }
                                                                                    focusable={isTV}
                                                                                    group={group}
                                                                                    isSelected={selectedIds.has(
                                                                                        group.id
                                                                                    )}
                                                                                    limits={
                                                                                        limits[
                                                                                            group.id
                                                                                        ] || null
                                                                                    }
                                                                                    onClone={() =>
                                                                                        setCloneTarget(
                                                                                            group
                                                                                        )
                                                                                    }
                                                                                    onDelete={() =>
                                                                                        askDelete(
                                                                                            group,
                                                                                            findLinkTo(
                                                                                                `/groups/${group.id}`
                                                                                            )
                                                                                        )
                                                                                    }
                                                                                    onToggleSelect={(
                                                                                        e
                                                                                    ) =>
                                                                                        toggleSelect(
                                                                                            group.id,
                                                                                            e
                                                                                        )
                                                                                    }
                                                                                    onToggleStatus={(
                                                                                        groupId,
                                                                                        newStatus
                                                                                    ) => {
                                                                                        setGroups(
                                                                                            (
                                                                                                prev
                                                                                            ) =>
                                                                                                prev.map(
                                                                                                    (
                                                                                                        g
                                                                                                    ) =>
                                                                                                        g.id ===
                                                                                                        groupId
                                                                                                            ? {
                                                                                                                  ...g,
                                                                                                                  isActive:
                                                                                                                      newStatus,
                                                                                                              }
                                                                                                            : g
                                                                                                )
                                                                                        );
                                                                                    }}
                                                                                    syncingNow={syncingGroupIds.has(
                                                                                        group.id
                                                                                    )}
                                                                                />
                                                                            </StaggerItem>
                                                                        )}
                                                                    </SortableGroupWrapper>
                                                                ))}
                                                            </SortableContext>
                                                        </AnimatePresence>
                                                    </StaggerContainer>
                                                ) : (
                                                    <motion.div
                                                        animate={{ opacity: 1 }}
                                                        className="overflow-hidden overflow-x-auto rounded-2xl border border-default bg-surface"
                                                        exit={{ opacity: 0 }}
                                                        initial={{ opacity: 0 }}
                                                        key="list"
                                                        layout
                                                    >
                                                        <table className="w-full min-w-[500px]">
                                                            <thead>
                                                                <tr className="border-default border-b">
                                                                    <th
                                                                        aria-label="Reorder"
                                                                        className="w-8"
                                                                    />
                                                                    <th className="w-12 px-4 py-4 text-left">
                                                                        <button
                                                                            aria-label="Select all"
                                                                            aria-pressed={
                                                                                hasSelection &&
                                                                                selectedIds.size ===
                                                                                    filteredGroups.length
                                                                            }
                                                                            className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded border-2 transition-all ${
                                                                                hasSelection &&
                                                                                selectedIds.size ===
                                                                                    filteredGroups.length
                                                                                    ? "border-primary-solid bg-primary-solid"
                                                                                    : "border-default hover:border-primary"
                                                                            }`}
                                                                            onClick={() =>
                                                                                hasSelection &&
                                                                                selectedIds.size ===
                                                                                    filteredGroups.length
                                                                                    ? deselectAll()
                                                                                    : selectAll()
                                                                            }
                                                                            type="button"
                                                                        >
                                                                            {hasSelection &&
                                                                                selectedIds.size ===
                                                                                    filteredGroups.length && (
                                                                                    <CheckIcon className="h-3 w-3 text-white" />
                                                                                )}
                                                                        </button>
                                                                    </th>
                                                                    <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                        Group
                                                                    </th>
                                                                    <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                        Members
                                                                    </th>
                                                                    <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                        Addons
                                                                    </th>
                                                                    <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                        Actions
                                                                    </th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                <SortableContext
                                                                    items={filteredGroups.map(
                                                                        (g) => g.id
                                                                    )}
                                                                    strategy={
                                                                        verticalListSortingStrategy
                                                                    }
                                                                >
                                                                    <AnimatePresence mode="popLayout">
                                                                        {filteredGroups.map(
                                                                            (group) => (
                                                                                <SortableGroupRow
                                                                                    className={`cursor-pointer border-default border-b transition-colors ${
                                                                                        selectedIds.has(
                                                                                            group.id
                                                                                        )
                                                                                            ? "bg-primary-muted"
                                                                                            : "row-hover"
                                                                                    }`}
                                                                                    id={group.id}
                                                                                    key={group.id}
                                                                                    onClick={(e) =>
                                                                                        toggleSelect(
                                                                                            group.id,
                                                                                            e
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    <td className="px-4 py-4">
                                                                                        <div
                                                                                            className={`flex h-5 w-5 items-center justify-center rounded border-2 transition-all ${
                                                                                                selectedIds.has(
                                                                                                    group.id
                                                                                                )
                                                                                                    ? "border-primary-solid bg-primary-solid"
                                                                                                    : "border-default"
                                                                                            }`}
                                                                                        >
                                                                                            {selectedIds.has(
                                                                                                group.id
                                                                                            ) && (
                                                                                                <CheckIcon className="h-3 w-3 text-white" />
                                                                                            )}
                                                                                        </div>
                                                                                    </td>
                                                                                    <td className="px-6 py-4">
                                                                                        <TVLink
                                                                                            className="group flex items-center gap-3"
                                                                                            href={`/groups/${group.id}`}
                                                                                            onClick={(
                                                                                                e
                                                                                            ) =>
                                                                                                e.stopPropagation()
                                                                                            }
                                                                                        >
                                                                                            <Avatar
                                                                                                colorIndex={
                                                                                                    group.colorIndex ??
                                                                                                    0
                                                                                                }
                                                                                                name={
                                                                                                    group.name
                                                                                                }
                                                                                                size="md"
                                                                                                src={
                                                                                                    group.avatarUrl ||
                                                                                                    undefined
                                                                                                }
                                                                                            />
                                                                                            <div>
                                                                                                <p
                                                                                                    className="fx-name truncate font-medium text-default transition-colors group-hover:text-primary"
                                                                                                    style={{
                                                                                                        maxWidth:
                                                                                                            "200px",
                                                                                                    }}
                                                                                                >
                                                                                                    {
                                                                                                        group.name
                                                                                                    }
                                                                                                </p>
                                                                                                <p
                                                                                                    className="truncate text-muted text-sm"
                                                                                                    style={{
                                                                                                        maxWidth:
                                                                                                            "200px",
                                                                                                    }}
                                                                                                >
                                                                                                    {group.description ||
                                                                                                        "No description"}
                                                                                                </p>
                                                                                            </div>
                                                                                        </TVLink>
                                                                                    </td>
                                                                                    <td className="px-6 py-4 text-muted">
                                                                                        <span className="flex items-center gap-1.5">
                                                                                            <UsersIcon className="h-4 w-4 text-secondary" />
                                                                                            {
                                                                                                group.userCount
                                                                                            }{" "}
                                                                                            member
                                                                                            {group.userCount ===
                                                                                            1
                                                                                                ? ""
                                                                                                : "s"}
                                                                                        </span>
                                                                                    </td>
                                                                                    <td className="px-6 py-4 text-muted">
                                                                                        <span className="flex items-center gap-1.5">
                                                                                            <PuzzlePieceIcon className="h-4 w-4 text-secondary" />
                                                                                            {
                                                                                                group.addonCount
                                                                                            }{" "}
                                                                                            addon
                                                                                            {group.addonCount ===
                                                                                            1
                                                                                                ? ""
                                                                                                : "s"}
                                                                                        </span>
                                                                                    </td>
                                                                                    <td className="px-6 py-4">
                                                                                        {/* Limits before Sync, like the Users table. */}
                                                                                        <div className="flex items-center gap-2">
                                                                                            <LimitsButton
                                                                                                forGroup
                                                                                                id={
                                                                                                    group.id
                                                                                                }
                                                                                                name={
                                                                                                    group.name
                                                                                                }
                                                                                                summary={
                                                                                                    limits[
                                                                                                        group
                                                                                                            .id
                                                                                                    ] ||
                                                                                                    null
                                                                                                }
                                                                                            />
                                                                                            <Button
                                                                                                leftIcon={
                                                                                                    <ArrowPathIcon className="h-4 w-4" />
                                                                                                }
                                                                                                onClick={async (
                                                                                                    e
                                                                                                ) => {
                                                                                                    e.stopPropagation();
                                                                                                    try {
                                                                                                        await api.syncGroup(
                                                                                                            group.id
                                                                                                        );
                                                                                                        toast.success(
                                                                                                            `Synced ${group.name} successfully`
                                                                                                        );
                                                                                                    } catch (err) {
                                                                                                        toast.error(
                                                                                                            readErrorMessage(
                                                                                                                err,
                                                                                                                `Failed to sync ${group.name}`
                                                                                                            )
                                                                                                        );
                                                                                                    }
                                                                                                }}
                                                                                                size="sm"
                                                                                                variant="secondary"
                                                                                            >
                                                                                                Sync
                                                                                            </Button>
                                                                                        </div>
                                                                                    </td>
                                                                                </SortableGroupRow>
                                                                            )
                                                                        )}
                                                                    </AnimatePresence>
                                                                </SortableContext>
                                                            </tbody>
                                                        </table>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </LayoutGroup>
                                    )}

                                    {/* Empty state */}
                                    {filteredGroups.length === 0 && (
                                        <motion.div
                                            animate={{ opacity: 1, scale: 1 }}
                                            initial={{ opacity: 0, scale: 0.95 }}
                                        >
                                            <EmptyState
                                                action={
                                                    !searchQuery && (
                                                        <Button
                                                            onClick={() =>
                                                                setIsCreateModalOpen(true)
                                                            }
                                                            variant="primary"
                                                        >
                                                            Create Group
                                                        </Button>
                                                    )
                                                }
                                                icon={<UsersIcon className="h-7 w-7" />}
                                                line={
                                                    searchQuery
                                                        ? "Try adjusting your search"
                                                        : "Get started by creating your first group"
                                                }
                                                title="No groups found"
                                            />
                                        </motion.div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Floating Action Bar */}
            <AnimatePresence>
                {hasSelection && (
                    <motion.div
                        animate={{ opacity: 1, y: 0 }}
                        className="fixed bottom-8 left-1/2 z-50 -translate-x-1/2"
                        exit={{ opacity: 0, y: 100 }}
                        initial={{ opacity: 0, y: 100 }}
                    >
                        <div className="flex items-center gap-4 rounded-2xl border border-default bg-surface px-6 py-4 shadow-2xl backdrop-blur-xl">
                            <div className="flex items-center gap-2 border-default border-r pr-4">
                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-muted">
                                    <span className="font-bold text-primary text-sm">
                                        {selectedIds.size}
                                    </span>
                                </div>
                                <span className="text-muted text-sm">selected</span>
                            </div>

                            <div className="flex items-center gap-2">
                                <Button
                                    isLoading={isSyncing}
                                    leftIcon={
                                        <ArrowPathIcon
                                            className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
                                        />
                                    }
                                    onClick={handleSyncSelected}
                                    size="sm"
                                    variant="secondary"
                                >
                                    Sync
                                </Button>
                                <Button
                                    leftIcon={<TrashIcon className="h-4 w-4" />}
                                    onClick={() => setIsDeleteModalOpen(true)}
                                    size="sm"
                                    variant="danger"
                                >
                                    Delete
                                </Button>
                            </div>

                            <button
                                aria-label="Clear selection"
                                className="rounded-lg p-2 text-muted transition-colors hover:bg-surface-hover"
                                onClick={deselectAll}
                                type="button"
                            >
                                <XMarkIcon className="h-5 w-5" />
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {armed && (
                <ArmedFloat
                    anchor={armed.anchor}
                    armedLabel="Delete?"
                    onCancel={() => setArmed(null)}
                    onConfirm={() => {
                        const a = armed;
                        setArmed(null);
                        void deleteGroupNow(a.id, a.name);
                    }}
                />
            )}
            {syncAllPreviewOpen && (
                <SyncAllPreview
                    anchorRef={syncAllRef}
                    onClose={() => setSyncAllPreviewOpen(false)}
                    onSync={(ids) => {
                        setSyncAllPreviewOpen(false);
                        const run = new Set(ids);
                        // A group is synced when any of its people would change; one with nobody in it has nothing to send.
                        void runSyncAllGroups(
                            groupsDisplay
                                .filter(
                                    (g) =>
                                        g.isActive !== false && g.users.some((p) => run.has(p.id))
                                )
                                .map((g) => g.id)
                        );
                    }}
                    people={syncAllPeople()}
                />
            )}

            {/* Floating Add Button - Mobile Only */}
            <button
                aria-label="Add group"
                className="nav-item-hover-pill fixed right-4 bottom-4 z-50 flex h-14 w-14 items-center justify-center rounded-full border border-default bg-surface shadow-lg lg:hidden"
                onClick={() => setIsCreateModalOpen(true)}
                style={{
                    boxShadow:
                        "0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.1)",
                }}
                type="button"
            >
                <PlusIcon className="h-6 w-6" />
            </button>

            {/* Create Group Modal */}
            <CreateGroupModal
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
            />

            {/* Delete Confirmation Modal (bulk) */}
            <ConfirmModal
                confirmText={isDeleting ? "Deleting..." : "Delete Groups"}
                description={`Are you sure you want to delete ${selectedIds.size} group${selectedIds.size === 1 ? "" : "s"}? This will remove all member associations but won't delete the users themselves.`}
                isLoading={isDeleting}
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                onConfirm={handleDeleteSelected}
                title="Delete Groups"
                variant="danger"
            />

            {/* Delete Confirmation Modal (single) */}
            <ConfirmModal
                confirmText={isDeleting ? "Deleting..." : "Delete Group"}
                description={`Are you sure you want to delete "${deleteTarget?.name}"? This will remove all member associations but won't delete the users themselves.`}
                isLoading={isDeleting}
                isOpen={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDeleteSingle}
                title="Delete Group"
                variant="danger"
            />

            {/* Clone Group Modal */}
            {cloneTarget && (
                <CloneGroupModal
                    group={cloneTarget}
                    isOpen={!!cloneTarget}
                    onClose={() => setCloneTarget(null)}
                />
            )}
        </Wrapper>
    );
}

// Only itemProps (position/transform tracking, no listeners) goes on the
// outer wrapper - dragHandleProps is threaded into GroupCard as a prop,
// rendered there as a small dedicated grab handle. Same pattern as Addons'
// SortableAddonWrapper / Users' SortableUserWrapper.
function SortableGroupWrapper({
    id,
    children,
}: {
    id: string;
    children: (dragHandleProps: Record<string, unknown>) => React.ReactNode;
}) {
    const { dragHandleProps, itemProps } = useSortableDragState(id);
    return (
        <div className={itemProps.className} ref={itemProps.ref} style={itemProps.style}>
            {children(dragHandleProps)}
        </div>
    );
}

// List-view counterpart - renders its own dedicated handle cell. Same
// pattern as Addons' SortableAddonRow / Users' SortableUserRow.
function SortableGroupRow({
    id,
    onClick,
    className,
    children,
}: {
    id: string;
    onClick?: (e: React.MouseEvent) => void;
    className?: string;
    children: React.ReactNode;
}) {
    const { dragHandleProps, itemProps } = useSortableDragState(id);
    return (
        <motion.tr
            animate={{ opacity: 1 }}
            className={`${className || ""} ${itemProps.className}`}
            data-pick-id={id}
            exit={{ opacity: 0 }}
            initial={{ opacity: 0 }}
            onClick={onClick}
            ref={itemProps.ref as unknown as React.Ref<HTMLTableRowElement>}
            style={itemProps.style}
        >
            <td className="w-8 py-4 pl-4">
                <button
                    type="button"
                    {...dragHandleProps}
                    className="inline-flex cursor-grab rounded border-0 bg-transparent p-0 p-1 text-subtle hover:bg-surface-hover hover:text-default active:cursor-grabbing"
                    onClick={(event) => event.stopPropagation()}
                    title="Drag to reorder"
                >
                    <Bars3Icon className="h-4 w-4" />
                </button>
            </td>
            {children}
        </motion.tr>
    );
}

// Group Card Component - single click opens, long press/right-click shows menu
function GroupCard({
    group,
    isSelected,
    onToggleSelect,
    onDelete,
    onClone,
    onToggleStatus,
    focusable = false,
    dragHandleProps,
    syncingNow = false,
    limits = null,
}: {
    group: GroupDisplay;
    /** From the page's overview: whether the group sets a limit, for its Limits pill. */
    limits?: LimitsSummary | null;
    /** Its turn in a Sync All. */
    syncingNow?: boolean;
    isSelected: boolean;
    onToggleSelect: (e?: React.MouseEvent) => void;
    onDelete: () => void;
    onClone: () => void;
    onToggleStatus?: (groupId: string, newStatus: boolean) => void;
    /** TV mode: wraps the card in a D-pad-focusable container, Enter/OK opens
     *  the same detail page a click would. */
    focusable?: boolean;
    /** Dedicated grab handle (top-left), same pattern as Addons/Users. */
    dragHandleProps?: Record<string, unknown>;
}) {
    const { isOpen, position, handleContextMenu, close } = useContextMenu();
    const [showActions, setShowActions] = useState(false);

    // Single click opens detail page
    const handleClick = (_e: React.MouseEvent) => {
        if (showActions) {
            setShowActions(false);
            return;
        }
        window.location.href = `/groups/${group.id}`;
    };

    // Long-press → context menu on mobile - a plain JS timer, not the DOM
    // `contextmenu` event, since iOS Safari doesn't reliably synthesize that
    // from a touch-and-hold the way desktop browsers do from a real
    // right-click (see useLongPress's own comment).
    const longPress = useLongPress({
        onLongPress: (e, x, y) => {
            setShowActions(true);
            handleContextMenu(e, x, y);
        },
    });

    const [isSyncing, setIsSyncing] = useState(false);
    const syncGroup = async () => {
        if (isSyncing) {
            return;
        }
        setIsSyncing(true);
        try {
            await api.syncGroup(group.id);
            toast.success(`Synced ${group.name} successfully`);
        } catch (err) {
            toast.error(readErrorMessage(err, `Failed to sync ${group.name}`));
        } finally {
            setIsSyncing(false);
        }
    };
    const handleSync = async (e: React.MouseEvent) => {
        e.stopPropagation();
        close();
        await syncGroup();
    };

    const handleClone = async (e: React.MouseEvent) => {
        e.stopPropagation();
        close();
        onClone();
    };

    const handleDelete = (e: React.MouseEvent) => {
        e.stopPropagation();
        close();
        onDelete();
    };

    const cardElement = (
        <Card
            // Two rows: picture, name, Limits and switch on top; then the member
            // and addon counts with the sync status, and the select box at the end.
            className={`group tap-card cursor-pointer ${isSelected ? "ring-2 ring-primary" : ""}`}
            onClick={handleClick}
            onContextMenu={handleContextMenu}
            padding="md"
            variant="interactive"
            {...longPress}
        >
            <WorkLine on={isSyncing || syncingNow} />
            <div className="flex items-center gap-2.5">
                {dragHandleProps && (
                    <button
                        type="button"
                        {...dragHandleProps}
                        className="shrink-0 cursor-grab rounded-lg border-0 bg-transparent p-0 p-1.5 text-subtle hover:bg-surface-hover hover:text-default active:cursor-grabbing"
                        onClick={(e: React.MouseEvent) => e.stopPropagation()}
                        title="Drag to reorder"
                    >
                        <Bars3Icon className="h-4 w-4" />
                    </button>
                )}
                <Avatar
                    colorIndex={group.colorIndex ?? 0}
                    name={group.name}
                    size="md"
                    src={group.avatarUrl || undefined}
                />
                <Link
                    className="min-w-0 flex-1 break-words font-semibold text-default transition-colors hover:text-primary"
                    href={`/groups/${group.id}`}
                    onClick={(e) => e.stopPropagation()}
                >
                    {group.name}
                </Link>
                <div
                    className="flex shrink-0 items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                    role="none"
                >
                    <LimitsButton forGroup id={group.id} name={group.name} summary={limits} />
                    <ToggleSwitch
                        checked={group.isActive !== false}
                        onChange={async () => {
                            try {
                                // Derived from exactly what the switch is showing, so the
                                // click always does the opposite of what the user can see.
                                const newStatus = !(group.isActive !== false);
                                await api.toggleGroupStatus(group.id, newStatus);
                                toast.success(`Group ${newStatus ? "activated" : "deactivated"}`);
                                onToggleStatus?.(group.id, newStatus);
                            } catch (err) {
                                toast.error(
                                    readErrorMessage(err, `Failed to toggle ${group.name}`)
                                );
                            }
                        }}
                        title={`Activate ${group.name}`}
                    />
                </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 whitespace-nowrap text-muted text-sm">
                    <span className="flex items-center gap-1.5">
                        <UsersIcon className="h-4 w-4 text-secondary" />
                        {group.userCount} user{group.userCount === 1 ? "" : "s"}
                    </span>
                    <span className="flex items-center gap-1.5">
                        <PuzzlePieceIcon className="h-4 w-4 text-secondary" />
                        {group.addonCount} addon{group.addonCount === 1 ? "" : "s"}
                    </span>
                    <SyncBadge
                        groupId={group.id}
                        isSyncing={isSyncing}
                        onSync={syncGroup}
                        size="sm"
                    />
                </div>
                <div
                    className="inline-flex shrink-0 items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                    role="none"
                >
                    {group.userCount > 0 && group.addonCount > 0 && (
                        <button
                            className="card-sync-btn fx-press"
                            disabled={isSyncing}
                            onClick={handleSync}
                            type="button"
                        >
                            {isSyncing ? "Syncing" : "Sync"}
                        </button>
                    )}
                    <SelectionCheckbox
                        checked={isSelected}
                        onChange={onToggleSelect}
                        pickId={group.id}
                    />
                </div>
            </div>
        </Card>
    );

    return (
        <>
            {focusable ? (
                <TVFocusable
                    onEnterPress={() => {
                        window.location.href = `/groups/${group.id}`;
                    }}
                >
                    {cardElement}
                </TVFocusable>
            ) : (
                cardElement
            )}

            <ContextMenu isOpen={isOpen} onClose={close} position={position}>
                <Link
                    className="flex items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                    href={`/groups/${group.id}`}
                    onClick={(e) => {
                        e.stopPropagation();
                        close();
                    }}
                >
                    <EyeIcon className="h-4 w-4" />
                    View Details
                </Link>
                <button
                    className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                    onClick={handleSync}
                    type="button"
                >
                    <ArrowPathIcon className="h-4 w-4" />
                    Sync Group
                </button>
                <button
                    className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                    onClick={handleClone}
                    type="button"
                >
                    <DocumentDuplicateIcon className="h-4 w-4" />
                    Clone Group
                </button>
                <div className="my-1 border-default border-t" />
                <button
                    className="flex w-full items-center gap-2 px-3 py-2 text-error text-sm transition-colors hover:bg-error-muted"
                    onClick={handleDelete}
                    type="button"
                >
                    <TrashIcon className="h-4 w-4" />
                    Delete
                </button>
            </ContextMenu>
        </>
    );
}

// Create Group Modal - Premium styled
const GROUP_DRAFT = "group-new";

function CreateGroupModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const groupLabelId1 = useId();
    const fieldId1 = useId();
    const [isLoading, setIsLoading] = useState(false);
    // Windows rise above the keyboard: this window scrolls inside its own layer, so the layer is what gets cut to the room above it.
    const liftRef = useRef<HTMLDivElement>(null);
    useKeyboardLift(isOpen, liftRef, liftRef);
    const [name, setName] = useState("");
    // Pages and cards → Go to the field that needs fixing.
    const need = useFieldNeed<"name">();
    // Pages and cards → Back closes the open window.
    useBackCloses(isOpen, onClose);
    const [description, setDescription] = useState("");
    const [selectedColorIndex, setSelectedColorIndex] = useState(0);
    const [showSuccess, setShowSuccess] = useState(false);

    // Pages and cards → Half-filled windows come back.
    const [restored, setRestored] = useState(false);
    const draftsOn = useHelperOn("drafts");
    // Opening puts back what was typed last time; closing forgets that it did.
    const [wasOpen, setWasOpen] = useState(isOpen);
    if (wasOpen !== isOpen) {
        setWasOpen(isOpen);
        const d =
            isOpen && helperOn("drafts")
                ? readDraft<{ name: string; description: string; colorIndex: number }>(GROUP_DRAFT)
                : null;
        if (d) {
            setName(d.name || "");
            setDescription(d.description || "");
            setSelectedColorIndex(d.colorIndex || 0);
        }
        setRestored(!!d);
    }
    const groupDraft = useMemo(
        () => ({ colorIndex: selectedColorIndex, description, name }),
        [name, description, selectedColorIndex]
    );
    useDraftSaver(
        GROUP_DRAFT,
        isOpen && !showSuccess,
        groupDraft,
        (d) => !(d.name.trim() || d.description.trim()),
        draftsOn
    );
    const startOver = () => {
        dropDraft(GROUP_DRAFT);
        setRestored(false);
        setName("");
        setDescription("");
        setSelectedColorIndex(0);
    };

    // Reset state when modal closes
    useEffect(() => {
        if (!isOpen) {
            setTimeout(() => {
                setName("");
                setDescription("");
                setSelectedColorIndex(0);
                setShowSuccess(false);
            }, 300);
        }
    }, [isOpen]);

    const handleSubmit = async () => {
        if (!name.trim()) {
            if (!need.point("name", "Give the group a name")) {
                toast.error("Please enter a group name");
            }
            return;
        }

        setIsLoading(true);
        try {
            const newGroup = await api.createGroup({
                colorIndex: selectedColorIndex,
                description: description.trim() || undefined,
                name: name.trim(),
            });
            dropDraft(GROUP_DRAFT);
            setShowSuccess(true);
            setTimeout(() => {
                onClose();
                if (newGroup?.id) {
                    window.location.href = `/groups/${newGroup.id}`;
                } else {
                    window.location.reload();
                }
            }, 800);
        } catch (err) {
            toast.error(readErrorMessage(err, "Failed to create group"));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <Dialog className="relative z-50" onClose={onClose} open={isOpen}>
                    <motion.div
                        animate={{ opacity: 1 }}
                        className="fixed inset-0"
                        exit={{ opacity: 0 }}
                        initial={{ opacity: 0 }}
                        style={{
                            backdropFilter: "blur(8px)",
                            background:
                                "radial-gradient(ellipse at center, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.85) 100%)",
                        }}
                    />

                    <div
                        className="fixed inset-0 flex items-start justify-center overflow-y-auto p-4"
                        ref={liftRef}
                    >
                        <motion.div
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            className="my-auto flex w-full justify-center"
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            transition={{ damping: 25, stiffness: 300, type: "spring" }}
                        >
                            <DialogPanel
                                className="w-full overflow-hidden"
                                style={{
                                    background: "var(--color-surface)",
                                    border: "1px solid var(--color-surface-border)",
                                    borderRadius: "24px",
                                    boxShadow:
                                        "0 0 0 1px rgba(255,255,255,0.05), 0 40px 80px -20px rgba(0,0,0,0.5)",
                                    maxWidth: "512px",
                                }}
                            >
                                {/* Decorative header gradient */}
                                <div
                                    className="h-1.5 w-full"
                                    style={{
                                        background:
                                            "linear-gradient(90deg, var(--color-primary) 0%, color-mix(in srgb, var(--color-primary) 60%, var(--color-secondary)) 50%, var(--color-secondary) 100%)",
                                    }}
                                />

                                <div className="p-8">
                                    <AnimatePresence mode="wait">
                                        {showSuccess ? (
                                            <motion.div
                                                animate={{ opacity: 1, scale: 1 }}
                                                className="py-8 text-center"
                                                initial={{ opacity: 0, scale: 0.9 }}
                                                key="success"
                                            >
                                                <motion.div
                                                    animate={{ scale: 1 }}
                                                    className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full"
                                                    initial={{ scale: 0 }}
                                                    style={{
                                                        background:
                                                            "linear-gradient(135deg, var(--color-secondary) 0%, color-mix(in srgb, var(--color-secondary) 80%, var(--color-primary)) 100%)",
                                                        boxShadow:
                                                            "0 12px 40px -8px var(--color-secondary)",
                                                    }}
                                                    transition={{
                                                        damping: 10,
                                                        delay: 0.1,
                                                        type: "spring",
                                                    }}
                                                >
                                                    <CheckIcon className="h-10 w-10 text-white" />
                                                </motion.div>
                                                <h3
                                                    className="mb-2 font-bold text-2xl"
                                                    style={{ color: "var(--color-text)" }}
                                                >
                                                    Group Created!
                                                </h3>
                                                <p
                                                    className="text-sm"
                                                    style={{ color: "var(--color-text-muted)" }}
                                                >
                                                    {name} is ready to use
                                                </p>
                                            </motion.div>
                                        ) : (
                                            <motion.div
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: 20 }}
                                                initial={{ opacity: 0, x: -20 }}
                                                key="form"
                                            >
                                                {/* Header */}
                                                <div className="mb-8 text-center">
                                                    <motion.div
                                                        animate={{ scale: 1 }}
                                                        className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl"
                                                        initial={{ scale: 0 }}
                                                        style={{
                                                            background:
                                                                "linear-gradient(135deg, var(--color-primary) 0%, color-mix(in srgb, var(--color-primary) 70%, var(--color-secondary)) 100%)",
                                                            boxShadow:
                                                                "0 8px 32px -8px var(--color-primary)",
                                                        }}
                                                        transition={{ delay: 0.1, type: "spring" }}
                                                    >
                                                        <UsersIcon className="h-8 w-8 text-white" />
                                                    </motion.div>
                                                    <h2
                                                        className="mb-2 font-bold text-2xl"
                                                        style={{ color: "var(--color-text)" }}
                                                    >
                                                        Create New Group
                                                    </h2>
                                                    <p
                                                        className="text-sm"
                                                        style={{ color: "var(--color-text-muted)" }}
                                                    >
                                                        Organize users and manage shared addons
                                                    </p>
                                                </div>

                                                {restored && <DraftBar onStartOver={startOver} />}

                                                {/* Form */}
                                                <div className="space-y-5">
                                                    <div>
                                                        <label
                                                            className="mb-2 block font-medium text-sm"
                                                            htmlFor={`${fieldId1}-1`}
                                                            style={{
                                                                color: "var(--color-text-muted)",
                                                            }}
                                                        >
                                                            Group Name{" "}
                                                            <span
                                                                style={{
                                                                    color: "var(--color-error)",
                                                                }}
                                                            >
                                                                *
                                                            </span>
                                                        </label>
                                                        <input
                                                            className="w-full rounded-xl px-4 py-3.5 transition-all duration-200 focus:outline-none"
                                                            id={`${fieldId1}-1`}
                                                            onChange={(e) =>
                                                                setName(e.target.value)
                                                            }
                                                            placeholder="e.g., Family, Premium, Movies"
                                                            ref={need.bind("name")}
                                                            style={{
                                                                background: "var(--color-subtle)",
                                                                border: "1px solid var(--color-surface-border)",
                                                                color: "var(--color-text)",
                                                            }}
                                                            type="text"
                                                            value={name}
                                                        />
                                                        <FieldNeed at="name" need={need} />
                                                    </div>

                                                    <div>
                                                        <label
                                                            className="mb-2 block font-medium text-sm"
                                                            htmlFor={`${fieldId1}-2`}
                                                            style={{
                                                                color: "var(--color-text-muted)",
                                                            }}
                                                        >
                                                            Description
                                                        </label>
                                                        <input
                                                            className="w-full rounded-xl px-4 py-3.5 transition-all duration-200 focus:outline-none"
                                                            id={`${fieldId1}-2`}
                                                            onChange={(e) =>
                                                                setDescription(e.target.value)
                                                            }
                                                            placeholder="Brief description of this group"
                                                            style={{
                                                                background: "var(--color-subtle)",
                                                                border: "1px solid var(--color-surface-border)",
                                                                color: "var(--color-text)",
                                                            }}
                                                            type="text"
                                                            value={description}
                                                        />
                                                    </div>

                                                    <fieldset
                                                        aria-labelledby={`${groupLabelId1}-1`}
                                                        className="mx-0 min-w-0 border-0 p-0"
                                                    >
                                                        <p
                                                            className="mb-3 block font-medium text-sm"
                                                            id={`${groupLabelId1}-1`}
                                                            style={{
                                                                color: "var(--color-text-muted)",
                                                            }}
                                                        >
                                                            Group Color
                                                        </p>
                                                        <AvatarColorSwatches
                                                            onChange={setSelectedColorIndex}
                                                            value={selectedColorIndex}
                                                        />
                                                    </fieldset>
                                                </div>

                                                {/* Actions */}
                                                <div className="mt-8 flex gap-3">
                                                    <button
                                                        className="flex-1 rounded-xl py-3.5 font-medium text-sm transition-colors"
                                                        onClick={() => {
                                                            dropDraft(GROUP_DRAFT);
                                                            onClose();
                                                        }}
                                                        style={{
                                                            background: "var(--color-subtle)",
                                                            color: "var(--color-text)",
                                                        }}
                                                        type="button"
                                                    >
                                                        Cancel
                                                    </button>
                                                    <Button
                                                        className="flex-1"
                                                        data-save-window=""
                                                        isLoading={isLoading}
                                                        onClick={handleSubmit}
                                                        variant="primary"
                                                    >
                                                        Create Group
                                                    </Button>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </DialogPanel>
                        </motion.div>
                    </div>
                </Dialog>
            )}
        </AnimatePresence>
    );
}

// Clone Group Modal
function CloneGroupModal({
    isOpen,
    onClose,
    group,
}: {
    isOpen: boolean;
    onClose: () => void;
    group: GroupDisplay;
}) {
    const groupLabelId2 = useId();
    const fieldId2 = useId();
    const [isLoading, setIsLoading] = useState(false);
    // Windows rise above the keyboard: this window scrolls inside its own layer, so the layer is what gets cut to the room above it.
    const liftRef = useRef<HTMLDivElement>(null);
    useKeyboardLift(isOpen, liftRef, liftRef);
    const [name, setName] = useState(`${group.name} (Copy)`);
    // Pages and cards → Go to the field that needs fixing.
    const need = useFieldNeed<"name">();
    // Pages and cards → Back closes the open window.
    useBackCloses(isOpen, onClose);
    const [description, setDescription] = useState(group.description || "");
    const [selectedColorIndex, setSelectedColorIndex] = useState(0);
    const [includeUsers, setIncludeUsers] = useState(false);

    // Initialize from group
    useEffect(() => {
        if (isOpen && group) {
            setName(`${group.name} (Copy)`);
            setDescription(group.description || "");
            setSelectedColorIndex(group.colorIndex ?? 0);
        }
    }, [isOpen, group]);

    const handleSubmit = async () => {
        if (!name.trim()) {
            if (!need.point("name", "Give the group a name")) {
                toast.error("Please enter a group name");
            }
            return;
        }

        setIsLoading(true);
        try {
            const newGroup = await api.createGroup({
                colorIndex: selectedColorIndex,
                description: description.trim() || undefined,
                name: name.trim(),
            });

            if (includeUsers && group.users.length > 0) {
                for (const user of group.users) {
                    try {
                        await api.addUserToGroup(newGroup.id, user.id);
                    } catch (err) {
                        console.error("Failed to add user to cloned group:", err);
                    }
                }
            }

            toast.success("Group cloned successfully");
            onClose();
            window.location.reload();
        } catch (err) {
            toast.error(readErrorMessage(err, "Failed to clone group"));
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <Dialog className="relative z-50" onClose={onClose} open={isOpen}>
                    <motion.div
                        animate={{ opacity: 1 }}
                        className="fixed inset-0"
                        exit={{ opacity: 0 }}
                        initial={{ opacity: 0 }}
                        style={{
                            backdropFilter: "blur(8px)",
                            background:
                                "radial-gradient(ellipse at center, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.85) 100%)",
                        }}
                    />

                    <div
                        className="fixed inset-0 flex items-start justify-center overflow-y-auto p-4"
                        ref={liftRef}
                    >
                        <motion.div
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            className="my-auto flex w-full justify-center"
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            transition={{ damping: 25, stiffness: 300, type: "spring" }}
                        >
                            <DialogPanel
                                className="w-full overflow-hidden"
                                style={{
                                    background: "var(--color-surface)",
                                    border: "1px solid var(--color-surface-border)",
                                    borderRadius: "24px",
                                    boxShadow:
                                        "0 0 0 1px rgba(255,255,255,0.05), 0 40px 80px -20px rgba(0,0,0,0.5)",
                                    maxWidth: "512px",
                                }}
                            >
                                <div
                                    className="h-1.5 w-full"
                                    style={{
                                        background:
                                            "linear-gradient(90deg, var(--color-primary) 0%, color-mix(in srgb, var(--color-primary) 60%, var(--color-secondary)) 50%, var(--color-secondary) 100%)",
                                    }}
                                />

                                <div className="p-8">
                                    <div className="mb-8 text-center">
                                        <motion.div
                                            animate={{ scale: 1 }}
                                            className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl"
                                            initial={{ scale: 0 }}
                                            style={{
                                                background:
                                                    "linear-gradient(135deg, var(--color-primary) 0%, color-mix(in srgb, var(--color-primary) 70%, var(--color-secondary)) 100%)",
                                                boxShadow: "0 8px 32px -8px var(--color-primary)",
                                            }}
                                            transition={{ delay: 0.1, type: "spring" }}
                                        >
                                            <DocumentDuplicateIcon className="h-8 w-8 text-white" />
                                        </motion.div>
                                        <h2
                                            className="mb-2 font-bold text-2xl"
                                            style={{ color: "var(--color-text)" }}
                                        >
                                            Clone Group
                                        </h2>
                                        <p
                                            className="text-sm"
                                            style={{ color: "var(--color-text-muted)" }}
                                        >
                                            Create a copy of "{group.name}"
                                        </p>
                                    </div>

                                    <div className="space-y-5">
                                        <div>
                                            <label
                                                className="mb-2 block font-medium text-sm"
                                                htmlFor={`${fieldId2}-4`}
                                                style={{ color: "var(--color-text-muted)" }}
                                            >
                                                Group Name{" "}
                                                <span style={{ color: "var(--color-error)" }}>
                                                    *
                                                </span>
                                            </label>
                                            <input
                                                className="w-full rounded-xl px-4 py-3.5 transition-all duration-200 focus:outline-none"
                                                id={`${fieldId2}-4`}
                                                onChange={(e) => setName(e.target.value)}
                                                ref={need.bind("name")}
                                                style={{
                                                    background: "var(--color-subtle)",
                                                    border: "1px solid var(--color-surface-border)",
                                                    color: "var(--color-text)",
                                                }}
                                                type="text"
                                                value={name}
                                            />
                                            <FieldNeed at="name" need={need} />
                                        </div>

                                        <div>
                                            <label
                                                className="mb-2 block font-medium text-sm"
                                                htmlFor={`${fieldId2}-5`}
                                                style={{ color: "var(--color-text-muted)" }}
                                            >
                                                Description
                                            </label>
                                            <input
                                                className="w-full rounded-xl px-4 py-3.5 transition-all duration-200 focus:outline-none"
                                                id={`${fieldId2}-5`}
                                                onChange={(e) => setDescription(e.target.value)}
                                                style={{
                                                    background: "var(--color-subtle)",
                                                    border: "1px solid var(--color-surface-border)",
                                                    color: "var(--color-text)",
                                                }}
                                                type="text"
                                                value={description}
                                            />
                                        </div>

                                        <fieldset
                                            aria-labelledby={`${groupLabelId2}-2`}
                                            className="mx-0 min-w-0 border-0 p-0"
                                        >
                                            <p
                                                className="mb-3 block font-medium text-sm"
                                                id={`${groupLabelId2}-2`}
                                                style={{ color: "var(--color-text-muted)" }}
                                            >
                                                Group Color
                                            </p>
                                            <AvatarColorSwatches
                                                onChange={setSelectedColorIndex}
                                                value={selectedColorIndex}
                                            />
                                        </fieldset>

                                        <motion.button
                                            className={`flex w-full cursor-pointer items-center gap-3 rounded-xl p-4 transition-all ${includeUsers ? "opt-row-on" : "opt-row-off"}`}
                                            onClick={() => setIncludeUsers(!includeUsers)}
                                            type="button"
                                            whileHover={{ scale: 1.01 }}
                                            whileTap={{ scale: 0.99 }}
                                        >
                                            <div
                                                className={`flex h-5 w-5 items-center justify-center rounded-md transition-all ${includeUsers ? "opt-box-on" : "opt-box-off"}`}
                                            >
                                                {includeUsers && (
                                                    <CheckIcon className="h-3 w-3 text-white" />
                                                )}
                                            </div>
                                            <div className="text-left">
                                                <p
                                                    className="font-medium"
                                                    style={{ color: "var(--color-text)" }}
                                                >
                                                    Include Users
                                                </p>
                                                <p
                                                    className="text-sm"
                                                    style={{ color: "var(--color-text-muted)" }}
                                                >
                                                    Copy all {group.users.length} user
                                                    {group.users.length === 1 ? "" : "s"} to the new
                                                    group
                                                </p>
                                            </div>
                                        </motion.button>
                                    </div>

                                    <div className="mt-8 flex gap-3">
                                        <button
                                            className="flex-1 rounded-xl py-3.5 font-medium text-sm transition-colors"
                                            onClick={onClose}
                                            style={{
                                                background: "var(--color-subtle)",
                                                color: "var(--color-text)",
                                            }}
                                            type="button"
                                        >
                                            Cancel
                                        </button>
                                        <Button
                                            className="flex-1"
                                            isLoading={isLoading}
                                            onClick={handleSubmit}
                                            variant="primary"
                                        >
                                            Clone Group
                                        </Button>
                                    </div>
                                </div>
                            </DialogPanel>
                        </motion.div>
                    </div>
                </Dialog>
            )}
        </AnimatePresence>
    );
}
