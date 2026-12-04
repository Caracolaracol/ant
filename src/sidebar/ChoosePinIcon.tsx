// Selector de iconos para un fijado (clic derecho sobre el fijado → Cambiar icono…): una ventanita
// junto al fijado con los iconos de `icons.ts` agrupados por tema. Al elegir uno se cierra; se
// cierra también con clic fuera o Escape. «Icono por defecto» vuelve al de su tipo.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";
import { ICON_GROUPS, IconGroup } from "../icons";
import { useTooltip } from "../Tooltip";
import { useUiText } from "../language";

interface Props {
  /** Punto de la ventana junto al que se abre (donde se hizo clic derecho). */
  x: number;
  y: number;
  /** Icono que tiene ahora el fijado. */
  currentIcon: string;
  /** Recibe el icono elegido, o `null` para volver al de por defecto. */
  onChooseIcon(chosenIcon: string | null): void;
  onClose(): void;
}

export function ChoosePinIcon({ x, y, currentIcon: iconoActual, onChooseIcon: alElegirIcono, onClose: alCerrar }: Props) {
  const uiText = useUiText();
  const selectorBox = useRef<HTMLDivElement>(null);
  const nameTooltip = useTooltip();
  // Posición final: la del clic, corrida para que la ventanita no se salga de la pantalla.
  const [screenPosition, setScreenPosition] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const box = selectorBox.current;
    if (!box) return;
    setScreenPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - box.offsetWidth - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - box.offsetHeight - 8)),
    });
  }, [x, y]);

  // Se cierra con un clic fuera o con Escape.
  useEffect(() => {
    const onClickOutside = (evento: MouseEvent) => {
      if (!selectorBox.current?.contains(evento.target as Node)) alCerrar();
    };
    const onEscape = (evento: KeyboardEvent) => evento.key === "Escape" && alCerrar();
    window.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onEscape);
    };
  }, [alCerrar]);

  /** Elige un icono (o el de por defecto, con `null`) y cierra. */
  const chooseAndClose = (chosenIcon: string | null) => {
    nameTooltip.hideTooltip();
    alElegirIcono(chosenIcon);
    alCerrar();
  };

  return createPortal(
    <div ref={selectorBox} className="elegir-icono" style={screenPosition} role="dialog" aria-label={uiText.changeIcon}>
      <div className="elegir-icono-lista">
        {(Object.keys(ICON_GROUPS) as IconGroup[]).map((iconGroup) => (
          <section key={iconGroup}>
            <div className="elegir-icono-grupo">{uiText.iconGroups[iconGroup]}</div>
            <div className="elegir-icono-grilla">
              {ICON_GROUPS[iconGroup].map((nombreDelIcono) => (
                <button
                  key={nombreDelIcono}
                  className={`elegir-icono-opcion${nombreDelIcono === iconoActual ? " elegido" : ""}`}
                  aria-label={nombreDelIcono}
                  onClick={() => chooseAndClose(nombreDelIcono)}
                  onMouseEnter={(evento) => nameTooltip.showTooltip(evento.currentTarget, nombreDelIcono.replace(/-/g, " "))}
                  onMouseLeave={nameTooltip.hideTooltip}
                >
                  <Icon iconName={nombreDelIcono} sizeInPixels={18} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <button className="elegir-icono-defecto" onClick={() => chooseAndClose(null)}>{uiText.defaultIcon}</button>
      {nameTooltip.tooltipToRender}
    </div>,
    document.body,
  );
}
