"use client";

// A person's accounts on the Jellyfin servers given to their groups on the
// Addons page (server/utils/jellyfinHouseholdServers.js). Signing in on any
// Jellyfin app: Quick Connect there, then the code goes in here. Apps without
// Quick Connect use the account name and the password SlickSync made it with.
// Renders nothing for someone with no such server.

import { ClipboardDocumentIcon, EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { useEffect, useState } from "react";
import { JellyfinLogo } from "@/components/jellyfin/JellyfinLogo";
import { Button, Card } from "@/components/ui";
import { toast } from "@/components/ui/Toast";
import { api, type PersonHouseholdServer } from "@/lib/api";

const APPS = ["Odin", "Swiftfin", "Infuse", "Findroid"];

function ServerRow({
    personId,
    personName,
    server,
}: {
    personId: string;
    personName: string;
    server: PersonHouseholdServer;
}) {
    const [code, setCode] = useState("");
    const [approving, setApproving] = useState(false);
    const [password, setPassword] = useState<string | null>(null);
    const [revealing, setRevealing] = useState(false);
    const from = server.groups.length
        ? ` · from the ${server.groups.join(", ")} group${server.groups.length > 1 ? "s" : ""}`
        : "";

    const approve = async (e?: React.FormEvent) => {
        e?.preventDefault();
        setApproving(true);
        try {
            await api.approveHouseholdServerCode(server.id, personId, code);
            toast.success("Approved", { line: `The app is signed in as ${server.userName}.` });
            setCode("");
        } catch (err) {
            toast.error((err as Error)?.message || "Could not approve the code");
        } finally {
            setApproving(false);
        }
    };

    const reveal = async () => {
        if (password !== null) {
            setPassword(null);
            return;
        }
        setRevealing(true);
        try {
            const r = await api.householdServerPassword(server.id, personId);
            setPassword(r.password);
        } catch (err) {
            toast.error((err as Error)?.message || "Could not show the password");
        } finally {
            setRevealing(false);
        }
    };

    return (
        <div
            className="rounded-2xl border border-default p-4"
            style={{ background: "color-mix(in srgb, var(--color-surface) 55%, transparent)" }}
        >
            <div className="flex items-center gap-3">
                <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                    style={{ background: "#000b25", border: "1px solid rgba(120,130,220,.35)" }}
                >
                    <JellyfinLogo size={24} />
                </span>
                <div className="min-w-0">
                    <div className="truncate font-semibold text-default">{server.name}</div>
                    <div className="text-muted text-sm">
                        {server.waiting ? (
                            <>Gets an account on the next sync{from}</>
                        ) : (
                            <>
                                {personName}&apos;s account:{" "}
                                <b className="text-default">{server.userName}</b>
                                {from}
                            </>
                        )}
                    </div>
                </div>
            </div>
            {!server.waiting && (
                <>
                    <div className="my-3 flex flex-wrap gap-2">
                        {APPS.map((a) => (
                            <span
                                className="rounded-full bg-surface-hover px-2.5 py-1 text-default text-xs"
                                key={a}
                            >
                                {a}
                            </span>
                        ))}
                        <span className="rounded-full bg-surface-hover px-2.5 py-1 text-muted text-xs">
                            and other Jellyfin apps
                        </span>
                    </div>
                    <p className="text-muted text-sm">
                        Signing in on a new app: choose Quick Connect there, then type the code it
                        shows here.
                    </p>
                    <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={approve}>
                        <input
                            aria-label={`Quick Connect code for ${server.name}`}
                            autoComplete="one-time-code"
                            className="min-w-[140px] flex-1 rounded-xl border border-default bg-[var(--color-bg)] px-4 py-2.5 font-bold text-base text-default tracking-[0.2em] placeholder:font-normal placeholder:text-subtle placeholder:tracking-normal"
                            inputMode="numeric"
                            onChange={(e) =>
                                setCode(e.target.value.replace(/[^\d ]/g, "").slice(0, 12))
                            }
                            placeholder="Code"
                            value={code}
                        />
                        <Button
                            disabled={code.replace(/\D/g, "").length < 4}
                            isLoading={approving}
                            type="submit"
                            variant="primary"
                        >
                            Approve
                        </Button>
                    </form>
                    {server.hasPassword ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-default border-t pt-3 text-muted text-sm">
                            <span className="min-w-0">
                                App without Quick Connect? Sign in with{" "}
                                <b className="text-default">{server.userName}</b> and{" "}
                                {password === null ? (
                                    "the password"
                                ) : (
                                    <code className="select-all rounded-md bg-surface-hover px-1.5 py-0.5 text-default">
                                        {password}
                                    </code>
                                )}
                                .
                            </span>
                            <span className="ml-auto flex gap-2">
                                {password !== null && (
                                    <Button
                                        leftIcon={<ClipboardDocumentIcon className="h-4 w-4" />}
                                        onClick={() => {
                                            navigator.clipboard?.writeText(password).then(
                                                () => toast.success("Copied"),
                                                () => undefined
                                            );
                                        }}
                                        size="sm"
                                        variant="ghost"
                                    >
                                        Copy
                                    </Button>
                                )}
                                <Button
                                    isLoading={revealing}
                                    leftIcon={
                                        password === null ? (
                                            <EyeIcon className="h-4 w-4" />
                                        ) : (
                                            <EyeSlashIcon className="h-4 w-4" />
                                        )
                                    }
                                    onClick={reveal}
                                    size="sm"
                                    variant="secondary"
                                >
                                    {password === null ? "Show password" : "Hide password"}
                                </Button>
                            </span>
                        </div>
                    ) : (
                        <p className="mt-3 border-default border-t pt-3 text-muted text-sm">
                            App without Quick Connect? This account was already on the server, so it
                            signs in with its own password.
                        </p>
                    )}
                </>
            )}
        </div>
    );
}

export function HouseholdServersTile({ userId, username }: { userId: string; username: string }) {
    const [servers, setServers] = useState<PersonHouseholdServer[] | null>(null);

    useEffect(() => {
        api.personHouseholdServers(userId)
            .then((r) => setServers(r.servers || []))
            .catch(() => setServers(null));
    }, [userId]);

    if (!servers?.length) {
        return null;
    }

    return (
        <Card padding="lg">
            <h3 className="mb-3 font-semibold text-base text-default">
                Their Jellyfin {servers.length > 1 ? "servers" : "server"}
            </h3>
            <div className="space-y-3">
                {servers.map((s) => (
                    <ServerRow key={s.id} personId={userId} personName={username} server={s} />
                ))}
            </div>
        </Card>
    );
}
