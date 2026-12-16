"use client";

// One Jellyfin collection in the v2 page design: its posters as its picture,
// Saved as its status (it saves as you go), Add titles as the one button, a
// search to add titles, the poster grid, and the catalogs it is built from as
// chips. Rename, the cover address and Remove sit in ⋯. The page owns the
// data, handlers and modals; this lays them out.

import {
    PencilSquareIcon,
    PhotoIcon,
    PlusIcon,
    Squares2X2Icon,
    TrashIcon,
    XMarkIcon,
} from "@heroicons/react/24/outline";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ArrangeBar, ArrangeButton, ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import { usePageArrangement } from "@/lib/arrange";
import { V2Button, V2Status } from "./V2Bits";
import { V2DetailHead, type V2MenuItem } from "./V2Detail";

/** The collection's picture: its first posters side by side, or its one cover. */
export function JfCollectionCover({
    posters,
    cover,
}: {
    posters: string[];
    cover?: string | null;
}) {
    const box = "w-[118px] h-16 rounded-lg shrink-0 overflow-hidden";
    if (cover) {
        return (
            <div className={`${box} bg-[var(--color-surface-hover)]`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    alt=""
                    className="h-full w-full object-cover"
                    height={300}
                    src={cover}
                    width={200}
                />
            </div>
        );
    }
    if (posters.length === 0) {
        return (
            <div
                className={`${box} flex items-center justify-center bg-[var(--color-surface-hover)]`}
            >
                <Squares2X2Icon className="h-6 w-6 text-subtle" />
            </div>
        );
    }
    return (
        <div className={`${box} flex gap-1`}>
            {posters.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    alt=""
                    className="h-full min-w-0 flex-1 rounded-md object-cover"
                    height={300}
                    key={`${src}-${i}`}
                    src={src}
                    width={200}
                />
            ))}
        </div>
    );
}

/** The catalogs a collection is built from, as chips (tap the cross to take one out), and a chip to add another. */
export function JfCatalogChips({
    chosen,
    options,
    onRemove,
    onAdd,
    note,
}: {
    chosen: { id: string; name: string }[];
    options: { id: string; name: string; titles: number }[];
    onRemove: (id: string) => void;
    onAdd: (id: string) => void;
    note?: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) {
            return;
        }
        const onDown = (e: PointerEvent) => {
            if (!ref.current?.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                setOpen(false);
            }
        };
        document.addEventListener("pointerdown", onDown);
        window.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("pointerdown", onDown);
            window.removeEventListener("keydown", onKey);
        };
    }, [open]);
    return (
        <div>
            <div className="flex flex-wrap items-center gap-2">
                {chosen.length === 0 && (
                    <span className="text-[13px] text-muted">No catalogs yet.</span>
                )}
                {chosen.map((c) => (
                    <span
                        className="v2-chip"
                        key={c.id}
                        style={{ fontSize: 13, gap: 6, padding: "4px 6px 4px 11px" }}
                    >
                        {c.name}
                        <button
                            aria-label={`Take ${c.name} out`}
                            className="arrange-icon"
                            onClick={() => onRemove(c.id)}
                            style={{ height: 20, width: 20 }}
                            title="Take this catalog out"
                            type="button"
                        >
                            <XMarkIcon className="h-3.5 w-3.5" />
                        </button>
                    </span>
                ))}
                <div className="relative" ref={ref}>
                    <button
                        aria-expanded={open}
                        aria-haspopup="menu"
                        className="v2-chip"
                        onClick={() => setOpen((v) => !v)}
                        style={{
                            borderStyle: "dashed",
                            cursor: "pointer",
                            fontSize: 13,
                            padding: "4px 11px",
                        }}
                        type="button"
                    >
                        + Add a catalog
                    </button>
                    {open && (
                        <div
                            className="arrange-menu"
                            role="menu"
                            style={{
                                left: 0,
                                maxHeight: "50vh",
                                maxWidth: "80vw",
                                overflowY: "auto",
                                position: "absolute",
                                right: "auto",
                                top: "calc(100% + 6px)",
                                width: 260,
                                zIndex: 40,
                            }}
                        >
                            {options.length === 0 ? (
                                <div className="px-3 py-2 text-[13px] text-muted">
                                    Every catalog is in already.
                                </div>
                            ) : (
                                options.map((o) => (
                                    <button
                                        className="arrange-menu-item"
                                        key={o.id}
                                        onClick={() => {
                                            setOpen(false);
                                            onAdd(o.id);
                                        }}
                                        role="menuitem"
                                        type="button"
                                    >
                                        <span className="flex-1 truncate text-left">{o.name}</span>
                                        <span className="text-[12px] text-muted">{o.titles}</span>
                                    </button>
                                ))
                            )}
                        </div>
                    )}
                </div>
            </div>
            {note && <div className="mt-2.5 text-[12.5px] text-muted">{note}</div>}
        </div>
    );
}

export function JfCollectionV2({
    isNew,
    ready,
    title,
    count,
    cover,
    creating,
    onCreate,
    onAddTitles,
    onRemove,
    search,
    titlesBody,
    titlesNote,
    catalogs,
    details,
}: {
    isNew: boolean;
    ready: boolean;
    title: string;
    count: number;
    cover: ReactNode;
    creating: boolean;
    onCreate: () => void;
    onAddTitles: () => void;
    onRemove: () => void;
    /** The search box and its results. */
    search: ReactNode;
    titlesBody: ReactNode;
    titlesNote?: string;
    catalogs: ReactNode;
    /** Name and cover address. */
    details: ReactNode;
}) {
    const arrange = usePageArrangement("jellyfin-collection", ["titles", "catalogs", "details"], {
        defaultFolded: ["details"],
    });

    const focusField = (id: string) => {
        arrange.fold("details", false);
        setTimeout(() => {
            const el = document.getElementById(id) as HTMLInputElement | null;
            el?.scrollIntoView({ block: "center" });
            el?.focus();
        }, 60);
    };

    const more: V2MenuItem[] = isNew
        ? []
        : [
              {
                  icon: <PencilSquareIcon className="h-4 w-4" />,
                  label: "Rename",
                  onClick: () => focusField("aio-col-name"),
              },
              {
                  icon: <PhotoIcon className="h-4 w-4" />,
                  label: "Cover image address",
                  onClick: () => focusField("aio-col-cover"),
              },
              {
                  danger: true,
                  disabled: !ready,
                  icon: <TrashIcon className="h-4 w-4" />,
                  label: "Remove collection",
                  onClick: onRemove,
              },
          ];

    const head = (
        <V2DetailHead
            actions={
                isNew ? (
                    <V2Button disabled={creating} onClick={onCreate} primary>
                        {creating ? "Creating" : "Create"}
                    </V2Button>
                ) : (
                    <>
                        <ArrangeButton arrange={arrange} />
                        <V2Button
                            disabled={!ready}
                            icon={<PlusIcon className="h-4 w-4" />}
                            onClick={onAddTitles}
                            primary
                        >
                            Add titles
                        </V2Button>
                    </>
                )
            }
            facts={
                isNew
                    ? "a collection in AIOStreams’ apps"
                    : `${count} title${count === 1 ? "" : "s"} · changes save as you go`
            }
            lead={cover}
            more={more}
            status={isNew ? undefined : <V2Status tone="ok">Saved</V2Status>}
            title={title}
        />
    );

    if (isNew) {
        return (
            <>
                {head}
                <div className="v2-box v2-box-pad">{details}</div>
                <p className="mt-4 text-center text-muted text-sm">
                    Name it and press Create &ndash; then search for titles to put in it.
                </p>
            </>
        );
    }

    const sections: Record<string, ReactNode> = {
        catalogs: (
            <ArrangeSection
                arrange={arrange}
                id="catalogs"
                key="catalogs"
                noun="section"
                title="Built from catalogs"
            >
                {catalogs}
            </ArrangeSection>
        ),
        details: (
            <ArrangeSection
                arrange={arrange}
                id="details"
                key="details"
                noun="section"
                title="Name and cover"
            >
                <div className="v2-box v2-box-pad">{details}</div>
            </ArrangeSection>
        ),
        titles: (
            <ArrangeSection
                arrange={arrange}
                id="titles"
                key="titles"
                meta={titlesNote}
                noun="section"
                title="In this collection"
            >
                {titlesBody}
            </ArrangeSection>
        ),
    };

    return (
        <>
            {head}
            <ArrangeBar arrange={arrange} />
            {search}
            <div className="space-y-6">{arrange.shown.map((k) => sections[k] ?? null)}</div>
            <div className="mt-4">
                <HiddenTray
                    arrange={arrange}
                    labelOf={(id) =>
                        id === "titles"
                            ? "In this collection"
                            : id === "catalogs"
                              ? "Built from catalogs"
                              : "Name and cover"
                    }
                />
            </div>
        </>
    );
}
