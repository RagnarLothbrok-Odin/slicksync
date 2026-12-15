"use client";

import { CheckIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { PushTestResult } from "@/lib/pushDevices";

// "Send a test" for a notifications row: the button, and under the row one
// line per device - a check and "Arrived just now" when the push service took
// it, a cross and the reason when it did not. Shared by the admin's row
// (PushNotificationToggle) and a person's own (PersonPushRow); each passes the
// call that reaches only its own devices, and the name its Devices list shows.

/** Sends a test through `run` and keeps what came back. */
export function usePushTest(run: () => Promise<PushTestResult[]>) {
    const [testing, setTesting] = useState(false);
    const [results, setResults] = useState<PushTestResult[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const send = async () => {
        setTesting(true);
        setError(null);
        try {
            setResults(await run());
        } catch (e) {
            setResults(null);
            setError((e as Error)?.message || "Could not send the test");
        } finally {
            setTesting(false);
        }
    };
    return { error, results, send, testing };
}

export function PushTestButton({
    testing,
    onClick,
    disabled,
}: {
    testing: boolean;
    onClick: () => void;
    disabled?: boolean;
}) {
    return (
        <Button
            disabled={disabled}
            isLoading={testing}
            onClick={onClick}
            size="sm"
            variant="secondary"
        >
            Send a test
        </Button>
    );
}

export function PushTestLines({
    results,
    error,
    nameOf,
}: {
    results: PushTestResult[] | null;
    error: string | null;
    nameOf: (r: PushTestResult) => string;
}) {
    if (error) {
        return (
            <p className="text-muted text-xs" role="status">
                {error}.
            </p>
        );
    }
    if (!results) {
        return null;
    }
    if (results.length === 0) {
        return (
            <p className="text-muted text-xs" role="status">
                No device has notifications on yet. Turn them on first, then send a test.
            </p>
        );
    }
    return (
        <ul className="space-y-2" role="status">
            {results.map((r) => (
                <li className="flex items-start gap-2.5" key={r.id}>
                    {r.ok ? (
                        <CheckIcon
                            aria-label="Arrived"
                            className="mt-0.5 h-4 w-4 shrink-0 text-success"
                        />
                    ) : (
                        <XMarkIcon
                            aria-label="Did not arrive"
                            className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                        />
                    )}
                    <span className="min-w-0">
                        <span className="block font-medium text-default text-sm">{nameOf(r)}</span>
                        <span className="block text-muted text-xs">
                            {r.ok ? "Arrived just now" : r.reason}
                        </span>
                    </span>
                </li>
            ))}
        </ul>
    );
}

/** True on a phone or tablet, where the browser's notification switch lives in the device's Settings. */
export function onPhone(): boolean {
    if (typeof navigator === "undefined") {
        return false;
    }
    return /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
}

/** What to do when this browser has notifications blocked. */
export function PushBlockedLine() {
    return (
        <p className="text-muted text-xs">
            <span className="font-semibold text-default">
                Notifications are blocked in this browser.
            </span>{" "}
            {onPhone()
                ? "Open your phone’s Settings, find this browser or SlickSync, and allow notifications. Then come back here."
                : "Click the icon left of the address, set Notifications to Allow, then come back here."}
        </p>
    );
}
