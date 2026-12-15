"use client";

import {
    EyeIcon,
    EyeSlashIcon,
    GlobeAltIcon,
    PuzzlePieceIcon,
    ShieldCheckIcon,
    ShieldExclamationIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { motion } from "framer-motion";
import { Fragment, useEffect, useRef, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { TVPageProvider } from "@/components/tv/TVPageProvider";
import { AnchoredConfirm } from "@/components/ui/AnchoredConfirm";
import { UserPageHeader } from "@/components/user/UserPageContainer";
import { ADDON_SECTIONS, MeAddonsV2 } from "@/components/v2/MeAddonsV2";
import { MeHead } from "@/components/v2/MeBits";
import { usePageArrangement, usePageDesign } from "@/lib/arrange";
import { readErrorMessage } from "@/lib/errors";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { useUserAuth, useUserAuthHeaders } from "@/lib/hooks/useUserAuth";
import { providerTypeLabel } from "@/lib/providers";
import { type GroupAddon, type StremioAddon, userAddons } from "@/lib/user-api";

type TabType = "group" | "stremio";

export default function UserAddonsPage() {
    const { userId, authKey, provider, isReady } = useUserAuthHeaders();
    const { userInfo } = useUserAuth();
    // v2 (Themes -> Page design): one design for their own pages too.
    const { design } = usePageDesign();
    const isTV = useIsTV();
    const v2 = design === "v2" && !isTV;
    const Wrapper = isTV ? TVPageProvider : Fragment;
    const v2Arrange = usePageArrangement("addons", [...ADDON_SECTIONS]);
    const providerLabel = providerTypeLabel(provider);
    const [groupAddons, setGroupAddons] = useState<GroupAddon[]>([]);
    const [stremioAddons, setStremioAddons] = useState<StremioAddon[]>([]);
    const [excludedIds, setExcludedIds] = useState<string[]>([]);
    const [protectedNames, setProtectedNames] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<TabType>("group");
    const [actionLoading, setActionLoading] = useState<string | null>(null);

    // Fetch addons
    useEffect(() => {
        if (!(isReady && userId) || provider === "jellyfin") {
            return;
        }

        const fetchAddons = async () => {
            setLoading(true);
            setError(null);
            try {
                const result = await userAddons.getAddons(userId, authKey || undefined);
                setGroupAddons(result.groupAddons || []);
                setStremioAddons(result.stremioAddons || []);
                setExcludedIds(result.excludedAddonIds || []);
                setProtectedNames(result.protectedAddonNames || []);
            } catch (err) {
                setError(readErrorMessage(err, "Failed to load addons"));
            } finally {
                setLoading(false);
            }
        };

        fetchAddons();
    }, [userId, authKey, isReady, provider]);

    // Toggle exclude addon
    const handleToggleExclude = async (addonId: string, isExcluded: boolean) => {
        if (!userId || actionLoading) {
            return;
        }

        setActionLoading(addonId);
        try {
            if (isExcluded) {
                await userAddons.includeAddon(userId, addonId);
                setExcludedIds((prev) => prev.filter((id) => id !== addonId));
            } else {
                await userAddons.excludeAddon(userId, addonId);
                setExcludedIds((prev) => [...prev, addonId]);
            }
        } catch (err) {
            setError(readErrorMessage(err, "Failed to update addon"));
        } finally {
            setActionLoading(null);
        }
    };

    // Toggle protect addon
    const handleToggleProtect = async (addonName: string, _isProtected: boolean) => {
        if (!userId || actionLoading) {
            return;
        }

        setActionLoading(addonName);
        try {
            const result = await userAddons.toggleProtect(userId, addonName);
            if (result.protected) {
                setProtectedNames((prev) => [...prev, addonName]);
            } else {
                setProtectedNames((prev) => prev.filter((n) => n !== addonName));
            }
        } catch (err) {
            setError(readErrorMessage(err, "Failed to update protection"));
        } finally {
            setActionLoading(null);
        }
    };

    // Remove Stremio addon - asked first, in a small question by its Remove button.
    const [asking, setAsking] = useState<string | null>(null);
    const askAnchor = useRef<HTMLElement | null>(null);
    const askToRemove = (addonName: string) => {
        askAnchor.current = document.querySelector<HTMLElement>(
            `[data-remove-addon="${CSS.escape(addonName)}"]`
        );
        setAsking(addonName);
    };
    const handleRemoveAddon = async (addonName: string) => {
        if (!userId || actionLoading) {
            return;
        }

        setActionLoading(addonName);
        try {
            await userAddons.removeAddon(userId, addonName);
            setStremioAddons((prev) => prev.filter((a) => a.manifest.name !== addonName));
        } catch (err) {
            setError(readErrorMessage(err, "Failed to remove addon"));
        } finally {
            setActionLoading(null);
        }
    };

    const removeQuestion = (
        <AnchoredConfirm
            anchorRef={askAnchor}
            ask={{ confirmLabel: "Remove", title: `Remove ${asking}?` }}
            onConfirm={() => {
                const name = asking;
                setAsking(null);
                if (name) {
                    handleRemoveAddon(name);
                }
            }}
            onKeep={() => setAsking(null)}
            open={!!asking}
            returnFocusKey={isTV && asking ? `addon-remove-${asking}` : undefined}
        />
    );

    // Add one of their own (v2): the same call, then the list is read again.
    const handleAddAddon = async (addonUrl: string): Promise<boolean> => {
        if (!userId) {
            return false;
        }
        try {
            const res = await userAddons.addAddon(
                userId,
                addonUrl,
                undefined,
                authKey || undefined
            );
            if (res && res.success === false) {
                throw new Error(res.message || "Failed to add addon");
            }
            const result = await userAddons.getAddons(userId, authKey || undefined);
            setGroupAddons(result.groupAddons || []);
            setStremioAddons(result.stremioAddons || []);
            setExcludedIds(result.excludedAddonIds || []);
            setProtectedNames(result.protectedAddonNames || []);
            return true;
        } catch (err) {
            setError(err instanceof Error && err.message ? err.message : "Failed to add addon");
            return false;
        }
    };

    // A Jellyfin-compatible server keeps no addon list SlickSync can manage.
    if (provider === "jellyfin" && v2) {
        return (
            <div className="p-4 sm:p-8">
                <MeHead
                    sub="Your server has no addon list for SlickSync to manage"
                    title="Your addons"
                />
                <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
                    What you watch on your server still shows up in your activity, library and
                    stats.
                </p>
            </div>
        );
    }
    if (provider === "jellyfin") {
        return (
            <div className="p-4 sm:p-8">
                <UserPageHeader
                    subtitle="Your server has no addon list for SlickSync to manage"
                    title="Addons"
                />
                <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
                    What you watch on your server still shows up in your activity, library and
                    stats.
                </p>
            </div>
        );
    }

    if (v2) {
        return (
            <div className="p-4 sm:p-8">
                {error && (
                    <div
                        className="mb-6 rounded-xl p-4"
                        style={{
                            background: "var(--color-error-muted)",
                            color: "var(--color-error)",
                        }}
                    >
                        {error}
                        <button
                            className="ml-2 underline hover:no-underline"
                            onClick={() => setError(null)}
                            type="button"
                        >
                            Dismiss
                        </button>
                    </div>
                )}
                {loading ? (
                    <>
                        <MeHead sub="Loading…" title="Your addons" />
                        <div className="flex items-center justify-center py-20">
                            <div
                                className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
                                style={{
                                    borderColor: "var(--color-primary)",
                                    borderTopColor: "transparent",
                                }}
                            />
                        </div>
                    </>
                ) : (
                    <MeAddonsV2
                        arrange={v2Arrange}
                        busy={actionLoading}
                        excludedIds={excludedIds}
                        groupAddons={groupAddons}
                        groupName={userInfo?.groupName}
                        onAdd={handleAddAddon}
                        onRemove={askToRemove}
                        onToggleExclude={handleToggleExclude}
                        onToggleProtect={handleToggleProtect}
                        protectedNames={protectedNames || []}
                        providerLabel={providerLabel}
                        stremioAddons={stremioAddons}
                    />
                )}
                {removeQuestion}
            </div>
        );
    }

    const groupTabBtn = (
        <button
            className={`rounded-lg px-6 py-2.5 font-medium text-sm transition-all ${activeTab === "group" ? "seg-on" : "seg-off"}`}
            onClick={() => setActiveTab("group")}
            type="button"
        >
            Group Addons ({groupAddons.length})
        </button>
    );
    const providerTabBtn = (
        <button
            className={`rounded-lg px-6 py-2.5 font-medium text-sm transition-all ${activeTab === "stremio" ? "seg-on" : "seg-off"}`}
            onClick={() => setActiveTab("stremio")}
            type="button"
        >
            {providerLabel} Addons ({stremioAddons.length})
        </button>
    );
    const dismissBtn = (
        <button
            className="ml-2 underline hover:no-underline"
            onClick={() => setError(null)}
            type="button"
        >
            Dismiss
        </button>
    );

    return (
        <Wrapper>
            <div className="p-4 sm:p-8">
                <UserPageHeader subtitle={`Manage your ${providerLabel} addons`} title="Addons" />

                {/* Tabs */}
                <motion.div
                    animate={{ opacity: 1, y: 0 }}
                    className="mb-6 flex w-fit rounded-xl p-1"
                    initial={{ opacity: 0, y: 20 }}
                    style={{ background: "var(--color-surface)" }}
                >
                    {isTV ? (
                        <TVFocusable onEnterPress={() => setActiveTab("group")}>
                            {groupTabBtn}
                        </TVFocusable>
                    ) : (
                        groupTabBtn
                    )}
                    {isTV ? (
                        <TVFocusable onEnterPress={() => setActiveTab("stremio")}>
                            {providerTabBtn}
                        </TVFocusable>
                    ) : (
                        providerTabBtn
                    )}
                </motion.div>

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
                        className="mb-6 rounded-xl p-4"
                        initial={{ opacity: 0 }}
                        style={{
                            background: "var(--color-error-muted)",
                            color: "var(--color-error)",
                        }}
                    >
                        {error}
                        {isTV ? (
                            <TVFocusable
                                className="inline-block"
                                onEnterPress={() => setError(null)}
                            >
                                {dismissBtn}
                            </TVFocusable>
                        ) : (
                            dismissBtn
                        )}
                    </motion.div>
                )}

                {/* Group Addons */}
                {!loading && activeTab === "group" && (
                    <motion.div
                        animate={{ opacity: 1 }}
                        className="space-y-3"
                        initial={{ opacity: 0 }}
                    >
                        {groupAddons.length === 0 ? (
                            <div className="py-20 text-center">
                                <PuzzlePieceIcon
                                    className="mx-auto mb-4 h-16 w-16"
                                    style={{ color: "var(--color-text-subtle)" }}
                                />
                                <h3
                                    className="mb-2 font-semibold text-lg"
                                    style={{ color: "var(--color-text)" }}
                                >
                                    No group addons
                                </h3>
                                <p style={{ color: "var(--color-text-muted)" }}>
                                    Your group doesn't have any addons configured yet
                                </p>
                            </div>
                        ) : (
                            groupAddons.map((addon, index) => {
                                const isExcluded = excludedIds.includes(addon.id);
                                const excludeBtn = (
                                    <button
                                        className={`rounded-lg p-2 transition-all ${isExcluded ? "bg-success-muted" : "bg-warning-muted"}`}
                                        disabled={actionLoading === addon.id}
                                        onClick={() => handleToggleExclude(addon.id, isExcluded)}
                                        title={isExcluded ? "Include addon" : "Exclude addon"}
                                        type="button"
                                    >
                                        {actionLoading === addon.id ? (
                                            <div className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                        ) : isExcluded ? (
                                            <EyeIcon
                                                className="h-5 w-5"
                                                style={{ color: "var(--color-success)" }}
                                            />
                                        ) : (
                                            <EyeSlashIcon
                                                className="h-5 w-5"
                                                style={{ color: "var(--color-warning)" }}
                                            />
                                        )}
                                    </button>
                                );
                                return (
                                    <motion.div
                                        animate={{ opacity: 1, y: 0 }}
                                        className={`flex items-center gap-4 rounded-xl p-4 ${isExcluded ? "bd-warn" : "bd-ok"}`}
                                        initial={{ opacity: 0, y: 20 }}
                                        key={addon.id}
                                        style={{
                                            background: "var(--color-surface)",
                                            opacity: isExcluded ? 0.7 : 1,
                                        }}
                                        transition={{ delay: index * 0.05 }}
                                    >
                                        {/* Logo */}
                                        <div
                                            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg"
                                            style={{ background: "var(--color-surface-elevated)" }}
                                        >
                                            {addon.logo ? (
                                                <img
                                                    alt={addon.name}
                                                    className="h-8 w-8 object-contain"
                                                    height={32}
                                                    src={addon.logo}
                                                    width={32}
                                                />
                                            ) : (
                                                <PuzzlePieceIcon
                                                    className="h-6 w-6"
                                                    style={{ color: "var(--color-text-muted)" }}
                                                />
                                            )}
                                        </div>

                                        {/* Info */}
                                        <div className="min-w-0 flex-1">
                                            <h3
                                                className="font-semibold"
                                                style={{ color: "var(--color-text)" }}
                                            >
                                                {addon.name}
                                            </h3>
                                            {addon.description && (
                                                <p
                                                    className="truncate text-sm"
                                                    style={{ color: "var(--color-text-muted)" }}
                                                >
                                                    {addon.description}
                                                </p>
                                            )}
                                        </div>

                                        {/* Status badges */}
                                        <div className="flex items-center gap-2">
                                            {addon.isProtected && (
                                                <div
                                                    className="flex items-center gap-1 rounded px-2 py-1 font-medium text-xs"
                                                    style={{
                                                        background: "var(--color-success-muted)",
                                                        color: "var(--color-success)",
                                                    }}
                                                >
                                                    <ShieldCheckIcon className="h-3.5 w-3.5" />
                                                    Protected
                                                </div>
                                            )}
                                            {isExcluded && (
                                                <div
                                                    className="flex items-center gap-1 rounded px-2 py-1 font-medium text-xs"
                                                    style={{
                                                        background: "var(--color-warning-muted)",
                                                        color: "var(--color-warning)",
                                                    }}
                                                >
                                                    <EyeSlashIcon className="h-3.5 w-3.5" />
                                                    Excluded
                                                </div>
                                            )}
                                        </div>

                                        {/* Actions */}
                                        {isTV ? (
                                            <TVFocusable
                                                onEnterPress={() =>
                                                    handleToggleExclude(addon.id, isExcluded)
                                                }
                                            >
                                                {excludeBtn}
                                            </TVFocusable>
                                        ) : (
                                            excludeBtn
                                        )}
                                    </motion.div>
                                );
                            })
                        )}

                        {/* Info box */}
                        {groupAddons.length > 0 && (
                            <motion.div
                                animate={{ opacity: 1 }}
                                className="mt-6 rounded-xl p-4"
                                initial={{ opacity: 0 }}
                                style={{ background: "var(--color-primary-muted)" }}
                                transition={{ delay: 0.3 }}
                            >
                                <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
                                    <strong style={{ color: "var(--color-text)" }}>Tip:</strong>{" "}
                                    Excluded addons won't be synced to your {providerLabel} account.
                                    Use this if you want to opt-out of specific group addons.
                                </p>
                            </motion.div>
                        )}
                    </motion.div>
                )}

                {/* Provider Addons */}
                {!loading && activeTab === "stremio" && (
                    <motion.div
                        animate={{ opacity: 1 }}
                        className="space-y-3"
                        initial={{ opacity: 0 }}
                    >
                        {stremioAddons.length === 0 ? (
                            <div className="py-20 text-center">
                                <GlobeAltIcon
                                    className="mx-auto mb-4 h-16 w-16"
                                    style={{ color: "var(--color-text-subtle)" }}
                                />
                                <h3
                                    className="mb-2 font-semibold text-lg"
                                    style={{ color: "var(--color-text)" }}
                                >
                                    No {providerLabel} addons
                                </h3>
                                <p style={{ color: "var(--color-text-muted)" }}>
                                    Addons installed in your {providerLabel} account will appear
                                    here
                                </p>
                            </div>
                        ) : (
                            stremioAddons.map((addon, index) => {
                                const isProtected = (protectedNames || []).includes(
                                    addon.manifest?.name || ""
                                );
                                const isOfficial = addon.flags?.official;
                                const protectBtn = (
                                    <button
                                        className={`rounded-lg p-2 transition-all ${isProtected ? "bg-warning-muted" : "bg-success-muted"}`}
                                        disabled={actionLoading === addon.manifest.name}
                                        onClick={() =>
                                            handleToggleProtect(addon.manifest.name, isProtected)
                                        }
                                        title={isProtected ? "Remove protection" : "Protect addon"}
                                        type="button"
                                    >
                                        {actionLoading === addon.manifest.name ? (
                                            <div className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                        ) : isProtected ? (
                                            <ShieldExclamationIcon
                                                className="h-5 w-5"
                                                style={{ color: "var(--color-warning)" }}
                                            />
                                        ) : (
                                            <ShieldCheckIcon
                                                className="h-5 w-5"
                                                style={{ color: "var(--color-success)" }}
                                            />
                                        )}
                                    </button>
                                );
                                const removeBtn = (
                                    <button
                                        className="rounded-lg p-2 transition-all"
                                        data-remove-addon={addon.manifest.name}
                                        disabled={actionLoading === addon.manifest.name}
                                        onClick={() => askToRemove(addon.manifest.name)}
                                        style={{ background: "var(--color-error-muted)" }}
                                        title="Remove addon"
                                        type="button"
                                    >
                                        <TrashIcon
                                            className="h-5 w-5"
                                            style={{ color: "var(--color-error)" }}
                                        />
                                    </button>
                                );
                                return (
                                    <motion.div
                                        animate={{ opacity: 1, y: 0 }}
                                        className="flex items-center gap-4 rounded-xl p-4"
                                        initial={{ opacity: 0, y: 20 }}
                                        key={addon.manifest.id}
                                        style={{
                                            background: "var(--color-surface)",
                                            border: "1px solid var(--color-surface-border)",
                                        }}
                                        transition={{ delay: index * 0.05 }}
                                    >
                                        {/* Logo */}
                                        <div
                                            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg"
                                            style={{ background: "var(--color-surface-elevated)" }}
                                        >
                                            {addon.manifest.logo ? (
                                                <img
                                                    alt={addon.manifest.name}
                                                    className="h-8 w-8 object-contain"
                                                    height={32}
                                                    src={addon.manifest.logo}
                                                    width={32}
                                                />
                                            ) : (
                                                <GlobeAltIcon
                                                    className="h-6 w-6"
                                                    style={{ color: "var(--color-text-muted)" }}
                                                />
                                            )}
                                        </div>

                                        {/* Info */}
                                        <div className="min-w-0 flex-1">
                                            <h3
                                                className="font-semibold"
                                                style={{ color: "var(--color-text)" }}
                                            >
                                                {addon.manifest.name}
                                            </h3>
                                            {addon.manifest.description && (
                                                <p
                                                    className="truncate text-sm"
                                                    style={{ color: "var(--color-text-muted)" }}
                                                >
                                                    {addon.manifest.description}
                                                </p>
                                            )}
                                            {addon.manifest.version && (
                                                <p
                                                    className="mt-1 text-xs"
                                                    style={{ color: "var(--color-text-subtle)" }}
                                                >
                                                    v{addon.manifest.version}
                                                </p>
                                            )}
                                        </div>

                                        {/* Status badges */}
                                        <div className="flex items-center gap-2">
                                            {isOfficial && (
                                                <div
                                                    className="rounded px-2 py-1 font-medium text-xs"
                                                    style={{
                                                        background: "var(--color-primary-muted)",
                                                        color: "var(--color-primary)",
                                                    }}
                                                >
                                                    Official
                                                </div>
                                            )}
                                            {isProtected && (
                                                <div
                                                    className="flex items-center gap-1 rounded px-2 py-1 font-medium text-xs"
                                                    style={{
                                                        background: "var(--color-success-muted)",
                                                        color: "var(--color-success)",
                                                    }}
                                                >
                                                    <ShieldCheckIcon className="h-3.5 w-3.5" />
                                                    Protected
                                                </div>
                                            )}
                                        </div>

                                        {/* Actions */}
                                        <div className="flex items-center gap-2">
                                            {isTV ? (
                                                <TVFocusable
                                                    onEnterPress={() =>
                                                        handleToggleProtect(
                                                            addon.manifest.name,
                                                            isProtected
                                                        )
                                                    }
                                                >
                                                    {protectBtn}
                                                </TVFocusable>
                                            ) : (
                                                protectBtn
                                            )}

                                            {!(isProtected || isOfficial) &&
                                                (isTV ? (
                                                    <TVFocusable
                                                        focusKey={`addon-remove-${addon.manifest.name}`}
                                                        onEnterPress={() =>
                                                            askToRemove(addon.manifest.name)
                                                        }
                                                    >
                                                        {removeBtn}
                                                    </TVFocusable>
                                                ) : (
                                                    removeBtn
                                                ))}
                                        </div>
                                    </motion.div>
                                );
                            })
                        )}

                        {/* Info box */}
                        {stremioAddons.length > 0 && (
                            <motion.div
                                animate={{ opacity: 1 }}
                                className="mt-6 rounded-xl p-4"
                                initial={{ opacity: 0 }}
                                style={{ background: "var(--color-primary-muted)" }}
                                transition={{ delay: 0.3 }}
                            >
                                <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
                                    <strong style={{ color: "var(--color-text)" }}>Tip:</strong>{" "}
                                    Protected addons won't be removed during sync. Use this to keep
                                    personal addons that aren't part of your group.
                                </p>
                            </motion.div>
                        )}
                    </motion.div>
                )}
                {removeQuestion}
            </div>
        </Wrapper>
    );
}
