// Color wheel of Settings → Appearance, to choose a custom background: on the left the wheel (the
// angle is the hue and the distance to the center the saturation, from white to the pure color)
// with a dot per color, below it the lightness bar (from black to white through the color) and
// «1 of 3 colors» with Reset, − and +. With two or three colors the background is a gradient, and
// the knob for its direction appears on the right.
//
// It saves nothing: it reports each change with `onChange` (while dragging, many times per
// second) and the panel decides when to save it. Colors are turned into `#rrggbb` with `colors.ts`.

import { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, useRef } from "react";
import type { WheelColor, CustomBackground } from "../settings";
import { wheelHex } from "../colors";
import { useUiText } from "../language";

/** The maximum number of colors the background can have. */
export const MAX_BACKGROUND_COLORS = 3;

interface Props {
  background: CustomBackground;
  /** Which of the colors is being changed (its dot is bigger). */
  chosenIndex: number;
  onChooseColor(index: number): void;
  onChange(background: CustomBackground): void;
  onReset(): void;
}

/** Angle in degrees from the top, clockwise (like `conic-gradient` and `linear-gradient`). */
const angleFromTop = (x: number, y: number) => ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;

/** Position of a color's dot in the wheel, in % of the side (the center is 50 %, 50 %). */
const wheelPosition = ({ matiz: hue, saturacion: saturation }: WheelColor) => ({
  left: `${50 + 50 * saturation * Math.sin((hue * Math.PI) / 180)}%`,
  top: `${50 - 50 * saturation * Math.cos((hue * Math.PI) / 180)}%`,
});

export function ColorWheel({ background, chosenIndex, onChooseColor, onChange, onReset }: Props) {
  const uiText = useUiText();
  const wheelElement = useRef<HTMLDivElement>(null);
  const chosenColor = background.colores[chosenIndex] ?? background.colores[0];

  /** Changes the chosen color (or the one at `index`) and reports the new background. */
  const changeColor = (changes: Partial<WheelColor>, index = chosenIndex) =>
    onChange({ ...background, colores: background.colores.map((color, i) => (i === index ? { ...color, ...changes } : color)) });

  /** Takes the chosen color to the wheel point under the pointer. */
  const moveToPointer = (event: ReactPointerEvent, index: number) => {
    const rect = wheelElement.current!.getBoundingClientRect();
    const radio = rect.width / 2;
    const x = event.clientX - rect.left - radio, y = event.clientY - rect.top - radio;
    changeColor({ matiz: angleFromTop(x, y), saturacion: Math.min(1, Math.hypot(x, y) / radio) }, index);
  };

  /** On pressing the wheel: if it's over another color's dot, that one is chosen; and the color follows the pointer. */
  const onWheelPress = (event: ReactPointerEvent<HTMLDivElement>) => {
    const touchedPoint = (event.target as HTMLElement).closest<HTMLElement>("[data-index]");
    const index = touchedPoint ? Number(touchedPoint.dataset.index) : chosenIndex;
    if (index !== chosenIndex) onChooseColor(index);
    event.currentTarget.setPointerCapture(event.pointerId);
    moveToPointer(event, index);
  };

  /** Arrows over the wheel: ← → turn the hue and ↑ ↓ change the saturation. */
  const onWheelKey = (event: ReactKeyboardEvent) => {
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

  /** Adds a color: the chosen one, turned a bit, so the gradient shows but matches. */
  const addColor = () => {
    const newColor = { ...chosenColor, matiz: (chosenColor.matiz + 45) % 360 };
    onChange({ ...background, colores: [...background.colores, newColor] });
    onChooseColor(background.colores.length);
  };

  /** Removes the chosen color (at least one always remains). */
  const removeColor = () => {
    onChange({ ...background, colores: background.colores.filter((_, i) => i !== chosenIndex) });
    onChooseColor(Math.max(0, chosenIndex - 1));
  };

  // The lightness bar goes from black to white through the wheel color, without its lightness.
  const colorWithoutLightness = wheelHex({ ...chosenColor, luz: 0.5 });
  const hasGradientNow = background.colores.length > 1;

  return (
    <div className="color-wheel">
      <div className="wheel-column">
        <div
          ref={wheelElement}
          className="wheel"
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
              data-index={i}
              className={`wheel-dot${i === chosenIndex ? " chosen" : ""}`}
              style={{ ...wheelPosition(color), background: wheelHex(color) }}
            />
          ))}
        </div>
        <input
          type="range"
          className="wheel-lightness"
          min={0}
          max={1}
          step={0.01}
          aria-label={uiText.colorLightness}
          value={chosenColor.luz}
          style={{ background: `linear-gradient(90deg, #000000, ${colorWithoutLightness}, #ffffff)` }}
          onChange={(event) => changeColor({ luz: Number(event.target.value) })}
        />
        <div className="wheel-footer">
          <span>{uiText.colorOfMany(chosenIndex + 1, background.colores.length)}</span>
          <button className="wheel-link" onClick={onReset}>{uiText.reset}</button>
          <button className="wheel-count" aria-label={uiText.removeColor} disabled={!hasGradientNow} onClick={removeColor}>−</button>
          <button
            className="wheel-count"
            aria-label={uiText.addColor}
            disabled={background.colores.length >= MAX_BACKGROUND_COLORS}
            onClick={addColor}
          >
            +
          </button>
        </div>
      </div>
      <div className="wheel-column wheel-options">
        {hasGradientNow ? (
          <DirectionKnob direction={background.direccion} onChange={(direction) => onChange({ ...background, direccion: direction })} />
        ) : (
          <p className="setting-help">{uiText.customBackgroundHelp}</p>
        )}
      </div>
    </div>
  );
}

/** Round knob for the gradient's direction: turned by dragging or with the arrows. */
function DirectionKnob({ direction, onChange }: { direction: number; onChange(newDirection: number): void }) {
  const uiText = useUiText();
  /** Points the knob at the pointer. */
  const rotateTowardsPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    onChange(Math.round(angleFromTop(event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2)));
  };
  return (
    <div className="ajuste-direccion">
      <div className="setting-title">{uiText.direction}</div>
      <div className="direction-row">
        <div
          className="knob"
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
          <span className="knob-needle" style={{ transform: `rotate(${direction}deg)` }} />
        </div>
        <span className="direction-degrees">{Math.round(direction)}°</span>
      </div>
    </div>
  );
}
