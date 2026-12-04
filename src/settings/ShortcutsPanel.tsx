// Área «Atajos» de Ajustes: cada acción de la app con su atajo de teclado. Al hacer clic en un
// atajo, espera las teclas nuevas: la siguiente combinación con ⌘ (Ctrl en Windows y Linux) queda
// como su atajo, salvo que ya la use otra acción, el editor o el sistema (lo avisa y sigue
// esperando). Escape o un clic fuera cancelan. Cada atajo cambiado se puede volver al de por
// defecto. Debajo, los atajos fijos del editor, solo para verlos.
// Los cambios se guardan en `Ajustes.atajos_de_teclado` (ver `src/shortcuts.ts`); los del menú
// (Ajustes, cámara nueva, compilar) los aplica Rust al rehacer el menú.

import { useEffect, useState } from "react";
import type { Settings } from "../settings";
import {
  SHORTCUT_ACTIONS,
  EDITOR_SHORTCUTS,
  ES_MAC,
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

export function ShortcutsPanel({ settings: ajustes, changeSettings: cambiarAjustes }: Props) {
  const uiText = useUiText();
  const chosenShortcuts = ajustes.atajos_de_teclado;
  // Acción que espera sus teclas nuevas, o null; y el aviso si la combinación no se pudo usar.
  const [waitingAction, setWaitingAction] = useState<ActionId | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  /** Deja de esperar teclas (al elegir, cancelar o hacer clic fuera). */
  const stopWaiting = () => {
    setWaitingAction(null);
    setAviso(null);
  };

  // Mientras una acción espera sus teclas, la próxima combinación es para ella y para nada más:
  // se escucha antes que nadie (fase de captura) y no sigue a los demás atajos ni a Ajustes, así
  // Escape no los cierra y Cmd+N no abre una nota.
  useEffect(() => {
    if (!waitingAction) return;
    const onKeyDown = (evento: KeyboardEvent) => {
      evento.preventDefault();
      evento.stopPropagation();
      if (evento.key === "Escape" && !evento.metaKey && !evento.ctrlKey) return stopWaiting();
      const shortcut = keyShortcut(evento, ES_MAC);
      if (!shortcut) return; // Solo modificadores, o falta ⌘ / Ctrl: sigue esperando.
      const reason = shortcutRejection(chosenShortcuts, waitingAction, shortcut);
      if (reason) {
        setAviso(
          reason.type === "reservado"
            ? uiText.shortcutReserved(shortcutText(shortcut, ES_MAC))
            : uiText.shortcutInUse(shortcutText(shortcut, ES_MAC), uiText.shortcutActions[reason.id]),
        );
        return;
      }
      cambiarAjustes({ atajos_de_teclado: shortcutsWithChange(chosenShortcuts, waitingAction, shortcut) });
      stopWaiting();
    };
    const cancelOnClick = () => stopWaiting();
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", cancelOnClick);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", cancelOnClick);
    };
  }, [waitingAction, chosenShortcuts, cambiarAjustes, uiText]);

  const hasChangedShortcuts = Object.keys(chosenShortcuts).length > 0;

  return (
    <>
      <h1>{uiText.areas.atajos}</h1>
      <div className="ajuste">
        <p className="ajuste-ayuda">{uiText.shortcutsHelp(ES_MAC ? "⌘" : "Ctrl")}</p>
        <div className="ajuste-atajos">
          {SHORTCUT_ACTIONS.map((action) => {
            const isWaiting = action.id === waitingAction;
            const isChanged = action.id in chosenShortcuts;
            return (
              <div key={action.id} className="ajuste-atajo">
                <span className="ajuste-atajo-nombre">{uiText.shortcutActions[action.id]}</span>
                {isChanged && !isWaiting && (
                  <button
                    className="ajuste-atajo-restablecer"
                    title={uiText.resetShortcut(shortcutText(action.byDefault, ES_MAC))}
                    aria-label={uiText.resetShortcut(shortcutText(action.byDefault, ES_MAC))}
                    onClick={() => cambiarAjustes({ atajos_de_teclado: shortcutsWithChange(chosenShortcuts, action.id, null) })}
                  >
                    <Icon iconName="rotate-ccw" sizeInPixels={13} />
                  </button>
                )}
                <button
                  className={`ajuste-atajo-teclas${isWaiting ? " esperando" : ""}${isChanged ? " cambiado" : ""}`}
                  // Detiene el mousedown: si no, el clic que empieza a esperar lo cancelaría al instante.
                  onMouseDown={(evento) => evento.stopPropagation()}
                  onClick={() => (isWaiting ? stopWaiting() : (setWaitingAction(action.id), setAviso(null)))}
                >
                  {isWaiting ? uiText.pressTheKeys : shortcutText(actionShortcut(chosenShortcuts, action.id), ES_MAC)}
                </button>
                {isWaiting && aviso && <span className="ajuste-atajo-aviso">{aviso}</span>}
              </div>
            );
          })}
        </div>
        {hasChangedShortcuts && (
          <button className="ajuste-boton" onClick={() => cambiarAjustes({ atajos_de_teclado: {} })}>
            {uiText.resetAllShortcuts}
          </button>
        )}
      </div>
      <div className="ajuste">
        <div className="ajuste-titulo">{uiText.editorShortcuts}</div>
        <div className="ajuste-atajos">
          {EDITOR_SHORTCUTS.map((editorShortcut) => (
            <div key={editorShortcut.id} className="ajuste-atajo">
              <span className="ajuste-atajo-nombre">{uiText.shortcutActions[editorShortcut.id]}</span>
              <kbd className="ajuste-atajo-teclas fijo">{shortcutText(editorShortcut.shortcut, ES_MAC)}</kbd>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
