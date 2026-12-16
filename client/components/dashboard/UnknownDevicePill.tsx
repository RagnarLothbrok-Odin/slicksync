"use client";

// "Who is this?" under a Now Playing card for a stream from an address that
// isn't the household's (server/utils/unknownDevices.js). It opens in the
// same box as Sync history: when that address was first seen and how much it
// has watched, the household's people as tiles (pick one and the device's
// streams are theirs from then on), and what to do about a device nobody
// knows - change the AIOStreams password, or mark it fine.

import { type SVGProps, useRef, useState } from "react";
import { UserAvatar } from "@/components/ui";
import { HistoryPopup } from "@/components/ui/HistoryPopup";
import { toast } from "@/components/ui/Toast";
import { ActionPill } from "@/components/user/ActionPill";
import { api, type User } from "@/lib/api";

export interface UnknownDevice {
    address: string;
    aiostreamsPage: string | null;
    firstSeen: string;
    titles: number;
}

export function QuestionGlyph(props: SVGProps<SVGSVGElement>) {
    return (
        <svg
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
            viewBox="0 0 24 24"
            {...props}
        >
            <path d="M8.8 8.6a3.3 3.3 0 1 1 4.9 2.9c-1 .55-1.7 1.25-1.7 2.4v.4" />
            <path d="M12 18.4h.01" />
        </svg>
    );
}

/** The "?" picture in place of a person's, on the card's who-line. */
export function UnknownDeviceMark() {
    return (
        <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-warning"
            style={{
                background: "color-mix(in srgb, var(--color-warning) 14%, transparent)",
                border: "1.5px dashed currentColor",
            }}
        >
            <QuestionGlyph className="h-3.5 w-3.5" />
        </span>
    );
}

const dateText = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
        ? "-"
        : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

export function UnknownDevicePill({ device }: { device: UnknownDevice }) {
    const button = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const [people, setPeople] = useState<User[] | null>(null);
    const [busy, setBusy] = useState(false);

    const toggle = () => {
        setOpen((v) => !v);
        if (!people) {
            api.getUsers()
                .then(setPeople)
                .catch(() => setPeople([]));
        }
    };

    const claimFor = async (person: User) => {
        setBusy(true);
        try {
            await api.saveDeviceClaim(device.address, person.id);
            toast.success(`It’s ${person.username}`, {
                line: "What this device watches is theirs from now on.",
            });
            setOpen(false);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not save that");
        } finally {
            setBusy(false);
        }
    };

    const markFine = async () => {
        setBusy(true);
        try {
            await api.markDeviceKnown(device.address);
            toast.success("Got it", { line: "This device won’t be called unknown again." });
            setOpen(false);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not save that");
        } finally {
            setBusy(false);
        }
    };

    const titles = `${device.titles} ${device.titles === 1 ? "title" : "titles"}`;
    return (
        <span
            className="inline-flex min-w-0 max-w-full"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            role="none"
        >
            <ActionPill icon={QuestionGlyph} onClick={toggle} open={open} ref={button} tone="warn">
                Who is this?
            </ActionPill>
            <HistoryPopup
                anchor={() => button.current?.getBoundingClientRect() ?? null}
                line="It is streaming with your AIOStreams login from an internet address none of your people use."
                onClose={() => setOpen(false)}
                open={open}
                pointer="start"
                title="Unknown device"
            >
                <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                        <div
                            className="rounded-xl px-3 py-2"
                            style={{ background: "var(--color-surface-hover)" }}
                        >
                            <p className="text-[11px] text-subtle">First seen</p>
                            <p className="font-medium text-default text-sm">
                                {dateText(device.firstSeen)}
                            </p>
                        </div>
                        <div
                            className="rounded-xl px-3 py-2"
                            style={{ background: "var(--color-surface-hover)" }}
                        >
                            <p className="text-[11px] text-subtle">Watched since</p>
                            <p className="font-medium text-default text-sm">{titles}</p>
                        </div>
                    </div>
                    <div className="space-y-2">
                        <p className="font-semibold text-default text-xs">
                            Is it one of your people?
                        </p>
                        {people === null ? (
                            <p className="text-muted text-xs">Loading…</p>
                        ) : people.length === 0 ? (
                            <p className="text-muted text-xs">No people to pick from.</p>
                        ) : (
                            <div className="grid grid-cols-2 gap-2">
                                {people.map((p) => (
                                    <button
                                        className="flex min-w-0 items-center gap-2 rounded-xl border border-default px-2.5 py-2 text-left text-default text-xs hover:border-primary/50 disabled:opacity-60"
                                        disabled={busy}
                                        key={p.id}
                                        onClick={() => claimFor(p)}
                                        style={{ background: "var(--color-surface-hover)" }}
                                        type="button"
                                    >
                                        <UserAvatar
                                            colorIndex={p.colorIndex}
                                            email={p.email}
                                            name={p.username}
                                            size="xs"
                                            src={
                                                p.useGravatar
                                                    ? undefined
                                                    : (p.avatarUrl ?? undefined)
                                            }
                                            useGravatar={p.useGravatar}
                                            userId={p.id}
                                        />
                                        <span className="truncate">{p.username}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <p className="text-[11px] text-subtle">
                            Pick them and what this device watches is theirs from now on.
                        </p>
                    </div>
                    <div
                        className="space-y-2 pt-3"
                        style={{ borderTop: "1px solid var(--color-surface-border)" }}
                    >
                        <p className="font-semibold text-default text-xs">Don’t know it?</p>
                        <p className="text-muted text-xs">
                            Change your AIOStreams password. Everything signed in with the old one
                            stops, your own apps too, until they get the new one.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {device.aiostreamsPage && (
                                <a
                                    className="rounded-lg px-3 py-1.5 font-semibold text-white text-xs"
                                    href={device.aiostreamsPage}
                                    rel="noopener noreferrer"
                                    style={{ background: "var(--color-primary)" }}
                                    target="_blank"
                                >
                                    Open AIOStreams
                                </a>
                            )}
                            <button
                                className="rounded-lg border border-default px-3 py-1.5 text-default text-xs disabled:opacity-60"
                                disabled={busy}
                                onClick={markFine}
                                type="button"
                            >
                                It’s fine, don’t ask again
                            </button>
                        </div>
                    </div>
                </div>
            </HistoryPopup>
        </span>
    );
}
