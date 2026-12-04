// Las notas abiertas de la ventana y todo lo que les pasa: abrirlas, mostrarlas en el editor,
// guardarlas solas, cerrarlas y no pisar cambios hechos fuera de Ant.
//
// Reglas:
//   · Puede no haber ninguna nota abierta: así arranca la app (salvo que vuelva a abrir la última,
//     ver `App`) y así queda al salir de una cámara. Nunca se crea una nota de la nada.
//   · Sin pestañas (por defecto), una sola nota con archivo abierta a la vez: abrir otra guarda y
//     cierra la anterior. Solo siguen abiertas las notas nuevas (sin archivo) que ya tienen algo
//     escrito, para no perderlas. Con pestañas (`Ajustes.notas_en_pestanas`), abrir otra la suma a
//     las abiertas, junto a la visible, y cada una se cierra con su × (`cerrarNota`). Cambiar de
//     cámara guarda y cierra todas las que tienen archivo, con o sin pestañas.
//   · Guardado automático: una nota con archivo se guarda `PAUSA_ANTES_DE_GUARDAR` después de la
//     última tecla, al abrir otra, al salir de la ventana, al cerrarla y al salir de la app (Rust
//     avisa con `antes-de-salir` y espera a que la interfaz llame a `salir`). Una nota nueva se
//     guarda con Cmd+S la primera vez (pregunta dónde).
//   · Antes de guardar se relee el archivo: si cambió fuera de Ant, no se pisa (avisa; Cmd+S
//     fuerza). Al volver a la ventana, las notas cuyo archivo cambió fuera se recargan.
//   · En cada tecla no se copia el texto: el editor lo tiene. El último texto conocido (para
//     contar palabras y títulos) se pone al día tras `PAUSA_ANTES_DE_CONTAR`.

import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ControlDelEditor } from "../editor/Editor";
import { abrirOCrearNotaDelDia } from "../diario";
import { useTextos } from "../idioma";
import { extraerTitulosDeLaNota } from "../titulosDeLaNota";
import { elegirNotaConElDialogo, elegirDondeGuardarConElDialogo, guardarNotaEnElDisco, leerNotaDelDisco, nombreDelArchivo } from "../archivosDeNotas";
import { useEventoDeRust } from "../useEventoDeRust";
import { NotaAbierta, crearNotaEnBlanco, esNotaEnBlanco, idDeNotaConArchivo, notaQueSeVeAlCerrar, notasConLaQueSeAbre } from "./notaAbierta";
import { estaDentroDe } from "../arbolDeCarpetas";

/** Cuánto se espera tras la última tecla para guardar la nota sola, en milisegundos. */
const PAUSA_ANTES_DE_GUARDAR = 600;

/**
 * Cuánto se espera tras la última tecla para poner al día el texto con que se cuentan palabras y
 * se buscan títulos. Hacerlo en cada tecla recorrería la nota entera cada vez, y con una novela
 * en una sola nota escribir se volvería lento.
 */
const PAUSA_ANTES_DE_CONTAR = 250;

/** Une una carpeta y un nombre de archivo con el separador que use la carpeta. */
const unirCarpetaYNombre = (carpeta: string, nombreDelArchivo: string) =>
  `${carpeta.replace(/[\\/]+$/, "")}${carpeta.includes("\\") ? "\\" : "/"}${nombreDelArchivo}`;

interface ParametrosDeLasNotasAbiertas {
  controlDelEditor: RefObject<ControlDelEditor | null>;
  /** Cámara abierta: allí se propone guardar las notas nuevas y van las notas diarias. */
  carpetaDeLaCamaraAbierta: string | null;
  /** Vuelve a leer el árbol de la cámara (tras crear una nota). */
  releerArbolDeLaCamara(): void;
  /** Muestra en la barra de estado un error que pasó sin que el usuario hiciera nada (al guardar solo). */
  mostrarError(error: unknown): void;
  /** Si abrir una nota la suma a las abiertas (pestañas) en vez de cerrar la anterior. */
  conPestanas: boolean;
}

export function useNotasAbiertas({
  controlDelEditor,
  carpetaDeLaCamaraAbierta,
  releerArbolDeLaCamara,
  mostrarError,
  conPestanas,
}: ParametrosDeLasNotasAbiertas) {
  const textosDeLaInterfaz = useTextos();
  const [notasAbiertas, setNotasAbiertas] = useState<NotaAbierta[]>([]);
  // Nota que se ve en el editor, o `null` si no hay ninguna abierta.
  const [idNotaVisible, setIdNotaVisible] = useState<string | null>(null);

  // Copias en refs para que los callbacks, que no se vuelven a crear, lean siempre lo último.
  const notasAbiertasVigentes = useRef(notasAbiertas);
  notasAbiertasVigentes.current = notasAbiertas;
  const idNotaVisibleVigente = useRef(idNotaVisible);
  idNotaVisibleVigente.current = idNotaVisible;
  const textosVigentes = useRef(textosDeLaInterfaz);
  textosVigentes.current = textosDeLaInterfaz;
  const carpetaDeLaCamaraVigente = useRef(carpetaDeLaCamaraAbierta);
  carpetaDeLaCamaraVigente.current = carpetaDeLaCamaraAbierta;
  const conPestanasVigente = useRef(conPestanas);
  conPestanasVigente.current = conPestanas;

  // Un temporizador de guardado por nota con cambios.
  const temporizadoresDeGuardado = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Espera una escritura que ya empezó antes de guardar y cerrar la misma nota.
  const escriturasEnCurso = useRef(new Map<string, Promise<void>>());
  // Cuántos cambios lleva cada nota: al terminar de guardar, si cambió el número es que se siguió
  // escribiendo, y la nota sigue con cambios sin guardar.
  const cantidadDeCambiosPorNota = useRef(new Map<string, number>());
  // Temporizador para poner al día el último texto conocido tras una pausa.
  const temporizadorDelConteo = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Adónde llevar el cursor apenas se muestre la nota que se está abriendo: a un título (al abrir
  // un capítulo fijado) o a una línea, contando desde 0 (al abrir una tarea de la lista de tareas).
  const lugarAlQueIrAlMostrar = useRef<{ titulo: string } | { linea: number } | null>(null);

  /** Cambia algunos datos de una nota abierta. */
  const cambiarDatosDeNota = useCallback((idNota: string, cambios: Partial<NotaAbierta>) => {
    setNotasAbiertas((notas) => notas.map((nota) => (nota.id === idNota ? { ...nota, ...cambios } : nota)));
  }, []);

  /** Texto actual de una nota: el del editor (al día) o, si el editor no la tiene, el último conocido. */
  const textoActualDeNota = useCallback(
    (nota: NotaAbierta) => controlDelEditor.current?.obtenerTextoDeNota(nota.id) ?? nota.ultimoTextoConocido,
    [controlDelEditor],
  );

  /** Mensaje de error para un archivo que cambió fuera de Ant y no se quiso pisar. */
  const errorCambiadaFueraDeAnt = (rutaDelArchivo: string) =>
    new Error(textosVigentes.current.cambiadaFueraDeAnt(nombreDelArchivo(rutaDelArchivo)));

  /**
   * Guarda ya en su archivo una nota con cambios. Antes mira el archivo: si cambió fuera de Ant
   * desde la última vez que se leyó o guardó, no lo pisa y falla con un aviso. Con
   * `aunqueHayaCambiadoFueraDeAnt` (Cmd+S) se guarda igual, quedándose con la versión de Ant.
   */
  const guardarNotaEnDiscoAhora = useCallback(async (idNota: string, aunqueHayaCambiadoFueraDeAnt = false) => {
    clearTimeout(temporizadoresDeGuardado.current.get(idNota));
    temporizadoresDeGuardado.current.delete(idNota);
    for (let escritura = escriturasEnCurso.current.get(idNota); escritura; escritura = escriturasEnCurso.current.get(idNota)) {
      try {
        await escritura;
      } catch (error) {
        if (!aunqueHayaCambiadoFueraDeAnt) throw error;
      }
    }
    const notaAGuardar = notasAbiertasVigentes.current.find((nota) => nota.id === idNota);
    if (!notaAGuardar?.rutaDelArchivo || !notaAGuardar.tieneCambiosSinGuardar) return;
    const rutaDelArchivo = notaAGuardar.rutaDelArchivo;
    const textoAGuardar = textoActualDeNota(notaAGuardar);
    const cambiosAlEmpezarAGuardar = cantidadDeCambiosPorNota.current.get(idNota) ?? 0;
    /** Comprueba el archivo antes de escribir y pone al día la versión guardada. */
    const guardar = async () => {
      if (!aunqueHayaCambiadoFueraDeAnt) {
        // Si el archivo ya no existe (se borró o movió), se vuelve a crear con lo que hay en Ant.
        const textoQueHayAhoraEnDisco = await leerNotaDelDisco(rutaDelArchivo).catch(() => null);
        const cambioFueraDeAnt =
          textoQueHayAhoraEnDisco !== null &&
          textoQueHayAhoraEnDisco !== notaAGuardar.textoQueHayEnDisco &&
          textoQueHayAhoraEnDisco !== textoAGuardar;
        if (cambioFueraDeAnt) throw errorCambiadaFueraDeAnt(rutaDelArchivo);
      }
      await guardarNotaEnElDisco(rutaDelArchivo, textoAGuardar);
      const seSiguioEscribiendo = (cantidadDeCambiosPorNota.current.get(idNota) ?? 0) !== cambiosAlEmpezarAGuardar;
      const cambios = { textoQueHayEnDisco: textoAGuardar, tieneCambiosSinGuardar: seSiguioEscribiendo };
      // Quien espera esta escritura puede leer la ref antes de que React actualice la vista.
      notasAbiertasVigentes.current = notasAbiertasVigentes.current.map((nota) => nota.id === idNota ? { ...nota, ...cambios } : nota);
      cambiarDatosDeNota(idNota, cambios);
    };
    const escritura = guardar();
    escriturasEnCurso.current.set(idNota, escritura);
    try {
      await escritura;
    } finally {
      escriturasEnCurso.current.delete(idNota);
    }
  }, [textoActualDeNota, cambiarDatosDeNota]);

  /** Guarda ya todas las notas con archivo que tienen cambios (al salir de la ventana o de la app). */
  const guardarTodasLasNotasConCambios = useCallback(
    () =>
      Promise.all(
        notasAbiertasVigentes.current
          .filter((nota) => nota.rutaDelArchivo && nota.tieneCambiosSinGuardar)
          .map((nota) => guardarNotaEnDiscoAhora(nota.id)),
      ),
    [guardarNotaEnDiscoAhora],
  );

  /**
   * Pone al día las notas abiertas cuyo archivo cambió fuera de Ant (en Obsidian, por una
   * sincronización…). Si además tenían cambios sin guardar en Ant, no se tocan y se avisa del
   * conflicto (Cmd+S se queda con la versión de Ant).
   */
  const recargarNotasCambiadasFueraDeAnt = useCallback(async () => {
    for (const notaAbierta of notasAbiertasVigentes.current) {
      if (!notaAbierta.rutaDelArchivo) continue;
      const textoDelDisco = await leerNotaDelDisco(notaAbierta.rutaDelArchivo).catch(() => null);
      if (textoDelDisco === null || textoDelDisco === notaAbierta.textoQueHayEnDisco) continue;
      if (notaAbierta.tieneCambiosSinGuardar && textoDelDisco !== textoActualDeNota(notaAbierta)) {
        throw errorCambiadaFueraDeAnt(notaAbierta.rutaDelArchivo);
      }
      controlDelEditor.current?.reemplazarTextoDesdeDisco(notaAbierta.id, textoDelDisco);
      cambiarDatosDeNota(notaAbierta.id, {
        ultimoTextoConocido: textoDelDisco,
        textoQueHayEnDisco: textoDelDisco,
        tieneCambiosSinGuardar: false,
      });
    }
  }, [controlDelEditor, textoActualDeNota, cambiarDatosDeNota]);

  // Al salir de la ventana se guarda lo pendiente; al volver, se recargan las notas que
  // cambiaron fuera de Ant.
  useEffect(() => {
    const dejarDeEscuchar = getCurrentWindow().onFocusChanged(({ payload: laVentanaTieneElFoco }) => {
      if (laVentanaTieneElFoco) recargarNotasCambiadasFueraDeAnt().catch(mostrarError);
      else guardarTodasLasNotasConCambios().catch(mostrarError);
    });
    return () => void dejarDeEscuchar.then((dejar) => dejar());
  }, [recargarNotasCambiadasFueraDeAnt, guardarTodasLasNotasConCambios, mostrarError]);

  // Antes de cerrar la ventana (botón rojo) se guarda lo pendiente; si falla, la ventana se
  // cierra igual, para no dejarla trabada.
  useEffect(() => {
    const dejarDeEscuchar = getCurrentWindow().onCloseRequested(() =>
      guardarTodasLasNotasConCambios().then(() => {}, () => {}),
    );
    return () => void dejarDeEscuchar.then((dejar) => dejar());
  }, [guardarTodasLasNotasConCambios]);

  // Al salir de la app (Cmd+Q, el Dock) Rust espera a que se guarde lo pendiente.
  useEventoDeRust(
    "antes-de-salir",
    useCallback(() => void guardarTodasLasNotasConCambios().finally(() => invoke("salir")), [guardarTodasLasNotasConCambios]),
  );

  /** Lleva el cursor al título `tituloBuscado` de la nota visible, cuyo texto es `textoDeLaNota`. */
  const llevarCursorATitulo = useCallback((textoDeLaNota: string, tituloBuscado: string) => {
    const titulo = extraerTitulosDeLaNota(textoDeLaNota).find((marcador) => marcador.texto === tituloBuscado);
    if (titulo) controlDelEditor.current?.llevarCursorA(titulo.posicion);
  }, [controlDelEditor]);

  /** Lleva el cursor al principio de una línea de la nota visible (contando desde 0). */
  const llevarCursorALinea = useCallback((textoDeLaNota: string, numeroDeLinea: number) => {
    const lineas = textoDeLaNota.split("\n");
    const posicion = lineas.slice(0, Math.min(numeroDeLinea, lineas.length)).reduce((suma, linea) => suma + linea.length + 1, 0);
    controlDelEditor.current?.llevarCursorA(Math.min(posicion, textoDeLaNota.length));
  }, [controlDelEditor]);

  /** Lleva el cursor al lugar pedido (un título o una línea) de la nota visible. */
  const llevarCursorAlLugar = useCallback((textoDeLaNota: string, lugar: { titulo: string } | { linea: number }) => {
    if ("titulo" in lugar) llevarCursorATitulo(textoDeLaNota, lugar.titulo);
    else llevarCursorALinea(textoDeLaNota, lugar.linea);
  }, [llevarCursorATitulo, llevarCursorALinea]);

  // Al cambiar la nota visible, el editor la muestra (o la crea con su texto la primera vez) y, si
  // se abrió desde un capítulo fijado o una tarea, lleva el cursor a ese título o línea.
  useEffect(() => {
    const notaParaMostrar = notasAbiertasVigentes.current.find((nota) => nota.id === idNotaVisible);
    if (!notaParaMostrar) return;
    controlDelEditor.current?.mostrarNota(notaParaMostrar.id, notaParaMostrar.ultimoTextoConocido);
    if (lugarAlQueIrAlMostrar.current) llevarCursorAlLugar(notaParaMostrar.ultimoTextoConocido, lugarAlQueIrAlMostrar.current);
    lugarAlQueIrAlMostrar.current = null;
  }, [idNotaVisible, controlDelEditor, llevarCursorAlLugar]);

  /**
   * Cada tecla en el editor: la nota visible queda con cambios (eso vuelve a dibujar la ventana
   * solo con la primera tecla), se programa su guardado si tiene archivo, y tras una pausa se pone
   * al día su último texto conocido. Nada de esto crece con el largo de la nota.
   */
  const alCambiarTextoEnElEditor = useCallback(() => {
    const idNota = idNotaVisibleVigente.current;
    if (!idNota) return;
    cantidadDeCambiosPorNota.current.set(idNota, (cantidadDeCambiosPorNota.current.get(idNota) ?? 0) + 1);
    const notaQueCambio = notasAbiertasVigentes.current.find((nota) => nota.id === idNota);
    if (notaQueCambio && !notaQueCambio.tieneCambiosSinGuardar) cambiarDatosDeNota(idNota, { tieneCambiosSinGuardar: true });
    clearTimeout(temporizadorDelConteo.current);
    temporizadorDelConteo.current = setTimeout(() => {
      const textoDeLaNota = controlDelEditor.current?.obtenerTextoDeNota(idNota);
      if (textoDeLaNota !== undefined) cambiarDatosDeNota(idNota, { ultimoTextoConocido: textoDeLaNota });
    }, PAUSA_ANTES_DE_CONTAR);
    if (!notaQueCambio?.rutaDelArchivo) return;
    clearTimeout(temporizadoresDeGuardado.current.get(idNota));
    temporizadoresDeGuardado.current.set(
      idNota,
      setTimeout(() => guardarNotaEnDiscoAhora(idNota).catch(mostrarError), PAUSA_ANTES_DE_GUARDAR),
    );
  }, [controlDelEditor, cambiarDatosDeNota, guardarNotaEnDiscoAhora, mostrarError]);

  /**
   * Deja visible `notaQueQueda` como la única nota con archivo abierta: las demás con archivo se
   * guardan y se cierran (el editor las recuerda, con su cursor y su historial, por si se vuelven
   * a abrir), y la nota en blanco se descarta. Solo siguen abiertas las notas nuevas que ya tienen
   * algo escrito.
   */
  const dejarComoUnicaNotaAbierta = useCallback(async (notaQueQueda: NotaAbierta) => {
    const otrasNotas = notasAbiertasVigentes.current.filter((nota) => nota.id !== notaQueQueda.id);
    const notasQueSeCierran = otrasNotas.filter(
      (nota) => nota.rutaDelArchivo || (!nota.ultimoTextoConocido && !nota.tieneCambiosSinGuardar),
    );
    await Promise.all(notasQueSeCierran.map((nota) => guardarNotaEnDiscoAhora(nota.id)));
    for (const nota of notasQueSeCierran) {
      if (!nota.rutaDelArchivo) controlDelEditor.current?.olvidarNota(nota.id);
    }
    setNotasAbiertas([...otrasNotas.filter((nota) => !notasQueSeCierran.includes(nota)), notaQueQueda]);
    setIdNotaVisible(notaQueQueda.id);
  }, [controlDelEditor, guardarNotaEnDiscoAhora]);

  /**
   * Con pestañas: muestra `notaQueSeAbre` sin cerrar las demás. Si ya estaba abierta, queda en su
   * lugar (con sus datos al día); si no, se suma junto a la visible. La nota en blanco (sin
   * archivo ni texto) se descarta, como sin pestañas.
   */
  const sumarALasNotasAbiertas = useCallback((notaQueSeAbre: NotaAbierta) => {
    const notasNuevas = notasConLaQueSeAbre(notasAbiertasVigentes.current, notaQueSeAbre, idNotaVisibleVigente.current);
    for (const nota of notasAbiertasVigentes.current) {
      if (!notasNuevas.some((notaQueQueda) => notaQueQueda.id === nota.id)) controlDelEditor.current?.olvidarNota(nota.id);
    }
    notasAbiertasVigentes.current = notasNuevas;
    setNotasAbiertas(notasNuevas);
    setIdNotaVisible(notaQueSeAbre.id);
  }, [controlDelEditor]);

  /** Muestra una nota que se abre: con pestañas se suma a las abiertas; sin ellas, queda sola. */
  const mostrarNotaQueSeAbre = useCallback(
    async (notaQueSeAbre: NotaAbierta) =>
      conPestanasVigente.current ? sumarALasNotasAbiertas(notaQueSeAbre) : dejarComoUnicaNotaAbierta(notaQueSeAbre),
    [sumarALasNotasAbiertas, dejarComoUnicaNotaAbierta],
  );

  /**
   * Abre la nota de `rutaDelArchivo` en lugar de la que había. Siempre lee el archivo, así se
   * abre con lo que hay en el disco aunque haya cambiado fuera de Ant.
   */
  const abrirNotaDeArchivo = useCallback(async (rutaDelArchivo: string) => {
    const yaAbierta = notasAbiertasVigentes.current.find((nota) => nota.rutaDelArchivo === rutaDelArchivo);
    if (yaAbierta?.tieneCambiosSinGuardar) return mostrarNotaQueSeAbre(yaAbierta);
    const textoDelDisco = await leerNotaDelDisco(rutaDelArchivo);
    const idNota = yaAbierta?.id ?? idDeNotaConArchivo(rutaDelArchivo);
    // Si el editor la recuerda de antes, se pone al día con el archivo (pudo cambiar fuera de Ant)
    // sin perder su cursor ni su historial.
    const editor = controlDelEditor.current;
    if (editor?.recuerdaLaNota(idNota)) editor.reemplazarTextoDesdeDisco(idNota, textoDelDisco);
    await mostrarNotaQueSeAbre({
      id: idNota,
      rutaDelArchivo,
      ultimoTextoConocido: textoDelDisco,
      textoQueHayEnDisco: textoDelDisco,
      tieneCambiosSinGuardar: false,
    });
  }, [controlDelEditor, mostrarNotaQueSeAbre]);

  /** Abre la nota de un capítulo fijado y lleva el cursor a su título. */
  /** Abre una nota y lleva el cursor a un lugar (un título o una línea); si ya se ve, solo mueve el cursor. */
  const abrirNotaEnElLugar = useCallback(async (rutaDelArchivo: string, lugar: { titulo: string } | { linea: number }) => {
    const yaAbierta = notasAbiertasVigentes.current.find((nota) => nota.rutaDelArchivo === rutaDelArchivo);
    if (yaAbierta && yaAbierta.id === idNotaVisibleVigente.current) {
      return llevarCursorAlLugar(textoActualDeNota(yaAbierta), lugar);
    }
    lugarAlQueIrAlMostrar.current = lugar;
    try {
      await abrirNotaDeArchivo(rutaDelArchivo);
    } catch (error) {
      lugarAlQueIrAlMostrar.current = null;
      throw error;
    }
  }, [abrirNotaDeArchivo, llevarCursorAlLugar, textoActualDeNota]);

  /** Abre una nota en un título (un capítulo fijado). */
  const abrirCapitulo = useCallback(
    (rutaDelArchivo: string, tituloDelCapitulo: string) => abrirNotaEnElLugar(rutaDelArchivo, { titulo: tituloDelCapitulo }),
    [abrirNotaEnElLugar],
  );

  /** Abre una nota en una línea (contando desde 0): la de una tarea escrita como casilla. */
  const abrirNotaEnLaLinea = useCallback(
    (rutaDelArchivo: string, numeroDeLinea: number) => abrirNotaEnElLugar(rutaDelArchivo, { linea: numeroDeLinea }),
    [abrirNotaEnElLugar],
  );

  /**
   * Modo diario: abre la nota del día elegido en el calendario (`Daily/AAAA-MM-DD.md`). El diario
   * va en la cámara abierta, o en `carpetaDelDiarioParaTodo` (el hormiguero) si es uno para todo el
   * hormiguero. Rust crea la carpeta y la nota si no existen; luego se relee el árbol para que
   * aparezcan (el del diario para todo lo relee quien llama).
   */
  const abrirNotaDelDia = useCallback(async (diaElegido: Date, carpetaDelDiarioParaTodo: string | null = null) => {
    const carpetaDondeVaElDiario = carpetaDelDiarioParaTodo ?? carpetaDeLaCamaraVigente.current;
    if (!carpetaDondeVaElDiario) throw new Error(textosVigentes.current.diarioSinCarpeta);
    await abrirNotaDeArchivo(await abrirOCrearNotaDelDia(carpetaDondeVaElDiario, diaElegido, textosVigentes.current.locale));
    releerArbolDeLaCamara();
  }, [abrirNotaDeArchivo, releerArbolDeLaCamara]);

  /** Muestra el diálogo «Abrir» (empezando en la cámara) y abre la nota elegida. */
  const abrirNotaConElDialogo = useCallback(async () => {
    const rutaElegida = await elegirNotaConElDialogo(carpetaDeLaCamaraVigente.current, textosVigentes.current.filtroNotas);
    if (rutaElegida) await abrirNotaDeArchivo(rutaElegida);
  }, [abrirNotaDeArchivo]);

  /** Abre una nota nueva en blanco, sin archivo (Cmd+N cuando no hay cámara): en lugar de la que había, o en otra pestaña. */
  const abrirNotaEnBlanco = useCallback(() => mostrarNotaQueSeAbre(crearNotaEnBlanco()), [mostrarNotaQueSeAbre]);

  /**
   * Guarda una nota abierta (la visible con Cmd+S). Si tiene archivo, la guarda ya, aunque su archivo haya
   * cambiado fuera de Ant. Si todavía no tiene archivo, o `enOtroArchivo` (Cmd+Shift+S), pregunta
   * dónde, proponiendo la cámara abierta, y relee el árbol para que aparezca.
   */
  const guardarNota = useCallback(async (idNota: string, enOtroArchivo = false) => {
    const notaQueSeGuarda = notasAbiertasVigentes.current.find((nota) => nota.id === idNota);
    if (!notaQueSeGuarda) return;
    if (notaQueSeGuarda.rutaDelArchivo && !enOtroArchivo) return guardarNotaEnDiscoAhora(notaQueSeGuarda.id, true);
    const textos = textosVigentes.current;
    const nombrePropuesto = notaQueSeGuarda.rutaDelArchivo ? nombreDelArchivo(notaQueSeGuarda.rutaDelArchivo) : textos.notaNueva;
    const carpetaDeLaCamara = carpetaDeLaCamaraVigente.current;
    const rutaElegida = await elegirDondeGuardarConElDialogo(
      carpetaDeLaCamara ? unirCarpetaYNombre(carpetaDeLaCamara, nombrePropuesto) : nombrePropuesto,
      textos.filtroNotas,
    );
    if (!rutaElegida) return;
    clearTimeout(temporizadoresDeGuardado.current.get(notaQueSeGuarda.id));
    const textoGuardado = textoActualDeNota(notaQueSeGuarda);
    await guardarNotaEnElDisco(rutaElegida, textoGuardado);
    const cambios = { rutaDelArchivo: rutaElegida, tieneCambiosSinGuardar: false, textoQueHayEnDisco: textoGuardado };
    // Quien espera este guardado (`cerrarNota`) puede leer la ref antes de que React actualice la vista.
    notasAbiertasVigentes.current = notasAbiertasVigentes.current.map((nota) => (nota.id === notaQueSeGuarda.id ? { ...nota, ...cambios } : nota));
    cambiarDatosDeNota(notaQueSeGuarda.id, cambios);
    releerArbolDeLaCamara();
  }, [guardarNotaEnDiscoAhora, textoActualDeNota, cambiarDatosDeNota, releerArbolDeLaCamara]);

  /** Guarda la nota visible (Cmd+S, o Cmd+Shift+S con `enOtroArchivo`). */
  const guardarNotaVisible = useCallback(
    async (enOtroArchivo = false) => {
      if (idNotaVisibleVigente.current) await guardarNota(idNotaVisibleVigente.current, enOtroArchivo);
    },
    [guardarNota],
  );

  /**
   * Cierra una nota abierta (la × de su pestaña o Cmd+W): la guarda y la quita de las abiertas; si
   * era la visible, se ve la de al lado (o ninguna). El editor la sigue recordando, con su cursor
   * e historial, por si se vuelve a abrir. Una nota nueva con algo escrito primero pregunta dónde
   * guardarla: si se cancela, no se cierra (no se pierde lo escrito). Si no se puede guardar (el
   * archivo cambió fuera de Ant, por ejemplo), tampoco se cierra y el error sube a quien llama.
   */
  const cerrarNota = useCallback(async (idNota: string) => {
    const notaQueSeCierra = notasAbiertasVigentes.current.find((nota) => nota.id === idNota);
    if (!notaQueSeCierra) return;
    if (!notaQueSeCierra.rutaDelArchivo && !esNotaEnBlanco(notaQueSeCierra)) {
      setIdNotaVisible(idNota);
      await guardarNota(idNota);
      if (!notasAbiertasVigentes.current.find((nota) => nota.id === idNota)?.rutaDelArchivo) return;
    }
    // Si se escribió mientras guardaba, espera también esos cambios antes de cerrarla.
    do {
      await guardarNotaEnDiscoAhora(idNota);
    } while (notasAbiertasVigentes.current.some((nota) => nota.id === idNota && nota.rutaDelArchivo && nota.tieneCambiosSinGuardar));
    const posicionDeLaQueSeCierra = notasAbiertasVigentes.current.findIndex((nota) => nota.id === idNota);
    const notasQueQuedan = notasAbiertasVigentes.current.filter((nota) => nota.id !== idNota);
    notasAbiertasVigentes.current = notasQueQuedan;
    setNotasAbiertas(notasQueQuedan);
    if (!notaQueSeCierra.rutaDelArchivo && esNotaEnBlanco(notaQueSeCierra)) controlDelEditor.current?.olvidarNota(idNota);
    if (idNotaVisibleVigente.current === idNota) {
      setIdNotaVisible(notaQueSeVeAlCerrar(notasQueQuedan, posicionDeLaQueSeCierra)?.id ?? null);
    }
  }, [guardarNota, guardarNotaEnDiscoAhora, controlDelEditor]);

  /** Cierra la nota visible (Cmd+W con pestañas). */
  const cerrarNotaVisible = useCallback(async () => {
    if (idNotaVisibleVigente.current) await cerrarNota(idNotaVisibleVigente.current);
  }, [cerrarNota]);

  /** Al apagar las pestañas, queda abierta solo la nota visible (y las nuevas con algo escrito). */
  const dejarSoloLaNotaVisible = useCallback(async () => {
    const notaVisible = notasAbiertasVigentes.current.find((nota) => nota.id === idNotaVisibleVigente.current);
    if (notaVisible) await dejarComoUnicaNotaAbierta(notaVisible);
  }, [dejarComoUnicaNotaAbierta]);

  /**
   * Guarda y cierra notas de archivo al salir de una cámara, o solo las de la carpeta al bloquearla
   * o renombrarla. Si no se pueden guardar, quedan abiertas para no perder los cambios.
   */
  const cerrarNotasConArchivo = useCallback(async (carpeta?: string) => {
    const notasQueSeCierran = notasAbiertasVigentes.current.filter((nota) =>
      nota.rutaDelArchivo && (carpeta === undefined || estaDentroDe(nota.rutaDelArchivo, carpeta)),
    );
    if (!notasQueSeCierran.length) return;
    const idsQueSeCierran = new Set(notasQueSeCierran.map((nota) => nota.id));
    // Si se escribió mientras guardaba, espera también esos cambios antes de cerrar la nota.
    do {
      await Promise.all(notasQueSeCierran.map((nota) => guardarNotaEnDiscoAhora(nota.id)));
    } while (notasAbiertasVigentes.current.some((nota) => idsQueSeCierran.has(nota.id) && nota.tieneCambiosSinGuardar));
    const notasQueQuedan = notasAbiertasVigentes.current.filter((nota) => !idsQueSeCierran.has(nota.id));
    notasAbiertasVigentes.current = notasQueQuedan;
    setNotasAbiertas(notasQueQuedan);
    if (idNotaVisibleVigente.current && idsQueSeCierran.has(idNotaVisibleVigente.current)) setIdNotaVisible(null);
  }, [guardarNotaEnDiscoAhora]);

  /** Muestra una de las notas abiertas (al tocar su pestaña). */
  const mostrarNotaAbierta = useCallback((idNota: string) => {
    if (notasAbiertasVigentes.current.some((nota) => nota.id === idNota)) setIdNotaVisible(idNota);
  }, []);

  /** Pasa a la nota abierta siguiente (`paso` = 1) o anterior (`paso` = -1), dando la vuelta al llegar al final. */
  const pasarANotaVecina = useCallback((paso: 1 | -1) => {
    const notas = notasAbiertasVigentes.current;
    if (!notas.length) return;
    const posicionActual = notas.findIndex((nota) => nota.id === idNotaVisibleVigente.current);
    setIdNotaVisible(notas[(posicionActual + paso + notas.length) % notas.length].id);
  }, []);

  /** Texto de una nota abierta, con sus cambios sin guardar (para compilarla tal como se ve). */
  const textoDeNotaAbiertaPorRuta = useCallback((rutaDelArchivo: string) => {
    const nota = notasAbiertasVigentes.current.find((notaAbierta) => notaAbierta.rutaDelArchivo === rutaDelArchivo);
    return nota ? controlDelEditor.current?.obtenerTextoDeNota(nota.id) : undefined;
  }, [controlDelEditor]);

  /** La nota que se ve en el editor, o `null` si no hay ninguna abierta. */
  const notaVisible = notasAbiertas.find((nota) => nota.id === idNotaVisible) ?? null;

  return {
    notasAbiertas,
    notaVisible,
    mostrarNotaAbierta,
    cerrarNota,
    cerrarNotaVisible,
    dejarSoloLaNotaVisible,
    abrirNotaDeArchivo,
    abrirCapitulo,
    abrirNotaEnLaLinea,
    abrirNotaDelDia,
    abrirNotaConElDialogo,
    abrirNotaEnBlanco,
    guardarNotaVisible,
    cerrarNotasConArchivo,
    pasarANotaVecina,
    alCambiarTextoEnElEditor,
    textoDeNotaAbiertaPorRuta,
    guardarTodasLasNotasConCambios,
    recargarNotasCambiadasFueraDeAnt,
  };
}
