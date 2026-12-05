// Ant's own right-click menu (instead of the system's, which in the window would only offer
// «Reload» or «Inspect»). Used by the sidebar (notes, folders, headings, pins and the empty
// space) and by the chamber selector, as a dropdown. Each option may carry an icon from
// `icons.ts` or a ✓ mark, and a thin line before it to separate it from the previous ones.
// It works with the mouse or the keyboard (↑ ↓ to move, Enter to choose) and closes on choosing,
// on clicking outside, on scroll or with Escape. It never leaves the window: if it doesn't fit
// where the click was, it shifts inwards.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export interface MenuOption {
  text: string;
  onChoose(): void;
  /** Icon to the left of the text (a name from `icons.ts`). */
  icon?: string;
  /** Shows a ✓ mark next to the option (the current choice, like the open chamber). */
  isChecked?: boolean;
  /** Draws a thin line before the option, to separate it from the previous ones. */
  isSeparatedFromPrevious?: boolean;
}

interface Props {
  x: number;
  y: number;
  options: MenuOption[];
  onClose(): void;
}

/** Minimum distance between the menu and the window edges, in pixels. */
const WINDOW_EDGE_MARGIN = 8;

export function ContextMenu({ x, y, options, onClose }: Props) {
  const menuElement = useRef<HTMLDivElement>(null);
  // Final position, shifted inwards if the menu didn't fit where the click was.
  const [position, setPosition] = useState({ x, y });
  // Option highlighted with the mouse or the arrows (the one Enter chooses), or -1.
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);

  // Before it's drawn on screen, measures the menu and shifts it so it doesn't leave the window.
  useLayoutEffect(() => {
    const menu = menuElement.current;
    if (!menu) return;
    const { offsetWidth: width, offsetHeight: height } = menu;
    setPosition({
      x: Math.max(WINDOW_EDGE_MARGIN, Math.min(x, window.innerWidth - width - WINDOW_EDGE_MARGIN)),
      y: Math.max(WINDOW_EDGE_MARGIN, Math.min(y, window.innerHeight - height - WINDOW_EDGE_MARGIN)),
    });
  }, [x, y, options.length]);

  /** Chooses an option and closes the menu. */
  const chooseOption = (option: MenuOption) => {
    onClose();
    option.onChoose();
  };

  // It closes on any click, scroll, resize or when leaving the window. With the
  // keyboard: ↑ ↓ move the active option, Enter chooses it and Escape closes.
  const latestOptions = useRef({ options, activeOptionIndex, chooseOption });
  latestOptions.current = { options, activeOptionIndex, chooseOption };
  useEffect(() => {
    const closeMenu = () => onClose();
    const onKeyDown = (event: KeyboardEvent) => {
      const { options: currentOptions, activeOptionIndex: currentIndex, chooseOption: choose } = latestOptions.current;
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const step = event.key === "ArrowDown" ? 1 : -1;
        const amount = currentOptions.length;
        setActiveOptionIndex(currentIndex < 0 ? (step > 0 ? 0 : amount - 1) : (currentIndex + step + amount) % amount);
      } else if (event.key === "Enter" && currentIndex >= 0) choose(currentOptions[currentIndex]);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    const closingEvents = ["mousedown", "blur", "resize", "wheel"] as const;
    for (const eventName of closingEvents) window.addEventListener(eventName, closeMenu);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      for (const eventName of closingEvents) window.removeEventListener(eventName, closeMenu);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [onClose]);

  // If any option has an icon or mark, all leave room for it, so the texts stay aligned.
  const hasIconColumn = options.some((option) => option.icon || option.isChecked !== undefined);

  return (
    // Stops mousedown so clicking an option doesn't close the menu before choosing it.
    <div
      ref={menuElement}
      className="context-menu"
      role="menu"
      style={{ left: position.x, top: position.y }}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      {options.map((option, i) => (
        <div
          key={i}
          role="menuitem"
          className={[
            "menu-option",
            option.isSeparatedFromPrevious && i > 0 ? "separated" : "",
            option.isChecked ? "checked" : "",
            i === activeOptionIndex ? "active" : "",
          ].filter(Boolean).join(" ")}
          onMouseEnter={() => setActiveOptionIndex(i)}
          onMouseLeave={() => setActiveOptionIndex(-1)}
          onClick={() => chooseOption(option)}
        >
          {hasIconColumn && (
            <span className="menu-option-icon">
              {option.isChecked ? (
                <Icon iconName="check" sizeInPixels={14} />
              ) : (
                option.icon && <Icon iconName={option.icon} sizeInPixels={14} />
              )}
            </span>
          )}
          <span className="menu-opcion-texto">{option.text}</span>
        </div>
      ))}
    </div>
  );
}
