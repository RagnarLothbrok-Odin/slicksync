"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { Glide } from "@/components/ui/Glide";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/relativeTime";

interface Job {
    label: string;
    lastRunAt: string;
    message: string | null;
    name: string;
    ok: boolean;
}

/** Maintenance -> Background jobs: what SlickSync runs by itself, when each
 *  last ran and whether it went well. Folded every visit; the whole strip is
 *  the button. Not shown where the jobs belong to the whole instance (the
 *  public one). */
export function BackgroundJobs() {
    const [jobs, setJobs] = useState<Job[] | null>(null);
    const [open, setOpen] = useState(false);

    const load = useCallback(() => {
        api.getBackgroundJobs()
            .then((r) => setJobs(r.available ? r.jobs : null))
            .catch(() => setJobs(null));
    }, []);
    useEffect(() => {
        load();
    }, [load]);

    if (jobs === null) {
        return null;
    }
    const needLook = jobs.filter((j) => !j.ok).length;
    const summary =
        jobs.length === 0
            ? "Nothing has run yet since SlickSync started"
            : needLook > 0
              ? `${needLook} need${needLook === 1 ? "s" : ""} a look`
              : `${jobs.length} running \u00b7 all fine`;

    return (
        <Card padding="none">
            <button
                aria-expanded={open}
                className="flex w-full items-center gap-3 p-4 text-left md:p-5"
                onClick={() => {
                    if (!open) {
                        load();
                    }
                    setOpen((v) => !v);
                }}
                type="button"
            >
                <span
                    aria-hidden="true"
                    className="job-dot"
                    style={{
                        background: needLook > 0 ? "var(--color-warning)" : "var(--color-success)",
                    }}
                />
                <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-base text-default">
                        Background jobs
                    </span>
                    <span className="mt-0.5 block text-muted text-xs">{summary}</span>
                </span>
                <ChevronDownIcon
                    aria-hidden="true"
                    className={`h-5 w-5 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
                />
            </button>
            <Glide open={open && jobs.length > 0}>
                <ul className="border-default border-t">
                    {jobs.map((j) => (
                        <li
                            className="flex items-center gap-3 border-default border-t px-4 py-3 first:border-t-0 md:px-5"
                            key={j.name}
                        >
                            <span
                                aria-hidden="true"
                                className="job-dot"
                                style={{
                                    background: j.ok
                                        ? "var(--color-success)"
                                        : "var(--color-warning)",
                                }}
                            />
                            <span className="min-w-0 flex-1">
                                <span className="block font-medium text-default text-sm">
                                    {j.label}
                                </span>
                                {!j.ok && j.message && (
                                    <span className="mt-0.5 block break-words text-muted text-xs">
                                        {j.message}
                                    </span>
                                )}
                            </span>
                            <span className="shrink-0 text-muted text-xs">
                                {formatRelativeTime(j.lastRunAt) ?? "Not yet"}
                            </span>
                        </li>
                    ))}
                </ul>
            </Glide>
        </Card>
    );
}
