// «Shortcuts» area of Settings: each app action with its keyboard shortcut. Clicking a shortcut
// waits for the new keys: the next combination with ⌘ (Ctrl on Windows and Linux) becomes its
// shortcut, unless another action, the editor or the system already uses it (it says so and keeps
// waiting). Escape or a click outside cancel. Each changed shortcut can be reset to the default.
// Below, the editor's fixed shortcuts, just to see them.
// Changes are saved in `Settings.atajos_de_teclado` (see `src/shortcuts.ts`); the menu ones
// (Settings, new chamber, compile) are applied by Rust when rebuilding the menu.

import { useEffect, useState } from "react";
import type { Settings } from "../settings";
import {
  SHORTCUT_ACTIONS,
  EDITOR_SHORTCUTS,
  IS_MAC,
  ActionId,
  actionShortcut,
  keyShortcut,
  shortcutsWithChange,
  shortcutRejection,
  shortcutText,
} from "../shortcuts";
import { Icon } from "../Icon";
import { useUiText } from "../language";

interface Props {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
}

export function ShortcutsPanel({ settings, changeSettings }: Props) {
  const uiText = useUiText();
  const chosenShortcuts = settings.atajos_de_teclado;
  // Action waiting for its new keys, or null; and the notice if the combination couldn't be used.
  const [waitingAction, setWaitingAction] = useState<ActionId | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  /** Stops waiting for keys (on choosing, cancelling or clicking outside). */
  const stopWaiting = () => {
    setWaitingAction(null);
    setAviso(null);
  };

  // While an action waits for its keys, the next combination is for it and nothing else: it's
  // listened to before anyone (capture phase) and doesn't go on to the other shortcuts nor to
  // Settings, so Escape doesn't close them and Cmd+N doesn't open a note.
  useEffect(() => {
    if (!waitingAction) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape" && !event.metaKey && !event.ctrlKey) return stopWaiting();
      const shortcut = keyShortcut(event, IS_MAC);
      if (!shortcut) return; // Only modifiers, or ⌘ / Ctrl missing: keeps waiting.
      const reason = shortcutRejection(chosenShortcuts, waitingAction, shortcut);
      if (reason) {
        setAviso(
          reason.type === "reserved"
            ? uiText.shortcutReserved(shortcutText(shortcut, IS_MAC))
            : uiText.shortcutInUse(shortcutText(shortcut, IS_MAC), uiText.shortcutActions[reason.id]),
        );
        return;
      }
      changeSettings({ atajos_de_teclado: shortcutsWithChange(chosenShortcuts, waitingAction, shortcut) });
      stopWaiting();
    };
    const cancelOnClick = () => stopWaiting();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", cancelOnClick);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", cancelOnClick);
    };
  }, [waitingAction, chosenShortcuts, changeSettings, uiText]);

  const hasChangedShortcuts = Object.keys(chosenShortcuts).length > 0;

  return (
    <>
      <h1>{uiText.areas.atajos}</h1>
      <div className="setting">
        <p className="setting-help">{uiText.shortcutsHelp(IS_MAC ? "⌘" : "Ctrl")}</p>
        <div className="shortcuts-list">
          {SHORTCUT_ACTIONS.map((action) => {
            const isWaiting = action.id === waitingAction;
            const isChanged = action.id in chosenShortcuts;
            return (
              <div key={action.id} className="shortcut">
                <span className="shortcut-name">{uiText.shortcutActions[action.id]}</span>
                {isChanged && !isWaiting && (
                  <button
                    className="shortcut-reset"
                    title={uiText.resetShortcut(shortcutText(action.byDefault, IS_MAC))}
                    aria-label={uiText.resetShortcut(shortcutText(action.byDefault, IS_MAC))}
                    onClick={() => changeSettings({ atajos_de_teclado: shortcutsWithChange(chosenShortcuts, action.id, null) })}
                  >
                    <Icon iconName="rotate-ccw" sizeInPixels={13} />
                  </button>
                )}
                <button
                  className={`shortcut-keys${isWaiting ? " waiting" : ""}${isChanged ? " changed" : ""}`}
                  // Stops mousedown: otherwise, the click that starts the wait would cancel it instantly.
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={() => (isWaiting ? stopWaiting() : (setWaitingAction(action.id), setAviso(null)))}
                >
                  {isWaiting ? uiText.pressTheKeys : shortcutText(actionShortcut(chosenShortcuts, action.id), IS_MAC)}
                </button>
                {isWaiting && aviso && <span className="shortcut-notice">{aviso}</span>}
              </div>
            );
          })}
        </div>
        {hasChangedShortcuts && (
          <button className="setting-button" onClick={() => changeSettings({ atajos_de_teclado: {} })}>
            {uiText.resetAllShortcuts}
          </button>
        )}
      </div>
      <div className="setting">
        <div className="setting-title">{uiText.editorShortcuts}</div>
        <div className="shortcuts-list">
          {EDITOR_SHORTCUTS.map((editorShortcut) => (
            <div key={editorShortcut.id} className="shortcut">
              <span className="shortcut-name">{uiText.shortcutActions[editorShortcut.id]}</span>
              <kbd className="shortcut-keys fixed">{shortcutText(editorShortcut.shortcut, IS_MAC)}</kbd>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
