// Settings → Editor → «Text width» (of this computer, not of the chamber): a line that's dragged
// and shows the width in pixels. While dragging, the editor changes live and Settings turns
// transparent (except this line) with two guides at the column's edges, to see how the text
// looks; on release it's saved in `Settings.ancho_del_texto`. At the end of the line there's
// «Full width» (`0` is saved), and «Automatic» goes back to the width by font (`null`).

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useUiText } from "../language";

/** From the narrowest width offered to the widest before «full width», in pixels. */
export const MIN_TEXT_WIDTH = 400;
export const MAX_TEXT_WIDTH = 1600;
/** How many pixels the line moves per step. */
const WIDTH_STEP = 10;
/** Value of the line that means «full width» (one step past the maximum). */
const FULL_WIDTH_VALUE = MAX_TEXT_WIDTH + WIDTH_STEP;

interface Props {
  /** The saved one: `null` is automatic and `0`, full width. */
  textWidth: number | null;
  changeTextWidth(newWidth: number | null): void;
}

/** Puts the width on the editor columns now, without waiting for it to be saved (`Editor.tsx` puts it anyway afterwards). */
function applyWidthInEditor(textWidth: number | null) {
  for (const editor of document.querySelectorAll<HTMLElement>(".editor")) {
    if (textWidth === null) editor.style.removeProperty("--text-width");
    else editor.style.setProperty("--text-width", textWidth === 0 ? "100%" : `${textWidth}px`);
  }
}

/** Real width of the editor column now (to place the line on «Automatic»), or `null` if there's no editor. */
function currentColumnWidth(): number | null {
  const column = document.querySelector<HTMLElement>(".editor .cm-content");
  return column ? Math.round(column.getBoundingClientRect().width) : null;
}

export function TextWidth({ textWidth, changeTextWidth }: Props) {
  const uiText = useUiText();
  // While dragging: the width being tried (not saved yet).
  const [trialWidth, setTrialWidth] = useState<number | null>(null);
  const [columnEdges, setColumnEdges] = useState<{ left: number; right: number } | null>(null);
  const [automaticWidth] = useState(() => currentColumnWidth() ?? 680);
  const isDragging = trialWidth !== null;
  const currentWidth = trialWidth ?? textWidth;

  const lineValue = currentWidth === null ? Math.min(automaticWidth, MAX_TEXT_WIDTH) : currentWidth === 0 ? FULL_WIDTH_VALUE : currentWidth;
  const widthText =
    currentWidth === null ? uiText.textWidthAutomatic : currentWidth === 0 ? uiText.textWidthFull : `${currentWidth} px`;
  const traveledPercent = ((lineValue - MIN_TEXT_WIDTH) / (FULL_WIDTH_VALUE - MIN_TEXT_WIDTH)) * 100;

  // While dragging, Settings turns transparent (see `.looking-at-text` in the CSS).
  useEffect(() => {
    const settingsBackdrop = document.querySelector(".settings-backdrop");
    settingsBackdrop?.classList.toggle("looking-at-text", isDragging);
    return () => settingsBackdrop?.classList.remove("looking-at-text");
  }, [isDragging]);

  // The guides follow the editor column, measured in the frame after the change.
  useEffect(() => {
    if (!isDragging) return setColumnEdges(null);
    const box = requestAnimationFrame(() => {
      const column = document.querySelector<HTMLElement>(".editor .cm-content");
      if (!column) return;
      const rect = column.getBoundingClientRect();
      setColumnEdges({ left: rect.left, right: rect.right });
    });
    return () => cancelAnimationFrame(box);
  }, [isDragging, trialWidth]);

  /** While the line moves: the editor changes instantly, but it isn't saved yet. */
  const tryWidth = (value: number) => {
    const newWidth = value >= FULL_WIDTH_VALUE ? 0 : value;
    setTrialWidth(newWidth);
    applyWidthInEditor(newWidth);
  };
  /** On releasing the line (or with the keyboard), what was tried is saved. */
  const saveTrial = () => {
    if (trialWidth === null) return;
    changeTextWidth(trialWidth);
    setTrialWidth(null);
  };
  // If Settings closes in the middle of dragging, what was tried isn't lost.
  const saveOnUnmount = useRef(saveTrial);
  saveOnUnmount.current = saveTrial;
  useEffect(() => () => saveOnUnmount.current(), []);

  return (
    <div className="editor-width">
      <div className="editor-width-header">
        <label htmlFor="ancho-del-texto">{uiText.textWidth}</label>
        <output htmlFor="ancho-del-texto" className="editor-width-value">{widthText}</output>
        <button
          type="button"
          className="editor-width-auto"
          disabled={textWidth === null && !isDragging}
          onClick={() => {
            applyWidthInEditor(null);
            changeTextWidth(null);
          }}
        >
          {uiText.automatic}
        </button>
      </div>
      <input
        id="ancho-del-texto"
        type="range"
        className="editor-width-line"
        min={MIN_TEXT_WIDTH}
        max={FULL_WIDTH_VALUE}
        step={WIDTH_STEP}
        value={lineValue}
        aria-valuetext={widthText}
        style={{ "--track": `${traveledPercent}%` } as CSSProperties}
        onChange={(event) => tryWidth(Number(event.target.value))}
        onPointerUp={saveTrial}
        onKeyUp={saveTrial}
        onBlur={saveTrial}
      />
      <div className="editor-width-ends" aria-hidden="true">
        <span>{MIN_TEXT_WIDTH} px</span>
        <span>{uiText.textWidthFull}</span>
      </div>
      {columnEdges && (
        <>
          <div className="editor-width-guide" style={{ left: columnEdges.left }} />
          <div className="editor-width-guide" style={{ left: columnEdges.right }} />
        </>
      )}
    </div>
  );
}
