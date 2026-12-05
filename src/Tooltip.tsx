// Ant's own tooltip: a small label with a text, under the element that asks for it. Used instead
// of the browser's `title`, which is slow to appear and doesn't follow the app's colors. It's
// drawn in `document.body` (portal) so the sidebar's scroll doesn't clip it.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** How long the mouse must stay over before the tooltip appears, in milliseconds. */
const TOOLTIP_DELAY = 350;

interface VisibleTooltip {
  text: string;
  /** Horizontal center of the element, in the window. */
  x: number;
  /** Bottom edge of the element (plus a bit of room), in the window. */
  y: number;
}

/**
 * Tooltip handling: `showTooltip(element, text)` when the mouse enters (it appears after a pause)
 * and `hideTooltip()` when leaving, clicking or opening a menu. `tooltipToRender` is what goes in
 * the JSX.
 */
export function useTooltip() {
  const [visibleTooltip, setVisibleTooltip] = useState<VisibleTooltip | null>(null);
  const delayTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hideTooltip = useCallback(() => {
    clearTimeout(delayTimer.current);
    setVisibleTooltip(null);
  }, []);

  const showTooltip = useCallback((hoveredElement: HTMLElement, text: string) => {
    clearTimeout(delayTimer.current);
    delayTimer.current = setTimeout(() => {
      const elementRect = hoveredElement.getBoundingClientRect();
      setVisibleTooltip({
        text,
        x: elementRect.left + elementRect.width / 2,
        y: elementRect.bottom + 6,
      });
    }, TOOLTIP_DELAY);
  }, []);

  useEffect(() => () => clearTimeout(delayTimer.current), []);

  const tooltipToRender = visibleTooltip ? createPortal(<FloatingTooltip {...visibleTooltip} />, document.body) : null;
  return { showTooltip, hideTooltip, tooltipToRender };
}

/** The label itself: centered under the element, but without leaving the window. */
function FloatingTooltip({ text, x, y }: VisibleTooltip) {
  const tooltipElement = useRef<HTMLDivElement>(null);
  const [leftOffset, setLeftOffset] = useState(x);
  useEffect(() => {
    const tooltipWidth = tooltipElement.current?.offsetWidth ?? 0;
    setLeftOffset(Math.max(8, Math.min(window.innerWidth - tooltipWidth - 8, x - tooltipWidth / 2)));
  }, [x, text]);
  return (
    <div ref={tooltipElement} className="tooltip" role="tooltip" style={{ left: leftOffset, top: y }}>
      {text}
    </div>
  );
}
