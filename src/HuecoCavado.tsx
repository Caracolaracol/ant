// Una cámara cavada, como las del sitio: un hueco con el borde imperfecto (dibujado por
// `cavarHuecos` de `website/src/lib/cavar.ts`, el mismo de la bienvenida) y sombra hacia adentro.
// Sirve para que algo se lea como «una cámara del hormiguero»: el selector de cámaras de la barra
// lateral y, en Ajustes → Editor, el recuadro con lo que es de la cámara que se configura.
//
// `forma="camara"` es un hueco redondeado (para algo chico, como el selector); `forma="sala"`
// sigue un rectángulo de esquinas redondeadas (para algo grande, que no debe cortar su contenido).
// Sin el dibujo (antes del primer cuadro) queda un borde redondeado de CSS. El color del hueco es
// `--color-del-hueco` (por defecto, `--fondo-bajo`).

import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { cavarHuecos } from "../website/src/lib/cavar";
import "./HuecoCavado.css";

interface Props extends HTMLAttributes<HTMLDivElement> {
  forma: "camara" | "sala";
  /** Cuánto más ondulado que en el sitio es el borde (1 es igual); sirve en huecos chicos. */
  irregularidad?: number;
  children: ReactNode;
}

export function HuecoCavado({ forma, irregularidad, className, children, ...propiedadesDelHueco }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  // Se cava al montarse y se vuelve a cavar sola si el hueco cambia de tamaño.
  useEffect(() => (contenedor.current ? cavarHuecos(contenedor.current) : undefined), []);
  return (
    <div ref={contenedor} className="hueco-contenedor">
      <div {...propiedadesDelHueco} data-irregularidad={irregularidad} className={`hueco hueco-cavado${forma === "sala" ? " gigante" : ""}${className ? ` ${className}` : ""}`}>
        {children}
      </div>
    </div>
  );
}
