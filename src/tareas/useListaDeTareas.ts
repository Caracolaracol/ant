// La lista de tareas, en el disco: el `todo.txt` de la carpeta `Tasks` (dentro de la cámara, o de
// la «Queen's chamber» del hormiguero con una lista para todo) y, para las archivadas,
// el `done.txt` de al lado (los mismos que usa Tuxedo Task, así se puede abrir con las dos apps).
// Se leen y escriben con los comandos de Rust que entienden las cámaras cifradas
// (`leer_texto_si_existe`, `guardar_nota_en_el_disco`), y se guardan enseguida después de cada cambio.
//
// Para no pisar lo que se cambió en otra app (Tuxedo, un editor, la sincronización): antes de
// escribir se vuelve a leer, y si el archivo ya no es el que se conocía, no se escribe: se muestra
// el nuevo y se avisa. También se relee al volver el foco a la ventana y cada pocos segundos.
// «Deshacer» guarda los textos anteriores (hasta 50) mientras la vista esté abierta.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { guardarNotaEnElDisco } from "../archivosDeNotas";
import { rutaCompletaEnLaCamara } from "../hormigueros/datosDeLaCamara";
import { escribirArchivo, interpretarArchivo, separarLasHechas, type Tarea } from "./todoTxt";
import { buscarCasillasEnLasNotas, marcarCasillaEnLaNota, type CasillaDeNota } from "./tareasDeLasNotas";

export const NOMBRE_DEL_ARCHIVO_DE_TAREAS = "todo.txt";
export const NOMBRE_DEL_ARCHIVO_DE_ARCHIVADAS = "done.txt";
/** Cuántos cambios se pueden deshacer. */
const CAMBIOS_QUE_SE_RECUERDAN = 50;
/** Cada cuánto se relee el archivo mientras la vista está abierta. */
const MILISEGUNDOS_ENTRE_RELECTURAS = 4000;

/** Dónde se leen y escriben los archivos (el disco, o la memoria en la página de prueba). */
export interface AlmacenDeTareas {
  leer(ruta: string): Promise<string | null>;
  escribir(ruta: string, texto: string): Promise<void>;
  /** Crea el archivo (y sus carpetas) solo si no existe; devuelve si lo creó. */
  crearSiNoExiste(ruta: string, texto: string): Promise<boolean>;
  /** Las casillas (`- [ ]`) de las notas de una carpeta (ver `tareasDeLasNotas.ts`). */
  buscarCasillas(carpeta: string, soloNotasSueltas: boolean): Promise<CasillaDeNota[]>;
  /** Marca o desmarca una casilla en su nota. */
  marcarCasilla(casilla: CasillaDeNota, hecha: boolean): Promise<void>;
}

/** El disco, por los comandos de Rust (que cifran y descifran en las cámaras cifradas). */
export const ALMACEN_DEL_DISCO: AlmacenDeTareas = {
  leer: (rutaDelArchivo) => invoke<string | null>("leer_texto_si_existe", { rutaDelArchivo }),
  escribir: guardarNotaEnElDisco,
  crearSiNoExiste: (rutaDelArchivo, texto) => invoke<boolean>("crear_archivo_si_no_existe", { rutaDelArchivo, texto }),
  buscarCasillas: buscarCasillasEnLasNotas,
  marcarCasilla: marcarCasillaEnLaNota,
};

/**
 * Crea (si faltan) `carpetaBase` y su carpeta `Tasks`, muda ahí el `todo.txt` y `done.txt` que
 * hubiera en `carpetaAnterior` (donde iban antes) y devuelve la ruta de `Tasks`. Nunca borra nada.
 */
export const prepararCarpetaDeTareas = (carpetaBase: string, carpetaAnterior: string | null) =>
  invoke<string>("preparar_carpeta_de_tareas", { carpetaBase, carpetaAnterior });

/** Por qué no se pudo hacer un cambio (los errores del disco se muestran aparte). */
export type MotivoDelRechazo = "cambio_fuera" | "sin_cambios";

export function useListaDeTareas(carpetaDeLasTareas: string, almacen: AlmacenDeTareas, alFallar: (error: unknown) => void) {
  const rutaDeLasTareas = rutaCompletaEnLaCamara(NOMBRE_DEL_ARCHIVO_DE_TAREAS, carpetaDeLasTareas);
  const rutaDeLasArchivadas = rutaCompletaEnLaCamara(NOMBRE_DEL_ARCHIVO_DE_ARCHIVADAS, carpetaDeLasTareas);
  // El texto del `todo.txt` como se lo conoce (null mientras se lee la primera vez).
  const [textoConocido, setTextoConocido] = useState<string | null>(null);
  const [textoDeLasArchivadas, setTextoDeLasArchivadas] = useState<string | null>(null);
  const [cuantosSePuedenDeshacer, setCuantosSePuedenDeshacer] = useState(0);
  const vigentes = useRef({ textoConocido, textoDeLasArchivadas, almacen, alFallar });
  vigentes.current = { textoConocido, textoDeLasArchivadas, almacen, alFallar };
  const historial = useRef<string[]>([]);
  // Los cambios van uno detrás de otro: dos teclas seguidas nunca escriben a la vez.
  const cola = useRef<Promise<unknown>>(Promise.resolve());

  /** Corre `trabajo` cuando terminen los anteriores. */
  const enCola = useCallback(<Resultado,>(trabajo: () => Promise<Resultado>): Promise<Resultado> => {
    const siguiente = cola.current.then(trabajo, trabajo);
    cola.current = siguiente.catch(() => undefined);
    return siguiente;
  }, []);

  /** Lee los dos archivos y, si cambiaron, los muestra. */
  const releer = useCallback(() => enCola(async () => {
    try {
      const [tareas, archivadas] = await Promise.all([almacen.leer(rutaDeLasTareas), almacen.leer(rutaDeLasArchivadas)]);
      setTextoConocido(tareas ?? "");
      setTextoDeLasArchivadas(archivadas ?? "");
    } catch (error) {
      vigentes.current.alFallar(error);
    }
  }), [almacen, rutaDeLasTareas, rutaDeLasArchivadas, enCola]);

  // Al abrir (o cambiar de cámara) se empieza de cero; luego se relee al volver el foco y cada tanto.
  useEffect(() => {
    setTextoConocido(null);
    setTextoDeLasArchivadas(null);
    historial.current = [];
    setCuantosSePuedenDeshacer(0);
    void releer();
    const alVolverElFoco = () => void releer();
    const temporizador = setInterval(() => !document.hidden && void releer(), MILISEGUNDOS_ENTRE_RELECTURAS);
    window.addEventListener("focus", alVolverElFoco);
    return () => {
      clearInterval(temporizador);
      window.removeEventListener("focus", alVolverElFoco);
    };
  }, [releer]);

  /**
   * Escribe el texto nuevo si el archivo sigue siendo el que se conocía (si no, muestra el que hay y
   * avisa con `cambio_fuera`). Con `recordar`, el de antes queda para deshacer.
   */
  const escribirSiNoCambioFuera = useCallback(async (textoNuevo: string, recordar: boolean): Promise<MotivoDelRechazo | null> => {
    const conocido = vigentes.current.textoConocido;
    const enElDisco = (await almacen.leer(rutaDeLasTareas)) ?? "";
    if (conocido === null || enElDisco !== conocido) {
      setTextoConocido(enElDisco);
      return "cambio_fuera";
    }
    if (textoNuevo === conocido) return "sin_cambios";
    await almacen.escribir(rutaDeLasTareas, textoNuevo);
    if (recordar) {
      historial.current = [...historial.current, conocido].slice(-CAMBIOS_QUE_SE_RECUERDAN);
      setCuantosSePuedenDeshacer(historial.current.length);
    }
    vigentes.current.textoConocido = textoNuevo;
    setTextoConocido(textoNuevo);
    return null;
  }, [almacen, rutaDeLasTareas]);

  /**
   * Cambia la lista: `transformar` recibe las tareas de ahora y devuelve las nuevas. Devuelve `null`
   * si se guardó, o por qué no. Los errores del disco se muestran y se devuelve `sin_cambios`.
   */
  const cambiarTareas = useCallback((transformar: (tareas: Tarea[]) => Tarea[]) => enCola(async (): Promise<MotivoDelRechazo | null> => {
    try {
      const conocido = vigentes.current.textoConocido;
      if (conocido === null) return "sin_cambios";
      return await escribirSiNoCambioFuera(escribirArchivo(transformar(interpretarArchivo(conocido))), true);
    } catch (error) {
      vigentes.current.alFallar(error);
      return "sin_cambios";
    }
  }), [enCola, escribirSiNoCambioFuera]);

  /** Vuelve al texto de antes del último cambio. */
  const deshacer = useCallback(() => enCola(async (): Promise<MotivoDelRechazo | null> => {
    const anterior = historial.current[historial.current.length - 1];
    if (anterior === undefined) return "sin_cambios";
    try {
      const motivo = await escribirSiNoCambioFuera(anterior, false);
      if (motivo === null || motivo === "sin_cambios") {
        historial.current = historial.current.slice(0, -1);
        setCuantosSePuedenDeshacer(historial.current.length);
      }
      return motivo;
    } catch (error) {
      vigentes.current.alFallar(error);
      return "sin_cambios";
    }
  }), [enCola, escribirSiNoCambioFuera]);

  /**
   * Pasa las hechas al final de `done.txt` (primero se escribe ese, así nunca se pierde una) y las
   * quita de `todo.txt`. Devuelve cuántas se archivaron, o por qué no.
   */
  const archivarLasHechas = useCallback(() => enCola(async (): Promise<number | MotivoDelRechazo> => {
    try {
      const conocido = vigentes.current.textoConocido;
      if (conocido === null) return "sin_cambios";
      const enElDisco = (await almacen.leer(rutaDeLasTareas)) ?? "";
      if (enElDisco !== conocido) {
        setTextoConocido(enElDisco);
        return "cambio_fuera";
      }
      const { quedan, archivadas } = separarLasHechas(interpretarArchivo(conocido));
      if (!archivadas.length) return 0;
      const archivadasAntes = (await almacen.leer(rutaDeLasArchivadas)) ?? "";
      const archivadasDespues = archivadasAntes + (archivadasAntes && !archivadasAntes.endsWith("\n") ? "\n" : "") + escribirArchivo(archivadas);
      await almacen.escribir(rutaDeLasArchivadas, archivadasDespues);
      setTextoDeLasArchivadas(archivadasDespues);
      const motivo = await escribirSiNoCambioFuera(escribirArchivo(quedan), false);
      // Archivar no se deshace con «u» (como en Tuxedo): lo de antes ya no sería el archivo de ahora.
      historial.current = [];
      setCuantosSePuedenDeshacer(0);
      return motivo ?? archivadas.length;
    } catch (error) {
      vigentes.current.alFallar(error);
      return "sin_cambios";
    }
  }), [almacen, enCola, rutaDeLasArchivadas, rutaDeLasTareas, escribirSiNoCambioFuera]);

  /**
   * Cambia `done.txt`: restaurar una archivada (vuelve al final de `todo.txt`, sin completar) o
   * borrarla para siempre. `indice` es su posición en `done.txt`.
   */
  const cambiarArchivada = useCallback((indice: number, queSeHace: "restaurar" | "borrar") => enCola(async (): Promise<MotivoDelRechazo | null> => {
    try {
      const archivadasEnElDisco = (await almacen.leer(rutaDeLasArchivadas)) ?? "";
      if (archivadasEnElDisco !== vigentes.current.textoDeLasArchivadas) {
        setTextoDeLasArchivadas(archivadasEnElDisco);
        return "cambio_fuera";
      }
      const archivadas = interpretarArchivo(archivadasEnElDisco);
      const tarea = archivadas[indice];
      if (!tarea) return "sin_cambios";
      if (queSeHace === "restaurar") {
        const conocido = vigentes.current.textoConocido ?? "";
        const restaurada = escribirArchivo([...interpretarArchivo(conocido), { ...tarea, nivel: 0 }]);
        const motivo = await escribirSiNoCambioFuera(restaurada, true);
        if (motivo) return motivo;
      }
      const quedan = escribirArchivo(archivadas.filter((_archivada, i) => i !== indice));
      await almacen.escribir(rutaDeLasArchivadas, quedan);
      setTextoDeLasArchivadas(quedan);
      return null;
    } catch (error) {
      vigentes.current.alFallar(error);
      return "sin_cambios";
    }
  }), [almacen, enCola, rutaDeLasArchivadas, escribirSiNoCambioFuera]);

  const tareas = useMemo(() => (textoConocido === null ? null : interpretarArchivo(textoConocido)), [textoConocido]);
  const archivadas = useMemo(() => (textoDeLasArchivadas === null ? null : interpretarArchivo(textoDeLasArchivadas)), [textoDeLasArchivadas]);

  return {
    /** Las tareas de `todo.txt`, o `null` mientras se lee. */
    tareas,
    /** Las de `done.txt`, o `null` mientras se lee. */
    archivadas,
    rutaDeLasTareas,
    sePuedeDeshacer: cuantosSePuedenDeshacer > 0,
    cambiarTareas,
    deshacer,
    archivarLasHechas,
    cambiarArchivada,
    releer,
  };
}
