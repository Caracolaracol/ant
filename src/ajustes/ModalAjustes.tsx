// Ajustes (Ant → Settings… / Ajustes… o Cmd+,): una ventanita sobre la ventana principal, no una
// ventana aparte. Está dividida en dos: a la izquierda la lista de áreas de ajustes y a la
// derecha las opciones del área elegida:
//   General (idioma, hormiguero y cámaras) · Editor (lo de cada cámara, `PanelEditor.tsx`) ·
//   Apariencia (colores, fondo y tipografía, de todo el hormiguero o de cada cámara,
//   `PanelApariencia.tsx`) · Atajos (teclas de cada acción, en `PanelAtajos.tsx`).
// Los cambios se aplican y guardan al instante (`cambiarAjustes`, de App); se cierra con Escape,
// Cmd+W, la × o un clic fuera. Los textos salen de `idioma.tsx`, así cambia de idioma apenas se
// elige otro. Para agregar un área nueva: sumarla a `AREAS_DE_AJUSTES` (y su nombre a `areas` en
// `idioma.tsx`), crear su panel y mostrarlo en `ModalAjustes`.

import type { OpcionesDeLasTareas } from "../tareas/opcionesDeLasTareas";
import { useEffect, useState } from "react";
import { Ajustes, OpcionesDelEditor } from "../ajustes";
import type { Apariencia } from "../apariencia";
import { PanelApariencia } from "./PanelApariencia";
import { PanelEditor } from "./PanelEditor";
import { elegirCarpetaConElDialogo, esLaEntrada, nombreVisibleDeLaCamara } from "../hormigueros/hormigueros";
import { RenombrarCamara } from "../hormigueros/RenombrarCamara";
import { IDIOMAS, Idioma, idiomaValido, useTextos } from "../idioma";
import { nombreDelArchivo } from "../archivosDeNotas";
import { marcarComoTextoDeIzquierdaADerecha } from "../arbolDeCarpetas";
import { PanelAtajos } from "./PanelAtajos";
import { Icono } from "../Icono";
import "./ModalAjustes.css";

/** Presets del editor, en el orden en que se ofrecen (sus nombres y ayudas en `idioma.tsx`). */

/** Anchos máximos de la columna del texto que ofrece el selector, en píxeles. */

/** Áreas de ajustes que aparecen en la columna izquierda (sus nombres están en `idioma.tsx`). */
const AREAS_DE_AJUSTES = ["general", "editor", "apariencia", "atajos"] as const;
type AreaDeAjustes = (typeof AREAS_DE_AJUSTES)[number];

interface PropsDeUnPanel {
  ajustes: Ajustes;
  cambiarAjustes(cambios: Partial<Ajustes>): void;
}

/**
 * Área «General»: idioma de la interfaz, el hormiguero (se puede cambiar por otra carpeta) y sus
 * cámaras, con la abierta marcada y las cifradas con candado. Desde aquí se abre otra cámara, se
 * cava una nueva y se cifra una (o se le quita el cifrado). Cada carpeta del hormiguero es una
 * cámara, aunque se haya creado fuera de Ant; la que no lo sea se oculta con el ojo tachado (y
 * vuelve desde «Carpetas ocultas», debajo). Al cambiar de hormiguero, la bienvenida pide elegir
 * una de sus cámaras.
 */
function PanelGeneral({
  ajustes,
  cambiarAjustes,
  camarasDelHormiguero,
  alPedirCamaraNueva,
  camarasCifradas,
  alPedirCifrado,
  alAbrirCamara,
  alElegirHormiguero,
  alRenombrarCamara,
  camarasIgnoradas,
  alIgnorarCamara,
}: PropsDeUnPanel & Pick<Props, "camarasDelHormiguero" | "alPedirCamaraNueva" | "camarasCifradas" | "alPedirCifrado" | "alAbrirCamara" | "alElegirHormiguero" | "alRenombrarCamara" | "camarasIgnoradas" | "alIgnorarCamara">) {
  const textosDeLaInterfaz = useTextos();
  const carpetaDelHormiguero = ajustes.hormiguero;
  const [nombreDeLaCamaraARenombrar, setNombreDeLaCamaraARenombrar] = useState<string | null>(null);

  /** Elige otra carpeta como hormiguero con el diálogo del sistema. */
  const cambiarDeHormiguero = () =>
    elegirCarpetaConElDialogo(carpetaDelHormiguero).then(
      (carpetaElegida) => carpetaElegida && carpetaElegida !== carpetaDelHormiguero && alElegirHormiguero(carpetaElegida),
      () => {},
    );

  return (
    <>
      <h1>{textosDeLaInterfaz.areas.general}</h1>
      <div className="ajuste">
        <div className="ajuste-titulo">{textosDeLaInterfaz.idioma}</div>
        <p className="ajuste-ayuda">{textosDeLaInterfaz.idiomaAyuda}</p>
        <select
          className="ajuste-select"
          value={idiomaValido(ajustes.idioma)}
          onChange={(evento) => cambiarAjustes({ idioma: evento.target.value as Idioma })}
        >
          {IDIOMAS.map((idiomaDisponible) => (
            <option key={idiomaDisponible.id} value={idiomaDisponible.id}>{idiomaDisponible.nombre}</option>
          ))}
        </select>
      </div>
      {carpetaDelHormiguero && (
        <div className="ajuste">
          <div className="ajuste-titulo">{textosDeLaInterfaz.hormiguero}</div>
          <p className="ajuste-ayuda">{textosDeLaInterfaz.hormigueroAyuda}</p>
          <div className="ajuste-camara">
            <div className="ajuste-camara-nombre">
              <b>{nombreDelArchivo(carpetaDelHormiguero)}</b>
              <code title={carpetaDelHormiguero}>{marcarComoTextoDeIzquierdaADerecha(carpetaDelHormiguero)}</code>
            </div>
            <button onClick={cambiarDeHormiguero}>{textosDeLaInterfaz.cambiar}</button>
          </div>
        </div>
      )}
      {carpetaDelHormiguero && (
        <div className="ajuste">
          <div className="ajuste-titulo">{textosDeLaInterfaz.camaras}</div>
          <p className="ajuste-ayuda">{textosDeLaInterfaz.camarasAyuda}</p>
          <div className="ajuste-camaras">
            {camarasDelHormiguero.length === 0 && <p className="ajuste-ayuda">{textosDeLaInterfaz.sinCamaras}</p>}
            {camarasDelHormiguero.map((nombreDeLaCamara) => {
              const estaAbierta = nombreDeLaCamara === ajustes.camara_abierta;
              const estaCifrada = camarasCifradas.includes(nombreDeLaCamara);
              return (
                <div key={nombreDeLaCamara} className={`ajuste-camara${estaAbierta ? " actual" : ""}`}>
                  <div className="ajuste-camara-nombre">
                    <b>{nombreVisibleDeLaCamara(nombreDeLaCamara, textosDeLaInterfaz.entrada)}</b>
                    {esLaEntrada(nombreDeLaCamara) && <span className="ajuste-camara-detalle">{textosDeLaInterfaz.entradaAyuda}</span>}
                    {estaCifrada && (
                      <span className="ajuste-camara-detalle ajuste-camara-cifrada">
                        <Icono nombreDelIcono="lock" tamanoEnPixeles={11} /> {textosDeLaInterfaz.cifrada}
                      </span>
                    )}
                  </div>
                  {/* La Entrada no tiene carpeta propia: no se cambia su nombre ni se cifra. */}
                  {!esLaEntrada(nombreDeLaCamara) && (
                    <button
                      className="ajuste-camara-secundario ajuste-camara-icono"
                      title={textosDeLaInterfaz.renombrarCamaraTitulo(nombreDeLaCamara)}
                      aria-label={textosDeLaInterfaz.renombrarCamaraTitulo(nombreDeLaCamara)}
                      onClick={() => setNombreDeLaCamaraARenombrar(nombreDeLaCamara)}
                    >
                      <Icono nombreDelIcono="pencil" tamanoEnPixeles={14} />
                    </button>
                  )}
                  {!esLaEntrada(nombreDeLaCamara) && (
                    <button
                      className="ajuste-camara-secundario"
                      onClick={() => alPedirCifrado(estaCifrada ? "quitar_cifrado" : "cifrar", nombreDeLaCamara)}
                    >
                      {estaCifrada ? textosDeLaInterfaz.quitarCifradoBoton : textosDeLaInterfaz.cifrarCamaraBoton}
                    </button>
                  )}
                  {/* La abierta no se oculta (la app quedaría sin cámara); la Entrada no es una carpeta. */}
                  {!esLaEntrada(nombreDeLaCamara) && !estaAbierta && (
                    <button
                      className="ajuste-camara-secundario ajuste-camara-icono"
                      title={textosDeLaInterfaz.ignorarCamaraTitulo(nombreDeLaCamara)}
                      aria-label={textosDeLaInterfaz.ignorarCamaraTitulo(nombreDeLaCamara)}
                      onClick={() => alIgnorarCamara(nombreDeLaCamara, true)}
                    >
                      <Icono nombreDelIcono="eye-off" tamanoEnPixeles={14} />
                    </button>
                  )}
                  {estaAbierta ? (
                    <span className="ajuste-camara-abierta">{textosDeLaInterfaz.abierta}</span>
                  ) : (
                    <button onClick={() => alAbrirCamara(nombreDeLaCamara)}>{textosDeLaInterfaz.abrir}</button>
                  )}
                </div>
              );
            })}
          </div>
          <button className="ajuste-boton" onClick={alPedirCamaraNueva}>{textosDeLaInterfaz.camaraNuevaBoton}</button>
        </div>
      )}
      {carpetaDelHormiguero && camarasIgnoradas.length > 0 && (
        <div className="ajuste">
          <div className="ajuste-titulo">{textosDeLaInterfaz.carpetasIgnoradas}</div>
          <p className="ajuste-ayuda">{textosDeLaInterfaz.carpetasIgnoradasAyuda}</p>
          <div className="ajuste-camaras">
            {camarasIgnoradas.map((nombreDeLaCarpeta) => (
              <div key={nombreDeLaCarpeta} className="ajuste-camara ignorada">
                <div className="ajuste-camara-nombre">
                  <b>{nombreDeLaCarpeta}</b>
                </div>
                <button onClick={() => alIgnorarCamara(nombreDeLaCarpeta, false)}>
                  <Icono nombreDelIcono="eye" tamanoEnPixeles={14} /> {textosDeLaInterfaz.volverAMostrar}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {nombreDeLaCamaraARenombrar !== null && (
        <RenombrarCamara
          nombreAnterior={nombreDeLaCamaraARenombrar}
          alRenombrar={(nombreNuevo) => alRenombrarCamara(nombreDeLaCamaraARenombrar, nombreNuevo)}
          alCerrar={() => setNombreDeLaCamaraARenombrar(null)}
        />
      )}
    </>
  );
}

interface Props {
  ajustes: Ajustes;
  /** Aplica y guarda un cambio al instante (no hay botón «Aceptar», como en macOS). */
  cambiarAjustes(cambios: Partial<Ajustes>): void;
  /** Cámaras del hormiguero, para la lista del área General. */
  camarasDelHormiguero: string[];
  /** Carpetas del hormiguero que el usuario ocultó (no son cámaras), para devolverlas. */
  camarasIgnoradas: string[];
  /** Oculta una carpeta de las cámaras (`true`) o la vuelve a mostrar (`false`). */
  alIgnorarCamara(nombreDeLaCarpeta: string, seIgnora: boolean): void;
  alAbrirCamara(nombreDeLaCamara: string): void;
  alElegirHormiguero(carpetaDelHormiguero: string): void;
  alRenombrarCamara(nombreAnterior: string, nombreNuevo: string): Promise<void>;
  /** Abre la ventanita «Cámara nueva» encima de los Ajustes. */
  alPedirCamaraNueva(): void;
  /** Cámaras cifradas, para marcarlas y ofrecer quitarles el cifrado. */
  camarasCifradas: string[];
  /** Opciones del editor de la cámara abierta, y cómo cambiarlas (se guardan en sus datos de `.ant/`). */
  opcionesDelEditor: OpcionesDelEditor;
  cambiarOpcionesDelEditor(cambios: Partial<OpcionesDelEditor>): void;
  /**
   * Si la cámara abierta tiene el modo diario (se guarda en sus datos de `.ant/`), o `null` si no
   * puede tenerlo: sin cámara abierta, o en la «Entrada» (su `Daily` sería otra cámara).
   */
  modoDiarioDeLaCamara: boolean | null;
  cambiarModoDiario(estaActivo: boolean): void;
  /** Si la cámara abierta tiene lista de tareas (en sus datos de `.ant/`), o `null` si no puede tenerla (sin cámara o en la «Entrada»). */
  modoTareasDeLaCamara: boolean | null;
  cambiarModoTareas(estaActivo: boolean): void;
  /** Cómo se ve la lista de tareas de la cámara abierta, y cómo cambiarlo (en sus datos de `.ant/`). */
  opcionesDeTareasDeLaCamara: OpcionesDeLasTareas;
  cambiarOpcionesDeTareasDeLaCamara(cambios: Partial<OpcionesDeLasTareas>): void;
  /** Lo mismo de la lista de todo el hormiguero (en `.ant/hormiguero.json`). */
  opcionesDeTareasDelHormiguero: OpcionesDeLasTareas;
  cambiarOpcionesDeTareasDelHormiguero(cambios: Partial<OpcionesDeLasTareas>): void;
  /** Apariencia propia de la cámara abierta (en sus datos de `.ant/`), o `null` si usa la del hormiguero. */
  aparienciaDeLaCamara: Apariencia | null;
  cambiarAparienciaDeLaCamara(apariencia: Apariencia | null): void;
  /** Muestra un error (al leer o guardar los datos de otra cámara desde el área Editor). */
  mostrarError(error: unknown): void;
  /** Abre la ventanita para cifrar una cámara o quitarle el cifrado. */
  alPedirCifrado(queSeHace: "cifrar" | "quitar_cifrado", nombreDeLaCamara: string): void;
  alCerrar(): void;
  /** Área que se muestra al abrir (por defecto, General); la usa la página de prueba. */
  areaInicial?: string;
}

export function ModalAjustes({
  ajustes,
  cambiarAjustes,
  camarasDelHormiguero,
  camarasIgnoradas,
  alIgnorarCamara,
  alAbrirCamara,
  alElegirHormiguero,
  alRenombrarCamara,
  alPedirCamaraNueva,
  camarasCifradas,
  alPedirCifrado,
  opcionesDelEditor,
  cambiarOpcionesDelEditor,
  modoDiarioDeLaCamara,
  cambiarModoDiario,
  modoTareasDeLaCamara,
  cambiarModoTareas,
  opcionesDeTareasDeLaCamara,
  cambiarOpcionesDeTareasDeLaCamara,
  opcionesDeTareasDelHormiguero,
  cambiarOpcionesDeTareasDelHormiguero,
  aparienciaDeLaCamara,
  cambiarAparienciaDeLaCamara,
  mostrarError,
  alCerrar,
  areaInicial,
}: Props) {
  const textosDeLaInterfaz = useTextos();
  // Lo de la cámara abierta, que maneja App: lo usan Editor y Apariencia.
  const deLaCamaraAbierta = {
    opcionesDelEditor,
    cambiarOpcionesDelEditor,
    modoDiario: modoDiarioDeLaCamara,
    cambiarModoDiario,
    modoTareas: modoTareasDeLaCamara,
    cambiarModoTareas,
    opcionesDeTareas: opcionesDeTareasDeLaCamara,
    cambiarOpcionesDeTareas: cambiarOpcionesDeTareasDeLaCamara,
    apariencia: aparienciaDeLaCamara,
    cambiarApariencia: cambiarAparienciaDeLaCamara,
  };
  const [areaElegida, setAreaElegida] = useState<AreaDeAjustes>(() =>
    AREAS_DE_AJUSTES.find((area) => area === areaInicial) ?? "general",
  );

  // Escape y Cmd+W cierran los Ajustes (Cmd+W no cierra la ventana principal). Si hay una
  // ventanita encima (cámara nueva) o una lista abierta, Escape la cierra a ella primero.
  useEffect(() => {
    const alPresionarTecla = (evento: KeyboardEvent) => {
      // También una lista abierta (la de cámaras del área Editor): Escape la cierra a ella.
      const hayOtraVentanitaEncima = document.querySelector(".modal-encima, .menu-contextual");
      const esEscape = evento.key === "Escape" && !hayOtraVentanitaEncima;
      const esCmdW = evento.metaKey && evento.key.toLowerCase() === "w";
      if (esEscape || esCmdW) {
        evento.preventDefault();
        alCerrar();
      }
    };
    window.addEventListener("keydown", alPresionarTecla);
    return () => window.removeEventListener("keydown", alPresionarTecla);
  }, [alCerrar]);

  return (
    <div className="modal-fondo ajustes-fondo" onMouseDown={(evento) => evento.target === evento.currentTarget && alCerrar()}>
      <div className="modal ajustes" role="dialog" aria-label={textosDeLaInterfaz.ajustes}>
        {/* Cabecera de la ventanita, a todo el ancho: el título y la × para cerrar, fuera de lo
            que se está configurando (y fijas, sin desplazarse con las opciones). */}
        <header className="ajustes-cabecera">
          <span>{textosDeLaInterfaz.ajustes}</span>
          <button className="ajustes-cerrar" aria-label={textosDeLaInterfaz.cerrar} onClick={alCerrar}>×</button>
        </header>
        <div className="ajustes-cuerpo">
        <nav className="ajustes-areas">
          {AREAS_DE_AJUSTES.map((area) => (
            <div key={area} className={`ajustes-area${area === areaElegida ? " activa" : ""}`} onClick={() => setAreaElegida(area)}>
              {textosDeLaInterfaz.areas[area]}
            </div>
          ))}
        </nav>
        <section className="ajustes-panel">
          {areaElegida === "general" && (
            <PanelGeneral
              ajustes={ajustes}
              cambiarAjustes={cambiarAjustes}
              camarasDelHormiguero={camarasDelHormiguero}
              alAbrirCamara={alAbrirCamara}
              alElegirHormiguero={alElegirHormiguero}
              alRenombrarCamara={alRenombrarCamara}
              alPedirCamaraNueva={alPedirCamaraNueva}
              camarasCifradas={camarasCifradas}
              alPedirCifrado={alPedirCifrado}
              camarasIgnoradas={camarasIgnoradas}
              alIgnorarCamara={alIgnorarCamara}
            />
          )}
          {areaElegida === "editor" && (
            <PanelEditor
              ajustes={ajustes}
              cambiarAjustes={cambiarAjustes}
              camarasDelHormiguero={camarasDelHormiguero}
              camarasCifradas={camarasCifradas}
              deLaCamaraAbierta={deLaCamaraAbierta}
              tareasDelHormiguero={{ opciones: opcionesDeTareasDelHormiguero, cambiar: cambiarOpcionesDeTareasDelHormiguero }}
              mostrarError={mostrarError}
            />
          )}
          {areaElegida === "apariencia" && (
            <PanelApariencia
              ajustes={ajustes}
              cambiarAjustes={cambiarAjustes}
              camarasDelHormiguero={camarasDelHormiguero}
              camarasCifradas={camarasCifradas}
              deLaCamaraAbierta={deLaCamaraAbierta}
              mostrarError={mostrarError}
            />
          )}
          {areaElegida === "atajos" && <PanelAtajos ajustes={ajustes} cambiarAjustes={cambiarAjustes} />}
        </section>
        </div>
      </div>
    </div>
  );
}
