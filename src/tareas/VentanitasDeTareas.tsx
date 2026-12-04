// Las ventanitas de la lista de tareas, con el marco de las de Ant (`.modal-fondo`, `.modal`):
// elegir una fecha (con el calendario del modo diario y frases como «mañana» o «friday»), una
// recurrencia, una prioridad o una etiqueta; pedir un nombre; confirmar; elegir un filtro con j/k
// (se aplica mientras se mueve, como en Tuxedo); la paleta de comandos; la ayuda con todos los
// atajos y las opciones de la lista. Todas se manejan con el teclado y se cierran con Escape o con
// un clic fuera.

import { useEffect, useMemo, useRef, useState, type ReactNode, type KeyboardEvent as EventoDeTeclado } from "react";
import { Calendario } from "../barraLateral/Calendario";
import { useTextos } from "../idioma";
import { interpretarLenguajeNatural } from "./lenguajeNatural";
import { coincideEnOrden, esNombreValidoPara, fechaDeHoy, interpretarFecha, interpretarRecurrencia, SIGNO_DE_LA_ETIQUETA, type ClaseDeEtiqueta } from "./todoTxt";
import { DENSIDADES, type OpcionesDeLasTareas } from "./opcionesDeLasTareas";

/** El marco de una ventanita: fondo oscurecido (un clic ahí la cierra) y la caja con su título. */
export function VentanitaDeTareas({ titulo, children, alCerrar, clase = "" }: { titulo: string; children: ReactNode; alCerrar(): void; clase?: string }) {
  return (
    <div className="modal-fondo tareas-ventanita-fondo" onMouseDown={(evento) => evento.target === evento.currentTarget && alCerrar()}>
      <div
        className={`modal tareas-ventanita ${clase}`}
        role="dialog"
        aria-label={titulo}
        onKeyDown={(evento) => {
          if (evento.key === "Escape" && !evento.defaultPrevented) {
            evento.preventDefault();
            alCerrar();
          }
        }}
      >
        <h1>{titulo}</h1>
        {children}
      </div>
    </div>
  );
}

/** Mueve un índice dentro de una lista de `largo` con ↑ ↓ (o j / k si `conLetras`); devuelve el nuevo o `null` si no era una flecha. */
function pasoConLasFlechas(evento: EventoDeTeclado, conLetras: boolean): 1 | -1 | null {
  if (evento.key === "ArrowDown" || (conLetras && evento.key === "j")) return 1;
  if (evento.key === "ArrowUp" || (conLetras && evento.key === "k")) return -1;
  return null;
}

/**
 * Elegir una fecha para `due:` o `t:`: se escribe (2026-05-15, mañana, viernes, en 3 días… y para
 * el umbral también -3d) o se toca en el calendario, que marca los días con tareas que vencen.
 */
export function ElegirFecha(props: {
  titulo: string;
  valorInicial: string | null;
  hoy: string;
  /** Si acepta un umbral relativo al vencimiento (`-3d`, `+1w`). */
  aceptaRelativo: boolean;
  diasConTareas: Set<string>;
  alElegir(valor: string | null): void;
  alCerrar(): void;
}) {
  const textos = useTextos().tareas;
  const [texto, setTexto] = useState(props.valorInicial ?? "");
  const [error, setError] = useState(false);
  const hoy = interpretarFecha(props.hoy)!;
  const dentroDe = (dias: number) => fechaDeHoy(new Date(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + dias));
  const diasHastaElLunes = ((8 - hoy.getUTCDay()) % 7) || 7;
  const rapidas: [string, string][] = [
    [textos.fecha.rapidas.hoy, props.hoy],
    [textos.fecha.rapidas.manana, dentroDe(1)],
    [textos.fecha.rapidas.lunes, dentroDe(diasHastaElLunes)],
    [textos.fecha.rapidas.semana, dentroDe(7)],
    [textos.fecha.rapidas.mes, fechaDeHoy(new Date(hoy.getUTCFullYear(), hoy.getUTCMonth() + 1, hoy.getUTCDate()))],
  ];

  /** Lo escrito como valor de todo.txt, o `null` si no se entiende. */
  const interpretar = (escrito: string): string | null => {
    const limpio = escrito.trim();
    if (interpretarFecha(limpio)) return limpio;
    if (props.aceptaRelativo && /^[+-]?\d+[dbwm]$/.test(limpio)) return limpio;
    return interpretarLenguajeNatural(`x ${limpio}`, props.hoy)?.vence ?? null;
  };

  const aplicar = () => {
    if (!texto.trim()) return props.alElegir(null);
    const valor = interpretar(texto);
    if (valor) props.alElegir(valor);
    else setError(true);
  };

  return (
    <VentanitaDeTareas titulo={props.titulo} alCerrar={props.alCerrar} clase="tareas-elegir-fecha">
      <input
        className="tareas-campo"
        autoFocus
        value={texto}
        placeholder={textos.fecha.escribeUnaFecha}
        onChange={(evento) => {
          setTexto(evento.target.value);
          setError(false);
        }}
        onKeyDown={(evento) => {
          if (evento.key === "Enter") {
            evento.preventDefault();
            aplicar();
          }
        }}
      />
      {props.aceptaRelativo && <p className="tareas-ayuda">{textos.fecha.umbralAyuda}</p>}
      {error && <p className="tareas-error">{textos.fecha.fechaNoValida}</p>}
      <div className="tareas-chips">
        {rapidas.map(([nombre, valor]) => (
          <button key={nombre} type="button" className="tareas-chip" onClick={() => props.alElegir(valor)}>{nombre}</button>
        ))}
      </div>
      <div className="tareas-calendario">
        <Calendario diasQueTienenNota={props.diasConTareas} diaDeLaNotaVisible={interpretar(texto)} alElegirDia={(dia) => props.alElegir(fechaDeHoy(dia))} />
      </div>
      <div className="tareas-botones">
        <button type="button" className="tareas-boton" onClick={() => props.alElegir(null)}>{textos.fecha.sinFecha}</button>
        <button type="button" className="tareas-boton principal" onClick={aplicar}>{textos.fecha.aplicar}</button>
      </div>
    </VentanitaDeTareas>
  );
}

/** Elegir la recurrencia: cada N días, días hábiles, semanas, meses o años, y si cuenta desde el vencimiento. */
export function ElegirRecurrencia(props: { valorInicial: string | null; alElegir(valor: string | null): void; alCerrar(): void }) {
  const textos = useTextos().tareas;
  const inicial = props.valorInicial ? interpretarRecurrencia(props.valorInicial) : null;
  const [cantidad, setCantidad] = useState(String(inicial?.cantidad ?? 1));
  const [unidad, setUnidad] = useState<string>(inicial?.unidad ?? "w");
  const [estricta, setEstricta] = useState(inicial?.estricta ?? true);
  const numero = Number(cantidad);
  const esValida = Number.isInteger(numero) && numero > 0;
  const aplicar = () => esValida && props.alElegir(`${estricta ? "+" : ""}${numero}${unidad}`);
  return (
    <VentanitaDeTareas titulo={textos.recurrencia.titulo} alCerrar={props.alCerrar}>
      <div
        className="tareas-fila-de-campos"
        onKeyDown={(evento) => {
          if (evento.key === "Enter") {
            evento.preventDefault();
            aplicar();
          }
        }}
      >
        <span>{textos.recurrencia.cada}</span>
        <input className="tareas-campo tareas-campo-numero" type="number" min={1} autoFocus value={cantidad} onChange={(evento) => setCantidad(evento.target.value)} />
        <select className="tareas-campo" value={unidad} onChange={(evento) => setUnidad(evento.target.value)}>
          {Object.entries(textos.recurrencia.unidades).map(([letra, nombre]) => <option key={letra} value={letra}>{nombre}</option>)}
        </select>
      </div>
      <label className="tareas-casilla">
        <input type="checkbox" checked={estricta} onChange={(evento) => setEstricta(evento.target.checked)} />
        <span>
          {textos.recurrencia.estricta}
          <small>{textos.recurrencia.estrictaAyuda}</small>
        </span>
      </label>
      <code className="tareas-vista-previa">rec:{esValida ? `${estricta ? "+" : ""}${numero}${unidad}` : "…"}</code>
      <div className="tareas-botones">
        <button type="button" className="tareas-boton" onClick={() => props.alElegir(null)}>{textos.recurrencia.quitar}</button>
        <button type="button" className="tareas-boton principal" disabled={!esValida} onClick={aplicar}>{textos.recurrencia.aplicar}</button>
      </div>
    </VentanitaDeTareas>
  );
}

const LETRAS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** Elegir la prioridad: una letra de la A a la Z (tocándola o con el teclado) o ninguna. */
export function ElegirPrioridad(props: { valorInicial: string | null; alElegir(prioridad: string | null): void; alCerrar(): void }) {
  const textos = useTextos().tareas;
  const contenedor = useRef<HTMLDivElement>(null);
  useEffect(() => contenedor.current?.focus(), []);
  return (
    <VentanitaDeTareas titulo={textos.prioridad.titulo} alCerrar={props.alCerrar}>
      <div
        ref={contenedor}
        tabIndex={-1}
        className="tareas-prioridades"
        onKeyDown={(evento) => {
          const letra = evento.key.toUpperCase();
          if (evento.key.length === 1 && LETRAS.includes(letra)) props.alElegir(letra);
          else if (evento.key === "Backspace" || evento.key === "Delete") props.alElegir(null);
          else return;
          evento.preventDefault();
        }}
      >
        <button type="button" className={`tareas-prioridad-opcion ninguna${props.valorInicial === null ? " elegida" : ""}`} onClick={() => props.alElegir(null)}>
          {textos.prioridad.ninguna}
        </button>
        {LETRAS.map((letra) => (
          <button key={letra} type="button" className={`tareas-prioridad-opcion prioridad-${letra.toLowerCase()}${props.valorInicial === letra ? " elegida" : ""}`} onClick={() => props.alElegir(letra)}>
            {letra}
          </button>
        ))}
      </div>
      <p className="tareas-ayuda">{textos.prioridad.ayuda}</p>
    </VentanitaDeTareas>
  );
}

/**
 * Pedir una etiqueta (proyecto, contexto o persona): se escribe o se elige de las que ya existen
 * (las que tiene la tarea van marcadas). Enter elige la marcada con las flechas o lo escrito.
 */
export function PedirEtiqueta(props: {
  clase: ClaseDeEtiqueta;
  existentes: [string, number][];
  deLaTarea: string[];
  alElegir(nombre: string): void;
  alCerrar(): void;
}) {
  const textos = useTextos().tareas;
  const [texto, setTexto] = useState("");
  const [marcada, setMarcada] = useState(0);
  const [error, setError] = useState(false);
  const signo = SIGNO_DE_LA_ETIQUETA[props.clase];
  const escrito = texto.trim().replace(new RegExp(`^${signo.replace("+", "\\+")}`), "");
  const coincidentes = useMemo(
    () => props.existentes.filter(([nombre]) => !escrito || coincideEnOrden(nombre, escrito) !== null).slice(0, 8),
    [props.existentes, escrito],
  );
  const opciones: string[] = coincidentes.map(([nombre]) => nombre);
  if (escrito && !opciones.includes(escrito)) opciones.push(escrito);

  const elegir = (nombre: string) => {
    if (!esNombreValidoPara(props.clase, nombre)) return setError(true);
    props.alElegir(nombre);
  };

  return (
    <VentanitaDeTareas titulo={textos.etiqueta.titulos[props.clase]} alCerrar={props.alCerrar}>
      <input
        className="tareas-campo"
        autoFocus
        value={texto}
        placeholder={`${signo}…`}
        onChange={(evento) => {
          setTexto(evento.target.value);
          setMarcada(0);
          setError(false);
        }}
        onKeyDown={(evento) => {
          const paso = pasoConLasFlechas(evento, false);
          if (paso) {
            evento.preventDefault();
            setMarcada((actual) => Math.max(0, Math.min(opciones.length - 1, actual + paso)));
          } else if (evento.key === "Enter" && opciones[marcada]) {
            evento.preventDefault();
            elegir(opciones[marcada]);
          }
        }}
      />
      <p className="tareas-ayuda">{textos.etiqueta.ayudas[props.clase]}</p>
      {error && <p className="tareas-error">{textos.nombreInvalido}</p>}
      <ul className="tareas-opciones">
        {opciones.map((nombre, i) => {
          const cuenta = coincidentes.find(([existente]) => existente === nombre)?.[1];
          return (
            <li key={nombre}>
              <button type="button" className={`tareas-opcion${i === marcada ? " marcada" : ""}`} onMouseEnter={() => setMarcada(i)} onClick={() => elegir(nombre)}>
                <span className={`etiqueta-${props.clase}`}>{cuenta === undefined ? textos.etiqueta.nueva(`${signo}${nombre}`) : `${signo}${nombre}`}</span>
                {props.deLaTarea.includes(nombre) && <span className="tareas-opcion-marca">✓</span>}
                {cuenta !== undefined && <span className="tareas-opcion-cuenta">{cuenta}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </VentanitaDeTareas>
  );
}

/** Pedir un texto corto (el nombre de una búsqueda guardada). */
export function PedirTexto(props: { titulo: string; etiqueta: string; alAceptar(texto: string): void; alCerrar(): void }) {
  const textos = useTextos().tareas;
  const [texto, setTexto] = useState("");
  return (
    <VentanitaDeTareas titulo={props.titulo} alCerrar={props.alCerrar}>
      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          if (texto.trim()) props.alAceptar(texto.trim());
        }}
      >
        <label className="tareas-etiqueta-del-campo">
          {props.etiqueta}
          <input className="tareas-campo" autoFocus value={texto} onChange={(evento) => setTexto(evento.target.value)} />
        </label>
        <div className="tareas-botones">
          <button type="button" className="tareas-boton" onClick={props.alCerrar}>{textos.cancelar}</button>
          <button type="submit" className="tareas-boton principal" disabled={!texto.trim()}>{textos.confirmar}</button>
        </div>
      </form>
    </VentanitaDeTareas>
  );
}

/** Confirmar algo que no se deshace fácil (archivar, borrar para siempre, borrar varias). */
export function Confirmar(props: { titulo: string; texto?: string; peligroso?: boolean; alConfirmar(): void; alCerrar(): void }) {
  const textos = useTextos().tareas;
  return (
    <VentanitaDeTareas titulo={props.titulo} alCerrar={props.alCerrar}>
      {props.texto && <p className="tareas-ayuda">{props.texto}</p>}
      <div className="tareas-botones">
        <button type="button" className="tareas-boton" onClick={props.alCerrar}>{textos.cancelar}</button>
        <button type="button" autoFocus className={`tareas-boton principal${props.peligroso ? " peligroso" : ""}`} onClick={props.alConfirmar}>{textos.confirmar}</button>
      </div>
    </VentanitaDeTareas>
  );
}

/**
 * Elegir un filtro de una lista (fp, fc, fm, ff): j/k o las flechas se mueven y lo aplican al
 * instante, Enter lo deja y Escape lo quita (o vuelve a como estaba, en las búsquedas guardadas).
 */
export function SelectorDeFiltro(props: {
  titulo: string;
  ayuda: string;
  opciones: { valor: string; texto: string; cuenta?: number; clase?: string }[];
  elegida: string | null;
  vacio: string;
  alMover(valor: string): void;
  alDejar(): void;
  alQuitar(): void;
}) {
  const inicial = Math.max(0, props.opciones.findIndex((opcion) => opcion.valor === props.elegida));
  const [marcada, setMarcada] = useState(inicial);
  const contenedor = useRef<HTMLUListElement>(null);
  useEffect(() => contenedor.current?.focus(), []);
  useEffect(() => contenedor.current?.querySelector(".marcada")?.scrollIntoView({ block: "nearest" }), [marcada]);

  const mover = (indice: number) => {
    const opcion = props.opciones[indice];
    if (!opcion) return;
    setMarcada(indice);
    props.alMover(opcion.valor);
  };

  return (
    <VentanitaDeTareas titulo={props.titulo} alCerrar={props.alQuitar}>
      {props.opciones.length ? (
        <ul
          ref={contenedor}
          tabIndex={-1}
          className="tareas-opciones tareas-selector"
          onKeyDown={(evento) => {
            const paso = pasoConLasFlechas(evento, true);
            if (paso) mover(Math.max(0, Math.min(props.opciones.length - 1, marcada + paso)));
            else if (evento.key === "Enter") props.alDejar();
            else return;
            evento.preventDefault();
          }}
        >
          {props.opciones.map((opcion, i) => (
            <li key={opcion.valor}>
              <button
                type="button"
                className={`tareas-opcion${i === marcada ? " marcada" : ""}`}
                onClick={() => {
                  props.alMover(opcion.valor);
                  props.alDejar();
                }}
              >
                <span className={opcion.clase}>{opcion.texto}</span>
                {opcion.cuenta !== undefined && <span className="tareas-opcion-cuenta">{opcion.cuenta}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tareas-ayuda">{props.vacio}</p>
      )}
      <p className="tareas-ayuda">{props.ayuda}</p>
    </VentanitaDeTareas>
  );
}

/** Un comando de la paleta: su nombre, su tecla y qué hace. */
export interface ComandoDeLaPaleta {
  nombre: string;
  tecla: string;
  hacer(): void;
}

/** La paleta de comandos (`:` o Ctrl-P): se escribe parte del nombre y Enter lo corre. */
export function PaletaDeComandos({ comandos, alCerrar }: { comandos: ComandoDeLaPaleta[]; alCerrar(): void }) {
  const textos = useTextos().tareas;
  const [texto, setTexto] = useState("");
  const [marcado, setMarcado] = useState(0);
  const lista = useRef<HTMLUListElement>(null);
  const visibles = comandos.filter((comando) => !texto || coincideEnOrden(comando.nombre, texto) !== null);
  useEffect(() => lista.current?.querySelector(".marcada")?.scrollIntoView({ block: "nearest" }), [marcado]);
  const correr = (comando: ComandoDeLaPaleta | undefined) => {
    if (!comando) return;
    alCerrar();
    comando.hacer();
  };
  return (
    <VentanitaDeTareas titulo={textos.paleta} alCerrar={alCerrar} clase="tareas-paleta">
      <input
        className="tareas-campo"
        autoFocus
        value={texto}
        placeholder={textos.buscarComando}
        onChange={(evento) => {
          setTexto(evento.target.value);
          setMarcado(0);
        }}
        onKeyDown={(evento) => {
          const paso = pasoConLasFlechas(evento, false);
          if (paso) setMarcado((actual) => Math.max(0, Math.min(visibles.length - 1, actual + paso)));
          else if (evento.key === "Enter") correr(visibles[marcado]);
          else return;
          evento.preventDefault();
        }}
      />
      <ul ref={lista} className="tareas-opciones tareas-selector">
        {visibles.map((comando, i) => (
          <li key={comando.nombre}>
            <button type="button" className={`tareas-opcion${i === marcado ? " marcada" : ""}`} onMouseEnter={() => setMarcado(i)} onClick={() => correr(comando)}>
              <span>{comando.nombre}</span>
              {comando.tecla && <kbd>{comando.tecla}</kbd>}
            </button>
          </li>
        ))}
      </ul>
    </VentanitaDeTareas>
  );
}

/** La ayuda (`?`): todos los atajos de la lista, por grupos. */
export function AyudaDeTareas({ alCerrar }: { alCerrar(): void }) {
  const textos = useTextos().tareas;
  return (
    <VentanitaDeTareas titulo={textos.ayuda} alCerrar={alCerrar} clase="tareas-ayuda-ventanita">
      <p className="tareas-ayuda">{textos.ayudaIntro}</p>
      <div className="tareas-ayuda-grupos">
        {textos.gruposDeAyuda.map(([grupo, atajos]) => (
          <section key={grupo}>
            <h2>{grupo}</h2>
            <dl>
              {atajos.map(([tecla, queHace]) => (
                <div key={tecla}>
                  <dt><kbd>{tecla}</kbd></dt>
                  <dd>{queHace}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="tareas-botones">
        <button type="button" autoFocus className="tareas-boton principal" onClick={alCerrar}>{textos.cerrar}</button>
      </div>
    </VentanitaDeTareas>
  );
}

/** Las opciones de la lista (`,`): hechas, futuras, las casillas de las notas, números de línea, paneles, alto de las filas y el día en que empieza la semana. */
export function OpcionesDeLaLista(props: { opciones: OpcionesDeLasTareas; cambiar(cambios: Partial<OpcionesDeLasTareas>): void; alCerrar(): void }) {
  const textos = useTextos().tareas;
  const { opciones, cambiar } = props;
  const casilla = (nombre: string, activa: boolean, alCambiar: (activa: boolean) => void) => (
    <label className="tareas-casilla">
      <input type="checkbox" checked={activa} onChange={(evento) => alCambiar(evento.target.checked)} />
      <span>{nombre}</span>
    </label>
  );
  return (
    <VentanitaDeTareas titulo={textos.opcionesTitulo} alCerrar={props.alCerrar}>
      {casilla(textos.mostrarHechas, opciones.mostrar_hechas, (activa) => cambiar({ mostrar_hechas: activa }))}
      {casilla(textos.mostrarFuturas, opciones.mostrar_futuras, (activa) => cambiar({ mostrar_futuras: activa }))}
      {casilla(textos.tareasDeLasNotas, opciones.tareas_de_las_notas, (activa) => cambiar({ tareas_de_las_notas: activa }))}
      {casilla(textos.numerosDeLinea, opciones.numeros_de_linea, (activa) => cambiar({ numeros_de_linea: activa }))}
      {casilla(textos.panelDeFiltros, opciones.panel_de_filtros, (activa) => cambiar({ panel_de_filtros: activa }))}
      {casilla(textos.panelDeDetalles, opciones.panel_de_detalles, (activa) => cambiar({ panel_de_detalles: activa }))}
      <label className="tareas-etiqueta-del-campo">
        {textos.densidad}
        <select className="tareas-campo" value={opciones.densidad} onChange={(evento) => cambiar({ densidad: evento.target.value as OpcionesDeLasTareas["densidad"] })}>
          {DENSIDADES.map((densidad) => <option key={densidad} value={densidad}>{textos.densidades[densidad]}</option>)}
        </select>
      </label>
      <label className="tareas-etiqueta-del-campo">
        {textos.semanaEmpieza}
        <select className="tareas-campo" value={opciones.semana_empieza_el_lunes ? "lunes" : "domingo"} onChange={(evento) => cambiar({ semana_empieza_el_lunes: evento.target.value === "lunes" })}>
          <option value="lunes">{textos.lunes}</option>
          <option value="domingo">{textos.domingo}</option>
        </select>
      </label>
      <div className="tareas-botones">
        <button type="button" autoFocus className="tareas-boton principal" onClick={props.alCerrar}>{textos.cerrar}</button>
      </div>
    </VentanitaDeTareas>
  );
}
