"use client";

// The Tasks page in the v2 page design: what runs by itself first (each with
// whether it is on and a Run now), then the tools used now and then as tiles
// with one button each. The page keeps every handler, list and dialog; this
// only draws them. Anything that needs its own controls (pick a person, type
// a passphrase) opens in a panel; Delete all and Reset sit in each tile's ⋯.

import {
    ArchiveBoxIcon,
    ArrowDownTrayIcon,
    ArrowPathIcon,
    ArrowsRightLeftIcon,
    ArrowUpTrayIcon,
    ArrowUturnLeftIcon,
    BoltIcon,
    CheckCircleIcon,
    ChevronDownIcon,
    ChevronUpIcon,
    ClockIcon,
    Cog6ToothIcon,
    DocumentArrowDownIcon,
    DocumentDuplicateIcon,
    ExclamationTriangleIcon,
    EyeIcon,
    EyeSlashIcon,
    FolderArrowDownIcon,
    HeartIcon,
    LinkIcon,
    LockClosedIcon,
    MapPinIcon,
    PaperAirplaneIcon,
    PuzzlePieceIcon,
    TrashIcon,
    UserIcon,
    UsersIcon,
    WrenchScrewdriverIcon,
} from "@heroicons/react/24/outline";
import Link from "next/link";
import {
    Children,
    createContext,
    isValidElement,
    type ReactElement,
    type ReactNode,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import { Badge, Button, Modal, UserAvatar } from "@/components/ui";
import {
    ArrangeBar,
    ArrangeGrid,
    ArrangeGrip,
    ArrangeIconButton,
    ArrangeSection,
    HiddenTray,
    StretchHandle,
} from "@/components/ui/Arrange";
import { toast } from "@/components/ui/Toast";
import { type AddonSnapshot, api, type BackupFile, type Group, type User } from "@/lib/api";
import {
    type PageArrange,
    SortableItem,
    usePageArrangement,
    usePinned,
    useSortableScope,
} from "@/lib/arrange";
import { pinFirst } from "@/lib/arrange-core";
import { copyToClipboard } from "@/lib/clipboard";
import { displayEmail, providerBadgeVariant, providerTypeLabel } from "@/lib/providers";
import { V2Button, V2Status } from "./V2Bits";
import { type V2MenuItem, V2MoreMenu } from "./V2Detail";

export const TASK_SECTIONS = [
    { key: "schedules", label: "Runs by itself" },
    { key: "everyday", label: "Everyday" },
    { key: "data", label: "Your data" },
    { key: "safe", label: "Keeping it safe" },
] as const;

export interface TasksV2Props {
    arrange: PageArrange;
    backupDays: number;

    // Backups
    backups: BackupFile[];

    // Busy flags
    busy: {
        syncingUsers: boolean;
        syncingGroups: boolean;
        reloadingAddons: boolean;
        repairingAddons: boolean;
        importingAddons: boolean;
        importingConfig: boolean;
        isBackupRunning: boolean;
        isRunningHealthCheck: boolean;
        isExportingLibrary: boolean;
        isClearingLibrary: boolean;
        isExportingHistory: boolean;
        isImportingHistory: boolean;
        isClearingHistory: boolean;
        isExportingDrk: boolean;
        isImportingDrk: boolean;
        isOfferingMigration: boolean;
        isReceivingMigration: boolean;
    };
    deletingBackup: string | null;
    deletingSnapshotId: string | null;
    formatBackupDate: (iso: string) => string;
    groups: Group[];
    healthCheckMinutes: number;
    isHealthCheckLoading: boolean;

    // Recovery kit
    kitExportPassphrase: string;
    kitImportPassphrase: string;
    loadingBackups: boolean;
    loadingSnapshots: boolean;

    // Move to a new server
    migrationCode: string | null;
    onAddonDrop: (e: React.DragEvent) => void;
    onBackupDays: (n: number) => void;
    onBackupNow: () => void;
    onClearHistory: () => void;
    onClearLibrary: () => void;
    onClearUserAddons: () => void;
    onConfigDrop: (e: React.DragEvent) => void;
    onDeleteAllAddons: () => void;
    onDeleteAllGroups: () => void;
    onDeleteAllUsers: () => void;
    onDeleteBackup: (b: BackupFile) => void;
    onDeleteTemplate: (s: AddonSnapshot) => void;
    onDeployTemplate: (s: AddonSnapshot) => void;
    onDownloadBackup: (filename: string) => void;
    onExportAddons: () => void;
    onExportConfig: () => void;
    onExportHistory: () => void;
    onExportKit: () => void;
    onExportLibrary: () => void;
    onHealthMinutes: (n: number) => void;
    onImportTemplateCode: () => void;
    onKitExportPassphrase: (v: string) => void;
    onKitImportPassphrase: (v: string) => void;
    onNewTemplate: () => void;
    onOfferMigration: () => void;
    onOpenAutomation: () => void;
    onOpenMaintenance: () => void;
    onPickAddonFile: () => void;
    onPickConfigFile: () => void;
    onPickHistoryFile: () => void;
    onPickKitFile: () => void;
    onReceiveCode: (v: string) => void;
    onReceiveMigration: () => void;
    onReloadAddons: () => void;
    onRepairAddons: () => void;
    onResetConfig: () => void;
    onRestoreBackup: (b: BackupFile) => void;
    onRunHealthCheck: () => void;
    onSelectHistoryUser: (id: string) => void;
    onSelectUser: (id: string) => void;
    onShareTemplate: (s: AddonSnapshot) => void;
    onSyncAllGroups: () => void;

    // Everyday and data actions (the page's own handlers)
    onSyncAllUsers: () => void;
    onSyncFrequency: (v: string) => void;
    onUserRestore: (b: BackupFile) => void;
    receiveCode: string;
    restoringBackup: string | null;

    // History
    selectedHistoryUserId: string;

    // Library
    selectedUserId: string;

    // Templates
    snapshots: AddonSnapshot[];

    // Schedules
    syncFrequency: string;
    users: User[];
}

type Panel =
    | "library"
    | "history"
    | "templates"
    | "backups"
    | "kit"
    | "move"
    | "sched-sync"
    | "sched-backup"
    | "sched-health";

const userName = (u: User) => u.name || displayEmail(u.email) || u.id;

const SYNC_LABEL: Record<string, string> = {
    "0": "Not scheduled",
    "1d": "Every day",
    "1h": "Every hour",
    "7d": "Every 7 days",
    "15d": "Every 15 days",
    "30d": "Every 30 days",
};
const backupLabel = (d: number) =>
    d === 1
        ? "Every day"
        : d === 7
          ? "Every week"
          : d === 15
            ? "Every 15 days"
            : d === 30
              ? "Every month"
              : d > 0
                ? `Every ${d} days`
                : "Not scheduled";
const healthLabel = (m: number) =>
    m < 1
        ? "Not scheduled"
        : m < 60
          ? `Every ${m} minutes`
          : m === 60
            ? "Every hour"
            : m < 1440
              ? `Every ${Math.floor(m / 60)} hours`
              : "Every 24 hours";

// Next runs, worked out the same way as Classic's Scheduled Tasks list.
function nextSync(f: string): Date | null {
    const n = new Date();
    switch (f) {
        case "1h":
            n.setHours(n.getHours() + 1, 0, 0, 0);
            break;
        case "1d":
            n.setDate(n.getDate() + 1);
            n.setHours(0, 0, 0, 0);
            break;
        case "7d":
            n.setDate(n.getDate() + (7 - n.getDay()));
            n.setHours(0, 0, 0, 0);
            break;
        case "15d":
            n.setDate(n.getDate() + 15);
            n.setHours(0, 0, 0, 0);
            break;
        case "30d":
            n.setMonth(n.getMonth() + 1, 1);
            n.setHours(0, 0, 0, 0);
            break;
        default:
            return null;
    }
    return n;
}
function nextBackup(days: number): Date | null {
    if (days === 0) {
        return null;
    }
    const n = new Date();
    n.setDate(n.getDate() + days);
    n.setHours(3, 0, 0, 0);
    return n;
}
function nextHealth(min: number): Date | null {
    if (min < 1) {
        return null;
    }
    const n = new Date();
    n.setMinutes(n.getMinutes() + min);
    return n;
}
function nextLine(d: Date | null): string {
    if (!d) {
        return "";
    }
    const ms = d.getTime() - Date.now();
    const h = Math.floor(ms / 3_600_000);
    const days = Math.floor(ms / 86_400_000);
    const rel =
        h < 1
            ? "in less than an hour"
            : h < 24
              ? `in ${h} hour${h === 1 ? "" : "s"}`
              : days === 1
                ? "tomorrow"
                : `in ${days} days`;
    return ` · next ${rel} (${d.toLocaleDateString("en-US", { day: "numeric", hour: "numeric", minute: "2-digit", month: "short", weekday: "short" })})`;
}

/** One task: icon, name, one line, then an optional state, its one button and its ⋯. */
// Tiles in a section: ordered, pinned first, hidden and dragged by what was arranged (lib/arrange.tsx).
interface TileCtx {
    arrange: PageArrange;
    pinned: string[];
    tiles: PageArrange;
    togglePin: (key: string) => void;
}
const TileContext = createContext<TileCtx | null>(null);
const tileKeyOf = (section: string, el: ReactElement<{ title?: string }>) =>
    `${section}/${el.props.title ?? ""}`;

function TileGrid({ section, children }: { section: string; children: ReactNode }) {
    const ctx = useContext(TileContext);
    const kids = Children.toArray(children).filter((c): c is ReactElement<{ title?: string }> =>
        isValidElement(c)
    );
    const byKey = new Map(kids.map((k) => [tileKeyOf(section, k), k]));
    const ctxTiles = ctx?.tiles;
    const inSection = ctxTiles ? ctxTiles.shown.filter((k) => byKey.has(k)) : [...byKey.keys()];
    const ordered = pinFirst(inSection, (k) => k, ctx?.pinned);
    const arranging = !!ctx?.arrange.arranging;
    const scope = useSortableScope({
        enabled: arranging,
        keys: ordered,
        layout: "tiles",
        onMove: (key, over) => ctxTiles?.moveTo(key, over),
    });
    return (
        <div className="v2-tiles v2-tiles-2" {...(ctx?.arrange.cardAttrs(section) || {})}>
            {ordered.map((key, i) => {
                const el = byKey.get(key);
                if (!el) {
                    return null;
                }
                if (!ctx) {
                    return (
                        <div className="min-w-0" key={key}>
                            {el}
                        </div>
                    );
                }
                const pinned = ctx.pinned.includes(key);
                const label = el.props.title || "tile";
                const move = (dir: -1 | 1) => {
                    const other = ordered[i + dir];
                    if (other) {
                        ctx.tiles.moveTo(key, other);
                    }
                };
                return (
                    <SortableItem itemKey={key} key={key} scope={scope}>
                        {(d) => (
                            <div
                                className={`min-w-0 relative${arranging ? "arrange-tile-on" : ""}${d.className ? ` ${d.className}` : ""}`}
                                ref={d.ref as React.Ref<HTMLDivElement>}
                                style={d.style}
                            >
                                {el}
                                {arranging && (
                                    <>
                                        {pinned && (
                                            <span className="arrange-pinned">
                                                <MapPinIcon className="h-3 w-3" />
                                                Pinned first
                                            </span>
                                        )}
                                        <span className="arrange-tile-strip">
                                            <ArrangeGrip drag={d} label={label} />
                                            <ArrangeIconButton
                                                label={
                                                    pinned ? `Unpin ${label}` : `Pin ${label} first`
                                                }
                                                on={pinned}
                                                onClick={() => ctx.togglePin(key)}
                                            >
                                                <MapPinIcon className="h-4 w-4" />
                                            </ArrangeIconButton>
                                            <ArrangeIconButton
                                                disabled={i === 0}
                                                label={`Move ${label} up`}
                                                onClick={() => move(-1)}
                                            >
                                                <ChevronUpIcon className="h-4 w-4" />
                                            </ArrangeIconButton>
                                            <ArrangeIconButton
                                                disabled={i === ordered.length - 1}
                                                label={`Move ${label} down`}
                                                onClick={() => move(1)}
                                            >
                                                <ChevronDownIcon className="h-4 w-4" />
                                            </ArrangeIconButton>
                                            <ArrangeIconButton
                                                label={`Hide ${label}`}
                                                onClick={() => ctx.tiles.hide(key)}
                                            >
                                                <EyeIcon className="h-4 w-4" />
                                            </ArrangeIconButton>
                                        </span>
                                    </>
                                )}
                            </div>
                        )}
                    </SortableItem>
                );
            })}
            {ctx && <StretchHandle arrange={ctx.arrange} id={section} />}
        </div>
    );
}

function TaskTile({
    icon,
    title,
    line,
    state,
    button,
    more,
    dropProps,
}: {
    icon: ReactNode;
    title: string;
    line: ReactNode;
    state?: ReactNode;
    button?: ReactNode;
    more?: V2MenuItem[];
    dropProps?: React.HTMLAttributes<HTMLDivElement>;
}) {
    return (
        <div className="v2-tool flex-wrap" style={{ alignItems: "center" }} {...dropProps}>
            <span className="v2-tool-icon">{icon}</span>
            <div className="min-w-[150px] flex-1">
                <div className="font-semibold text-[14.5px] text-default">{title}</div>
                <div className="mt-0.5 text-[12.5px] text-muted">{line}</div>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
                {state}
                {button}
                {more && more.length > 0 && <V2MoreMenu items={more} label={`More for ${title}`} />}
            </div>
        </div>
    );
}

const ic = "w-4 h-4";

function UserSelect({
    value,
    onChange,
    users,
    allLabel,
}: {
    value: string;
    onChange: (id: string) => void;
    users: User[];
    allLabel: string;
}) {
    return (
        <div className="relative min-w-[200px] flex-1">
            <select
                className="input-base w-full appearance-none px-3 py-2 pr-10 text-sm"
                onChange={(e) => onChange(e.target.value)}
                value={value}
            >
                {allLabel.startsWith("Select") ? (
                    <option value="">{allLabel}</option>
                ) : (
                    <option value="all">{allLabel}</option>
                )}
                {users.map((u) => (
                    <option key={u.id} value={u.id}>
                        {userName(u)} ({providerTypeLabel(u.providerType)})
                    </option>
                ))}
            </select>
            <div className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2">
                <UserIcon className="h-4 w-4 text-muted" />
            </div>
        </div>
    );
}

function UserCard({ user }: { user: User }) {
    return (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-default bg-subtle px-3 py-2">
            <UserAvatar
                colorIndex={user.colorIndex}
                email={user.email}
                name={user.name || user.email || "U"}
                size="sm"
                src={user.avatarUrl || undefined}
                useGravatar={user.useGravatar}
                userId={user.id}
            />
            <div className="flex min-w-0 flex-1 items-center gap-2">
                <div className="min-w-0">
                    <p className="truncate font-medium text-default text-sm">{userName(user)}</p>
                    {user.email && user.name && (
                        <p className="truncate text-muted text-xs">{displayEmail(user.email)}</p>
                    )}
                </div>
                <Badge size="sm" variant={providerBadgeVariant(user)}>
                    {providerTypeLabel(user.providerType)}
                </Badge>
            </div>
        </div>
    );
}

function PassphraseField({
    value,
    onChange,
    placeholder,
}: {
    value: string;
    onChange: (v: string) => void;
    placeholder: string;
}) {
    const [visible, setVisible] = useState(false);
    return (
        <div className="relative flex-1">
            <input
                className="input-base w-full px-3 py-2 pr-9 text-sm"
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                type={visible ? "text" : "password"}
                value={value}
            />
            <button
                aria-label={visible ? "Hide passphrase" : "Show passphrase"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-subtle hover:text-default"
                onClick={() => setVisible((v) => !v)}
                type="button"
            >
                {visible ? <EyeSlashIcon className={ic} /> : <EyeIcon className={ic} />}
            </button>
        </div>
    );
}

const ALL_TILE_KEYS = [
    "schedules/Sync every group",
    "schedules/Backup",
    "schedules/Check addons",
    "schedules/Maintenance",
    "everyday/Sync everyone",
    "everyday/Addons",
    "everyday/Automation",
    "everyday/AIOSync",
    "data/Libraries",
    "data/Watch history",
    "data/Addon templates",
    "data/Configuration",
    "safe/Backups",
    "safe/Recovery kit",
    "safe/Move to a new server",
];

export function TasksV2(p: TasksV2Props) {
    const { arrange: sections0, busy } = p;
    // Each tile can also be pinned first, moved and hidden: saved as 'tasks-tiles' (and the page's pins),
    // arranged together with the sections under the one Arrange button.
    const tiles = usePageArrangement("tasks-tiles", ALL_TILE_KEYS);
    const pins = usePinned("tasks");
    const { arranging } = sections0;
    const setTilesArranging = tiles.setArranging;
    useEffect(() => {
        setTilesArranging(arranging);
    }, [arranging, setTilesArranging]);
    const arrange = useMemo(
        () => ({
            ...sections0,
            isDefault: sections0.isDefault && tiles.isDefault && pins.pinned.length === 0,
            reset: () => {
                sections0.reset();
                tiles.reset();
                pins.reset();
            },
        }),
        [sections0, tiles, pins]
    );
    const tileCtx = useMemo<TileCtx>(
        () => ({ arrange: sections0, pinned: pins.pinned, tiles, togglePin: pins.toggle }),
        [sections0, tiles, pins.pinned, pins.toggle]
    );
    const [panel, setPanel] = useState<Panel | null>(null);
    const [synced, setSynced] = useState<{ userId: string; name: string }[]>([]);
    useEffect(() => {
        api.getWatchSyncOverview()
            .then((r) => setSynced(r.synced || []))
            .catch(() => undefined);
    }, []);

    // A panel closes before a dialog of the page's own opens over it.
    const then = (fn: () => void) => () => {
        setPanel(null);
        fn();
    };

    const newest = p.backups[0];
    const schedulesOn =
        (p.syncFrequency === "0" ? 0 : 1) +
        (p.backupDays > 0 ? 1 : 0) +
        (p.healthCheckMinutes > 0 ? 1 : 0);
    const on = (yes: boolean) => (
        <V2Status tone={yes ? "live" : "off"}>{yes ? "On" : "Off"}</V2Status>
    );

    const dropFor = (
        onDrop: (e: React.DragEvent) => void
    ): React.HTMLAttributes<HTMLDivElement> => ({
        onDragOver: (e) => e.preventDefault(),
        onDrop,
    });

    const sections: Record<string, { meta?: string; body: ReactNode }> = {
        data: {
            body: (
                <TileGrid section="data">
                    <TaskTile
                        button={<V2Button onClick={() => setPanel("library")}>Export</V2Button>}
                        icon={<FolderArrowDownIcon className="h-[18px] w-[18px]" />}
                        line="Export someone’s Stremio or Nuvio library"
                        title="Libraries"
                    />
                    <TaskTile
                        button={<V2Button onClick={() => setPanel("history")}>Open</V2Button>}
                        icon={<ClockIcon className="h-[18px] w-[18px]" />}
                        line="Import or export, for one person or everyone"
                        title="Watch history"
                    />
                    <TaskTile
                        button={<V2Button onClick={() => setPanel("templates")}>Open</V2Button>}
                        icon={<DocumentDuplicateIcon className="h-[18px] w-[18px]" />}
                        line={
                            p.snapshots.length > 0
                                ? `${p.snapshots.length} saved · share one as a code`
                                : "None saved yet · share one as a code"
                        }
                        more={[
                            {
                                icon: <DocumentDuplicateIcon className={ic} />,
                                label: "Save new template",
                                onClick: p.onNewTemplate,
                            },
                            {
                                icon: <LinkIcon className={ic} />,
                                label: "Import from code",
                                onClick: p.onImportTemplateCode,
                            },
                        ]}
                        title="Addon templates"
                    />
                    <TaskTile
                        button={<V2Button onClick={p.onExportConfig}>Export</V2Button>}
                        dropProps={dropFor(p.onConfigDrop)}
                        icon={<Cog6ToothIcon className="h-[18px] w-[18px]" />}
                        line="Export everything, or start over"
                        more={[
                            {
                                disabled: busy.importingConfig,
                                icon: <DocumentArrowDownIcon className={ic} />,
                                label: busy.importingConfig ? "Importing…" : "Import config",
                                onClick: p.onPickConfigFile,
                            },
                            {
                                danger: true,
                                icon: <ExclamationTriangleIcon className={ic} />,
                                label: "Reset config",
                                onClick: p.onResetConfig,
                            },
                        ]}
                        title="Configuration"
                    />
                </TileGrid>
            ),
        },
        everyday: {
            body: (
                <TileGrid section="everyday">
                    <TaskTile
                        button={
                            <V2Button disabled={busy.syncingUsers} onClick={p.onSyncAllUsers}>
                                {busy.syncingUsers ? "Syncing…" : "Sync"}
                            </V2Button>
                        }
                        icon={<UsersIcon className="h-[18px] w-[18px]" />}
                        line="Push every person’s addons now"
                        more={[
                            {
                                icon: <ArrowPathIcon className={ic} />,
                                label: "Clear user addons",
                                onClick: p.onClearUserAddons,
                            },
                            {
                                danger: true,
                                icon: <TrashIcon className={ic} />,
                                label: "Delete all people",
                                onClick: p.onDeleteAllUsers,
                            },
                        ]}
                        title="Sync everyone"
                    />
                    <TaskTile
                        button={
                            <V2Button disabled={busy.reloadingAddons} onClick={p.onReloadAddons}>
                                {busy.reloadingAddons ? "Reloading…" : "Reload all"}
                            </V2Button>
                        }
                        dropProps={dropFor(p.onAddonDrop)}
                        icon={<PuzzlePieceIcon className="h-[18px] w-[18px]" />}
                        line="Reload, repair, import or export"
                        more={[
                            {
                                disabled: busy.importingAddons,
                                icon: <ArrowDownTrayIcon className={ic} />,
                                label: busy.importingAddons ? "Importing…" : "Import addons",
                                onClick: p.onPickAddonFile,
                            },
                            {
                                icon: <ArrowUpTrayIcon className={ic} />,
                                label: "Export addons",
                                onClick: p.onExportAddons,
                            },
                            {
                                disabled: busy.repairingAddons,
                                icon: <WrenchScrewdriverIcon className={ic} />,
                                label: busy.repairingAddons ? "Repairing…" : "Repair",
                                onClick: p.onRepairAddons,
                            },
                            {
                                danger: true,
                                icon: <TrashIcon className={ic} />,
                                label: "Delete all addons",
                                onClick: p.onDeleteAllAddons,
                            },
                        ]}
                        title="Addons"
                    />
                    <TaskTile
                        button={<V2Button onClick={p.onOpenAutomation}>Rules</V2Button>}
                        icon={<BoltIcon className="h-[18px] w-[18px]" />}
                        line="When something happens, do something about it"
                        title="Automation"
                    />
                    <TaskTile
                        button={
                            <Link className="v2-btn" href="/tasks/aiosync">
                                Open
                            </Link>
                        }
                        icon={<ArrowsRightLeftIcon className="h-[18px] w-[18px]" />}
                        line={
                            synced.length > 0
                                ? `Kept in step for ${synced.map((s) => s.name).join(", ")}`
                                : "Copy watched titles and resume points between sign-ins"
                        }
                        title="AIOSync"
                    />
                </TileGrid>
            ),
        },
        safe: {
            body: (
                <TileGrid section="safe">
                    <TaskTile
                        button={<V2Button onClick={() => setPanel("backups")}>Open</V2Button>}
                        icon={<ArchiveBoxIcon className="h-[18px] w-[18px]" />}
                        line={
                            p.backups.length > 0
                                ? `${p.backups.length} kept · newest ${p.formatBackupDate(newest.createdAt)}`
                                : p.loadingBackups
                                  ? "Loading…"
                                  : "None yet"
                        }
                        title="Backups"
                    />
                    <TaskTile
                        button={<V2Button onClick={() => setPanel("kit")}>Export</V2Button>}
                        icon={<LockClosedIcon className="h-[18px] w-[18px]" />}
                        line="Everything you need if this server is lost"
                        title="Recovery kit"
                    />
                    <TaskTile
                        button={<V2Button onClick={() => setPanel("move")}>Start</V2Button>}
                        icon={<ArrowsRightLeftIcon className="h-[18px] w-[18px]" />}
                        line="Bring this install to another machine"
                        title="Move to a new server"
                    />
                </TileGrid>
            ),
        },
        schedules: {
            body: (
                <TileGrid section="schedules">
                    <TaskTile
                        button={
                            <V2Button disabled={busy.syncingGroups} onClick={p.onSyncAllGroups}>
                                {busy.syncingGroups ? "Syncing…" : "Run now"}
                            </V2Button>
                        }
                        icon={<ArrowPathIcon className="h-[18px] w-[18px]" />}
                        line={`${SYNC_LABEL[p.syncFrequency] || p.syncFrequency}${nextLine(nextSync(p.syncFrequency))}`}
                        more={[
                            {
                                icon: <ClockIcon className={ic} />,
                                label: "Change schedule",
                                onClick: () => setPanel("sched-sync"),
                            },
                            {
                                danger: true,
                                icon: <TrashIcon className={ic} />,
                                label: "Delete all groups",
                                onClick: p.onDeleteAllGroups,
                            },
                        ]}
                        state={on(p.syncFrequency !== "0")}
                        title="Sync every group"
                    />
                    <TaskTile
                        button={
                            <V2Button disabled={busy.isBackupRunning} onClick={p.onBackupNow}>
                                {busy.isBackupRunning ? "Backing up…" : "Run now"}
                            </V2Button>
                        }
                        icon={<ArchiveBoxIcon className="h-[18px] w-[18px]" />}
                        line={
                            p.backupDays > 0
                                ? `${backupLabel(p.backupDays)}${nextLine(nextBackup(p.backupDays))}${newest ? ` · last ran ${p.formatBackupDate(newest.createdAt)}` : ""}`
                                : "Not scheduled"
                        }
                        more={[
                            {
                                icon: <ClockIcon className={ic} />,
                                label: "Change schedule",
                                onClick: () => setPanel("sched-backup"),
                            },
                        ]}
                        state={on(p.backupDays > 0)}
                        title="Backup"
                    />
                    <TaskTile
                        button={
                            <V2Button
                                disabled={busy.isRunningHealthCheck}
                                onClick={p.onRunHealthCheck}
                            >
                                {busy.isRunningHealthCheck ? "Checking…" : "Run now"}
                            </V2Button>
                        }
                        icon={<HeartIcon className="h-[18px] w-[18px]" />}
                        line={`${healthLabel(p.healthCheckMinutes)}${nextLine(nextHealth(p.healthCheckMinutes))}`}
                        more={[
                            {
                                icon: <ClockIcon className={ic} />,
                                label: "Change schedule",
                                onClick: () => setPanel("sched-health"),
                            },
                        ]}
                        state={on(p.healthCheckMinutes > 0)}
                        title="Check addons"
                    />
                    <TaskTile
                        button={<V2Button onClick={p.onOpenMaintenance}>Open</V2Button>}
                        icon={<WrenchScrewdriverIcon className="h-[18px] w-[18px]" />}
                        line="Off-site backups, database upkeep and updates"
                        title="Maintenance"
                    />
                </TileGrid>
            ),
            meta: `${schedulesOn} on`,
        },
    };

    const schedModal = (id: Panel, title: string, select: ReactNode) => (
        <Modal isOpen={panel === id} onClose={() => setPanel(null)} size="sm" title={title}>
            <div className="space-y-3">
                {select}
                <div className="flex justify-end">
                    <Button onClick={() => setPanel(null)} size="sm" variant="secondary">
                        Done
                    </Button>
                </div>
            </div>
        </Modal>
    );

    const selectedUser = p.users.find((u) => u.id === p.selectedUserId);
    const selectedHistoryUser = p.users.find((u) => u.id === p.selectedHistoryUserId);

    return (
        <TileContext.Provider value={tileCtx}>
            <ArrangeBar arrange={arrange} />
            <ArrangeGrid>
                {sections0.shown.map((key) => {
                    const def = TASK_SECTIONS.find((section) => section.key === key);
                    const s = sections[key];
                    if (!(def && s)) {
                        return null;
                    }
                    return (
                        <ArrangeSection
                            arrange={sections0}
                            cards
                            id={key}
                            key={key}
                            meta={s.meta}
                            noun="section"
                            title={def.label}
                        >
                            {s.body}
                        </ArrangeSection>
                    );
                })}
            </ArrangeGrid>
            <HiddenTray
                arrange={arrange}
                extra={tiles.hidden.map((k) => ({
                    id: `tile-${k}`,
                    label: k.split("/")[1] || k,
                    show: () => tiles.show(k),
                }))}
                labelOf={(id) =>
                    `${TASK_SECTIONS.find((s) => s.key === id)?.label ?? "Section"} (section)`
                }
            />

            {schedModal(
                "sched-sync",
                "Sync every group",
                <select
                    aria-label="How often groups sync"
                    className="input-base w-full px-3 py-2 text-sm"
                    onChange={(e) => p.onSyncFrequency(e.target.value)}
                    value={p.syncFrequency}
                >
                    <option value="0">Disabled</option>
                    <option value="1h">Every hour</option>
                    <option value="1d">Every day</option>
                    <option value="7d">Every 7 days</option>
                    <option value="15d">Every 15 days</option>
                    <option value="30d">Every 30 days</option>
                </select>
            )}
            {schedModal(
                "sched-backup",
                "Backup",
                <select
                    aria-label="How often to back up"
                    className="input-base w-full px-3 py-2 text-sm"
                    onChange={(e) => p.onBackupDays(Number(e.target.value))}
                    value={p.backupDays}
                >
                    <option value={0}>Disabled</option>
                    <option value={1}>Every day</option>
                    <option value={7}>Every week</option>
                    <option value={15}>Every 15 days</option>
                    <option value={30}>Every month</option>
                </select>
            )}
            {schedModal(
                "sched-health",
                "Check addons",
                <>
                    <select
                        aria-label="How often to check addons"
                        className="input-base w-full px-3 py-2 text-sm"
                        disabled={p.isHealthCheckLoading}
                        onChange={(e) => p.onHealthMinutes(Number(e.target.value))}
                        value={p.healthCheckMinutes}
                    >
                        <option value={0}>Disabled</option>
                        <option value={5}>Every 5 minutes</option>
                        <option value={15}>Every 15 minutes</option>
                        <option value={30}>Every 30 minutes</option>
                        <option value={60}>Every hour</option>
                        <option value={180}>Every 3 hours</option>
                        <option value={360}>Every 6 hours</option>
                        <option value={720}>Every 12 hours</option>
                        <option value={1440}>Every 24 hours</option>
                    </select>
                    <p className="text-muted text-xs">
                        Checks that each addon’s manifest answers and tracks which are online.
                    </p>
                </>
            )}

            <Modal
                isOpen={panel === "library"}
                onClose={() => setPanel(null)}
                size="md"
                title="Libraries"
            >
                <p className="mb-3 text-muted text-sm">
                    Export someone’s Stremio or Nuvio library.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                    <UserSelect
                        allLabel="Select a user..."
                        onChange={p.onSelectUser}
                        users={p.users}
                        value={p.selectedUserId}
                    />
                    <Button
                        disabled={!p.selectedUserId}
                        isLoading={busy.isExportingLibrary}
                        leftIcon={
                            busy.isExportingLibrary ? undefined : <ArrowUpTrayIcon className={ic} />
                        }
                        onClick={p.onExportLibrary}
                        size="sm"
                        variant="secondary"
                    >
                        {busy.isExportingLibrary ? "Exporting..." : "Export"}
                    </Button>
                    <Button
                        // Clearing reaches into a Stremio account only.
                        disabled={
                            !p.selectedUserId ||
                            (selectedUser?.providerType || "stremio") !== "stremio"
                        }
                        isLoading={busy.isClearingLibrary}
                        leftIcon={busy.isClearingLibrary ? undefined : <TrashIcon className={ic} />}
                        onClick={then(p.onClearLibrary)}
                        size="sm"
                        title={
                            p.selectedUserId &&
                            (selectedUser?.providerType || "stremio") !== "stremio"
                                ? "Clearing a library works for Stremio accounts only"
                                : undefined
                        }
                        variant="danger"
                    >
                        {busy.isClearingLibrary ? "Clearing..." : "Clear Library"}
                    </Button>
                </div>
                {selectedUser && <UserCard user={selectedUser} />}
            </Modal>

            <Modal
                isOpen={panel === "history"}
                onClose={() => setPanel(null)}
                size="md"
                title="Watch history"
            >
                <p className="mb-3 text-muted text-sm">
                    Import or export watch history and sessions.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                    <UserSelect
                        allLabel="All Users"
                        onChange={p.onSelectHistoryUser}
                        users={p.users}
                        value={p.selectedHistoryUserId}
                    />
                    <Button
                        isLoading={busy.isImportingHistory}
                        leftIcon={
                            busy.isImportingHistory ? undefined : (
                                <ArrowDownTrayIcon className={ic} />
                            )
                        }
                        onClick={p.onPickHistoryFile}
                        size="sm"
                        variant="secondary"
                    >
                        {busy.isImportingHistory ? "Importing..." : "Import"}
                    </Button>
                    <Button
                        isLoading={busy.isExportingHistory}
                        leftIcon={
                            busy.isExportingHistory ? undefined : <ArrowUpTrayIcon className={ic} />
                        }
                        onClick={p.onExportHistory}
                        size="sm"
                        variant="secondary"
                    >
                        {busy.isExportingHistory ? "Exporting..." : "Export"}
                    </Button>
                    <Button
                        disabled={p.selectedHistoryUserId === "all"}
                        isLoading={busy.isClearingHistory}
                        leftIcon={busy.isClearingHistory ? undefined : <TrashIcon className={ic} />}
                        onClick={then(p.onClearHistory)}
                        size="sm"
                        variant="danger"
                    >
                        {busy.isClearingHistory ? "Clearing..." : "Clear History"}
                    </Button>
                </div>
                {p.selectedHistoryUserId !== "all" && selectedHistoryUser && (
                    <UserCard user={selectedHistoryUser} />
                )}
                <p className="mt-3 text-muted text-xs">
                    {p.selectedHistoryUserId === "all"
                        ? "Export all users’ watch history, or import history for existing users. Select a specific user to clear their history."
                        : "Export or import watch history for the selected user only. Clear history will delete all local watch records."}
                </p>
            </Modal>

            <Modal
                isOpen={panel === "templates"}
                onClose={() => setPanel(null)}
                size="lg"
                title="Addon templates"
            >
                <p className="mb-3 text-muted text-sm">
                    Save a user’s or group’s addon set, then deploy it to anyone.
                </p>
                <div className="mb-4 flex flex-wrap gap-2">
                    <Button
                        leftIcon={<DocumentDuplicateIcon className={ic} />}
                        onClick={then(p.onNewTemplate)}
                        size="sm"
                        variant="secondary"
                    >
                        Save New Template
                    </Button>
                    <Button
                        leftIcon={<LinkIcon className={ic} />}
                        onClick={then(p.onImportTemplateCode)}
                        size="sm"
                        variant="secondary"
                    >
                        Import from Code
                    </Button>
                </div>
                {!p.loadingSnapshots && p.snapshots.length === 0 && (
                    <p className="text-muted text-xs">No templates saved yet.</p>
                )}
                <div className="space-y-2">
                    {p.snapshots.map((snap) => {
                        const sourceName =
                            snap.sourceType === "user"
                                ? p.users.find((u) => u.id === snap.sourceId)?.name ||
                                  displayEmail(
                                      p.users.find((u) => u.id === snap.sourceId)?.email
                                  ) ||
                                  "Unknown user"
                                : p.groups.find((g) => g.id === snap.sourceId)?.name ||
                                  "Unknown group";
                        return (
                            <div
                                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default bg-subtle p-3"
                                key={snap.id}
                            >
                                <div className="min-w-0 flex-1 basis-[200px]">
                                    <p className="truncate font-medium text-default text-sm">
                                        {snap.name}
                                    </p>
                                    <p className="truncate text-muted text-xs">
                                        {snap.addonCount} addon{snap.addonCount === 1 ? "" : "s"}{" "}
                                        &middot; {snap.sourceType === "user" ? "User" : "Group"}:{" "}
                                        {sourceName} &middot;{" "}
                                        {new Date(snap.createdAt).toLocaleDateString()}
                                    </p>
                                    {snap.description && (
                                        <p className="mt-0.5 truncate text-subtle text-xs">
                                            {snap.description}
                                        </p>
                                    )}
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                    <Button
                                        leftIcon={<LinkIcon className={ic} />}
                                        onClick={then(() => p.onShareTemplate(snap))}
                                        size="sm"
                                        title="Turn this template into a copy-paste share code"
                                        variant="ghost"
                                    >
                                        Share
                                    </Button>
                                    <Button
                                        leftIcon={<PaperAirplaneIcon className={ic} />}
                                        onClick={then(() => p.onDeployTemplate(snap))}
                                        size="sm"
                                        variant="secondary"
                                    >
                                        Deploy
                                    </Button>
                                    <Button
                                        isLoading={p.deletingSnapshotId === snap.id}
                                        leftIcon={
                                            p.deletingSnapshotId === snap.id ? undefined : (
                                                <TrashIcon className={ic} />
                                            )
                                        }
                                        onClick={then(() => p.onDeleteTemplate(snap))}
                                        size="sm"
                                        variant="danger"
                                    >
                                        Delete
                                    </Button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </Modal>

            <Modal
                isOpen={panel === "backups"}
                onClose={() => setPanel(null)}
                size="md"
                title="Backups"
            >
                <div className="mb-3 flex items-center gap-3">
                    <p className="flex-1 text-muted text-sm">Saved configuration snapshots.</p>
                    <Button
                        isLoading={busy.isBackupRunning}
                        leftIcon={
                            busy.isBackupRunning ? undefined : <ArrowPathIcon className={ic} />
                        }
                        onClick={p.onBackupNow}
                        size="sm"
                        title="Run backup now"
                        variant="secondary"
                    >
                        Backup Now
                    </Button>
                </div>
                {p.backups.length > 0 ? (
                    <div className="max-h-80 space-y-2 overflow-y-auto">
                        {p.backups.map((backup) => (
                            <div
                                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default bg-subtle p-2.5"
                                key={backup.filename}
                            >
                                <div className="min-w-0">
                                    <p className="truncate text-default text-sm">
                                        {p.formatBackupDate(backup.createdAt)}
                                    </p>
                                    <div className="flex items-center gap-1.5">
                                        <p className="text-muted text-xs">
                                            {(backup.size / 1024).toFixed(1)} KB
                                        </p>
                                        {backup.validation &&
                                            (backup.validation.valid ? (
                                                <span
                                                    className="flex items-center gap-1 text-success text-xs"
                                                    title="This backup would restore cleanly"
                                                >
                                                    <CheckCircleIcon className="h-3.5 w-3.5" />
                                                    {backup.validation.counts
                                                        ? `${backup.validation.counts.users}u/${backup.validation.counts.groups}g/${backup.validation.counts.addons}a`
                                                        : "Valid"}
                                                </span>
                                            ) : (
                                                <span
                                                    className="flex items-center gap-1 text-error text-xs"
                                                    title={backup.validation.issues.join("\n")}
                                                >
                                                    <ExclamationTriangleIcon className="h-3.5 w-3.5" />
                                                    {backup.validation.issues.length} issue
                                                    {backup.validation.issues.length === 1
                                                        ? ""
                                                        : "s"}
                                                </span>
                                            ))}
                                    </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                        onClick={() => p.onDownloadBackup(backup.filename)}
                                        size="sm"
                                        title="Download"
                                        variant="ghost"
                                    >
                                        <ArrowDownTrayIcon className={ic} />
                                    </Button>
                                    <Button
                                        onClick={then(() => p.onUserRestore(backup))}
                                        size="sm"
                                        title="Restore just one user from this backup"
                                        variant="ghost"
                                    >
                                        <UserIcon className={ic} />
                                    </Button>
                                    <Button
                                        isLoading={p.restoringBackup === backup.filename}
                                        onClick={then(() => p.onRestoreBackup(backup))}
                                        size="sm"
                                        title="Restore this backup"
                                        variant="ghost"
                                    >
                                        {p.restoringBackup !== backup.filename && (
                                            <ArrowUturnLeftIcon className={ic} />
                                        )}
                                    </Button>
                                    <Button
                                        isLoading={p.deletingBackup === backup.filename}
                                        onClick={then(() => p.onDeleteBackup(backup))}
                                        size="sm"
                                        title="Delete"
                                        variant="ghost"
                                    >
                                        {p.deletingBackup !== backup.filename && (
                                            <TrashIcon className="h-4 w-4 text-error" />
                                        )}
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="text-muted text-xs">
                        {p.loadingBackups
                            ? "Loading backups..."
                            : "No backups yet - click “Backup Now” or wait for the schedule. Files are saved under server folder: data/backup/"}
                    </p>
                )}
            </Modal>

            <Modal
                isOpen={panel === "kit"}
                onClose={() => setPanel(null)}
                size="md"
                title="Recovery kit"
            >
                <p className="mb-4 text-muted text-sm">
                    Users, groups, addons and the Vault in one passphrase-protected file you keep.
                    It restores onto a fresh install even after this server is gone.
                </p>
                <div className="space-y-3">
                    <div>
                        <label className="mb-1.5 block font-medium text-muted text-xs">
                            Export
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                            <PassphraseField
                                onChange={p.onKitExportPassphrase}
                                placeholder="Choose a passphrase (12+ characters)"
                                value={p.kitExportPassphrase}
                            />
                            <Button
                                isLoading={busy.isExportingDrk}
                                leftIcon={
                                    busy.isExportingDrk ? undefined : (
                                        <ArrowDownTrayIcon className={ic} />
                                    )
                                }
                                onClick={p.onExportKit}
                                size="sm"
                                variant="secondary"
                            >
                                Download Kit
                            </Button>
                        </div>
                        <p className="mt-1 text-[11px] text-subtle">
                            Write this passphrase down somewhere safe - it’s the only thing standing
                            between this file and every credential in Vault, and it can’t be
                            recovered if lost.
                        </p>
                    </div>
                    <div className="border-default border-t pt-3">
                        <label className="mb-1.5 block font-medium text-muted text-xs">
                            Restore
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                            <PassphraseField
                                onChange={p.onKitImportPassphrase}
                                placeholder="Passphrase this kit was exported with"
                                value={p.kitImportPassphrase}
                            />
                            <Button
                                isLoading={busy.isImportingDrk}
                                leftIcon={
                                    busy.isImportingDrk ? undefined : (
                                        <ArrowUpTrayIcon className={ic} />
                                    )
                                }
                                onClick={() => {
                                    if (p.kitImportPassphrase.trim().length === 0) {
                                        toast.error(
                                            "Enter the passphrase this kit was exported with first"
                                        );
                                        return;
                                    }
                                    setPanel(null);
                                    p.onPickKitFile();
                                }}
                                size="sm"
                                variant="danger"
                            >
                                Choose Kit File
                            </Button>
                        </div>
                    </div>
                </div>
            </Modal>

            <Modal
                isOpen={panel === "move"}
                onClose={() => setPanel(null)}
                size="lg"
                title="Move to a new server"
            >
                <p className="text-muted text-sm">
                    One code moves everything, live, no file to handle - for when the old server is
                    still running. If it is already gone, restore a recovery kit instead.
                </p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className="mb-1.5 block font-medium text-muted text-xs">
                            This is the OLD server
                        </label>
                        <p className="mb-2 text-subtle text-xs">
                            Generate a code here, paste it on the new instance. Single-use, dies in
                            15 minutes, and the new server fetches directly from this one - both
                            must be able to reach each other.
                        </p>
                        <Button
                            isLoading={busy.isOfferingMigration}
                            onClick={p.onOfferMigration}
                            size="sm"
                            variant="secondary"
                        >
                            Generate migration code
                        </Button>
                        {p.migrationCode && (
                            <div className="mt-2 flex items-center gap-2">
                                <code className="flex-1 break-all rounded-lg bg-surface-hover p-2 font-mono text-subtle text-xs">
                                    {p.migrationCode}
                                </code>
                                <Button
                                    aria-label="Copy code"
                                    onClick={async () => {
                                        if (!p.migrationCode) {
                                            return;
                                        }
                                        if (await copyToClipboard(p.migrationCode)) {
                                            toast.success("Code copied");
                                        } else {
                                            toast.error("Couldn’t copy the code", {
                                                line: "Select the text and copy it by hand.",
                                            });
                                        }
                                    }}
                                    size="sm"
                                    variant="ghost"
                                >
                                    <DocumentDuplicateIcon className={ic} />
                                </Button>
                            </div>
                        )}
                    </div>
                    <div>
                        <label className="mb-1.5 block font-medium text-muted text-xs">
                            This is the NEW server
                        </label>
                        <p className="mb-2 text-subtle text-xs">
                            Paste the code from the old instance. This REPLACES everything currently
                            here - meant for a fresh install.
                        </p>
                        <div className="flex items-center gap-2">
                            <input
                                autoComplete="off"
                                className="input-base min-w-0 flex-1 px-3 py-2 font-mono text-sm"
                                onChange={(e) => p.onReceiveCode(e.target.value)}
                                placeholder="slickmig1.…"
                                spellCheck={false}
                                value={p.receiveCode}
                            />
                            <Button
                                disabled={!p.receiveCode.trim()}
                                isLoading={busy.isReceivingMigration}
                                onClick={then(p.onReceiveMigration)}
                                size="sm"
                                variant="primary"
                            >
                                Receive
                            </Button>
                        </div>
                    </div>
                </div>
            </Modal>
        </TileContext.Provider>
    );
}
