// Welcome: the first thing seen when opening Ant without an anthill or without an open chamber
// (and from Ant → Welcome to Ant…). It has the website's design: an anthill in cross-section, with
// chambers joined by a tunnel traveled to the right, and below an ant that walks and a hole per
// chamber. Each chamber of the drawing is a page:
//   1. Ant, in a few words.
//   2. Your texts are files on your computer.
//   3. Your anthill: the folder of all your notes; create it or choose an existing one
//      (`ChooseAnthill`). Once chosen, it moves on by itself to page 4.
//   4. The chambers: each one a context (personal, a novel, work); dig the first one or open an
//      existing one (`ChooseChamber`). Once chosen, the welcome closes.
// If there's already an anthill but the chamber is missing (for example, its folder was deleted),
// it opens on page 4.
// It moves forward with the buttons, the holes below, the mouse wheel, the trackpad or the arrows.
// The dug edges and the soil are the website's (`website/src/lib/cavar.ts` and
// `website/src/assets/tierra.svg`), so the app and the website look the same.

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
  /** The chosen anthill, or `null` if there's none yet. */
  anthillFolder: string | null;
  /** Chambers the anthill already has (to offer opening one). */
  anthillChambers: string[];
  /** Receives the folder of the anthill created or chosen on page 3. */
  onChooseAnthill(anthillFolder: string): void | Promise<void>;
  /** Receives the name of the chamber dug or chosen on page 4. */
  onChooseChamber(chamberName: string): void | Promise<void>;
  /** Opens directly on the chambers page (there's an anthill, the chamber is missing). */
  startAtChambers?: boolean;
  /** If there are already an anthill and a chamber, the welcome can close without changing anything. */
  onClose?: () => void;
}

/** How many pages (chambers of the drawing) the welcome has. */
const PAGE_COUNT = 4;
/** Number (from 0) of the anthill and chambers pages. */
const ANTHILL_PAGE = 2;
const CHAMBERS_PAGE = 3;

/** Pause after a mouse wheel step, so a long spin doesn't skip all the chambers. */
const WHEEL_STEP_PAUSE = 650;

export function Welcome(props: Props) {
  const { language, onChangeLanguage, anthillFolder, anthillChambers, onChooseChamber, startAtChambers, onClose } = props;
  const uiText = useUiText();
  const scrollingNest = useRef<HTMLDivElement>(null);
  const chambersRow = useRef<HTMLDivElement>(null);
  const tourAnt = useRef<SVGSVGElement>(null);
  const tourTrack = useRef<HTMLDivElement>(null);
  const tourHoles = useRef<HTMLOListElement>(null);

  // It shares the dug edges with the website, but here the tunnel goes straight along the row of chambers.
  useEffect(() => {
    const row = chambersRow.current;
    if (!row) return;
    const stopDiggingHollows = cavarHuecos(row);
    const redrawHorizontalTunnel = () => {
      // It ends at the center of the last chamber (all pages are the same size).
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

  /** The page shown now (the closest to the scroll). */
  const visiblePage = () => {
    const nest = scrollingNest.current;
    return nest ? Math.round(nest.scrollLeft / (nest.clientWidth || 1)) : 0;
  };

  /** Takes the nest to page `pageNumber` (from 0); without animation if `immediately`. */
  const goToPage = useCallback((pageNumber: number, immediately = false) => {
    const nest = scrollingNest.current;
    if (!nest) return;
    const targetPage = Math.max(0, Math.min(PAGE_COUNT - 1, pageNumber));
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nest.scrollTo({ left: targetPage * nest.clientWidth, behavior: immediately || prefersReducedMotion ? "auto" : "smooth" });
  }, []);

  // If only the chamber is missing, it opens directly on that page (only on appearing, not every time it changes).
  const startedAtChambers = useRef(startAtChambers);
  useEffect(() => {
    if (startedAtChambers.current) goToPage(CHAMBERS_PAGE, true);
  }, [goToPage]);

  // With an anthill already chosen, page 3 shows it with «Follow the tunnel», and the form to
  // use another folder appears only if asked (otherwise, it doesn't fit in the chamber).
  const [wantsOtherAnthill, setWantsOtherAnthill] = useState(false);

  /** Saves the chosen anthill and follows the tunnel to the chambers. */
  const chooseAnthillAndContinue = async (chosenFolder: string) => {
    await props.onChooseAnthill(chosenFolder);
    setWantsOtherAnthill(false);
    goToPage(CHAMBERS_PAGE);
  };

  // The (vertical) mouse wheel goes from chamber to chamber: one step per gesture, with a pause so
  // a long spin doesn't skip them all. The (horizontal) trackpad uses normal scrolling, which
  // snaps to each chamber with `scroll-snap`.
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

  // Keyboard: arrows, Page Up/Page Down, Home and End (except while typing the name), and
  // Escape to close if possible.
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

  // The ant below moves forward with the distance traveled, faces where it's going and moves its
  // legs while there's scrolling. The visible page's hole fills in. All directly in the DOM, as on
  // the website: it changes on every scroll frame and there's no need to redraw with React.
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
      if (nest.scrollLeft !== previousScroll) ant.classList.toggle("back", nest.scrollLeft < previousScroll);
      previousScroll = nest.scrollLeft;
      ant.classList.add("walking");
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => ant.classList.remove("walking"), 160);
      const visiblePageNumber = visiblePage();
      tourHoles.current?.querySelectorAll("button").forEach((hole, holeNumber) => {
        hole.toggleAttribute("aria-current", holeNumber === visiblePageNumber);
      });
    };
    nest.addEventListener("scroll", moveTheAnt, { passive: true });
    window.addEventListener("resize", moveTheAnt);
    moveTheAnt();
    tourAnt.current?.classList.remove("walking");
    return () => {
      nest.removeEventListener("scroll", moveTheAnt);
      window.removeEventListener("resize", moveTheAnt);
      clearTimeout(idleTimer);
    };
  }, []);

  /** Button to go from page `pageNumber` to the next. */
  const continueButtonFrom = (pageNumber: number) => (
    <button className="welcome-button" onClick={() => goToPage(pageNumber + 1)}>
      {uiText.welcomeContinue} <span aria-hidden="true">→</span>
    </button>
  );

  return (
    <div className="welcome">
      {/* Surface: drags the window; leaves room for the macOS buttons on the left. */}
      <header className="welcome-surface" data-tauri-drag-region>
        <span className="welcome-brand" data-tauri-drag-region>
          <img src={iconoDeAnt} width="28" height="28" alt="" />
          Ant
        </span>
        <nav className="welcome-navigation">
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
            <button className="welcome-close" onClick={onClose}>{uiText.welcomeBack}</button>
          )}
        </nav>
      </header>

      <div className="welcome-nest" ref={scrollingNest} style={{ backgroundImage: `url(${imagenDeLaTierra})` }}>
        <div className="welcome-row" ref={chambersRow}>
          <section className="welcome-chamber">
            <div className="hueco welcome-cover">
              <img className="welcome-icon" src={iconoDeAnt} width="150" height="150" alt="" />
              <div>
                <h1>Ant<span>.</span></h1>
                <p className="welcome-tagline">{uiText.welcomeMotto}</p>
                <p>{uiText.welcomeIntro}</p>
                {continueButtonFrom(0)}
              </div>
            </div>
          </section>

          <section className="welcome-chamber">
            <div className="hueco">
              <p className="welcome-label">{uiText.welcomeFilesLabel}</p>
              <h2>{uiText.welcomeFilesTitle}</h2>
              <p>{uiText.welcomeFilesText}</p>
              <p className="welcome-dim">{uiText.welcomeFilesNote}</p>
              {continueButtonFrom(1)}
            </div>
          </section>

          <section className="welcome-chamber">
            <div className="hueco welcome-dig">
              <p className="welcome-label">{uiText.welcomeAnthillLabel}</p>
              <h2>{uiText.welcomeAnthillTitle}</h2>
              <p>{uiText.welcomeAnthillText}</p>
              {/* If there's already an anthill (when coming back to the welcome), it can go on with that one. */}
              {anthillFolder && !wantsOtherAnthill ? (
                <>
                  <div className="welcome-chosen">
                    <span>{uiText.welcomeAnthillChosen}</span>
                    <code title={anthillFolder}>{markAsLeftToRight(anthillFolder)}</code>
                  </div>
                  {continueButtonFrom(ANTHILL_PAGE)}
                  <button className="welcome-link" onClick={() => setWantsOtherAnthill(true)}>
                    {uiText.welcomeUseOtherAnthill}
                  </button>
                </>
              ) : (
                <ChooseAnthill language={language} onChooseFolder={chooseAnthillAndContinue} />
              )}
            </div>
          </section>

          <section className="welcome-chamber">
            <div className="hueco welcome-dig">
              <p className="welcome-label">{uiText.welcomeChambersLabel}</p>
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
                  <p className="welcome-dim">{uiText.welcomeMissingAnthill}</p>
                  <button className="welcome-button" onClick={() => goToPage(ANTHILL_PAGE)}>
                    <span aria-hidden="true">←</span> {uiText.welcomeBackToAnthill}
                  </button>
                </>
              )}
              <p className="welcome-dim">{uiText.welcomeChambersNote}</p>
            </div>
          </section>
        </div>
      </div>

      <nav className="welcome-track" aria-label={uiText.welcomeTour}>
        <div className="welcome-hint" ref={tourTrack}>
          <AntDrawing className="welcome-ant" ref={tourAnt} />
        </div>
        <ol className="welcome-holes" ref={tourHoles}>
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
