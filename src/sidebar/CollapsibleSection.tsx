// Sidebar section that appears and disappears with an animation: when shown it grows from height
// 0 and when hidden it collapses to 0, so what's below (the pins and the tree) moves up or down
// smoothly instead of jumping. The diary mode calendar uses it: when switching to a chamber
// without a diary it collapses, and when coming back to one with a diary it expands.
//
// While collapsing it keeps showing what it last had, even if no longer given. The animation is
// CSS (`.collapsible-section` in `App.css`): a one-row grid going from `0fr` to `1fr`, which
// works for any height without measuring it.

import { ReactNode, useEffect, useRef, useState } from "react";

/** How long collapsing takes, in ms: the same as the `.collapsible-section` transition in `App.css`. */
const COLLAPSE_DURATION = 280;

interface Props {
  /** Whether the section shows. Switching to `false` collapses it and then removes it. */
  isVisible: boolean;
  children: ReactNode;
}

export function CollapsibleSection({ isVisible, children }: Props) {
  // Whether it's on the page (also while collapsing) and whether it's expanded (the class that animates it).
  // If it already shows on mount (when the app opens), it appears without animation.
  const [isMounted, setIsMounted] = useState(isVisible);
  const [isExpanded, setIsExpanded] = useState(isVisible);
  const lastContent = useRef(children);
  if (isVisible) lastContent.current = children;

  useEffect(() => {
    if (isVisible) {
      // It's set collapsed and expands two frames later, once the browser drew it at height 0:
      // otherwise there'd be nothing to animate from.
      setIsMounted(true);
      let box = requestAnimationFrame(() => {
        box = requestAnimationFrame(() => setIsExpanded(true));
      });
      return () => cancelAnimationFrame(box);
    }
    setIsExpanded(false);
    const wait = setTimeout(() => setIsMounted(false), COLLAPSE_DURATION);
    return () => clearTimeout(wait);
  }, [isVisible]);

  if (!isMounted) return null;
  return (
    <div className={`collapsible-section${isExpanded ? " expanded" : ""}`} aria-hidden={!isVisible || undefined} inert={!isVisible}>
      <div className="collapsible-section-inner">{isVisible ? children : lastContent.current}</div>
    </div>
  );
}
