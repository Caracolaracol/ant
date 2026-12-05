// Rueda de colores de Ajustes → Apariencia, para elegir un fondo propio: a la izquierda la rueda
// (el ángulo es el matiz y la distancia al centro la saturación, del blanco al color puro) con un
// punto por color, debajo la barra de luz (del negro al blanco pasando por el color) y «1 de 3
// colores» con Restablecer, − y +. Con dos o tres colores el fondo es un degradado, y a la derecha
// aparece la perilla de su dirección.
//
// No guarda nada: avisa cada cambio con `alCambiar` (al arrastrar, muchas veces por segundo) y el
// panel decide cuándo guardarlo. Los colores se pasan a `#rrggbb` con `colors.ts`.

import { KeyboardEvent as EventoDeTeclado, PointerEvent as EventoDePuntero, useRef } from "react";
import type { WheelColor, CustomBackground } from "../settings";
import { wheelHex } from "../colors";
import { useUiText } from "../language";

/** Cuántos colores puede tener el fondo como máximo. */
export const MAX_BACKGROUND_COLORS = 3;

interface Props {
  background: CustomBackground;
  /** Cuál de los colores se está cambiando (su punto va más grande). */
  chosenIndex: number;
  onChooseColor(index: number): void;
  onChange(background: CustomBackground): void;
  onReset(): void;
}

/** Ángulo en grados desde arriba y en el sentido del reloj (como `conic-gradient` y `linear-gradient`). */
const angleFromTop = (x: number, y: number) => ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;

/** Posición del punto de un color dentro de la rueda, en % del lado (el centro es 50 %, 50 %). */
const wheelPosition = ({ matiz: hue, saturacion: saturation }: WheelColor) => ({
  left: `${50 + 50 * saturation * Math.sin((hue * Math.PI) / 180)}%`,
  top: `${50 - 50 * saturation * Math.cos((hue * Math.PI) / 180)}%`,
});

export function ColorWheel({ background, chosenIndex, onChooseColor, onChange, onReset }: Props) {
  const uiText = useUiText();
  const wheelElement = useRef<HTMLDivElement>(null);
  const chosenColor = background.colores[chosenIndex] ?? background.colores[0];

  /** Cambia el color elegido (o el de `indice`) y avisa el fondo nuevo. */
  const changeColor = (changes: Partial<WheelColor>, index = chosenIndex) =>
    onChange({ ...background, colores: background.colores.map((color, i) => (i === index ? { ...color, ...changes } : color)) });

  /** Lleva el color elegido al punto de la rueda bajo el puntero. */
  const moveToPointer = (event: EventoDePuntero, index: number) => {
    const rect = wheelElement.current!.getBoundingClientRect();
    const radio = rect.width / 2;
    const x = event.clientX - rect.left - radio, y = event.clientY - rect.top - radio;
    changeColor({ matiz: angleFromTop(x, y), saturacion: Math.min(1, Math.hypot(x, y) / radio) }, index);
  };

  /** Al presionar la rueda: si es sobre el punto de otro color, se elige ese; y el color sigue al puntero. */
  const onWheelPress = (event: EventoDePuntero<HTMLDivElement>) => {
    const touchedPoint = (event.target as HTMLElement).closest<HTMLElement>("[data-indice]");
    const index = touchedPoint ? Number(touchedPoint.dataset.indice) : chosenIndex;
    if (index !== chosenIndex) onChooseColor(index);
    event.currentTarget.setPointerCapture(event.pointerId);
    moveToPointer(event, index);
  };

  /** Flechas sobre la rueda: ← → giran el matiz y ↑ ↓ cambian la saturación. */
  const onWheelKey = (event: EventoDeTeclado) => {
    const changes: Record<string, Partial<WheelColor>> = {
      ArrowLeft: { matiz: (chosenColor.matiz + 355) % 360 },
      ArrowRight: { matiz: (chosenColor.matiz + 5) % 360 },
      ArrowUp: { saturacion: Math.min(1, chosenColor.saturacion + 0.05) },
      ArrowDown: { saturacion: Math.max(0, chosenColor.saturacion - 0.05) },
    };
    if (!changes[event.key]) return;
    event.preventDefault();
    changeColor(changes[event.key]);
  };

  /** Agrega un color: el elegido, girado un poco, así el degradado se nota pero combina. */
  const addColor = () => {
    const newColor = { ...chosenColor, matiz: (chosenColor.matiz + 45) % 360 };
    onChange({ ...background, colores: [...background.colores, newColor] });
    onChooseColor(background.colores.length);
  };

  /** Quita el color elegido (siempre queda al menos uno). */
  const removeColor = () => {
    onChange({ ...background, colores: background.colores.filter((_, i) => i !== chosenIndex) });
    onChooseColor(Math.max(0, chosenIndex - 1));
  };

  // La barra de luz va del negro al blanco pasando por el color de la rueda, sin su luz.
  const colorWithoutLightness = wheelHex({ ...chosenColor, luz: 0.5 });
  const hasGradientNow = background.colores.length > 1;

  return (
    <div className="rueda-de-colores">
      <div className="rueda-columna">
        <div
          ref={wheelElement}
          className="rueda"
          role="slider"
          tabIndex={0}
          aria-label={uiText.colorWheel}
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(chosenColor.matiz)}
          onPointerDown={onWheelPress}
          onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && moveToPointer(event, chosenIndex)}
          onKeyDown={onWheelKey}
        >
          {background.colores.map((color, i) => (
            <span
              key={i}
              data-indice={i}
              className={`rueda-punto${i === chosenIndex ? " elegido" : ""}`}
              style={{ ...wheelPosition(color), background: wheelHex(color) }}
            />
          ))}
        </div>
        <input
          type="range"
          className="rueda-luz"
          min={0}
          max={1}
          step={0.01}
          aria-label={uiText.colorLightness}
          value={chosenColor.luz}
          style={{ background: `linear-gradient(90deg, #000000, ${colorWithoutLightness}, #ffffff)` }}
          onChange={(event) => changeColor({ luz: Number(event.target.value) })}
        />
        <div className="rueda-pie">
          <span>{uiText.colorOfMany(chosenIndex + 1, background.colores.length)}</span>
          <button className="rueda-enlace" onClick={onReset}>{uiText.reset}</button>
          <button className="rueda-cantidad" aria-label={uiText.removeColor} disabled={!hasGradientNow} onClick={removeColor}>−</button>
          <button
            className="rueda-cantidad"
            aria-label={uiText.addColor}
            disabled={background.colores.length >= MAX_BACKGROUND_COLORS}
            onClick={addColor}
          >
            +
          </button>
        </div>
      </div>
      <div className="rueda-columna rueda-opciones">
        {hasGradientNow ? (
          <DirectionKnob direction={background.direccion} onChange={(direction) => onChange({ ...background, direccion: direction })} />
        ) : (
          <p className="ajuste-ayuda">{uiText.customBackgroundHelp}</p>
        )}
      </div>
    </div>
  );
}

/** Perilla redonda para la dirección del degradado: se gira arrastrando o con las flechas. */
function DirectionKnob({ direction, onChange }: { direction: number; onChange(newDirection: number): void }) {
  const uiText = useUiText();
  /** Apunta la perilla hacia el puntero. */
  const rotateTowardsPointer = (event: EventoDePuntero<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    onChange(Math.round(angleFromTop(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2)));
  };
  return (
    <div className="ajuste-direccion">
      <div className="ajuste-titulo">{uiText.direction}</div>
      <div className="direccion-fila">
        <div
          className="perilla"
          role="slider"
          tabIndex={0}
          aria-label={uiText.direction}
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={Math.round(direction)}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            rotateTowardsPointer(event);
          }}
          onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && rotateTowardsPointer(event)}
          onKeyDown={(event) => {
            const step = event.key === "ArrowRight" || event.key === "ArrowUp" ? 15 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -15 : 0;
            if (!step) return;
            event.preventDefault();
            onChange((Math.round(direction) + step + 360) % 360);
          }}
        >
          <span className="perilla-aguja" style={{ transform: `rotate(${direction}deg)` }} />
        </div>
        <span className="direccion-grados">{Math.round(direction)}°</span>
      </div>
    </div>
  );
}
