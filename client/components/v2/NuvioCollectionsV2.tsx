"use client";

// Nuvio Collections in the v2 page design: whose Nuvio and which profile as
// one button, Save changes as the one obvious button (the header says when
// there are unsaved changes), each collection as a section of folder tiles
// with an "Add a folder" tile. Export, import, templates, Home rows and Copy
// rows onto... sit in ⋯. The page owns the data, handlers and modals; this
// only draws them. A collection's order is real data (it is the order on the
// Nuvio home screen), so collections fold here but are moved with Move up and
// Move down in their own ⋯, not with Arrange.

import type { DragEndEvent } from "@dnd-kit/core";
import { restrictToParentElement } from "@dnd-kit/modifiers";
import { rectSortingStrategy } from "@dnd-kit/sortable";
import {
    ArrowDownIcon,
    ArrowDownTrayIcon,
    ArrowUpIcon,
    ArrowUpTrayIcon,
    Bars3BottomLeftIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    DocumentDuplicateIcon,
    ExclamationTriangleIcon,
    EyeIcon,
    FolderIcon,
    LinkIcon,
    MapPinIcon,
    PlusIcon,
    QuestionMarkCircleIcon,
    RectangleStackIcon,
    SparklesIcon,
    TrashIcon,
} from "@heroicons/react/24/outline";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
    CSS,
    closestCenter,
    DndContext,
    SortableContext,
    useSortable,
    useSortableSensors,
} from "@/components/ui";
import { Avatar } from "@/components/ui/Avatar";
import { Glide } from "@/components/ui/Glide";
import type {
    NuvioCatalogSource,
    NuvioCollection,
    NuvioCollectionFolder,
    NuvioProfile,
    User,
} from "@/lib/api";
import { useNameFolds } from "@/lib/arrange";
import { V2Button, V2Status } from "./V2Bits";
import { V2DetailHead, type V2MenuItem, V2MoreMenu, V2Tiles } from "./V2Detail";

type PreviewItems = { id: string; type: string; name: string; poster: string | null }[];

export interface NuvioV2Props {
    brokenFolderIds: Set<string>;
    collections: NuvioCollection[];
    collectionsLoading: boolean;
    describeSource: (s: NuvioCatalogSource) => {
        linked: boolean;
        addonName: string;
        found: boolean;
    };
    /** The home-row editor, drawn by the page, shown instead of the collections while editing rows. */
    editor: ReactNode;
    // ⋯ menu
    hasCollections: boolean;
    homeRowsArmed: number | null;
    homeRowsBusy: boolean;
    isDirty: boolean;
    nuvioUsers: User[];
    onAddCollection: () => void;
    onAddFolder: (collectionId: string) => void;
    onCopyCollection: (c: NuvioCollection) => void;
    onCopyRows: (profileIndex: number) => void;
    onCreateCode: () => void;
    onDeleteCollection: (collectionId: string) => void;
    onDeleteFolder: (collectionId: string, folderId: string) => void;
    onEditRows: () => void;
    onExport: () => void;
    onFolderDragEnd: (collectionId: string) => (event: DragEndEvent) => void;
    onImport: () => void;
    onOpenFolder: (collectionId: string, folderId: string) => void;
    onPasteCode: () => void;
    onPreview: (c: NuvioCollection) => void;
    onRename: (collectionId: string, title: string) => void;
    onReorder: (cIndex: number, dir: -1 | 1) => void;
    onSave: () => void;
    onSelectProfile: (userId: string, profileIndex: number) => void;
    onSelectUser: (id: string) => void;
    onTemplates: () => void;
    onTips: () => void;
    onTogglePin: (c: NuvioCollection) => void;
    onWhere: () => void;
    otherProfiles: NuvioProfile[];
    // Collections
    previewByFolder: Record<string, PreviewItems>;
    previewLoadingIds: Set<string>;
    profiles: NuvioProfile[];
    profilesLoading: boolean;
    saving: boolean;
    selectedProfileIndex: number | null;
    selectedUser: User | null;
    selectedUserId: string;
    usersLoading: boolean;
}

const TILE =
    "flex items-center gap-3 min-w-0 rounded-2xl border border-[var(--color-surface-border)] bg-[var(--color-surface)] p-2.5";
const ADD_TILE =
    "flex items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--color-surface-border)] px-3.5 py-3 min-h-[66px] text-muted hover:text-default hover:border-[var(--color-primary)] transition-colors cursor-pointer";

function profileName(p: NuvioProfile) {
    return p.name || `Profile ${p.profile_index}`;
}

/** Whose Nuvio and which profile: one button that opens the list. */
function AccountPill({ p }: { p: NuvioV2Props }) {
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

    const u = p.selectedUser;
    const uname = u?.name || u?.email || p.selectedUserId;
    const prof = p.profiles.find((x) => x.profile_index === p.selectedProfileIndex);
    const sub = prof
        ? profileName(prof)
        : p.profilesLoading
          ? "Loading profiles…"
          : "Pick a profile";

    return (
        <div className="relative inline-block max-w-full" ref={ref}>
            <button
                aria-expanded={open}
                aria-haspopup="menu"
                className="v2-btn"
                onClick={() => setOpen((v) => !v)}
                style={{ gap: 10, maxWidth: "100%", padding: "6px 12px 6px 6px" }}
                title="Switch account or profile"
                type="button"
            >
                <Avatar
                    colorIndex={u?.colorIndex}
                    email={u?.email}
                    name={uname}
                    size="sm"
                    src={u?.avatarUrl || undefined}
                    useGravatar={u?.useGravatar}
                />
                <span className="min-w-0 text-left">
                    <b className="block truncate text-[13.5px]">{uname}</b>
                    <span className="block truncate text-[12px] text-muted">{sub}</span>
                </span>
                <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted" />
            </button>
            {open && (
                <div
                    className="arrange-menu"
                    role="menu"
                    style={{
                        left: 0,
                        maxHeight: "60vh",
                        maxWidth: "86vw",
                        overflowY: "auto",
                        position: "absolute",
                        right: "auto",
                        top: "calc(100% + 6px)",
                        width: 280,
                        zIndex: 40,
                    }}
                >
                    {p.nuvioUsers.map((x) => {
                        const isSel = x.id === p.selectedUserId;
                        const name = x.name || x.email || x.id;
                        return (
                            <div key={x.id}>
                                <button
                                    className="arrange-menu-item"
                                    onClick={() => {
                                        if (isSel) {
                                            return;
                                        }
                                        p.onSelectUser(x.id);
                                    }}
                                    role="menuitem"
                                    type="button"
                                >
                                    <Avatar
                                        colorIndex={x.colorIndex}
                                        email={x.email}
                                        name={name}
                                        size="xs"
                                        src={x.avatarUrl || undefined}
                                        useGravatar={x.useGravatar}
                                    />
                                    <span className="flex-1 truncate text-left">{name}</span>
                                    {isSel && (
                                        <span className="text-[12px] text-muted">Current</span>
                                    )}
                                </button>
                                {isSel &&
                                    (p.profilesLoading ? (
                                        <div className="px-3 py-2 text-[12.5px] text-muted">
                                            Loading profiles…
                                        </div>
                                    ) : p.profiles.length > 1 ? (
                                        <div className="pl-5">
                                            {p.profiles.map((pr) => (
                                                <button
                                                    aria-checked={
                                                        p.selectedProfileIndex === pr.profile_index
                                                    }
                                                    className="arrange-menu-item"
                                                    key={pr.profile_index}
                                                    onClick={() => {
                                                        setOpen(false);
                                                        p.onSelectProfile(
                                                            p.selectedUserId,
                                                            pr.profile_index
                                                        );
                                                    }}
                                                    role="menuitemradio"
                                                    type="button"
                                                >
                                                    <span
                                                        className="h-4 w-4 shrink-0 rounded-full"
                                                        style={{
                                                            backgroundColor:
                                                                pr.avatar_color_hex ||
                                                                "var(--color-surface-hover)",
                                                        }}
                                                    />
                                                    <span className="flex-1 truncate text-left">
                                                        {profileName(pr)}
                                                    </span>
                                                    {p.selectedProfileIndex ===
                                                        pr.profile_index && (
                                                        <span className="text-[12px] text-muted">
                                                            Open
                                                        </span>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    ) : null)}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/** A folder: its posters, its name, where it pulls from. Drag to reorder, click to open. */
function FolderCard({
    folder,
    p,
    onOpen,
    onDelete,
}: {
    folder: NuvioCollectionFolder;
    p: NuvioV2Props;
    onOpen: () => void;
    onDelete: () => void;
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: folder.id,
    });
    const style: React.CSSProperties = {
        transform: CSS.Translate.toString(transform),
        transition: isDragging ? "none" : transition,
        zIndex: isDragging ? 50 : undefined,
    };
    const sources = folder.catalogSources || [];
    const n = sources.length;
    const items = p.previewByFolder[folder.id] || [];
    const loading = p.previewLoadingIds.has(folder.id);
    const broken = p.brokenFolderIds.has(folder.id);
    const cover =
        typeof folder.coverImageUrl === "string" && folder.coverImageUrl
            ? folder.coverImageUrl
            : null;
    const posters = items.filter((i) => i.poster).slice(0, 3);

    let line: ReactNode;
    if (n === 0) {
        line = (
            <span style={{ color: "var(--color-warning, #f59e0b)" }}>
                Won’t appear in Nuvio yet
            </span>
        );
    } else if (broken) {
        line = <span style={{ color: "var(--color-warning, #f59e0b)" }}>Needs attention</span>;
    } else {
        const first = p.describeSource(sources[0]);
        if (n === 1) {
            line = first.linked
                ? "Linked catalog · keeps itself up to date"
                : `From ${first.addonName}`;
        } else {
            line = `${n} sources`;
        }
    }

    return (
        <div
            className={`relative ${isDragging ? "opacity-50" : ""}`}
            ref={setNodeRef}
            style={style}
        >
            <div className={TILE}>
                <button
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    onClick={onOpen}
                    title="Open this folder (drag to reorder)"
                    type="button"
                    {...attributes}
                    {...listeners}
                >
                    <span className="flex h-[46px] w-[62px] shrink-0 items-center justify-center gap-[3px] overflow-hidden rounded-md bg-[var(--color-surface-hover)]">
                        {cover ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                                alt=""
                                className="h-full w-full object-cover"
                                height={300}
                                src={cover}
                                width={200}
                            />
                        ) : posters.length > 0 ? (
                            posters.map((it) => (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    alt=""
                                    className="h-full min-w-0 flex-1 object-cover"
                                    height={300}
                                    key={it.id}
                                    src={it.poster as string}
                                    width={200}
                                />
                            ))
                        ) : loading ? (
                            <span className="h-4 w-4 animate-spin rounded-full border-2 border-subtle border-t-transparent" />
                        ) : (
                            <FolderIcon className="h-6 w-6 text-subtle" />
                        )}
                    </span>
                    <span className="min-w-0 flex-1">
                        <b className="block truncate text-[14px] text-default">
                            {folder.title || "Untitled folder"}
                        </b>
                        <span className="block truncate text-[12px] text-muted">{line}</span>
                    </span>
                    {(broken || n === 0) && (
                        <ExclamationTriangleIcon
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--color-warning, #f59e0b)" }}
                        />
                    )}
                </button>
                <V2MoreMenu
                    items={[
                        { icon: <EyeIcon className="h-4 w-4" />, label: "Open", onClick: onOpen },
                        {
                            danger: true,
                            icon: <TrashIcon className="h-4 w-4" />,
                            label: "Delete folder",
                            onClick: onDelete,
                        },
                    ]}
                    label={`${folder.title || "Folder"} options`}
                />
            </div>
        </div>
    );
}

/** One collection: its name (type to rename), how many folders, ⋯, and its folder tiles. */
function CollectionBox({
    collection,
    cIndex,
    p,
}: {
    collection: NuvioCollection;
    cIndex: number;
    p: NuvioV2Props;
}) {
    const sensors = useSortableSensors();
    const [folded, setFolded] = useState(false);
    const nameTap = useNameFolds().on;
    const folders = useMemo(() => collection.folders || [], [collection.folders]);
    const attention = folders.filter(
        (f) => p.brokenFolderIds.has(f.id) || (f.catalogSources || []).length === 0
    ).length;
    const pinned = !!collection.pinToTop;
    const last = cIndex >= p.collections.length - 1;

    const more: V2MenuItem[] = [
        {
            disabled: folders.every((f) => (f.catalogSources || []).length === 0),
            icon: <EyeIcon className="h-4 w-4" />,
            label: "Preview layout",
            onClick: () => p.onPreview(collection),
        },
        {
            icon: <MapPinIcon className="h-4 w-4" />,
            label: pinned ? "Unpin from top" : "Pin to top of home screen",
            onClick: () => p.onTogglePin(collection),
        },
        {
            disabled: p.otherProfiles.length === 0,
            icon: <DocumentDuplicateIcon className="h-4 w-4" />,
            label: "Copy to another profile",
            onClick: () => p.onCopyCollection(collection),
        },
        {
            disabled: cIndex === 0,
            icon: <ArrowUpIcon className="h-4 w-4" />,
            label: "Move up",
            onClick: () => p.onReorder(cIndex, -1),
        },
        {
            disabled: last,
            icon: <ArrowDownIcon className="h-4 w-4" />,
            label: "Move down",
            onClick: () => p.onReorder(cIndex, 1),
        },
        {
            danger: true,
            icon: <TrashIcon className="h-4 w-4" />,
            label: "Delete collection",
            onClick: () => p.onDeleteCollection(collection.id),
        },
    ];

    const addFolder = (
        <button className={ADD_TILE} onClick={() => p.onAddFolder(collection.id)} type="button">
            <PlusIcon className="h-4 w-4" />
            Add a folder
        </button>
    );

    return (
        <section aria-label={collection.title || "Collection"} className="arrange-section">
            <div
                className={`flex items-center gap-2.5 min-w-0${nameTap ? "cursor-pointer" : ""}`}
                onClick={
                    nameTap
                        ? (e) => {
                              if (
                                  (e.target as HTMLElement).closest(
                                      "a, button, input, select, textarea, [role=menu]"
                                  )
                              ) {
                                  return;
                              }
                              setFolded((v) => !v);
                          }
                        : undefined
                }
            >
                <button
                    aria-expanded={!folded}
                    aria-label={folded ? "Unfold this collection" : "Fold this collection"}
                    className="arrange-icon"
                    onClick={() => setFolded((v) => !v)}
                    type="button"
                >
                    {folded ? (
                        <ChevronRightIcon className="h-4 w-4" />
                    ) : (
                        <ChevronDownIcon className="h-4 w-4" />
                    )}
                </button>
                <input
                    aria-label="Collection name"
                    className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-0.5 font-semibold text-default text-lg hover:border-[var(--color-surface-border)] focus:border-[var(--color-primary)] focus:outline-none"
                    onChange={(e) => p.onRename(collection.id, e.target.value)}
                    placeholder="Collection name"
                    value={collection.title}
                />
                <span className="shrink-0 text-[13px] text-muted max-sm:hidden">
                    {folders.length} folder{folders.length === 1 ? "" : "s"}
                    {pinned ? " · pinned to top" : ""}
                    {attention > 0 ? (
                        <span style={{ color: "var(--color-warning, #f59e0b)" }}>
                            {" "}
                            · {attention} need{attention === 1 ? "s" : ""} attention
                        </span>
                    ) : null}
                </span>
                <V2MoreMenu items={more} label={`${collection.title || "Collection"} options`} />
            </div>
            <Glide open={!folded}>
                <div className="mt-3">
                    {folders.length === 0 ? (
                        <V2Tiles wide={3}>{addFolder}</V2Tiles>
                    ) : (
                        <DndContext
                            collisionDetection={closestCenter}
                            modifiers={[restrictToParentElement]}
                            onDragEnd={p.onFolderDragEnd(collection.id)}
                            sensors={sensors}
                        >
                            <SortableContext
                                items={folders.map((f) => f.id)}
                                strategy={rectSortingStrategy}
                            >
                                <V2Tiles wide={3}>
                                    {folders.map((f) => (
                                        <FolderCard
                                            folder={f}
                                            key={f.id}
                                            onDelete={() => p.onDeleteFolder(collection.id, f.id)}
                                            onOpen={() => p.onOpenFolder(collection.id, f.id)}
                                            p={p}
                                        />
                                    ))}
                                    {addFolder}
                                </V2Tiles>
                            </SortableContext>
                        </DndContext>
                    )}
                </div>
            </Glide>
        </section>
    );
}

export function NuvioCollectionsV2(p: NuvioV2Props) {
    const hasProfile = p.selectedProfileIndex !== null;
    const nC = p.collections.length;
    const prof = p.profiles.find((x) => x.profile_index === p.selectedProfileIndex);

    const more: V2MenuItem[] = hasProfile
        ? [
              {
                  icon: <SparklesIcon className="h-4 w-4" />,
                  label: "Use a template",
                  onClick: p.onTemplates,
              },
              {
                  icon: <Bars3BottomLeftIcon className="h-4 w-4" />,
                  label: "Edit this profile’s home rows",
                  onClick: p.onEditRows,
              },
              ...p.otherProfiles.map((o) => ({
                  disabled: p.homeRowsBusy,
                  icon: <DocumentDuplicateIcon className="h-4 w-4" />,
                  label:
                      p.homeRowsBusy && p.homeRowsArmed === null
                          ? "Copying…"
                          : p.homeRowsArmed === o.profile_index
                            ? `Choose again to overwrite ${profileName(o)}`
                            : `Copy rows onto ${profileName(o)}`,
                  onClick: () => p.onCopyRows(o.profile_index),
              })),
              {
                  icon: <ArrowUpTrayIcon className="h-4 w-4" />,
                  label: "Import from JSON…",
                  onClick: p.onImport,
              },
              {
                  disabled: !p.hasCollections,
                  icon: <ArrowDownTrayIcon className="h-4 w-4" />,
                  label: "Export as JSON",
                  onClick: p.onExport,
              },
              {
                  icon: <LinkIcon className="h-4 w-4" />,
                  label: "Paste a code…",
                  onClick: p.onPasteCode,
              },
              {
                  disabled: !p.hasCollections,
                  icon: <LinkIcon className="h-4 w-4" />,
                  label: "Create a code…",
                  onClick: p.onCreateCode,
              },
              {
                  icon: <QuestionMarkCircleIcon className="h-4 w-4" />,
                  label: "Where do I use these?",
                  onClick: p.onWhere,
              },
              {
                  icon: <QuestionMarkCircleIcon className="h-4 w-4" />,
                  label: "Tips",
                  onClick: p.onTips,
              },
          ]
        : [];

    const status = hasProfile ? (
        p.isDirty ? (
            <V2Status tone="warn">Unsaved changes</V2Status>
        ) : (
            <V2Status tone="ok">Saved</V2Status>
        )
    ) : undefined;
    const facts = hasProfile
        ? `${nC} collection${nC === 1 ? "" : "s"}${prof ? ` · ${profileName(prof)}` : ""}`
        : "the rows on a Nuvio home screen";

    const head = (
        <V2DetailHead
            actions={
                hasProfile ? (
                    <>
                        <V2Button disabled={!p.isDirty || p.saving} onClick={p.onSave} primary>
                            {p.saving ? "Saving" : "Save changes"}
                        </V2Button>
                        <V2Button
                            icon={<PlusIcon className="h-4 w-4" />}
                            onClick={p.onAddCollection}
                        >
                            Add collection
                        </V2Button>
                    </>
                ) : undefined
            }
            facts={facts}
            lead={
                <span
                    className="flex h-[58px] w-[58px] items-center justify-center rounded-2xl text-white"
                    style={{ background: "linear-gradient(135deg,#6366f1,#a855f7)" }}
                >
                    <RectangleStackIcon className="h-7 w-7" />
                </span>
            }
            more={more}
            status={status}
            title="Nuvio Collections"
        />
    );

    // No account yet: the Nuvio sign-ins as tiles.
    if (!p.selectedUserId) {
        return (
            <>
                {head}
                <section aria-label="Nuvio account" className="arrange-section">
                    <h2 className="mb-3 font-semibold text-lg">Choose a Nuvio account</h2>
                    {p.usersLoading ? (
                        <V2Tiles wide={3}>
                            {Array.from({ length: 3 }).map((_, i) => (
                                <div className="skeleton-fill h-[66px] rounded-2xl" key={i} />
                            ))}
                        </V2Tiles>
                    ) : p.nuvioUsers.length === 0 ? (
                        <p className="text-muted text-sm">No Nuvio-connected people yet.</p>
                    ) : (
                        <V2Tiles wide={3}>
                            {p.nuvioUsers.map((u) => {
                                const name = u.name || u.email || u.id;
                                return (
                                    <button
                                        className="v2-tool"
                                        key={u.id}
                                        onClick={() => p.onSelectUser(u.id)}
                                        type="button"
                                    >
                                        <Avatar
                                            colorIndex={u.colorIndex}
                                            email={u.email}
                                            name={name}
                                            size="md"
                                            src={u.avatarUrl || undefined}
                                            useGravatar={u.useGravatar}
                                        />
                                        <span className="min-w-0 flex-1 text-left">
                                            <b className="block truncate text-[14.5px] text-default">
                                                {name}
                                            </b>
                                            {u.email && u.name && (
                                                <span className="block truncate text-[12.5px] text-muted">
                                                    {u.email}
                                                </span>
                                            )}
                                        </span>
                                    </button>
                                );
                            })}
                        </V2Tiles>
                    )}
                </section>
            </>
        );
    }

    return (
        <>
            {head}
            <div className="mb-5">
                <AccountPill p={p} />
            </div>
            {hasProfile && p.editor}
            {hasProfile &&
                !p.editor &&
                (p.collectionsLoading ? (
                    <div className="space-y-3">
                        {[0, 1, 2].map((i) => (
                            <div className="skeleton-fill h-16 rounded-2xl" key={i} />
                        ))}
                    </div>
                ) : nC === 0 ? (
                    <div className="v2-box v2-box-pad text-center">
                        <RectangleStackIcon className="mx-auto mb-3 h-10 w-10 text-subtle" />
                        <p className="mb-3 text-muted text-sm">
                            No collections yet on this profile.
                        </p>
                        <V2Button
                            icon={<PlusIcon className="h-4 w-4" />}
                            onClick={p.onAddCollection}
                            primary
                        >
                            Add collection
                        </V2Button>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {p.collections.map((c, i) => (
                            <CollectionBox cIndex={i} collection={c} key={c.id} p={p} />
                        ))}
                    </div>
                ))}
        </>
    );
}
