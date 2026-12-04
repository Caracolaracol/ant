// Menú de clic derecho propio de Ant (en vez del del sistema, que en la ventana solo ofrecería
// «Recargar» o «Inspeccionar»). Lo usan la barra lateral (notas, carpetas, títulos, fijados y el
// espacio libre) y el selector de cámaras, como lista desplegable. Cada opción puede llevar un
// icono de `icons.ts` o la marca ✓, y una línea fina antes para separarla de las anteriores.
// Se maneja con el mouse o con el teclado (↑ ↓ para moverse, Enter para elegir) y se cierra al
// elegir, al hacer clic fuera, con scroll o con Escape. Nunca se sale de la ventana: si no cabe
// donde se hizo el clic, se corre hacia adentro.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export interface MenuOption {
  text: string;
  onChoose(): void;
  /** Icono a la izquierda del texto (un nombre de `icons.ts`). */
  icon?: string;
  /** Muestra una marca ✓ junto a la opción (la elegida ahora, como la cámara abierta). */
  isChecked?: boolean;
  /** Dibuja una línea fina antes de la opción, para separarla de las anteriores. */
  isSeparatedFromPrevious?: boolean;
}

interface Props {
  x: number;
  y: number;
  options: MenuOption[];
  onClose(): void;
}

/** Distancia mínima entre el menú y los bordes de la ventana, en píxeles. */
const WINDOW_EDGE_MARGIN = 8;

export function MenuContextual({ x, y, options: opciones, onClose: alCerrar }: Props) {
  const menuElement = useRef<HTMLDivElement>(null);
  // Posición final, corrida hacia adentro si el menú no cabía donde se hizo el clic.
  const [position, setPosition] = useState({ x, y });
  // Opción marcada con el mouse o las flechas (la que elige Enter), o -1.
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);

  // Antes de dibujarse en pantalla, mide el menú y lo corre para que no se salga de la ventana.
  useLayoutEffect(() => {
    const menu = menuElement.current;
    if (!menu) return;
    const { offsetWidth: width, offsetHeight: alto } = menu;
    setPosition({
      x: Math.max(WINDOW_EDGE_MARGIN, Math.min(x, window.innerWidth - width - WINDOW_EDGE_MARGIN)),
      y: Math.max(WINDOW_EDGE_MARGIN, Math.min(y, window.innerHeight - alto - WINDOW_EDGE_MARGIN)),
    });
  }, [x, y, opciones.length]);

  /** Elige una opción y cierra el menú. */
  const chooseOption = (option: MenuOption) => {
    alCerrar();
    option.onChoose();
  };

  // Se cierra ante cualquier clic, scroll, cambio de tamaño o al salir de la ventana. Con el
  // teclado: ↑ ↓ mueven la opción activa, Enter la elige y Escape cierra.
  const latestOptions = useRef({ opciones, indiceDeLaOpcionActiva: activeOptionIndex, elegirOpcion: chooseOption });
  latestOptions.current = { opciones, indiceDeLaOpcionActiva: activeOptionIndex, elegirOpcion: chooseOption };
  useEffect(() => {
    const closeMenu = () => alCerrar();
    const onKeyDown = (evento: KeyboardEvent) => {
      const { opciones: currentOptions, indiceDeLaOpcionActiva: currentIndex, elegirOpcion: choose } = latestOptions.current;
      if (evento.key === "Escape") alCerrar();
      else if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
        const step = evento.key === "ArrowDown" ? 1 : -1;
        const amount = currentOptions.length;
        setActiveOptionIndex(currentIndex < 0 ? (step > 0 ? 0 : amount - 1) : (currentIndex + step + amount) % amount);
      } else if (evento.key === "Enter" && currentIndex >= 0) choose(currentOptions[currentIndex]);
      else return;
      evento.preventDefault();
      evento.stopPropagation();
    };
    const closingEvents = ["mousedown", "blur", "resize", "wheel"] as const;
    for (const eventName of closingEvents) window.addEventListener(eventName, closeMenu);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      for (const eventName of closingEvents) window.removeEventListener(eventName, closeMenu);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [alCerrar]);

  // Si alguna opción lleva icono o marca, todas dejan su lugar, así los textos quedan alineados.
  const hasIconColumn = opciones.some((option) => option.icon || option.isChecked !== undefined);

  return (
    // Detiene el mousedown para que hacer clic en una opción no cierre el menú antes de elegirla.
    <div
      ref={menuElement}
      className="menu-contextual"
      role="menu"
      style={{ left: position.x, top: position.y }}
      onMouseDown={(evento) => evento.stopPropagation()}
      onContextMenu={(evento) => evento.preventDefault()}
    >
      {opciones.map((option, i) => (
        <div
          key={i}
          role="menuitem"
          className={[
            "menu-opcion",
            option.isSeparatedFromPrevious && i > 0 ? "separada" : "",
            option.isChecked ? "marcada" : "",
            i === activeOptionIndex ? "activa" : "",
          ].filter(Boolean).join(" ")}
          onMouseEnter={() => setActiveOptionIndex(i)}
          onMouseLeave={() => setActiveOptionIndex(-1)}
          onClick={() => chooseOption(option)}
        >
          {hasIconColumn && (
            <span className="menu-opcion-icono">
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
