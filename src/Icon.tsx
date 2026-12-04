// Dibuja un icono de `icons.ts` como SVG en línea, del color del texto que lo rodea. Lo usan
// los fijados de la barra lateral, el selector de iconos, el selector de cámaras y el menú de clic derecho.

import { createElement } from "react";
import { ICONS } from "./icons";

interface Props {
  /** Nombre del icono (una clave de `ICONOS`); si no existe, se dibuja el de una nota. */
  iconName: string;
  /** Lado en píxeles. */
  sizeInPixels?: number;
}

export function Icon({ iconName: nombreDelIcono, sizeInPixels: tamanoEnPixeles = 16 }: Props) {
  const drawingElements = ICONS[nombreDelIcono] ?? ICONS["file-text"];
  return (
    <svg
      className="icono"
      width={tamanoEnPixeles}
      height={tamanoEnPixeles}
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
