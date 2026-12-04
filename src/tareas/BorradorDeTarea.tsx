// El borrador para agregar o editar una tarea con sus subtareas, como el de Tuxedo Task: cada
// línea es una tarea y su sangría dice de quién es subtarea. Tiene dos modos, como vim:
//   · Insertar: se escribe. Enter guarda; Escape pasa a Normal; Tab / Shift+Tab mete o saca la
//     línea; ↑ ↓ cambian de línea. Al escribir `+`, `@` o `::` aparecen las etiquetas que ya
//     existen, y al escribir `/` al empezar una palabra, los datos que se pueden insertar (vence,
//     recurrencia, umbral, prioridad, proyecto, contexto), cada uno con su ventanita.
//   · Normal: h l w b e 0 $ mueven el cursor, x dw cw borran, i a A I vuelven a Insertar, o agrega
//     una subtarea, j k cambian de línea, > < meten o sacan, dd quita la línea, Enter guarda y
//     Escape cancela.
// Una tarea nueva de una sola línea se puede escribir como se habla («Pagar la luz cada mes el 5»):
// abajo se ve cómo quedará y el primer Enter la reescribe en todo.txt para revisarla; el segundo la
// guarda (como en Tuxedo). La barra de herramientas hace lo mismo con el mouse.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as EventoDeTeclado } from "react";
import { useTextos } from "../idioma";
import { reescribirComoTodoTxt } from "./lenguajeNatural";
import { cambiarValorEnLaLinea, coincideEnOrden, interpretarLinea, ponerPrioridad, SIGNO_DE_LA_ETIQUETA, type ClaseDeEtiqueta, type LineaDelBorrador } from "./todoTxt";
import { ElegirFecha, ElegirPrioridad, ElegirRecurrencia, PedirEtiqueta } from "./VentanitasDeTareas";

/** Herramientas del borrador: los comandos de `/` y la persona. */
export type HerramientaDelBorrador = "/due" | "/t" | "/rec" | "/prio" | "/proj" | "/ctx" | "persona";
const COMANDOS_DE_LA_BARRA: HerramientaDelBorrador[] = ["/due", "/rec", "/t", "/prio", "/proj", "/ctx"];
/** Qué clase de etiqueta pide cada herramienta de etiquetas. */
const CLASE_DE_LA_HERRAMIENTA: Partial<Record<HerramientaDelBorrador, ClaseDeEtiqueta>> = { "/proj": "proyecto", "/ctx": "contexto", persona: "persona" };

interface Props {
  esNueva: boolean;
  lineasIniciales: LineaDelBorrador[];
  modoInicial: "insertar" | "normal";
  /** Una herramienta para abrir al empezar (la `r` abre «vence», el `+` abre «proyecto»). */
  herramientaInicial?: HerramientaDelBorrador;
  hoy: string;
  etiquetasExistentes: Record<ClaseDeEtiqueta, [string, number][]>;
  diasConTareas: Set<string>;
  /** Guarda las líneas; si devuelve `false` (por ejemplo, la lista cambió fuera), el borrador queda abierto. */
  alGuardar(lineas: LineaDelBorrador[]): Promise<boolean>;
  alCerrar(): void;
}

/** Una ventanita de lista sobre el borrador: los comandos de `/` o las etiquetas que coinciden. */
interface Sugerencias {
  clase: "barra" | "etiqueta";
  desde: number;
  hasta: number;
  opciones: { texto: string; valor: string }[];
  marcada: number;
}

/** Dónde empieza y termina la palabra que contiene la posición `cursor`. */
function palabraEn(texto: string, cursor: number): [number, number] {
  let inicio = cursor;
  while (inicio > 0 && !/\s/.test(texto[inicio - 1])) inicio--;
  let fin = cursor;
  while (fin < texto.length && !/\s/.test(texto[fin])) fin++;
  return [inicio, fin];
}

/** La posición del principio de la palabra siguiente (`w`). */
function palabraSiguiente(texto: string, posicion: number): number {
  let i = posicion;
  while (i < texto.length && !/\s/.test(texto[i])) i++;
  while (i < texto.length && /\s/.test(texto[i])) i++;
  return i;
}

/** La posición del principio de la palabra anterior (`b`). */
function palabraAnterior(texto: string, posicion: number): number {
  let i = posicion;
  while (i > 0 && /\s/.test(texto[i - 1])) i--;
  while (i > 0 && !/\s/.test(texto[i - 1])) i--;
  return i;
}

/** La posición de la última letra de la palabra (`e`). */
function finDeLaPalabra(texto: string, posicion: number): number {
  let i = posicion + 1;
  while (i < texto.length && /\s/.test(texto[i])) i++;
  while (i + 1 < texto.length && !/\s/.test(texto[i + 1])) i++;
  return Math.min(i, Math.max(0, texto.length - 1));
}

export function BorradorDeTarea(props: Props) {
  const textos = useTextos().tareas;
  const [lineas, setLineas] = useState<LineaDelBorrador[]>(props.lineasIniciales.length ? props.lineasIniciales : [{ nivel: 0, texto: "" }]);
  const [activa, setActiva] = useState(0);
  const [modo, setModo] = useState(props.modoInicial);
  const [mensaje, setMensaje] = useState<{ texto: string; esError: boolean } | null>(null);
  const [sugerencias, setSugerencias] = useState<Sugerencias | null>(null);
  const [herramienta, setHerramienta] = useState<{ cual: HerramientaDelBorrador; rango: [number, number] | null } | null>(
    props.herramientaInicial ? { cual: props.herramientaInicial, rango: null } : null,
  );
  // El texto que ya se reescribió del lenguaje natural: el próximo Enter con este mismo texto guarda.
  const [reescritoYaVisto, setReescritoYaVisto] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  // Primera tecla de `dd`, `dw` o `cw` en el modo Normal.
  const teclaPendiente = useRef<"d" | "c" | null>(null);
  const campos = useRef<(HTMLInputElement | null)[]>([]);
  // Dónde dejar el cursor después de que React dibuje el cambio.
  const cursorPendiente = useRef<{ linea: number; posicion: number } | null>(null);

  const lineaActiva = lineas[activa];
  const seInterpretaComoLenguajeNatural = props.esNueva && lineas.length === 1;
  const reescrita = useMemo(
    () => (seInterpretaComoLenguajeNatural ? reescribirComoTodoTxt(lineas[0].texto, props.hoy) : null),
    [seInterpretaComoLenguajeNatural, lineas, props.hoy],
  );

  // Lleva el foco y el cursor al campo que corresponde después de cada cambio.
  useEffect(() => {
    if (herramienta) return;
    const pendiente = cursorPendiente.current;
    const campo = campos.current[pendiente?.linea ?? activa];
    if (!campo) return;
    campo.focus();
    if (pendiente) {
      campo.setSelectionRange(pendiente.posicion, pendiente.posicion);
      cursorPendiente.current = null;
    }
  }, [activa, lineas, herramienta, modo]);

  /** Cambia el texto de una línea y deja el cursor en `posicion`. */
  const cambiarTexto = (indice: number, texto: string, posicion?: number) => {
    setLineas((actuales) => actuales.map((linea, i) => (i === indice ? { ...linea, texto } : linea)));
    if (posicion !== undefined) cursorPendiente.current = { linea: indice, posicion };
    setMensaje(null);
  };

  /** Pasa a otra línea (dentro de las que hay). */
  const irALinea = (indice: number) => {
    const destino = Math.max(0, Math.min(lineas.length - 1, indice));
    const posicion = Math.min(campos.current[activa]?.selectionStart ?? 0, lineas[destino].texto.length);
    cursorPendiente.current = { linea: destino, posicion };
    setActiva(destino);
    setSugerencias(null);
  };

  /** Agrega una subtarea de la línea activa, después de las subtareas que ya tiene. */
  const agregarSubtarea = () => {
    let despues = activa + 1;
    while (despues < lineas.length && lineas[despues].nivel > lineaActiva.nivel) despues++;
    setLineas([...lineas.slice(0, despues), { nivel: lineaActiva.nivel + 1, texto: "" }, ...lineas.slice(despues)]);
    cursorPendiente.current = { linea: despues, posicion: 0 };
    setActiva(despues);
    setModo("insertar");
  };

  /** Mete o saca la línea activa (la primera siempre queda en su nivel; una subtarea no puede quedar dos niveles adentro de la anterior). */
  const cambiarNivel = (paso: 1 | -1) => {
    if (activa === 0) return;
    const nivel = lineaActiva.nivel + paso;
    if (nivel < 1 || nivel > lineas[activa - 1].nivel + 1) return;
    setLineas(lineas.map((linea, i) => (i === activa ? { ...linea, nivel } : linea)));
  };

  /** Quita la línea activa (si queda una sola, solo la vacía). */
  const quitarLinea = () => {
    if (lineas.length === 1) return cambiarTexto(0, "", 0);
    const quedan = lineas.filter((_linea, i) => i !== activa);
    if (activa === 0) quedan[0] = { ...quedan[0], nivel: 0 };
    setLineas(quedan);
    setActiva(Math.min(activa, quedan.length - 1));
  };

  /** Guarda (o, la primera vez, reescribe el lenguaje natural para revisarlo). */
  const guardar = async () => {
    if (guardando) return;
    const conTexto = lineas.filter((linea) => linea.texto.trim());
    if (!lineas[0].texto.trim() || !conTexto.length) return setMensaje({ texto: textos.borrador.lineaVacia, esError: true });
    if (reescrita && reescrita !== reescritoYaVisto) {
      cambiarTexto(0, reescrita, reescrita.length);
      setReescritoYaVisto(reescrita);
      setMensaje({ texto: textos.borrador.revisaYGuarda, esError: false });
      return;
    }
    setGuardando(true);
    const seGuardo = await props.alGuardar(lineas);
    setGuardando(false);
    if (seGuardo) props.alCerrar();
  };

  /** Busca qué ofrecer según la palabra donde está el cursor: comandos de `/` o etiquetas. */
  const actualizarSugerencias = (texto: string, cursor: number) => {
    const [desde, hasta] = palabraEn(texto, cursor);
    const palabra = texto.slice(desde, cursor);
    if (/^\/[a-z]*$/.test(palabra)) {
      const opciones = COMANDOS_DE_LA_BARRA
        .filter((comando) => comando.startsWith(palabra) || textos.borrador.comandos[comando].toLowerCase().includes(palabra.slice(1)))
        .map((comando) => ({ texto: `${comando}  ${textos.borrador.comandos[comando]}`, valor: comando }));
      return setSugerencias(opciones.length ? { clase: "barra", desde, hasta, opciones, marcada: 0 } : null);
    }
    const etiqueta = /^(\+|@|::)(\S*)$/.exec(palabra);
    if (etiqueta) {
      const clase: ClaseDeEtiqueta = etiqueta[1] === "+" ? "proyecto" : etiqueta[1] === "@" ? "contexto" : "persona";
      const opciones = props.etiquetasExistentes[clase]
        .filter(([nombre]) => nombre !== etiqueta[2] && (!etiqueta[2] || coincideEnOrden(nombre, etiqueta[2]) !== null))
        .slice(0, 8)
        .map(([nombre]) => ({ texto: `${etiqueta[1]}${nombre}`, valor: `${etiqueta[1]}${nombre}` }));
      return setSugerencias(opciones.length ? { clase: "etiqueta", desde, hasta, opciones, marcada: 0 } : null);
    }
    setSugerencias(null);
  };

  /** Usa la sugerencia marcada: abre la herramienta (comandos de `/`) o pone la etiqueta. */
  const elegirSugerencia = (indice: number) => {
    if (!sugerencias) return;
    const opcion = sugerencias.opciones[indice];
    const texto = lineaActiva.texto;
    if (sugerencias.clase === "barra") {
      setHerramienta({ cual: opcion.valor as HerramientaDelBorrador, rango: [sugerencias.desde, sugerencias.hasta] });
    } else {
      const nuevo = `${texto.slice(0, sugerencias.desde)}${opcion.valor} ${texto.slice(sugerencias.hasta).trimStart()}`;
      cambiarTexto(activa, nuevo, sugerencias.desde + opcion.valor.length + 1);
    }
    setSugerencias(null);
  };

  /** Aplica lo elegido en una herramienta a la línea activa (sacando el `/comando` escrito, si lo hubo). */
  const aplicarHerramienta = (cual: HerramientaDelBorrador, valor: string | null) => {
    const rango = herramienta?.rango;
    let texto = lineaActiva.texto;
    let cursor = texto.length;
    if (rango) {
      texto = `${texto.slice(0, rango[0])}${texto.slice(rango[1]).trimStart()}`.trimEnd();
      cursor = Math.min(rango[0], texto.length);
    }
    const clase = CLASE_DE_LA_HERRAMIENTA[cual];
    if (clase && valor) {
      const etiqueta = `${SIGNO_DE_LA_ETIQUETA[clase]}${valor}`;
      const antes = texto.slice(0, cursor).trimEnd();
      const despues = texto.slice(cursor).trimStart();
      texto = [antes, etiqueta, despues].filter(Boolean).join(" ");
      cursor = (antes ? antes.length + 1 : 0) + etiqueta.length;
    } else if (cual === "/prio") {
      const tarea = interpretarLinea(texto || "·");
      texto = tarea ? ponerPrioridad(tarea, valor).linea.replace(/ ·$/, " ").replace(/^·$/, "") : texto;
      cursor = texto.length;
    } else if (!clase) {
      const clave = cual === "/due" ? "due" : cual === "/t" ? "t" : "rec";
      texto = cambiarValorEnLaLinea(texto, clave, valor);
      cursor = texto.length;
    }
    cambiarTexto(activa, texto, cursor);
    setHerramienta(null);
    setModo("insertar");
  };

  /** Teclas del modo Insertar. */
  const alTeclearInsertando = (evento: EventoDeTeclado<HTMLInputElement>) => {
    if (sugerencias) {
      if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
        const paso = evento.key === "ArrowDown" ? 1 : -1;
        setSugerencias({ ...sugerencias, marcada: (sugerencias.marcada + paso + sugerencias.opciones.length) % sugerencias.opciones.length });
      } else if (evento.key === "Tab" || evento.key === "Enter") elegirSugerencia(sugerencias.marcada);
      else if (evento.key === "Escape") setSugerencias(null);
      else return;
      evento.preventDefault();
      return;
    }
    if (evento.key === "Enter") void guardar();
    else if (evento.key === "Escape") {
      setModo("normal");
      const campo = evento.currentTarget;
      const posicion = Math.max(0, (campo.selectionStart ?? 0) - 1);
      campo.setSelectionRange(posicion, posicion);
    } else if (evento.key === "Tab") cambiarNivel(evento.shiftKey ? -1 : 1);
    else if (evento.key === "ArrowDown") irALinea(activa + 1);
    else if (evento.key === "ArrowUp") irALinea(activa - 1);
    else return;
    evento.preventDefault();
  };

  /** Teclas del modo Normal (todas las letras sueltas se atienden aquí: no escriben). */
  const alTeclearEnNormal = (evento: EventoDeTeclado<HTMLInputElement>) => {
    if (evento.metaKey || evento.ctrlKey || evento.altKey) return;
    const campo = evento.currentTarget;
    const texto = campo.value;
    const cursor = campo.selectionStart ?? 0;
    const llevarA = (posicion: number) => campo.setSelectionRange(Math.max(0, Math.min(posicion, texto.length)), Math.max(0, Math.min(posicion, texto.length)));
    const insertarEn = (posicion: number) => {
      setModo("insertar");
      cursorPendiente.current = { linea: activa, posicion };
    };
    const pendiente = teclaPendiente.current;
    teclaPendiente.current = null;
    const tecla = evento.key;
    if (pendiente === "d" && tecla === "d") quitarLinea();
    else if (pendiente && tecla === "w") {
      const fin = palabraSiguiente(texto, cursor);
      cambiarTexto(activa, texto.slice(0, cursor) + texto.slice(fin), cursor);
      if (pendiente === "c") insertarEn(cursor);
    } else if (tecla === "d" || tecla === "c") teclaPendiente.current = tecla;
    else if (tecla === "h" || tecla === "ArrowLeft") llevarA(cursor - 1);
    else if (tecla === "l" || tecla === "ArrowRight") llevarA(cursor + 1);
    else if (tecla === "w") llevarA(palabraSiguiente(texto, cursor));
    else if (tecla === "b") llevarA(palabraAnterior(texto, cursor));
    else if (tecla === "e") llevarA(finDeLaPalabra(texto, cursor));
    else if (tecla === "0") llevarA(0);
    else if (tecla === "$") llevarA(texto.length - 1);
    else if (tecla === "x") cambiarTexto(activa, texto.slice(0, cursor) + texto.slice(cursor + 1), Math.min(cursor, texto.length - 2));
    else if (tecla === "i") insertarEn(cursor);
    else if (tecla === "a") insertarEn(Math.min(cursor + 1, texto.length));
    else if (tecla === "A") insertarEn(texto.length);
    else if (tecla === "I") insertarEn(0);
    else if (tecla === "o") agregarSubtarea();
    else if (tecla === "j" || tecla === "ArrowDown") irALinea(activa + 1);
    else if (tecla === "k" || tecla === "ArrowUp") irALinea(activa - 1);
    else if (tecla === ">") cambiarNivel(1);
    else if (tecla === "<") cambiarNivel(-1);
    else if (tecla === "Enter") void guardar();
    else if (tecla === "Escape") props.alCerrar();
    else if (tecla.length !== 1) return;
    evento.preventDefault();
    // El Escape del modo Normal cierra el borrador: que no lo vuelva a atender la ventanita.
    evento.stopPropagation();
  };

  const clase = herramienta ? CLASE_DE_LA_HERRAMIENTA[herramienta.cual] : undefined;
  const tareaActiva = interpretarLinea(lineaActiva.texto);

  return (
    <>
      <div className="modal-fondo tareas-ventanita-fondo" onMouseDown={(evento) => evento.target === evento.currentTarget && props.alCerrar()}>
        <div className="modal tareas-ventanita tareas-borrador" role="dialog" aria-label={props.esNueva ? textos.borrador.nueva : textos.borrador.editar}>
          <header className="tareas-borrador-cabecera">
            <h1>{props.esNueva ? textos.borrador.nueva : textos.borrador.editar}</h1>
            <span className={`tareas-modo ${modo}`}>{textos.borrador.modos[modo]}</span>
          </header>
          <div className="tareas-borrador-lineas">
            {lineas.map((linea, i) => (
              <div key={i} className={`tareas-borrador-linea${i === activa ? " activa" : ""}`} style={{ paddingLeft: linea.nivel * 22 }}>
                {linea.nivel > 0 && <span className="tareas-borrador-flecha">↳</span>}
                <input
                  ref={(campo) => {
                    campos.current[i] = campo;
                  }}
                  className={`tareas-campo tareas-borrador-campo${modo === "normal" && i === activa ? " en-normal" : ""}`}
                  value={linea.texto}
                  spellCheck={false}
                  placeholder={i === 0 ? textos.borrador.placeholder : textos.borrador.placeholderSubtarea}
                  onFocus={() => setActiva(i)}
                  onChange={(evento) => {
                    cambiarTexto(i, evento.target.value);
                    actualizarSugerencias(evento.target.value, evento.target.selectionStart ?? evento.target.value.length);
                  }}
                  onKeyDown={(evento) => (modo === "insertar" ? alTeclearInsertando(evento) : alTeclearEnNormal(evento))}
                  onKeyUp={(evento) => {
                    if (modo === "insertar" && (evento.key === "ArrowLeft" || evento.key === "ArrowRight")) {
                      actualizarSugerencias(evento.currentTarget.value, evento.currentTarget.selectionStart ?? 0);
                    }
                  }}
                />
              </div>
            ))}
          </div>
          {sugerencias && (
            <div className="tareas-sugerencias">
              <small>{sugerencias.clase === "barra" ? textos.borrador.insertarDatos : textos.borrador.navegarSugerencias}</small>
              <ul className="tareas-opciones">
                {sugerencias.opciones.map((opcion, i) => (
                  <li key={opcion.valor}>
                    <button
                      type="button"
                      className={`tareas-opcion${i === sugerencias.marcada ? " marcada" : ""}`}
                      onMouseDown={(evento) => evento.preventDefault()}
                      onClick={() => elegirSugerencia(i)}
                    >
                      {opcion.texto}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {reescrita && (
            <p className="tareas-vista-previa-del-borrador">
              <small>{textos.borrador.seGuardaraComo}</small>
              <code>{reescrita}</code>
            </p>
          )}
          {mensaje && <p className={mensaje.esError ? "tareas-error" : "tareas-ayuda"}>{mensaje.texto}</p>}
          <div className="tareas-herramientas" onMouseDown={(evento) => evento.preventDefault()}>
            {([
              ["/due", textos.borrador.herramientas.vence],
              ["/rec", textos.borrador.herramientas.recurrencia],
              ["/t", textos.borrador.herramientas.umbral],
              ["/prio", textos.borrador.herramientas.prioridad],
              ["/proj", textos.borrador.herramientas.proyecto],
              ["/ctx", textos.borrador.herramientas.contexto],
              ["persona", textos.borrador.herramientas.persona],
            ] as [HerramientaDelBorrador, string][]).map(([cual, nombre]) => (
              <button key={cual} type="button" className="tareas-chip" onClick={() => setHerramienta({ cual, rango: null })}>{nombre}</button>
            ))}
            <span className="tareas-herramientas-separador" />
            <button type="button" className="tareas-chip" onClick={agregarSubtarea}>{textos.borrador.herramientas.subtarea}</button>
            <button type="button" className="tareas-chip" title={textos.borrador.herramientas.meter} aria-label={textos.borrador.herramientas.meter} disabled={activa === 0} onClick={() => cambiarNivel(1)}>&gt;</button>
            <button type="button" className="tareas-chip" title={textos.borrador.herramientas.sacar} aria-label={textos.borrador.herramientas.sacar} disabled={activa === 0} onClick={() => cambiarNivel(-1)}>&lt;</button>
            <button type="button" className="tareas-chip" onClick={quitarLinea}>{textos.borrador.herramientas.quitarLinea}</button>
          </div>
          <footer className="tareas-borrador-pie">
            <span className="tareas-ayuda">{textos.borrador.pie}</span>
            <div className="tareas-botones">
              <button type="button" className="tareas-boton" onClick={props.alCerrar}>{textos.cancelar}</button>
              <button type="button" className="tareas-boton principal" disabled={guardando} onClick={() => void guardar()}>{textos.borrador.guardar}</button>
            </div>
          </footer>
        </div>
      </div>

      {herramienta && (herramienta.cual === "/due" || herramienta.cual === "/t") && (
        <ElegirFecha
          titulo={textos.fecha.titulos[herramienta.cual === "/due" ? "due" : "t"]}
          valorInicial={herramienta.cual === "/due" ? tareaActiva?.vence ?? null : tareaActiva?.umbral ?? null}
          hoy={props.hoy}
          aceptaRelativo={herramienta.cual === "/t"}
          diasConTareas={props.diasConTareas}
          alElegir={(valor) => aplicarHerramienta(herramienta.cual, valor)}
          alCerrar={() => setHerramienta(null)}
        />
      )}
      {herramienta?.cual === "/rec" && (
        <ElegirRecurrencia valorInicial={tareaActiva?.recurrencia ?? null} alElegir={(valor) => aplicarHerramienta("/rec", valor)} alCerrar={() => setHerramienta(null)} />
      )}
      {herramienta?.cual === "/prio" && (
        <ElegirPrioridad valorInicial={tareaActiva?.prioridad ?? null} alElegir={(valor) => aplicarHerramienta("/prio", valor)} alCerrar={() => setHerramienta(null)} />
      )}
      {herramienta && clase && (
        <PedirEtiqueta
          clase={clase}
          existentes={props.etiquetasExistentes[clase]}
          deLaTarea={tareaActiva ? (clase === "proyecto" ? tareaActiva.proyectos : clase === "contexto" ? tareaActiva.contextos : tareaActiva.personas) : []}
          alElegir={(nombre) => aplicarHerramienta(herramienta.cual, nombre)}
          alCerrar={() => setHerramienta(null)}
        />
      )}
    </>
  );
}
