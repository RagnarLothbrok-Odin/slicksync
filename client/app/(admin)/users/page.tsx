"use client";

import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AioHistoryPill } from "@/components/jellyfin/AioHistoryButton";
import { HouseholdsCard } from "@/components/jellyfin/HouseholdCard";
import { Header } from "@/components/layout/Header";
import {
    NEBULA_GLASS_CLASS,
    NebulaCompactStatCard,
    NebulaGlassStripe,
    NebulaPageHeading,
    nebulaGlassStyle,
} from "@/components/layout/NebulaTopbar";
import { StaggerContainer, StaggerItem } from "@/components/layout/PageContainer";
import { CreateUserModal } from "@/components/modals/CreateUserModal";
import { TVControlZone } from "@/components/tv/TVControlZone";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVPageProvider } from "@/components/tv/TVPageProvider";
import {
    Badge,
    Button,
    Card,
    ConfirmModal,
    ContextMenu,
    PageToolbar,
    SelectionCheckbox,
    StatusBadge,
    SyncBadge,
    ToggleSwitch,
    UserAvatar,
    useContextMenu,
} from "@/components/ui";
import { EmptyState, LoadError } from "@/components/ui/LoadState";
import { Freshness } from "@/components/ui/PlaybackFreshness";
import { toast } from "@/components/ui/Toast";
import { CatchUpButton } from "@/components/user/CatchUpButton";
import { LimitsButton } from "@/components/user/LimitsButton";
import { type ProfileOwner, ProfileOwnerPill } from "@/components/user/ProfileOwnerPill";
import { ProfilesCard } from "@/components/user/ProfilesCard";
import { SyncHistoryButton, syncHistoryAccount } from "@/components/user/SyncHistoryButton";
import { api, type Group, type LimitsSummary, type MetricsData, type User } from "@/lib/api";
import { readErrorMessage } from "@/lib/errors";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useLastKnown } from "@/lib/hooks/useLastKnown";
import { useLongPress } from "@/lib/hooks/useLongPress";
import { usePickToggle } from "@/lib/hooks/usePickToggle";
import { useLayoutMode } from "@/lib/layout-mode";
import {
    displayEmail,
    hasAddonList,
    providerBadgeVariant,
    providerLabel,
    providerTypeLabel,
} from "@/lib/providers";
import { useSyncTitle } from "@/lib/tabTitle";
import { useTheme } from "@/lib/theme";
import { useDefaultViewMode } from "@/lib/viewMode";

/** TV: Sync All's remote stop, where Back from the profiles cards goes. */
const USERS_SYNC_ALL_TV = "users-sync-all";

import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import {
    ArrowDownTrayIcon,
    ArrowPathIcon,
    Bars3Icon,
    CalendarDaysIcon,
    CheckIcon,
    ClockIcon,
    ExclamationTriangleIcon,
    EyeIcon,
    EyeSlashIcon,
    MinusIcon,
    PlusIcon,
    PuzzlePieceIcon,
    TrashIcon,
    UserGroupIcon,
    UsersIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { useVaultDrag } from "@/components/providers/VaultDragContext";
import { TVLink } from "@/components/tv/TVLink";
import { ArrangeBar, ArrangeButton, HiddenTray } from "@/components/ui/Arrange";
import { useSortableDragState } from "@/components/ui/DragSortable";
import { GroupPickPopup } from "@/components/ui/GroupPickPopup";
import { Highlight, HighlightQuery } from "@/components/ui/Highlight";
import { MembershipBulkPopup } from "@/components/ui/MembershipBulkPopup";
import { ResetSaved } from "@/components/ui/ResetSaved";
import { CardsSkeleton } from "@/components/ui/Skeleton";
import { SortPill } from "@/components/ui/SortPill";
import { SwipeActions } from "@/components/ui/SwipeActions";
import { type SyncAllPerson, SyncAllPreview } from "@/components/ui/SyncAllPreview";
import { showPersonDeletedWithUndo } from "@/components/ui/undoToast";
import { WorkLine } from "@/components/ui/WorkLine";
import { type PeekPerson, type PeekPlaying, PersonPeek } from "@/components/user/PersonPeek";
import { NO_GROUP_KEY, PeopleV2, type V2Group, type V2Person } from "@/components/v2/PeopleV2";
import { V2SelectButton } from "@/components/v2/V2Bits";
import {
    usePageArrangement,
    usePageDesign,
    usePinned,
    useSavedFilter,
    useSyncAllPreview,
} from "@/lib/arrange";
import { useArriveOnce, useWarmOnRest } from "@/lib/hooks/useListTouches";
import { useListRefresh } from "@/lib/listRefresh";
import { peopleInOrder, rememberPeopleOrder } from "@/lib/peopleOrder";
import { PEOPLE_SORTS, type PeopleSort, sortPeople } from "@/lib/peopleSort";
import { type PinnedItem, pinnedMove, pinnedStrategy, slotFill } from "@/lib/pinnedMove";
import { formatLastSync, formatRelativeTime } from "@/lib/relativeTime";

// User type for display
interface UserDisplay {
    addonCount: number;
    avatarUrl?: string | null;
    colorIndex?: number;
    /** Not seen watching for DORMANT_DAYS (or never, and added longer ago than that). */
    dormant: boolean;
    email?: string;
    groups: string[];
    id: string;
    jellyfinServer?: string | null;
    jellyfinServerKind?: "jellyfin" | "aiostreams" | "aiometadata";
    jellyfinServerLabel?: string;
    /** "2h ago", or 'Never' - see server/utils/lastSeen.js. */
    lastSeen: string;
    lastSync: string;
    name: string;
    /** Which Nuvio profile's addons this user manages; 1 is the primary. */
    nuvioProfileId?: number;
    /** On a separated profile: the main profile's person, whose profile it is. */
    profileOwner?: ProfileOwner | null;
    providerConnectionError?: string | null;
    providerType?: "stremio" | "nuvio" | "jellyfin";
    secondaryProviderType?: "stremio" | "nuvio" | "jellyfin" | null;
    status: "active" | "expired" | "pending";
    /** Set on a person made for a Stremio profile other than the main one. */
    stremioProfileId?: string | null;
    useGravatar?: boolean;
    watchTime: number;
}

// Same 30 days Metrics uses for "at risk".
const DORMANT_DAYS = 30;

function isDormant(lastActive?: string | null, createdAt?: string | null): boolean {
    const since = lastActive || createdAt;
    if (!since) {
        return false;
    }
    const t = new Date(since).getTime();
    return Number.isFinite(t) && Date.now() - t >= DORMANT_DAYS * 86_400_000;
}

function formatWatchTime(minutes: number): string {
    if (minutes < 60) {
        return `${minutes}m`;
    }
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours < 24) {
        return `${hours}h ${mins}m`;
    }
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return `${days}d ${remainingHours}h`;
}

export default function UsersPage() {
    const { layoutMode } = useLayoutMode();
    const isTV = useIsTV();
    const Wrapper = isTV ? TVPageProvider : Fragment;
    const { hideSensitive } = useTheme();
    // Private mode: emails someone chose to show, one row at a time.
    const [shownEmails, setShownEmails] = useState<Set<string>>(() => new Set());
    const [searchQuery, setSearchQuery] = useState("");
    // Kept between visits when "Keep each page's filter" is on (Themes).
    const [peopleFilter, setPeopleFilter] = useSavedFilter(
        "users",
        "all" as "all" | "dormant" | "watching" | "fix" | "off",
        ["all", "dormant", "watching", "fix", "off"]
    );
    const { design } = usePageDesign();
    const v2 = design === "v2" && !isTV;
    const { viewMode } = useDefaultViewMode();
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

    // Data state
    const [users, setUsers] = useState<User[]>([]);
    // Who has a daily limit, bedtime, age limit or pause - one read for every
    // Limits pill on the page (people, profiles and household users).
    const [limits, setLimits] = useState<Record<string, LimitsSummary>>({});
    const [groups, setGroups] = useState<Group[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);
    // Live nowPlaying feed, for the "Active" stat below - see its own comment
    // for why this is a separate fetch from users/groups.
    const [nowPlaying, setNowPlaying] = useState<MetricsData["nowPlaying"]>([]);
    useEffect(() => {
        if (!users.length) {
            return;
        }
        api.getLimitsOverview()
            .then(setLimits)
            .catch(() => undefined);
    }, [users.length]);

    // Multi-select state
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    // v2: tapping a card picks it instead of opening it.
    const [selectMode, setSelectMode] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isReconnectModalOpen, setIsReconnectModalOpen] = useState(false);
    const [reconnectUserId, setReconnectUserId] = useState<string | null>(null);
    const [reconnectUserName, setReconnectUserName] = useState<string>("");
    const [reconnectProvider, setReconnectProvider] = useState<string>("stremio");
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncingUserIds, setSyncingUserIds] = useState<Set<string>>(new Set());
    // Account Guard actions (see server/utils/accountGuard.js). Re-assert is a
    // normal sync - syncing records a fresh baseline, which IS the all-clear;
    // Accept adopts the outside change as the new baseline instead.
    const [guardBusyId, setGuardBusyId] = useState<string | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    // Single item delete state (for quick action menu)
    const [deleteTarget, setDeleteTarget] = useState<UserDisplay | null>(null);

    // Fetch users and groups
    // Instant navigation: show the last-known users/groups immediately while
    // the fetch below refreshes them - see useLastKnown's own comment.
    // When the list last came fresh from the server, for the quiet "Updated ..." line by the heading.
    const [usersAt, setUsersAt] = useState<number | null>(null);
    useLastKnown<User[]>("/users", (cached) => {
        setUsers(cached);
        setIsLoading(false);
    });
    useLastKnown<Group[]>("/groups", (cached) => setGroups(cached));

    useEffect(() => {
        const fetchData = async () => {
            setIsLoading(true);
            setError(null);
            try {
                const [usersData, groupsData] = await Promise.all([
                    api.getUsers(),
                    api.getGroups(),
                ]);
                setUsers(usersData);
                setUsersAt(Date.now());
                setGroups(groupsData);
            } catch (err) {
                setError(err as Error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchData();
    }, []);

    // Live nowPlaying, for the "Active" stat below - separate from the
    // users/groups fetch above so a metrics-endpoint hiccup can't block the
    // page's main data from loading. Period value doesn't matter (nowPlaying
    // is live, not period-filtered), 30d just matches what the rest of the
    // app already requests so responses share the server-side cache.
    useEffect(() => {
        api.getMetrics("30d")
            .then((data) => setNowPlaying(data.nowPlaying || []))
            .catch(() => undefined);
    }, []);

    // Transform users for display
    const usersDisplay = useMemo<UserDisplay[]>(() => {
        const groupMap = new Map(groups.map((g) => [g.id, g]));

        return users.map((user) => {
            // Get group names from groupIds or groups array (handle undefined)
            let userGroups: string[] = [];
            if (user.groups && Array.isArray(user.groups)) {
                // If groups is already an array of names
                userGroups = user.groups;
            } else if (user.groupIds && Array.isArray(user.groupIds)) {
                // Map groupIds to group names
                userGroups = user.groupIds
                    .map((id) => groupMap.get(id)?.name)
                    .filter(Boolean) as string[];
            } else if (user.groupId) {
                // Single groupId (legacy)
                const group = groupMap.get(user.groupId);
                if (group) {
                    userGroups = [group.name];
                }
            }

            // Determine status
            let status: "active" | "expired" | "pending" = "active";
            if (user.status) {
                status = user.status === "inactive" ? "expired" : user.status;
            } else if (user.expiresAt) {
                const expiresAt = new Date(user.expiresAt);
                if (expiresAt < new Date()) {
                    status = "expired";
                }
            } else if (user.isActive === false) {
                status = "expired";
            }
            // TODO: Determine pending status based on actual user state

            // Real value off the user's lastSyncedAt column. This used to be the
            // literal string 'Unknown', so the Last sync column showed 'Unknown' for
            // every user on every instance - the data was there, the API response
            // just wasn't carrying it.
            const lastSync = formatLastSync(user.lastSyncedAt);

            // Get username (prefer username over name)
            const userName = user.username || user.name || "Unnamed User";

            return {
                addonCount: user.stremioAddonsCount || user.addons || 0,
                avatarUrl: user.avatarUrl,
                colorIndex: user.colorIndex,
                dormant: isDormant(user.lastActive, user.createdAt),
                email: user.email,
                groups: userGroups,
                id: user.id,
                jellyfinServer: user.jellyfinServer,
                jellyfinServerKind: user.jellyfinServerKind,
                jellyfinServerLabel: user.jellyfinServerLabel,
                lastSeen: formatRelativeTime(user.lastActive) ?? "Never",
                lastSync,
                name: userName,
                nuvioProfileId: user.nuvioProfileId ?? 1,
                profileOwner: user.profileOwner || null,
                providerConnectionError: user.providerConnectionError || null,
                providerType: user.providerType || "stremio",
                secondaryProviderType: user.secondaryProviderType || null,
                status,
                stremioProfileId: user.stremioProfileId || null,
                useGravatar: user.useGravatar,
                watchTime: user.watchTime || 0, // Use watchTime from API
            };
        });
    }, [users, groups]);

    const dormantCount = usersDisplay.filter((u) => u.dormant).length;
    // v2's filters: who is watching, who needs a fix, who is switched off.
    const watchingIds = useMemo(() => new Set(nowPlaying.map((np) => np.user.id)), [nowPlaying]);
    const fixCount = usersDisplay.filter((u) => !!u.providerConnectionError).length;
    const offCount = usersDisplay.filter((u) => u.status === "expired").length;
    const matchesFilter = (user: UserDisplay) => {
        switch (peopleFilter) {
            case "dormant":
                return user.dormant;
            case "watching":
                return watchingIds.has(user.id);
            case "fix":
                return !!user.providerConnectionError;
            case "off":
                return user.status === "expired";
            default:
                return true;
        }
    };
    // The Sort pill: only what is shown changes, never the saved (arranged)
    // order in `users`. Not kept: the page opens on Your order each time.
    const [peopleSort, setPeopleSortState] = useState<PeopleSort>("order");
    const setPeopleSort = (key: string) => setPeopleSortState(key as PeopleSort);
    const sortFacts = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
    const filteredUsers = sortPeople(
        usersDisplay.filter(
            (user) =>
                matchesFilter(user) &&
                ((user.name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
                    (user.email || "").toLowerCase().includes(searchQuery.toLowerCase()))
        ),
        peopleSort,
        (u) => {
            const raw = sortFacts.get(u.id);
            return {
                createdAt: raw?.createdAt,
                expiresAt: raw?.expiresAt,
                lastActive: raw?.lastActive,
                name: u.name,
            };
        }
    );

    // Nebula's stat row - real counts from the same usersDisplay data the
    // grid/table already render, not a new fetch.
    // "Active" here is who's watching right now (live nowPlaying, deduped by
    // user id) - same fix as Dashboard/Activity/Metrics' "Active Users",
    // applied here per explicit request despite this stat previously meaning
    // account status (not expired) paired with the "Expired" stat next to it.
    // That account-status breakdown is deliberately NOT removed - "Expired"
    // stays as-is, and each user row's own status badge still shows it - only
    // this one stat's own meaning changed. The two no longer sum to Total
    // Users as a result (they measure different things now); that's expected.
    const activeCount = new Set(
        nowPlaying.filter((np) => !np.unknownDevice).map((np) => np.user.id)
    ).size;

    // v2: groups as sections the account can move, fold and hide, and people
    // it can hide (lib/arrange.tsx). Sections follow the Groups page's order;
    // anyone in no group gathers at the end.
    const v2Groups = useMemo<V2Group[]>(
        () =>
            groups.map((g) => ({
                addons: g.addons,
                avatarUrl: (g as { avatarUrl?: string | null }).avatarUrl,
                colorIndex: g.colorIndex,
                key: `g:${g.id}`,
                name: g.name,
            })),
        [groups]
    );
    const groupArrange = usePageArrangement(
        "users",
        useMemo(() => [...v2Groups.map((g) => g.key), NO_GROUP_KEY], [v2Groups])
    );
    const peopleArrangeOwn = usePageArrangement(
        "users-people",
        useMemo(() => users.map((u) => u.id), [users])
    );
    const peopleArrange = { ...peopleArrangeOwn, arranging: groupArrange.arranging };
    const peoplePins = usePinned("users");
    // The bar's Reset puts it all back: the groups, anyone hidden, any pins.
    const pageArrange = {
        ...groupArrange,
        isDefault:
            groupArrange.isDefault && peopleArrangeOwn.isDefault && peoplePins.pinned.length === 0,
        reset: () => {
            groupArrange.reset();
            peopleArrangeOwn.reset();
            peoplePins.reset();
        },
    };
    const v2People = useMemo<V2Person[]>(
        () =>
            filteredUsers.map((u) => ({
                addonCount: u.addonCount,
                appColor:
                    u.providerType === "nuvio"
                        ? "#8fb4f0"
                        : u.providerType === "jellyfin"
                          ? u.jellyfinServerKind && u.jellyfinServerKind !== "jellyfin"
                              ? "#b3aaff"
                              : "#7dd3fc"
                          : "#c4b5fd",
                appLabel: providerLabel(u),
                avatarUrl: u.avatarUrl,
                colorIndex: u.colorIndex,
                connectionError: u.providerConnectionError,
                email: u.email,
                groups: u.groups,
                hasAddons: hasAddonList(u),
                id: u.id,
                lastSeen: u.lastSeen,
                name: u.name,
                profileOwner: u.profileOwner || null,
                status: u.status,
                syncAccount: syncHistoryAccount(
                    u.providerType || "stremio",
                    u.secondaryProviderType
                ),
                useGravatar: u.useGravatar,
                watchTime: u.watchTime,
            })),
        [filteredUsers]
    );
    // Register this page's drag-end logic with the layout-level DndContext,
    // same shared mechanism Addons/Vault already use - only one page is ever
    // mounted at a time, so there's no cross-page collision despite the
    // "currently registered handler" being a single shared ref.
    // v2 groups people by their group: dropping someone on a person in another
    // group's section moves them to that group; within a group it reorders.
    const { registerDragEndHandler } = useVaultDrag();
    const v2GroupKeyOf = useCallback(
        (u: UserDisplay) => {
            const g = v2Groups.find((x) => x.name === u.groups[0]);
            return g ? g.key : NO_GROUP_KEY;
        },
        [v2Groups]
    );
    // A drag list's cards as lib/pinnedMove.ts sees them. v2 draws the pinned
    // people first in each group, so they move among themselves; Classic has no pins.
    const pinnedItems = useCallback(
        (keys: string[]): PinnedItem[] =>
            keys.map((key) => ({ key, pinned: v2 && peoplePins.pinned.includes(key) })),
        [v2, peoplePins.pinned]
    );
    const v2Strategy = useCallback(
        (keys: string[]) => pinnedStrategy(pinnedItems(keys)),
        [pinnedItems]
    );
    // Classic uses the same picture: on a phone its cards differ in height, and
    // dnd-kit's own strategies let them overlap, so a card was shown one place
    // and dropped in another.
    const classicStrategy = useMemo(
        () => pinnedStrategy(pinnedItems(filteredUsers.map((u) => u.id))),
        [pinnedItems, filteredUsers]
    );
    const setPinOrder = peoplePins.setOrder;
    useEffect(() => {
        const handleDragEnd = (event: DragEndEvent) => {
            const { active, over } = event;
            if (!over || active.id === over.id) {
                return;
            }
            const activeKey = String(active.id);
            const overKey = String(over.id);
            // Within one list: the cards land where they were shown while dragging.
            if (
                active.data.current?.sortable?.containerId ===
                over.data.current?.sortable?.containerId
            ) {
                // Sorted by the pill: the cards are not in the saved order, so a drop must not rewrite it.
                if (peopleSort !== "order") {
                    return;
                }
                const items = pinnedItems((active.data.current?.sortable?.items ?? []).map(String));
                const next = pinnedMove(items, activeKey, overKey);
                if (!next) {
                    return;
                }
                if (items.find((i) => i.key === activeKey)?.pinned) {
                    setPinOrder(next);
                    return;
                }
                // Anyone not in this list (a search, a filter, another group, someone
                // hidden, the pinned ones) keeps their own place in the saved order.
                const pinned = new Set(items.filter((i) => i.pinned).map((i) => i.key));
                const all = slotFill(
                    users.map((u) => u.id),
                    next.filter((k) => !pinned.has(k) && users.some((u) => u.id === k))
                );
                const rank = new Map(all.map((id, i) => [id, i]));
                setUsers((prev) =>
                    [...prev].sort(
                        (a, b) => (rank.get(a.id) ?? prev.length) - (rank.get(b.id) ?? prev.length)
                    )
                );
                api.reorderUsers(all).catch((err: unknown) => {
                    toast.error(
                        (err instanceof Error && err.message) || "Failed to save new order"
                    );
                });
                return;
            }
            // v2: a person dropped on someone in another group's section moves to that group.
            if (!v2) {
                return;
            }
            const mover = filteredUsers.find((u) => u.id === activeKey);
            const target = filteredUsers.find((u) => u.id === overKey);
            if (!(mover && target)) {
                return;
            }
            {
                const fromKey = v2GroupKeyOf(mover);
                const toKey = v2GroupKeyOf(target);
                if (fromKey !== toKey) {
                    const toGroup = v2Groups.find((g) => g.key === toKey);
                    const fromGroup = v2Groups.find((g) => g.key === fromKey);
                    void (async () => {
                        try {
                            if (toGroup) {
                                await api.addUserToGroup(toGroup.key.replace(/^g:/, ""), mover.id);
                            }
                            if (fromGroup) {
                                await api.removeUserFromGroup(
                                    fromGroup.key.replace(/^g:/, ""),
                                    mover.id
                                );
                            }
                            toast.success(`Moved ${mover.name} to ${toGroup?.name ?? "No group"}`);
                        } catch (err) {
                            toast.error(`Couldn’t move ${mover.name}`, {
                                line: err instanceof Error ? err.message : undefined,
                            });
                        } finally {
                            try {
                                const [u, g] = await Promise.all([api.getUsers(), api.getGroups()]);
                                setUsers(u);
                                setGroups(g);
                            } catch {
                                /* keep what is shown */
                            }
                        }
                    })();
                }
            }
        };
        return registerDragEndHandler(handleDragEnd);
    }, [
        pinnedItems,
        setPinOrder,
        users,
        filteredUsers,
        registerDragEndHandler,
        v2,
        v2Groups,
        v2GroupKeyOf,
        peopleSort,
    ]);

    const watchingTitles = useMemo(() => {
        const m = new Map<string, string>();
        for (const np of nowPlaying) {
            if (!m.has(np.user.id)) {
                m.set(np.user.id, np.item?.titlePending ? "" : np.item?.name || "");
            }
        }
        return m;
    }, [nowPlaying]);
    const v2Summary = (() => {
        const parts = [
            `${users.length} ${users.length === 1 ? "person" : "people"} in ${groups.length} group${groups.length === 1 ? "" : "s"}`,
        ];
        if (activeCount) {
            parts.push(`${activeCount} watching`);
        }
        if (fixCount) {
            parts.push(`${fixCount} need${fixCount === 1 ? "s" : ""} a fix`);
        }
        return parts.join(" · ");
    })();
    const expiredCount = usersDisplay.filter((u) => u.status === "expired").length;

    // One card, or with Shift a run of them (Pages and cards → Shift-click picks a range).
    const toggleSelect = usePickToggle(setSelectedIds);

    const selectAll = useCallback(() => {
        setSelectedIds(new Set(filteredUsers.map((u) => u.id)));
        setSelectMode(true);
    }, [filteredUsers]);

    const deselectAll = useCallback(() => {
        setSelectedIds(new Set());
    }, []);

    const refreshUsersQuietly = useCallback(async () => {
        try {
            setUsers(await api.getUsers());
            setUsersAt(Date.now());
        } catch {
            /* keep last known list */
        }
    }, []);

    // Pages and cards → Lists refresh when you come back: the people and groups again, quietly.
    useListRefresh(
        async () => {
            const [usersData, groupsData] = await Promise.all([api.getUsers(), api.getGroups()]);
            setUsers(usersData);
            setGroups(groupsData);
            setUsersAt(Date.now());
        },
        { busy: isLoading || selectMode || selectedIds.size > 0 }
    );

    // People signed in to an AIOStreams or AIOMetadata configuration, whose
    // household may have come along as profiles.
    const householdOwners = useMemo(
        () =>
            users.filter(
                (u) =>
                    u.providerType === "jellyfin" &&
                    (u.jellyfinServerKind === "aiostreams" ||
                        u.jellyfinServerKind === "aiometadata")
            ),
        [users]
    );

    // The Nuvio profiles and household cards under the list load their own
    // data. Fetched here first, alongside the list, so the whole page appears
    // at once instead of the cards popping in one after another; on a return
    // visit they start from what this browser last saw and nothing waits.
    const [extrasReady, setExtrasReady] = useState(false);

    // One entry per Nuvio login: everyone on it shares its email, and the
    // person on its lowest profile - normally the main one - stands for it.
    const nuvioLogins = useMemo(() => {
        const byLogin = new Map<string, User[]>();
        for (const u of users) {
            if (u.providerType !== "nuvio") {
                continue;
            }
            const key = (u.email || u.id).toLowerCase();
            const bucket = byLogin.get(key);
            if (bucket) {
                bucket.push(u);
            } else {
                byLogin.set(key, [u]);
            }
        }
        return [...byLogin.values()].map((people) => {
            const anchor = [...people].sort(
                (a, b) => (a.nuvioProfileId ?? 1) - (b.nuvioProfileId ?? 1)
            )[0];
            return { anchorId: anchor.id, label: `${anchor.username}'s login` };
        });
    }, [users]);

    // One entry per Stremio account with more than one profile: its main
    // profile's person stands for it. The count comes with the list, so an
    // account with only its main profile is never asked about.
    const stremioLogins = useMemo(
        () =>
            users
                .filter(
                    (u) =>
                        (u.providerType || "stremio") === "stremio" &&
                        !u.stremioProfileId &&
                        (u.stremioProfiles ?? 0) > 1
                )
                .map((u) => ({ anchorId: u.id, label: `${u.username}'s account` })),
        [users]
    );

    useEffect(() => {
        if (isLoading) {
            return;
        }
        const endpoints = [
            ...nuvioLogins.map((l) => `/users/${encodeURIComponent(l.anchorId)}/profiles`),
            ...stremioLogins.map((l) => `/users/${encodeURIComponent(l.anchorId)}/profiles`),
            ...householdOwners.map((o) => `/jellyfin/users/${encodeURIComponent(o.id)}/household`),
        ];
        if (endpoints.every((e) => api.peekGet(e) !== undefined)) {
            setExtrasReady(true);
            return;
        }
        let cancelled = false;
        Promise.allSettled([
            ...nuvioLogins.map((l) => api.getProfiles(l.anchorId)),
            ...stremioLogins.map((l) => api.getProfiles(l.anchorId)),
            ...householdOwners.map((o) => api.getHousehold(o.id)),
        ]).then(() => {
            if (!cancelled) {
                setExtrasReady(true);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [isLoading, nuvioLogins, stremioLogins, householdOwners]);

    // Cards arrive in order the first time the list shows; a resting mouse (or a
    // touch) on a card warms that person's page.
    const listBoxRef = useRef<HTMLDivElement>(null);
    useArriveOnce(listBoxRef, !isLoading && extrasReady && !error);
    const warmUser = useCallback((id: string) => api.prefetchUser(id), []);
    useWarmOnRest(listBoxRef, "/users/", warmUser);

    const handleGuardReassert = useCallback(
        async (id: string, name: string) => {
            setGuardBusyId(id);
            try {
                await api.syncUser(id);
                await refreshUsersQuietly();
                toast.success(`${name} re-synced`, {
                    line: "SlickSync’s setup is back on the account.",
                });
            } catch (err) {
                toast.error(err instanceof Error ? err.message : `Failed to sync ${name}`);
            } finally {
                setGuardBusyId(null);
            }
        },
        [refreshUsersQuietly]
    );

    const handleGuardAccept = useCallback(
        async (id: string, name: string) => {
            setGuardBusyId(id);
            try {
                await api.acceptGuardChange(id);
                await refreshUsersQuietly();
                toast.success(`Kept the outside change to ${name}'s account`);
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed to accept the change");
            } finally {
                setGuardBusyId(null);
            }
        },
        [refreshUsersQuietly]
    );

    const handleSyncSelected = useCallback(async () => {
        setIsSyncing(true);
        const ids = Array.from(selectedIds);
        let success = 0;

        for (const id of ids) {
            try {
                await api.syncUser(id);
                success++;
            } catch (err) {
                console.error("Failed to sync user:", err);
            }
        }

        setIsSyncing(false);
        if (success > 0) {
            toast.success(`Synced ${success} user${success === 1 ? "" : "s"} successfully`);
        }
        setSelectedIds(new Set());
        // Refresh users
        try {
            const usersData = await api.getUsers();
            setUsers(usersData);
        } catch (err) {
            console.error("Failed to refresh users:", err);
        }
    }, [selectedIds]);

    const handleDeleteSelected = useCallback(async () => {
        setIsDeleting(true);
        const ids = Array.from(selectedIds);
        let success = 0;

        for (const id of ids) {
            try {
                await api.deleteUser(id);
                success++;
            } catch (err) {
                console.error("Failed to delete user:", err);
            }
        }

        setIsDeleting(false);
        setIsDeleteModalOpen(false);
        if (success > 0) {
            toast.success(`Deleted ${success} user${success === 1 ? "" : "s"} successfully`);
            // Refresh users
            try {
                const usersData = await api.getUsers();
                setUsers(usersData);
            } catch (err) {
                console.error("Failed to refresh users:", err);
            }
        }
        setSelectedIds(new Set());
    }, [selectedIds]);

    // Add to group / Remove from group, for the people picked. One group each:
    // a person added to a group leaves the one they were in, and Undo puts them back.
    const groupBox = useRef<HTMLButtonElement>(null);
    const [groupPickOpen, setGroupPickOpen] = useState(false);
    const [groupBusy, setGroupBusy] = useState(false);
    const groupIdsOf = useCallback(
        (u: UserDisplay) => groups.filter((g) => u.groups.includes(g.name)).map((g) => g.id),
        [groups]
    );
    const reloadPeople = useCallback(async () => {
        try {
            const [u, g] = await Promise.all([api.getUsers(), api.getGroups()]);
            setUsers(u);
            setGroups(g);
        } catch {
            /* keep what is shown */
        }
    }, []);
    const putBack = useCallback(
        async (moves: Array<{ id: string; was: string[]; now: string[] }>) => {
            try {
                for (const m of moves) {
                    for (const g of m.was) {
                        if (!m.now.includes(g)) {
                            await api.addUserToGroup(g, m.id);
                        }
                    }
                    for (const g of m.now) {
                        if (!m.was.includes(g)) {
                            await api.removeUserFromGroup(g, m.id);
                        }
                    }
                }
                toast.success("Put back");
            } catch (err) {
                toast.error("Couldn’t put them back", {
                    line: err instanceof Error ? err.message : undefined,
                });
            }
            await reloadPeople();
        },
        [reloadPeople]
    );
    const groupMoveToast = useCallback(
        (text: string, moves: Array<{ id: string; was: string[]; now: string[] }>) => {
            toast.success(text, {
                actions: [
                    {
                        label: "Undo",
                        onClick: () => {
                            void putBack(moves);
                        },
                    },
                ],
                duration: 8000,
            });
        },
        [putBack]
    );
    const handleAddToGroup = useCallback(
        async (groupId: string) => {
            setGroupPickOpen(false);
            const target = groups.find((g) => g.id === groupId);
            if (!target) {
                return;
            }
            setGroupBusy(true);
            const moves: Array<{ id: string; was: string[]; now: string[] }> = [];
            try {
                for (const u of usersDisplay.filter((x) => selectedIds.has(x.id))) {
                    const was = groupIdsOf(u);
                    if (was.length === 1 && was[0] === groupId) {
                        continue;
                    }
                    await api.addUserToGroup(groupId, u.id);
                    for (const g of was) {
                        if (g !== groupId) {
                            await api.removeUserFromGroup(g, u.id);
                        }
                    }
                    moves.push({ id: u.id, now: [groupId], was });
                }
                if (moves.length === 0) {
                    toast.success(`They are already in ${target.name}`);
                } else {
                    groupMoveToast(
                        moves.length === 1
                            ? `${usersDisplay.find((x) => x.id === moves[0].id)?.name ?? "1 person"} moved to ${target.name}`
                            : `${moves.length} moved to ${target.name}`,
                        moves
                    );
                }
            } catch (err) {
                toast.error("Couldn’t move everyone", {
                    line: err instanceof Error ? err.message : undefined,
                });
            } finally {
                await reloadPeople();
                setGroupBusy(false);
            }
        },
        [groups, usersDisplay, selectedIds, groupIdsOf, groupMoveToast, reloadPeople]
    );
    const handleRemoveFromGroup = useCallback(async () => {
        setGroupBusy(true);
        const moves: Array<{ id: string; was: string[]; now: string[] }> = [];
        try {
            for (const u of usersDisplay.filter((x) => selectedIds.has(x.id))) {
                const was = groupIdsOf(u);
                if (was.length === 0) {
                    continue;
                }
                for (const g of was) {
                    await api.removeUserFromGroup(g, u.id);
                }
                moves.push({ id: u.id, now: [], was });
            }
            if (moves.length === 0) {
                toast.success("None of them are in a group");
            } else {
                groupMoveToast(
                    moves.length === 1
                        ? `${usersDisplay.find((x) => x.id === moves[0].id)?.name ?? "1 person"} taken out of their group`
                        : `${moves.length} taken out of their group`,
                    moves
                );
            }
        } catch (err) {
            toast.error("Couldn’t take everyone out", {
                line: err instanceof Error ? err.message : undefined,
            });
        } finally {
            await reloadPeople();
            setGroupBusy(false);
        }
    }, [usersDisplay, selectedIds, groupIdsOf, groupMoveToast, reloadPeople]);

    // Membership, for the people picked: the same end date Edit User Details
    // writes (expiresAt), one person at a time through the same route. Lifetime clears it.
    const membershipBox = useRef<HTMLButtonElement>(null);
    const [membershipOpen, setMembershipOpen] = useState(false);
    const [membershipBusy, setMembershipBusy] = useState(false);
    const handleSetMembership = useCallback(
        async (endsAt: Date | null) => {
            setMembershipOpen(false);
            setMembershipBusy(true);
            let done = 0;
            let failed = 0;
            try {
                for (const id of selectedIds) {
                    try {
                        await api.updateUser(id, {
                            expiresAt: endsAt ? endsAt.toISOString() : null,
                        });
                        done++;
                    } catch {
                        failed++;
                    }
                }
                const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
                if (failed === 0) {
                    toast.success(`Membership set for ${people(done)}`);
                } else if (done === 0) {
                    toast.error("Couldn’t set the membership");
                } else {
                    toast.error(`Membership set for ${people(done)}`, {
                        line: `${people(failed)} could not be changed`,
                    });
                }
            } finally {
                await reloadPeople();
                setMembershipBusy(false);
            }
        },
        [selectedIds, reloadPeople]
    );

    // Delete single user (from quick action menu)
    const handleDeleteSingle = useCallback(async () => {
        if (!deleteTarget) {
            return;
        }
        setIsDeleting(true);
        try {
            await api.deleteUser(deleteTarget.id);
            // Both designs say where they went, with Undo.
            void showPersonDeletedWithUndo(deleteTarget.name, () => {
                api.getUsers()
                    .then(setUsers)
                    .catch(() => undefined);
            });
            // Refresh users
            try {
                const usersData = await api.getUsers();
                setUsers(usersData);
            } catch (err) {
                console.error("Failed to refresh users:", err);
            }
        } catch (err) {
            toast.error(`Failed to delete ${deleteTarget.name}`);
            console.error("Failed to delete user:", err);
        } finally {
            setIsDeleting(false);
            setDeleteTarget(null);
        }
    }, [deleteTarget, v2]);

    const hasSelection = selectedIds.size > 0;

    // The same fix-the-sign-in flow from the Fix sign-in button and the
    // "Sign-in problem" pill, in both designs.
    const openReconnect = useCallback(
        (userId: string, userName: string) => {
            setReconnectUserId(userId);
            setReconnectUserName(userName);
            setReconnectProvider(users.find((u) => u.id === userId)?.providerType || "stremio");
            setIsReconnectModalOpen(true);
        },
        [users]
    );

    const handleSyncStart = useCallback((userId: string) => {
        setSyncingUserIds((prev) => {
            const newSet = new Set(prev);
            newSet.add(userId);
            return newSet;
        });
    }, []);

    const handleSyncEnd = useCallback((userId: string) => {
        setSyncingUserIds((prev) => {
            const nextSet = new Set(prev);
            nextSet.delete(userId);
            return nextSet;
        });
    }, []);

    // Peek at a person (components/user/PersonPeek): what its small card shows.
    const peekPeople = useMemo(
        () =>
            new Map<string, PeekPerson>(
                filteredUsers.map((u) => [
                    u.id,
                    {
                        app: providerLabel(u),
                        canSync: hasAddonList(u) && !u.providerConnectionError,
                        id: u.id,
                        lastSeen: u.lastSeen,
                        name: u.name || "",
                        watched: formatWatchTime(u.watchTime),
                    },
                ])
            ),
        [filteredUsers]
    );
    // Pages and cards → Next and previous person: pressing anywhere on the list
    // notes the order it shows its people in, for the arrows on a person's page.
    const notePeopleOrder = useCallback(
        (e: React.PointerEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>) => {
            if ("key" in e && e.key !== "Enter" && e.key !== " ") {
                return;
            }
            rememberPeopleOrder(
                peopleInOrder(e.currentTarget),
                Object.fromEntries(filteredUsers.map((u) => [u.id, u.name || ""]))
            );
        },
        [filteredUsers]
    );
    const peekPlaying = useMemo(() => {
        const m = new Map<string, PeekPlaying>();
        for (const np of nowPlaying) {
            if (m.has(np.user.id)) {
                continue;
            }
            const total =
                typeof np.totalDuration === "number" && np.totalDuration > 0
                    ? np.totalDuration
                    : null;
            const at = typeof np.lastPosition === "number" ? np.lastPosition : null;
            const ep =
                np.item?.season && np.item?.episode
                    ? `Season ${np.item.season}, Episode ${np.item.episode}`
                    : null;
            m.set(np.user.id, {
                art: np.item?.poster || null,
                line:
                    [ep, total && at != null ? `${Math.round(at / 60_000)} min in` : null]
                        .filter(Boolean)
                        .join(" · ") || null,
                progress: total && at != null ? Math.min(100, (at / total) * 100) : null,
                title: np.item?.titlePending ? "" : np.item?.name || "",
            });
        }
        return m;
    }, [nowPlaying]);
    const peekSync = useCallback(
        async (id: string) => {
            const who = users.find((u) => u.id === id);
            handleSyncStart(id);
            try {
                await api.syncUser(id);
                toast.success(`Synced ${who?.name || "them"}`);
            } catch (err) {
                toast.error(`Couldn’t sync ${who?.name || "them"}`, {
                    line: err instanceof Error ? err.message : undefined,
                });
            } finally {
                handleSyncEnd(id);
            }
        },
        [users, handleSyncStart, handleSyncEnd]
    );
    // Sync All counts as it goes, and only the person whose turn it is says
    // Syncing - their dot rings as it lands (the Sync result effect).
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
    const runSyncAll = async (userIds: string[]) => {
        setIsSyncing(true);
        try {
            let success = 0;
            let done = 0;
            for (const id of userIds) {
                setSyncAllAt({ done, total: userIds.length, worked: success });
                setSyncingUserIds(new Set([id]));
                try {
                    await api.syncUser(id);
                    success++;
                } catch (err) {
                    console.error("Failed to sync user:", err);
                }
                // Remove from syncing set as each completes - this triggers the badge to refetch status
                setSyncingUserIds((prev) => {
                    const nextSet = new Set(prev);
                    nextSet.delete(id);
                    return nextSet;
                });
                done++;
            }
            // The final count, so the tab can say how it went.
            if (userIds.length) {
                setSyncAllAt({ done, total: userIds.length, worked: success });
            }
            if (success > 0) {
                toast.success(`Synced ${success} user${success === 1 ? "" : "s"} successfully`);
            }
            const usersData = await api.getUsers();
            setUsers(usersData);
        } catch (err) {
            toast.error(readErrorMessage(err, "Failed to sync all users"));
        } finally {
            setIsSyncing(false);
            setSyncAllAt(null);
            setSyncingUserIds(new Set());
        }
    };

    // With "Preview before Sync All" on, the button first asks what would change.
    const handleSyncAll = () => {
        if (!isTV && syncAllPreview.on && users.length > 0) {
            setSyncAllPreviewOpen((open) => !open);
            return;
        }
        void runSyncAll(users.map((u) => u.id));
    };

    const syncAllButtonInner = (
        <Button
            className={syncAllAt ? "sync-all-run" : undefined}
            disabled={isSyncing}
            leftIcon={<ArrowPathIcon className={`h-5 w-5 ${isSyncing ? "animate-spin" : ""}`} />}
            onClick={handleSyncAll}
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
    const syncAllButton = isTV ? (
        <TVFocusable focusKey={USERS_SYNC_ALL_TV} onEnterPress={handleSyncAll}>
            {syncAllButtonInner}
        </TVFocusable>
    ) : v2 ? (
        <div className="flex items-center gap-2">
            <V2SelectButton
                on={selectMode}
                onToggle={() => {
                    if (selectMode) {
                        setSelectedIds(new Set());
                    }
                    setSelectMode(!selectMode);
                }}
            />
            <ArrangeButton arrange={groupArrange} />
            {syncAllButtonInner}
        </div>
    ) : (
        syncAllButtonInner
    );
    const subtitle = isLoading
        ? "Loading..."
        : v2
          ? v2Summary
          : `${users.length} total user${users.length === 1 ? "" : "s"}`;

    return (
        <Wrapper>
            <Head>
                <title>SlickSync - Users</title>
            </Head>
            {layoutMode !== "nebula" && (
                <Header
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <Freshness at={usersAt} />
                            {syncAllButton}
                        </div>
                    }
                    subtitle={subtitle}
                    title="Users"
                />
            )}

            {/* Nebula: same 72rem centered column as Dashboard/Activity (inline
          style, not a max-w-* class - see PageContainer.tsx for why), with
          the stat row + toolbar + grid/list all inside one glass panel.
          Current has no such enclosing panel at all - each card just floats
          on the page background - so this is a real structural addition,
          not a recolor. UserCard itself is completely unchanged either way. */}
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
                            actions={
                                <div className="flex flex-wrap items-center gap-2">
                                    <Freshness at={usersAt} />
                                    {syncAllButton}
                                </div>
                            }
                            subtitle={subtitle}
                            title="Users"
                        />
                    )}
                    {layoutMode === "nebula" && !v2 && (
                        <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-4">
                            <NebulaCompactStatCard
                                colorIndex={0}
                                icon={<UsersIcon className="h-4 w-4 md:h-6 md:w-6" />}
                                label="Total Users"
                                value={isLoading ? "..." : users.length}
                            />
                            <NebulaCompactStatCard
                                colorIndex={1}
                                icon={<CheckIcon className="h-4 w-4 md:h-6 md:w-6" />}
                                label="Watching now"
                                value={isLoading ? "..." : activeCount}
                            />
                            <NebulaCompactStatCard
                                colorIndex={0}
                                icon={<XMarkIcon className="h-4 w-4 md:h-6 md:w-6" />}
                                label="Expired"
                                value={isLoading ? "..." : expiredCount}
                            />
                        </div>
                    )}
                    {/* Account Guard: a provider account was changed outside SlickSync.
          One banner per affected user, gone the moment it's re-asserted or
          accepted - it lives up here, not inside a detail page, because the
          entire point of the guard is being impossible to miss. */}
                    {users
                        .filter((u) => u.guardExternal)
                        .map((u) => {
                            const ext = u.guardExternal;
                            if (!ext) {
                                return null;
                            }
                            const name = u.username || "User";
                            const bits: string[] = [];
                            if (ext.added.length) {
                                bits.push(
                                    `${ext.added.length} addon${ext.added.length === 1 ? "" : "s"} added`
                                );
                            }
                            if (ext.removed.length) {
                                bits.push(`${ext.removed.length} removed`);
                            }
                            const names = [...ext.added, ...ext.removed]
                                .map((a) => a.name)
                                .filter(Boolean)
                                .slice(0, 3);
                            const total = ext.added.length + ext.removed.length;
                            return (
                                <div
                                    className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3"
                                    key={`guard-${u.id}`}
                                    style={{
                                        background:
                                            "color-mix(in srgb, var(--color-warning) 10%, transparent)",
                                        borderColor:
                                            "color-mix(in srgb, var(--color-warning) 45%, transparent)",
                                    }}
                                >
                                    <ExclamationTriangleIcon className="h-5 w-5 shrink-0 text-warning" />
                                    <div className="min-w-0 flex-1">
                                        <p className="font-medium text-default text-sm">
                                            {name}&apos;s{" "}
                                            {ext.provider === "nuvio" ? "Nuvio" : "Stremio"} account
                                            was changed outside SlickSync
                                        </p>
                                        <p className="mt-0.5 text-muted text-xs">
                                            {bits.join(", ") || "The addon set changed"}
                                            {names.length
                                                ? ` (${names.join(", ")}${total > 3 ? ", ..." : ""})`
                                                : ""}{" "}
                                            - most likely another logged-in session. Re-assert to
                                            put SlickSync&apos;s setup back, or accept it as the new
                                            normal.
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                        <Button
                                            isLoading={guardBusyId === u.id}
                                            onClick={() => handleGuardReassert(u.id, name)}
                                            size="sm"
                                            variant="primary"
                                        >
                                            Re-assert
                                        </Button>
                                        <Button
                                            disabled={guardBusyId === u.id}
                                            onClick={() => handleGuardAccept(u.id, name)}
                                            size="sm"
                                            variant="ghost"
                                        >
                                            Accept change
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    {v2 && <ArrangeBar arrange={pageArrange} />}
                    <div
                        className={
                            layoutMode === "nebula" && !v2 ? `${NEBULA_GLASS_CLASS} p-5` : ""
                        }
                        style={layoutMode === "nebula" && !v2 ? nebulaGlassStyle : undefined}
                    >
                        {layoutMode === "nebula" && !v2 && <NebulaGlassStripe />}
                        {/* Filters and controls */}
                        <PageToolbar
                            filterTabs={
                                v2
                                    ? {
                                          activeKey: peopleFilter,
                                          layoutId: "users-people-filter",
                                          onChange: (key) =>
                                              setPeopleFilter(key as typeof peopleFilter),
                                          options: [
                                              {
                                                  count: usersDisplay.length,
                                                  key: "all",
                                                  label: "Everyone",
                                              },
                                              {
                                                  count: activeCount,
                                                  key: "watching",
                                                  label: "Watching",
                                              },
                                              { count: fixCount, key: "fix", label: "Needs a fix" },
                                              { count: offCount, key: "off", label: "Off" },
                                              {
                                                  count: dormantCount,
                                                  key: "dormant",
                                                  label: "Dormant",
                                              },
                                          ],
                                      }
                                    : {
                                          activeKey: peopleFilter,
                                          layoutId: "users-people-filter",
                                          onChange: (key) =>
                                              setPeopleFilter(
                                                  key === "dormant" ? "dormant" : "all"
                                              ),
                                          options: [
                                              { key: "all", label: "All" },
                                              {
                                                  count: dormantCount,
                                                  key: "dormant",
                                                  label: "Dormant",
                                              },
                                          ],
                                          visible: peopleFilter === "dormant" || dormantCount > 0,
                                      }
                            }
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
                                const add = isTV ? (
                                    <TVFocusable onEnterPress={() => setIsCreateModalOpen(true)}>
                                        {btn}
                                    </TVFocusable>
                                ) : (
                                    btn
                                );
                                return (
                                    <div className="flex items-center gap-2">
                                        <SortPill
                                            onChange={setPeopleSort}
                                            options={PEOPLE_SORTS}
                                            phone="icon"
                                            tv={isTV}
                                            value={peopleSort}
                                        />
                                        {add}
                                    </div>
                                );
                            })()}
                            rightActions={
                                <ResetSaved
                                    atDefault={peopleFilter === "all"}
                                    ids={["users"]}
                                    onReset={() => setPeopleFilter("all")}
                                />
                            }
                            searchConfig={{
                                onChange: (value) => setSearchQuery(value),
                                placeholder: "Search users...",
                                recentKey: "users",
                                value: searchQuery,
                            }}
                            selectionConfig={{
                                onDeselectAll: deselectAll,
                                onSelectAll: selectAll,
                                selectedCount: selectedIds.size,
                                totalCount: filteredUsers.length,
                            }}
                        />

                        <div ref={listBoxRef}>
                            <HighlightQuery q={searchQuery}>
                                {/* Loading state: grey outlines shaped like the cards that are coming. */}
                                {isLoading || !extrasReady ? (
                                    <CardsSkeleton
                                        kind="people"
                                        label="Loading users"
                                        v2={v2}
                                        view={viewMode === "list" ? "list" : "grid"}
                                    />
                                ) : error ? (
                                    <LoadError error={error} what="your users" />
                                ) : (
                                    <div
                                        className="contents"
                                        data-people-list=""
                                        onKeyDownCapture={notePeopleOrder}
                                        onPointerDownCapture={notePeopleOrder}
                                    >
                                        {/* Users grid/list - v2 groups people by their group instead. */}
                                        <PersonPeek
                                            onSync={peekSync}
                                            people={peekPeople}
                                            playing={peekPlaying}
                                        />
                                        {v2 ? (
                                            <>
                                                <PeopleV2
                                                    arrange={groupArrange}
                                                    groups={v2Groups}
                                                    onDelete={(p) => {
                                                        const u = usersDisplay.find(
                                                            (x) => x.id === p.id
                                                        );
                                                        if (u) {
                                                            setDeleteTarget(u);
                                                        }
                                                    }}
                                                    onFix={(p) => openReconnect(p.id, p.name)}
                                                    onImportAddons={async (p) => {
                                                        toast.success(
                                                            `Importing addons from ${p.name}...`
                                                        );
                                                        try {
                                                            const result =
                                                                await api.importUserAddons(p.id);
                                                            toast.success(
                                                                result.message ||
                                                                    `Successfully imported ${result.importedCount} addon${result.importedCount === 1 ? "" : "s"}`
                                                            );
                                                        } catch (err) {
                                                            toast.error(
                                                                err instanceof Error && err.message
                                                                    ? err.message
                                                                    : `Failed to import addons from ${p.name}`
                                                            );
                                                        }
                                                    }}
                                                    onReloadAddons={async (p) => {
                                                        try {
                                                            const res =
                                                                await api.getUserStremioAddons(
                                                                    p.id
                                                                );
                                                            toast.success(
                                                                `Reloaded ${p.name}’s addons`,
                                                                {
                                                                    line: `${res.length} on their account.`,
                                                                }
                                                            );
                                                            refreshUsersQuietly();
                                                        } catch (err) {
                                                            toast.error(
                                                                `Couldn’t reload ${p.name}’s addons`,
                                                                {
                                                                    line:
                                                                        err instanceof Error
                                                                            ? err.message
                                                                            : undefined,
                                                                }
                                                            );
                                                        }
                                                    }}
                                                    onSync={async (p) => {
                                                        handleSyncStart(p.id);
                                                        try {
                                                            await api.syncUser(p.id);
                                                            toast.success(`Synced ${p.name}`);
                                                        } catch (err) {
                                                            toast.error(`Couldn’t sync ${p.name}`, {
                                                                line:
                                                                    err instanceof Error
                                                                        ? err.message
                                                                        : undefined,
                                                            });
                                                        } finally {
                                                            handleSyncEnd(p.id);
                                                        }
                                                    }}
                                                    onToggleActive={async (p) => {
                                                        const on = p.status === "expired";
                                                        try {
                                                            await api.toggleUserStatus(p.id, on);
                                                            toast.success(
                                                                `${p.name} switched ${on ? "on" : "off"}`
                                                            );
                                                            setUsers((prev) =>
                                                                prev.map((u) =>
                                                                    u.id === p.id
                                                                        ? {
                                                                              ...u,
                                                                              status: on
                                                                                  ? "active"
                                                                                  : "inactive",
                                                                          }
                                                                        : u
                                                                )
                                                            );
                                                        } catch (err) {
                                                            toast.error(
                                                                err instanceof Error && err.message
                                                                    ? err.message
                                                                    : `Couldn’t switch ${p.name} ${on ? "on" : "off"}`
                                                            );
                                                        }
                                                    }}
                                                    onToggleSelect={toggleSelect}
                                                    people={v2People}
                                                    peopleArrange={peopleArrange}
                                                    pins={peoplePins}
                                                    selectedIds={selectedIds}
                                                    selecting={selectMode}
                                                    strategyFor={v2Strategy}
                                                    syncing={syncingUserIds}
                                                    view={viewMode === "list" ? "list" : "grid"}
                                                    watching={watchingTitles}
                                                />
                                                <HiddenTray
                                                    arrange={groupArrange}
                                                    extra={peopleArrange.hidden.map((id) => ({
                                                        id: `p:${id}`,
                                                        label:
                                                            usersDisplay.find((u) => u.id === id)
                                                                ?.name ?? "Someone",
                                                        show: () => peopleArrange.show(id),
                                                    }))}
                                                    labelOf={(key) =>
                                                        `${v2Groups.find((g) => g.key === key)?.name ?? "No group"} (group)`
                                                    }
                                                    note="Hidden only here: they keep syncing and watching as normal. Tap one to bring it back."
                                                />
                                            </>
                                        ) : (
                                            <LayoutGroup>
                                                <AnimatePresence mode="popLayout">
                                                    {viewMode === "grid" ? (
                                                        <StaggerContainer
                                                            className="user-card-grid"
                                                            key="grid"
                                                        >
                                                            <AnimatePresence mode="popLayout">
                                                                <SortableContext
                                                                    items={filteredUsers.map(
                                                                        (u) => u.id
                                                                    )}
                                                                    strategy={classicStrategy}
                                                                >
                                                                    {filteredUsers.map((user) => (
                                                                        <SortableUserWrapper
                                                                            id={user.id}
                                                                            key={user.id}
                                                                        >
                                                                            {(dragHandleProps) => (
                                                                                <StaggerItem>
                                                                                    <UserCard
                                                                                        dragHandleProps={
                                                                                            dragHandleProps
                                                                                        }
                                                                                        focusable={
                                                                                            isTV
                                                                                        }
                                                                                        isSelected={selectedIds.has(
                                                                                            user.id
                                                                                        )}
                                                                                        limits={
                                                                                            limits[
                                                                                                user
                                                                                                    .id
                                                                                            ] ||
                                                                                            null
                                                                                        }
                                                                                        onDelete={() =>
                                                                                            setDeleteTarget(
                                                                                                user
                                                                                            )
                                                                                        }
                                                                                        onReconnect={
                                                                                            openReconnect
                                                                                        }
                                                                                        onSyncEnd={
                                                                                            handleSyncEnd
                                                                                        }
                                                                                        onSyncStart={
                                                                                            handleSyncStart
                                                                                        }
                                                                                        onToggleSelect={(
                                                                                            e
                                                                                        ) =>
                                                                                            toggleSelect(
                                                                                                user.id,
                                                                                                e
                                                                                            )
                                                                                        }
                                                                                        onToggleStatus={(
                                                                                            userId,
                                                                                            newStatus
                                                                                        ) => {
                                                                                            setUsers(
                                                                                                (
                                                                                                    prev
                                                                                                ) =>
                                                                                                    prev.map(
                                                                                                        (
                                                                                                            u
                                                                                                        ) =>
                                                                                                            u.id ===
                                                                                                            userId
                                                                                                                ? {
                                                                                                                      ...u,
                                                                                                                      status: newStatus
                                                                                                                          ? "active"
                                                                                                                          : "inactive",
                                                                                                                  }
                                                                                                                : u
                                                                                                    )
                                                                                            );
                                                                                        }}
                                                                                        syncingUserIds={
                                                                                            syncingUserIds
                                                                                        }
                                                                                        user={user}
                                                                                    />
                                                                                </StaggerItem>
                                                                            )}
                                                                        </SortableUserWrapper>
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
                                                            <table className="w-full min-w-[600px]">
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
                                                                                        filteredUsers.length
                                                                                }
                                                                                className={`flex h-5 w-5 cursor-pointer items-center justify-center rounded border-2 transition-all ${
                                                                                    hasSelection &&
                                                                                    selectedIds.size ===
                                                                                        filteredUsers.length
                                                                                        ? "border-primary-solid bg-primary-solid"
                                                                                        : "border-default hover:border-primary"
                                                                                }`}
                                                                                onClick={() =>
                                                                                    hasSelection &&
                                                                                    selectedIds.size ===
                                                                                        filteredUsers.length
                                                                                        ? deselectAll()
                                                                                        : selectAll()
                                                                                }
                                                                                type="button"
                                                                            >
                                                                                {hasSelection &&
                                                                                    selectedIds.size ===
                                                                                        filteredUsers.length && (
                                                                                        <CheckIcon className="h-3 w-3 text-white" />
                                                                                    )}
                                                                            </button>
                                                                        </th>
                                                                        <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                            User
                                                                        </th>
                                                                        <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                            Status
                                                                        </th>
                                                                        <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                            Watch Time
                                                                        </th>
                                                                        <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                            Last Seen
                                                                        </th>
                                                                        <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                            Groups
                                                                        </th>
                                                                        <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                            Last Sync
                                                                        </th>
                                                                        <th className="px-6 py-4 text-left font-medium text-muted text-sm">
                                                                            Actions
                                                                        </th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody>
                                                                    <SortableContext
                                                                        items={filteredUsers.map(
                                                                            (u) => u.id
                                                                        )}
                                                                        strategy={classicStrategy}
                                                                    >
                                                                        <AnimatePresence mode="popLayout">
                                                                            {filteredUsers.map(
                                                                                (user) => {
                                                                                    const historyAccount =
                                                                                        syncHistoryAccount(
                                                                                            user.providerType ||
                                                                                                "stremio",
                                                                                            user.secondaryProviderType
                                                                                        );
                                                                                    return (
                                                                                        <SortableUserRow
                                                                                            className={`cursor-pointer border-default border-b transition-colors ${
                                                                                                selectedIds.has(
                                                                                                    user.id
                                                                                                )
                                                                                                    ? "bg-primary-muted"
                                                                                                    : "row-hover"
                                                                                            }`}
                                                                                            id={
                                                                                                user.id
                                                                                            }
                                                                                            key={
                                                                                                user.id
                                                                                            }
                                                                                            onClick={(
                                                                                                e
                                                                                            ) =>
                                                                                                toggleSelect(
                                                                                                    user.id,
                                                                                                    e
                                                                                                )
                                                                                            }
                                                                                        >
                                                                                            <td className="px-4 py-4">
                                                                                                <div
                                                                                                    className={`flex h-5 w-5 items-center justify-center rounded border-2 transition-all ${
                                                                                                        selectedIds.has(
                                                                                                            user.id
                                                                                                        )
                                                                                                            ? "border-primary-solid bg-primary-solid"
                                                                                                            : "border-default"
                                                                                                    }`}
                                                                                                >
                                                                                                    {selectedIds.has(
                                                                                                        user.id
                                                                                                    ) && (
                                                                                                        <CheckIcon className="h-3 w-3 text-white" />
                                                                                                    )}
                                                                                                </div>
                                                                                            </td>
                                                                                            <td className="px-6 py-4">
                                                                                                <TVLink
                                                                                                    className="group flex items-center gap-3"
                                                                                                    href={`/users/${user.id}`}
                                                                                                    onClick={(
                                                                                                        e
                                                                                                    ) =>
                                                                                                        e.stopPropagation()
                                                                                                    }
                                                                                                >
                                                                                                    <UserAvatar
                                                                                                        className="shrink-0"
                                                                                                        colorIndex={
                                                                                                            user.colorIndex
                                                                                                        }
                                                                                                        email={
                                                                                                            user.email
                                                                                                        }
                                                                                                        name={
                                                                                                            user.name
                                                                                                        }
                                                                                                        size="sm"
                                                                                                        src={
                                                                                                            user.avatarUrl ||
                                                                                                            undefined
                                                                                                        }
                                                                                                        useGravatar={
                                                                                                            user.useGravatar
                                                                                                        }
                                                                                                        userId={
                                                                                                            user.id
                                                                                                        }
                                                                                                    />
                                                                                                    <div>
                                                                                                        {/* A long "Sam's profile" pill moves under the name when the row is short of room, so Actions keeps its space. */}
                                                                                                        <div
                                                                                                            className={
                                                                                                                user.profileOwner
                                                                                                                    ? "flex flex-wrap items-center gap-x-2 gap-y-1"
                                                                                                                    : "flex items-center gap-2"
                                                                                                            }
                                                                                                        >
                                                                                                            <p className="fx-name truncate font-medium text-default transition-colors group-hover:text-primary">
                                                                                                                <Highlight
                                                                                                                    text={
                                                                                                                        user.name
                                                                                                                    }
                                                                                                                />
                                                                                                            </p>
                                                                                                            <Badge
                                                                                                                size="sm"
                                                                                                                variant={providerBadgeVariant(
                                                                                                                    user
                                                                                                                )}
                                                                                                            >
                                                                                                                {providerLabel(
                                                                                                                    user
                                                                                                                )}
                                                                                                            </Badge>
                                                                                                            {user.profileOwner ? (
                                                                                                                <ProfileOwnerPill
                                                                                                                    insideLink
                                                                                                                    name={
                                                                                                                        user.name
                                                                                                                    }
                                                                                                                    owner={
                                                                                                                        user.profileOwner
                                                                                                                    }
                                                                                                                />
                                                                                                            ) : (
                                                                                                                <>
                                                                                                                    {user.providerType ===
                                                                                                                        "nuvio" &&
                                                                                                                        (user.nuvioProfileId ??
                                                                                                                            1) !==
                                                                                                                            1 && (
                                                                                                                            <Badge
                                                                                                                                size="sm"
                                                                                                                                variant="secondary"
                                                                                                                            >
                                                                                                                                Profile{" "}
                                                                                                                                {
                                                                                                                                    user.nuvioProfileId
                                                                                                                                }
                                                                                                                            </Badge>
                                                                                                                        )}
                                                                                                                    {user.stremioProfileId && (
                                                                                                                        <Badge
                                                                                                                            size="sm"
                                                                                                                            variant="secondary"
                                                                                                                        >
                                                                                                                            Profile
                                                                                                                        </Badge>
                                                                                                                    )}
                                                                                                                </>
                                                                                                            )}
                                                                                                            {user.secondaryProviderType && (
                                                                                                                <Badge
                                                                                                                    size="sm"
                                                                                                                    variant={providerBadgeVariant(
                                                                                                                        {
                                                                                                                            providerType:
                                                                                                                                user.secondaryProviderType,
                                                                                                                        }
                                                                                                                    )}
                                                                                                                >
                                                                                                                    {providerTypeLabel(
                                                                                                                        user.secondaryProviderType
                                                                                                                    )}
                                                                                                                </Badge>
                                                                                                            )}
                                                                                                            {user.providerConnectionError && (
                                                                                                                <SignInPill
                                                                                                                    onReconnect={
                                                                                                                        openReconnect
                                                                                                                    }
                                                                                                                    user={
                                                                                                                        user
                                                                                                                    }
                                                                                                                />
                                                                                                            )}
                                                                                                        </div>
                                                                                                        <p className="flex items-center gap-1.5 text-sm text-subtle">
                                                                                                            {hideSensitive &&
                                                                                                            !shownEmails.has(
                                                                                                                user.id
                                                                                                            )
                                                                                                                ? "••••••••"
                                                                                                                : displayEmail(
                                                                                                                      user.email
                                                                                                                  )}
                                                                                                            {hideSensitive &&
                                                                                                                !isTV &&
                                                                                                                user.email && (
                                                                                                                    <button
                                                                                                                        aria-label={
                                                                                                                            shownEmails.has(
                                                                                                                                user.id
                                                                                                                            )
                                                                                                                                ? "Hide email"
                                                                                                                                : "Show email"
                                                                                                                        }
                                                                                                                        className="-m-0.5 rounded p-0.5 transition-colors hover:text-default"
                                                                                                                        onClick={(
                                                                                                                            e
                                                                                                                        ) => {
                                                                                                                            e.preventDefault();
                                                                                                                            e.stopPropagation();
                                                                                                                            setShownEmails(
                                                                                                                                (
                                                                                                                                    prev
                                                                                                                                ) => {
                                                                                                                                    const next =
                                                                                                                                        new Set(
                                                                                                                                            prev
                                                                                                                                        );
                                                                                                                                    if (
                                                                                                                                        next.has(
                                                                                                                                            user.id
                                                                                                                                        )
                                                                                                                                    ) {
                                                                                                                                        next.delete(
                                                                                                                                            user.id
                                                                                                                                        );
                                                                                                                                    } else {
                                                                                                                                        next.add(
                                                                                                                                            user.id
                                                                                                                                        );
                                                                                                                                    }
                                                                                                                                    return next;
                                                                                                                                }
                                                                                                                            );
                                                                                                                        }}
                                                                                                                        title={
                                                                                                                            shownEmails.has(
                                                                                                                                user.id
                                                                                                                            )
                                                                                                                                ? "Hide email"
                                                                                                                                : "Show email"
                                                                                                                        }
                                                                                                                        type="button"
                                                                                                                    >
                                                                                                                        {shownEmails.has(
                                                                                                                            user.id
                                                                                                                        ) ? (
                                                                                                                            <EyeSlashIcon className="h-4 w-4" />
                                                                                                                        ) : (
                                                                                                                            <EyeIcon className="h-4 w-4" />
                                                                                                                        )}
                                                                                                                    </button>
                                                                                                                )}
                                                                                                        </p>
                                                                                                    </div>
                                                                                                </TVLink>
                                                                                            </td>
                                                                                            <td className="px-6 py-4">
                                                                                                <StatusBadge
                                                                                                    status={
                                                                                                        user.status
                                                                                                    }
                                                                                                />
                                                                                            </td>
                                                                                            <td className="px-6 py-4 text-muted">
                                                                                                {formatWatchTime(
                                                                                                    user.watchTime
                                                                                                )}
                                                                                            </td>
                                                                                            <td className="px-6 py-4 text-muted text-sm">
                                                                                                {
                                                                                                    user.lastSeen
                                                                                                }
                                                                                            </td>
                                                                                            <td className="px-6 py-4">
                                                                                                <div className="flex gap-1">
                                                                                                    {user.groups
                                                                                                        .slice(
                                                                                                            0,
                                                                                                            2
                                                                                                        )
                                                                                                        .map(
                                                                                                            (
                                                                                                                group,
                                                                                                                i
                                                                                                            ) => (
                                                                                                                <Badge
                                                                                                                    key={
                                                                                                                        i
                                                                                                                    }
                                                                                                                    size="sm"
                                                                                                                    variant="primary"
                                                                                                                >
                                                                                                                    {
                                                                                                                        group
                                                                                                                    }
                                                                                                                </Badge>
                                                                                                            )
                                                                                                        )}
                                                                                                    {user
                                                                                                        .groups
                                                                                                        .length >
                                                                                                        2 && (
                                                                                                        <Badge
                                                                                                            size="sm"
                                                                                                            variant="neutral"
                                                                                                        >
                                                                                                            +
                                                                                                            {user
                                                                                                                .groups
                                                                                                                .length -
                                                                                                                2}
                                                                                                        </Badge>
                                                                                                    )}
                                                                                                </div>
                                                                                            </td>
                                                                                            <td className="px-6 py-4 text-muted text-sm">
                                                                                                {
                                                                                                    user.lastSync
                                                                                                }
                                                                                            </td>
                                                                                            <td className="px-6 py-4">
                                                                                                <div className="flex items-center gap-2">
                                                                                                    <LimitsButton
                                                                                                        id={
                                                                                                            user.id
                                                                                                        }
                                                                                                        name={
                                                                                                            user.name
                                                                                                        }
                                                                                                        summary={
                                                                                                            limits[
                                                                                                                user
                                                                                                                    .id
                                                                                                            ] ||
                                                                                                            null
                                                                                                        }
                                                                                                    />
                                                                                                    {historyAccount && (
                                                                                                        <SyncHistoryButton
                                                                                                            account={
                                                                                                                historyAccount
                                                                                                            }
                                                                                                            name={
                                                                                                                user.name
                                                                                                            }
                                                                                                            pointer
                                                                                                            size="sm"
                                                                                                            userId={
                                                                                                                user.id
                                                                                                            }
                                                                                                        />
                                                                                                    )}
                                                                                                    <Button
                                                                                                        leftIcon={
                                                                                                            <ArrowPathIcon className="h-4 w-4" />
                                                                                                        }
                                                                                                        onClick={async (
                                                                                                            e
                                                                                                        ) => {
                                                                                                            e.stopPropagation();
                                                                                                            try {
                                                                                                                await api.syncUser(
                                                                                                                    user.id
                                                                                                                );
                                                                                                                toast.success(
                                                                                                                    `Synced ${user.name} successfully`
                                                                                                                );
                                                                                                            } catch (err) {
                                                                                                                toast.error(
                                                                                                                    readErrorMessage(
                                                                                                                        err,
                                                                                                                        `Failed to sync ${user.name}`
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
                                                                                        </SortableUserRow>
                                                                                    );
                                                                                }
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
                                        {filteredUsers.length === 0 && (
                                            <motion.div
                                                animate={{ opacity: 1, scale: 1 }}
                                                initial={{ opacity: 0, scale: 0.95 }}
                                            >
                                                <EmptyState
                                                    action={
                                                        !searchQuery &&
                                                        peopleFilter === "all" && (
                                                            <Button
                                                                onClick={() =>
                                                                    setIsCreateModalOpen(true)
                                                                }
                                                                variant="primary"
                                                            >
                                                                Add User
                                                            </Button>
                                                        )
                                                    }
                                                    icon={
                                                        <svg
                                                            aria-hidden="true"
                                                            className="h-7 w-7"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            viewBox="0 0 24 24"
                                                        >
                                                            <path
                                                                d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
                                                                strokeLinecap="round"
                                                                strokeLinejoin="round"
                                                                strokeWidth={2}
                                                            />
                                                        </svg>
                                                    }
                                                    line={
                                                        peopleFilter === "dormant"
                                                            ? `Everyone has watched something in the last ${DORMANT_DAYS} days`
                                                            : searchQuery
                                                              ? "Try adjusting your search"
                                                              : "Get started by adding your first user"
                                                    }
                                                    title="No users found"
                                                />
                                            </motion.div>
                                        )}
                                    </div>
                                )}
                            </HighlightQuery>
                        </div>
                    </div>

                    {/* Nuvio profiles: which profiles of each Nuvio login belong to whom.
          Lives here rather than on a person's page because it decides which
          people exist at all - see components/user/ProfilesCard. */}
                    {!isLoading && extrasReady && nuvioLogins.length > 0 && (
                        <div className="mt-6 flex flex-col gap-4">
                            {nuvioLogins.map((login) => (
                                // TV: the whole card is one remote area (its fold, its button, each profile); Back goes to Sync All, Down off its bottom to the next card.
                                <TVControlZone
                                    backKey={USERS_SYNC_ALL_TV}
                                    downOut
                                    enabled={isTV}
                                    focusKey={`profiles-${login.anchorId}`}
                                    key={login.anchorId}
                                    memoryKey="profiles"
                                >
                                    <ProfilesCard
                                        limits={limits}
                                        loginLabel={nuvioLogins.length > 1 ? login.label : null}
                                        onPeopleChanged={refreshUsersQuietly}
                                        userId={login.anchorId}
                                    />
                                </TVControlZone>
                            ))}
                        </div>
                    )}

                    {/* Stremio profiles: the same card for a Stremio account that has more
          than its main profile. */}
                    {!isLoading && extrasReady && stremioLogins.length > 0 && (
                        <div className="mt-6 flex flex-col gap-4">
                            {stremioLogins.map((login) => (
                                // TV: the whole card is one remote area (its fold, its button, each profile); Back goes to Sync All, Down off its bottom to the next card.
                                <TVControlZone
                                    backKey={USERS_SYNC_ALL_TV}
                                    downOut
                                    enabled={isTV}
                                    focusKey={`profiles-${login.anchorId}`}
                                    key={login.anchorId}
                                    memoryKey="profiles"
                                >
                                    <ProfilesCard
                                        limits={limits}
                                        loginLabel={stremioLogins.length > 1 ? login.label : null}
                                        onPeopleChanged={refreshUsersQuietly}
                                        userId={login.anchorId}
                                    />
                                </TVControlZone>
                            ))}
                        </div>
                    )}

                    {/* The same, for everyone else on an AIOStreams or AIOMetadata sign-in:
          its household users count as that person's profiles until separated.
          A card only shows when there is a household - see HouseholdCard. */}
                    {!isLoading && extrasReady && householdOwners.length > 0 && (
                        <div className="mt-4">
                            {/* TV: the whole card is one remote area (its fold, each person's tiles); Back goes to Sync All. */}
                            <TVControlZone
                                backKey={USERS_SYNC_ALL_TV}
                                enabled={isTV}
                                focusKey="households"
                                memoryKey="households"
                            >
                                <HouseholdsCard
                                    limits={limits}
                                    onPeopleChanged={refreshUsersQuietly}
                                    owners={householdOwners.map((owner) => ({
                                        id: owner.id,
                                        kindLabel:
                                            owner.jellyfinServerLabel ||
                                            (owner.jellyfinServerKind === "aiometadata"
                                                ? "AIOMetadata"
                                                : "AIOStreams"),
                                        name:
                                            (owner as { username?: string }).username ||
                                            owner.name ||
                                            "This person",
                                    }))}
                                />
                            </TVControlZone>
                        </div>
                    )}
                </div>
            </div>

            {/* Floating Action Bar */}
            <AnimatePresence>
                {hasSelection && (
                    <motion.div
                        animate={{ opacity: 1, y: 0 }}
                        className="fixed right-0 bottom-8 left-0 z-50 mx-auto w-fit max-w-[calc(100vw-24px)]"
                        exit={{ opacity: 0, y: 100 }}
                        initial={{ opacity: 0, y: 100 }}
                    >
                        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl border border-default bg-surface px-4 py-3 shadow-2xl backdrop-blur-xl sm:px-6 sm:py-4">
                            <div className="flex items-center gap-2 border-default border-r pr-4">
                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-muted">
                                    <span className="font-bold text-primary text-sm">
                                        {selectedIds.size}
                                    </span>
                                </div>
                                <span className="text-muted text-sm">selected</span>
                            </div>

                            <div className="flex flex-wrap items-center justify-center gap-2">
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
                                    aria-expanded={groupPickOpen}
                                    aria-haspopup="menu"
                                    disabled={groupBusy}
                                    leftIcon={<UserGroupIcon className="h-4 w-4" />}
                                    onClick={() => setGroupPickOpen((open) => !open)}
                                    ref={groupBox}
                                    size="sm"
                                    variant="secondary"
                                >
                                    Add to group
                                </Button>
                                <Button
                                    disabled={groupBusy}
                                    leftIcon={<MinusIcon className="h-4 w-4" />}
                                    onClick={handleRemoveFromGroup}
                                    size="sm"
                                    variant="secondary"
                                >
                                    Remove from group
                                </Button>
                                <Button
                                    aria-expanded={membershipOpen}
                                    aria-haspopup="menu"
                                    disabled={membershipBusy}
                                    leftIcon={<CalendarDaysIcon className="h-4 w-4" />}
                                    onClick={() => setMembershipOpen((open) => !open)}
                                    ref={membershipBox}
                                    size="sm"
                                    variant="secondary"
                                >
                                    Membership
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

            {groupPickOpen && (
                <GroupPickPopup
                    anchorRef={groupBox}
                    groups={groups.map((g) => ({ id: g.id, name: g.name }))}
                    onClose={() => setGroupPickOpen(false)}
                    onPick={handleAddToGroup}
                />
            )}
            {membershipOpen && hasSelection && (
                <MembershipBulkPopup
                    anchorRef={membershipBox}
                    onClose={() => setMembershipOpen(false)}
                    onPick={handleSetMembership}
                />
            )}
            {syncAllPreviewOpen && (
                <SyncAllPreview
                    anchorRef={syncAllRef}
                    onClose={() => setSyncAllPreviewOpen(false)}
                    onSync={(ids) => {
                        setSyncAllPreviewOpen(false);
                        void runSyncAll(ids);
                    }}
                    people={usersDisplay.map(
                        (u): SyncAllPerson => ({
                            hasAddons: hasAddonList(u),
                            id: u.id,
                            name: u.name,
                        })
                    )}
                />
            )}

            {/* Floating Add Button - Mobile Only */}
            <button
                aria-label="Add user"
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

            {/* Create User Modal */}
            <CreateUserModal
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
            />

            {/* Reconnect Modal - reusing CreateUserModal */}
            {reconnectUserId && (
                <CreateUserModal
                    isOpen={isReconnectModalOpen}
                    mode="reconnect"
                    onClose={() => {
                        setIsReconnectModalOpen(false);
                        setReconnectUserId(null);
                        setReconnectUserName("");
                    }}
                    onReconnectSuccess={() => {
                        setIsReconnectModalOpen(false);
                        setReconnectUserId(null);
                        setReconnectUserName("");
                        window.location.reload();
                    }}
                    providerType={reconnectProvider}
                    userId={reconnectUserId}
                    userName={reconnectUserName}
                />
            )}

            {/* Delete Confirmation Modal (bulk) */}
            <ConfirmModal
                confirmText={isDeleting ? "Deleting..." : "Delete Users"}
                description={`Delete ${selectedIds.size} user${selectedIds.size === 1 ? "" : "s"}? Deleted users go to the Trash on the Tasks page and can be restored for 30 days.`}
                isLoading={isDeleting}
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                onConfirm={handleDeleteSelected}
                title="Delete Users"
                variant="danger"
            />

            {/* Delete Confirmation Modal (single) */}
            <ConfirmModal
                confirmText={isDeleting ? "Deleting..." : "Delete User"}
                description={`Delete "${deleteTarget?.name}"? Deleted users go to the Trash on the Tasks page and can be restored for 30 days.`}
                isLoading={isDeleting}
                isOpen={!!deleteTarget}
                onClose={() => setDeleteTarget(null)}
                onConfirm={handleDeleteSingle}
                title="Delete User"
                variant="danger"
            />
        </Wrapper>
    );
}

// Only itemProps (position/transform tracking, no listeners) goes on the
// outer wrapper - dragHandleProps (the actual drag listeners) is threaded
// into UserCard as a prop, rendered there as a small dedicated grab handle.
// Same pattern as Addons' SortableAddonWrapper.
function SortableUserWrapper({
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

// List-view counterpart - renders its own dedicated handle cell rather than
// threading dragHandleProps through every existing <td>. Same pattern as
// Addons' SortableAddonRow.
function SortableUserRow({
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

// The amber "Sign-in problem" pill: says what is wrong in words (the bare
// warning triangle only explained itself on hover) and a tap starts the same
// fix-the-sign-in flow as Fix sign-in. The error text is its tooltip.
function SignInPill({
    user,
    onReconnect,
}: {
    user: UserDisplay;
    onReconnect?: (userId: string, userName: string) => void;
}) {
    return (
        <button
            aria-label={`Sign-in problem for ${user.name}: ${user.providerConnectionError || "sign-in stopped working"}`}
            className="relative z-10 inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-transparent bg-warning-muted px-2 py-0.5 font-medium text-warning text-xs transition-colors hover:border-current"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onReconnect?.(user.id, user.name);
            }}
            title={user.providerConnectionError || "Sign-in problem"}
            type="button"
        >
            <ExclamationTriangleIcon className="h-3.5 w-3.5" />
            Sign-in problem
        </button>
    );
}

// User Card Component - single click opens, long press/right-click shows menu
function UserCard({
    user,
    isSelected,
    onToggleSelect,
    onDelete,
    onReconnect,
    onToggleStatus,
    syncingUserIds,
    onSyncStart,
    onSyncEnd,
    focusable = false,
    dragHandleProps,
    limits = null,
}: {
    user: UserDisplay;
    isSelected: boolean;
    onToggleSelect: (e?: React.MouseEvent) => void;
    onDelete: () => void;
    onReconnect?: (userId: string, userName: string) => void;
    onToggleStatus?: (userId: string, newStatus: boolean) => void;
    syncingUserIds: Set<string>;
    onSyncStart: (userId: string) => void;
    onSyncEnd: (userId: string) => void;
    /** TV mode: wraps the card in a D-pad-focusable container, Enter/OK opens
     *  the same detail page a click would. */
    focusable?: boolean;
    /** Dedicated grab handle (top-left), same pattern as Addons' AddonCard. */
    dragHandleProps?: Record<string, unknown>;
    /** Their Limits pill's state, from the page's overview. */
    limits?: LimitsSummary | null;
}) {
    const router = useRouter();
    const { isOpen, position, handleContextMenu, close } = useContextMenu();
    const [showActions, setShowActions] = useState(false);

    // Single click opens detail page
    const handleClick = (_e: React.MouseEvent) => {
        // If it's a long press triggered action, don't navigate
        if (showActions) {
            setShowActions(false);
            return;
        }
        // Open their page without reloading the app: it is quicker, it uses what
        // resting on the card already fetched, and the card can grow into the page.
        router.push(`/users/${user.id}`);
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

    const [_isSyncing, setIsSyncing] = useState(false);

    const handleSync = async (e: React.MouseEvent) => {
        e.stopPropagation();
        close();
        if (syncingUserIds.has(user.id)) {
            return;
        }
        // Through the page's own list of running syncs, so the badge says Syncing too.
        setIsSyncing(true);
        onSyncStart(user.id);
        try {
            await api.syncUser(user.id);
            toast.success(`Synced ${user.name} successfully`);
        } catch (err) {
            toast.error(readErrorMessage(err, `Failed to sync ${user.name}`));
        } finally {
            setIsSyncing(false);
            onSyncEnd(user.id);
        }
    };

    const handleReload = async (e: React.MouseEvent) => {
        e.stopPropagation();
        close();
        toast.success(`Reloading addons for ${user.name}...`);
    };

    const handleImport = async (e: React.MouseEvent) => {
        e.stopPropagation();
        close();
        toast.success(`Importing addons from ${user.name}...`);
        try {
            const result = await api.importUserAddons(user.id);
            toast.success(
                result.message ||
                    `Successfully imported ${result.importedCount} addon${result.importedCount === 1 ? "" : "s"}`
            );
        } catch (err) {
            toast.error(readErrorMessage(err, `Failed to import addons from ${user.name}`));
        }
    };

    const handleDelete = (e: React.MouseEvent) => {
        e.stopPropagation();
        close();
        onDelete();
    };

    // Their own Stremio or Nuvio sign-in (or a merged one): what each sync changed there.
    const syncAccount = syncHistoryAccount(
        user.providerType || "stremio",
        user.secondaryProviderType
    );

    const cardElement = (
        <Card
            // One thing per line: name and switch, the badges, Limits, History
            // and Caught up, then group and addons, then time (see .user-card-head).
            className={`user-card group tap-card cursor-pointer ${isSelected ? "ring-2 ring-primary" : ""}`}
            data-peek-id={user.id}
            onClick={handleClick}
            onContextMenu={handleContextMenu}
            padding="md"
            variant="interactive"
            {...longPress}
        >
            <WorkLine on={syncingUserIds.has(user.id)} />
            <div className="user-card-head">
                {dragHandleProps && (
                    <button
                        type="button"
                        {...dragHandleProps}
                        className="user-card-drag shrink-0 cursor-grab rounded-lg border-0 bg-transparent p-0 p-1.5 text-subtle hover:bg-surface-hover hover:text-default active:cursor-grabbing"
                        onClick={(e: React.MouseEvent) => e.stopPropagation()}
                        title="Drag to reorder"
                    >
                        <Bars3Icon className="h-4 w-4" />
                    </button>
                )}
                <div className="user-card-avatar">
                    <UserAvatar
                        colorIndex={user.colorIndex}
                        email={user.email}
                        name={user.name}
                        size="lg"
                        src={user.avatarUrl || undefined}
                        useGravatar={user.useGravatar}
                        userId={user.id}
                    />
                </div>
                <div className="user-card-name-cell">
                    <Link
                        className="user-card-name block break-words font-semibold text-default transition-colors hover:text-primary"
                        href={`/users/${user.id}`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <Highlight text={user.name} />
                    </Link>
                </div>
                <div className="user-card-badges">
                    <Badge size="sm" variant={providerBadgeVariant(user)}>
                        {providerLabel(user)}
                    </Badge>
                    {user.profileOwner ? (
                        <ProfileOwnerPill name={user.name} owner={user.profileOwner} />
                    ) : (
                        <>
                            {user.providerType === "nuvio" && (user.nuvioProfileId ?? 1) !== 1 && (
                                <Badge size="sm" variant="secondary">
                                    Profile {user.nuvioProfileId}
                                </Badge>
                            )}
                            {user.stremioProfileId && (
                                <Badge size="sm" variant="secondary">
                                    Profile
                                </Badge>
                            )}
                        </>
                    )}
                    {user.secondaryProviderType && (
                        <Badge
                            size="sm"
                            variant={providerBadgeVariant({
                                providerType: user.secondaryProviderType,
                            })}
                        >
                            {providerTypeLabel(user.secondaryProviderType)}
                        </Badge>
                    )}
                    {user.providerConnectionError ? (
                        // A broken sign-in says so instead of a sync state: "Synced"
                        // beside it would only contradict it.
                        <SignInPill onReconnect={onReconnect} user={user} />
                    ) : (
                        <SyncBadge
                            isSyncing={syncingUserIds.has(user.id)}
                            key={`sync-badge-${user.id}`}
                            onReconnect={(_id) => {
                                if (onReconnect) {
                                    onReconnect(user.id, user.name);
                                }
                            }}
                            onSync={async (id) => {
                                onSyncStart(id);
                                try {
                                    await api.syncUser(id);
                                    toast.success(`Synced ${user.name} successfully`);
                                } catch (err) {
                                    toast.error(
                                        readErrorMessage(err, `Failed to sync ${user.name}`)
                                    );
                                } finally {
                                    onSyncEnd(id);
                                }
                            }}
                            size="sm"
                            userId={user.id}
                        />
                    )}
                </div>
                <div className="user-card-toggle">
                    <ToggleSwitch
                        checked={user.status === "active"}
                        onChange={async () => {
                            try {
                                const newStatus = user.status !== "active";
                                await api.toggleUserStatus(user.id, newStatus);
                                toast.success(`User ${newStatus ? "activated" : "deactivated"}`);
                                onToggleStatus?.(user.id, newStatus);
                            } catch (err) {
                                toast.error(readErrorMessage(err, "Failed to toggle user status"));
                            }
                        }}
                        title={`Activate ${user.name}`}
                    />
                </div>
            </div>
            {/* Limits, History and Caught up first, then group, addons and
            time - no dots, like the Groups cards. The pills take a line of
            their own and the time starts another, so every card stands the
            same height. */}
            <div className="user-card-meta mt-3 flex flex-wrap items-center gap-x-2.5 whitespace-nowrap text-muted text-sm">
                <span className="user-card-pills inline-flex items-center gap-1.5">
                    <LimitsButton
                        id={user.id}
                        name={user.name}
                        onReconnect={
                            onReconnect ? () => onReconnect(user.id, user.name) : undefined
                        }
                        summary={limits}
                    />
                    {/* One History in the same spot on every card: their AIOStreams
                configuration's versions, or what each sync changed. */}
                    {user.providerType === "jellyfin" &&
                    user.jellyfinServerKind === "aiostreams" ? (
                        <AioHistoryPill name={user.name} userId={user.id} />
                    ) : (
                        syncAccount && (
                            <SyncHistoryButton
                                account={syncAccount}
                                label="History"
                                name={user.name}
                                pointer
                                size="sm"
                                userId={user.id}
                            />
                        )
                    )}
                    <CatchUpButton
                        hasServer={user.providerType === "jellyfin"}
                        name={user.name}
                        size="sm"
                        userId={user.id}
                    />
                </span>
                <span className="flex items-center gap-1.5">
                    <UserGroupIcon className="h-4 w-4 text-secondary" />
                    {user.groups.length > 0 ? (
                        <>
                            {user.groups[0]}
                            {user.groups.length > 1 && ` +${user.groups.length - 1}`}
                        </>
                    ) : (
                        "No group"
                    )}
                </span>
                {hasAddonList(user) && (
                    <span className="flex items-center gap-1.5">
                        <PuzzlePieceIcon className="h-4 w-4 text-secondary" />
                        {user.addonCount || 0} addon{user.addonCount === 1 ? "" : "s"}
                    </span>
                )}
                <span aria-hidden="true" className="user-card-break" />
                <span className="flex items-center gap-1.5">
                    <ClockIcon className="h-4 w-4 text-secondary" />
                    {formatWatchTime(user.watchTime)}
                </span>
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-3">
                <p className="text-subtle text-xs">
                    {user.lastSeen === "Never" ? "Never seen" : `Last seen ${user.lastSeen}`}
                </p>
                <span className="inline-flex shrink-0 items-center gap-2">
                    {hasAddonList(user) && !user.providerConnectionError && (
                        <button
                            className="card-sync-btn fx-press"
                            disabled={syncingUserIds.has(user.id)}
                            onClick={handleSync}
                            tabIndex={focusable ? -1 : undefined}
                            type="button"
                        >
                            {syncingUserIds.has(user.id) ? "Syncing" : "Sync"}
                        </button>
                    )}
                    <SelectionCheckbox
                        checked={isSelected}
                        onChange={onToggleSelect}
                        pickId={user.id}
                    />
                </span>
            </div>
        </Card>
    );

    return (
        <>
            {focusable ? (
                <TVFocusable
                    onEnterPress={() => {
                        window.location.href = `/users/${user.id}`;
                    }}
                >
                    {cardElement}
                </TVFocusable>
            ) : (
                // Phones: swipe the card to the left for Sync and Open.
                <SwipeActions
                    actions={[
                        ...(hasAddonList(user) && !user.providerConnectionError
                            ? [
                                  {
                                      label: "Sync",
                                      onClick: () => {
                                          void handleSync({
                                              stopPropagation: () => undefined,
                                          } as React.MouseEvent);
                                      },
                                      tone: "main" as const,
                                  },
                              ]
                            : []),
                        {
                            label: "Open",
                            onClick: () => {
                                window.location.assign(`/users/${user.id}`);
                            },
                        },
                    ]}
                >
                    {cardElement}
                </SwipeActions>
            )}

            <ContextMenu isOpen={isOpen} onClose={close} position={position}>
                <Link
                    className="flex items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                    href={`/users/${user.id}`}
                    onClick={(e) => {
                        e.stopPropagation();
                        close();
                    }}
                >
                    <EyeIcon className="h-4 w-4" />
                    View Details
                </Link>
                {/* A Jellyfin-compatible server has no addon list to sync or read. */}
                {hasAddonList(user) && (
                    <>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                            onClick={handleSync}
                            type="button"
                        >
                            <ArrowPathIcon className="h-4 w-4" />
                            Sync User
                        </button>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                            onClick={handleReload}
                            type="button"
                        >
                            <ArrowPathIcon className="h-4 w-4" />
                            Reload Addons
                        </button>
                        <button
                            className="flex w-full items-center gap-2 px-3 py-2 text-default text-sm transition-colors hover:bg-surface-hover"
                            onClick={handleImport}
                            type="button"
                        >
                            <ArrowDownTrayIcon className="h-4 w-4" />
                            Import Addons
                        </button>
                    </>
                )}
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
