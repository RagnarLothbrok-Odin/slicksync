"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { PageSection } from "@/components/layout/PageContainer";
import { Card } from "@/components/ui";
import { ArrangeSection, HiddenTray } from "@/components/ui/Arrange";
import { V2Rows, V2SetRow } from "@/components/v2/SettingsV2";
import { V2Button } from "@/components/v2/V2Bits";
import type { PageArrange } from "@/lib/arrange";

const link = "text-primary hover:underline";

const PEOPLE = [
    {
        href: "https://github.com/iamneur0",
        name: "iamneur0",
        what: (
            <>
                created{" "}
                <a
                    className={link}
                    href="https://github.com/iamneur0/syncio"
                    rel="noreferrer"
                    target="_blank"
                >
                    Syncio
                </a>
                , the engine SlickSync is built on.
            </>
        ),
    },
    {
        href: "https://github.com/Avangelista",
        name: "Avangelista",
        what: <>the ideas behind signing in to Nuvio.</>,
    },
    {
        href: "https://github.com/Sonicx161/AIOManager",
        name: "Sonicx161",
        what: <>created AIOManager, which inspired the Vault.</>,
    },
    { href: "https://github.com/0xConstant1", name: "0xConstant1", what: <>created LumiereDB.</> },
    {
        href: "https://github.com/cedya77/aiometadata",
        name: "cedya77",
        what: <>created AIOMetadata, whose LumiereDB guide this follows.</>,
    },
];

const link2 = "text-primary hover:underline";

function Credits() {
    return (
        <ul className="space-y-1.5 text-muted text-sm">
            {PEOPLE.map((p) => (
                <li key={p.name}>
                    <a
                        className={`${link2} font-medium`}
                        href={p.href}
                        rel="noreferrer"
                        target="_blank"
                    >
                        {p.name}
                    </a>{" "}
                    - {p.what}
                </li>
            ))}
        </ul>
    );
}

function DataSources({ lumiere }: { lumiere: boolean }) {
    return (
        <ul className="space-y-1.5 text-muted text-sm">
            {lumiere && (
                <li>
                    Titles from LumiereDB come from IMDb&apos;s public datasets, under IMDb&apos;s
                    terms for personal, non-commercial use - which ask for this exact line:
                    &ldquo;Information courtesy of IMDb (
                    <a
                        className={link2}
                        href="https://www.imdb.com"
                        rel="noreferrer"
                        target="_blank"
                    >
                        https://www.imdb.com
                    </a>
                    ). Used with permission.&rdquo;
                </li>
            )}
            <li>This product uses the TMDB API but is not endorsed or certified by TMDB.</li>
            <li>
                Titles and posters also come from Cinemeta and, with your own keys, OMDb, MDBList
                and RPDB.
            </li>
            <li>
                The Stremio, Nuvio, Jellyfin and AIOStreams names and logos belong to their own
                projects. The Jellyfin logo is used under CC BY-SA 4.0.
            </li>
        </ul>
    );
}

function PrivacyText({ shared }: { shared: boolean }) {
    return (
        <div className="space-y-2 text-muted text-sm">
            <p>
                Everything SlickSync keeps - accounts, watch history, keys - is stored in this
                instance&apos;s own database, on the server it runs on. Nothing is sent back to the
                SlickSync project or its developer. It only talks to the services you connect
                (Stremio, Nuvio, Jellyfin, TMDB and the rest) and to GitHub, to check for new
                versions.
            </p>
            {shared && (
                <div className="space-y-2 rounded-xl border border-default p-3">
                    <p className="font-medium text-default">
                        This is a shared instance, run by someone else
                    </p>
                    <p>
                        They run the server, so they can reach what&apos;s stored on it - not only
                        what SlickSync shows them:
                    </p>
                    <ul className="list-disc space-y-1 pl-5">
                        <li>
                            Their admin page lists every account: its id and name, when it was made
                            and last signed in to, and how many people, groups, addons and records
                            it has. From there they can switch an account off, delete it, or send
                            every account a notice.
                        </li>
                        <li>
                            The database holds what you add here: your sign-ins to Stremio, Nuvio
                            and the rest, addons, watch history, catalogs, settings and keys.
                            Sign-ins and keys are encrypted, but with this server&apos;s own key, so
                            whoever runs the server could read them.
                        </li>
                        <li>
                            The server&apos;s logs note what SlickSync is doing, such as failed
                            syncs - some lines name a person or a title. Email addresses are left
                            out of them.
                        </li>
                    </ul>
                    <p>
                        Nothing else is collected, and nothing goes to the SlickSync project. Use a
                        shared instance run by someone you trust.
                    </p>
                    <p>
                        To cut off access at any time, delete your account here (Settings → Security
                        → Delete Account). Then sign SlickSync out from your Stremio, Nuvio or
                        Jellyfin account, or change that account&apos;s password, so its old sign-in
                        stops working.
                    </p>
                </div>
            )}
        </div>
    );
}

export const ABOUT_KEYS = ["about"];

/** Settings -> About in the v2 page design: version, your data, credits, data sources and privacy as short rows. */
export function AboutV2({
    arrange,
    lumiere,
    shared,
}: {
    arrange: PageArrange;
    lumiere: boolean;
    shared: boolean;
}) {
    const [open, setOpen] = useState<string | null>(null);
    const version = (process.env.NEXT_PUBLIC_APP_VERSION as string) || "dev";
    const toggle = (id: string, show: string) => (
        <V2Button onClick={() => setOpen(open === id ? null : id)}>
            {open === id ? "Hide" : show}
        </V2Button>
    );
    const below = (id: string, body: ReactNode) => (open === id ? body : undefined);
    const about = (
        <ArrangeSection
            arrange={arrange}
            id="about"
            key="about"
            meta={`v${version}`}
            noun="section"
            title="SlickSync"
        >
            <V2Rows>
                <V2SetRow
                    control={
                        <Link className="v2-btn" href="/changelog">
                            What’s new
                        </Link>
                    }
                    line={`v${version}`}
                    title="Version"
                />
                <V2SetRow
                    control={
                        <Link className="v2-btn" href="/tasks">
                            Open Tasks
                        </Link>
                    }
                    line="Everything stays in this server’s own database. Backups and its size are on Tasks."
                    title="Your data"
                />
                <V2SetRow
                    below={below("credits", <Credits />)}
                    control={toggle("credits", "Show")}
                    line="The open-source projects SlickSync is built on"
                    title="Credits"
                />
                <V2SetRow
                    below={below("data", <DataSources lumiere={lumiere} />)}
                    control={toggle("data", "Show")}
                    line="Where titles, posters and ratings come from"
                    title="Data sources"
                />
                <V2SetRow
                    below={below("privacy", <PrivacyText shared={shared} />)}
                    control={toggle("privacy", "Read")}
                    line="What leaves this server, and why"
                    title="Privacy"
                />
            </V2Rows>
            <div className="mt-4 space-y-1 text-subtle text-xs">
                <p>
                    © 2025-present slicknsliding. SlickSync is free software under the MIT license,
                    built on Syncio © 2025 neur0.
                </p>
                <p>
                    SlickSync isn&apos;t affiliated with or endorsed by Stremio, Nuvio, Jellyfin,
                    IMDb or TMDB.
                </p>
            </div>
        </ArrangeSection>
    );
    return (
        <>
            {arrange.shown.map((k) => (k === "about" ? about : null))}
            <HiddenTray arrange={arrange} labelOf={() => "SlickSync"} />
        </>
    );
}

/** Settings -> About: who SlickSync is built on, and where its data comes from. */
export function AboutPanel({ lumiere, shared }: { lumiere: boolean; shared: boolean }) {
    return (
        <PageSection className="mb-6">
            <Card padding="lg">
                <div className="mb-5 flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-muted">
                        <InformationCircleIcon className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                        <h3 className="font-display font-semibold text-base text-default">About</h3>
                        <p className="text-muted text-xs">Credits, data sources and privacy.</p>
                    </div>
                </div>

                <h4 className="mb-2 font-semibold text-default text-sm">Credits</h4>
                <ul className="mb-5 space-y-1.5 text-muted text-sm">
                    {PEOPLE.map((p) => (
                        <li key={p.name}>
                            <a
                                className={`${link} font-medium`}
                                href={p.href}
                                rel="noreferrer"
                                target="_blank"
                            >
                                {p.name}
                            </a>{" "}
                            - {p.what}
                        </li>
                    ))}
                </ul>

                <h4 className="mb-2 font-semibold text-default text-sm">Data</h4>
                <ul className="space-y-1.5 text-muted text-sm">
                    {lumiere && (
                        <li>
                            Titles from LumiereDB come from IMDb&apos;s public datasets, under
                            IMDb&apos;s terms for personal, non-commercial use - which ask for this
                            exact line: &ldquo;Information courtesy of IMDb (
                            <a
                                className={link}
                                href="https://www.imdb.com"
                                rel="noreferrer"
                                target="_blank"
                            >
                                https://www.imdb.com
                            </a>
                            ). Used with permission.&rdquo;
                        </li>
                    )}
                    <li>
                        This product uses the TMDB API but is not endorsed or certified by TMDB.
                    </li>
                    <li>
                        Titles and posters also come from Cinemeta and, with your own keys, OMDb,
                        MDBList and RPDB.
                    </li>
                    <li>
                        The Stremio, Nuvio, Jellyfin and AIOStreams names and logos belong to their
                        own projects. The Jellyfin logo is used under CC BY-SA 4.0.
                    </li>
                </ul>

                <h4 className="mt-5 mb-2 font-semibold text-default text-sm">Privacy</h4>
                <div className="space-y-2 text-muted text-sm">
                    <p>
                        Everything SlickSync keeps - accounts, watch history, keys - is stored in
                        this instance&apos;s own database, on the server it runs on. Nothing is sent
                        back to the SlickSync project or its developer. It only talks to the
                        services you connect (Stremio, Nuvio, Jellyfin, TMDB and the rest) and to
                        GitHub, to check for new versions.
                    </p>
                    {shared && (
                        <div className="space-y-2 rounded-xl border border-default p-3">
                            <p className="font-medium text-default">
                                This is a shared instance, run by someone else
                            </p>
                            <p>
                                They run the server, so they can reach what&apos;s stored on it -
                                not only what SlickSync shows them:
                            </p>
                            <ul className="list-disc space-y-1 pl-5">
                                <li>
                                    Their admin page lists every account: its id and name, when it
                                    was made and last signed in to, and how many people, groups,
                                    addons and records it has. From there they can switch an account
                                    off, delete it, or send every account a notice.
                                </li>
                                <li>
                                    The database holds what you add here: your sign-ins to Stremio,
                                    Nuvio and the rest, addons, watch history, catalogs, settings
                                    and keys. Sign-ins and keys are encrypted, but with this
                                    server&apos;s own key, so whoever runs the server could read
                                    them.
                                </li>
                                <li>
                                    The server&apos;s logs note what SlickSync is doing, such as
                                    failed syncs - some lines name a person or a title. Email
                                    addresses are left out of them.
                                </li>
                            </ul>
                            <p>
                                Nothing else is collected, and nothing goes to the SlickSync
                                project. Use a shared instance run by someone you trust.
                            </p>
                            <p>
                                To cut off access at any time, delete your account here (Settings →
                                Security → Delete Account). Then sign SlickSync out from your
                                Stremio, Nuvio or Jellyfin account, or change that account&apos;s
                                password, so its old sign-in stops working.
                            </p>
                        </div>
                    )}
                </div>

                <div className="mt-5 space-y-1 border-default border-t pt-4 text-subtle text-xs">
                    <p>
                        © 2025-present slicknsliding. SlickSync is free software under the MIT
                        license, built on Syncio © 2025 neur0.
                    </p>
                    <p>
                        SlickSync isn&apos;t affiliated with or endorsed by Stremio, Nuvio,
                        Jellyfin, IMDb or TMDB.
                    </p>
                </div>
            </Card>
        </PageSection>
    );
}
