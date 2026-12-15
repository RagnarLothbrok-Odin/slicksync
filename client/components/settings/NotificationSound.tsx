"use client";

import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import { useNotifySound } from "@/lib/arrange";
import { playSound, SOUNDS } from "@/lib/notifySound";

/**
 * Settings → Notifications: a short sound when a notification arrives while
 * SlickSync is open - a switch, the sound, and how loud. Saved to the account.
 */
export function NotificationSound() {
    const { sound, setSound } = useNotifySound();
    return (
        <div data-setting="Notification sound">
            <div className="flex items-center gap-3.5">
                <div className="min-w-0 flex-1">
                    <p className="font-medium text-default text-sm">Notification sound</p>
                    <p className="text-muted text-xs">
                        A short sound when a notification arrives while SlickSync is open. When it
                        is closed, your device plays its own notification sound.
                    </p>
                </div>
                <ToggleSwitch checked={sound.on} onChange={() => setSound({ on: !sound.on })} />
            </div>
            <div className={sound.on ? "" : "pointer-events-none opacity-50"}>
                <div aria-label="Sound" className="mt-3 flex flex-wrap gap-2" role="radiogroup">
                    {SOUNDS.map((s) => (
                        <button
                            aria-checked={sound.kind === s.id}
                            className={`v2-btn sound-pick${sound.kind === s.id ? "on" : ""}`}
                            key={s.id}
                            onClick={() => {
                                setSound({ kind: s.id });
                                playSound(s.id, sound.volume);
                            }}
                            role="radio"
                            type="button"
                        >
                            {s.name}
                        </button>
                    ))}
                </div>
                <label className="mt-3 flex items-center gap-3 text-default text-sm">
                    <span className="font-medium">Volume</span>
                    <input
                        aria-label="Notification sound volume"
                        className="w-44"
                        max={100}
                        min={5}
                        onChange={(e) => setSound({ volume: Number(e.target.value) / 100 })}
                        onKeyUp={(e) =>
                            playSound(
                                sound.kind,
                                Number((e.target as HTMLInputElement).value) / 100
                            )
                        }
                        onPointerUp={(e) =>
                            playSound(
                                sound.kind,
                                Number((e.target as HTMLInputElement).value) / 100
                            )
                        }
                        step={5}
                        style={{ accentColor: "var(--color-primary)" }}
                        type="range"
                        value={Math.round(sound.volume * 100)}
                    />
                </label>
            </div>
        </div>
    );
}
