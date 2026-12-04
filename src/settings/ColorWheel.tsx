// Rueda de colores de Ajustes → Apariencia, para elegir un fondo propio: a la izquierda la rueda
// (el ángulo es el matiz y la distancia al centro la saturación, del blanco al color puro) con un
// punto por color, debajo la barra de luz (del negro al blanco pasando por el color) y «1 de 3
// colores» con Restablecer, − y +. Con dos o tres colores el fondo es un degradado, y a la derecha
// aparece la perilla de su dirección.
//
// No guarda nada: avisa cada cambio con `alCambiar` (al arrastrar, muchas veces por segundo) y el
// panel decide cuándo guardarlo. Los colores se pasan a `#rrggbb` con `colors.ts`.

import { KeyboardEvent as EventoDeTeclado, PointerEvent as EventoDePuntero, useRef } from "react";
import type { ColorDeLaRueda, FondoPropio } from "../settings";
import { hexadecimalDeLaRueda } from "../colors";
import { useTextos } from "../language";

/** Cuántos colores puede tener el fondo como máximo. */
export const MAXIMO_DE_COLORES_DEL_FONDO = 3;

interface Props {
  fondo: FondoPropio;
  /** Cuál de los colores se está cambiando (su punto va más grande). */
  indiceElegido: number;
  alElegirColor(indice: number): void;
  alCambiar(fondo: FondoPropio): void;
  alRestablecer(): void;
}

/** Ángulo en grados desde arriba y en el sentido del reloj (como `conic-gradient` y `linear-gradient`). */
const anguloDesdeArriba = (x: number, y: number) => ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;

/** Posición del punto de un color dentro de la rueda, en % del lado (el centro es 50 %, 50 %). */
const posicionEnLaRueda = ({ matiz, saturacion }: ColorDeLaRueda) => ({
  left: `${50 + 50 * saturacion * Math.sin((matiz * Math.PI) / 180)}%`,
  top: `${50 - 50 * saturacion * Math.cos((matiz * Math.PI) / 180)}%`,
});

export function RuedaDeColores({ fondo, indiceElegido, alElegirColor, alCambiar, alRestablecer }: Props) {
  const textosDeLaInterfaz = useTextos();
  const elementoDeLaRueda = useRef<HTMLDivElement>(null);
  const colorElegido = fondo.colores[indiceElegido] ?? fondo.colores[0];

  /** Cambia el color elegido (o el de `indice`) y avisa el fondo nuevo. */
  const cambiarColor = (cambios: Partial<ColorDeLaRueda>, indice = indiceElegido) =>
    alCambiar({ ...fondo, colores: fondo.colores.map((color, i) => (i === indice ? { ...color, ...cambios } : color)) });

  /** Lleva el color elegido al punto de la rueda bajo el puntero. */
  const moverAlPuntero = (evento: EventoDePuntero, indice: number) => {
    const rectangulo = elementoDeLaRueda.current!.getBoundingClientRect();
    const radio = rectangulo.width / 2;
    const x = evento.clientX - rectangulo.left - radio, y = evento.clientY - rectangulo.top - radio;
    cambiarColor({ matiz: anguloDesdeArriba(x, y), saturacion: Math.min(1, Math.hypot(x, y) / radio) }, indice);
  };

  /** Al presionar la rueda: si es sobre el punto de otro color, se elige ese; y el color sigue al puntero. */
  const alPresionarLaRueda = (evento: EventoDePuntero<HTMLDivElement>) => {
    const puntoTocado = (evento.target as HTMLElement).closest<HTMLElement>("[data-indice]");
    const indice = puntoTocado ? Number(puntoTocado.dataset.indice) : indiceElegido;
    if (indice !== indiceElegido) alElegirColor(indice);
    evento.currentTarget.setPointerCapture(evento.pointerId);
    moverAlPuntero(evento, indice);
  };

  /** Flechas sobre la rueda: ← → giran el matiz y ↑ ↓ cambian la saturación. */
  const alPulsarTeclaEnLaRueda = (evento: EventoDeTeclado) => {
    const cambios: Record<string, Partial<ColorDeLaRueda>> = {
      ArrowLeft: { matiz: (colorElegido.matiz + 355) % 360 },
      ArrowRight: { matiz: (colorElegido.matiz + 5) % 360 },
      ArrowUp: { saturacion: Math.min(1, colorElegido.saturacion + 0.05) },
      ArrowDown: { saturacion: Math.max(0, colorElegido.saturacion - 0.05) },
    };
    if (!cambios[evento.key]) return;
    evento.preventDefault();
    cambiarColor(cambios[evento.key]);
  };

  /** Agrega un color: el elegido, girado un poco, así el degradado se nota pero combina. */
  const agregarColor = () => {
    const colorNuevo = { ...colorElegido, matiz: (colorElegido.matiz + 45) % 360 };
    alCambiar({ ...fondo, colores: [...fondo.colores, colorNuevo] });
    alElegirColor(fondo.colores.length);
  };

  /** Quita el color elegido (siempre queda al menos uno). */
  const quitarColor = () => {
    alCambiar({ ...fondo, colores: fondo.colores.filter((_, i) => i !== indiceElegido) });
    alElegirColor(Math.max(0, indiceElegido - 1));
  };

  // La barra de luz va del negro al blanco pasando por el color de la rueda, sin su luz.
  const colorSinLuz = hexadecimalDeLaRueda({ ...colorElegido, luz: 0.5 });
  const hayDegradado = fondo.colores.length > 1;

  return (
    <div className="rueda-de-colores">
      <div className="rueda-columna">
        <div
          ref={elementoDeLaRueda}
          className="rueda"
          role="slider"
          tabIndex={0}
          aria-label={textosDeLaInterfaz.ruedaDeColores}
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(colorElegido.matiz)}
          onPointerDown={alPresionarLaRueda}
          onPointerMove={(evento) => evento.currentTarget.hasPointerCapture(evento.pointerId) && moverAlPuntero(evento, indiceElegido)}
          onKeyDown={alPulsarTeclaEnLaRueda}
        >
          {fondo.colores.map((color, i) => (
            <span
              key={i}
              data-indice={i}
              className={`rueda-punto${i === indiceElegido ? " elegido" : ""}`}
              style={{ ...posicionEnLaRueda(color), background: hexadecimalDeLaRueda(color) }}
            />
          ))}
        </div>
        <input
          type="range"
          className="rueda-luz"
          min={0}
          max={1}
          step={0.01}
          aria-label={textosDeLaInterfaz.luzDelColor}
          value={colorElegido.luz}
          style={{ background: `linear-gradient(90deg, #000000, ${colorSinLuz}, #ffffff)` }}
          onChange={(evento) => cambiarColor({ luz: Number(evento.target.value) })}
        />
        <div className="rueda-pie">
          <span>{textosDeLaInterfaz.colorDeTantos(indiceElegido + 1, fondo.colores.length)}</span>
          <button className="rueda-enlace" onClick={alRestablecer}>{textosDeLaInterfaz.restablecer}</button>
          <button className="rueda-cantidad" aria-label={textosDeLaInterfaz.quitarColor} disabled={!hayDegradado} onClick={quitarColor}>−</button>
          <button
            className="rueda-cantidad"
            aria-label={textosDeLaInterfaz.agregarColor}
            disabled={fondo.colores.length >= MAXIMO_DE_COLORES_DEL_FONDO}
            onClick={agregarColor}
          >
            +
          </button>
        </div>
      </div>
      <div className="rueda-columna rueda-opciones">
        {hayDegradado ? (
          <PerillaDeDireccion direccion={fondo.direccion} alCambiar={(direccion) => alCambiar({ ...fondo, direccion })} />
        ) : (
          <p className="ajuste-ayuda">{textosDeLaInterfaz.fondoPropioAyuda}</p>
        )}
      </div>
    </div>
  );
}

/** Perilla redonda para la dirección del degradado: se gira arrastrando o con las flechas. */
function PerillaDeDireccion({ direccion, alCambiar }: { direccion: number; alCambiar(direccion: number): void }) {
  const textosDeLaInterfaz = useTextos();
  /** Apunta la perilla hacia el puntero. */
  const girarHaciaElPuntero = (evento: EventoDePuntero<HTMLDivElement>) => {
    const rectangulo = evento.currentTarget.getBoundingClientRect();
    alCambiar(Math.round(anguloDesdeArriba(evento.clientX - rectangulo.left - rectangulo.width / 2, evento.clientY - rectangulo.top - rectangulo.height / 2)));
  };
  return (
    <div className="ajuste-direccion">
      <div className="ajuste-titulo">{textosDeLaInterfaz.direccion}</div>
      <div className="direccion-fila">
        <div
          className="perilla"
          role="slider"
          tabIndex={0}
          aria-label={textosDeLaInterfaz.direccion}
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={Math.round(direccion)}
          onPointerDown={(evento) => {
            evento.currentTarget.setPointerCapture(evento.pointerId);
            girarHaciaElPuntero(evento);
          }}
          onPointerMove={(evento) => evento.currentTarget.hasPointerCapture(evento.pointerId) && girarHaciaElPuntero(evento)}
          onKeyDown={(evento) => {
            const paso = evento.key === "ArrowRight" || evento.key === "ArrowUp" ? 15 : evento.key === "ArrowLeft" || evento.key === "ArrowDown" ? -15 : 0;
            if (!paso) return;
            evento.preventDefault();
            alCambiar((Math.round(direccion) + paso + 360) % 360);
          }}
        >
          <span className="perilla-aguja" style={{ transform: `rotate(${direccion}deg)` }} />
        </div>
        <span className="direccion-grados">{Math.round(direccion)}°</span>
      </div>
    </div>
  );
}
