"use client";

// A small list of groups that opens under the button that asked for it ("Add
// to group" in the Users selection bar). Pressing a group picks it.

import { AnchoredPopup } from "@/components/user/AnchoredPopup";

export function GroupPickPopup({
    anchorRef,
    groups,
    onPick,
    onClose,
}: {
    anchorRef: React.RefObject<HTMLElement | null>;
    groups: { id: string; name: string }[];
    onPick: (groupId: string) => void;
    onClose: () => void;
}) {
    return (
        <AnchoredPopup
            align="start"
            anchorRef={anchorRef}
            caret
            closeButton={false}
            label="Add to group"
            onClose={onClose}
            width={240}
        >
            {groups.length === 0 ? (
                <div className="pop-row text-muted">
                    No groups yet. Make one on the Groups page.
                </div>
            ) : (
                <div aria-label="Groups" role="menu" style={{ maxHeight: 280, overflowY: "auto" }}>
                    {groups.map((g) => (
                        <button
                            className="pop-row"
                            key={g.id}
                            onClick={() => onPick(g.id)}
                            role="menuitem"
                            type="button"
                        >
                            <span className="text-default">{g.name}</span>
                        </button>
                    ))}
                </div>
            )}
        </AnchoredPopup>
    );
}
