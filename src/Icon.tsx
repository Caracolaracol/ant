// Draws an icon from `icons.ts` as inline SVG, in the color of the surrounding text. Used by the
// sidebar pins, the icon picker, the chamber selector and the right-click menu.

import { createElement } from "react";
import { ICONS } from "./icons";

interface Props {
  /** Name of the icon (a key of `ICONS`); if it doesn't exist, a note's icon is drawn. */
  iconName: string;
  /** Side in pixels. */
  sizeInPixels?: number;
}

export function Icon({ iconName, sizeInPixels = 16 }: Props) {
  const drawingElements = ICONS[iconName] ?? ICONS["file-text"];
  return (
    <svg
      className="icon"
      width={sizeInPixels}
      height={sizeInPixels}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {drawingElements.map(([label, attributes], i) => createElement(label, { key: i, ...attributes }))}
    </svg>
  );
}
