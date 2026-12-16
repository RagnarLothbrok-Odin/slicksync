"use client";
import { readErrorMessage } from "@/lib/errors";

// The household on one AIOStreams or AIOMetadata sign-in, as profiles - the
// Jellyfin counterpart of the Nuvio profiles card (components/user/
// ProfilesCard), and it looks and works the same way: collapsed until opened,
// one tile per profile, and picking one opens what can be done with it right
// underneath. The rules live in server/utils/jellyfinProfiles.js.

import {
    ArrowsPointingInIcon,
    ArrowTopRightOnSquareIcon,
    ChevronDownIcon,
    EyeIcon,
    EyeSlashIcon,
    KeyIcon,
    LinkIcon,
    LockClosedIcon,
    PlusIcon,
    QuestionMarkCircleIcon,
    Squares2X2Icon,
    UserPlusIcon,
} from "@heroicons/react/24/outline";
import { motion } from "framer-motion";
import Link from "next/link";
import { type InputHTMLAttributes, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTVModal } from "@/components/tv/useTVModal";
import {
    Badge,
    Button,
    Card,
    ConfirmModal,
    Modal,
    PasswordToggleButton,
    ToggleSwitch,
} from "@/components/ui";
import { Glide } from "@/components/ui/Glide";
import { toast } from "@/components/ui/Toast";
import { LimitsButton } from "@/components/user/LimitsButton";
import {
    MENU_ITEM,
    type Placement,
    POPOVER_WIDTH,
    placeUnder,
} from "@/components/user/ProfilesCard";
import { api, type HouseholdPersonal, type HouseholdProfile, type LimitsSummary } from "@/lib/api";
import { copyToClipboard } from "@/lib/clipboard";
import { useIsTV } from "@/lib/hooks/useIsTV";
import { avatarThumbUrl } from "@/lib/posterUrl";

// A PIN or password field with the eye to show what was typed.
function HiddenField(props: InputHTMLAttributes<HTMLInputElement>) {
    const [visible, setVisible] = useState(false);
    return (
        <div className="relative">
            <input
                {...props}
                className="w-full rounded-xl py-3 pr-12 pl-4 text-sm"
                style={{
                    background: "var(--color-bg)",
                    border: "1px solid var(--color-surface-border)",
                    color: "var(--color-text)",
                }}
                type={visible ? "text" : "password"}
            />
            <PasswordToggleButton onToggle={() => setVisible((v) => !v)} visible={visible} />
        </div>
    );
}

interface PendingAction {
    /** Where to go back to when it is cancelled. */
    back?: () => void;
    confirmText: string;
    description: string;
    run: () => Promise<void>;
    title: string;
    variant?: "default" | "warning" | "danger";
}

const MAIN_ID = "__main";
// The chip under a tile names who it counts as; when that is the tile's own
// name (the main profile, a separated one) it would only say it twice.
const sameName = (a: string | null | undefined, b: string | null | undefined) =>
    (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

const STATUS_TEXT: Record<HouseholdProfile["status"], string> = {
    "needs-pin": "Needs its PIN to be tracked",
    "needs-sign-in": "Needs the password to be tracked",
    own: "Separated - its own person",
    tracked: "Tracked with this person",
    untracked: "Not tracked",
};

function Mark({ profile, size }: { profile: HouseholdProfile; size: number }) {
    const dim =
        profile.status === "untracked" ||
        profile.status === "needs-pin" ||
        profile.status === "needs-sign-in";
    // Their picture on the server, where it has one (server/utils/serverAvatars.js).
    if (profile.avatarUrl) {
        return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
                alt=""
                aria-hidden
                className={`shrink-0 rounded-full object-cover ${dim ? "opacity-40 grayscale" : ""}`}
                height={size}
                src={avatarThumbUrl(profile.avatarUrl, size > 48 ? "lg" : "sm")}
                style={{ height: size, width: size }}
                width={size}
            />
        );
    }
    return (
        <span
            aria-hidden
            className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${dim ? "opacity-40 grayscale" : ""}`}
            style={{
                background:
                    "linear-gradient(135deg, rgba(170, 92, 195, 0.25) 0%, rgba(0, 164, 220, 0.22) 100%)",
                boxShadow: "inset 0 0 0 1.5px rgba(0, 164, 220, 0.35)",
                color: "rgb(167, 214, 240)",
                fontSize: Math.round(size * 0.4),
                height: size,
                width: size,
            }}
        >
            {profile.name.trim().charAt(0).toUpperCase()}
        </span>
    );
}

export function HouseholdCard({
    userId,
    personName,
    kindLabel,
    onPeopleChanged,
    embedded = false,
    onProfilesChanged,
    limits,
}: {
    /** The person whose sign-in the household was found on. */
    userId: string;
    personName: string;
    /** AIOStreams or AIOMetadata. */
    kindLabel: string;
    onPeopleChanged?: () => void;
    /** Inside HouseholdsCard: no card or collapse of its own, just this person's section. */
    embedded?: boolean;
    /** The Users page's overview of who has limits, for each tile's Limits pill. */
    limits?: Record<string, LimitsSummary>;
    /** Told whenever this household's profiles change, so HouseholdsCard's summary keeps up. */
    onProfilesChanged?: (profiles: HouseholdProfile[]) => void;
}) {
    // What this browser last saw, so the card is there with the page instead of
    // popping in after it; the load below refreshes it in place.
    const [profiles, setProfiles] = useState<HouseholdProfile[] | null>(
        () =>
            api.peekGet<{ profiles: HouseholdProfile[] }>(
                `/jellyfin/users/${encodeURIComponent(userId)}/household`
            )?.profiles ?? null
    );
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [pending, setPending] = useState<PendingAction | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [placement, setPlacement] = useState<Placement | null>(null);
    const [signingIn, setSigningIn] = useState<HouseholdProfile | null>(null);
    const [password, setPassword] = useState("");
    const [pin, setPin] = useState("");
    // Adding household users and changing PINs (server/utils/aioHousehold.js,
    // aiometadataHousehold.js): only for someone added with their configuration
    // password - and PINs on AIOMetadata only once it has them.
    const [canManage, setCanManage] = useState(false);
    const [canPin, setCanPin] = useState(false);
    const [serverKind, setServerKind] = useState<string | null>(null);
    // A protected AIOStreams takes new household users, PINs and sign-in
    // addresses only on its own page: this is that page.
    const [managedOn, setManagedOn] = useState<string | null>(null);
    // The configuration's main user, shown first like the Nuvio card's main profile.
    const [main, setMain] = useState<{
        name: string;
        avatarUrl: string | null;
        limitId: string;
    } | null>(null);
    const [adding, setAdding] = useState(false);
    const [newName, setNewName] = useState("");
    const [newPin, setNewPin] = useState("");
    const [newHistory, setNewHistory] = useState<"own" | "shared">("own");
    const [pinFor, setPinFor] = useState<HouseholdProfile | null>(null);
    const [changedPin, setChangedPin] = useState("");
    // Household users kept separate, each with a sign-in address of their own
    // (AIOStreams only), by profile id.
    const [personal, setPersonal] = useState<Record<string, HouseholdPersonal>>({});
    const [newSeparate, setNewSeparate] = useState(false);
    const [addressFor, setAddressFor] = useState<HouseholdProfile | null>(null);
    const popoverRef = useRef<HTMLDivElement>(null);
    const closeMenu = useCallback(() => {
        setSelected(null);
        setPlacement(null);
    }, []);
    // TV: the remote stays inside a tile's menu while it is open, OK presses its rows, Back closes it.
    const isTV = useIsTV();
    useTVModal(isTV && selected !== null && placement !== null, popoverRef, closeMenu, true);

    const load = useCallback(async () => {
        try {
            const h = await api.getHousehold(userId);
            setProfiles(h.profiles);
            setCanManage(!!h.canManage);
            setCanPin(!!h.canPin);
            setServerKind(h.kind);
            setPersonal(h.personal || {});
            setManagedOn(h.managedOn || null);
            setMain(h.main || null);
            return h;
        } catch {
            setProfiles(null);
            return null;
        }
    }, [userId]);
    useEffect(() => {
        if (profiles) {
            onProfilesChanged?.(profiles);
        }
    }, [profiles, onProfilesChanged]);
    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        if (selected === null) {
            return;
        }
        const onDown = (e: MouseEvent) => {
            if (popoverRef.current?.contains(e.target as Node)) {
                return;
            }
            // A press on a tile opens or closes its own menu - except on its Limits pill.
            const target = e.target as HTMLElement;
            if (
                target?.closest?.("[data-household-tile]") &&
                !target.closest("[data-tile-limits]")
            ) {
                return;
            }
            closeMenu();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                closeMenu();
            }
        };
        // Capture: pills (Limits and the rest) stop their presses from going
        // further, and a press on one still has to close the menu.
        window.addEventListener("mousedown", onDown, true);
        window.addEventListener("keydown", onKey);
        window.addEventListener("scroll", closeMenu, true);
        window.addEventListener("resize", closeMenu);
        return () => {
            window.removeEventListener("mousedown", onDown, true);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("scroll", closeMenu, true);
            window.removeEventListener("resize", closeMenu);
        };
    }, [selected, closeMenu]);

    const openMenu = (id: string, tile: HTMLElement) => {
        if (selected === id) {
            closeMenu();
            return;
        }
        const circle =
            (
                tile.querySelector("[data-household-circle]") as HTMLElement | null
            )?.getBoundingClientRect() || tile.getBoundingClientRect();
        setSelected(id);
        setPlacement(placeUnder(circle, profiles?.find((p) => p.id === id)?.ownRows ? 270 : 200));
    };
    const perform = async (
        action: () => Promise<{ profiles: HouseholdProfile[] }>,
        message: string,
        peopleChange = false
    ) => {
        closeMenu();
        setBusy(true);
        try {
            const next = await action();
            setProfiles(next.profiles);
            toast.success(message);
            if (peopleChange) {
                onPeopleChanged?.();
            }
        } catch (e) {
            toast.error(readErrorMessage(e, "Could not change that"));
        } finally {
            setBusy(false);
            setPending(null);
        }
    };

    // "Their own rows": the menu stays open so the switch is seen to move. If AIOStreams
    // can't take it now the choice is kept and SlickSync tries again on its own.
    const changeOwnRows = async (p: HouseholdProfile, on: boolean) => {
        setBusy(true);
        try {
            const next = await api.setHouseholdOwnRows(p.id, on);
            setProfiles(next.profiles);
            if (next.error) {
                toast.error(next.error);
            } else {
                toast.success(
                    on
                        ? `${p.name} now gets their own rows`
                        : `${p.name} sees the shared rows again`
                );
            }
        } catch (e) {
            toast.error(e instanceof Error && e.message ? e.message : "Could not change that");
        } finally {
            setBusy(false);
        }
    };

    const separate = (p: HouseholdProfile) =>
        setPending({
            confirmText: "Separate",
            description: `${p.name} becomes its own person on the Users list, with everything watched on the ${p.name} profile so far, and is read with its own sign-in from now on. You can merge it back any time.`,
            run: () =>
                perform(() => api.separateHouseholdProfile(p.id), `${p.name} is separated`, true),
            title: `Separate ${p.name}?`,
        });

    const mergeBack = (p: HouseholdProfile) =>
        setPending({
            confirmText: "Merge back",
            description: `Everything ${p.person?.username || p.name} recorded becomes part of ${personName}'s history again, labeled as the ${p.name} profile, and they leave the Users list. You can separate it again at any time.`,
            run: () =>
                perform(
                    () => api.mergeHouseholdProfileBack(p.id),
                    `${p.name} merged back into ${personName}`,
                    true
                ),
            title: `Merge ${p.person?.username || p.name} back into ${personName}?`,
            variant: "warning",
        });

    const stopTracking = (p: HouseholdProfile) =>
        setPending({
            confirmText: "Stop tracking",
            description: `Nothing watched on ${p.name} is recorded from now on - no history, watch time or stats. What it has already recorded stays where it is.`,
            run: () =>
                perform(
                    () => api.trackHouseholdProfile(p.id, false),
                    `${p.name} is no longer tracked`
                ),
            title: `Stop tracking ${p.name}?`,
        });

    const submitSignIn = async () => {
        if (!signingIn) {
            return;
        }
        setBusy(true);
        try {
            const next = await api.signInHouseholdProfile(signingIn.id, {
                password,
                pin: pin.trim() || undefined,
            });
            setProfiles(next.profiles);
            toast.success(`${signingIn.name} is tracked`);
            setSigningIn(null);
            setPassword("");
            setPin("");
        } catch (e) {
            toast.error(readErrorMessage(e, "Could not sign that profile in"));
        } finally {
            setBusy(false);
        }
    };

    const submitAdd = async () => {
        setBusy(true);
        try {
            const name = newName.trim();
            const separateNow = newSeparate && serverKind !== "aiometadata";
            const next = await api.addHouseholdUser(userId, {
                history: newHistory,
                name,
                pin: newPin.trim() || null,
                ...(separateNow ? { separate: true } : {}),
            });
            setProfiles(next.profiles);
            toast.success(
                next.tracked
                    ? `${name} added and tracked`
                    : `${name} added - sign them in to track them`
            );
            setAdding(false);
            setNewName("");
            setNewPin("");
            setNewHistory("own");
            setNewSeparate(false);
            // Their address is what they need next: show it.
            if (separateNow) {
                const h = await load();
                const added = h?.profiles.find((p) => p.name === name);
                if (added) {
                    setAddressFor(added);
                }
            }
        } catch (e) {
            toast.error(readErrorMessage(e, "Could not add them"));
        } finally {
            setBusy(false);
        }
    };

    const submitPin = async (value: string | null) => {
        if (!pinFor) {
            return;
        }
        setBusy(true);
        try {
            const next = await api.setHouseholdPin(pinFor.id, value);
            setProfiles(next.profiles);
            toast.success(value ? `${pinFor.name}'s PIN changed` : `${pinFor.name} has no PIN now`);
            if (!next.tracked) {
                toast.error(`Sign ${pinFor.name} in again to keep tracking them`);
            }
            setPinFor(null);
            setChangedPin("");
        } catch (e) {
            toast.error(readErrorMessage(e, "Could not change the PIN"));
        } finally {
            setBusy(false);
        }
    };

    // Keep someone separate, stop, or renew their address. The address window
    // comes back afterwards, showing what it is now.
    const changeAddress = async (p: HouseholdProfile, mode: "on" | "off" | "renew") => {
        setBusy(true);
        try {
            const next = await api.setHouseholdPersonalAddress(p.id, mode);
            setProfiles(next.profiles);
            setPersonal((prev) => ({ ...prev, [p.id]: next.personal }));
            toast.success(
                mode === "off"
                    ? `${p.name} is no longer kept separate`
                    : mode === "renew"
                      ? `${p.name} has a new address`
                      : `${p.name} is kept separate`
            );
        } catch (e) {
            toast.error(readErrorMessage(e, "Could not change that"));
        } finally {
            setBusy(false);
            setPending(null);
            setAddressFor(p);
        }
    };

    const askAddress = (p: HouseholdProfile, mode: "off" | "renew") => {
        setAddressFor(null);
        setPending(
            mode === "off"
                ? {
                      back: () => setAddressFor(p),
                      confirmText: "Stop keeping separate",
                      description: `${p.name} shows up with everyone else again, and their own sign-in address stops working. Anyone using it has to sign in at the usual address instead.`,
                      run: () => changeAddress(p, "off"),
                      title: `Stop keeping ${p.name} separate?`,
                      variant: "warning",
                  }
                : {
                      back: () => setAddressFor(p),
                      confirmText: "New address",
                      description: `${p.name} gets a new sign-in address. The old one stops working, so give them the new one and they have to sign in again with it.`,
                      run: () => changeAddress(p, "renew"),
                      title: `Give ${p.name} a new address?`,
                      variant: "warning",
                  }
        );
    };

    const copyAddress = async (url: string) => {
        if (await copyToClipboard(url)) {
            toast.success("Address copied");
        } else {
            toast.error("Couldn’t copy the address", { line: "Select it and copy it by hand." });
        }
    };

    if (!profiles || (profiles.length === 0 && !canManage)) {
        return null;
    }
    // Only AIOStreams has personal addresses; the sign-in must give SlickSync the configuration.
    const canSeparate = canManage && serverKind !== "aiometadata";
    const addressInfo = addressFor ? personal[addressFor.id] : undefined;

    const sel = profiles.find((p) => p.id === selected) || null;
    const tracked = profiles.filter((p) => p.status === "tracked").length;
    // The main profile counts too, as it does on the Nuvio card.
    const shownCount = profiles.length + (main ? 1 : 0);
    const shownTracked = tracked + (main ? 1 : 0);
    const isOpen = embedded || open;

    const body = (
        <>
            {embedded ? (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h4 className="truncate font-semibold text-default text-sm">{personName}</h4>
                    <Badge
                        size="sm"
                        variant={kindLabel === "AIOMetadata" ? "aiometadata" : "aiostreams"}
                    >
                        {kindLabel}
                    </Badge>
                    <span className="text-muted text-xs">
                        {shownCount} {shownCount === 1 ? "profile" : "profiles"} · {shownTracked}{" "}
                        tracked with {personName}
                    </span>
                </div>
            ) : (
                <div className="flex items-center gap-3">
                    <button
                        aria-expanded={open}
                        className="flex min-w-0 flex-1 items-center justify-between gap-4 text-left"
                        onClick={() => {
                            setOpen((o) => !o);
                            closeMenu();
                        }}
                        type="button"
                    >
                        <div className="min-w-0">
                            <h3 className="font-semibold text-base text-default">
                                {kindLabel} household{" "}
                                <span className="font-normal text-muted">· {personName}</span>
                            </h3>
                            <p className="mt-0.5 text-muted text-xs">
                                {open
                                    ? `Everyone else on ${personName}'s ${kindLabel} sign-in counts as ${personName} until you separate them`
                                    : `${shownCount} ${shownCount === 1 ? "profile" : "profiles"} · ${shownTracked} tracked with ${personName}`}
                            </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                            {!open && (
                                <span className="flex items-center gap-1.5">
                                    {profiles.slice(0, 6).map((p) => (
                                        <Mark key={p.id} profile={p} size={26} />
                                    ))}
                                </span>
                            )}
                            <ChevronDownIcon
                                className="h-5 w-5 text-muted transition-transform"
                                style={{ transform: open ? "rotate(180deg)" : "none" }}
                            />
                        </div>
                    </button>
                    {open && (
                        <Link
                            aria-label="How profiles work"
                            className="shrink-0 text-muted transition-colors hover:text-default"
                            href="/guides/add-jellyfin-account"
                            title="How profiles work"
                        >
                            <QuestionMarkCircleIcon className="h-5 w-5" />
                        </Link>
                    )}
                </div>
            )}

            {isOpen && (
                <div
                    className={`${embedded ? "mt-3" : "mt-5"} grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6`}
                >
                    {main && (
                        <div className="flex min-w-0 flex-col items-center pb-2">
                            <div
                                className={`group flex w-full min-w-0 cursor-pointer flex-col items-center gap-2 rounded-2xl px-2 pt-4 pb-2 transition-colors ${
                                    selected === MAIN_ID
                                        ? "bg-surface-hover ring-1 ring-primary/50"
                                        : "hover:bg-surface-hover"
                                }`}
                                data-action-area=""
                                data-household-main
                                data-household-tile
                            >
                                <button
                                    aria-expanded={selected === MAIN_ID}
                                    aria-haspopup="menu"
                                    className="flex min-w-0 max-w-full flex-col items-center gap-2 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    data-extended-action=""
                                    onClick={(event) => {
                                        const tile = event.currentTarget.parentElement;
                                        if (tile) {
                                            openMenu(MAIN_ID, tile);
                                        }
                                    }}
                                    type="button"
                                >
                                    <span
                                        className="relative transition-transform group-hover:scale-105"
                                        data-household-circle
                                    >
                                        <Mark
                                            profile={{
                                                avatarUrl: main.avatarUrl,
                                                id: MAIN_ID,
                                                name: main.name,
                                                person: null,
                                                status: "tracked",
                                            }}
                                            size={64}
                                        />
                                        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-primary-solid px-1.5 py-0.5 font-semibold text-[9px] text-white uppercase tracking-wide">
                                            Main
                                        </span>
                                    </span>
                                    <span className="max-w-full truncate font-medium text-default text-sm">
                                        {main.name}
                                    </span>
                                </button>
                                <span className="inline-flex max-w-full" data-tile-limits>
                                    <LimitsButton
                                        id={main.limitId}
                                        name={personName}
                                        summary={limits?.[main.limitId] || null}
                                    />
                                </span>
                                {!sameName(personName, main.name) && (
                                    <span className="inline-flex max-w-full items-center truncate rounded-full bg-surface-hover px-2 py-0.5 text-[11px] text-default">
                                        {personName}
                                    </span>
                                )}
                                <span className="text-[11px] text-subtle">Main profile</span>
                            </div>
                        </div>
                    )}
                    {profiles.map((p) => {
                        const isSelected = p.id === selected;
                        const caption =
                            p.status === "own"
                                ? p.person?.username || "Its own person"
                                : p.status === "tracked"
                                  ? personName
                                  : p.status === "untracked"
                                    ? "Not tracked"
                                    : p.status === "needs-pin"
                                      ? "Needs its PIN"
                                      : "Needs the password";
                        const subline =
                            p.status === "own"
                                ? "Separated"
                                : p.status === "tracked"
                                  ? "Merged"
                                  : null;
                        return (
                            // The tile: picture and name, its Limits pill, then who it
                            // counts as - only when that is someone else - and how. The
                            // picture and name are the button (keyboard, remote); a press
                            // anywhere else on the tile opens its menu too, except on Limits.
                            <div className="flex min-w-0 flex-col items-center pb-2" key={p.id}>
                                <div
                                    className={`group flex w-full min-w-0 cursor-pointer flex-col items-center gap-2 rounded-2xl px-2 pt-4 pb-2 transition-colors ${
                                        isSelected
                                            ? "bg-surface-hover ring-1 ring-primary/50"
                                            : "hover:bg-surface-hover"
                                    }`}
                                    data-action-area=""
                                    data-household-tile
                                >
                                    <button
                                        aria-expanded={isSelected}
                                        aria-haspopup="menu"
                                        className="flex min-w-0 max-w-full flex-col items-center gap-2 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        data-extended-action=""
                                        onClick={(event) => {
                                            const tile = event.currentTarget.parentElement;
                                            if (tile) {
                                                openMenu(p.id, tile);
                                            }
                                        }}
                                        type="button"
                                    >
                                        <span
                                            className="relative transition-transform group-hover:scale-105"
                                            data-household-circle
                                        >
                                            <Mark profile={p} size={64} />
                                            {p.status === "untracked" && (
                                                <span className="absolute inset-0 flex items-center justify-center">
                                                    <EyeSlashIcon className="h-6 w-6 text-muted" />
                                                </span>
                                            )}
                                            {(p.status === "needs-pin" ||
                                                p.status === "needs-sign-in") && (
                                                <span className="absolute inset-0 flex items-center justify-center">
                                                    <KeyIcon className="h-6 w-6 text-muted" />
                                                </span>
                                            )}
                                        </span>
                                        <span className="max-w-full truncate font-medium text-default text-sm">
                                            {p.name}
                                        </span>
                                    </button>
                                    {p.limitId && (
                                        <span className="inline-flex max-w-full" data-tile-limits>
                                            <LimitsButton
                                                id={p.limitId}
                                                name={p.name}
                                                summary={limits?.[p.limitId] || null}
                                            />
                                        </span>
                                    )}
                                    {!sameName(caption, p.name) && (
                                        <span
                                            className={`inline-flex max-w-full items-center truncate rounded-full bg-surface-hover px-2 py-0.5 text-[11px] ${subline ? "text-default" : "text-muted"}`}
                                        >
                                            {caption}
                                        </span>
                                    )}
                                    {subline && (
                                        <span className="text-[11px] text-subtle">{subline}</span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                    {canManage && managedOn && (
                        <a
                            className="group flex flex-col items-center gap-2 rounded-2xl px-2 py-4 transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            href={managedOn}
                            onClick={closeMenu}
                            rel="noopener noreferrer"
                            target="_blank"
                        >
                            <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-default border-dashed text-muted transition-colors group-hover:text-default">
                                <ArrowTopRightOnSquareIcon className="h-6 w-6" />
                            </span>
                            <span className="text-center font-medium text-default text-sm">
                                Add on {kindLabel}
                            </span>
                            <span className="inline-flex items-center rounded-full bg-surface-hover px-2 py-0.5 text-[11px] text-muted">
                                Profile
                            </span>
                        </a>
                    )}
                    {canManage && !managedOn && (
                        <button
                            className="group flex flex-col items-center gap-2 rounded-2xl px-2 py-4 transition-colors hover:bg-surface-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            onClick={() => {
                                closeMenu();
                                setAdding(true);
                            }}
                            type="button"
                        >
                            <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-default border-dashed text-muted transition-colors group-hover:text-default">
                                <PlusIcon className="h-6 w-6" />
                            </span>
                            <span className="font-medium text-default text-sm">Add</span>
                            <span className="inline-flex items-center rounded-full bg-surface-hover px-2 py-0.5 text-[11px] text-muted">
                                Profile
                            </span>
                        </button>
                    )}
                </div>
            )}

            {isOpen && canManage && managedOn && (
                <p className="mt-1 text-muted text-xs">
                    Your {kindLabel} only takes new profiles, PINs and sign-in addresses on its own
                    page, under <span className="text-default">AIOStreams app → Profiles</span>.
                    They show up here by themselves.
                </p>
            )}

            {selected === MAIN_ID &&
                main &&
                placement &&
                typeof document !== "undefined" &&
                createPortal(
                    <motion.div
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        className="popup-panel fixed z-[9999] rounded-2xl p-1.5"
                        initial={{ opacity: 0, scale: 0.97, y: placement.above ? 4 : -4 }}
                        ref={popoverRef}
                        role="menu"
                        style={{
                            bottom: placement.bottom,
                            left: placement.left,
                            top: placement.top,
                            transformOrigin: `${placement.arrowX}px ${placement.above ? "100%" : "0%"}`,
                            width: POPOVER_WIDTH,
                        }}
                        transition={{ duration: 0.12 }}
                    >
                        <span
                            aria-hidden
                            className="popup-caret absolute h-3 w-3 rotate-45 bg-surface"
                            style={{
                                left: placement.arrowX - 6,
                                ...(placement.above
                                    ? { borderBottomWidth: 1, borderRightWidth: 1, bottom: -6 }
                                    : { borderLeftWidth: 1, borderTopWidth: 1, top: -6 }),
                            }}
                        />
                        <div className="mb-1 border-default border-b px-3 pt-2 pb-2">
                            <p className="truncate font-semibold text-default text-sm">
                                {main.name}
                            </p>
                            <p className="mt-0.5 text-muted text-xs">
                                {personName}&apos;s main profile
                            </p>
                        </div>
                        <Link
                            autoFocus
                            className={MENU_ITEM}
                            href={`/users/${userId}`}
                            onClick={closeMenu}
                        >
                            <ArrowTopRightOnSquareIcon className="h-4 w-4 text-muted" />{" "}
                            <span className="truncate">Open {personName}</span>
                        </Link>
                        <p className="px-3 py-2 text-subtle text-xs">
                            The main profile always stays its own person.
                        </p>
                    </motion.div>,
                    document.body
                )}

            {sel &&
                placement &&
                typeof document !== "undefined" &&
                createPortal(
                    <motion.div
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        className="popup-panel fixed z-[9999] rounded-2xl p-1.5"
                        initial={{ opacity: 0, scale: 0.97, y: placement.above ? 4 : -4 }}
                        ref={popoverRef}
                        role="menu"
                        style={{
                            bottom: placement.bottom,
                            left: placement.left,
                            top: placement.top,
                            transformOrigin: `${placement.arrowX}px ${placement.above ? "100%" : "0%"}`,
                            width: POPOVER_WIDTH,
                        }}
                        transition={{ duration: 0.12 }}
                    >
                        <span
                            aria-hidden
                            className="popup-caret absolute h-3 w-3 rotate-45 bg-surface"
                            style={{
                                left: placement.arrowX - 6,
                                ...(placement.above
                                    ? { borderBottomWidth: 1, borderRightWidth: 1, bottom: -6 }
                                    : { borderLeftWidth: 1, borderTopWidth: 1, top: -6 }),
                            }}
                        />
                        <div className="mb-1 border-default border-b px-3 pt-2 pb-2">
                            <p className="truncate font-semibold text-default text-sm">
                                {sel.name}
                            </p>
                            <p className="mt-0.5 text-muted text-xs">
                                {STATUS_TEXT[sel.status]}
                                {personal[sel.id]?.separate ? " · Kept separate" : ""}
                            </p>
                        </div>
                        {sel.status === "tracked" && (
                            <button
                                autoFocus
                                className={MENU_ITEM}
                                onClick={() => {
                                    closeMenu();
                                    separate(sel);
                                }}
                                type="button"
                            >
                                <UserPlusIcon className="h-4 w-4 text-muted" /> Separate
                            </button>
                        )}
                        {sel.status === "own" && (
                            <button
                                autoFocus
                                className={MENU_ITEM}
                                onClick={() => {
                                    closeMenu();
                                    mergeBack(sel);
                                }}
                                type="button"
                            >
                                <ArrowsPointingInIcon className="h-4 w-4 text-muted" />{" "}
                                <span className="truncate">Merge back into {personName}</span>
                            </button>
                        )}
                        {sel.status === "tracked" && (
                            <button
                                className={MENU_ITEM}
                                onClick={() => {
                                    closeMenu();
                                    stopTracking(sel);
                                }}
                                type="button"
                            >
                                <EyeSlashIcon className="h-4 w-4 text-muted" /> Stop tracking
                            </button>
                        )}
                        {sel.status === "untracked" && (
                            <button
                                autoFocus
                                className={MENU_ITEM}
                                onClick={() =>
                                    perform(
                                        () => api.trackHouseholdProfile(sel.id, true),
                                        `${sel.name} is tracked again`
                                    )
                                }
                                type="button"
                            >
                                <EyeIcon className="h-4 w-4 text-muted" /> Track it again
                            </button>
                        )}
                        {(sel.status === "needs-pin" || sel.status === "needs-sign-in") && (
                            <button
                                autoFocus
                                className={MENU_ITEM}
                                onClick={() => {
                                    closeMenu();
                                    setSigningIn(sel);
                                }}
                                type="button"
                            >
                                <KeyIcon className="h-4 w-4 text-muted" /> Sign in
                            </button>
                        )}
                        {canPin && managedOn && (
                            <a
                                className={MENU_ITEM}
                                href={managedOn}
                                onClick={closeMenu}
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                <LockClosedIcon className="h-4 w-4 text-muted" />{" "}
                                <span className="truncate">Change PIN on {kindLabel}</span>
                                <ArrowTopRightOnSquareIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />
                            </a>
                        )}
                        {canPin && !managedOn && (
                            <button
                                className={MENU_ITEM}
                                onClick={() => {
                                    closeMenu();
                                    setPinFor(sel);
                                }}
                                type="button"
                            >
                                <LockClosedIcon className="h-4 w-4 text-muted" /> Change PIN
                            </button>
                        )}
                        {canSeparate && managedOn && (
                            <a
                                className={MENU_ITEM}
                                href={managedOn}
                                onClick={closeMenu}
                                rel="noopener noreferrer"
                                target="_blank"
                            >
                                <LinkIcon className="h-4 w-4 text-muted" />{" "}
                                <span className="truncate">Own sign-in address on {kindLabel}</span>
                                <ArrowTopRightOnSquareIcon className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />
                            </a>
                        )}
                        {canSeparate && !managedOn && (
                            <button
                                className={MENU_ITEM}
                                onClick={() => {
                                    closeMenu();
                                    setAddressFor(sel);
                                }}
                                type="button"
                            >
                                <LinkIcon className="h-4 w-4 text-muted" /> Own sign-in address
                            </button>
                        )}
                        {sel.status === "own" && sel.person && (
                            <Link
                                className={MENU_ITEM}
                                href={`/users/${sel.person.id}`}
                                onClick={closeMenu}
                            >
                                <ArrowTopRightOnSquareIcon className="h-4 w-4 text-muted" /> Open{" "}
                                {sel.person.username}
                            </Link>
                        )}
                        {sel.ownRows &&
                            (() => {
                                const { available, on, reason } = sel.ownRows;
                                // A switch that is on can always be turned off, even when it can't be turned on right now.
                                const locked = !(available || on);
                                const note = available
                                    ? "Recommendations and their own lists from AIOMetadata, in Jellyfin apps."
                                    : reason === "needs-name"
                                      ? null
                                      : reason === "protected"
                                        ? "This AIOStreams only takes this change on its own page."
                                        : reason === "several"
                                          ? "There’s more than one AIOMetadata in this AIOStreams."
                                          : "Recommendations and their own lists from AIOMetadata, in Jellyfin apps.";
                                return (
                                    <div className="mt-1 flex items-start gap-3 border-default border-t px-3 pt-2 pb-2">
                                        <Squares2X2Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                                        <div className="min-w-0 flex-1">
                                            <p
                                                className={`text-sm ${locked ? "text-muted" : "text-default"}`}
                                            >
                                                Their own rows
                                            </p>
                                            <p className="mt-0.5 text-muted text-xs">
                                                {note ?? (
                                                    <>
                                                        AIOMetadata doesn’t know “{sel.name}” yet.
                                                        Add {sel.name} under{" "}
                                                        <strong>Also known as (AIOStreams)</strong>{" "}
                                                        in AIOMetadata, then turn this on.
                                                    </>
                                                )}
                                            </p>
                                        </div>
                                        <ToggleSwitch
                                            checked={on}
                                            className="mt-0.5 shrink-0"
                                            disabled={busy || locked}
                                            onChange={() => changeOwnRows(sel, !on)}
                                            size="sm"
                                            title="Their own rows"
                                        />
                                    </div>
                                );
                            })()}
                    </motion.div>,
                    document.body
                )}

            <ConfirmModal
                confirmText={pending?.confirmText}
                description={pending?.description || ""}
                isLoading={busy}
                isOpen={!!pending}
                onClose={() => {
                    if (!busy) {
                        pending?.back?.();
                        setPending(null);
                    }
                }}
                onConfirm={() => {
                    pending?.run();
                }}
                title={pending?.title || ""}
                variant={pending?.variant || "default"}
            />

            <Modal
                isOpen={adding}
                onClose={() => {
                    if (!busy) {
                        setAdding(false);
                    }
                }}
                title={`Add someone to ${personName}'s ${kindLabel}`}
            >
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        submitAdd();
                    }}
                >
                    <p className="text-muted text-sm">
                        They show up in every {kindLabel} and Jellyfin app signed in to this
                        configuration, and are tracked here with {personName} straight away.
                    </p>
                    <div>
                        <label
                            className="mb-2 block font-medium text-default text-sm"
                            htmlFor="household-new-name"
                        >
                            Name
                        </label>
                        <input
                            className="w-full rounded-xl px-4 py-3 text-sm"
                            id="household-new-name"
                            maxLength={32}
                            onChange={(e) => setNewName(e.target.value)}
                            style={{
                                background: "var(--color-bg)",
                                border: "1px solid var(--color-surface-border)",
                                color: "var(--color-text)",
                            }}
                            value={newName}
                        />
                    </div>
                    {canPin && (
                        <div>
                            <label
                                className="mb-2 block font-medium text-default text-sm"
                                htmlFor="household-new-pin"
                            >
                                PIN{" "}
                                <span className="font-normal text-muted">
                                    (optional, 4 to 12 digits)
                                </span>
                            </label>
                            <HiddenField
                                autoComplete="new-password"
                                id="household-new-pin"
                                inputMode="numeric"
                                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                                value={newPin}
                            />
                        </div>
                    )}
                    {serverKind !== "aiometadata" && (
                        <div className="space-y-2">
                            <p className="font-medium text-default text-sm">History</p>
                            {(
                                [
                                    [
                                        "own",
                                        "Their own",
                                        "Their own Continue Watching and watched marks, and their own trackers.",
                                    ],
                                    [
                                        "shared",
                                        `Shared with ${personName}`,
                                        `One history with ${personName}, using ${personName}'s trackers.`,
                                    ],
                                ] as const
                            ).map(([value, label, hint]) => (
                                <label
                                    className="flex cursor-pointer items-start gap-2 text-sm"
                                    key={value}
                                >
                                    <input
                                        aria-label={label}
                                        checked={newHistory === value}
                                        className="mt-1"
                                        name="household-history"
                                        onChange={() => setNewHistory(value)}
                                        type="radio"
                                    />
                                    <span>
                                        <span className="text-default">{label}</span>
                                        <span className="block text-muted text-xs">{hint}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    )}
                    {serverKind !== "aiometadata" && (
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <p className="font-medium text-default text-sm">
                                    Keep this person separate
                                </p>
                                <p className="mt-0.5 text-muted text-xs">
                                    They get a sign-in address of their own and see nobody else.
                                    Others don&apos;t see them either.
                                </p>
                            </div>
                            <ToggleSwitch
                                checked={newSeparate}
                                className="mt-0.5 shrink-0"
                                disabled={busy}
                                onChange={() => setNewSeparate((v) => !v)}
                                title="Keep this person separate"
                            />
                        </div>
                    )}
                    <div className="flex justify-end gap-3">
                        <Button
                            disabled={busy}
                            onClick={() => setAdding(false)}
                            type="button"
                            variant="secondary"
                        >
                            Cancel
                        </Button>
                        <Button
                            disabled={!newName.trim()}
                            isLoading={busy}
                            type="submit"
                            variant="primary"
                        >
                            Add
                        </Button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={!!pinFor}
                onClose={() => {
                    if (!busy) {
                        setPinFor(null);
                    }
                }}
                title={pinFor ? `${pinFor.name}'s PIN` : ""}
            >
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        submitPin(changedPin.trim());
                    }}
                >
                    <p className="text-muted text-sm">
                        The new PIN works in every app straight away. SlickSync signs {pinFor?.name}{" "}
                        in once with it to keep tracking them.
                    </p>
                    <div>
                        <label
                            className="mb-2 block font-medium text-default text-sm"
                            htmlFor="household-change-pin"
                        >
                            New PIN <span className="font-normal text-muted">(4 to 12 digits)</span>
                        </label>
                        <HiddenField
                            autoComplete="new-password"
                            id="household-change-pin"
                            inputMode="numeric"
                            onChange={(e) => setChangedPin(e.target.value.replace(/\D/g, ""))}
                            value={changedPin}
                        />
                    </div>
                    <div className="flex flex-wrap justify-between gap-3">
                        <Button
                            disabled={busy}
                            onClick={() => submitPin(null)}
                            type="button"
                            variant="ghost"
                        >
                            Remove the PIN
                        </Button>
                        <div className="flex gap-3">
                            <Button
                                disabled={busy}
                                onClick={() => setPinFor(null)}
                                type="button"
                                variant="secondary"
                            >
                                Cancel
                            </Button>
                            <Button
                                disabled={changedPin.trim().length < 4}
                                isLoading={busy}
                                type="submit"
                                variant="primary"
                            >
                                Change PIN
                            </Button>
                        </div>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={!!addressFor}
                onClose={() => {
                    if (!busy) {
                        setAddressFor(null);
                    }
                }}
                title={addressFor ? `${addressFor.name}'s own sign-in address` : ""}
            >
                <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <p className="font-medium text-default text-sm">
                                Keep this person separate
                            </p>
                            <p className="mt-0.5 text-muted text-xs">
                                {addressFor?.name} gets a sign-in address of their own and sees
                                nobody else in their apps. Nobody else sees them either.
                            </p>
                        </div>
                        <ToggleSwitch
                            checked={!!addressInfo?.separate}
                            className="mt-0.5 shrink-0"
                            disabled={busy}
                            onChange={() => {
                                if (addressFor) {
                                    if (addressInfo?.separate) {
                                        askAddress(addressFor, "off");
                                    } else {
                                        changeAddress(addressFor, "on");
                                    }
                                }
                            }}
                            title="Keep this person separate"
                        />
                    </div>
                    {addressInfo?.separate && addressInfo.url && (
                        <div className="space-y-2">
                            <label
                                className="block font-medium text-default text-sm"
                                htmlFor="household-own-address"
                            >
                                Their address
                            </label>
                            <input
                                className="w-full rounded-xl px-4 py-3 text-sm"
                                id="household-own-address"
                                onFocus={(e) => e.currentTarget.select()}
                                readOnly
                                style={{
                                    background: "var(--color-bg)",
                                    border: "1px solid var(--color-surface-border)",
                                    color: "var(--color-text)",
                                }}
                                value={addressInfo.url}
                            />
                            <div className="flex flex-wrap gap-3">
                                <Button
                                    disabled={busy}
                                    onClick={() => {
                                        if (addressInfo.url) {
                                            copyAddress(addressInfo.url);
                                        }
                                    }}
                                    type="button"
                                    variant="secondary"
                                >
                                    Copy
                                </Button>
                                <Button
                                    disabled={busy}
                                    onClick={() => addressFor && askAddress(addressFor, "renew")}
                                    type="button"
                                    variant="ghost"
                                >
                                    New address
                                </Button>
                            </div>
                        </div>
                    )}
                    {addressInfo?.separate && !addressInfo.url && (
                        <div className="space-y-2">
                            <p className="text-muted text-xs">
                                They are kept separate in AIOStreams but have no address of their
                                own yet.
                            </p>
                            <Button
                                isLoading={busy}
                                onClick={() => addressFor && changeAddress(addressFor, "renew")}
                                type="button"
                                variant="secondary"
                            >
                                Give them an address
                            </Button>
                        </div>
                    )}
                    <p className="text-muted text-xs">
                        At their address they still sign in with the setup&apos;s password. If this
                        AIOStreams allows PIN sign-in and their PIN has 6 or more digits, the PIN
                        alone is enough. A new address, or switching this off, stops the old address
                        working.
                    </p>
                    <div className="flex justify-end gap-3">
                        <Button
                            disabled={busy}
                            onClick={() => setAddressFor(null)}
                            type="button"
                            variant="secondary"
                        >
                            Done
                        </Button>
                    </div>
                </div>
            </Modal>

            <Modal
                isOpen={!!signingIn}
                onClose={() => {
                    if (!busy) {
                        setSigningIn(null);
                    }
                }}
                title={signingIn ? `Sign in ${signingIn.name}` : ""}
            >
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        submitSignIn();
                    }}
                >
                    <p className="text-muted text-sm">
                        {signingIn?.status === "needs-pin"
                            ? `${signingIn?.name} has a PIN. Enter the configuration password and their PIN once, and SlickSync keeps a sign-in for them - neither is stored.`
                            : `Enter the configuration password once, and SlickSync keeps a sign-in for ${signingIn?.name} - the password is not stored.`}
                    </p>
                    <div>
                        <label
                            className="mb-2 block font-medium text-default text-sm"
                            htmlFor="household-password"
                        >
                            Configuration password
                        </label>
                        <HiddenField
                            autoComplete="current-password"
                            id="household-password"
                            onChange={(e) => setPassword(e.target.value)}
                            value={password}
                        />
                    </div>
                    {signingIn?.status === "needs-pin" && (
                        <div>
                            <label
                                className="mb-2 block font-medium text-default text-sm"
                                htmlFor="household-pin"
                            >
                                {signingIn.name}&apos;s PIN
                            </label>
                            <HiddenField
                                autoComplete="off"
                                id="household-pin"
                                inputMode="numeric"
                                onChange={(e) => setPin(e.target.value)}
                                value={pin}
                            />
                        </div>
                    )}
                    <div className="flex justify-end gap-3">
                        <Button
                            disabled={busy}
                            onClick={() => setSigningIn(null)}
                            type="button"
                            variant="secondary"
                        >
                            Cancel
                        </Button>
                        <Button isLoading={busy} type="submit" variant="primary">
                            Sign in
                        </Button>
                    </div>
                </form>
            </Modal>
        </>
    );

    return embedded ? <div>{body}</div> : <Card padding="lg">{body}</Card>;
}

/**
 * Everyone's AIOStreams and AIOMetadata household profiles in one card, the
 * way "Nuvio profiles" is one card: collapsed by default, each person's
 * household its own section inside. Shows only when someone has a household.
 */
export function HouseholdsCard({
    owners,
    onPeopleChanged,
    limits,
}: {
    owners: { id: string; name: string; kindLabel: string }[];
    onPeopleChanged?: () => void;
    limits?: Record<string, LimitsSummary>;
}) {
    const [open, setOpen] = useState(false);
    const [manageable, setManageable] = useState<Record<string, boolean>>({});
    const [byOwner, setByOwner] = useState<Record<string, HouseholdProfile[]>>(() =>
        Object.fromEntries(
            owners.map((o) => [
                o.id,
                api.peekGet<{ profiles: HouseholdProfile[] }>(
                    `/jellyfin/users/${encodeURIComponent(o.id)}/household`
                )?.profiles ?? [],
            ])
        )
    );
    const ownerKey = owners.map((o) => o.id).join(",");
    useEffect(() => {
        let live = true;
        Promise.all(
            owners.map((o) =>
                api
                    .getHousehold(o.id)
                    .then((h) => [o.id, h.profiles || [], !!h.canManage] as const)
                    .catch(() => [o.id, [] as HouseholdProfile[], false] as const)
            )
        ).then((rows) => {
            if (!live) {
                return;
            }
            setByOwner(Object.fromEntries(rows.map(([id, profiles]) => [id, profiles])));
            setManageable(Object.fromEntries(rows.map(([id, , can]) => [id, can])));
        });
        return () => {
            live = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ownerKey]);
    const update = useCallback((id: string, profiles: HouseholdProfile[]) => {
        setByOwner((prev) => (prev[id] === profiles ? prev : { ...prev, [id]: profiles }));
    }, []);

    const withHousehold = owners.filter(
        (o) => (byOwner[o.id] || []).length > 0 || manageable[o.id]
    );
    if (withHousehold.length === 0) {
        return null;
    }
    const all = withHousehold.flatMap((o) => byOwner[o.id]);
    // Each of them also has their main profile, the first tile on their card.

    return (
        <Card padding="lg">
            <div className="flex items-center gap-3">
                <button
                    aria-expanded={open}
                    className="flex min-w-0 flex-1 items-center justify-between gap-4 text-left"
                    onClick={() => setOpen((o) => !o)}
                    type="button"
                >
                    <div className="min-w-0">
                        <h3 className="font-semibold text-base text-default">
                            AIOStreams &amp; AIOMetadata profiles
                        </h3>
                        <p className="mt-0.5 truncate text-muted text-xs">
                            {open
                                ? "Everyone else on an AIOStreams or AIOMetadata sign-in counts as that person until you separate them"
                                : `${all.length + withHousehold.length} ${all.length + withHousehold.length === 1 ? "profile" : "profiles"} · ${withHousehold.length === 1 ? withHousehold[0].name : `${withHousehold.length} people`}`}
                        </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                        {!open && (
                            <span className="flex items-center gap-1.5">
                                {all.slice(0, 6).map((p) => (
                                    <Mark key={p.id} profile={p} size={26} />
                                ))}
                            </span>
                        )}
                        <ChevronDownIcon
                            className="h-5 w-5 text-muted transition-transform"
                            style={{ transform: open ? "rotate(180deg)" : "none" }}
                        />
                    </div>
                </button>
                {open && (
                    <Link
                        aria-label="How profiles work"
                        className="shrink-0 text-muted transition-colors hover:text-default"
                        href="/guides/add-jellyfin-account"
                        title="How profiles work"
                    >
                        <QuestionMarkCircleIcon className="h-5 w-5" />
                    </Link>
                )}
            </div>
            <Glide open={open}>
                <div className="mt-5 space-y-6">
                    {withHousehold.map((o) => (
                        <HouseholdCard
                            embedded
                            key={o.id}
                            kindLabel={o.kindLabel}
                            limits={limits}
                            onPeopleChanged={onPeopleChanged}
                            onProfilesChanged={(p) => update(o.id, p)}
                            personName={o.name}
                            userId={o.id}
                        />
                    ))}
                </div>
            </Glide>
        </Card>
    );
}
