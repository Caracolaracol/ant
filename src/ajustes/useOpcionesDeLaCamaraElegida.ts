// Opciones del editor, modo diario, lista de tareas y apariencia de la cámara que se configura en Ajustes → Editor
// o Ajustes → Apariencia, que puede no ser la abierta. La abierta usa lo que ya maneja App (sus datos de `.ant/` en memoria, así el
// editor cambia al instante); otra cámara se lee y se guarda aquí, directo en su archivo de
// `.ant/camaras/`, y App la lee de nuevo al abrirla.
//
// Las opciones del editor, el modo diario, las tareas y la apariencia no tienen rutas, así que el archivo de otra cámara se
// cambia tal cual se leyó (con sus rutas relativas), sin convertirlo. Si esa cámara todavía no
// tiene archivo, antes se pasa a él lo que tenía en `ajustes.json` (como hace `useDatosDeLaCamara`
// al abrirla), para que no se pierda.

import { useCallback, useEffect, useRef, useState } from "react";
import { opcionesDelEditorDeLaCamara, type Ajustes, type OpcionesDelEditor } from "../ajustes";
import {
  DATOS_VACIOS_DE_LA_CAMARA,
  datosParaGuardar,
  datosQueQuedabanEnLosAjustes,
  guardarDatosDeLaCamara,
  leerDatosDeLaCamara,
  modoDiarioDeLaCamara,
  modoTareasDeLaCamara,
  type DatosDeLaCamara,
} from "../hormigueros/datosDeLaCamara";
import { esLaEntrada, rutaDeLaCamara } from "../hormigueros/hormigueros";
import { aparienciaCompleta, type Apariencia } from "../apariencia";
import { opcionesCompletas, type OpcionesDeLasTareas } from "../tareas/opcionesDeLasTareas";

/** Lo que el área Editor necesita de una cámara. */
export interface OpcionesDeUnaCamara {
  opcionesDelEditor: OpcionesDelEditor;
  cambiarOpcionesDelEditor(cambios: Partial<OpcionesDelEditor>): void;
  /** Si tiene diario propio, o `null` si no puede tenerlo (la «Entrada»: su `Daily` sería otra cámara). */
  modoDiario: boolean | null;
  cambiarModoDiario(estaActivo: boolean): void;
  /** Si tiene lista de tareas, o `null` si no puede tenerla (la «Entrada»: su `todo.txt` sería una nota suelta). */
  modoTareas: boolean | null;
  cambiarModoTareas(estaActivo: boolean): void;
  /** Cómo se ve su lista de tareas (aquí importa si suma las casillas de las notas). */
  opcionesDeTareas: OpcionesDeLasTareas;
  cambiarOpcionesDeTareas(cambios: Partial<OpcionesDeLasTareas>): void;
  /** Su apariencia propia, o `null` si usa la de todo el hormiguero. */
  apariencia: Apariencia | null;
  /** Le da una apariencia propia (o `null`: vuelve a usar la del hormiguero). */
  cambiarApariencia(apariencia: Apariencia | null): void;
}

interface Parametros {
  ajustes: Ajustes;
  cambiarAjustes(cambios: Partial<Ajustes>): void;
  /** Cámara que se configura (`CAMARA_DE_ENTRADA` para la «Entrada»). */
  camaraElegida: string | null;
  /** Lo de la cámara abierta, que maneja App. */
  deLaCamaraAbierta: OpcionesDeUnaCamara;
  mostrarError(error: unknown): void;
}

export function useOpcionesDeLaCamaraElegida({ ajustes, cambiarAjustes, camaraElegida, deLaCamaraAbierta, mostrarError }: Parametros): OpcionesDeUnaCamara {
  const carpetaDelHormiguero = ajustes.hormiguero;
  const esLaAbierta = camaraElegida === null || camaraElegida === ajustes.camara_abierta;

  // Lo leído del archivo de la otra cámara: `null` en `datos` si todavía no tiene archivo.
  const [archivoLeido, setArchivoLeido] = useState<{ camara: string; datos: DatosDeLaCamara | null } | null>(null);
  const ajustesVigentes = useRef(ajustes);
  ajustesVigentes.current = ajustes;
  // Las escrituras se encadenan: dos cambios seguidos no se pisan.
  const ultimoGuardado = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (esLaAbierta || !carpetaDelHormiguero || !camaraElegida) return;
    let sigueVigente = true;
    leerDatosDeLaCamara(carpetaDelHormiguero, camaraElegida).then(
      (datos) => sigueVigente && setArchivoLeido({ camara: camaraElegida, datos }),
      mostrarError,
    );
    return () => {
      sigueVigente = false;
    };
  }, [esLaAbierta, carpetaDelHormiguero, camaraElegida, mostrarError]);

  const datosDeLaOtra = archivoLeido && archivoLeido.camara === camaraElegida ? archivoLeido : null;

  /** Cambia unos datos de la otra cámara y los guarda en su archivo. */
  const cambiarDatosDeLaOtra = useCallback(
    (calcularCambios: (datosDeAhora: DatosDeLaCamara) => Partial<DatosDeLaCamara>) => {
      if (!carpetaDelHormiguero || !camaraElegida || !datosDeLaOtra) return;
      let base = datosDeLaOtra.datos;
      let ajustesSinLoQuePaso: Partial<Ajustes> | null = null;
      if (!base) {
        // Sin archivo todavía: va en él lo que esa cámara tenía en los ajustes (con rutas relativas).
        const carpetaDeLaCamara = rutaDeLaCamara(carpetaDelHormiguero, camaraElegida);
        const { datosDeLaCamara, ajustesSinEsosDatos } = datosQueQuedabanEnLosAjustes(ajustesVigentes.current, carpetaDeLaCamara, esLaEntrada(camaraElegida));
        base = datosParaGuardar(datosDeLaCamara, carpetaDeLaCamara);
        ajustesSinLoQuePaso = ajustesSinEsosDatos;
      }
      const datosNuevos = { ...base, ...calcularCambios(base) };
      setArchivoLeido({ camara: camaraElegida, datos: datosNuevos });
      ultimoGuardado.current = ultimoGuardado.current
        .catch(() => {})
        .then(() => guardarDatosDeLaCamara(carpetaDelHormiguero, camaraElegida, datosNuevos))
        .then(() => {
          // Primero el archivo y después se quita de los ajustes: si falla, no se pierde nada.
          if (ajustesSinLoQuePaso) cambiarAjustes(ajustesSinLoQuePaso);
        });
      ultimoGuardado.current.catch(mostrarError);
    },
    [carpetaDelHormiguero, camaraElegida, datosDeLaOtra, cambiarAjustes, mostrarError],
  );

  if (esLaAbierta) return deLaCamaraAbierta;
  const datos = datosDeLaOtra?.datos ?? DATOS_VACIOS_DE_LA_CAMARA;
  const opcionesDelEditor = opcionesDelEditorDeLaCamara(datos, ajustes);
  return {
    opcionesDelEditor,
    cambiarOpcionesDelEditor: (cambios) =>
      cambiarDatosDeLaOtra((datosDeAhora) => ({
        opciones_del_editor: { ...opcionesDelEditorDeLaCamara(datosDeAhora, ajustesVigentes.current), ...cambios },
        editor: null,
      })),
    modoDiario: camaraElegida && esLaEntrada(camaraElegida) ? null : modoDiarioDeLaCamara(datos, ajustes),
    cambiarModoDiario: (estaActivo) => cambiarDatosDeLaOtra(() => ({ modo_diario: estaActivo })),
    modoTareas: camaraElegida && esLaEntrada(camaraElegida) ? null : modoTareasDeLaCamara(datos),
    cambiarModoTareas: (estaActivo) => cambiarDatosDeLaOtra(() => ({ modo_tareas: estaActivo })),
    opcionesDeTareas: opcionesCompletas(datos.opciones_de_tareas),
    cambiarOpcionesDeTareas: (cambios) =>
      cambiarDatosDeLaOtra((datosDeAhora) => ({ opciones_de_tareas: { ...opcionesCompletas(datosDeAhora.opciones_de_tareas), ...cambios } })),
    apariencia: datos.apariencia ? aparienciaCompleta(datos.apariencia) : null,
    cambiarApariencia: (apariencia) => cambiarDatosDeLaOtra(() => ({ apariencia })),
  };
}
