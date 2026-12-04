// Sección de la barra lateral que aparece y desaparece con una animación: al mostrarse crece desde
// alto 0 y al esconderse se pliega hasta 0, así lo que está debajo (los fijados y el árbol) sube o
// baja suave en vez de saltar. La usa el calendario del modo diario: al cambiar a una cámara sin
// diario se pliega, y al volver a una con diario se despliega.
//
// Mientras se pliega sigue mostrando lo último que tenía, aunque ya no se lo pasen. La animación
// es de CSS (`.seccion-plegable` en `App.css`): una grilla de una fila que pasa de `0fr` a `1fr`,
// que sirve para cualquier alto sin medirlo.

import { ReactNode, useEffect, useRef, useState } from "react";

/** Lo que dura el plegado, en ms: igual que la transición de `.seccion-plegable` en `App.css`. */
const COLLAPSE_DURATION = 280;

interface Props {
  /** Si la sección se ve. Al pasar a `false` se pliega y después se quita. */
  isVisible: boolean;
  children: ReactNode;
}

export function CollapsibleSection({ isVisible: estaVisible, children }: Props) {
  // Si está en la página (también mientras se pliega) y si está desplegada (la clase que la anima).
  // Si ya se ve al montarse (al abrir la app), aparece sin animación.
  const [isMounted, setIsMounted] = useState(estaVisible);
  const [isExpanded, setIsExpanded] = useState(estaVisible);
  const lastContent = useRef(children);
  if (estaVisible) lastContent.current = children;

  useEffect(() => {
    if (estaVisible) {
      // Se pone plegada y se despliega dos cuadros después, cuando el navegador ya la dibujó con
      // alto 0: si no, no habría desde dónde animar.
      setIsMounted(true);
      let box = requestAnimationFrame(() => {
        box = requestAnimationFrame(() => setIsExpanded(true));
      });
      return () => cancelAnimationFrame(box);
    }
    setIsExpanded(false);
    const wait = setTimeout(() => setIsMounted(false), COLLAPSE_DURATION);
    return () => clearTimeout(wait);
  }, [estaVisible]);

  if (!isMounted) return null;
  return (
    <div className={`seccion-plegable${isExpanded ? " desplegada" : ""}`} aria-hidden={!estaVisible || undefined} inert={!estaVisible}>
      <div className="seccion-plegable-interior">{estaVisible ? children : lastContent.current}</div>
    </div>
  );
}
