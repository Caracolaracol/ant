// Globo de ayuda (tooltip) propio: un rótulo chico con un texto, bajo el elemento que lo pide. Se
// usa en vez del `title` del navegador, que tarda en aparecer y no sigue los colores de la app.
// Se dibuja en `document.body` (portal) para que no lo recorte el scroll de la barra lateral.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Cuánto hay que dejar el mouse encima antes de que aparezca el globo, en milisegundos. */
const TOOLTIP_DELAY = 350;

interface VisibleTooltip {
  text: string;
  /** Centro horizontal del elemento, en la ventana. */
  x: number;
  /** Borde inferior del elemento (más un respiro), en la ventana. */
  y: number;
}

/**
 * Manejo de un globo: `mostrarGlobo(elemento, texto)` al entrar el mouse (aparece tras una pausa)
 * y `ocultarGlobo()` al salir, al hacer clic o al abrir un menú. `globoParaDibujar` es lo que hay
 * que poner en el JSX.
 */
export function useTooltip() {
  const [visibleTooltip, setVisibleTooltip] = useState<VisibleTooltip | null>(null);
  const delayTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hideTooltip = useCallback(() => {
    clearTimeout(delayTimer.current);
    setVisibleTooltip(null);
  }, []);

  const showTooltip = useCallback((hoveredElement: HTMLElement, texto: string) => {
    clearTimeout(delayTimer.current);
    delayTimer.current = setTimeout(() => {
      const elementRect = hoveredElement.getBoundingClientRect();
      setVisibleTooltip({
        text: texto,
        x: elementRect.left + elementRect.width / 2,
        y: elementRect.bottom + 6,
      });
    }, TOOLTIP_DELAY);
  }, []);

  useEffect(() => () => clearTimeout(delayTimer.current), []);

  const tooltipToRender = visibleTooltip ? createPortal(<FloatingTooltip {...visibleTooltip} />, document.body) : null;
  return { showTooltip: showTooltip, hideTooltip: hideTooltip, tooltipToRender: tooltipToRender };
}

/** El rótulo en sí: centrado bajo el elemento, pero sin salirse de la ventana. */
function FloatingTooltip({ text: texto, x, y }: VisibleTooltip) {
  const tooltipElement = useRef<HTMLDivElement>(null);
  const [leftOffset, setLeftOffset] = useState(x);
  useEffect(() => {
    const tooltipWidth = tooltipElement.current?.offsetWidth ?? 0;
    setLeftOffset(Math.max(8, Math.min(window.innerWidth - tooltipWidth - 8, x - tooltipWidth / 2)));
  }, [x, texto]);
  return (
    <div ref={tooltipElement} className="globo" role="tooltip" style={{ left: leftOffset, top: y }}>
      {texto}
    </div>
  );
}
