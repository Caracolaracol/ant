// Icon picker for a pin (right click on the pin → Change icon…): a dialog next to the pin with the
// icons of `icons.ts` grouped by theme. Choosing one closes it; it also closes with a click
// outside or Escape. «Default icon» goes back to the one for its kind.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";
import { ICON_GROUPS, IconGroup } from "../icons";
import { useTooltip } from "../Tooltip";
import { useUiText } from "../language";

interface Props {
  /** Window point it opens next to (where the right click happened). */
  x: number;
  y: number;
  /** The pin's current icon. */
  currentIcon: string;
  /** Receives the chosen icon, or `null` to go back to the default. */
  onChooseIcon(chosenIcon: string | null): void;
  onClose(): void;
}

export function ChoosePinIcon({ x, y, currentIcon, onChooseIcon, onClose }: Props) {
  const uiText = useUiText();
  const selectorBox = useRef<HTMLDivElement>(null);
  const nameTooltip = useTooltip();
  // Final position: the click's, shifted so the dialog doesn't leave the screen.
  const [screenPosition, setScreenPosition] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const box = selectorBox.current;
    if (!box) return;
    setScreenPosition({
      left: Math.max(8, Math.min(x, window.innerWidth - box.offsetWidth - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - box.offsetHeight - 8)),
    });
  }, [x, y]);

  // Closes with a click outside or with Escape.
  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (!selectorBox.current?.contains(event.target as Node)) onClose();
    };
    const onEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onEscape);
    };
  }, [onClose]);

  /** Chooses an icon (or the default, with `null`) and closes. */
  const chooseAndClose = (chosenIcon: string | null) => {
    nameTooltip.hideTooltip();
    onChooseIcon(chosenIcon);
    onClose();
  };

  return createPortal(
    <div ref={selectorBox} className="choose-icon" style={screenPosition} role="dialog" aria-label={uiText.changeIcon}>
      <div className="choose-icon-list">
        {(Object.keys(ICON_GROUPS) as IconGroup[]).map((iconGroup) => (
          <section key={iconGroup}>
            <div className="choose-icon-group">{uiText.iconGroups[iconGroup]}</div>
            <div className="choose-icon-grid">
              {ICON_GROUPS[iconGroup].map((iconName) => (
                <button
                  key={iconName}
                  className={`choose-icon-option${iconName === currentIcon ? " chosen" : ""}`}
                  aria-label={iconName}
                  onClick={() => chooseAndClose(iconName)}
                  onMouseEnter={(event) => nameTooltip.showTooltip(event.currentTarget, iconName.replace(/-/g, " "))}
                  onMouseLeave={nameTooltip.hideTooltip}
                >
                  <Icon iconName={iconName} sizeInPixels={18} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <button className="choose-icon-default" onClick={() => chooseAndClose(null)}>{uiText.defaultIcon}</button>
      {nameTooltip.tooltipToRender}
    </div>,
    document.body,
  );
}
