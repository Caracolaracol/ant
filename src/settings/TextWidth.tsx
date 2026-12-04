// Ajustes → Editor → «Ancho del texto» (de este computador, no de la cámara): una línea que se
// arrastra y dice el ancho en píxeles. Mientras se arrastra, el editor cambia en vivo y los
// Ajustes se vuelven transparentes (salvo esta línea) con dos guías en los bordes de la columna,
// para ver cómo queda el texto; al soltar se guarda en `Ajustes.ancho_del_texto`. Al final de la
// línea está «Todo el ancho» (se guarda `0`), y «Automático» vuelve al ancho según la letra (`null`).

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTextos } from "../language";

/** Del ancho más angosto que se ofrece al más ancho antes de «todo el ancho», en píxeles. */
export const ANCHO_MINIMO_DEL_TEXTO = 400;
export const ANCHO_MAXIMO_DEL_TEXTO = 1600;
/** Cada cuántos píxeles se mueve la línea. */
const PASO_DEL_ANCHO = 10;
/** Valor de la línea que significa «todo el ancho» (un paso más allá del máximo). */
const VALOR_DE_TODO_EL_ANCHO = ANCHO_MAXIMO_DEL_TEXTO + PASO_DEL_ANCHO;

interface Props {
  /** El guardado: `null` es automático y `0`, todo el ancho. */
  anchoDelTexto: number | null;
  cambiarAnchoDelTexto(anchoNuevo: number | null): void;
}

/** Pone el ancho en las columnas del editor ya, sin esperar a que se guarde (`Editor.tsx` lo pone igual después). */
function aplicarAnchoEnElEditor(anchoDelTexto: number | null) {
  for (const editor of document.querySelectorAll<HTMLElement>(".editor")) {
    if (anchoDelTexto === null) editor.style.removeProperty("--ancho-del-texto");
    else editor.style.setProperty("--ancho-del-texto", anchoDelTexto === 0 ? "100%" : `${anchoDelTexto}px`);
  }
}

/** Ancho real de la columna del editor ahora (para ubicar la línea en «Automático»), o `null` si no hay editor. */
function anchoDeLaColumnaAhora(): number | null {
  const columna = document.querySelector<HTMLElement>(".editor .cm-content");
  return columna ? Math.round(columna.getBoundingClientRect().width) : null;
}

export function AnchoDelTexto({ anchoDelTexto, cambiarAnchoDelTexto }: Props) {
  const textosDeLaInterfaz = useTextos();
  // Mientras se arrastra: el ancho que se está probando (sin guardar todavía).
  const [anchoEnPrueba, setAnchoEnPrueba] = useState<number | null>(null);
  const [bordesDeLaColumna, setBordesDeLaColumna] = useState<{ izquierda: number; derecha: number } | null>(null);
  const [anchoAutomatico] = useState(() => anchoDeLaColumnaAhora() ?? 680);
  const seEstaArrastrando = anchoEnPrueba !== null;
  const anchoVigente = anchoEnPrueba ?? anchoDelTexto;

  const valorDeLaLinea = anchoVigente === null ? Math.min(anchoAutomatico, ANCHO_MAXIMO_DEL_TEXTO) : anchoVigente === 0 ? VALOR_DE_TODO_EL_ANCHO : anchoVigente;
  const textoDelAncho =
    anchoVigente === null ? textosDeLaInterfaz.anchoDelTextoAutomatico : anchoVigente === 0 ? textosDeLaInterfaz.anchoDelTextoCompleto : `${anchoVigente} px`;
  const porcentajeRecorrido = ((valorDeLaLinea - ANCHO_MINIMO_DEL_TEXTO) / (VALOR_DE_TODO_EL_ANCHO - ANCHO_MINIMO_DEL_TEXTO)) * 100;

  // Mientras se arrastra, los Ajustes se vuelven transparentes (ver `.mirando-el-texto` en el CSS).
  useEffect(() => {
    const fondoDeLosAjustes = document.querySelector(".ajustes-fondo");
    fondoDeLosAjustes?.classList.toggle("mirando-el-texto", seEstaArrastrando);
    return () => fondoDeLosAjustes?.classList.remove("mirando-el-texto");
  }, [seEstaArrastrando]);

  // Las guías siguen a la columna del editor, medida en el cuadro siguiente al cambio.
  useEffect(() => {
    if (!seEstaArrastrando) return setBordesDeLaColumna(null);
    const cuadro = requestAnimationFrame(() => {
      const columna = document.querySelector<HTMLElement>(".editor .cm-content");
      if (!columna) return;
      const rectangulo = columna.getBoundingClientRect();
      setBordesDeLaColumna({ izquierda: rectangulo.left, derecha: rectangulo.right });
    });
    return () => cancelAnimationFrame(cuadro);
  }, [seEstaArrastrando, anchoEnPrueba]);

  /** Mientras se mueve la línea: el editor cambia al instante, pero todavía no se guarda. */
  const probarAncho = (valor: number) => {
    const anchoNuevo = valor >= VALOR_DE_TODO_EL_ANCHO ? 0 : valor;
    setAnchoEnPrueba(anchoNuevo);
    aplicarAnchoEnElEditor(anchoNuevo);
  };
  /** Al soltar la línea (o con el teclado), se guarda lo que se probó. */
  const guardarLoProbado = () => {
    if (anchoEnPrueba === null) return;
    cambiarAnchoDelTexto(anchoEnPrueba);
    setAnchoEnPrueba(null);
  };
  // Si se cierran los Ajustes en medio del arrastre, no se pierde lo probado.
  const guardarAlDesmontar = useRef(guardarLoProbado);
  guardarAlDesmontar.current = guardarLoProbado;
  useEffect(() => () => guardarAlDesmontar.current(), []);

  return (
    <div className="editor-ancho">
      <div className="editor-ancho-cabecera">
        <label htmlFor="ancho-del-texto">{textosDeLaInterfaz.anchoDelTexto}</label>
        <output htmlFor="ancho-del-texto" className="editor-ancho-valor">{textoDelAncho}</output>
        <button
          type="button"
          className="editor-ancho-automatico"
          disabled={anchoDelTexto === null && !seEstaArrastrando}
          onClick={() => {
            aplicarAnchoEnElEditor(null);
            cambiarAnchoDelTexto(null);
          }}
        >
          {textosDeLaInterfaz.automatico}
        </button>
      </div>
      <input
        id="ancho-del-texto"
        type="range"
        className="editor-ancho-linea"
        min={ANCHO_MINIMO_DEL_TEXTO}
        max={VALOR_DE_TODO_EL_ANCHO}
        step={PASO_DEL_ANCHO}
        value={valorDeLaLinea}
        aria-valuetext={textoDelAncho}
        style={{ "--recorrido": `${porcentajeRecorrido}%` } as CSSProperties}
        onChange={(evento) => probarAncho(Number(evento.target.value))}
        onPointerUp={guardarLoProbado}
        onKeyUp={guardarLoProbado}
        onBlur={guardarLoProbado}
      />
      <div className="editor-ancho-extremos" aria-hidden="true">
        <span>{ANCHO_MINIMO_DEL_TEXTO} px</span>
        <span>{textosDeLaInterfaz.anchoDelTextoCompleto}</span>
      </div>
      {bordesDeLaColumna && (
        <>
          <div className="editor-ancho-guia" style={{ left: bordesDeLaColumna.izquierda }} />
          <div className="editor-ancho-guia" style={{ left: bordesDeLaColumna.derecha }} />
        </>
      )}
    </div>
  );
}
