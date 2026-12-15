"use client";

// "Change your own picture", on a person's Settings page: their avatar is the
// button (with a pencil on it) and opens a popup beside it with Colour, Image
// link, Upload and - for a Nuvio sign-in - Nuvio Covers. The picture is kept by
// SlickSync, so it is the same for a Stremio, Nuvio, Jellyfin or AIOStreams
// person. Saving goes through the person's own sign-in; the server only ever
// changes their row.

import { PencilIcon, PhotoIcon } from "@heroicons/react/24/solid";
import { useCallback, useEffect, useRef, useState } from "react";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { useTVStops } from "@/components/tv/useTVModal";
import { Avatar, AvatarColorSwatches, Button, Input } from "@/components/ui";
import { toast } from "@/components/ui/Toast";
import { AnchoredPopup } from "@/components/user/AnchoredPopup";
import { useUserAuth } from "@/lib/hooks/useUserAuth";
import { type NuvioCoversPage, userAvatar } from "@/lib/user-api";

type Tab = "color" | "url" | "upload" | "nuvio";
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

function sizeLabel(bytes: number) {
    return bytes >= 1024 * 1024
        ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
        : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ProfilePictureEditor({ name, email }: { name: string; email?: string }) {
    const { userInfo } = useUserAuth();
    const rowRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const toggle = () => setOpen((o) => !o);
    // On a TV the Change picture button is the remote's stop (the avatar beside
    // it opens the same popup, so one stop is enough).
    const tvStop = useTVStops();
    const changeButton = (
        <Button
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={toggle}
            size="md"
            type="button"
            variant="secondary"
        >
            Change picture
        </Button>
    );

    return (
        <div className="flex flex-wrap items-center gap-4" ref={rowRef}>
            <button
                aria-expanded={open}
                aria-haspopup="dialog"
                aria-label="Change picture"
                className="relative shrink-0 rounded-full"
                onClick={toggle}
                type="button"
            >
                <Avatar
                    className="h-[72px] w-[72px]"
                    colorIndex={userInfo?.colorIndex || 0}
                    email={email}
                    name={name}
                    showRing
                    size="xl"
                    src={userInfo?.avatarUrl || undefined}
                    useGravatar={userInfo?.useGravatar}
                />
                <span
                    aria-hidden
                    className="absolute -right-0.5 -bottom-0.5 flex h-[26px] w-[26px] items-center justify-center rounded-full border-2"
                    style={{ background: "var(--color-primary)", borderColor: "var(--color-bg)" }}
                >
                    <PencilIcon className="h-3 w-3 text-white" />
                </span>
            </button>
            <div className="min-w-[120px] flex-1">
                <h3
                    className="break-words font-semibold text-xl"
                    style={{ color: "var(--color-text)" }}
                >
                    {name}
                </h3>
                <p className="break-all text-sm" style={{ color: "var(--color-text-muted)" }}>
                    {email}
                </p>
            </div>
            {tvStop ? (
                <TVFocusable onEnterPress={toggle}>{changeButton}</TVFocusable>
            ) : (
                changeButton
            )}
            {open && (
                <PicturePopup
                    anchorRef={rowRef}
                    email={email}
                    name={name}
                    onClose={() => setOpen(false)}
                />
            )}
        </div>
    );
}

function PicturePopup({
    anchorRef,
    name,
    email,
    onClose,
}: {
    anchorRef: React.RefObject<HTMLElement | null>;
    name: string;
    email?: string;
    onClose: () => void;
}) {
    const { userId, authKey, provider, userInfo, applyUserInfo } = useUserAuth();
    const isNuvio = provider === "nuvio";
    const current = userInfo?.avatarUrl || null;
    const [tab, setTab] = useState<Tab>(current ? "url" : "color");
    const [color, setColor] = useState(userInfo?.colorIndex || 0);
    const [link, setLink] = useState(current && /^https?:/i.test(current) ? current : "");
    const [file, setFile] = useState<File | null>(null);
    const [filePreview, setFilePreview] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!file) {
            setFilePreview(null);
            return;
        }
        const url = URL.createObjectURL(file);
        setFilePreview(url);
        return () => URL.revokeObjectURL(url);
    }, [file]);

    // What the circle at the top shows: whatever the open tab would save.
    const preview =
        tab === "url"
            ? link.trim() || undefined
            : tab === "upload"
              ? filePreview || undefined
              : undefined;
    const previewColor = tab === "color" ? color : userInfo?.colorIndex || 0;

    const chooseFile = (picked: File | undefined) => {
        if (!picked) {
            return;
        }
        if (!TYPES.includes(picked.type)) {
            toast.error("Choose a JPEG, PNG, GIF or WEBP picture");
            return;
        }
        if (picked.size > MAX_BYTES) {
            toast.error("That picture is over 5 MB");
            return;
        }
        setFile(picked);
    };

    const done = (patch: { avatarUrl?: string | null; colorIndex?: number }) => {
        applyUserInfo(patch);
        toast.success("Picture updated");
        onClose();
    };

    const save = async () => {
        if (!(userId && authKey) || saving) {
            return;
        }
        setSaving(true);
        try {
            if (tab === "color") {
                const r = await userAvatar.update(userId, authKey, {
                    avatarUrl: null,
                    colorIndex: color,
                });
                done({ avatarUrl: r.avatarUrl, colorIndex: r.colorIndex });
            } else if (tab === "upload") {
                if (!file) {
                    toast.error("Choose a picture first");
                    return;
                }
                const r = await userAvatar.upload(userId, authKey, file);
                done({ avatarUrl: r.avatarUrl });
            } else {
                if (!link.trim()) {
                    toast.error("Paste a link to a picture first");
                    return;
                }
                const r = await userAvatar.update(userId, authKey, { avatarUrl: link.trim() });
                done({ avatarUrl: r.avatarUrl });
            }
        } catch (e) {
            toast.error((e as Error)?.message || "Could not change your picture");
        } finally {
            setSaving(false);
        }
    };

    const tabs: { id: Tab; label: string }[] = [
        { id: "color", label: "Color" },
        { id: "url", label: "Image link" },
        { id: "upload", label: "Upload" },
        ...(isNuvio ? [{ id: "nuvio" as Tab, label: "Nuvio Covers" }] : []),
    ];

    return (
        <AnchoredPopup
            anchorRef={anchorRef}
            onClose={onClose}
            remote
            title="Change picture"
            width={360}
        >
            <div className="flex items-center gap-3.5">
                <Avatar
                    className="h-[72px] w-[72px] shrink-0"
                    colorIndex={previewColor}
                    email={email}
                    name={name}
                    size="xl"
                    src={preview}
                />
                <p className="text-[13px]" style={{ color: "var(--color-text-muted)" }}>
                    {tab === "color"
                        ? "Initial on the color you pick."
                        : "An animated picture keeps moving everywhere it shows."}
                </p>
            </div>

            <div
                aria-label="Picture source"
                className="my-3 flex gap-1 rounded-full p-1"
                role="tablist"
                style={{ background: "var(--color-surface-elevated)" }}
            >
                {tabs.map((t) => (
                    <button
                        aria-selected={tab === t.id}
                        className={`min-w-0 flex-1 whitespace-nowrap rounded-full px-2 py-1.5 font-medium text-[13px] transition-colors ${tab === t.id ? "bg-surface-hover text-default" : "text-muted hover:text-default"}`}
                        data-mh-chip=""
                        // On a TV the remote starts on the chosen tab, not on the corner X.
                        data-tv-initial={tab === t.id ? "" : undefined}
                        key={t.id}
                        onClick={() => setTab(t.id)}
                        role="tab"
                        type="button"
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {tab === "color" && (
                <div>
                    <p className="mb-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                        Pick a color
                    </p>
                    <AvatarColorSwatches onChange={setColor} value={color} />
                </div>
            )}

            {tab === "url" && (
                <div>
                    <label
                        className="mb-1.5 block text-xs"
                        htmlFor="picture-link"
                        style={{ color: "var(--color-text-muted)" }}
                    >
                        Link to a picture or a .gif
                    </label>
                    <Input
                        id="picture-link"
                        inputMode="url"
                        onChange={(e) => setLink(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                save();
                            }
                        }}
                        placeholder="https://example.com/me.gif"
                        type="url"
                        value={link}
                    />
                    <p className="mt-1.5 text-xs" style={{ color: "var(--color-text-subtle)" }}>
                        A .gif plays animated. Any direct image link works.
                    </p>
                </div>
            )}

            {tab === "upload" && (
                <div>
                    <input
                        accept={TYPES.join(",")}
                        className="hidden"
                        data-testid="picture-file"
                        onChange={(e) => {
                            chooseFile(e.target.files?.[0]);
                            e.target.value = "";
                        }}
                        ref={fileRef}
                        type="file"
                    />
                    <button
                        className="flex w-full items-center gap-3 rounded-xl border border-default border-dashed px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                        onClick={() => fileRef.current?.click()}
                        type="button"
                    >
                        <PhotoIcon className="h-6 w-6 shrink-0 text-muted" />
                        <span className="min-w-0">
                            <span className="block font-medium text-default text-sm">
                                {file ? "Choose a different picture" : "Choose a picture or .gif"}
                            </span>
                            <span className="block truncate text-muted text-xs">
                                {file
                                    ? `${file.name} · ${sizeLabel(file.size)}`
                                    : "JPEG, PNG, GIF or WEBP, up to 5 MB"}
                            </span>
                        </span>
                    </button>
                </div>
            )}

            {tab === "nuvio" && isNuvio && (
                <NuvioCovers
                    onPick={(url) => {
                        setLink(url);
                        setTab("url");
                    }}
                />
            )}

            {tab !== "nuvio" && (
                <Button
                    className="mt-3 w-full"
                    disabled={tab === "upload" && !file}
                    isLoading={saving}
                    onClick={save}
                    size="md"
                    type="button"
                    variant="primary"
                >
                    Save
                </Button>
            )}
        </AnchoredPopup>
    );
}

// nuvio.tv's public cover gallery. A pick fills the Image link tab, so the
// person sees it in the circle before saving.
function NuvioCovers({ onPick }: { onPick: (url: string) => void }) {
    const { userId, authKey } = useUserAuth();
    const [items, setItems] = useState<NuvioCoversPage["items"]>([]);
    const [page, setPage] = useState(0);
    const [more, setMore] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(
        async (next: number) => {
            if (!(userId && authKey)) {
                return;
            }
            setLoading(true);
            setError(null);
            try {
                const data = await userAvatar.nuvioCovers(userId, authKey, { page: next });
                setItems((prev) => (next === 1 ? data.items : [...prev, ...data.items]));
                setMore(!!data.pagination?.hasNextPage);
                setPage(next);
            } catch (e) {
                setError((e as Error)?.message || "Could not load covers");
            } finally {
                setLoading(false);
            }
        },
        [userId, authKey]
    );

    useEffect(() => {
        void load(1);
    }, [load]);

    return (
        <div>
            <p className="mb-2 text-xs" style={{ color: "var(--color-text-muted)" }}>
                Covers from nuvio.tv
            </p>
            {error ? (
                <p className="py-3 text-center text-error text-xs">{error}</p>
            ) : (
                <div className="grid max-h-[220px] grid-cols-4 gap-2 overflow-y-auto">
                    {items.map((cover) => (
                        <button
                            className="aspect-square overflow-hidden rounded-lg border border-default hover:ring-2 hover:ring-[var(--color-primary)] focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                            data-mh-chip=""
                            key={cover.id}
                            onClick={() => onPick(cover.image_url)}
                            title={cover.title || "Use this cover"}
                            type="button"
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                alt={cover.title || ""}
                                className="h-full w-full object-cover"
                                height={300}
                                loading="lazy"
                                src={cover.image_url}
                                width={200}
                            />
                        </button>
                    ))}
                    {loading &&
                        Array.from({ length: 8 }).map((_, i) => (
                            <div
                                className="aspect-square animate-pulse rounded-lg"
                                key={`s${i}`}
                                style={{ background: "var(--color-surface-elevated)" }}
                            />
                        ))}
                </div>
            )}
            {!(loading || error) && more && (
                <Button
                    className="mt-2 w-full"
                    onClick={() => load(page + 1)}
                    size="sm"
                    type="button"
                    variant="ghost"
                >
                    Show more
                </Button>
            )}
        </div>
    );
}
