// Changing the sidebar's width by dragging its right edge (invisible; the pointer turns into ↔).
// While dragging, the width changes directly in the DOM, without going through React, so the
// window isn't redrawn on every mouse move; on release the new width is reported.

import { PointerEvent as ReactPointerEvent, RefObject } from "react";

/** Default sidebar width and its limits when dragging the edge, in pixels. */
export const DEFAULT_SIDEBAR_WIDTH = 200;
const MIN_SIDEBAR_WIDTH = 140;
const MAX_SIDEBAR_WIDTH = 520;

/**
 * Returns the handler for the edge's `onPointerDown`. `sidebar` is the element whose width
 * changes; `onReleaseWithNewWidth` receives the final width (only if it changed).
 */
export function useEdgeDrag(
  sidebar: RefObject<HTMLElement | null>,
  onReleaseWithNewWidth: (widthInPixels: number) => void,
) {
  return (pressEvent: ReactPointerEvent<HTMLDivElement>) => {
    const sidebarElement = sidebar.current;
    if (pressEvent.button !== 0 || !sidebarElement) return;
    pressEvent.preventDefault();
    const edge = pressEvent.currentTarget;
    edge.setPointerCapture(pressEvent.pointerId);
    const initialMousePosition = pressEvent.clientX;
    const initialWidth = sidebarElement.offsetWidth;
    let currentWidthNow = initialWidth;
    // The ↔ pointer stays across the whole window even if the mouse leaves the edge.
    document.documentElement.classList.add("resizing");

    const onMouseMove = (event: PointerEvent) => {
      const requestedWidth = initialWidth + event.clientX - initialMousePosition;
      currentWidthNow = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, requestedWidth));
      sidebarElement.style.width = `${currentWidthNow}px`;
    };
    const onRelease = () => {
      edge.removeEventListener("pointermove", onMouseMove);
      edge.removeEventListener("pointerup", onRelease);
      edge.removeEventListener("pointercancel", onRelease);
      document.documentElement.classList.remove("resizing");
      if (currentWidthNow !== initialWidth) onReleaseWithNewWidth(Math.round(currentWidthNow));
    };
    edge.addEventListener("pointermove", onMouseMove);
    edge.addEventListener("pointerup", onRelease);
    edge.addEventListener("pointercancel", onRelease);
  };
}
