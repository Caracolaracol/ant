// Ajustes → Editor → «Ancho del texto» (de este computador, no de la cámara): una línea que se
// arrastra y dice el ancho en píxeles. Mientras se arrastra, el editor cambia en vivo y los
// Ajustes se vuelven transparentes (salvo esta línea) con dos guías en los bordes de la columna,
// para ver cómo queda el texto; al soltar se guarda en `Ajustes.ancho_del_texto`. Al final de la
// línea está «Todo el ancho» (se guarda `0`), y «Automático» vuelve al ancho según la letra (`null`).

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useUiText } from "../language";

/** Del ancho más angosto que se ofrece al más ancho antes de «todo el ancho», en píxeles. */
export const MIN_TEXT_WIDTH = 400;
export const MAX_TEXT_WIDTH = 1600;
/** Cada cuántos píxeles se mueve la línea. */
const WIDTH_STEP = 10;
/** Valor de la línea que significa «todo el ancho» (un paso más allá del máximo). */
const FULL_WIDTH_VALUE = MAX_TEXT_WIDTH + WIDTH_STEP;

interface Props {
  /** El guardado: `null` es automático y `0`, todo el ancho. */
  textWidth: number | null;
  changeTextWidth(newWidth: number | null): void;
}

/** Pone el ancho en las columnas del editor ya, sin esperar a que se guarde (`Editor.tsx` lo pone igual después). */
function applyWidthInEditor(textWidth: number | null) {
  for (const editor of document.querySelectorAll<HTMLElement>(".editor")) {
    if (textWidth === null) editor.style.removeProperty("--ancho-del-texto");
    else editor.style.setProperty("--ancho-del-texto", textWidth === 0 ? "100%" : `${textWidth}px`);
  }
}

/** Ancho real de la columna del editor ahora (para ubicar la línea en «Automático»), o `null` si no hay editor. */
function currentColumnWidth(): number | null {
  const column = document.querySelector<HTMLElement>(".editor .cm-content");
  return column ? Math.round(column.getBoundingClientRect().width) : null;
}

export function TextWidth({ textWidth: anchoDelTexto, changeTextWidth: cambiarAnchoDelTexto }: Props) {
  const uiText = useUiText();
  // Mientras se arrastra: el ancho que se está probando (sin guardar todavía).
  const [trialWidth, setTrialWidth] = useState<number | null>(null);
  const [columnEdges, setColumnEdges] = useState<{ left: number; right: number } | null>(null);
  const [automaticWidth] = useState(() => currentColumnWidth() ?? 680);
  const isDragging = trialWidth !== null;
  const currentWidth = trialWidth ?? anchoDelTexto;

  const valorDeLaLinea = currentWidth === null ? Math.min(automaticWidth, MAX_TEXT_WIDTH) : currentWidth === 0 ? FULL_WIDTH_VALUE : currentWidth;
  const widthText =
    currentWidth === null ? uiText.textWidthAutomatic : currentWidth === 0 ? uiText.textWidthFull : `${currentWidth} px`;
  const traveledPercent = ((valorDeLaLinea - MIN_TEXT_WIDTH) / (FULL_WIDTH_VALUE - MIN_TEXT_WIDTH)) * 100;

  // Mientras se arrastra, los Ajustes se vuelven transparentes (ver `.mirando-el-texto` en el CSS).
  useEffect(() => {
    const settingsBackdrop = document.querySelector(".ajustes-fondo");
    settingsBackdrop?.classList.toggle("mirando-el-texto", isDragging);
    return () => settingsBackdrop?.classList.remove("mirando-el-texto");
  }, [isDragging]);

  // Las guías siguen a la columna del editor, medida en el cuadro siguiente al cambio.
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

  /** Mientras se mueve la línea: el editor cambia al instante, pero todavía no se guarda. */
  const tryWidth = (valor: number) => {
    const newWidth = valor >= FULL_WIDTH_VALUE ? 0 : valor;
    setTrialWidth(newWidth);
    applyWidthInEditor(newWidth);
  };
  /** Al soltar la línea (o con el teclado), se guarda lo que se probó. */
  const saveTrial = () => {
    if (trialWidth === null) return;
    cambiarAnchoDelTexto(trialWidth);
    setTrialWidth(null);
  };
  // Si se cierran los Ajustes en medio del arrastre, no se pierde lo probado.
  const saveOnUnmount = useRef(saveTrial);
  saveOnUnmount.current = saveTrial;
  useEffect(() => () => saveOnUnmount.current(), []);

  return (
    <div className="editor-ancho">
      <div className="editor-ancho-cabecera">
        <label htmlFor="ancho-del-texto">{uiText.textWidth}</label>
        <output htmlFor="ancho-del-texto" className="editor-ancho-valor">{widthText}</output>
        <button
          type="button"
          className="editor-ancho-automatico"
          disabled={anchoDelTexto === null && !isDragging}
          onClick={() => {
            applyWidthInEditor(null);
            cambiarAnchoDelTexto(null);
          }}
        >
          {uiText.automatic}
        </button>
      </div>
      <input
        id="ancho-del-texto"
        type="range"
        className="editor-ancho-linea"
        min={MIN_TEXT_WIDTH}
        max={FULL_WIDTH_VALUE}
        step={WIDTH_STEP}
        value={valorDeLaLinea}
        aria-valuetext={widthText}
        style={{ "--recorrido": `${traveledPercent}%` } as CSSProperties}
        onChange={(evento) => tryWidth(Number(evento.target.value))}
        onPointerUp={saveTrial}
        onKeyUp={saveTrial}
        onBlur={saveTrial}
      />
      <div className="editor-ancho-extremos" aria-hidden="true">
        <span>{MIN_TEXT_WIDTH} px</span>
        <span>{uiText.textWidthFull}</span>
      </div>
      {columnEdges && (
        <>
          <div className="editor-ancho-guia" style={{ left: columnEdges.left }} />
          <div className="editor-ancho-guia" style={{ left: columnEdges.right }} />
        </>
      )}
    </div>
  );
}
