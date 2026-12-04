// Página de prueba de la barra lateral con el selector de cámaras y los fijados (iconos), el menú
// de clic derecho y las ventanitas de Ajustes, «Cámara nueva», «Nota nueva», «Carpeta nueva» y el
// selector de iconos, fuera de Tauri (`pnpm dev`, luego http://localhost:1420/prueba/barra.html).
// Parámetros: `?es` en español, `?ajustes` abre los Ajustes (`?ajustes=atajos` en esa área),
// `?nueva` la ventanita «Cámara nueva», `?nota` la de «Nota nueva», `?carpeta` la de «Carpeta
// nueva», `?menu` el clic derecho de una nota, `?iconos` el selector de iconos, `?globo` muestra el
// globo del primer fijado, `?camaras` despliega el selector de cámaras, `?entrada` abre la
// «Entrada», `?diario` el calendario del modo diario (la tecla D lo activa o apaga, con su animación),
// `?diariotodo` el del diario para todo el hormiguero, `?sinnota` la invitación a crear una nota
// (sin ninguna abierta), `?bloqueada` la cámara cifrada y bloqueada, `?cifrar` la ventanita para
// cifrar una cámara, `?pestanas` notas abiertas en pestañas (y resaltadas en el árbol), `?texto` el
// editor de verdad con un capítulo de ejemplo (de ahí sale la captura del README) y `?captura` (con
// `?ajustes`) deja solo los Ajustes, arriba a la izquierda y a todo su alto y solo con el hormiguero
// y las cámaras de General, para sacar la captura del sitio. `?tareas` muestra la lista de tareas
// (con un `todo.txt` de ejemplo en memoria: los cambios no se guardan) en el lugar del editor;
// `?tareas=borrador` abre además el borrador de una tarea nueva y `?tareas=ayuda` la ayuda.

import { useEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import "../src/App.css";
import { AJUSTES_POR_DEFECTO, opcionesDelEditorDeLaCamara, type Ajustes } from "../src/ajustes";
import { ModalAjustes } from "../src/ajustes/ModalAjustes";
import { aparienciaQueSeVe, aplicarApariencia, type Apariencia } from "../src/apariencia";
import { BarraLateral } from "../src/barraLateral/BarraLateral";
import { CAMARA_DE_ENTRADA } from "../src/hormigueros/hormigueros";
import { NuevaNotaOCarpeta } from "../src/hormigueros/NuevaNotaOCarpeta";
import { InvitacionANotaNueva } from "../src/notasAbiertas/InvitacionANotaNueva";
import { Pestanas } from "../src/notasAbiertas/Pestanas";
import { CifrarCamara } from "../src/hormigueros/CifrarCamara";
import { DesbloquearCamara } from "../src/hormigueros/DesbloquearCamara";
import type { EntradaDelArbol } from "../src/arbolDeCarpetas";
import { ElegirIconoDeFijado } from "../src/barraLateral/ElegirIconoDeFijado";
import { NuevaCamara } from "../src/hormigueros/NuevaCamara";
import { ContextoDeTextos, textosDelIdioma } from "../src/idioma";
import { extraerTitulosDeLaNota } from "../src/titulosDeLaNota";
import { Editor, type ControlDelEditor } from "../src/editor/Editor";
import { crearConfiguracionModoEscritor } from "../src/editor/escritor";
import { VistaDeTareas } from "../src/tareas/VistaDeTareas";
import { opcionesCompletas, type OpcionesDeLasTareas } from "../src/tareas/opcionesDeLasTareas";
import { escribirFecha, fechaDeHoy, interpretarFecha, sumarDias } from "../src/tareas/todoTxt";
import type { AlmacenDeTareas } from "../src/tareas/useListaDeTareas";
import { casillasDelTexto } from "../src/tareas/tareasDeLasNotas";

const parametrosDeLaDireccion = new URLSearchParams(location.search);
const estaEnEspanol = parametrosDeLaDireccion.has("es");
// Nombres del hormiguero y las cámaras de ejemplo en el idioma de la página (así sirven para las
// capturas del sitio en los dos idiomas).
const hormiguero = estaEnEspanol ? "/Users/yo/Documents/Hormiguero" : "/Users/me/Documents/Anthill";
const camaraDeLaNovela = estaEnEspanol ? "Novela" : "Novel";
const camaraCifrada = estaEnEspanol ? "Bóveda" : "Vault";
const abrirLaEntrada = parametrosDeLaDireccion.has("entrada");
const base = abrirLaEntrada ? hormiguero : `${hormiguero}/${camaraDeLaNovela}`;
const camaras = [CAMARA_DE_ENTRADA, camaraDeLaNovela, "Personal", estaEnEspanol ? "Trabajo" : "Work", camaraCifrada];
// Las carpetas y notas de ejemplo, también en el idioma de la página (para la captura del README).
const libro = estaEnEspanol ? "Libro I" : "Book I";
const capitulo1 = `${libro}/${estaEnEspanol ? "01 - El hormiguero" : "01 - The anthill"}.md`;
const capitulo2 = `${libro}/${estaEnEspanol ? "02 - La lluvia" : "02 - The rain"}.md`;
const capitulo3 = `${libro}/${estaEnEspanol ? "03 - La mudanza" : "03 - Moving out"}.md`;
const personajes = estaEnEspanol ? "Personajes" : "Characters";
const reina = `${personajes}/${estaEnEspanol ? "Reina" : "Queen"}.md`;
const ideas = "Ideas.md";
const mapaDelNido = estaEnEspanol ? "Mapa del nido.md" : "Map of the nest.md";
const nota = (ruta: string): EntradaDelArbol => ({ nombre: ruta.split("/").pop()!, ruta: `${base}/${ruta}`, esCarpeta: false, hijos: [] });
const carpeta = (nombre: string, hijos: EntradaDelArbol[]): EntradaDelArbol => ({ nombre, ruta: `${base}/${nombre}`, esCarpeta: true, hijos });
const arbol: EntradaDelArbol[] = [
  carpeta(libro, [nota(capitulo1), nota(capitulo2), nota(capitulo3)]),
  carpeta(personajes, [nota(reina), nota(`${personajes}/Mira.md`)]),
  nota(ideas),
  nota(mapaDelNido),
];
const texto = estaEnEspanol ? "# La lluvia\n\nTexto.\n\n## La cueva\n\nMás texto.\n\n## La salida\n" : "# The rain\n\nText.\n\n## The cave\n\nMore text.\n\n## The way out\n";
const ajustes: Ajustes = {
  ...AJUSTES_POR_DEFECTO,
  idioma: estaEnEspanol ? "es" : "en",
  hormiguero,
  camara_abierta: abrirLaEntrada ? CAMARA_DE_ENTRADA : camaraDeLaNovela,
  // Un atajo cambiado, para ver cómo se marca en Ajustes → Atajos.
  atajos_de_teclado: { mostrar_panel: "CmdOrCtrl+Shift+KeyB" },
};
// Los fijados y sus iconos son datos de la cámara (en `.ant/`); aquí, de ejemplo.
const datosDeLaCamara = {
  fijados: [`${base}/${libro}`, `${base}/${ideas}`, `${base}/${capitulo2}#${estaEnEspanol ? "La cueva" : "The cave"}`, `${base}/${personajes}`, `${base}/Borrado.md`],
  iconos_de_fijados: { [`${base}/${personajes}`]: "drama", [`${base}/${ideas}`]: "lightbulb" },
};
// Con `?fuera`, la nota del editor es de otra cámara y no aparece en la barra lateral.
const notaVisible = {
  id: "a",
  rutaDelArchivo: parametrosDeLaDireccion.has("fuera") ? `${hormiguero}/Personal/Nota de otra cámara.md` : `${base}/${capitulo2}`,
  ultimoTextoConocido: texto,
  tieneCambiosSinGuardar: false,
  textoQueHayEnDisco: texto,
};
const nada = () => {};
// Con `?pestanas`: tres notas abiertas en pestañas (la visible al medio y una nueva sin guardar).
const notasEnPestanas = [
  { ...notaVisible, id: "p1", rutaDelArchivo: `${base}/${capitulo1}` },
  notaVisible,
  { ...notaVisible, id: "p3", rutaDelArchivo: `${base}/${reina}` },
  { ...notaVisible, id: "p4", rutaDelArchivo: null, tieneCambiosSinGuardar: true },
];
const hayPestanas = parametrosDeLaDireccion.has("pestanas");
const hayTareas = parametrosDeLaDireccion.has("tareas");

/** Un día a `dias` de hoy, para que el ejemplo tenga tareas vencidas, de hoy y de la semana. */
const diaDesdeHoy = (dias: number) => escribirFecha(sumarDias(interpretarFecha(fechaDeHoy())!, dias));
const tareasDeEjemplo = (estaEnEspanol
  ? [
    `(A) ${diaDesdeHoy(-6)} Revisar el capítulo 3 +novela @escritorio due:${diaDesdeHoy(-1)}`,
    `  ${diaDesdeHoy(-6)} Cortar la escena de la lluvia +novela`,
    `  ${diaDesdeHoy(-6)} Leerlo en voz alta ::mira +novela`,
    `(B) ${diaDesdeHoy(-3)} Mandar el manuscrito al concurso +novela due:${diaDesdeHoy(0)} note:Tasks/mandar-el-manuscrito.md`,
    `${diaDesdeHoy(-10)} Pagar el arriendo +casa @banco due:${diaDesdeHoy(3)} rec:+1m t:-3d`,
    `(C) ${diaDesdeHoy(-2)} Comprar cuadernos @almacen due:${diaDesdeHoy(9)}`,
    `${diaDesdeHoy(-1)} Llamar a la editorial ::ana @teléfono`,
    `${diaDesdeHoy(-1)} Preparar el taller de cuentos +taller due:${diaDesdeHoy(20)} t:${diaDesdeHoy(14)}`,
    `x ${diaDesdeHoy(-1)} ${diaDesdeHoy(-5)} Ordenar las notas de personajes +novela`,
  ]
  : [
    `(A) ${diaDesdeHoy(-6)} Revise chapter 3 +novel @desk due:${diaDesdeHoy(-1)}`,
    `  ${diaDesdeHoy(-6)} Cut the rain scene +novel`,
    `  ${diaDesdeHoy(-6)} Read it out loud ::mira +novel`,
    `(B) ${diaDesdeHoy(-3)} Send the manuscript to the contest +novel due:${diaDesdeHoy(0)} note:Tasks/send-the-manuscript.md`,
    `${diaDesdeHoy(-10)} Pay rent +home @bank due:${diaDesdeHoy(3)} rec:+1m t:-3d`,
    `(C) ${diaDesdeHoy(-2)} Buy notebooks @store due:${diaDesdeHoy(9)}`,
    `${diaDesdeHoy(-1)} Call the publisher ::ana @phone`,
    `${diaDesdeHoy(-1)} Prepare the short story workshop +workshop due:${diaDesdeHoy(20)} t:${diaDesdeHoy(14)}`,
    `x ${diaDesdeHoy(-1)} ${diaDesdeHoy(-5)} Sort the character notes +novel`,
  ]).join("\n") + "\n";
/** Los archivos de la página de prueba, en memoria (empiezan con el `todo.txt` de ejemplo). */
const archivosEnMemoria = new Map<string, string>([
  [`${base}/Tasks/todo.txt`, tareasDeEjemplo],
  // Notas con casillas, para ver las tareas de las notas en la lista.
  [`${base}/${capitulo2}`, estaEnEspanol
    ? `# La lluvia\n\n- [ ] Revisar los diálogos de la reina +novela\n  - [ ] Cambiar el final de la escena\n- [x] Buscar un nombre para la cueva\n`
    : `# The rain\n\n- [ ] Revise the queen's dialogue +novel\n  - [ ] Change the end of the scene\n- [x] Find a name for the cave\n`],
  [`${base}/${ideas}`, estaEnEspanol ? `- [ ] Leer sobre hormigas cortadoras due:${diaDesdeHoy(2)}\n` : `- [ ] Read about leafcutter ants due:${diaDesdeHoy(2)}\n`],
]);
const almacenEnMemoria: AlmacenDeTareas = {
  leer: async (ruta) => archivosEnMemoria.get(ruta) ?? null,
  escribir: async (ruta, texto) => void archivosEnMemoria.set(ruta, texto),
  crearSiNoExiste: async (ruta, texto) => !archivosEnMemoria.has(ruta) && Boolean(archivosEnMemoria.set(ruta, texto)),
  buscarCasillas: async (carpeta) =>
    [...archivosEnMemoria].filter(([ruta]) => ruta.startsWith(carpeta) && ruta.endsWith(".md")).flatMap(([ruta, texto]) => casillasDelTexto(ruta, texto)),
  marcarCasilla: async (casilla, hecha) => {
    const lineas = (archivosEnMemoria.get(casilla.ruta) ?? "").split("\n");
    if (lineas[casilla.numeroDeLinea] !== casilla.linea) throw new Error("casilla-cambiada");
    lineas[casilla.numeroDeLinea] = casilla.linea.replace(/\[[ xX]\]/, hecha ? "[x]" : "[ ]");
    archivosEnMemoria.set(casilla.ruta, lineas.join("\n"));
  },
};

/** La lista de tareas de ejemplo, con sus opciones en memoria. */
function TareasDePrueba() {
  const [opciones, setOpciones] = useState<OpcionesDeLasTareas>(opcionesCompletas({ tareas_de_las_notas: true }));
  useEffect(() => {
    const queAbrir = parametrosDeLaDireccion.get("tareas");
    if (!queAbrir) return;
    setTimeout(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: queAbrir === "borrador" ? "n" : queAbrir === "ayuda" ? "?" : queAbrir })), 150);
  }, []);
  return (
    <VistaDeTareas
      carpetaDeLasTareas={`${base}/Tasks`}
      carpetaDeLosEnlaces={base}
      nombreDelLugar={camaraDeLaNovela}
      subcarpetaDeLasNotasNuevas="Tasks"
      notasConCasillas={{ carpeta: base, soloNotasSueltas: false }}
      almacen={almacenEnMemoria}
      opciones={opciones}
      cambiarOpciones={(cambios) => setOpciones((anteriores) => ({ ...anteriores, ...cambios }))}
      alAbrirNota={nada}
      alCerrar={nada}
      alFallar={(error) => console.error(error)}
    />
  );
}

/**
 * La barra lateral de ejemplo. La tecla D activa o apaga el modo diario, como al cambiar a una
 * cámara con o sin diario: sirve para ver cómo se pliega y despliega el calendario.
 */
function BarraDePrueba() {
  const [modoDiarioActivo, setModoDiarioActivo] = useState(parametrosDeLaDireccion.has("diario"));
  useEffect(() => {
    const alPulsarTecla = (evento: KeyboardEvent) => {
      if (evento.key.toLowerCase() === "d" && !(evento.target instanceof HTMLInputElement)) setModoDiarioActivo((estaActivo) => !estaActivo);
    };
    window.addEventListener("keydown", alPulsarTecla);
    return () => window.removeEventListener("keydown", alPulsarTecla);
  }, []);
  return (
    <BarraLateral
      carpetaDeLaCamara={base}
      nombreDeLaCamaraAbierta={ajustes.camara_abierta}
      laCamaraEsLaEntrada={abrirLaEntrada}
      laCamaraEstaBloqueada={parametrosDeLaDireccion.has("bloqueada")}
      camarasDelHormiguero={camaras}
      camarasCifradas={[camaraCifrada]}
      alBloquearLaCamara={null}
      arbolDeLaCamara={abrirLaEntrada ? arbol.filter((entrada) => !entrada.esCarpeta) : arbol}
      clavesDeFijados={datosDeLaCamara.fijados}
      iconosElegidosPorFijado={datosDeLaCamara.iconos_de_fijados}
      modoDiarioActivo={modoDiarioActivo}
      diarioParaTodoElHormiguero={
        parametrosDeLaDireccion.has("diariotodo")
          ? { carpeta: `${hormiguero}/Daily`, entradas: [{ nombre: "2026-11-03.md", ruta: `${hormiguero}/Daily/2026-11-03.md`, esCarpeta: false, hijos: [] }] }
          : null
      }
      notaVisible={notaVisible}
      rutasDeLasNotasAbiertas={hayPestanas ? new Set(notasEnPestanas.flatMap((nota) => (nota.rutaDelArchivo ? [nota.rutaDelArchivo] : []))) : null}
      titulosDeLaNotaVisible={extraerTitulosDeLaNota(texto)}
      indiceDelTituloConElCursor={1}
      anchoEnPixeles={240}
      alCambiarAncho={nada}
      alAbrirNotaDeArchivo={nada}
      alAbrirCapitulo={nada}
      alAbrirNotaDelDia={nada}
      alSaltarATitulo={nada}
      alFijar={nada}
      alQuitarFijado={nada}
      alCambiarIconoDeFijado={nada}
      alAbrirCamara={nada}
      alPedirCamaraNueva={nada}
      alPedirCrear={nada}
      carpetaRecienCreada={null}
      tareas={{ estanAbiertas: hayTareas, cuantasAbiertas: 7, alTocar: nada, rutasQueNoSeMuestran: [`${base}/Tasks`] }}
      alAbrirAjustes={nada}
    />
  );
}

/** Capítulo de ejemplo para `?texto`, en el idioma de la página. */
const capituloDeEjemplo = estaEnEspanol
  ? `# La lluvia

Llovió toda la noche sobre el hormiguero. En la cámara más honda, Mira escribía a la luz de una vela, y cada gota que caía arriba sonaba como un paso.

—¿Otra vez despierta? —preguntó la reina desde el túnel.

—Si no lo escribo ahora, mañana ya no me acuerdo.

## La cueva

La cueva olía a tierra mojada. Antes de dormir, Mira repasó lo que faltaba:

- [x] Sellar la entrada norte
- [x] Subir las semillas al segundo piso
- [ ] Avisar a las obreras del ala este

Afuera, la lluvia seguía **sin prisa**, como si tuviera *toda la noche* por delante.
`
  : `# The rain

It rained all night over the anthill. In the deepest chamber, Mira was writing by candlelight, and every drop that fell above sounded like a footstep.

“Awake again?” the queen asked from the tunnel.

“If I don’t write it now, I won’t remember it tomorrow.”

## The cave

The cave smelled of wet earth. Before going to sleep, Mira went over what was left:

- [x] Seal the north entrance
- [x] Carry the seeds up to the second floor
- [ ] Tell the workers in the east wing

Outside, the rain kept going **in no hurry**, as if it had *the whole night* ahead of it.
`;

/** El editor de verdad (CodeMirror, con las opciones del escritor) mostrando el capítulo de ejemplo. */
function EditorDePrueba() {
  const controlDelEditor = useRef<ControlDelEditor>(null);
  const opcionesDelEditor = opcionesDelEditorDeLaCamara({}, ajustes);
  const configuracionDelEditor = useMemo(
    () => ({ opciones: opcionesDelEditor, escritor: crearConfiguracionModoEscritor(opcionesDelEditor, estaEnEspanol ? "es" : "en") }),
    [],
  );
  // El cursor al final, en una línea sin marcas: así el título se ve sin su `#`.
  useEffect(() => {
    controlDelEditor.current?.mostrarNota("capitulo-de-ejemplo", capituloDeEjemplo);
    controlDelEditor.current?.llevarCursorA(capituloDeEjemplo.length);
  }, []);
  return (
    <Editor
      ref={controlDelEditor}
      alCambiarTexto={nada}
      alMoverCursor={nada}
      configuracionDelEditor={configuracionDelEditor}
      anchoDelTexto={null}
      rutaDeLaNotaVisible={null}
      carpetaDelHormiguero={null}
      alPegarImagenes={nada}
      estaOculto={false}
    />
  );
}

/**
 * Los Ajustes con sus propios ajustes en memoria, así se pueden probar (Apariencia cambia de
 * verdad los colores de la página). Nada se guarda.
 */
function AjustesDePrueba() {
  const [ajustesDeLaPrueba, setAjustesDeLaPrueba] = useState(ajustes);
  const [aparienciaDeLaAbierta, setAparienciaDeLaAbierta] = useState<Apariencia | null>(null);
  useEffect(() => aplicarApariencia(aparienciaQueSeVe(ajustesDeLaPrueba, aparienciaDeLaAbierta)), [ajustesDeLaPrueba, aparienciaDeLaAbierta]);
  return <ModalAjustes ajustes={ajustesDeLaPrueba} cambiarAjustes={(cambios) => setAjustesDeLaPrueba((anteriores) => ({ ...anteriores, ...cambios }))} camarasDelHormiguero={camaras} camarasIgnoradas={["Adjuntos"]} alIgnorarCamara={nada} alAbrirCamara={nada} alElegirHormiguero={nada} alRenombrarCamara={async () => {}} alPedirCamaraNueva={nada} camarasCifradas={[camaraCifrada]} alPedirCifrado={nada} opcionesDelEditor={opcionesDelEditorDeLaCamara({}, ajustes)} cambiarOpcionesDelEditor={nada} modoDiarioDeLaCamara={parametrosDeLaDireccion.has("diario")} cambiarModoDiario={nada} modoTareasDeLaCamara={hayTareas} cambiarModoTareas={nada} opcionesDeTareasDeLaCamara={opcionesCompletas({ tareas_de_las_notas: true })} cambiarOpcionesDeTareasDeLaCamara={nada} opcionesDeTareasDelHormiguero={opcionesCompletas(null)} cambiarOpcionesDeTareasDelHormiguero={nada} aparienciaDeLaCamara={aparienciaDeLaAbierta} cambiarAparienciaDeLaCamara={setAparienciaDeLaAbierta} mostrarError={nada} alCerrar={nada} areaInicial={parametrosDeLaDireccion.get("ajustes") ?? undefined} />;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <ContextoDeTextos.Provider value={textosDelIdioma(ajustes.idioma)}>
    <main className="app">
      <div className="arrastre" style={{ paddingLeft: 240 }}>
        {hayPestanas && <Pestanas notasAbiertas={notasEnPestanas} idDeLaNotaVisible={notaVisible.id} alMostrarNota={nada} alCerrarNota={nada} />}
      </div>
      <div className="cuerpo">
        <BarraDePrueba />
        {parametrosDeLaDireccion.has("bloqueada") ? (
          <DesbloquearCamara nombreDeLaCamara={camaraDeLaNovela} alDesbloquear={async () => {}} />
        ) : parametrosDeLaDireccion.has("sinnota") ? (
          <InvitacionANotaNueva nombreDeLaCamara={camaraDeLaNovela} atajoDeNotaNueva="⌘N" alCrearNotaNueva={nada} />
        ) : hayTareas ? (
          <TareasDePrueba />
        ) : parametrosDeLaDireccion.has("texto") ? (
          <EditorDePrueba />
        ) : (
          <div className="editor" />
        )}
      </div>
      <footer className="estado"><span>{capitulo2.split("/").pop()}</span><span /></footer>
    </main>
    {parametrosDeLaDireccion.has("ajustes") && <AjustesDePrueba />}
    {parametrosDeLaDireccion.has("nueva") && <NuevaCamara carpetaDelHormiguero={hormiguero} camarasDelHormiguero={camaras} alCavarCamara={nada} alCerrar={nada} />}
    {parametrosDeLaDireccion.has("nota") && <NuevaNotaOCarpeta queSeCrea="nota" carpetaDondeCrearla={`${base}/${libro}`} lugarVisible={`${camaraDeLaNovela} / ${libro}`} alCrear={nada} alCerrar={nada} />}
    {parametrosDeLaDireccion.has("carpeta") && <NuevaNotaOCarpeta queSeCrea="carpeta" carpetaDondeCrearla={base} lugarVisible={camaraDeLaNovela} alCrear={nada} alCerrar={nada} />}
    {parametrosDeLaDireccion.has("cifrar") && (
      <CifrarCamara queSeHace="cifrar" nombreDeLaCamara="Contraseñas" alConfirmar={async () => {}} alCerrar={nada} />
    )}
    {parametrosDeLaDireccion.has("iconos") && <ElegirIconoDeFijado x={120} y={90} iconoActual="drama" alElegirIcono={nada} alCerrar={nada} />}
  </ContextoDeTextos.Provider>,
);

// Simula pasar el mouse por el primer fijado, para ver su globo.
if (parametrosDeLaDireccion.has("globo")) {
  setTimeout(() => document.querySelectorAll(".fijado")[2]?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })), 100);
}

// En las capturas sin ventana la animación de los menús no avanza: se apaga para verlos enteros.
if (parametrosDeLaDireccion.has("menu") || parametrosDeLaDireccion.has("camaras")) {
  document.head.insertAdjacentHTML("beforeend", "<style>.menu-contextual { animation: none; }</style>");
}

// Abre el clic derecho de la última nota del árbol, para ver el menú.
if (parametrosDeLaDireccion.has("menu")) {
  setTimeout(() => {
    const filaDeLaCarpeta = [...document.querySelectorAll<HTMLElement>(".barra-nota")].pop();
    const rectangulo = filaDeLaCarpeta?.getBoundingClientRect();
    filaDeLaCarpeta?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: (rectangulo?.left ?? 0) + 40, clientY: (rectangulo?.top ?? 0) + 10 }));
  }, 100);
}

// Despliega el selector de cámaras, para ver la lista.
if (parametrosDeLaDireccion.has("camaras")) {
  setTimeout(() => document.querySelector<HTMLElement>(".selector-de-camara")?.click(), 100);
}

// Para la captura de los Ajustes del sitio: sin la ventana de atrás ni el fondo oscuro, sin la
// cabecera, las áreas, el título ni el idioma (solo el hormiguero y las cámaras), y con el panel a
// todo su alto (sin scroll), así se ven todas las cámaras.
if (parametrosDeLaDireccion.has("captura")) {
  document.head.insertAdjacentHTML(
    "beforeend",
    `<style>
      body { background: transparent; }
      body > #root > main { display: none; }
      .modal-fondo { position: static; padding: 0; background: none; display: block; }
      .modal { box-shadow: none; }
      .ajustes { width: 540px; height: auto; max-height: none; }
      .ajustes-cabecera, .ajustes-areas, .ajustes-panel > h1, .ajustes-panel > .ajuste:first-of-type { display: none; }
      .ajustes-panel > .ajuste:nth-of-type(4) { display: none; }
      .ajustes-panel { overflow: visible; padding-top: 22px; }
    </style>`,
  );
}
