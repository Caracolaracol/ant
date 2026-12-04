// Cambiar el ancho de la barra lateral arrastrando su borde derecho (invisible; el puntero cambia
// a ↔). Mientras se arrastra, el ancho se cambia directo en el DOM, sin pasar por React, para no
// volver a dibujar la ventana en cada movimiento del mouse; al soltar se avisa el ancho nuevo.

import { PointerEvent as EventoDePuntero, RefObject } from "react";

/** Ancho de la barra por defecto y sus límites al arrastrar el borde, en píxeles. */
export const DEFAULT_SIDEBAR_WIDTH = 200;
const MIN_SIDEBAR_WIDTH = 140;
const MAX_SIDEBAR_WIDTH = 520;

/**
 * Devuelve el manejador para `onPointerDown` del borde. `barraLateral` es el elemento cuyo ancho
 * cambia; `alSoltarConAnchoNuevo` recibe el ancho final (solo si cambió).
 */
export function useEdgeDrag(
  barraLateral: RefObject<HTMLElement | null>,
  onReleaseWithNewWidth: (widthInPixels: number) => void,
) {
  return (pressEvent: EventoDePuntero<HTMLDivElement>) => {
    const sidebarElement = barraLateral.current;
    if (pressEvent.button !== 0 || !sidebarElement) return;
    pressEvent.preventDefault();
    const edge = pressEvent.currentTarget;
    edge.setPointerCapture(pressEvent.pointerId);
    const initialMousePosition = pressEvent.clientX;
    const initialWidth = sidebarElement.offsetWidth;
    let currentWidthNow = initialWidth;
    // El puntero ↔ se mantiene en toda la ventana aunque el mouse se salga del borde.
    document.documentElement.classList.add("redimensionando");

    const alMoverElMouse = (evento: PointerEvent) => {
      const requestedWidth = initialWidth + evento.clientX - initialMousePosition;
      currentWidthNow = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, requestedWidth));
      sidebarElement.style.width = `${currentWidthNow}px`;
    };
    const onRelease = () => {
      edge.removeEventListener("pointermove", alMoverElMouse);
      edge.removeEventListener("pointerup", onRelease);
      edge.removeEventListener("pointercancel", onRelease);
      document.documentElement.classList.remove("redimensionando");
      if (currentWidthNow !== initialWidth) onReleaseWithNewWidth(Math.round(currentWidthNow));
    };
    edge.addEventListener("pointermove", alMoverElMouse);
    edge.addEventListener("pointerup", onRelease);
    edge.addEventListener("pointercancel", onRelease);
  };
}
