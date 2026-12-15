"use client";
import {
    CheckIcon,
    ClipboardDocumentIcon,
    ExclamationTriangleIcon,
    KeyIcon,
    LinkIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PasswordToggleButton } from "@/components/ui/Input";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { copyToClipboard } from "@/lib/clipboard";
import { readErrorMessage } from "@/lib/errors";
import { useBackCloses } from "@/lib/hooks/useBackCloses";
import { providerTypeLabel } from "@/lib/providers";

interface AccountModalProps {
    accountInfo: {
        uuid?: string | null;
        email?: string | null;
        linkedProvider?: "stremio" | "nuvio" | null;
    };
    isOpen: boolean;
    onAccountUpdated: () => void;
    onClose: () => void;
}

type ModalView =
    | "main" // Show options based on account type
    | "unlink-stremio" // Confirm: keep UUID only
    | "unlink-uuid" // Confirm: keep Stremio only
    | "set-credentials" // Add/change UUID + password
    | "link-stremio" // Link Stremio via OAuth (redirects to login)
    | "success"; // Show result (e.g., UUID)

/**
 * Account management modal for the PanelSwitcher dropdown.
 * Allows users to manage their auth methods (UUID/Stremio linking).
 */
export function AccountModal({
    isOpen,
    onClose,
    accountInfo,
    onAccountUpdated,
}: AccountModalProps) {
    const fieldId1 = useId();
    // Pages and cards → Back closes the open window.
    useBackCloses(isOpen, onClose);
    const [mounted, setMounted] = useState(false);
    useEffect(() => {
        setMounted(true);
    }, []);

    const [view, setView] = useState<ModalView>("main");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [passwordVisible, setPasswordVisible] = useState(false);
    const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);

    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [resultUuid, setResultUuid] = useState<string | null>(null);
    const [resultMessage, setResultMessage] = useState<string>("");
    const [copied, setCopied] = useState(false);

    const hasUuid = !!accountInfo.uuid;
    const hasStremio = !!accountInfo.email;
    const hasBoth = hasUuid && hasStremio;
    // Stremio and Nuvio admin-login both write to the same shared `email`
    // column - there's only one "linked identity" slot, so hasStremio really
    // means "some provider is linked". linkedProvider says which one.
    // Fallback to 'stremio' for accounts linked before this field existed.
    const linkedProvider: "stremio" | "nuvio" =
        accountInfo.linkedProvider === "nuvio" ? "nuvio" : "stremio";
    const providerLabel = providerTypeLabel(linkedProvider);

    const resetState = () => {
        setView("main");
        setPassword("");
        setConfirmPassword("");

        setError(null);
        setIsLoading(false);
        setResultUuid(null);
        setResultMessage("");
        setCopied(false);
    };

    const handleClose = () => {
        resetState();
        onClose();
    };

    // Dialog a11y: Escape closes, focus moves in on open and back on close.
    const dialogRef = useRef<HTMLDivElement>(null);
    const handleCloseRef = useRef(handleClose);
    handleCloseRef.current = handleClose;
    useEffect(() => {
        if (!isOpen) {
            return;
        }
        const previouslyFocused = document.activeElement as HTMLElement | null;
        dialogRef.current?.focus();
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                handleCloseRef.current();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            previouslyFocused?.focus?.();
        };
    }, [isOpen]);

    // Keep UUID only — remove Stremio
    const handleUnlinkStremio = async () => {
        if (!password) {
            setError("Password is required");
            return;
        }
        setError(null);
        setIsLoading(true);
        try {
            const result = await api.unlinkStremio(password);
            setResultUuid(result.uuid);
            setResultMessage(result.message);
            setView("success");
            onAccountUpdated();
            toast.success(`${providerLabel} unlinked — UUID only`);
        } catch (err) {
            setError(readErrorMessage(err, "Failed to unlink Stremio"));
        } finally {
            setIsLoading(false);
        }
    };

    // Keep Stremio only — remove UUID
    const handleUnlinkUuid = async () => {
        setError(null);
        setIsLoading(true);
        try {
            const result = await api.unlinkUuid();
            setResultMessage(result.message);
            setView("success");
            onAccountUpdated();
            toast.success(`UUID removed — ${providerLabel} only`);
        } catch (err) {
            setError(readErrorMessage(err, "Failed to remove UUID"));
        } finally {
            setIsLoading(false);
        }
    };

    // Set/change UUID + password
    const handleSetCredentials = async () => {
        if (!password || password.length < 4) {
            setError("Password must be at least 4 characters");
            return;
        }
        if (password !== confirmPassword) {
            setError("Passwords do not match");
            return;
        }
        setError(null);
        setIsLoading(true);
        try {
            const result = await api.setCredentials(password);
            setResultUuid(result.uuid);
            setResultMessage(result.message);
            setView("success");
            onAccountUpdated();
            toast.success(hasUuid ? "Password updated" : "UUID & password set");
        } catch (err) {
            setError(readErrorMessage(err, "Failed to set credentials"));
        } finally {
            setIsLoading(false);
        }
    };

    const handleCopyUuid = (uuid: string) => {
        copyToClipboard(uuid);
        setCopied(true);
        toast.success("UUID copied to clipboard");
        setTimeout(() => setCopied(false), 2000);
    };

    // Link Stremio — redirect to login page with admin Stremio mode
    const handleLinkStremio = () => {
        // The login page already supports Stremio login for admin accounts.
        // When they log in with Stremio there, it links to their account.
        window.location.href = "/login?mode=admin&linkStremio=1";
    };

    // Link Nuvio — same idea as handleLinkStremio, the login page's admin
    // Nuvio tab (server/routes/publicAuth.js's /auth/nuvio-login) already
    // does the actual account-linking; this button was simply never added
    // here. Note the real precondition that route enforces: it requires a
    // managed User with this same email already connected to Nuvio - unlike
    // Stremio linking, it can't create that link from a bare login alone.
    const handleLinkNuvio = () => {
        window.location.href = "/login?mode=admin&linkNuvio=1";
    };

    const renderMain = () => (
        <div className="space-y-3">
            {/* Current status */}
            <div
                className="space-y-2 rounded-xl p-4"
                style={{
                    backgroundColor: "var(--color-bg-subtle)",
                    border: "1px solid var(--color-surface-border)",
                }}
            >
                <div className="flex items-center gap-2">
                    <div className={`h-2 w-2 rounded-full ${hasUuid ? "bg-success" : "dot-off"}`} />
                    <span className="text-sm" style={{ color: "var(--color-text)" }}>
                        {/* Full value lives on the Settings page now (with a copy
                            button) - this is just the linking-status indicator that
                            decides which buttons render below, not a lookup spot. */}
                        UUID:{" "}
                        {hasUuid ? (
                            <span style={{ color: "var(--color-success)" }}>Set</span>
                        ) : (
                            <span style={{ color: "var(--color-text-muted)" }}>Not set</span>
                        )}
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <div
                        className={`h-2 w-2 rounded-full ${hasStremio && linkedProvider === "stremio" ? "bg-success" : "dot-off"}`}
                    />
                    <span className="text-sm" style={{ color: "var(--color-text)" }}>
                        Stremio:{" "}
                        {hasStremio && linkedProvider === "stremio" ? (
                            <span className="opacity-70">{accountInfo.email}</span>
                        ) : (
                            <span style={{ color: "var(--color-text-muted)" }}>Unlinked</span>
                        )}
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <div
                        className={`h-2 w-2 rounded-full ${hasStremio && linkedProvider === "nuvio" ? "bg-success" : "dot-off"}`}
                    />
                    <span className="text-sm" style={{ color: "var(--color-text)" }}>
                        Nuvio:{" "}
                        {hasStremio && linkedProvider === "nuvio" ? (
                            <span className="opacity-70">{accountInfo.email}</span>
                        ) : (
                            <span style={{ color: "var(--color-text-muted)" }}>Unlinked</span>
                        )}
                    </span>
                </div>
            </div>

            {/* Actions based on account type */}
            {hasBoth && (
                <>
                    <button
                        className="flex w-full items-center gap-3 rounded-xl px-4 py-3 transition-all duration-200"
                        onClick={() => {
                            setView("unlink-uuid");
                            setError(null);
                            setPassword("");
                        }}
                        onMouseEnter={(e) => {
                            (e.currentTarget as HTMLButtonElement).style.borderColor =
                                "var(--color-warning)";
                        }}
                        onMouseLeave={(e) => {
                            (e.currentTarget as HTMLButtonElement).style.borderColor =
                                "var(--color-surface-border)";
                        }}
                        style={{
                            backgroundColor: "var(--color-bg-subtle)",
                            border: "1px solid var(--color-surface-border)",
                            color: "var(--color-text)",
                        }}
                        type="button"
                    >
                        <ExclamationTriangleIcon
                            className="h-5 w-5"
                            style={{ color: "var(--color-warning)" }}
                        />
                        <div className="text-left">
                            <p className="font-medium text-sm">Keep {providerLabel} Only</p>
                            <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                                Remove UUID & password - {providerLabel} becomes your only way in
                            </p>
                        </div>
                    </button>

                    <button
                        className="flex w-full items-center gap-3 rounded-xl px-4 py-3 transition-all duration-200"
                        onClick={() => {
                            setView("unlink-stremio");
                            setError(null);
                            setPassword("");
                        }}
                        onMouseEnter={(e) => {
                            (e.currentTarget as HTMLButtonElement).style.borderColor =
                                "var(--color-primary)";
                        }}
                        onMouseLeave={(e) => {
                            (e.currentTarget as HTMLButtonElement).style.borderColor =
                                "var(--color-surface-border)";
                        }}
                        style={{
                            backgroundColor: "var(--color-bg-subtle)",
                            border: "1px solid var(--color-surface-border)",
                            color: "var(--color-text)",
                        }}
                        type="button"
                    >
                        <KeyIcon className="h-5 w-5" style={{ color: "var(--color-primary)" }} />
                        <div className="text-left">
                            <p className="font-medium text-sm">Keep UUID Only</p>
                            <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                                Unlink {providerLabel} account, keep your password as a fallback
                            </p>
                        </div>
                    </button>
                </>
            )}

            {/* Stremio-only: add credentials */}
            {hasStremio && !hasUuid && (
                <button
                    className="flex w-full items-center gap-3 rounded-xl px-4 py-3 transition-all duration-200"
                    onClick={() => {
                        setView("set-credentials");
                        setError(null);
                        setPassword("");
                        setConfirmPassword("");
                    }}
                    onMouseEnter={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor =
                            "var(--color-primary)";
                    }}
                    onMouseLeave={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor =
                            "var(--color-surface-border)";
                    }}
                    style={{
                        backgroundColor: "var(--color-bg-subtle)",
                        border: "1px solid var(--color-surface-border)",
                        color: "var(--color-text)",
                    }}
                    type="button"
                >
                    <KeyIcon className="h-5 w-5" style={{ color: "var(--color-primary)" }} />
                    <div className="text-left">
                        <p className="font-medium text-sm">Add UUID & Password</p>
                        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                            Enable credential-based login
                        </p>
                    </div>
                </button>
            )}

            {/* UUID-only: link Stremio */}
            {hasUuid && !hasStremio && (
                <button
                    className="flex w-full items-center gap-3 rounded-xl px-4 py-3 transition-all duration-200"
                    onClick={handleLinkStremio}
                    onMouseEnter={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor =
                            "var(--color-primary)";
                    }}
                    onMouseLeave={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor =
                            "var(--color-surface-border)";
                    }}
                    style={{
                        backgroundColor: "var(--color-bg-subtle)",
                        border: "1px solid var(--color-surface-border)",
                        color: "var(--color-text)",
                    }}
                    type="button"
                >
                    <LinkIcon
                        className="h-5 w-5 shrink-0"
                        style={{ color: "var(--color-primary)" }}
                    />
                    <div className="text-left">
                        <p className="font-medium text-sm">Link Stremio</p>
                        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                            Connect your Stremio account
                        </p>
                    </div>
                </button>
            )}

            {/* UUID-only: link Nuvio - requires a managed user with this
                same email already connected to Nuvio, unlike Stremio's
                linking which can create that link from a bare login. */}
            {hasUuid && !hasStremio && (
                <>
                    <button
                        className="flex w-full items-center gap-3 rounded-xl px-4 py-3 transition-all duration-200"
                        onClick={handleLinkNuvio}
                        onMouseEnter={(e) => {
                            (e.currentTarget as HTMLButtonElement).style.borderColor =
                                "var(--color-primary)";
                        }}
                        onMouseLeave={(e) => {
                            (e.currentTarget as HTMLButtonElement).style.borderColor =
                                "var(--color-surface-border)";
                        }}
                        style={{
                            backgroundColor: "var(--color-bg-subtle)",
                            border: "1px solid var(--color-surface-border)",
                            color: "var(--color-text)",
                        }}
                        type="button"
                    >
                        <LinkIcon
                            className="h-5 w-5 shrink-0"
                            style={{ color: "var(--color-primary)" }}
                        />
                        <div className="text-left">
                            <p className="font-medium text-sm">Link Nuvio</p>
                            <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                                Sign in to the admin dashboard with Nuvio instead of a password
                            </p>
                        </div>
                    </button>
                    <p className="px-1 text-xs" style={{ color: "var(--color-text-subtle)" }}>
                        Requires a managed user with this same email already connected to Nuvio.
                    </p>
                </>
            )}

            {/* Change password (always shown when UUID exists) */}
            {hasUuid && (
                <button
                    className="flex w-full items-center gap-3 rounded-xl px-4 py-3 transition-all duration-200"
                    onClick={() => {
                        setView("set-credentials");
                        setError(null);
                        setPassword("");
                        setConfirmPassword("");
                    }}
                    onMouseEnter={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor =
                            "var(--color-text-muted)";
                    }}
                    onMouseLeave={(e) => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor =
                            "var(--color-surface-border)";
                    }}
                    style={{
                        backgroundColor: "var(--color-bg-subtle)",
                        border: "1px solid var(--color-surface-border)",
                        color: "var(--color-text)",
                    }}
                    type="button"
                >
                    <KeyIcon className="h-5 w-5" style={{ color: "var(--color-text-muted)" }} />
                    <div className="text-left">
                        <p className="font-medium text-sm">Change Password</p>
                        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                            Update your UUID password
                        </p>
                    </div>
                </button>
            )}
        </div>
    );

    const renderUnlinkStremio = () => (
        <div className="space-y-4">
            <div
                className="flex items-start gap-3 rounded-xl p-4"
                style={{ backgroundColor: "var(--color-warning-muted, rgba(245, 158, 11, 0.1))" }}
            >
                <ExclamationTriangleIcon
                    className="mt-0.5 h-5 w-5 flex-shrink-0"
                    style={{ color: "var(--color-warning)" }}
                />
                <div>
                    <p className="font-medium text-sm" style={{ color: "var(--color-text)" }}>
                        Keep UUID Only
                    </p>
                    <p className="mt-1 text-xs" style={{ color: "var(--color-text-muted)" }}>
                        This will unlink your {providerLabel} account. You&apos;ll only be able to
                        log in with your UUID and password.
                    </p>
                    <p
                        className="mt-2 font-mono text-xs"
                        style={{ color: "var(--color-text-muted)" }}
                    >
                        Your UUID: {accountInfo.uuid}
                    </p>
                </div>
            </div>

            <div>
                <label
                    className="mb-1.5 block font-medium text-xs"
                    htmlFor={`${fieldId1}-1`}
                    style={{ color: "var(--color-text-muted)" }}
                >
                    Enter your password to confirm
                </label>
                <div className="relative">
                    <input
                        className={`w-full rounded-xl py-2.5 pr-12 pl-4 text-sm focus:outline-none ${error ? "bd-err" : "bd-ok"}`}
                        id={`${fieldId1}-1`}
                        onChange={(e) => {
                            setPassword(e.target.value);
                            setError(null);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                handleUnlinkStremio();
                            }
                        }}
                        placeholder="Password"
                        style={{
                            backgroundColor: "var(--color-bg-subtle)",
                            color: "var(--color-text)",
                        }}
                        type={passwordVisible ? "text" : "password"}
                        value={password}
                    />
                    <PasswordToggleButton
                        onToggle={() => setPasswordVisible((v) => !v)}
                        visible={passwordVisible}
                    />
                </div>
                {error && (
                    <p className="mt-1.5 text-xs" style={{ color: "var(--color-error)" }}>
                        {error}
                    </p>
                )}
            </div>

            <div className="flex gap-2">
                <button
                    className="flex-1 rounded-xl py-2.5 font-medium text-sm transition-all"
                    onClick={() => setView("main")}
                    style={{
                        backgroundColor: "var(--color-bg-subtle)",
                        border: "1px solid var(--color-surface-border)",
                        color: "var(--color-text)",
                    }}
                    type="button"
                >
                    Cancel
                </button>
                <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 font-medium text-sm transition-all"
                    disabled={isLoading || !password}
                    onClick={handleUnlinkStremio}
                    style={{
                        backgroundColor: "var(--color-warning)",
                        color: "#fff",
                        opacity: isLoading || !password ? 0.6 : 1,
                    }}
                    type="button"
                >
                    {isLoading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : (
                        "Confirm"
                    )}
                </button>
            </div>
        </div>
    );

    const renderUnlinkUuid = () => (
        <div className="space-y-4">
            <div
                className="flex items-start gap-3 rounded-xl p-4"
                style={{
                    backgroundColor: "var(--color-warning-muted, rgba(245, 158, 11, 0.1))",
                    border: "1px solid var(--color-warning)",
                }}
            >
                <ExclamationTriangleIcon
                    className="mt-0.5 h-5 w-5 flex-shrink-0"
                    style={{ color: "var(--color-warning)" }}
                />
                <div>
                    <p className="font-medium text-sm" style={{ color: "var(--color-text)" }}>
                        This removes your only fallback login
                    </p>
                    <p className="mt-1 text-xs" style={{ color: "var(--color-text-muted)" }}>
                        Your UUID and password will be deleted. From then on, {providerLabel} (
                        {accountInfo.email}) is the <em>only</em> way to sign in - if{" "}
                        {providerLabel} has an outage, a bug, or your account there has an issue,
                        you will not be able to get into this admin dashboard until that's resolved
                        on their end. There is no password fallback once this is done.
                    </p>
                </div>
            </div>

            {error && (
                <p className="text-center text-sm" style={{ color: "var(--color-error)" }}>
                    {error}
                </p>
            )}

            <div className="flex gap-2">
                <button
                    className="flex-1 rounded-xl py-2.5 font-medium text-sm transition-all"
                    onClick={() => setView("main")}
                    style={{
                        backgroundColor: "var(--color-bg-subtle)",
                        border: "1px solid var(--color-surface-border)",
                        color: "var(--color-text)",
                    }}
                    type="button"
                >
                    Cancel
                </button>
                <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 font-medium text-sm transition-all"
                    disabled={isLoading}
                    onClick={handleUnlinkUuid}
                    style={{
                        backgroundColor: "var(--color-warning)",
                        color: "var(--color-bg)",
                        opacity: isLoading ? 0.6 : 1,
                    }}
                    type="button"
                >
                    {isLoading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : (
                        "Remove password anyway"
                    )}
                </button>
            </div>
        </div>
    );

    const renderSetCredentials = () => (
        <div className="space-y-4">
            <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
                {hasUuid
                    ? "Choose a new password for your account."
                    : "A UUID will be generated for you. Choose a password to enable credential-based login."}
            </p>

            <div>
                <label
                    className="mb-1.5 block font-medium text-xs"
                    htmlFor={`${fieldId1}-2`}
                    style={{ color: "var(--color-text-muted)" }}
                >
                    New Password
                </label>
                <div className="relative">
                    <input
                        className={`w-full rounded-xl py-2.5 pr-12 pl-4 text-sm focus:outline-none ${error ? "bd-err" : "bd-ok"}`}
                        id={`${fieldId1}-2`}
                        onChange={(e) => {
                            setPassword(e.target.value);
                            setError(null);
                        }}
                        placeholder="At least 4 characters"
                        style={{
                            backgroundColor: "var(--color-bg-subtle)",
                            color: "var(--color-text)",
                        }}
                        type={passwordVisible ? "text" : "password"}
                        value={password}
                    />
                    <PasswordToggleButton
                        onToggle={() => setPasswordVisible((v) => !v)}
                        visible={passwordVisible}
                    />
                </div>
            </div>

            <div>
                <label
                    className="mb-1.5 block font-medium text-xs"
                    htmlFor={`${fieldId1}-3`}
                    style={{ color: "var(--color-text-muted)" }}
                >
                    Confirm Password
                </label>
                <div className="relative">
                    <input
                        className={`w-full rounded-xl py-2.5 pr-12 pl-4 text-sm focus:outline-none ${error?.includes("match") ? "bd-err" : "bd-ok"}`}
                        id={`${fieldId1}-3`}
                        onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            setError(null);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                handleSetCredentials();
                            }
                        }}
                        placeholder="Repeat password"
                        style={{
                            backgroundColor: "var(--color-bg-subtle)",
                            color: "var(--color-text)",
                        }}
                        type={confirmPasswordVisible ? "text" : "password"}
                        value={confirmPassword}
                    />
                    <PasswordToggleButton
                        onToggle={() => setConfirmPasswordVisible((v) => !v)}
                        visible={confirmPasswordVisible}
                    />
                </div>
            </div>

            {error && (
                <p className="text-xs" style={{ color: "var(--color-error)" }}>
                    {error}
                </p>
            )}

            <div className="flex gap-2">
                <button
                    className="flex-1 rounded-xl py-2.5 font-medium text-sm transition-all"
                    onClick={() => setView("main")}
                    style={{
                        backgroundColor: "var(--color-bg-subtle)",
                        border: "1px solid var(--color-surface-border)",
                        color: "var(--color-text)",
                    }}
                    type="button"
                >
                    Cancel
                </button>
                <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 font-medium text-sm transition-all"
                    disabled={isLoading || !password || !confirmPassword}
                    onClick={handleSetCredentials}
                    style={{
                        backgroundColor: "var(--color-primary)",
                        color: "var(--color-bg)",
                        opacity: isLoading || !password || !confirmPassword ? 0.6 : 1,
                    }}
                    type="button"
                >
                    {isLoading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : hasUuid ? (
                        "Update Password"
                    ) : (
                        "Set Credentials"
                    )}
                </button>
            </div>
        </div>
    );

    const renderSuccess = () => (
        <div className="space-y-4 text-center">
            <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
                style={{ backgroundColor: "var(--color-success-muted)" }}
            >
                <CheckIcon className="h-6 w-6" style={{ color: "var(--color-success)" }} />
            </div>
            <p className="text-sm" style={{ color: "var(--color-text)" }}>
                {resultMessage}
            </p>

            {resultUuid && (
                <div
                    className="flex items-center justify-between gap-2 rounded-xl p-3"
                    style={{
                        backgroundColor: "var(--color-bg-subtle)",
                        border: "1px solid var(--color-surface-border)",
                    }}
                >
                    <div className="min-w-0 text-left">
                        <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                            Your UUID
                        </p>
                        <p
                            className="truncate font-mono text-sm"
                            style={{ color: "var(--color-text)" }}
                        >
                            {resultUuid}
                        </p>
                    </div>
                    <button
                        className="flex-shrink-0 rounded-lg p-2 transition-all"
                        onClick={() => handleCopyUuid(resultUuid)}
                        style={{ backgroundColor: "var(--color-surface-hover)" }}
                        type="button"
                    >
                        {copied ? (
                            <CheckIcon
                                className="h-4 w-4"
                                style={{ color: "var(--color-success)" }}
                            />
                        ) : (
                            <ClipboardDocumentIcon
                                className="h-4 w-4"
                                style={{ color: "var(--color-text-muted)" }}
                            />
                        )}
                    </button>
                </div>
            )}

            <button
                className="w-full rounded-xl py-2.5 font-medium text-sm transition-all"
                onClick={handleClose}
                style={{ backgroundColor: "var(--color-primary)", color: "var(--color-bg)" }}
                type="button"
            >
                Done
            </button>
        </div>
    );

    const getTitle = () => {
        switch (view) {
            case "main":
                return "Account";
            case "unlink-stremio":
                return "Keep UUID Only";
            case "unlink-uuid":
                return `Keep ${providerLabel} Only`;
            case "set-credentials":
                return hasUuid ? "Change Password" : "Add Credentials";
            case "link-stremio":
                return "Link Stremio";
            case "success":
                return "Success";
            default:
                return "Account";
        }
    };

    const modalContent = (
        <AnimatePresence>
            {isOpen && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        animate={{ opacity: 1 }}
                        className="fixed inset-0 z-[100]"
                        exit={{ opacity: 0 }}
                        initial={{ opacity: 0 }}
                        onClick={handleClose}
                        style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}
                    />

                    {/* Modal */}
                    <motion.div
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-4"
                        exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        initial={{ opacity: 0, scale: 0.95, y: 20 }}
                        transition={{ duration: 0.2 }}
                    >
                        <div
                            aria-label={getTitle()}
                            aria-modal="true"
                            className="pointer-events-auto w-full overflow-hidden rounded-2xl shadow-2xl outline-none"
                            onClick={(e) => e.stopPropagation()}
                            ref={dialogRef}
                            role="dialog"
                            style={{
                                backgroundColor: "var(--color-surface)",
                                border: "1px solid var(--color-surface-border)",
                                maxWidth: "384px",
                            }}
                            tabIndex={-1}
                        >
                            {/* Header */}
                            <div
                                className="flex items-center justify-between px-6 py-4"
                                style={{ borderBottom: "1px solid var(--color-surface-border)" }}
                            >
                                <h3
                                    className="font-semibold text-base"
                                    style={{ color: "var(--color-text)" }}
                                >
                                    {getTitle()}
                                </h3>
                                <button
                                    aria-label="Close"
                                    className="hov-surface rounded-lg p-1.5 transition-all"
                                    onClick={handleClose}
                                    style={{ color: "var(--color-text-muted)" }}
                                    type="button"
                                >
                                    <XMarkIcon className="h-5 w-5" />
                                </button>
                            </div>

                            {/* Content */}
                            <div className="px-6 py-5">
                                {view === "main" && renderMain()}
                                {view === "unlink-stremio" && renderUnlinkStremio()}
                                {view === "unlink-uuid" && renderUnlinkUuid()}
                                {view === "set-credentials" && renderSetCredentials()}
                                {view === "success" && renderSuccess()}
                            </div>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );

    if (!mounted) {
        return null;
    }
    return createPortal(modalContent, document.body);
}
