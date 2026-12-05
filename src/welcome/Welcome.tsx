// Bienvenida: lo primero que se ve al abrir Ant sin hormiguero o sin cámara abierta (y desde
// Ant → Welcome to Ant…). Tiene el diseño del sitio: un hormiguero en corte, con cámaras unidas
// por un túnel que se recorre hacia la derecha, y abajo una hormiga que avanza y un hoyo por
// cámara. Cada cámara del dibujo es una página:
//   1. Ant, en pocas palabras.
//   2. Tus textos son archivos en tu computador.
//   3. Tu hormiguero: la carpeta de todas tus notas; crearla o elegir una que existe
//      (`ElegirHormiguero`). Al elegirla, sigue sola a la página 4.
//   4. Las cámaras: cada una un contexto (personal, una novela, el trabajo); cavar la primera o
//      abrir una que ya hay (`ElegirCamara`). Al elegirla, la bienvenida se cierra.
// Si ya hay hormiguero pero falta la cámara (por ejemplo, se borró su carpeta), abre en la 4.
// Se avanza con los botones, los hoyos de abajo, la rueda del mouse, el trackpad o las flechas.
// Los bordes cavados y la tierra son los del sitio (`website/src/lib/cavar.ts` y
// `website/src/assets/tierra.svg`), así la app y el sitio se ven iguales.

import { useCallback, useEffect, useRef, useState } from "react";
import { cavarHuecos, dibujarTunel } from "../../website/src/lib/cavar";
import imagenDeLaTierra from "../../website/src/assets/tierra.svg";
import iconoDeAnt from "../../marca/ant-icono.svg";
import { ChooseAnthill } from "../anthill/ChooseAnthill";
import { ChooseChamber } from "../anthill/ChooseChamber";
import { markAsLeftToRight } from "../folderTree";
import { LANGUAGES, Language, useUiText } from "../language";
import { AntDrawing } from "./AntDrawing";
import "./Welcome.css";

interface Props {
  language: Language;
  onChangeLanguage(chosenLanguage: Language): void;
  /** El hormiguero elegido, o `null` si todavía no hay. */
  anthillFolder: string | null;
  /** Cámaras que ya tiene el hormiguero (para ofrecer abrir una). */
  anthillChambers: string[];
  /** Recibe la carpeta del hormiguero creado o elegido en la página 3. */
  onChooseAnthill(anthillFolder: string): void | Promise<void>;
  /** Recibe el nombre de la cámara cavada o elegida en la página 4. */
  onChooseChamber(chamberName: string): void | Promise<void>;
  /** Abre directo en la página de las cámaras (ya hay hormiguero, falta la cámara). */
  startAtChambers?: boolean;
  /** Si ya hay hormiguero y cámara, la bienvenida se puede cerrar sin cambiar nada. */
  onClose?: () => void;
}

/** Cuántas páginas (cámaras del dibujo) tiene la bienvenida. */
const PAGE_COUNT = 4;
/** Número (desde 0) de las páginas del hormiguero y de las cámaras. */
const ANTHILL_PAGE = 2;
const CHAMBERS_PAGE = 3;

/** Pausa tras un paso con la rueda del mouse, para que un giro largo no se salte todas las cámaras. */
const WHEEL_STEP_PAUSE = 650;

export function Welcome(props: Props) {
  const { language, onChangeLanguage, anthillFolder, anthillChambers, onChooseChamber, startAtChambers, onClose } = props;
  const uiText = useUiText();
  const scrollingNest = useRef<HTMLDivElement>(null);
  const chambersRow = useRef<HTMLDivElement>(null);
  const tourAnt = useRef<SVGSVGElement>(null);
  const tourTrack = useRef<HTMLDivElement>(null);
  const tourHoles = useRef<HTMLOListElement>(null);

  // Comparte los bordes cavados con el sitio, pero aquí el túnel va recto por la fila de cámaras.
  useEffect(() => {
    const row = chambersRow.current;
    if (!row) return;
    const stopDiggingHollows = cavarHuecos(row);
    const redrawHorizontalTunnel = () => {
      // Termina en el centro de la última cámara (todas las páginas miden lo mismo).
      const tunnelLength = row.clientWidth * (1 - 0.5 / PAGE_COUNT);
      const tunnelHeight = 70;
      const tunnelCenter = tunnelHeight / 2;
      dibujarTunel(row, [{ vertices: [[0, tunnelCenter], [tunnelLength, tunnelCenter]] }], tunnelLength, tunnelHeight);
    };
    const rowObserver = new ResizeObserver(redrawHorizontalTunnel);
    rowObserver.observe(row);
    return () => {
      stopDiggingHollows();
      rowObserver.disconnect();
    };
  }, []);

  /** Página que se ve ahora (la más cercana al scroll). */
  const visiblePage = () => {
    const nest = scrollingNest.current;
    return nest ? Math.round(nest.scrollLeft / (nest.clientWidth || 1)) : 0;
  };

  /** Lleva el nido hasta la página `numeroDePagina` (desde 0); sin animación si `deInmediato`. */
  const goToPage = useCallback((pageNumber: number, immediately = false) => {
    const nest = scrollingNest.current;
    if (!nest) return;
    const targetPage = Math.max(0, Math.min(PAGE_COUNT - 1, pageNumber));
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nest.scrollTo({ left: targetPage * nest.clientWidth, behavior: immediately || prefersReducedMotion ? "auto" : "smooth" });
  }, []);

  // Si falta solo la cámara, se abre directo en esa página (solo al aparecer, no cada vez que cambia).
  const startedAtChambers = useRef(startAtChambers);
  useEffect(() => {
    if (startedAtChambers.current) goToPage(CHAMBERS_PAGE, true);
  }, [goToPage]);

  // Con un hormiguero ya elegido, la página 3 lo muestra con «Sigue el túnel», y el formulario para
  // usar otra carpeta aparece solo si se pide (si no, no cabe en la cámara).
  const [wantsOtherAnthill, setWantsOtherAnthill] = useState(false);

  /** Guarda el hormiguero elegido y sigue el túnel hasta las cámaras. */
  const chooseAnthillAndContinue = async (chosenFolder: string) => {
    await props.onChooseAnthill(chosenFolder);
    setWantsOtherAnthill(false);
    goToPage(CHAMBERS_PAGE);
  };

  // La rueda del mouse (vertical) pasa de cámara en cámara: un paso por gesto, con una pausa
  // para que un giro largo no se salte todas. El trackpad (horizontal) usa el scroll normal, que
  // se ajusta a cada cámara por `scroll-snap`.
  useEffect(() => {
    const nest = scrollingNest.current;
    if (!nest) return;
    let isPaused = false;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      if (isPaused || Math.abs(event.deltaY) < 4) return;
      isPaused = true;
      setTimeout(() => (isPaused = false), WHEEL_STEP_PAUSE);
      goToPage(visiblePage() + Math.sign(event.deltaY));
    };
    nest.addEventListener("wheel", onWheel, { passive: false });
    return () => nest.removeEventListener("wheel", onWheel);
  }, [goToPage]);

  // Teclado: flechas, Re Pág/Av Pág, Inicio y Fin (salvo mientras se escribe el nombre), y
  // Escape para cerrar si se puede.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || (event.target as Element).closest("input")) return;
      if (["ArrowRight", "ArrowDown", "PageDown"].includes(event.key)) goToPage(visiblePage() + 1);
      else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)) goToPage(visiblePage() - 1);
      else if (event.key === "Home") goToPage(0);
      else if (event.key === "End") goToPage(PAGE_COUNT - 1);
      else if (event.key === "Escape" && onClose) onClose();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToPage, onClose]);

  // La hormiga de abajo avanza según lo recorrido, mira hacia donde va y mueve las patas
  // mientras hay scroll. El hoyo de la página visible se rellena. Todo directo en el DOM, como en
  // el sitio: cambia en cada cuadro del scroll y no hace falta volver a dibujar con React.
  useEffect(() => {
    const nest = scrollingNest.current;
    if (!nest) return;
    let previousScroll = nest.scrollLeft;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const moveTheAnt = () => {
      const ant = tourAnt.current;
      const track = tourTrack.current;
      if (!ant || !track) return;
      const maxScroll = nest.scrollWidth - nest.clientWidth;
      const traveledFraction = maxScroll > 0 ? nest.scrollLeft / maxScroll : 0;
      const scrollRoom = track.clientWidth - ant.getBoundingClientRect().width;
      ant.style.setProperty("--x", `${traveledFraction * scrollRoom}px`);
      if (nest.scrollLeft !== previousScroll) ant.classList.toggle("atras", nest.scrollLeft < previousScroll);
      previousScroll = nest.scrollLeft;
      ant.classList.add("caminando");
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => ant.classList.remove("caminando"), 160);
      const visiblePageNumber = visiblePage();
      tourHoles.current?.querySelectorAll("button").forEach((hole, holeNumber) => {
        hole.toggleAttribute("aria-current", holeNumber === visiblePageNumber);
      });
    };
    nest.addEventListener("scroll", moveTheAnt, { passive: true });
    window.addEventListener("resize", moveTheAnt);
    moveTheAnt();
    tourAnt.current?.classList.remove("caminando");
    return () => {
      nest.removeEventListener("scroll", moveTheAnt);
      window.removeEventListener("resize", moveTheAnt);
      clearTimeout(idleTimer);
    };
  }, []);

  /** Botón para pasar de la página `numeroDePagina` a la siguiente. */
  const continueButtonFrom = (pageNumber: number) => (
    <button className="bienvenida-boton" onClick={() => goToPage(pageNumber + 1)}>
      {uiText.welcomeContinue} <span aria-hidden="true">→</span>
    </button>
  );

  return (
    <div className="bienvenida">
      {/* Superficie: arrastra la ventana; deja lugar a los botones de macOS a la izquierda. */}
      <header className="bienvenida-superficie" data-tauri-drag-region>
        <span className="bienvenida-marca" data-tauri-drag-region>
          <img src={iconoDeAnt} width="28" height="28" alt="" />
          Ant
        </span>
        <nav className="bienvenida-navegacion">
          <span className="bienvenida-idiomas" aria-label={uiText.language}>
            {LANGUAGES.map((availableLanguage, position) => (
              <span key={availableLanguage.id}>
                {position > 0 && <span aria-hidden="true"> / </span>}
                <button
                  aria-current={availableLanguage.id === language || undefined}
                  lang={availableLanguage.id}
                  onClick={() => onChangeLanguage(availableLanguage.id)}
                >
                  {availableLanguage.id.toUpperCase()}
                </button>
              </span>
            ))}
          </span>
          {onClose && (
            <button className="bienvenida-cerrar" onClick={onClose}>{uiText.welcomeBack}</button>
          )}
        </nav>
      </header>

      <div className="bienvenida-nido" ref={scrollingNest} style={{ backgroundImage: `url(${imagenDeLaTierra})` }}>
        <div className="bienvenida-fila" ref={chambersRow}>
          <section className="bienvenida-camara">
            <div className="hueco bienvenida-portada">
              <img className="bienvenida-icono" src={iconoDeAnt} width="150" height="150" alt="" />
              <div>
                <h1>Ant<span>.</span></h1>
                <p className="bienvenida-lema">{uiText.welcomeMotto}</p>
                <p>{uiText.welcomeIntro}</p>
                {continueButtonFrom(0)}
              </div>
            </div>
          </section>

          <section className="bienvenida-camara">
            <div className="hueco">
              <p className="bienvenida-etiqueta">{uiText.welcomeFilesLabel}</p>
              <h2>{uiText.welcomeFilesTitle}</h2>
              <p>{uiText.welcomeFilesText}</p>
              <p className="bienvenida-tenue">{uiText.welcomeFilesNote}</p>
              {continueButtonFrom(1)}
            </div>
          </section>

          <section className="bienvenida-camara">
            <div className="hueco bienvenida-cavar">
              <p className="bienvenida-etiqueta">{uiText.welcomeAnthillLabel}</p>
              <h2>{uiText.welcomeAnthillTitle}</h2>
              <p>{uiText.welcomeAnthillText}</p>
              {/* Si ya hay hormiguero (al volver a la bienvenida), se puede seguir con ese. */}
              {anthillFolder && !wantsOtherAnthill ? (
                <>
                  <div className="bienvenida-elegido">
                    <span>{uiText.welcomeAnthillChosen}</span>
                    <code title={anthillFolder}>{markAsLeftToRight(anthillFolder)}</code>
                  </div>
                  {continueButtonFrom(ANTHILL_PAGE)}
                  <button className="bienvenida-enlace" onClick={() => setWantsOtherAnthill(true)}>
                    {uiText.welcomeUseOtherAnthill}
                  </button>
                </>
              ) : (
                <ChooseAnthill language={language} onChooseFolder={chooseAnthillAndContinue} />
              )}
            </div>
          </section>

          <section className="bienvenida-camara">
            <div className="hueco bienvenida-cavar">
              <p className="bienvenida-etiqueta">{uiText.welcomeChambersLabel}</p>
              <h2>{uiText.welcomeChambersTitle}</h2>
              <p>{uiText.welcomeChambersText}</p>
              {anthillFolder ? (
                <ChooseChamber
                  anthillFolder={anthillFolder}
                  existingChambers={anthillChambers}
                  offerToOpenExisting
                  onChooseChamber={onChooseChamber}
                />
              ) : (
                <>
                  <p className="bienvenida-tenue">{uiText.welcomeMissingAnthill}</p>
                  <button className="bienvenida-boton" onClick={() => goToPage(ANTHILL_PAGE)}>
                    <span aria-hidden="true">←</span> {uiText.welcomeBackToAnthill}
                  </button>
                </>
              )}
              <p className="bienvenida-tenue">{uiText.welcomeChambersNote}</p>
            </div>
          </section>
        </div>
      </div>

      <nav className="bienvenida-recorrido" aria-label={uiText.welcomeTour}>
        <div className="bienvenida-pista" ref={tourTrack}>
          <AntDrawing className="bienvenida-hormiga" ref={tourAnt} />
        </div>
        <ol className="bienvenida-hoyos" ref={tourHoles}>
          {Array.from({ length: PAGE_COUNT }, (_, pageNumber) => (
            <li key={pageNumber}>
              <button aria-label={uiText.welcomePage(pageNumber + 1)} onClick={() => goToPage(pageNumber)} />
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
