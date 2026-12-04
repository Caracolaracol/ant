// La lista de tareas de la cámara abierta, en el lugar del editor y a todo su ancho (se abre con el
// botón Tareas de arriba de la barra lateral o con Cmd+T). Es Tuxedo Task dentro de Ant: el mismo
// `todo.txt`, las mismas teclas y los mismos paneles, con la estética de Ant.
//   · Arriba: Tareas / Archivo, la búsqueda, el orden y botones con lo mismo que las teclas.
//   · Tres cámaras cavadas: filtros (proyectos, contextos, personas y búsquedas guardadas), la
//     lista (familias con sangría, grupos según el orden) y los detalles de la tarea elegida con su
//     línea de todo.txt resaltada y sus acciones.
//   · Abajo: el modo (TAREAS, ARCHIVO, VISUAL o la tecla guía de un atajo de dos teclas), las teclas
//     más usadas, el último aviso y la fecha de hoy.
// El teclado se atiende en la ventana mientras la vista está abierta y no hay un campo ni una
// ventanita con el foco. Los cambios los guarda `useListaDeTareas` en el disco al instante.
// Con la opción `tareas_de_las_notas`, la lista suma las casillas (`- [ ]`) de las notas
// (`tareasDeLasNotas.ts`): van después de las de `todo.txt` (sus índices siguen a los de ellas), se
// filtran y ordenan igual, y desde aquí solo se marcan o desmarcan; lo demás se cambia en la nota.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { HuecoCavado } from "../HuecoCavado";
import { Icono } from "../Icono";
import { useTextos } from "../idioma";
import { MenuContextual } from "../MenuContextual";
import { rutaCompletaEnLaCamara } from "../hormigueros/datosDeLaCamara";
import { BorradorDeTarea, type HerramientaDelBorrador } from "./BorradorDeTarea";
import { DENSIDADES, type OpcionesDeLasTareas } from "./opcionesDeLasTareas";
import {
  agregarFamilia,
  alternarEtiqueta,
  alternarHecha,
  agregarEtiqueta,
  borrarVarias,
  cambiarValor,
  coincideEnOrden,
  completarVarias,
  cuerpoSinPrefijos,
  diasEntre,
  esDelFuturo,
  esNombreValidoPara,
  etiquetasDeLaTarea,
  fechaDeHoy,
  lineasDeLaFamilia,
  moverSangria,
  nombreDeArchivoParaLaTarea,
  partesDeLaLinea,
  ponerPrioridad,
  prioridadSiguiente,
  reemplazarFamilia,
  sePuedeMeterDentro,
  soloElTexto,
  textoInicialDeLaNota,
  diaDelUmbral,
  type ClaseDeEtiqueta,
  type LineaDelBorrador,
  type Tarea,
} from "./todoTxt";
import { useListaDeTareas, type AlmacenDeTareas, type MotivoDelRechazo } from "./useListaDeTareas";
import { esErrorDeCasillaCambiada, nombreDeLaNotaDeLaCasilla, tareasDeLasCasillas, type CasillaDeNota, type TareaDeUnaNota } from "./tareasDeLasNotas";
import { cuentaDeLaBusqueda, etiquetasConCuenta, filasDeLaLista, ORDENES, type FilaDeLaLista, type FiltrosDeLaLista } from "./vistaDeLaLista";
import {
  AyudaDeTareas,
  Confirmar,
  ElegirFecha,
  ElegirPrioridad,
  ElegirRecurrencia,
  OpcionesDeLaLista,
  PaletaDeComandos,
  PedirEtiqueta,
  PedirTexto,
  SelectorDeFiltro,
  type ComandoDeLaPaleta,
} from "./VentanitasDeTareas";
import "./VistaDeTareas.css";

interface Props {
  /** Dónde están `todo.txt` y `done.txt`: la carpeta `Tasks` de la cámara o de la cámara de la reina. */
  carpetaDeLasTareas: string;
  /** Desde dónde se leen las rutas de `note:` (la carpeta que contiene a `Tasks`). */
  carpetaDeLosEnlaces: string;
  /** Lo que se muestra junto al título: el nombre de la cámara o del hormiguero. */
  nombreDelLugar: string;
  /** Subcarpeta (de `carpetaDeLosEnlaces`) donde `O` crea las notas de las tareas: la de `Tasks`. */
  subcarpetaDeLasNotasNuevas: string;
  /** Dónde se buscan las casillas de las notas (la cámara o el hormiguero) si la opción está activa. */
  notasConCasillas: { carpeta: string; soloNotasSueltas: boolean };
  almacen: AlmacenDeTareas;
  opciones: OpcionesDeLasTareas;
  cambiarOpciones(cambios: Partial<OpcionesDeLasTareas>): void;
  /** Abre una nota en el editor (en esa línea, si se dice; contando desde 0) y cierra la lista. */
  alAbrirNota(rutaDeLaNota: string, numeroDeLinea?: number): void;
  /** Antes de marcar una casilla en una nota: guarda lo que haya sin guardar en el editor. */
  prepararCambioEnUnaNota?(): Promise<void>;
  /** Después de marcarla: el editor recarga la nota si está abierta. */
  alCambiarUnaNota?(): void;
  /** Vuelve a las notas. */
  alCerrar(): void;
  alFallar(error: unknown): void;
  /** Avisa cuántas tareas quedan abiertas cada vez que cambia (para el botón de la barra lateral). */
  alCambiarCuantasAbiertas?(cuantas: number): void;
}

/** La ventanita abierta sobre la lista, si hay una. */
type Ventanita =
  | { clase: "borrador"; esNueva: boolean; indice: number | null; lineas: LineaDelBorrador[]; modo: "insertar" | "normal"; herramienta?: HerramientaDelBorrador }
  | { clase: "fecha"; indice: number; clave: "due" | "t" }
  | { clase: "recurrencia"; indice: number }
  | { clase: "prioridad"; indice: number }
  | { clase: "etiqueta"; indice: number; cual: ClaseDeEtiqueta }
  | { clase: "selector"; cual: ClaseDeEtiqueta | "busqueda"; antes: string | null }
  | { clase: "guardar_busqueda" }
  | { clase: "confirmar"; titulo: string; texto?: string; alConfirmar(): void }
  | { clase: "paleta" }
  | { clase: "ayuda" }
  | { clase: "opciones" };

/** Teclas guía de los atajos de dos teclas (gg, dd, yy, yb, fp, fc, fm, ff, fs). */
type TeclaGuia = "g" | "d" | "y" | "f";
/** Cuánto espera la segunda tecla de un atajo de dos, como en Tuxedo. */
const ESPERA_DE_LA_SEGUNDA_TECLA = 600;

/** Si la ruta de una nota enlazada es un `.md` dentro de la cámara (sin `..` ni ruta absoluta). */
const esEnlaceDentroDeLaCamara = (enlace: string) => /\.md$/i.test(enlace) && !/^([\\/]|[A-Za-z]:)/.test(enlace) && !enlace.split(/[\\/]/).includes("..");

export function VistaDeTareas(props: Props) {
  const textosGenerales = useTextos();
  const textos = textosGenerales.tareas;
  const { opciones, cambiarOpciones } = props;
  const lista = useListaDeTareas(props.carpetaDeLasTareas, props.almacen, props.alFallar);
  const tareas = lista.tareas ?? [];
  const archivadas = lista.archivadas ?? [];

  // Las casillas de las notas, si se suman: se buscan al abrir, al volver el foco y después de marcar una.
  const [casillas, setCasillas] = useState<CasillaDeNota[]>([]);
  const { almacen, alFallar } = props;
  const { carpeta: carpetaDeLasNotas, soloNotasSueltas } = props.notasConCasillas;
  const conLasDeLasNotas = opciones.tareas_de_las_notas;
  const buscarLasCasillas = useCallback(async () => {
    if (!conLasDeLasNotas) return setCasillas([]);
    try {
      setCasillas(await almacen.buscarCasillas(carpetaDeLasNotas, soloNotasSueltas));
    } catch (error) {
      alFallar(error);
    }
  }, [conLasDeLasNotas, almacen, carpetaDeLasNotas, soloNotasSueltas, alFallar]);
  useEffect(() => {
    void buscarLasCasillas();
    const alVolverElFoco = () => void buscarLasCasillas();
    window.addEventListener("focus", alVolverElFoco);
    return () => window.removeEventListener("focus", alVolverElFoco);
  }, [buscarLasCasillas]);
  const tareasDeLasNotas: TareaDeUnaNota[] = useMemo(() => tareasDeLasCasillas(casillas), [casillas]);
  // Las de `todo.txt` y, detrás, las de las notas: lo que se muestra, se filtra y se cuenta.
  const todas = useMemo(() => [...tareas, ...tareasDeLasNotas.map((deUnaNota) => deUnaNota.tarea)], [tareas, tareasDeLasNotas]);

  // Hoy, al día aunque la vista quede abierta pasada la medianoche.
  const [hoy, setHoy] = useState(() => fechaDeHoy());
  useEffect(() => {
    const temporizador = setInterval(() => setHoy(fechaDeHoy()), 60_000);
    return () => clearInterval(temporizador);
  }, []);

  const [vista, setVista] = useState<"lista" | "archivo">("lista");
  const [busqueda, setBusqueda] = useState("");
  // La fila elegida: su tarea (índice en el archivo) y su posición en la lista (una tarea puede
  // aparecer más de una vez al ordenar por proyecto).
  const [cursor, setCursor] = useState<{ indice: number; posicion: number } | null>(null);
  const [modoVisual, setModoVisual] = useState(false);
  const [elegidasEnVisual, setElegidasEnVisual] = useState<Set<number>>(new Set());
  const [mensaje, setMensaje] = useState<{ texto: string; esError: boolean } | null>(null);
  const [ventanita, setVentanita] = useState<Ventanita | null>(null);
  const [teclaGuia, setTeclaGuia] = useState<TeclaGuia | null>(null);
  const [menuDelOrden, setMenuDelOrden] = useState<{ x: number; y: number } | null>(null);
  const temporizadorDeLaGuia = useRef<ReturnType<typeof setTimeout>>(undefined);
  const campoDeBusqueda = useRef<HTMLInputElement>(null);
  const cuerpoDeLaLista = useRef<HTMLDivElement>(null);

  const filtros: FiltrosDeLaLista = {
    proyecto: opciones.proyecto,
    contexto: opciones.contexto,
    persona: opciones.persona,
    busqueda,
    mostrarHechas: opciones.mostrar_hechas,
    mostrarFuturas: opciones.mostrar_futuras,
  };
  const filas: FilaDeLaLista[] = useMemo(() => {
    if (vista === "archivo") {
      return archivadas
        .map((tarea, indice) => ({ tarea, indice }))
        .filter(({ tarea }) => !busqueda.trim() || coincideEnOrden(cuerpoSinPrefijos(tarea.linea), busqueda.trim()) !== null)
        .map(({ indice }) => ({ indice, grupo: null }));
    }
    return filasDeLaLista(todas, filtros, opciones.orden, hoy, opciones.semana_empieza_el_lunes);
  }, [vista, todas, archivadas, JSON.stringify(filtros), opciones.orden, hoy, opciones.semana_empieza_el_lunes]);
  const tareasDeLaVista = vista === "archivo" ? archivadas : todas;
  /** La tarea de una nota que está en ese índice de la lista, o `null` si es de `todo.txt` (o del archivo). */
  const deUnaNota = (indice: number): TareaDeUnaNota | null => (vista === "lista" && indice >= tareas.length ? tareasDeLasNotas[indice - tareas.length] ?? null : null);

  // La posición elegida: la del cursor si sigue siendo esa tarea, si no la primera vez que aparece, o la primera fila.
  const posicionElegida = useMemo(() => {
    if (!filas.length) return -1;
    if (cursor && filas[cursor.posicion]?.indice === cursor.indice) return cursor.posicion;
    const donde = cursor ? filas.findIndex((fila) => fila.indice === cursor.indice) : -1;
    return donde >= 0 ? donde : Math.min(cursor?.posicion ?? 0, filas.length - 1);
  }, [filas, cursor]);
  const indiceElegido = posicionElegida >= 0 ? filas[posicionElegida].indice : null;
  const tareaElegida = indiceElegido !== null ? tareasDeLaVista[indiceElegido] ?? null : null;

  const etiquetasExistentes = useMemo(
    () => ({ proyecto: etiquetasConCuenta(todas, "proyecto"), contexto: etiquetasConCuenta(todas, "contexto"), persona: etiquetasConCuenta(todas, "persona") }),
    [todas],
  );
  const diasConTareas = useMemo(() => new Set(todas.filter((tarea) => !tarea.hecha && tarea.vence).map((tarea) => tarea.vence!)), [todas]);

  // La fila elegida siempre a la vista.
  useEffect(() => {
    cuerpoDeLaLista.current?.querySelector(`[data-posicion="${posicionElegida}"]`)?.scrollIntoView({ block: "nearest" });
  }, [posicionElegida, vista]);

  /** Muestra un aviso en el pie. */
  const avisar = useCallback((texto: string, esError = false) => setMensaje({ texto, esError }), []);

  /** Explica por qué no se hizo un cambio (o nada, si se hizo). Devuelve si se hizo. */
  const resultado = (motivo: MotivoDelRechazo | null, siSalioBien?: string) => {
    if (motivo === "cambio_fuera") avisar(textos.cambioFuera, true);
    else if (motivo === null && siSalioBien) avisar(siSalioBien);
    return motivo === null;
  };

  /** Lleva el cursor a una posición de la lista. */
  const elegirPosicion = (posicion: number) => {
    if (!filas.length) return;
    const destino = Math.max(0, Math.min(filas.length - 1, posicion));
    setCursor({ indice: filas[destino].indice, posicion: destino });
  };

  /** Deja elegida una tarea por su índice (después de agregarla o moverla). */
  const elegirTarea = (indice: number) => setCursor({ indice, posicion: -1 });

  // ── Lo que se hace con las tareas ──

  const cambiar = async (transformar: (tareas: Tarea[]) => Tarea[], siSalioBien?: string) => resultado(await lista.cambiarTareas(transformar), siSalioBien);

  /** Marca o desmarca la casilla de una tarea de una nota, en la nota misma. */
  const alternarCasilla = async (deLaNota: TareaDeUnaNota) => {
    try {
      await props.prepararCambioEnUnaNota?.();
      await almacen.marcarCasilla(deLaNota.casilla, !deLaNota.casilla.hecha);
      avisar(deLaNota.casilla.hecha ? textos.reabierta : textos.completada);
      props.alCambiarUnaNota?.();
    } catch (error) {
      if (esErrorDeCasillaCambiada(error)) avisar(textos.cambioFuera, true);
      else alFallar(error);
    }
    await buscarLasCasillas();
  };

  /** Lo que no se puede hacer desde aquí con una tarea de una nota: se avisa que se cambia en la nota. */
  const avisarQueEsDeUnaNota = () => avisar(textos.tareaDeUnaNota);

  const completarOReabrir = async (indice: number) => {
    const deLaNota = deUnaNota(indice);
    if (deLaNota) return alternarCasilla(deLaNota);
    const estabaHecha = tareas[indice]?.hecha;
    let siguiente: string | null = null;
    const seHizo = await cambiar((actuales) => {
      const { tareas: nuevas, indiceDeLaSiguiente } = alternarHecha(actuales, indice, hoy);
      siguiente = indiceDeLaSiguiente !== null ? nuevas[indiceDeLaSiguiente].vence : null;
      return nuevas;
    });
    if (seHizo) avisar(estabaHecha ? textos.reabierta : siguiente ? textos.completadaConSiguiente(siguiente) : textos.completada);
  };

  const cambiarUnaTarea = (indice: number, cambio: (tarea: Tarea) => Tarea, siSalioBien?: string) =>
    cambiar((actuales) => actuales.map((tarea, i) => (i === indice ? cambio(tarea) : tarea)), siSalioBien);

  const deshacer = async () => {
    if (!lista.sePuedeDeshacer) return avisar(textos.nadaQueDeshacer);
    resultado(await lista.deshacer(), textos.deshecho);
  };

  const pedirArchivarLasHechas = () =>
    setVentanita({
      clase: "confirmar",
      titulo: textos.archivarTitulo,
      texto: textos.archivarTexto,
      async alConfirmar() {
        const archivadasAhora = await lista.archivarLasHechas();
        if (typeof archivadasAhora === "number") avisar(archivadasAhora ? textos.archivadas(archivadasAhora) : textos.nadaQueArchivar);
        else resultado(archivadasAhora);
      },
    });

  const borrarDelArchivo = (indice: number) =>
    setVentanita({
      clase: "confirmar",
      titulo: textos.borrarArchivadaTitulo,
      texto: soloElTexto(archivadas[indice]?.linea ?? ""),
      async alConfirmar() {
        resultado(await lista.cambiarArchivada(indice, "borrar"), textos.borradaDelArchivo);
      },
    });

  const restaurar = async (indice: number) => resultado(await lista.cambiarArchivada(indice, "restaurar"), textos.restaurada);

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      avisar(textos.copiado);
    } catch {
      avisar(textos.sinPortapapeles, true);
    }
  };

  /** `o` abre la nota enlazada; `O` (o `crear`) la crea si no tiene y la abre. */
  const abrirNota = async (indice: number, crear: boolean) => {
    const deLaNota = deUnaNota(indice);
    if (deLaNota) return props.alAbrirNota(deLaNota.casilla.ruta, deLaNota.casilla.numeroDeLinea);
    const tarea = tareasDeLaVista[indice];
    if (!tarea) return;
    let enlace = tarea.enlaceANota;
    if (!enlace) {
      if (!crear || vista === "archivo") return avisar(textos.sinNotaEnlazada);
      enlace = [props.subcarpetaDeLasNotasNuevas, nombreDeArchivoParaLaTarea(tarea)].filter(Boolean).join("/");
    }
    if (!esEnlaceDentroDeLaCamara(enlace)) return avisar(textos.notaFueraDeLaCamara, true);
    const ruta = rutaCompletaEnLaCamara(enlace, props.carpetaDeLosEnlaces);
    try {
      if (crear) await props.almacen.crearSiNoExiste(ruta, textoInicialDeLaNota(tarea, textos.datos));
      if (!tarea.enlaceANota && !(await cambiarUnaTarea(indice, (actual) => cambiarValor(actual, "note", enlace)))) return;
      props.alAbrirNota(ruta);
    } catch (error) {
      props.alFallar(error);
    }
  };

  const guardarBorrador = async (borrador: Extract<Ventanita, { clase: "borrador" }>, lineas: LineaDelBorrador[]) => {
    let indiceNuevo: number | null = null;
    const seGuardo = await cambiar((actuales) => {
      if (borrador.indice === null) {
        const agregada = agregarFamilia(actuales, lineas, hoy);
        indiceNuevo = agregada.indice;
        return agregada.tareas;
      }
      indiceNuevo = borrador.indice;
      return reemplazarFamilia(actuales, borrador.indice, lineas, hoy);
    });
    if (seGuardo && indiceNuevo !== null) {
      // Una tarea nueva tiene que verse: se quita la búsqueda (los filtros de etiquetas se dejan).
      if (borrador.esNueva) setBusqueda("");
      elegirTarea(indiceNuevo);
    }
    return seGuardo;
  };

  // ── Abrir ventanitas ──

  const abrirBorradorNuevo = () => vista === "lista" && setVentanita({ clase: "borrador", esNueva: true, indice: null, lineas: [{ nivel: 0, texto: "" }], modo: "insertar" });
  const abrirBorradorDeEdicion = (indice: number, modo: "insertar" | "normal", herramienta?: HerramientaDelBorrador) =>
    vista === "lista" && tareas[indice] && setVentanita({ clase: "borrador", esNueva: false, indice, lineas: lineasDeLaFamilia(tareas, indice), modo, herramienta });

  /** Elige (o quita) un filtro de etiqueta y lo recuerda. */
  const cambiarFiltro = (cual: ClaseDeEtiqueta, nombre: string | null) => {
    cambiarOpciones({ [cual]: nombre } as Partial<OpcionesDeLasTareas>);
    setCursor(null);
  };

  const cambiarVista = (nueva: "lista" | "archivo") => {
    setVista(nueva);
    setCursor(null);
    setModoVisual(false);
    setElegidasEnVisual(new Set());
  };

  const alternarModoVisual = () => {
    if (vista !== "lista") return;
    setModoVisual(!modoVisual);
    setElegidasEnVisual(new Set());
  };

  const alternarElegidaEnVisual = (indice: number) =>
    setElegidasEnVisual((actuales) => {
      const nuevas = new Set(actuales);
      if (!nuevas.delete(indice)) nuevas.add(indice);
      return nuevas;
    });

  /** Completa las elegidas: las de `todo.txt` de una vez, y las de las notas, una por una en su nota. */
  const completarLasElegidas = async () => {
    if (!elegidasEnVisual.size) return;
    const delTodo = [...elegidasEnVisual].filter((indice) => !deUnaNota(indice));
    const deLasNotas = [...elegidasEnVisual].map(deUnaNota).filter((deLaNota): deLaNota is TareaDeUnaNota => deLaNota !== null && !deLaNota.casilla.hecha);
    if (delTodo.length && !(await cambiar((actuales) => completarVarias(actuales, delTodo, hoy), textos.completada))) return;
    for (const deLaNota of deLasNotas) await alternarCasilla(deLaNota);
    setElegidasEnVisual(new Set());
  };

  /** Borra las elegidas de `todo.txt` (las de las notas se borran en la nota). */
  const borrarLasElegidas = () => {
    if ([...elegidasEnVisual].some((indice) => deUnaNota(indice))) return avisarQueEsDeUnaNota();
    if (!elegidasEnVisual.size) return;
    setVentanita({
      clase: "confirmar",
      titulo: textos.borrarElegidasTitulo(elegidasEnVisual.size),
      texto: textos.borrarElegidasTexto,
      async alConfirmar() {
        if (await cambiar((actuales) => borrarVarias(actuales, [...elegidasEnVisual]), textos.borrada)) setElegidasEnVisual(new Set());
      },
    });
  };

  const siguienteOrden = () => cambiarOpciones({ orden: ORDENES[(ORDENES.indexOf(opciones.orden) + 1) % ORDENES.length] });

  /** Todas las acciones con nombre y tecla: para la paleta de comandos. */
  const comandos = (): ComandoDeLaPaleta[] => {
    const conTarea = (hacer: (indice: number) => void) => () => indiceElegido !== null && hacer(indiceElegido);
    const deLaLista: ComandoDeLaPaleta[] = vista === "lista" ? [
      { nombre: textos.nuevaTarea, tecla: "n", hacer: abrirBorradorNuevo },
      { nombre: textos.editar, tecla: "e", hacer: conTarea((indice) => abrirBorradorDeEdicion(indice, "normal")) },
      { nombre: `${textos.completar} / ${textos.reabrir}`, tecla: "x", hacer: conTarea((indice) => void completarOReabrir(indice)) },
      { nombre: textos.borrar, tecla: "dd", hacer: conTarea((indice) => void cambiar((actuales) => borrarVarias(actuales, [indice]), textos.borrada)) },
      { nombre: textos.reprogramar, tecla: "r", hacer: conTarea((indice) => setVentanita({ clase: "fecha", indice, clave: "due" })) },
      { nombre: textos.prioridadBoton, tecla: "p", hacer: conTarea((indice) => setVentanita({ clase: "prioridad", indice })) },
      { nombre: textos.recurrenciaBoton, tecla: "", hacer: conTarea((indice) => setVentanita({ clase: "recurrencia", indice })) },
      { nombre: textos.umbralBoton, tecla: "", hacer: conTarea((indice) => setVentanita({ clase: "fecha", indice, clave: "t" })) },
      { nombre: textos.proyectoBoton, tecla: "+", hacer: conTarea((indice) => setVentanita({ clase: "etiqueta", indice, cual: "proyecto" })) },
      { nombre: textos.contextoBoton, tecla: "c", hacer: conTarea((indice) => setVentanita({ clase: "etiqueta", indice, cual: "contexto" })) },
      { nombre: textos.personaBoton, tecla: "m", hacer: conTarea((indice) => setVentanita({ clase: "etiqueta", indice, cual: "persona" })) },
      { nombre: textos.meter, tecla: ">", hacer: conTarea((indice) => void cambiar((actuales) => moverSangria(actuales, indice, 1))) },
      { nombre: textos.sacar, tecla: "<", hacer: conTarea((indice) => void cambiar((actuales) => moverSangria(actuales, indice, -1))) },
      { nombre: textos.deshacer, tecla: "u", hacer: () => void deshacer() },
      { nombre: textos.elegirVarias, tecla: "v", hacer: alternarModoVisual },
      { nombre: textos.archivarHechas, tecla: "A", hacer: pedirArchivarLasHechas },
      { nombre: `${textos.orden}: ${textos.ordenes[ORDENES[(ORDENES.indexOf(opciones.orden) + 1) % ORDENES.length]]}`, tecla: "S", hacer: siguienteOrden },
    ] : [];
    return [
      ...deLaLista,
      { nombre: textos.copiarLinea, tecla: "yy", hacer: conTarea((indice) => void copiar(tareasDeLaVista[indice].linea)) },
      { nombre: textos.copiarTexto, tecla: "yb", hacer: conTarea((indice) => void copiar(soloElTexto(tareasDeLaVista[indice].linea))) },
      { nombre: textos.abrirNota, tecla: "o", hacer: conTarea((indice) => void abrirNota(indice, false)) },
      { nombre: textos.crearNota, tecla: "O", hacer: conTarea((indice) => void abrirNota(indice, true)) },
      { nombre: textos.buscar.replace("…", ""), tecla: "/", hacer: () => campoDeBusqueda.current?.focus() },
      { nombre: textos.selectores.proyecto, tecla: "fp", hacer: () => setVentanita({ clase: "selector", cual: "proyecto", antes: opciones.proyecto }) },
      { nombre: textos.selectores.contexto, tecla: "fc", hacer: () => setVentanita({ clase: "selector", cual: "contexto", antes: opciones.contexto }) },
      { nombre: textos.selectores.persona, tecla: "fm", hacer: () => setVentanita({ clase: "selector", cual: "persona", antes: opciones.persona }) },
      { nombre: textos.selectores.busqueda, tecla: "ff", hacer: () => setVentanita({ clase: "selector", cual: "busqueda", antes: busqueda }) },
      { nombre: textos.guardarBusqueda, tecla: "fs", hacer: () => busqueda.trim() && setVentanita({ clase: "guardar_busqueda" }) },
      { nombre: vista === "lista" ? textos.vistas.archivo : textos.vistas.lista, tecla: "a", hacer: () => cambiarVista(vista === "lista" ? "archivo" : "lista") },
      { nombre: textos.mostrarHechas, tecla: "H", hacer: () => cambiarOpciones({ mostrar_hechas: !opciones.mostrar_hechas }) },
      { nombre: textos.mostrarFuturas, tecla: "F", hacer: () => cambiarOpciones({ mostrar_futuras: !opciones.mostrar_futuras }) },
      { nombre: textos.panelDeFiltros, tecla: "[", hacer: () => cambiarOpciones({ panel_de_filtros: !opciones.panel_de_filtros }) },
      { nombre: textos.panelDeDetalles, tecla: "]", hacer: () => cambiarOpciones({ panel_de_detalles: !opciones.panel_de_detalles }) },
      { nombre: textos.densidad, tecla: "D", hacer: () => cambiarOpciones({ densidad: DENSIDADES[(DENSIDADES.indexOf(opciones.densidad) + 1) % DENSIDADES.length] }) },
      { nombre: textos.numerosDeLinea, tecla: "L", hacer: () => cambiarOpciones({ numeros_de_linea: !opciones.numeros_de_linea }) },
      { nombre: textos.opcionesTitulo, tecla: ",", hacer: () => setVentanita({ clase: "opciones" }) },
      { nombre: textos.ayuda, tecla: "?", hacer: () => setVentanita({ clase: "ayuda" }) },
      { nombre: textos.volverALasNotas, tecla: "q", hacer: props.alCerrar },
    ];
  };

  // ── El teclado ──

  /** Atiende una tecla de la lista; devuelve si era un atajo. */
  const atenderTecla = (evento: KeyboardEvent): boolean => {
    const tecla = evento.key;
    const guia = teclaGuia;
    if (guia) {
      setTeclaGuia(null);
      clearTimeout(temporizadorDeLaGuia.current);
    }
    const indice = indiceElegido;
    const enLaLista = vista === "lista";
    const mitadDePagina = Math.max(1, Math.floor((cuerpoDeLaLista.current?.clientHeight ?? 400) / 2 / 30));

    if (guia === "g" && tecla === "g") return elegirPosicion(0), true;
    if (guia === "d" && tecla === "d") {
      if (indice === null) return true;
      if (!enLaLista) borrarDelArchivo(indice);
      else if (modoVisual) borrarLasElegidas();
      else if (deUnaNota(indice)) avisarQueEsDeUnaNota();
      else void cambiar((actuales) => borrarVarias(actuales, [indice]), textos.borrada);
      return true;
    }
    if (guia === "y" && (tecla === "y" || tecla === "b")) {
      if (indice !== null) void copiar(tecla === "y" ? tareasDeLaVista[indice].linea : soloElTexto(tareasDeLaVista[indice].linea));
      return true;
    }
    if (guia === "f") {
      if (tecla === "p" || tecla === "c" || tecla === "m") {
        const cual: ClaseDeEtiqueta = tecla === "p" ? "proyecto" : tecla === "c" ? "contexto" : "persona";
        setVentanita({ clase: "selector", cual, antes: opciones[cual] });
      } else if (tecla === "f") setVentanita({ clase: "selector", cual: "busqueda", antes: busqueda });
      else if (tecla === "s" && busqueda.trim()) setVentanita({ clase: "guardar_busqueda" });
      return true;
    }

    if (evento.ctrlKey) {
      if (tecla === "d") elegirPosicion(posicionElegida + mitadDePagina);
      else if (tecla === "u") elegirPosicion(posicionElegida - mitadDePagina);
      else if (tecla === "p") setVentanita({ clase: "paleta" });
      else return false;
      return true;
    }

    const empezarGuia = (nueva: TeclaGuia) => {
      setTeclaGuia(nueva);
      clearTimeout(temporizadorDeLaGuia.current);
      temporizadorDeLaGuia.current = setTimeout(() => setTeclaGuia(null), ESPERA_DE_LA_SEGUNDA_TECLA);
    };

    switch (tecla) {
      case "j": case "ArrowDown": elegirPosicion(posicionElegida + 1); break;
      case "k": case "ArrowUp": elegirPosicion(posicionElegida - 1); break;
      case "G": elegirPosicion(filas.length - 1); break;
      case "g": case "d": case "y": case "f": empezarGuia(tecla); break;
      case "/": campoDeBusqueda.current?.focus(); break;
      case ":": setVentanita({ clase: "paleta" }); break;
      case "?": setVentanita({ clase: "ayuda" }); break;
      case ",": setVentanita({ clase: "opciones" }); break;
      case "a": cambiarVista(enLaLista ? "archivo" : "lista"); break;
      case "l": cambiarVista("lista"); break;
      case "S": if (enLaLista) siguienteOrden(); break;
      case "H": cambiarOpciones({ mostrar_hechas: !opciones.mostrar_hechas }); break;
      case "F": cambiarOpciones({ mostrar_futuras: !opciones.mostrar_futuras }); break;
      case "[": cambiarOpciones({ panel_de_filtros: !opciones.panel_de_filtros }); break;
      case "]": cambiarOpciones({ panel_de_detalles: !opciones.panel_de_detalles }); break;
      case "D": cambiarOpciones({ densidad: DENSIDADES[(DENSIDADES.indexOf(opciones.densidad) + 1) % DENSIDADES.length] }); break;
      case "L": cambiarOpciones({ numeros_de_linea: !opciones.numeros_de_linea }); break;
      case "q": props.alCerrar(); break;
      case "Escape":
        if (modoVisual) alternarModoVisual();
        else if (mensaje) setMensaje(null);
        else return false;
        break;
      case "n": abrirBorradorNuevo(); break;
      case "u": if (enLaLista) void deshacer(); break;
      case "A": if (enLaLista) pedirArchivarLasHechas(); break;
      case "v": alternarModoVisual(); break;
      default: {
        if (indice === null) return false;
        if (!enLaLista) {
          if (tecla === "x") void restaurar(indice);
          else if (tecla === "o") void abrirNota(indice, false);
          else return false;
          break;
        }
        // Una tarea de una nota: se marca, se elige o se abre en su línea; lo demás se cambia en la nota.
        if (deUnaNota(indice)) {
          if (tecla === " " && modoVisual) alternarElegidaEnVisual(indice);
          else if (tecla === "x") modoVisual ? void completarLasElegidas() : void completarOReabrir(indice);
          else if (["e", "i", "o", "O"].includes(tecla)) void abrirNota(indice, false);
          else if (["r", "p", "+", "c", "m", ">", "<"].includes(tecla)) avisarQueEsDeUnaNota();
          else return false;
          break;
        }
        const tarea = tareas[indice];
        if (tecla === " " && modoVisual) alternarElegidaEnVisual(indice);
        else if (tecla === "x") modoVisual ? void completarLasElegidas() : void completarOReabrir(indice);
        else if (tecla === "e" || tecla === "i") abrirBorradorDeEdicion(indice, tecla === "e" ? "normal" : "insertar");
        else if (tecla === "r") setVentanita({ clase: "fecha", indice, clave: "due" });
        else if (tecla === "p") {
          const nueva = prioridadSiguiente(tarea.prioridad);
          void cambiarUnaTarea(indice, (actual) => ponerPrioridad(actual, nueva), textos.prioridadCambiada(nueva));
        } else if (tecla === "+") setVentanita({ clase: "etiqueta", indice, cual: "proyecto" });
        else if (tecla === "c") setVentanita({ clase: "etiqueta", indice, cual: "contexto" });
        else if (tecla === "m") setVentanita({ clase: "etiqueta", indice, cual: "persona" });
        else if (tecla === ">") void cambiar((actuales) => moverSangria(actuales, indice, 1));
        else if (tecla === "<") void cambiar((actuales) => moverSangria(actuales, indice, -1));
        else if (tecla === "o" || tecla === "O") void abrirNota(indice, tecla === "O");
        else return false;
      }
    }
    return true;
  };

  // Un solo escucha en la ventana, que siempre usa la versión vigente de `atenderTecla`.
  const atenderTeclaVigente = useRef(atenderTecla);
  atenderTeclaVigente.current = atenderTecla;
  useEffect(() => {
    const alPresionarTecla = (evento: KeyboardEvent) => {
      if (evento.defaultPrevented || evento.isComposing || evento.metaKey || evento.altKey) return;
      const destino = evento.target instanceof Element ? evento.target : null;
      if (destino?.closest("input, textarea, select, [contenteditable]") || document.querySelector(".modal-fondo")) return;
      if (atenderTeclaVigente.current(evento)) evento.preventDefault();
    };
    window.addEventListener("keydown", alPresionarTecla);
    return () => window.removeEventListener("keydown", alPresionarTecla);
  }, []);

  // ── Dibujar ──

  const modoVisible = teclaGuia ? `${teclaGuia}…` : modoVisual ? textos.modos.visual : vista === "archivo" ? textos.modos.archivo : textos.modos.lista;
  const pistas = modoVisual ? textos.pistasVisual : vista === "archivo" ? textos.pistasDelArchivo : textos.pistasDeLaLista;
  const abiertas = todas.filter((tarea) => !tarea.hecha).length;
  const { alCambiarCuantasAbiertas } = props;
  useEffect(() => {
    if (lista.tareas !== null) alCambiarCuantasAbiertas?.(abiertas);
  }, [abiertas, lista.tareas !== null, alCambiarCuantasAbiertas]);
  const hayFiltros = Boolean(opciones.proyecto || opciones.contexto || opciones.persona || busqueda.trim());
  const cargando = lista.tareas === null;

  /** Un botón de icono de la barra de arriba, con su globo. */
  const botonDeIcono = (icono: string, nombre: string, alTocar: () => void, opcionesDelBoton: { activo?: boolean; deshabilitado?: boolean; tecla?: string } = {}) => (
    <button
      type="button"
      className={`tareas-icono${opcionesDelBoton.activo ? " activo" : ""}`}
      title={opcionesDelBoton.tecla ? `${nombre} (${opcionesDelBoton.tecla})` : nombre}
      aria-label={nombre}
      aria-pressed={opcionesDelBoton.activo}
      disabled={opcionesDelBoton.deshabilitado}
      onClick={alTocar}
    >
      <Icono nombreDelIcono={icono} tamanoEnPixeles={15} />
    </button>
  );

  return (
    <section className={`tareas densidad-${opciones.densidad}`} aria-label={textos.titulo}>
      <header className="tareas-cabecera">
        <div className="tareas-titulo">
          <h1>{textos.titulo}</h1>
          <span title={lista.rutaDeLasTareas}>{props.nombreDelLugar} · {props.carpetaDeLasTareas.split(/[\\/]/).pop()}/todo.txt</span>
        </div>
        <div className="tareas-vistas" role="tablist">
          {(["lista", "archivo"] as const).map((cual) => (
            <button key={cual} type="button" role="tab" aria-selected={vista === cual} className={`tareas-vista${vista === cual ? " elegida" : ""}`} onClick={() => cambiarVista(cual)}>
              {textos.vistas[cual]}
              <span className="tareas-cuenta">{cual === "lista" ? abiertas : archivadas.length}</span>
            </button>
          ))}
        </div>
        <label className="tareas-buscador">
          <Icono nombreDelIcono="search" tamanoEnPixeles={14} />
          <input
            ref={campoDeBusqueda}
            type="search"
            value={busqueda}
            placeholder={textos.buscar}
            aria-label={textos.buscar}
            onChange={(evento) => {
              setBusqueda(evento.target.value);
              setCursor(null);
            }}
            onKeyDown={(evento) => {
              if (evento.key === "Enter" || evento.key === "Escape" || evento.key === "ArrowDown") {
                evento.preventDefault();
                evento.currentTarget.blur();
              }
            }}
          />
        </label>
        {vista === "lista" && (
          <button
            type="button"
            className="tareas-orden"
            title={`${textos.orden} (S)`}
            onMouseDown={(evento) => evento.stopPropagation()}
            onClick={(evento) => {
              if (menuDelOrden) return setMenuDelOrden(null);
              const rectangulo = evento.currentTarget.getBoundingClientRect();
              setMenuDelOrden({ x: rectangulo.left, y: rectangulo.bottom + 6 });
            }}
          >
            <Icono nombreDelIcono="arrow-up-down" tamanoEnPixeles={13} />
            {textos.ordenes[opciones.orden]}
          </button>
        )}
        <div className="tareas-iconos">
          {vista === "lista" && botonDeIcono("rotate-ccw", textos.deshacer, () => void deshacer(), { deshabilitado: !lista.sePuedeDeshacer, tecla: "u" })}
          {vista === "lista" && botonDeIcono("list-checks", textos.elegirVarias, alternarModoVisual, { activo: modoVisual, tecla: "v" })}
          {vista === "lista" && botonDeIcono("archive", textos.archivarHechas, pedirArchivarLasHechas, { deshabilitado: !tareas.some((tarea) => tarea.hecha), tecla: "A" })}
          {botonDeIcono("eye", textos.mostrarHechas, () => cambiarOpciones({ mostrar_hechas: !opciones.mostrar_hechas }), { activo: opciones.mostrar_hechas, tecla: "H" })}
          {botonDeIcono("panel-left", textos.panelDeFiltros, () => cambiarOpciones({ panel_de_filtros: !opciones.panel_de_filtros }), { activo: opciones.panel_de_filtros, tecla: "[" })}
          {botonDeIcono("panel-right", textos.panelDeDetalles, () => cambiarOpciones({ panel_de_detalles: !opciones.panel_de_detalles }), { activo: opciones.panel_de_detalles, tecla: "]" })}
          {botonDeIcono("sliders-horizontal", textos.opciones, () => setVentanita({ clase: "opciones" }), { tecla: "," })}
          {botonDeIcono("command", textos.paleta, () => setVentanita({ clase: "paleta" }), { tecla: ":" })}
          {botonDeIcono("circle-help", textos.ayuda, () => setVentanita({ clase: "ayuda" }), { tecla: "?" })}
        </div>
        {vista === "lista" && (
          <button type="button" className="tareas-nueva" title={`${textos.nuevaTarea} (n)`} onClick={abrirBorradorNuevo}>
            <Icono nombreDelIcono="plus" tamanoEnPixeles={14} />
            {textos.nuevaTarea}
          </button>
        )}
        {botonDeIcono("x", textos.volverALasNotas, props.alCerrar, { tecla: "q" })}
      </header>

      {modoVisual && (
        <div className="tareas-barra-visual" role="status">
          <span>{elegidasEnVisual.size ? textos.elegidas(elegidasEnVisual.size) : textos.clicParaElegir}</span>
          <button type="button" className="tareas-chip" disabled={!elegidasEnVisual.size} onClick={() => void completarLasElegidas()}>{textos.completarElegidas}</button>
          <button type="button" className="tareas-chip" disabled={!elegidasEnVisual.size} onClick={borrarLasElegidas}>{textos.borrarElegidas}</button>
          <button type="button" className="tareas-chip" disabled={!elegidasEnVisual.size} onClick={() => setElegidasEnVisual(new Set())}>{textos.limpiarSeleccion}</button>
        </div>
      )}

      <div className={`tareas-cuerpo${opciones.panel_de_filtros ? "" : " sin-filtros"}${opciones.panel_de_detalles ? "" : " sin-detalles"}`}>
        {opciones.panel_de_filtros && (
          <HuecoCavado forma="sala" irregularidad={0.45} className="tareas-panel tareas-filtros" aria-label={textos.filtros}>
            <div className="tareas-panel-cabecera">
              <h2>{textos.filtros}</h2>
              <button
                type="button"
                className="tareas-enlace"
                disabled={!hayFiltros}
                onClick={() => {
                  cambiarOpciones({ proyecto: null, contexto: null, persona: null });
                  setBusqueda("");
                  setCursor(null);
                }}
              >
                {textos.limpiar}
              </button>
            </div>
            <div className="tareas-panel-cuerpo">
              {(["proyecto", "contexto", "persona"] as ClaseDeEtiqueta[]).map((clase) => {
                const signo = clase === "proyecto" ? "+" : clase === "contexto" ? "@" : "::";
                const existentes = etiquetasExistentes[clase];
                const elegida = opciones[clase];
                return (
                  <section key={clase} className="tareas-filtro">
                    <h3>{textos.clases[clase]}</h3>
                    {existentes.length ? (
                      <ul>
                        {existentes.map(([nombre, cuenta]) => (
                          <li key={nombre}>
                            <button
                              type="button"
                              className={`tareas-filtro-opcion${elegida === nombre ? " elegida" : ""}`}
                              aria-pressed={elegida === nombre}
                              onClick={() => cambiarFiltro(clase, elegida === nombre ? null : nombre)}
                            >
                              <span className={`etiqueta-${clase}`}>{signo}{nombre}</span>
                              <span className="tareas-opcion-cuenta">{cuenta}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="tareas-ayuda">{textos.sinEtiquetas[clase]}</p>
                    )}
                    {elegida && !existentes.some(([nombre]) => nombre === elegida) && (
                      <button type="button" className="tareas-enlace" onClick={() => cambiarFiltro(clase, null)}>{textos.quitarFiltro(`${signo}${elegida}`)}</button>
                    )}
                  </section>
                );
              })}
              <section className="tareas-filtro">
                <h3>{textos.busquedasGuardadas}</h3>
                {opciones.busquedas_guardadas.length > 0 && (
                  <ul>
                    {opciones.busquedas_guardadas.map(([nombre, consulta]) => (
                      <li key={nombre}>
                        <button
                          type="button"
                          className={`tareas-filtro-opcion${busqueda.trim() === consulta ? " elegida" : ""}`}
                          onClick={() => {
                            setBusqueda(busqueda.trim() === consulta ? "" : consulta);
                            setCursor(null);
                          }}
                          onContextMenu={(evento) => {
                            evento.preventDefault();
                            cambiarOpciones({ busquedas_guardadas: opciones.busquedas_guardadas.filter(([otro]) => otro !== nombre) });
                          }}
                        >
                          <span>{nombre}</span>
                          <span className="tareas-opcion-cuenta">{cuentaDeLaBusqueda(tareas, consulta)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="tareas-enlace" disabled={!busqueda.trim()} onClick={() => setVentanita({ clase: "guardar_busqueda" })}>{textos.guardarBusqueda}</button>
              </section>
            </div>
          </HuecoCavado>
        )}

        <HuecoCavado forma="sala" irregularidad={0.45} className="tareas-panel tareas-lista">
          <div className="tareas-panel-cabecera">
            <h2>{vista === "archivo" ? textos.vistas.archivo : textos.vistas.lista}</h2>
            <span className="tareas-cuenta">{filas.length} / {tareasDeLaVista.length}</span>
          </div>
          <div className="tareas-panel-cuerpo" ref={cuerpoDeLaLista}>
            {!filas.length && (
              <p className="tareas-vacia">
                {cargando ? textos.cargando : tareasDeLaVista.length ? textos.sinCoincidencias : vista === "archivo" ? textos.archivoVacio : textos.listaVacia}
              </p>
            )}
            <ul className="tareas-filas">
              {filas.map((fila, posicion) => {
                const tarea = tareasDeLaVista[fila.indice];
                if (!tarea) return null;
                const grupoAnterior = posicion > 0 ? filas[posicion - 1].grupo : null;
                const empiezaGrupo = fila.grupo && (!grupoAnterior || grupoAnterior.cual !== fila.grupo.cual);
                return (
                  <FilaConGrupo
                    key={`${fila.indice}-${posicion}`}
                    grupo={empiezaGrupo && fila.grupo
                      ? fila.grupo.clase === "vencimiento" ? textos.gruposDeVencimiento[fila.grupo.cual] : fila.grupo.cual ? `+${fila.grupo.cual}` : textos.sinProyecto
                      : null}
                  >
                    <FilaDeTarea
                      tarea={tarea}
                      posicion={posicion}
                      numeroDeLinea={opciones.numeros_de_linea && !deUnaNota(fila.indice) ? fila.indice + 1 : null}
                      nombreDeLaNota={deUnaNota(fila.indice) ? nombreDeLaNotaDeLaCasilla(deUnaNota(fila.indice)!.casilla) : null}
                      estaElegida={posicion === posicionElegida}
                      estaEnLaSeleccion={modoVisual && elegidasEnVisual.has(fila.indice)}
                      conCasilla={vista === "lista"}
                      hoy={hoy}
                      busqueda={busqueda.trim()}
                      alElegir={() => {
                        setCursor({ indice: fila.indice, posicion });
                        if (modoVisual) alternarElegidaEnVisual(fila.indice);
                      }}
                      alEditar={() => (deUnaNota(fila.indice) ? void abrirNota(fila.indice, false) : abrirBorradorDeEdicion(fila.indice, "insertar"))}
                      alCompletar={() => void completarOReabrir(fila.indice)}
                    />
                  </FilaConGrupo>
                );
              })}
            </ul>
          </div>
        </HuecoCavado>

        {opciones.panel_de_detalles && (
          <HuecoCavado forma="sala" irregularidad={0.45} className="tareas-panel tareas-detalles" aria-label={textos.detalles}>
            <div className="tareas-panel-cabecera">
              <h2>{textos.detalles}</h2>
            </div>
            <div className="tareas-panel-cuerpo">
              {tareaElegida && indiceElegido !== null ? (
                <DetallesDeLaTarea
                  tarea={tareaElegida}
                  hoy={hoy}
                  esDelArchivo={vista === "archivo"}
                  deUnaNota={deUnaNota(indiceElegido) ? { nombre: nombreDeLaNotaDeLaCasilla(deUnaNota(indiceElegido)!.casilla), linea: deUnaNota(indiceElegido)!.casilla.numeroDeLinea + 1 } : null}
                  sePuedeMeter={vista === "lista" && indiceElegido < tareas.length && sePuedeMeterDentro(tareas, indiceElegido)}
                  acciones={{
                    editar: () => abrirBorradorDeEdicion(indiceElegido, "insertar"),
                    nota: () => void abrirNota(indiceElegido, !tareaElegida.enlaceANota),
                    completar: () => void completarOReabrir(indiceElegido),
                    reprogramar: () => setVentanita({ clase: "fecha", indice: indiceElegido, clave: "due" }),
                    prioridad: () => setVentanita({ clase: "prioridad", indice: indiceElegido }),
                    recurrencia: () => setVentanita({ clase: "recurrencia", indice: indiceElegido }),
                    umbral: () => setVentanita({ clase: "fecha", indice: indiceElegido, clave: "t" }),
                    etiqueta: (cual) => setVentanita({ clase: "etiqueta", indice: indiceElegido, cual }),
                    meter: () => void cambiar((actuales) => moverSangria(actuales, indiceElegido, 1)),
                    sacar: () => void cambiar((actuales) => moverSangria(actuales, indiceElegido, -1)),
                    borrar: () => void cambiar((actuales) => borrarVarias(actuales, [indiceElegido]), textos.borrada),
                    copiarTexto: () => void copiar(soloElTexto(tareaElegida.linea)),
                    copiarLinea: () => void copiar(tareaElegida.linea),
                    restaurar: () => void restaurar(indiceElegido),
                    borrarParaSiempre: () => borrarDelArchivo(indiceElegido),
                  }}
                />
              ) : (
                <p className="tareas-ayuda">{textos.sinTarea}</p>
              )}
            </div>
          </HuecoCavado>
        )}
      </div>

      <footer className="tareas-pie">
        <span className={`tareas-modo${modoVisual ? " visual" : ""}${teclaGuia ? " guia" : ""}`}>{modoVisible}</span>
        <span className="tareas-pistas">
          {pistas.map(([tecla, queHace]) => (
            <span key={tecla}><kbd>{tecla}</kbd> {queHace}</span>
          ))}
        </span>
        <span className={`tareas-mensaje${mensaje?.esError ? " error" : ""}`} role="status">{mensaje?.texto}</span>
        <span className="tareas-hoy">{hoy}</span>
      </footer>

      {menuDelOrden && (
        <MenuContextual
          x={menuDelOrden.x}
          y={menuDelOrden.y}
          alCerrar={() => setMenuDelOrden(null)}
          opciones={ORDENES.map((orden) => ({ texto: textos.ordenes[orden], estaMarcada: orden === opciones.orden, alElegir: () => cambiarOpciones({ orden }) }))}
        />
      )}

      {ventanita?.clase === "borrador" && (
        <BorradorDeTarea
          esNueva={ventanita.esNueva}
          lineasIniciales={ventanita.lineas}
          modoInicial={ventanita.modo}
          herramientaInicial={ventanita.herramienta}
          hoy={hoy}
          etiquetasExistentes={etiquetasExistentes}
          diasConTareas={diasConTareas}
          alGuardar={(lineas) => guardarBorrador(ventanita, lineas)}
          alCerrar={() => setVentanita(null)}
        />
      )}
      {ventanita?.clase === "fecha" && tareas[ventanita.indice] && (
        <ElegirFecha
          titulo={textos.fecha.titulos[ventanita.clave]}
          valorInicial={ventanita.clave === "due" ? tareas[ventanita.indice].vence : tareas[ventanita.indice].umbral}
          hoy={hoy}
          aceptaRelativo={ventanita.clave === "t"}
          diasConTareas={diasConTareas}
          alElegir={(valor) => {
            void cambiarUnaTarea(ventanita.indice, (tarea) => cambiarValor(tarea, ventanita.clave, valor));
            setVentanita(null);
          }}
          alCerrar={() => setVentanita(null)}
        />
      )}
      {ventanita?.clase === "recurrencia" && tareas[ventanita.indice] && (
        <ElegirRecurrencia
          valorInicial={tareas[ventanita.indice].recurrencia}
          alElegir={(valor) => {
            void cambiarUnaTarea(ventanita.indice, (tarea) => cambiarValor(tarea, "rec", valor));
            setVentanita(null);
          }}
          alCerrar={() => setVentanita(null)}
        />
      )}
      {ventanita?.clase === "prioridad" && tareas[ventanita.indice] && (
        <ElegirPrioridad
          valorInicial={tareas[ventanita.indice].prioridad}
          alElegir={(prioridad) => {
            void cambiarUnaTarea(ventanita.indice, (tarea) => ponerPrioridad(tarea, prioridad), textos.prioridadCambiada(prioridad));
            setVentanita(null);
          }}
          alCerrar={() => setVentanita(null)}
        />
      )}
      {ventanita?.clase === "etiqueta" && tareas[ventanita.indice] && (
        <PedirEtiqueta
          clase={ventanita.cual}
          existentes={etiquetasExistentes[ventanita.cual]}
          deLaTarea={etiquetasDeLaTarea(tareas[ventanita.indice], ventanita.cual)}
          alElegir={(nombre) => {
            if (!esNombreValidoPara(ventanita.cual, nombre)) return avisar(textos.nombreInvalido, true);
            // El proyecto se agrega (como el `+` de Tuxedo); el contexto y la persona se alternan.
            const cambio = ventanita.cual === "proyecto" ? agregarEtiqueta : alternarEtiqueta;
            void cambiarUnaTarea(ventanita.indice, (tarea) => cambio(tarea, ventanita.cual, nombre));
            setVentanita(null);
          }}
          alCerrar={() => setVentanita(null)}
        />
      )}
      {ventanita?.clase === "selector" && (
        <SelectorDeFiltro
          titulo={textos.selectores[ventanita.cual]}
          ayuda={ventanita.cual === "busqueda" ? textos.ayudaDelSelectorDeBusquedas : textos.ayudaDelSelector}
          vacio={ventanita.cual === "busqueda" ? textos.sinBusquedasGuardadas : textos.sinEtiquetas[ventanita.cual]}
          opciones={ventanita.cual === "busqueda"
            ? opciones.busquedas_guardadas.map(([nombre, consulta]) => ({ valor: consulta, texto: nombre, cuenta: cuentaDeLaBusqueda(tareas, consulta) }))
            : etiquetasExistentes[ventanita.cual].map(([nombre, cuenta]) => ({
              valor: nombre,
              texto: `${ventanita.cual === "proyecto" ? "+" : ventanita.cual === "contexto" ? "@" : "::"}${nombre}`,
              cuenta,
              clase: `etiqueta-${ventanita.cual}`,
            }))}
          elegida={ventanita.cual === "busqueda" ? busqueda.trim() : opciones[ventanita.cual]}
          alMover={(valor) => {
            if (ventanita.cual === "busqueda") setBusqueda(valor);
            else cambiarFiltro(ventanita.cual, valor);
            setCursor(null);
          }}
          alDejar={() => setVentanita(null)}
          alQuitar={() => {
            if (ventanita.cual === "busqueda") setBusqueda(ventanita.antes ?? "");
            else cambiarFiltro(ventanita.cual, null);
            setVentanita(null);
          }}
        />
      )}
      {ventanita?.clase === "guardar_busqueda" && (
        <PedirTexto
          titulo={textos.guardarBusquedaTitulo}
          etiqueta={textos.nombreDeLaBusqueda}
          alAceptar={(nombre) => {
            cambiarOpciones({ busquedas_guardadas: [...opciones.busquedas_guardadas.filter(([otro]) => otro !== nombre), [nombre, busqueda.trim()]] });
            setVentanita(null);
          }}
          alCerrar={() => setVentanita(null)}
        />
      )}
      {ventanita?.clase === "confirmar" && (
        <Confirmar
          titulo={ventanita.titulo}
          texto={ventanita.texto}
          alConfirmar={() => {
            setVentanita(null);
            ventanita.alConfirmar();
          }}
          alCerrar={() => setVentanita(null)}
        />
      )}
      {ventanita?.clase === "paleta" && <PaletaDeComandos comandos={comandos()} alCerrar={() => setVentanita(null)} />}
      {ventanita?.clase === "ayuda" && <AyudaDeTareas alCerrar={() => setVentanita(null)} />}
      {ventanita?.clase === "opciones" && <OpcionesDeLaLista opciones={opciones} cambiar={cambiarOpciones} alCerrar={() => setVentanita(null)} />}
    </section>
  );
}

/** Una fila con el título de su grupo arriba, si empieza uno. */
function FilaConGrupo({ grupo, children }: { grupo: string | null; children: ReactNode }) {
  return (
    <>
      {grupo && <li className="tareas-grupo">{grupo}</li>}
      {children}
    </>
  );
}

/** El texto con las letras que coinciden con la búsqueda resaltadas. */
function TextoResaltado({ texto, busqueda }: { texto: string; busqueda: string }) {
  const posiciones = busqueda ? coincideEnOrden(texto, busqueda) : null;
  if (!posiciones) return <>{texto}</>;
  const marcadas = new Set(posiciones);
  return <>{[...texto].map((letra, i) => (marcadas.has(i) ? <mark key={i}>{letra}</mark> : letra))}</>;
}

/**
 * Una fila de la lista: casilla, prioridad, texto y sus etiquetas, el vencimiento y marcas de
 * recurrencia, nota y umbral; las de una nota llevan al final el nombre de la nota.
 */
function FilaDeTarea(props: {
  tarea: Tarea;
  posicion: number;
  numeroDeLinea: number | null;
  /** Si es una tarea de una nota, el nombre de la nota (se muestra al final de la fila). */
  nombreDeLaNota: string | null;
  estaElegida: boolean;
  estaEnLaSeleccion: boolean;
  conCasilla: boolean;
  hoy: string;
  busqueda: string;
  alElegir(): void;
  alEditar(): void;
  alCompletar(): void;
}) {
  const textos = useTextos().tareas;
  const { tarea } = props;
  const texto = soloElTexto(tarea.linea) || cuerpoSinPrefijos(tarea.linea);
  const diasParaVencer = tarea.vence ? diasEntre(props.hoy, tarea.vence) : null;
  const claseDelVencimiento = diasParaVencer === null ? "" : diasParaVencer < 0 ? " vencida" : diasParaVencer === 0 ? " hoy" : diasParaVencer <= 2 ? " pronto" : "";
  const clases = ["tareas-fila"];
  if (tarea.hecha) clases.push("hecha");
  if (props.estaElegida) clases.push("activa");
  if (props.estaEnLaSeleccion) clases.push("en-la-seleccion");
  return (
    <li className={clases.join(" ")} data-posicion={props.posicion}>
      {props.conCasilla && (
        <button
          type="button"
          role="checkbox"
          aria-checked={tarea.hecha}
          aria-label={`${tarea.hecha ? textos.reabrir : textos.completar}: ${texto}`}
          className="tareas-casilla-de-hecha"
          onClick={props.alCompletar}
        >
          {tarea.hecha && <Icono nombreDelIcono="check" tamanoEnPixeles={12} />}
        </button>
      )}
      {props.numeroDeLinea !== null && <span className="tareas-numero">{props.numeroDeLinea}</span>}
      <div className="tareas-fila-contenido" style={{ paddingLeft: Math.min(tarea.nivel, 8) * 20 }} onClick={props.alElegir} onDoubleClick={props.alEditar}>
        {tarea.nivel > 0 && <span className="tareas-flecha">↳</span>}
        {tarea.prioridad && <span className={`tareas-prioridad prioridad-${tarea.prioridad.toLowerCase()}`}>{tarea.prioridad}</span>}
        <span className="tareas-fila-texto"><TextoResaltado texto={texto} busqueda={props.busqueda} /></span>
        {tarea.proyectos.map((nombre) => <span key={`+${nombre}`} className="tareas-marca etiqueta-proyecto">+{nombre}</span>)}
        {tarea.contextos.map((nombre) => <span key={`@${nombre}`} className="tareas-marca etiqueta-contexto">@{nombre}</span>)}
        {tarea.personas.map((nombre) => <span key={`::${nombre}`} className="tareas-marca etiqueta-persona">::{nombre}</span>)}
        {tarea.vence && <span className={`tareas-marca tareas-vence${claseDelVencimiento}`} title={textos.datos.vence}>{tarea.vence}</span>}
        {tarea.recurrencia && <span className="tareas-marca tareas-simbolo" title={`${textos.datos.recurrencia}: ${tarea.recurrencia}`}><Icono nombreDelIcono="repeat" tamanoEnPixeles={12} /></span>}
        {tarea.enlaceANota && <span className="tareas-marca tareas-simbolo" title={`${textos.datos.notaEnlazada}: ${tarea.enlaceANota}`}><Icono nombreDelIcono="file-text" tamanoEnPixeles={12} /></span>}
        {esDelFuturo(tarea, props.hoy) && <span className="tareas-marca tareas-simbolo" title={`${textos.datos.visibleDesde}: ${diaDelUmbral(tarea)}`}><Icono nombreDelIcono="eye-off" tamanoEnPixeles={12} /></span>}
        {props.nombreDeLaNota && (
          <span className="tareas-marca tareas-de-una-nota" title={textos.tareaEnLaNota(props.nombreDeLaNota)}>
            <Icono nombreDelIcono="file-text" tamanoEnPixeles={12} />
            {props.nombreDeLaNota}
          </span>
        )}
      </div>
    </li>
  );
}

/** Lo que se puede hacer con la tarea elegida desde el panel de detalles. */
interface AccionesDeLosDetalles {
  editar(): void;
  nota(): void;
  completar(): void;
  reprogramar(): void;
  prioridad(): void;
  recurrencia(): void;
  umbral(): void;
  etiqueta(cual: ClaseDeEtiqueta): void;
  meter(): void;
  sacar(): void;
  borrar(): void;
  copiarTexto(): void;
  copiarLinea(): void;
  restaurar(): void;
  borrarParaSiempre(): void;
}

/** El panel de detalles: los datos de la tarea, su línea de todo.txt con colores y sus acciones. */
function DetallesDeLaTarea(props: {
  tarea: Tarea;
  hoy: string;
  esDelArchivo: boolean;
  /** Si es una tarea de una nota: el nombre de la nota y su línea (contando desde 1). */
  deUnaNota: { nombre: string; linea: number } | null;
  sePuedeMeter: boolean;
  acciones: AccionesDeLosDetalles;
}) {
  const textos = useTextos().tareas;
  const { tarea, acciones } = props;
  const diasParaVencer = tarea.vence ? diasEntre(props.hoy, tarea.vence) : null;
  const filas: [string, ReactNode, string?][] = [
    [textos.datos.prioridad, tarea.prioridad ? <span className={`tareas-prioridad prioridad-${tarea.prioridad.toLowerCase()}`}>{tarea.prioridad}</span> : "—"],
    [textos.datos.creada, tarea.fechaDeCreacion ?? "—"],
  ];
  if (tarea.vence) filas.push([textos.datos.vence, <>{tarea.vence}{diasParaVencer !== null && <small> · {textos.venceRelativo(diasParaVencer)}</small>}</>]);
  filas.push([textos.datos.proyectos, tarea.proyectos.map((nombre) => `+${nombre}`).join(" ") || "—", "etiqueta-proyecto"]);
  filas.push([textos.datos.contextos, tarea.contextos.map((nombre) => `@${nombre}`).join(" ") || "—", "etiqueta-contexto"]);
  filas.push([textos.datos.personas, tarea.personas.map((nombre) => `::${nombre}`).join(" ") || "—", "etiqueta-persona"]);
  if (tarea.notasEnLaLinea.length) filas.push([textos.datos.notas, <ul className="tareas-notas-en-la-linea">{tarea.notasEnLaLinea.map((nota, i) => <li key={i}>{nota}</li>)}</ul>]);
  if (tarea.hecha) filas.push([textos.datos.hecha, tarea.fechaDeTermino ?? "✓"]);
  if (props.deUnaNota) filas.push([textos.datos.enLaNota, `${props.deUnaNota.nombre} · ${textos.lineaNumero(props.deUnaNota.linea)}`]);
  if (tarea.enlaceANota) filas.push([textos.datos.notaEnlazada, tarea.enlaceANota]);
  if (tarea.recurrencia) filas.push([textos.datos.recurrencia, tarea.recurrencia]);
  if (tarea.umbral) filas.push([textos.datos.visibleDesde, `${tarea.umbral}${diaDelUmbral(tarea) && diaDelUmbral(tarea) !== tarea.umbral ? ` · ${diaDelUmbral(tarea)}` : ""}`]);

  const boton = (texto: string, alTocar: () => void, clase = "", deshabilitado = false) => (
    <button type="button" className={`tareas-chip ${clase}`} disabled={deshabilitado} onClick={alTocar}>{texto}</button>
  );

  return (
    <div className="tareas-detalle">
      <h3 className={tarea.hecha ? "hecha" : ""}>{soloElTexto(tarea.linea) || cuerpoSinPrefijos(tarea.linea)}</h3>
      <dl className="tareas-datos">
        {filas.map(([nombre, valor, clase]) => (
          <div key={nombre}>
            <dt>{nombre}</dt>
            <dd className={clase}>{valor}</dd>
          </div>
        ))}
      </dl>
      <h4>{textos.lineaCruda}</h4>
      <pre className="tareas-linea-cruda">
        {partesDeLaLinea(tarea.linea).map((parte, i) =>
          parte.clase === "enlace"
            ? <a key={i} href={parte.texto} target="_blank" rel="noopener noreferrer">{parte.texto}</a>
            : <span key={i} className={`parte-${parte.clase}`}>{parte.texto}</span>,
        )}
      </pre>
      <h4>{textos.acciones}</h4>
      {props.deUnaNota ? (
        <>
          <p className="tareas-ayuda">{textos.tareaDeUnaNota}</p>
          <div className="tareas-acciones">
            {boton(tarea.hecha ? textos.reabrir : textos.completar, acciones.completar, "principal")}
            {boton(textos.abrirNota, acciones.nota)}
          </div>
        </>
      ) : props.esDelArchivo ? (
        <div className="tareas-acciones">
          {boton(textos.restaurar, acciones.restaurar, "principal")}
          {tarea.enlaceANota && boton(textos.abrirNota, acciones.nota)}
          {boton(textos.borrarParaSiempre, acciones.borrarParaSiempre, "peligroso")}
        </div>
      ) : (
        <>
          <div className="tareas-acciones">
            {boton(textos.editar, acciones.editar)}
            {boton(tarea.enlaceANota ? textos.abrirNota : textos.crearNota, acciones.nota)}
            {boton(tarea.hecha ? textos.reabrir : textos.completar, acciones.completar, "principal")}
          </div>
          <div className="tareas-acciones">
            {boton(textos.reprogramar, acciones.reprogramar)}
            {boton(textos.prioridadBoton, acciones.prioridad)}
            {boton(textos.recurrenciaBoton, acciones.recurrencia)}
            {boton(textos.umbralBoton, acciones.umbral)}
            {boton(textos.proyectoBoton, () => acciones.etiqueta("proyecto"))}
            {boton(textos.contextoBoton, () => acciones.etiqueta("contexto"))}
            {boton(textos.personaBoton, () => acciones.etiqueta("persona"))}
            {boton(textos.meter, acciones.meter, "", !props.sePuedeMeter)}
            {boton(textos.sacar, acciones.sacar, "", tarea.nivel === 0)}
            {boton(textos.borrar, acciones.borrar, "peligroso")}
          </div>
        </>
      )}
      <div className="tareas-acciones">
        {boton(textos.copiarTexto, acciones.copiarTexto)}
        {boton(textos.copiarLinea, acciones.copiarLinea)}
      </div>
    </div>
  );
}
