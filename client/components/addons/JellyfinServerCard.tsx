"use client";

// A Jellyfin server on the Addons page: which groups it's given to and how
// many of their people have their account yet. Opens its settings.

import { UsersIcon } from "@heroicons/react/24/outline";
import { JellyfinLogo } from "@/components/jellyfin/JellyfinLogo";
import { TVFocusable } from "@/components/tv/TVFocusable";
import { Badge, Card } from "@/components/ui";
import type { HouseholdServer } from "@/lib/api";

export function JellyfinServerCard({
    server,
    onOpen,
    focusable,
}: {
    server: HouseholdServer;
    onOpen: () => void;
    focusable?: boolean;
}) {
    const status = server.groups.length
        ? `${server.people} ${server.people === 1 ? "person" : "people"} in ${server.groups.map((g) => g.name).join(", ")}`
        : "Not given to a group yet";
    const card = (
        <Card
            className="addon-card group tap-card relative h-full cursor-pointer"
            onClick={onOpen}
            padding="none"
            variant="interactive"
        >
            <div className="addon-card-body">
                <div className="flex items-center gap-2.5">
                    <div
                        className="addon-card-icon flex shrink-0 items-center justify-center rounded-xl"
                        style={{ background: "#000b25", border: "1px solid rgba(120,130,220,.35)" }}
                    >
                        <JellyfinLogo size={26} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h3 className="addon-card-name truncate font-semibold text-default transition-all group-hover:text-primary">
                            {server.name}
                        </h3>
                        {server.address !== server.name && (
                            <p className="truncate text-muted text-sm">{server.address}</p>
                        )}
                    </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Badge size="sm" variant="aiostreams">
                        Jellyfin server
                    </Badge>
                    {server.groups.map((g) => (
                        <span
                            className="inline-flex items-center gap-1 rounded-full border border-default px-2 py-0.5 font-medium text-default text-xs"
                            key={g.id}
                        >
                            <UsersIcon className="h-3 w-3 text-secondary" /> {g.name}
                        </span>
                    ))}
                </div>
                <p className="mt-2.5 text-muted text-sm">
                    {status}
                    {server.people > 0 && (
                        <>
                            {" · "}
                            <span className="quick-approved">
                                {server.withAccounts}{" "}
                                {server.withAccounts === 1 ? "has an account" : "have accounts"}
                            </span>
                            {server.waiting > 0 &&
                                ` · ${server.waiting} get theirs on the next sync`}
                        </>
                    )}
                </p>
            </div>
        </Card>
    );
    return focusable ? <TVFocusable onEnterPress={onOpen}>{card}</TVFocusable> : card;
}
