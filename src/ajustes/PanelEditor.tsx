// Área «Editor» de los Ajustes: lo que es de cada cámara. Arriba de todo, qué cámara se configura
// (empieza en la abierta; se puede elegir otra sin abrirla, ver `useOpcionesDeLaCamaraElegida`) y
// un buscador. Debajo, los presets como una fila de chips («Empezar como») y las opciones en
// pestañas (Diario, Escritura, Página, Markdown, Código), cada una con cuántas tiene activas. Cada
// opción es una fila con su nombre, una línea de ayuda o un ejemplo (lo que se escribe → cómo
// queda) y un interruptor. El buscador filtra entre todas las pestañas a la vez: sirve cuando haya
// muchas más opciones. El ancho del texto va aparte, porque es de este computador y no de la cámara.

import { useState, type ReactNode } from "react";
import { PRESETS_DEL_EDITOR, presetQueCoincide, type Ajustes, type OpcionesDelEditor, type PresetDelEditor } from "../ajustes";
import { NOMBRE_DE_LA_CARPETA_DEL_DIARIO } from "../diario";
import { nombreVisibleDeLaCamara } from "../hormigueros/hormigueros";
import { Icono } from "../Icono";
import { idiomaValido, useTextos } from "../idioma";
import { MenuContextual } from "../MenuContextual";
import { useOpcionesDeLaCamaraElegida, type OpcionesDeUnaCamara } from "./useOpcionesDeLaCamaraElegida";

/** Anchos máximos que se ofrecen para la columna de texto, en píxeles. */
export const ANCHOS_DEL_TEXTO_EN_PIXELES = [480, 640, 800, 1000, 1200];

const PRESETS: PresetDelEditor[] = ["escritor", "programador", "simple"];
const PESTANAS = ["diario", "escritura", "pagina", "markdown", "codigo"] as const;
type Pestana = (typeof PESTANAS)[number];

/** Opciones del editor que se prenden o apagan (todas menos el estilo de comillas). */
type OpcionQueSePrende = Exclude<keyof OpcionesDelEditor, "estilo_de_comillas">;

/** Una fila del panel: su opción, en qué pestaña va, su nombre y su ayuda o su ejemplo. */
interface FilaDeOpcion {
  opcion: OpcionQueSePrende;
  pestana: Exclude<Pestana, "diario">;
  nombre: string;
  ayuda?: string;
  /** Lo que se escribe y cómo queda. */
  ejemplo?: [string, string];
}

/** Para buscar sin que importen mayúsculas ni tildes («codigo» encuentra «Código»). */
const paraBuscar = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface Props {
  ajustes: Ajustes;
  cambiarAjustes(cambios: Partial<Ajustes>): void;
  /** Cámaras del hormiguero que se pueden elegir. */
  camarasDelHormiguero: string[];
  camarasCifradas: string[];
  /** Lo de la cámara abierta, que maneja App (sus datos de `.ant/` en memoria). */
  deLaCamaraAbierta: OpcionesDeUnaCamara;
  mostrarError(error: unknown): void;
}

export function PanelEditor({ ajustes, cambiarAjustes, camarasDelHormiguero, camarasCifradas, deLaCamaraAbierta, mostrarError }: Props) {
  const textosDeLaInterfaz = useTextos();
  const [camaraElegida, setCamaraElegida] = useState(ajustes.camara_abierta);
  const [pestanaElegida, setPestanaElegida] = useState<Pestana>("escritura");
  const [consulta, setConsulta] = useState("");
  const [posicionDelMenu, setPosicionDelMenu] = useState<{ x: number; y: number } | null>(null);

  const hayCamara = camaraElegida !== null && Boolean(ajustes.hormiguero);
  const { opcionesDelEditor, cambiarOpcionesDelEditor, modoDiario, cambiarModoDiario } = useOpcionesDeLaCamaraElegida({
    ajustes,
    cambiarAjustes,
    camaraElegida,
    deLaCamaraAbierta,
    mostrarError,
  });
  const nombreVisible = (nombreDeLaCamara: string) => nombreVisibleDeLaCamara(nombreDeLaCamara, textosDeLaInterfaz.entrada);
  const esLaAbierta = camaraElegida === ajustes.camara_abierta;
  const presetElegido = presetQueCoincide(opcionesDelEditor);
  const seUsanComillasLatinas =
    opcionesDelEditor.estilo_de_comillas === "latinas" ||
    (opcionesDelEditor.estilo_de_comillas === "auto" && idiomaValido(ajustes.idioma) === "es");

  const filas: FilaDeOpcion[] = [
    { opcion: "comillas_tipograficas", pestana: "escritura", nombre: textosDeLaInterfaz.comillas, ejemplo: ['"hola"', seUsanComillasLatinas ? "«hola»" : "“hola”"] },
    { opcion: "rayas_de_dialogo", pestana: "escritura", nombre: textosDeLaInterfaz.rayas, ejemplo: ["--", "—"] },
    { opcion: "puntos_suspensivos", pestana: "escritura", nombre: textosDeLaInterfaz.puntos, ejemplo: ["...", "…"] },
    { opcion: "comillas_angulares", pestana: "escritura", nombre: textosDeLaInterfaz.angulares, ejemplo: ["<< >>", "« »"] },
    { opcion: "flechas", pestana: "escritura", nombre: textosDeLaInterfaz.flechas, ejemplo: ["-> <-", "→ ←"] },
    { opcion: "letra_de_libro", pestana: "pagina", nombre: textosDeLaInterfaz.letraLibro, ayuda: textosDeLaInterfaz.letraLibroAyuda },
    { opcion: "corrector_ortografico", pestana: "pagina", nombre: textosDeLaInterfaz.corrector, ayuda: textosDeLaInterfaz.correctorAyuda },
    { opcion: "titulos_sin_almohadillas", pestana: "markdown", nombre: textosDeLaInterfaz.titulosSinAlmohadillas, ejemplo: [`## ${textosDeLaInterfaz.ejemploTitulo}`, textosDeLaInterfaz.ejemploTitulo] },
    { opcion: "enfasis_sin_marcas", pestana: "markdown", nombre: textosDeLaInterfaz.enfasisSinMarcas, ejemplo: [`**${textosDeLaInterfaz.ejemploNegrita}**`, textosDeLaInterfaz.ejemploNegrita] },
    { opcion: "codigo_en_linea_sin_marcas", pestana: "markdown", nombre: textosDeLaInterfaz.codigoEnLineaSinMarcas, ejemplo: [`\`${textosDeLaInterfaz.ejemploCodigo}\``, textosDeLaInterfaz.ejemploCodigo] },
    { opcion: "enlaces_solo_texto", pestana: "markdown", nombre: textosDeLaInterfaz.enlacesSoloTexto, ejemplo: ["[Ant](https://…)", "Ant"] },
    { opcion: "citas_con_linea", pestana: "markdown", nombre: textosDeLaInterfaz.citasConLinea, ejemplo: [`> ${textosDeLaInterfaz.ejemploCita}`, `▏${textosDeLaInterfaz.ejemploCita}`] },
    { opcion: "vinetas_en_listas", pestana: "markdown", nombre: textosDeLaInterfaz.vinetasEnListas, ejemplo: [`- ${textosDeLaInterfaz.ejemploPunto}`, `• ${textosDeLaInterfaz.ejemploPunto}`] },
    { opcion: "casillas_en_tareas", pestana: "markdown", nombre: textosDeLaInterfaz.casillasEnTareas, ejemplo: [`- [ ] ${textosDeLaInterfaz.ejemploTarea}`, `☐ ${textosDeLaInterfaz.ejemploTarea}`] },
    { opcion: "separadores_como_linea", pestana: "markdown", nombre: textosDeLaInterfaz.separadoresComoLinea, ejemplo: ["---", "────"] },
    { opcion: "mostrar_imagenes", pestana: "markdown", nombre: textosDeLaInterfaz.mostrarImagenes, ayuda: textosDeLaInterfaz.mostrarImagenesAyuda },
    { opcion: "cerrar_bloques_de_codigo", pestana: "codigo", nombre: textosDeLaInterfaz.cerrarBloques, ayuda: textosDeLaInterfaz.cerrarBloquesAyuda },
    { opcion: "cerrar_parentesis", pestana: "codigo", nombre: textosDeLaInterfaz.cerrarParentesis, ayuda: textosDeLaInterfaz.cerrarParentesisAyuda },
    { opcion: "marcar_el_par", pestana: "codigo", nombre: textosDeLaInterfaz.marcarElPar, ayuda: textosDeLaInterfaz.marcarElParAyuda },
    { opcion: "fondo_en_bloques_de_codigo", pestana: "codigo", nombre: textosDeLaInterfaz.fondoEnBloques, ayuda: textosDeLaInterfaz.fondoEnBloquesAyuda },
  ];

  const consultaNormalizada = paraBuscar(consulta.trim());
  const hayBusqueda = consultaNormalizada.length > 0;
  const filasVisibles = hayBusqueda
    ? filas.filter((fila) => paraBuscar([fila.nombre, fila.ayuda ?? "", ...(fila.ejemplo ?? [])].join(" ")).includes(consultaNormalizada))
    : filas.filter((fila) => fila.pestana === pestanaElegida);
  const diarioActivo = ajustes.diario_para_todo_el_hormiguero || modoDiario === true;

  /** Abre la lista de cámaras bajo el botón (o la cierra si ya estaba abierta). */
  const abrirOCerrarMenu = (boton: HTMLElement) => {
    if (posicionDelMenu) return setPosicionDelMenu(null);
    const rectangulo = boton.getBoundingClientRect();
    setPosicionDelMenu({ x: rectangulo.left, y: rectangulo.bottom + 4 });
  };

  /** Cuántas opciones de una pestaña están activas, como «3/5» (el diario: sí o no). */
  const cuentaDeLaPestana = (pestana: Pestana) => {
    if (pestana === "diario") return diarioActivo ? textosDeLaInterfaz.si : textosDeLaInterfaz.no;
    const deLaPestana = filas.filter((fila) => fila.pestana === pestana);
    return `${deLaPestana.filter((fila) => opcionesDelEditor[fila.opcion]).length}/${deLaPestana.length}`;
  };

  /** Una línea de ayuda arriba de algunas pestañas. */
  const ayudaDeLaPestana: Partial<Record<Pestana, string>> = {
    escritura: textosDeLaInterfaz.tipografiaAyuda,
    markdown: textosDeLaInterfaz.vistaDelMarkdownAyuda,
  };

  if (!hayCamara) {
    return (
      <>
        <h1>{textosDeLaInterfaz.areas.editor}</h1>
        <p className="ajuste-ayuda">{textosDeLaInterfaz.sinCamaraParaElEditor}</p>
      </>
    );
  }

  return (
    <div className="editor-ajustes">
      <div className="editor-cabecera">
        <h1>{textosDeLaInterfaz.areas.editor}</h1>
        <label className="editor-buscador">
          <Icono nombreDelIcono="search" tamanoEnPixeles={14} />
          <input
            type="search"
            placeholder={textosDeLaInterfaz.buscarOpcion}
            aria-label={textosDeLaInterfaz.buscarOpcion}
            value={consulta}
            onChange={(evento) => setConsulta(evento.target.value)}
          />
        </label>
      </div>

      <div className="editor-camara">
        <button
          type="button"
          className="editor-camara-boton"
          aria-haspopup="listbox"
          aria-expanded={Boolean(posicionDelMenu)}
          aria-label={textosDeLaInterfaz.elegirCamaraDelEditor}
          // Sin esto, el mousedown cerraría la lista abierta y el clic la volvería a abrir.
          onMouseDown={(evento) => evento.stopPropagation()}
          onClick={(evento) => abrirOCerrarMenu(evento.currentTarget)}
        >
          <Icono nombreDelIcono={camarasCifradas.includes(camaraElegida) ? "lock" : "folder"} tamanoEnPixeles={18} />
          <span className="editor-camara-nombre">
            <small>{textosDeLaInterfaz.configurandoLaCamara}</small>
            <b>{nombreVisible(camaraElegida)}</b>
          </span>
          {esLaAbierta && <span className="editor-etiqueta">{textosDeLaInterfaz.abiertaAhora}</span>}
          <Icono nombreDelIcono="chevrons-up-down" tamanoEnPixeles={14} />
        </button>
        <p className="ajuste-ayuda">{esLaAbierta ? textosDeLaInterfaz.ayudaCamaraAbierta : textosDeLaInterfaz.ayudaOtraCamara(nombreVisible(camaraElegida))}</p>
        {posicionDelMenu && (
          <MenuContextual
            x={posicionDelMenu.x}
            y={posicionDelMenu.y}
            alCerrar={() => setPosicionDelMenu(null)}
            opciones={camarasDelHormiguero.map((nombreDeLaCamara) => ({
              texto: nombreDeLaCamara === ajustes.camara_abierta ? `${nombreVisible(nombreDeLaCamara)} · ${textosDeLaInterfaz.abiertaAhora}` : nombreVisible(nombreDeLaCamara),
              estaMarcada: nombreDeLaCamara === camaraElegida,
              icono: camarasCifradas.includes(nombreDeLaCamara) ? "lock" : undefined,
              alElegir: () => setCamaraElegida(nombreDeLaCamara),
            }))}
          />
        )}
      </div>

      <div className="editor-presets" title={textosDeLaInterfaz.presetsDelEditorAyuda}>
        <span>{textosDeLaInterfaz.empezarComo}</span>
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`editor-chip${preset === presetElegido ? " elegido" : ""}`}
            aria-pressed={preset === presetElegido}
            title={textosDeLaInterfaz.presets[preset].ayuda}
            // El estilo de comillas elegido se conserva: el preset no lo cambia.
            onClick={() => cambiarOpcionesDelEditor({ ...PRESETS_DEL_EDITOR[preset], estilo_de_comillas: opcionesDelEditor.estilo_de_comillas })}
          >
            {textosDeLaInterfaz.presets[preset].titulo}
          </button>
        ))}
        {!presetElegido && <span className="editor-personalizado">· {textosDeLaInterfaz.personalizado}</span>}
      </div>

      {hayBusqueda ? (
        <div className="editor-resumen-de-busqueda">{textosDeLaInterfaz.opcionesEncontradas(filasVisibles.length)}</div>
      ) : (
        <div className="editor-pestanas" role="tablist" aria-label={textosDeLaInterfaz.gruposDeOpciones}>
          {PESTANAS.map((pestana) => (
            <button
              key={pestana}
              type="button"
              role="tab"
              aria-selected={pestana === pestanaElegida}
              className={`editor-pestana${pestana === pestanaElegida ? " elegida" : ""}`}
              onClick={() => setPestanaElegida(pestana)}
            >
              {textosDeLaInterfaz.pestanasDelEditor[pestana]}
              <span className="editor-cuenta">{cuentaDeLaPestana(pestana)}</span>
            </button>
          ))}
        </div>
      )}

      <div className="editor-contenido">
        {!hayBusqueda && ayudaDeLaPestana[pestanaElegida] && <p className="ajuste-ayuda">{ayudaDeLaPestana[pestanaElegida]}</p>}

        {!hayBusqueda && pestanaElegida === "diario" && (
          <PestanaDelDiario
            ajustes={ajustes}
            cambiarAjustes={cambiarAjustes}
            nombreDeLaCamara={nombreVisible(camaraElegida)}
            modoDiario={modoDiario}
            cambiarModoDiario={cambiarModoDiario}
          />
        )}

        {filasVisibles.length > 0 && (
          <div className="editor-lista">
            {filasVisibles.map((fila) => (
              <div key={fila.opcion} className="editor-fila">
                <div className="editor-fila-texto">
                  <span>
                    {fila.nombre}
                    {hayBusqueda && <span className="editor-fila-grupo">{textosDeLaInterfaz.pestanasDelEditor[fila.pestana]}</span>}
                  </span>
                  {fila.ayuda && <small>{fila.ayuda}</small>}
                </div>
                {fila.opcion === "comillas_tipograficas" && opcionesDelEditor.comillas_tipograficas && (
                  <select
                    className="ajuste-select"
                    aria-label={textosDeLaInterfaz.comillas}
                    value={opcionesDelEditor.estilo_de_comillas}
                    onChange={(evento) => cambiarOpcionesDelEditor({ estilo_de_comillas: evento.target.value as OpcionesDelEditor["estilo_de_comillas"] })}
                  >
                    {(["auto", "curvas", "latinas"] as const).map((estiloDeComillas) => (
                      <option key={estiloDeComillas} value={estiloDeComillas}>{textosDeLaInterfaz.estiloComillas[estiloDeComillas]}</option>
                    ))}
                  </select>
                )}
                {fila.ejemplo && <code className="editor-ejemplo">{fila.ejemplo[0]} → {fila.ejemplo[1]}</code>}
                <Interruptor
                  estaActivo={opcionesDelEditor[fila.opcion]}
                  nombre={fila.nombre}
                  alCambiar={(estaActivo) => cambiarOpcionesDelEditor({ [fila.opcion]: estaActivo })}
                />
              </div>
            ))}
          </div>
        )}

        {hayBusqueda && filasVisibles.length === 0 && <p className="editor-sin-resultados">{textosDeLaInterfaz.ningunaOpcion(consulta.trim())}</p>}

        {!hayBusqueda && pestanaElegida === "pagina" && (
          <div className="editor-local">
            <div className="editor-fila-texto">
              <label htmlFor="ancho-del-texto">{textosDeLaInterfaz.anchoDelTexto}</label>
              <small>{textosDeLaInterfaz.anchoDelTextoLocal}</small>
            </div>
            <select
              id="ancho-del-texto"
              className="ajuste-select"
              value={ajustes.ancho_del_texto ?? ""}
              onChange={(evento) => cambiarAjustes({ ancho_del_texto: evento.target.value === "" ? null : Number(evento.target.value) })}
            >
              <option value="">{textosDeLaInterfaz.anchoDelTextoAutomatico}</option>
              {ANCHOS_DEL_TEXTO_EN_PIXELES.map((anchoEnPixeles) => (
                <option key={anchoEnPixeles} value={anchoEnPixeles}>{anchoEnPixeles} px</option>
              ))}
              <option value={0}>{textosDeLaInterfaz.anchoDelTextoCompleto}</option>
            </select>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Pestaña «Diario»: uno por cámara o uno para todo el hormiguero (dos tarjetas que se eligen) y,
 * con uno por cámara, el interruptor de la cámara elegida (la «Entrada» no puede tener).
 */
function PestanaDelDiario({ ajustes, cambiarAjustes, nombreDeLaCamara, modoDiario, cambiarModoDiario }: {
  ajustes: Ajustes;
  cambiarAjustes(cambios: Partial<Ajustes>): void;
  nombreDeLaCamara: string;
  modoDiario: boolean | null;
  cambiarModoDiario(estaActivo: boolean): void;
}) {
  const textosDeLaInterfaz = useTextos();
  const elDiarioEsParaTodo = ajustes.diario_para_todo_el_hormiguero;
  const alcances: { paraTodo: boolean; nombre: string; ayuda: string }[] = [
    { paraTodo: false, nombre: textosDeLaInterfaz.diarioPorCamara, ayuda: textosDeLaInterfaz.diarioPorCamaraAyuda },
    { paraTodo: true, nombre: textosDeLaInterfaz.diarioParaTodo, ayuda: textosDeLaInterfaz.diarioParaTodoCorto },
  ];
  let filaDeAbajo: ReactNode;
  if (elDiarioEsParaTodo) {
    filaDeAbajo = (
      <div className="editor-fila">
        <Icono nombreDelIcono="calendar" tamanoEnPixeles={18} />
        <small className="editor-fila-texto">{textosDeLaInterfaz.diarioParaTodoAyuda(<code>{NOMBRE_DE_LA_CARPETA_DEL_DIARIO}</code>)}</small>
      </div>
    );
  } else if (modoDiario === null) {
    filaDeAbajo = <div className="editor-fila"><small className="editor-fila-texto">{textosDeLaInterfaz.entradaSinDiario}</small></div>;
  } else {
    filaDeAbajo = (
      <div className="editor-fila">
        <div className="editor-fila-texto">
          <span>{textosDeLaInterfaz.diarioEnLaCamara(nombreDeLaCamara)}</span>
          <small>
            {textosDeLaInterfaz.diarioAyuda(<code>{NOMBRE_DE_LA_CARPETA_DEL_DIARIO}/2026-11-20.md</code>, <code>{NOMBRE_DE_LA_CARPETA_DEL_DIARIO}</code>)}
          </small>
        </div>
        <Interruptor estaActivo={modoDiario} nombre={textosDeLaInterfaz.diarioEnLaCamara(nombreDeLaCamara)} alCambiar={cambiarModoDiario} />
      </div>
    );
  }
  return (
    <>
      <div className="editor-alcances" role="radiogroup" aria-label={textosDeLaInterfaz.diario}>
        {alcances.map((alcance) => (
          <button
            key={String(alcance.paraTodo)}
            type="button"
            role="radio"
            aria-checked={alcance.paraTodo === elDiarioEsParaTodo}
            className={`editor-alcance${alcance.paraTodo === elDiarioEsParaTodo ? " elegido" : ""}`}
            onClick={() => cambiarAjustes({ diario_para_todo_el_hormiguero: alcance.paraTodo })}
          >
            <b>{alcance.nombre}</b>
            <small>{alcance.ayuda}</small>
          </button>
        ))}
      </div>
      <div className="editor-lista">{filaDeAbajo}</div>
    </>
  );
}

/** Interruptor de una opción: un botón con `role="switch"`, que se lee y se maneja con el teclado. */
function Interruptor({ estaActivo, nombre, alCambiar }: { estaActivo: boolean; nombre: string; alCambiar(estaActivo: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={estaActivo}
      aria-label={nombre}
      className={`interruptor${estaActivo ? " activo" : ""}`}
      onClick={() => alCambiar(!estaActivo)}
    >
      <span className="interruptor-perilla" />
    </button>
  );
}
