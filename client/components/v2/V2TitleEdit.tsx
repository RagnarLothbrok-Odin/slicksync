"use client";

// The v2 detail pages (an addon, a group) let their title and description be
// changed right where they are read: a small pencil beside each turns both into
// fields with one tick and one cross. `useTitleEdit` hands back the two pieces
// the page drops into V2DetailHead: the title, and the description line.

import { CheckIcon, PencilIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { type ReactNode, useEffect, useRef, useState } from "react";

export interface TitlePatch {
    description?: string;
    name?: string;
}

const FIELD_W = "min(560px, calc(100vw - 180px))";

export function useTitleEdit({
    name,
    description,
    canEdit,
    onSave,
    descriptionHint = "Add a description",
    label = "name",
}: {
    name: string;
    description?: string | null;
    /** False while the page is still loading. */
    canEdit: boolean;
    /** Only the fields that changed. Return false to keep the fields open (the save failed). */
    onSave: (patch: TitlePatch) => Promise<boolean | void> | boolean | void;
    descriptionHint?: string;
    label?: string;
}): { title: ReactNode; description: ReactNode; editing: boolean } {
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [n, setN] = useState(name);
    const [d, setD] = useState(description || "");
    const focusDesc = useRef(false);
    const nameRef = useRef<HTMLInputElement>(null);
    const descRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!editing) {
            return;
        }
        (focusDesc.current ? descRef.current : nameRef.current)?.focus();
        (focusDesc.current ? descRef.current : nameRef.current)?.select();
    }, [editing]);

    const start = (toDescription: boolean) => {
        focusDesc.current = toDescription;
        setN(name);
        setD(description || "");
        setEditing(true);
    };
    const cancel = () => setEditing(false);
    const save = async () => {
        const nextName = n.trim();
        const nextDesc = d.trim();
        if (!nextName) {
            return;
        }
        const patch: TitlePatch = {};
        if (nextName !== name) {
            patch.name = nextName;
        }
        if (nextDesc !== (description || "")) {
            patch.description = nextDesc;
        }
        if (!patch.name && patch.description === undefined) {
            setEditing(false);
            return;
        }
        setSaving(true);
        try {
            const ok = await onSave(patch);
            if (ok !== false) {
                setEditing(false);
            }
        } finally {
            setSaving(false);
        }
    };
    const keys = (e: React.KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === "Enter") {
            e.preventDefault();
            void save();
        }
        if (e.key === "Escape") {
            cancel();
        }
    };

    const pencil = (aria: string, toDescription: boolean, small?: boolean) => (
        <button
            aria-label={aria}
            className="arrange-icon"
            onClick={() => start(toDescription)}
            style={
                small
                    ? { borderRadius: 8, height: 26, verticalAlign: "middle", width: 26 }
                    : { verticalAlign: "middle" }
            }
            title={aria}
            type="button"
        >
            <PencilIcon className="h-4 w-4" />
        </button>
    );

    if (editing) {
        return {
            description: (
                <input
                    aria-label="Change the description"
                    className="input-base block px-3 py-1.5 text-[14px]"
                    maxLength={500}
                    onChange={(e) => setD(e.target.value)}
                    onKeyDown={keys}
                    placeholder={descriptionHint}
                    ref={descRef}
                    style={{ maxWidth: FIELD_W, width: `min(${FIELD_W}, 100%)` }}
                    value={d}
                />
            ),
            editing,
            title: (
                <span className="flex items-center gap-2" style={{ width: FIELD_W }}>
                    <input
                        aria-label={`Change the ${label}`}
                        className="input-base min-w-0 flex-1 px-3 py-1.5 font-bold"
                        maxLength={120}
                        onChange={(e) => setN(e.target.value)}
                        onKeyDown={keys}
                        ref={nameRef}
                        style={{ fontSize: 24 }}
                        value={n}
                    />
                    <button
                        aria-label="Save"
                        className="arrange-icon shrink-0"
                        disabled={saving || !n.trim()}
                        onClick={() => void save()}
                        title="Save"
                        type="button"
                    >
                        <CheckIcon className="h-4 w-4" />
                    </button>
                    <button
                        aria-label="Cancel"
                        className="arrange-icon shrink-0"
                        onClick={cancel}
                        title="Cancel"
                        type="button"
                    >
                        <XMarkIcon className="h-4 w-4" />
                    </button>
                </span>
            ),
        };
    }
    return {
        description: description ? (
            <span className="min-w-0 text-[14.5px] text-muted" style={{ overflowWrap: "anywhere" }}>
                {description}
                {canEdit && <> {pencil("Change the description", true, true)}</>}
            </span>
        ) : canEdit ? (
            <button
                className="text-left text-[13.5px] text-muted hover:text-default"
                onClick={() => start(true)}
                type="button"
            >
                {descriptionHint}
            </button>
        ) : null,
        editing,
        title: (
            <>
                {name}
                {canEdit && <> {pencil(`Change the ${label}`, false)}</>}
            </>
        ),
    };
}

/** For a page that can't call the hook (it has returned early before here): the same pieces, by render prop. */
export function V2TitleEdit({
    children,
    ...opts
}: Parameters<typeof useTitleEdit>[0] & {
    children: (parts: { title: ReactNode; description: ReactNode; editing: boolean }) => ReactNode;
}) {
    return <>{children(useTitleEdit(opts))}</>;
}
