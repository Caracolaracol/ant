// Área «Apariencia» de los Ajustes (el diseño aprobado en Claude Design). Arriba, de quién es la
// apariencia: de todo el hormiguero o, con «Cada cámara con su apariencia», de la cámara que se
// elija (en una cámara cavada, como en el sitio), y al lado una vista previa de Ant que cambia al
// instante. Debajo, dos pestañas:
//   · Colores: temas listos; el fondo, de un color (Ventana y Barras, con selectores simples) o en
//     degradado (la rueda, `RuedaDeColores.tsx`), uno u otro; y los colores del texto, que dicen
//     «auto» mientras siguen al fondo y quedan fijos si se eligen a mano.
//   · Tipografía: letra y tamaño del editor, los títulos, la barra lateral y la barra de estado.
// La lógica está en `apariencia.ts`. Una cámara sin apariencia propia muestra todo atenuado, con
// un botón para darle una (copia la del hormiguero). Lo que se arrastra (la rueda, un selector de
// color) se ve al instante en la ventana si es la apariencia que se ve, y se guarda tras una pausa.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Ajustes } from "../ajustes";
import {
  FUENTES,
  PARTES_CON_TIPOGRAFIA,
  TAMANO_MAXIMO_DE_LA_LETRA,
  TAMANO_MINIMO_DE_LA_LETRA,
  TAMANOS_POR_DEFECTO,
  VARIABLES_DEL_TEXTO,
  ajustesConLaApariencia,
  aparienciaConColorAutomatico,
  aparienciaConColorFijo,
  aparienciaConDegradado,
  aparienciaConFondoSolido,
  aparienciaConTema,
  aparienciaConTipografia,
  aparienciaDeLosAjustes,
  aplicarApariencia,
  colorDeLaApariencia,
  degradadoParaEmpezar,
  fondoDeLaVentana,
  fuenteCss,
  temaDeLaApariencia,
  type Apariencia,
  type ParteConTipografia,
} from "../apariencia";
import { TEMAS } from "../colores";
import { HuecoCavado } from "../HuecoCavado";
import { nombreVisibleDeLaCamara } from "../hormigueros/hormigueros";
import { Icono } from "../Icono";
import { useTextos } from "../idioma";
import { MenuContextual } from "../MenuContextual";
import { RuedaDeColores } from "./RuedaDeColores";
import { useOpcionesDeLaCamaraElegida, type OpcionesDeUnaCamara } from "./useOpcionesDeLaCamaraElegida";

/** Pausa tras el último cambio arrastrando (la rueda, un selector de color) antes de guardar, en ms. */
const PAUSA_ANTES_DE_GUARDAR = 400;

type PestanaDeApariencia = "colores" | "tipografia";

interface Props {
  ajustes: Ajustes;
  cambiarAjustes(cambios: Partial<Ajustes>): void;
  camarasDelHormiguero: string[];
  camarasCifradas: string[];
  /** Lo de la cámara abierta, que maneja App (su apariencia propia, entre otras cosas). */
  deLaCamaraAbierta: OpcionesDeUnaCamara;
  mostrarError(error: unknown): void;
}

export function PanelApariencia({ ajustes, cambiarAjustes, camarasDelHormiguero, camarasCifradas, deLaCamaraAbierta, mostrarError }: Props) {
  const textosDeLaInterfaz = useTextos();
  const porCamara = ajustes.apariencia_por_camara;
  // De quién es la apariencia que se cambia: `null` es la de todo el hormiguero.
  const [camaraElegida, setCamaraElegida] = useState<string | null>(porCamara ? ajustes.camara_abierta : null);
  const [pestana, setPestana] = useState<PestanaDeApariencia>("colores");
  const [posicionDelMenu, setPosicionDelMenu] = useState<{ x: number; y: number } | null>(null);
  const [indiceDelColorElegido, setIndiceDelColorElegido] = useState(0);
  const [aparienciaEnCambio, setAparienciaEnCambio] = useState<Apariencia | null>(null);

  const deLaCamara = useOpcionesDeLaCamaraElegida({ ajustes, cambiarAjustes, camaraElegida, deLaCamaraAbierta, mostrarError });
  const esLaDelHormiguero = !porCamara || camaraElegida === null;
  const nombreVisible = (nombreDeLaCamara: string) => nombreVisibleDeLaCamara(nombreDeLaCamara, textosDeLaInterfaz.entrada);
  const laCamaraUsaLaDelHormiguero = !esLaDelHormiguero && deLaCamara.apariencia === null;
  const aparienciaGuardada = esLaDelHormiguero ? aparienciaDeLosAjustes(ajustes) : deLaCamara.apariencia;
  const apariencia = aparienciaEnCambio ?? aparienciaGuardada ?? aparienciaDeLosAjustes(ajustes);
  // Si lo que se cambia es lo que se ve ahora en la ventana (si no, solo cambia la vista previa).
  const esLaQueSeVe = esLaDelHormiguero
    ? !porCamara || deLaCamaraAbierta.apariencia === null
    : camaraElegida === ajustes.camara_abierta && !laCamaraUsaLaDelHormiguero;

  /** Guarda una apariencia donde corresponde: en los ajustes o en los datos de la cámara elegida. */
  const guardar = useCallback(
    (aparienciaNueva: Apariencia) => {
      if (esLaDelHormiguero) cambiarAjustes(ajustesConLaApariencia(aparienciaNueva));
      else deLaCamara.cambiarApariencia(aparienciaNueva);
    },
    [esLaDelHormiguero, cambiarAjustes, deLaCamara],
  );

  // Un cambio que todavía no se guardó (se arrastra): qué y dónde, para guardarlo si se cierra antes.
  const pendiente = useRef<{ temporizador: ReturnType<typeof setTimeout>; guardarlo(): void } | null>(null);
  const guardarLoPendienteYa = () => {
    if (!pendiente.current) return;
    clearTimeout(pendiente.current.temporizador);
    pendiente.current.guardarlo();
    pendiente.current = null;
  };
  const guardarAlCerrar = useRef(guardarLoPendienteYa);
  guardarAlCerrar.current = guardarLoPendienteYa;
  useEffect(() => () => guardarAlCerrar.current(), []);

  /**
   * Cambia la apariencia: se ve al instante (en la ventana, si es la que se ve, y en la vista
   * previa) y se guarda enseguida o, si se está arrastrando (`conPausa`), tras una pausa.
   */
  const cambiarApariencia = (aparienciaNueva: Apariencia, conPausa = false) => {
    if (laCamaraUsaLaDelHormiguero) return;
    if (esLaQueSeVe) aplicarApariencia(aparienciaNueva);
    if (pendiente.current) clearTimeout(pendiente.current.temporizador);
    pendiente.current = null;
    if (!conPausa) {
      setAparienciaEnCambio(null);
      return guardar(aparienciaNueva);
    }
    setAparienciaEnCambio(aparienciaNueva);
    const guardarlo = () => {
      guardar(aparienciaNueva);
      setAparienciaEnCambio(null);
    };
    pendiente.current = {
      guardarlo,
      temporizador: setTimeout(() => {
        pendiente.current = null;
        guardarlo();
      }, PAUSA_ANTES_DE_GUARDAR),
    };
  };

  /** Elige de quién es la apariencia que se cambia (antes, guarda lo que quedó pendiente). */
  const elegirCamara = (nombreDeLaCamara: string | null) => {
    guardarLoPendienteYa();
    setAparienciaEnCambio(null);
    setIndiceDelColorElegido(0);
    setCamaraElegida(nombreDeLaCamara);
  };

  /** Prende o apaga «Cada cámara con su apariencia»: al prenderlo, empieza en la cámara abierta. */
  const cambiarPorCamara = () => {
    elegirCamara(porCamara ? null : ajustes.camara_abierta);
    cambiarAjustes({ apariencia_por_camara: !porCamara });
  };

  /** Le da a la cámara elegida su propia apariencia (una copia de la del hormiguero) o se la quita. */
  const cambiarAparienciaPropia = (laTiene: boolean) => {
    guardarLoPendienteYa();
    deLaCamara.cambiarApariencia(laTiene ? aparienciaDeLosAjustes(ajustes) : null);
  };

  const abrirOCerrarMenu = (boton: HTMLElement) => {
    if (posicionDelMenu) return setPosicionDelMenu(null);
    const rectangulo = boton.getBoundingClientRect();
    setPosicionDelMenu({ x: rectangulo.left, y: rectangulo.bottom + 8 });
  };

  const nombreDeLaCamaraElegida = camaraElegida === null ? textosDeLaInterfaz.todoElHormiguero : nombreVisible(camaraElegida);
  const ayudaDelAlcance = !porCamara
    ? textosDeLaInterfaz.aparienciaDeTodoAyuda
    : camaraElegida === null
      ? textosDeLaInterfaz.aparienciaDeTodoConCamarasAyuda
      : camaraElegida !== ajustes.camara_abierta
        ? textosDeLaInterfaz.aparienciaDeOtraCamara(nombreDeLaCamaraElegida)
        : null;

  return (
    <div className="apariencia">
      <div className="apariencia-cabecera">
        <h1>{textosDeLaInterfaz.areas.apariencia}</h1>
        <label className="apariencia-por-camara">
          {textosDeLaInterfaz.aparienciaPorCamara}
          <Interruptor estaActivo={porCamara} nombre={textosDeLaInterfaz.aparienciaPorCamara} alCambiar={cambiarPorCamara} />
        </label>
      </div>

      <div className="apariencia-alcance">
        <div className="apariencia-de-quien">
          <HuecoCavado forma="camara" irregularidad={3.4} className={`apariencia-hueco${posicionDelMenu ? " abierto" : ""}`}>
            {porCamara ? (
              <button
                type="button"
                className="apariencia-camara-boton"
                aria-haspopup="listbox"
                aria-expanded={Boolean(posicionDelMenu)}
                aria-label={textosDeLaInterfaz.elegirDeQuienEsLaApariencia}
                onMouseDown={(evento) => evento.stopPropagation()}
                onClick={(evento) => abrirOCerrarMenu(evento.currentTarget)}
              >
                <span className="apariencia-camara-nombre">
                  <small>{camaraElegida === null ? textosDeLaInterfaz.aparienciaDe : textosDeLaInterfaz.aparienciaDeLaCamara}</small>
                  <b>{nombreDeLaCamaraElegida}</b>
                </span>
                <Icono nombreDelIcono="chevrons-up-down" tamanoEnPixeles={14} />
              </button>
            ) : (
              <div className="apariencia-camara-boton">
                <span className="apariencia-camara-nombre">
                  <small>{textosDeLaInterfaz.aparienciaDe}</small>
                  <b>{textosDeLaInterfaz.todoElHormiguero}</b>
                </span>
              </div>
            )}
          </HuecoCavado>
          {porCamara && camaraElegida !== null && (
            <label className="apariencia-propia">
              <Interruptor estaActivo={!laCamaraUsaLaDelHormiguero} nombre={textosDeLaInterfaz.aparienciaPropia} alCambiar={cambiarAparienciaPropia} pequeno />
              {textosDeLaInterfaz.aparienciaPropia}
            </label>
          )}
          {ayudaDelAlcance && <p className="ajuste-ayuda">{ayudaDelAlcance}</p>}
          {posicionDelMenu && (
            <MenuContextual
              x={posicionDelMenu.x}
              y={posicionDelMenu.y}
              alCerrar={() => setPosicionDelMenu(null)}
              opciones={[
                { texto: textosDeLaInterfaz.todoElHormiguero, estaMarcada: camaraElegida === null, alElegir: () => elegirCamara(null) },
                ...camarasDelHormiguero.map((nombreDeLaCamara, posicion) => ({
                  texto: nombreDeLaCamara === ajustes.camara_abierta ? `${nombreVisible(nombreDeLaCamara)} · ${textosDeLaInterfaz.abiertaAhora}` : nombreVisible(nombreDeLaCamara),
                  estaMarcada: nombreDeLaCamara === camaraElegida,
                  icono: camarasCifradas.includes(nombreDeLaCamara) ? "lock" : undefined,
                  vaSeparadaDeLaAnterior: posicion === 0,
                  alElegir: () => elegirCamara(nombreDeLaCamara),
                })),
              ]}
            />
          )}
        </div>
        <VistaPrevia apariencia={apariencia} nombreDeLaCamara={camaraElegida === null ? nombreVisible(ajustes.camara_abierta ?? "") : nombreDeLaCamaraElegida} />
      </div>

      <div className="editor-pestanas" role="tablist" aria-label={textosDeLaInterfaz.areas.apariencia}>
        {(["colores", "tipografia"] as const).map((pestanaPosible) => (
          <button
            key={pestanaPosible}
            type="button"
            role="tab"
            aria-selected={pestanaPosible === pestana}
            className={`editor-pestana${pestanaPosible === pestana ? " elegida" : ""}`}
            onClick={() => setPestana(pestanaPosible)}
          >
            {textosDeLaInterfaz.pestanasDeApariencia[pestanaPosible]}
          </button>
        ))}
      </div>

      {laCamaraUsaLaDelHormiguero && (
        <div className="apariencia-heredada-aviso">
          <span>{textosDeLaInterfaz.usaLaDelHormiguero(nombreDeLaCamaraElegida)}</span>
          <button type="button" onClick={() => cambiarAparienciaPropia(true)}>{textosDeLaInterfaz.darleSuPropiaApariencia}</button>
        </div>
      )}

      <div className={`apariencia-contenido${laCamaraUsaLaDelHormiguero ? " heredada" : ""}`} inert={laCamaraUsaLaDelHormiguero}>
        {pestana === "colores" ? (
          <PestanaDeColores
            apariencia={apariencia}
            cambiarApariencia={cambiarApariencia}
            indiceDelColorElegido={indiceDelColorElegido}
            setIndiceDelColorElegido={setIndiceDelColorElegido}
          />
        ) : (
          <PestanaDeTipografia apariencia={apariencia} cambiarApariencia={cambiarApariencia} />
        )}
      </div>
    </div>
  );
}

interface PropsDeUnaPestana {
  apariencia: Apariencia;
  cambiarApariencia(aparienciaNueva: Apariencia, conPausa?: boolean): void;
}

/** Pestaña «Colores»: tema, fondo (de un color o en degradado) y colores del texto. */
function PestanaDeColores({
  apariencia,
  cambiarApariencia,
  indiceDelColorElegido,
  setIndiceDelColorElegido,
}: PropsDeUnaPestana & { indiceDelColorElegido: number; setIndiceDelColorElegido(indice: number): void }) {
  const textosDeLaInterfaz = useTextos();
  const temaElegido = temaDeLaApariencia(apariencia);
  const conDegradado = apariencia.fondo_propio !== null;

  return (
    <>
      <div className="ajuste">
        <div className="ajuste-titulo">{textosDeLaInterfaz.tema}</div>
        <div className="ajuste-temas">
          {TEMAS.map((tema) => (
            <button
              key={tema.id}
              type="button"
              aria-pressed={tema.id === temaElegido}
              className={`ajuste-tema${tema.id === temaElegido ? " elegido" : ""}`}
              style={{ background: tema.colores.fondo, color: tema.colores.texto }}
              onClick={() => {
                setIndiceDelColorElegido(0);
                cambiarApariencia(aparienciaConTema(apariencia, tema.id));
              }}
            >
              <span className="ajuste-tema-punto" style={{ background: tema.colores.acento }} />
              {textosDeLaInterfaz.nombresTemas[tema.id]}
            </button>
          ))}
        </div>
      </div>

      <div className="ajuste">
        <div className="apariencia-fila-titulo">
          <span className="ajuste-titulo">{textosDeLaInterfaz.fondoTitulo}</span>
          <div className="apariencia-segmentos" role="radiogroup" aria-label={textosDeLaInterfaz.tipoDeFondo}>
            {(["solido", "degradado"] as const).map((tipo) => {
              const estaElegido = (tipo === "degradado") === conDegradado;
              return (
                <button
                  key={tipo}
                  type="button"
                  role="radio"
                  aria-checked={estaElegido}
                  className={estaElegido ? "elegido" : ""}
                  onClick={() => {
                    if (estaElegido) return;
                    setIndiceDelColorElegido(0);
                    cambiarApariencia(
                      tipo === "degradado"
                        ? aparienciaConDegradado(apariencia, degradadoParaEmpezar(apariencia))
                        : aparienciaConFondoSolido(apariencia, { fondo: colorDeLaApariencia(apariencia, "fondo"), "fondo-bajo": colorDeLaApariencia(apariencia, "fondo-bajo") }),
                    );
                  }}
                >
                  {textosDeLaInterfaz.tiposDeFondo[tipo]}
                </button>
              );
            })}
          </div>
        </div>
        {apariencia.fondo_propio ? (
          <>
            <RuedaDeColores
              fondo={apariencia.fondo_propio}
              indiceElegido={Math.min(indiceDelColorElegido, apariencia.fondo_propio.colores.length - 1)}
              alElegirColor={setIndiceDelColorElegido}
              alCambiar={(fondoNuevo) => cambiarApariencia(aparienciaConDegradado(apariencia, fondoNuevo), true)}
              alRestablecer={() => {
                setIndiceDelColorElegido(0);
                cambiarApariencia(aparienciaConTema(apariencia, TEMAS[0].id));
              }}
            />
            <p className="ajuste-ayuda apariencia-nota">{textosDeLaInterfaz.barrasDelDegradado}</p>
          </>
        ) : (
          <div className="apariencia-solidos">
            {(["fondo", "fondo-bajo"] as const).map((nombreDeLaVariable) => (
              <label key={nombreDeLaVariable} className="apariencia-solido">
                <input
                  type="color"
                  className="apariencia-muestra grande"
                  value={colorDeLaApariencia(apariencia, nombreDeLaVariable)}
                  onChange={(evento) => cambiarApariencia(aparienciaConFondoSolido(apariencia, { [nombreDeLaVariable]: evento.target.value }), true)}
                />
                <span className="apariencia-solido-texto">
                  <span>{nombreDeLaVariable === "fondo" ? textosDeLaInterfaz.ventana : textosDeLaInterfaz.barras}</span>
                  <small>{nombreDeLaVariable === "fondo" ? textosDeLaInterfaz.ventanaAyuda : textosDeLaInterfaz.barrasAyuda}</small>
                </span>
                <code>{colorDeLaApariencia(apariencia, nombreDeLaVariable)}</code>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="ajuste">
        <div className="apariencia-fila-titulo">
          <span className="ajuste-titulo">{textosDeLaInterfaz.coloresDelTexto}</span>
          <small className="ajuste-ayuda apariencia-nota">{textosDeLaInterfaz.coloresDelTextoAyuda}</small>
        </div>
        <div className="apariencia-colores-del-texto">
          {VARIABLES_DEL_TEXTO.map((nombreDeLaVariable) => {
            const esAutomatico = !apariencia.colores_fijos.includes(nombreDeLaVariable);
            const color = colorDeLaApariencia(apariencia, nombreDeLaVariable);
            return (
              <div key={nombreDeLaVariable} className="apariencia-color-del-texto">
                <input
                  type="color"
                  className="apariencia-muestra"
                  aria-label={textosDeLaInterfaz.nombresColores[nombreDeLaVariable]}
                  value={color}
                  onChange={(evento) => cambiarApariencia(aparienciaConColorFijo(apariencia, nombreDeLaVariable, evento.target.value), true)}
                />
                <span>{textosDeLaInterfaz.nombresColores[nombreDeLaVariable]}</span>
                <button
                  type="button"
                  className={`apariencia-auto${esAutomatico ? " activo" : ""}`}
                  aria-pressed={esAutomatico}
                  title={esAutomatico ? textosDeLaInterfaz.sigueAlFondo : textosDeLaInterfaz.elegidoAMano}
                  onClick={() =>
                    cambiarApariencia(
                      esAutomatico ? aparienciaConColorFijo(apariencia, nombreDeLaVariable, color) : aparienciaConColorAutomatico(apariencia, nombreDeLaVariable),
                    )
                  }
                >
                  {esAutomatico ? textosDeLaInterfaz.colorAutomatico : textosDeLaInterfaz.colorFijo}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

/** Pestaña «Tipografía»: una fila por parte de la ventana, con su letra, una muestra y el tamaño. */
function PestanaDeTipografia({ apariencia, cambiarApariencia }: PropsDeUnaPestana) {
  const textosDeLaInterfaz = useTextos();
  return (
    <>
      <p className="ajuste-ayuda apariencia-nota">{textosDeLaInterfaz.tipografiaDeLaApp}</p>
      <div className="editor-lista">
        {PARTES_CON_TIPOGRAFIA.map((parte: ParteConTipografia) => {
          const { nombre, ayuda } = textosDeLaInterfaz.partesConTipografia[parte];
          const tipografia = apariencia.tipografia[parte] ?? { fuente: null, tamano: null };
          const tamano = tipografia.tamano ?? TAMANOS_POR_DEFECTO[parte];
          const cambiarTamano = (diferencia: number) =>
            cambiarApariencia(
              aparienciaConTipografia(apariencia, parte, {
                tamano: Math.min(TAMANO_MAXIMO_DE_LA_LETRA, Math.max(TAMANO_MINIMO_DE_LA_LETRA, tamano + diferencia)),
              }),
            );
          const tieneAlgoElegido = tipografia.fuente !== null || tipografia.tamano !== null;
          return (
            <div key={parte} className="editor-fila apariencia-parte">
              <div className="editor-fila-texto">
                <span>{nombre}</span>
                <small>{ayuda}</small>
              </div>
              <span className="apariencia-muestra-de-letra" aria-hidden="true" style={{ fontFamily: fuenteCss(tipografia.fuente) ?? "var(--fuente)" }}>
                Aa
              </span>
              <select
                className="ajuste-select apariencia-fuente"
                aria-label={textosDeLaInterfaz.letraDe(nombre)}
                value={tipografia.fuente ?? ""}
                onChange={(evento) => cambiarApariencia(aparienciaConTipografia(apariencia, parte, { fuente: evento.target.value || null }))}
              >
                <option value="">{textosDeLaInterfaz.nombresFuentes.porDefecto}</option>
                {FUENTES.map((fuente) => (
                  <option key={fuente.id} value={fuente.id}>{textosDeLaInterfaz.nombresFuentes[fuente.id]}</option>
                ))}
              </select>
              <div className="apariencia-tamano" role="group" aria-label={textosDeLaInterfaz.tamanoDe(nombre)}>
                <button type="button" aria-label={textosDeLaInterfaz.masChica} onClick={() => cambiarTamano(-1)}>−</button>
                <span className={tipografia.tamano === null ? "por-defecto" : ""}>{tamano} px</span>
                <button type="button" aria-label={textosDeLaInterfaz.masGrande} onClick={() => cambiarTamano(1)}>+</button>
              </div>
              <button
                type="button"
                className="apariencia-restablecer"
                title={textosDeLaInterfaz.volverALoDePorDefecto}
                aria-label={textosDeLaInterfaz.volverALoDePorDefecto}
                disabled={!tieneAlgoElegido}
                onClick={() => cambiarApariencia(aparienciaConTipografia(apariencia, parte, { fuente: null, tamano: null }))}
              >
                <Icono nombreDelIcono="rotate-ccw" tamanoEnPixeles={14} />
              </button>
            </div>
          );
        })}
      </div>
      <p className="ajuste-ayuda apariencia-nota">{textosDeLaInterfaz.letraDelEditorAutomatica}</p>
    </>
  );
}

/**
 * Vista previa: una Ant en miniatura (barra lateral con la cámara, el editor con un título y un
 * párrafo, y la barra de estado) pintada con la apariencia que se está cambiando.
 */
function VistaPrevia({ apariencia, nombreDeLaCamara }: { apariencia: Apariencia; nombreDeLaCamara: string }) {
  const textosDeLaInterfaz = useTextos();
  const color = (nombreDeLaVariable: string) => colorDeLaApariencia(apariencia, nombreDeLaVariable);
  /** Letra y tamaño (a escala de la miniatura) de una parte. */
  const letraDe = (parte: ParteConTipografia): CSSProperties => {
    const tipografia = apariencia.tipografia[parte];
    return {
      fontFamily: fuenteCss(tipografia?.fuente) ?? "var(--fuente)",
      fontSize: `${Math.round((tipografia?.tamano ?? TAMANOS_POR_DEFECTO[parte]) * 0.72)}px`,
    };
  };
  return (
    <div className="apariencia-vista-previa" role="img" aria-label={textosDeLaInterfaz.vistaPrevia} style={{ background: fondoDeLaVentana(apariencia), color: color("texto") }}>
      <div className="vista-previa-cuerpo">
        <div className="vista-previa-barra" style={{ ...letraDe("barra"), color: color("tenue") }}>
          <div className="vista-previa-camara" style={{ background: color("fondo-bajo"), color: color("titulo") }}>{nombreDeLaCamara || "Ant"}</div>
          <div>01 – El hormiguero</div>
          <div style={{ color: color("titulo"), fontWeight: 700 }}>02 – La lluvia</div>
          <div style={{ color: color("acento"), paddingLeft: 10 }}>La cueva</div>
          <div>03 – La mudanza</div>
        </div>
        <div className="vista-previa-editor">
          <div style={{ ...letraDe("titulos"), color: color("titulo"), fontWeight: 700, lineHeight: 1.3 }}>La lluvia</div>
          <p style={{ ...letraDe("editor"), lineHeight: 1.6 }}>
            Llovió toda la noche sobre el hormiguero. En la cámara más honda,{" "}
            <span style={{ background: color("seleccion") }}>alguien escribía</span> a la luz de una{" "}
            <span style={{ color: color("codigo") }}>`vela`</span>.
          </p>
        </div>
      </div>
      <div className="vista-previa-estado" style={{ ...letraDe("estado"), background: color("fondo-bajo"), color: color("tenue") }}>
        <span>02 – La lluvia.md</span>
        <span>214</span>
      </div>
    </div>
  );
}

/** Interruptor: un botón con `role="switch"`, que se lee y se maneja con el teclado. */
function Interruptor({ estaActivo, nombre, alCambiar, pequeno }: { estaActivo: boolean; nombre: string; alCambiar(estaActivo: boolean): void; pequeno?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={estaActivo}
      aria-label={nombre}
      className={`interruptor${estaActivo ? " activo" : ""}${pequeno ? " pequeno" : ""}`}
      onClick={() => alCambiar(!estaActivo)}
    >
      <span className="interruptor-perilla" />
    </button>
  );
}
