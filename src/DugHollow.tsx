// A dug chamber, like the website's: a hollow with an imperfect edge (drawn by `cavarHuecos` in
// `website/src/lib/cavar.ts`, the same one the welcome uses) and an inner shadow. It makes
// something read as «a chamber of the anthill»: the chamber selector in the sidebar and, in
// Settings → Editor, the box with what belongs to the chamber being configured.
//
// `shape="chamber"` is a rounded hollow (for something small, like the selector); `shape="room"`
// follows a rectangle with rounded corners (for something big, which must not clip its content).
// Without the drawing (before the first frame) there's a rounded CSS border. The hollow's color
// is `--hollow-color` (by default, `--bar-background`).

import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { cavarHuecos } from "../website/src/lib/cavar";
import "./DugHollow.css";

interface Props extends HTMLAttributes<HTMLDivElement> {
  shape: "chamber" | "room";
  /** How much wavier than on the website the edge is (1 is the same); useful in small hollows. */
  irregularity?: number;
  children: ReactNode;
}

export function DugHollow({ shape, irregularity, className, children, ...hollowProps }: Props) {
  const container = useRef<HTMLDivElement>(null);
  // Dug on mount and dug again by itself if the hollow changes size.
  useEffect(() => (container.current ? cavarHuecos(container.current) : undefined), []);
  return (
    <div ref={container} className="hollow-container">
      <div {...hollowProps} data-irregularidad={irregularity} className={`hueco dug-hollow${shape === "room" ? " gigante" : ""}${className ? ` ${className}` : ""}`}>
        {children}
      </div>
    </div>
  );
}
