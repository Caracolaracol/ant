// Área «Apariencia» de los Ajustes (el diseño aprobado en Claude Design). Arriba, de quién es la
// apariencia: de todo el hormiguero o, con «Cada cámara con su apariencia», de la cámara que se
// elija (en una cámara cavada, como en el sitio), y al lado una vista previa de Ant que cambia al
// instante. Debajo, dos pestañas:
//   · Colores: temas listos; el fondo, de un color (Ventana y Barras, con selectores simples) o en
//     degradado (la rueda, `ColorWheel.tsx`), uno u otro; y los colores del texto, que dicen
//     «auto» mientras siguen al fondo y quedan fijos si se eligen a mano.
//   · Tipografía: letra y tamaño del editor, los títulos, la barra lateral y la barra de estado.
// La lógica está en `appearance.ts`. Una cámara sin apariencia propia muestra todo atenuado, con
// un botón para darle una (copia la del hormiguero). Lo que se arrastra (la rueda, un selector de
// color) se ve al instante en la ventana si es la apariencia que se ve, y se guarda tras una pausa.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Settings } from "../settings";
import {
  FONTS,
  TYPOGRAPHY_PARTS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  DEFAULT_SIZES,
  TEXT_VARIABLES,
  settingsWithAppearance,
  appearanceWithAutomaticColor,
  appearanceWithFixedColor,
  appearanceWithGradient,
  appearanceWithSolidBackground,
  appearanceWithTheme,
  appearanceWithTypography,
  settingsAppearance,
  applyAppearance,
  appearanceColor,
  startingGradient,
  windowBackground,
  cssFont,
  appearanceTheme,
  type Appearance,
  type TypographyPart,
} from "../appearance";
import { THEMES } from "../colors";
import { DugHollow } from "../DugHollow";
import { chamberDisplayName } from "../anthill/anthill";
import { Icon } from "../Icon";
import { useUiText } from "../language";
import { ContextMenu } from "../ContextMenu";
import { ColorWheel } from "./ColorWheel";
import { useChosenChamberOptions, type ChamberOptions } from "./useChosenChamberOptions";

/** Pausa tras el último cambio arrastrando (la rueda, un selector de color) antes de guardar, en ms. */
const SAVE_DELAY = 400;

type AppearanceTab = "colors" | "typography";

interface Props {
  settings: Settings;
  changeSettings(changes: Partial<Settings>): void;
  anthillChambers: string[];
  encryptedChambers: string[];
  /** Lo de la cámara abierta, que maneja App (su apariencia propia, entre otras cosas). */
  ofOpenChamber: ChamberOptions;
  showError(error: unknown): void;
}

export function AppearancePanel({ settings, changeSettings, anthillChambers, encryptedChambers, ofOpenChamber, showError }: Props) {
  const uiText = useUiText();
  const perChamber = settings.apariencia_por_camara;
  // De quién es la apariencia que se cambia: `null` es la de todo el hormiguero.
  const [chosenChamber, setChosenChamber] = useState<string | null>(perChamber ? settings.camara_abierta : null);
  const [tab, setTab] = useState<AppearanceTab>("colors");
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const [chosenColorIndex, setChosenColorIndex] = useState(0);
  const [changingAppearance, setChangingAppearance] = useState<Appearance | null>(null);

  const ofChamber = useChosenChamberOptions({ settings, changeSettings, chosenChamber, ofOpenChamber, showError });
  const isTheAnthills = !perChamber || chosenChamber === null;
  const displayName = (chamberName: string) => chamberDisplayName(chamberName, uiText.entry);
  const chamberUsesAnthills = !isTheAnthills && ofChamber.appearance === null;
  const savedAppearance = isTheAnthills ? settingsAppearance(settings) : ofChamber.appearance;
  const appearance = changingAppearance ?? savedAppearance ?? settingsAppearance(settings);
  // Si lo que se cambia es lo que se ve ahora en la ventana (si no, solo cambia la vista previa).
  const isTheVisibleOne = isTheAnthills
    ? !perChamber || ofOpenChamber.appearance === null
    : chosenChamber === settings.camara_abierta && !chamberUsesAnthills;

  /** Guarda una apariencia donde corresponde: en los ajustes o en los datos de la cámara elegida. */
  const save = useCallback(
    (newAppearance: Appearance) => {
      if (isTheAnthills) changeSettings(settingsWithAppearance(newAppearance));
      else ofChamber.changeAppearance(newAppearance);
    },
    [isTheAnthills, changeSettings, ofChamber],
  );

  // Un cambio que todavía no se guardó (se arrastra): qué y dónde, para guardarlo si se cierra antes.
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; saveIt(): void } | null>(null);
  const savePendingNow = () => {
    if (!pending.current) return;
    clearTimeout(pending.current.timer);
    pending.current.saveIt();
    pending.current = null;
  };
  const saveOnClose = useRef(savePendingNow);
  saveOnClose.current = savePendingNow;
  useEffect(() => () => saveOnClose.current(), []);

  /**
   * Cambia la apariencia: se ve al instante (en la ventana, si es la que se ve, y en la vista
   * previa) y se guarda enseguida o, si se está arrastrando (`conPausa`), tras una pausa.
   */
  const changeAppearance = (newAppearance: Appearance, withDelay = false) => {
    if (chamberUsesAnthills) return;
    if (isTheVisibleOne) applyAppearance(newAppearance);
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    if (!withDelay) {
      setChangingAppearance(null);
      return save(newAppearance);
    }
    setChangingAppearance(newAppearance);
    const saveIt = () => {
      save(newAppearance);
      setChangingAppearance(null);
    };
    pending.current = {
      saveIt,
      timer: setTimeout(() => {
        pending.current = null;
        saveIt();
      }, SAVE_DELAY),
    };
  };

  /** Elige de quién es la apariencia que se cambia (antes, guarda lo que quedó pendiente). */
  const chooseChamber = (chamberName: string | null) => {
    savePendingNow();
    setChangingAppearance(null);
    setChosenColorIndex(0);
    setChosenChamber(chamberName);
  };

  /** Prende o apaga «Cada cámara con su apariencia»: al prenderlo, empieza en la cámara abierta. */
  const changePerChamber = () => {
    chooseChamber(perChamber ? null : settings.camara_abierta);
    changeSettings({ apariencia_por_camara: !perChamber });
  };

  /** Le da a la cámara elegida su propia apariencia (una copia de la del hormiguero) o se la quita. */
  const changeOwnAppearance = (hasIt: boolean) => {
    savePendingNow();
    ofChamber.changeAppearance(hasIt ? settingsAppearance(settings) : null);
  };

  const toggleMenu = (button: HTMLElement) => {
    if (menuPosition) return setMenuPosition(null);
    const rect = button.getBoundingClientRect();
    setMenuPosition({ x: rect.left, y: rect.bottom + 8 });
  };

  const chosenChamberName = chosenChamber === null ? uiText.wholeAnthill : displayName(chosenChamber);
  const scopeHelp = !perChamber
    ? uiText.appearanceForAllHelp
    : chosenChamber === null
      ? uiText.appearanceForAllWithChambersHelp
      : chosenChamber !== settings.camara_abierta
        ? uiText.appearanceOfOtherChamber(chosenChamberName)
        : null;

  return (
    <div className="apariencia">
      <div className="apariencia-cabecera">
        <h1>{uiText.areas.apariencia}</h1>
        <label className="apariencia-por-camara">
          {uiText.appearancePerChamber}
          <Interruptor isActive={perChamber} name={uiText.appearancePerChamber} onChange={changePerChamber} />
        </label>
      </div>

      <div className="apariencia-alcance">
        <div className="apariencia-de-quien">
          <DugHollow shape="camara" irregularity={3.4} className={`apariencia-hueco${menuPosition ? " abierto" : ""}`}>
            {perChamber ? (
              <button
                type="button"
                className="apariencia-camara-boton"
                aria-haspopup="listbox"
                aria-expanded={Boolean(menuPosition)}
                aria-label={uiText.chooseAppearanceOwner}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => toggleMenu(event.currentTarget)}
              >
                <span className="apariencia-camara-nombre">
                  <small>{chosenChamber === null ? uiText.appearanceOf : uiText.chamberAppearance}</small>
                  <b>{chosenChamberName}</b>
                </span>
                <Icon iconName="chevrons-up-down" sizeInPixels={14} />
              </button>
            ) : (
              <div className="apariencia-camara-boton">
                <span className="apariencia-camara-nombre">
                  <small>{uiText.appearanceOf}</small>
                  <b>{uiText.wholeAnthill}</b>
                </span>
              </div>
            )}
          </DugHollow>
          {perChamber && chosenChamber !== null && (
            <label className="apariencia-propia">
              <Interruptor isActive={!chamberUsesAnthills} name={uiText.ownAppearance} onChange={changeOwnAppearance} small />
              {uiText.ownAppearance}
            </label>
          )}
          {scopeHelp && <p className="ajuste-ayuda">{scopeHelp}</p>}
          {menuPosition && (
            <ContextMenu
              x={menuPosition.x}
              y={menuPosition.y}
              onClose={() => setMenuPosition(null)}
              options={[
                { text: uiText.wholeAnthill, isChecked: chosenChamber === null, onChoose: () => chooseChamber(null) },
                ...anthillChambers.map((chamberName, position) => ({
                  text: chamberName === settings.camara_abierta ? `${displayName(chamberName)} · ${uiText.openNow}` : displayName(chamberName),
                  isChecked: chamberName === chosenChamber,
                  icon: encryptedChambers.includes(chamberName) ? "lock" : undefined,
                  isSeparatedFromPrevious: position === 0,
                  onChoose: () => chooseChamber(chamberName),
                })),
              ]}
            />
          )}
        </div>
        <Preview appearance={appearance} chamberName={chosenChamber === null ? displayName(settings.camara_abierta ?? "") : chosenChamberName} />
      </div>

      <div className="editor-pestanas" role="tablist" aria-label={uiText.areas.apariencia}>
        {(["colors", "typography"] as const).map((possibleTab) => (
          <button
            key={possibleTab}
            type="button"
            role="tab"
            aria-selected={possibleTab === tab}
            className={`editor-pestana${possibleTab === tab ? " elegida" : ""}`}
            onClick={() => setTab(possibleTab)}
          >
            {uiText.appearanceTabs[possibleTab]}
          </button>
        ))}
      </div>

      {chamberUsesAnthills && (
        <div className="apariencia-heredada-aviso">
          <span>{uiText.usesTheAnthills(chosenChamberName)}</span>
          <button type="button" onClick={() => changeOwnAppearance(true)}>{uiText.giveItsOwnAppearance}</button>
        </div>
      )}

      <div className={`apariencia-contenido${chamberUsesAnthills ? " heredada" : ""}`} inert={chamberUsesAnthills}>
        {tab === "colors" ? (
          <ColorsTab
            appearance={appearance}
            changeAppearance={changeAppearance}
            chosenColorIndex={chosenColorIndex}
            setChosenColorIndex={setChosenColorIndex}
          />
        ) : (
          <TypographyTab appearance={appearance} changeAppearance={changeAppearance} />
        )}
      </div>
    </div>
  );
}

interface TabProps {
  appearance: Appearance;
  changeAppearance(newAppearance: Appearance, withDelay?: boolean): void;
}

/** Pestaña «Colores»: tema, fondo (de un color o en degradado) y colores del texto. */
function ColorsTab({
  appearance,
  changeAppearance,
  chosenColorIndex,
  setChosenColorIndex,
}: TabProps & { chosenColorIndex: number; setChosenColorIndex(index: number): void }) {
  const uiText = useUiText();
  const chosenTheme = appearanceTheme(appearance);
  const withGradient = appearance.fondo_propio !== null;

  return (
    <>
      <div className="ajuste">
        <div className="ajuste-titulo">{uiText.theme}</div>
        <div className="ajuste-temas">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              aria-pressed={theme.id === chosenTheme}
              className={`ajuste-tema${theme.id === chosenTheme ? " elegido" : ""}`}
              style={{ background: theme.colors.fondo, color: theme.colors.texto }}
              onClick={() => {
                setChosenColorIndex(0);
                changeAppearance(appearanceWithTheme(appearance, theme.id));
              }}
            >
              <span className="ajuste-tema-punto" style={{ background: theme.colors.acento }} />
              {uiText.themeNames[theme.id]}
            </button>
          ))}
        </div>
      </div>

      <div className="ajuste">
        <div className="apariencia-fila-titulo">
          <span className="ajuste-titulo">{uiText.backgroundTitle}</span>
          <div className="apariencia-segmentos" role="radiogroup" aria-label={uiText.backgroundKind}>
            {(["solido", "degradado"] as const).map((type) => {
              const isChosen = (type === "degradado") === withGradient;
              return (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={isChosen}
                  className={isChosen ? "elegido" : ""}
                  onClick={() => {
                    if (isChosen) return;
                    setChosenColorIndex(0);
                    changeAppearance(
                      type === "degradado"
                        ? appearanceWithGradient(appearance, startingGradient(appearance))
                        : appearanceWithSolidBackground(appearance, { fondo: appearanceColor(appearance, "fondo"), "fondo-bajo": appearanceColor(appearance, "fondo-bajo") }),
                    );
                  }}
                >
                  {uiText.backgroundKinds[type]}
                </button>
              );
            })}
          </div>
        </div>
        {appearance.fondo_propio ? (
          <>
            <ColorWheel
              background={appearance.fondo_propio}
              chosenIndex={Math.min(chosenColorIndex, appearance.fondo_propio.colores.length - 1)}
              onChooseColor={setChosenColorIndex}
              onChange={(newBackground) => changeAppearance(appearanceWithGradient(appearance, newBackground), true)}
              onReset={() => {
                setChosenColorIndex(0);
                changeAppearance(appearanceWithTheme(appearance, THEMES[0].id));
              }}
            />
            <p className="ajuste-ayuda apariencia-nota">{uiText.gradientBars}</p>
          </>
        ) : (
          <div className="apariencia-solidos">
            {(["fondo", "fondo-bajo"] as const).map((variableName) => (
              <label key={variableName} className="apariencia-solido">
                <input
                  type="color"
                  className="apariencia-muestra grande"
                  value={appearanceColor(appearance, variableName)}
                  onChange={(event) => changeAppearance(appearanceWithSolidBackground(appearance, { [variableName]: event.target.value }), true)}
                />
                <span className="apariencia-solido-texto">
                  <span>{variableName === "fondo" ? uiText.window : uiText.bars}</span>
                  <small>{variableName === "fondo" ? uiText.windowHelp : uiText.barsHelp}</small>
                </span>
                <code>{appearanceColor(appearance, variableName)}</code>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="ajuste">
        <div className="apariencia-fila-titulo">
          <span className="ajuste-titulo">{uiText.textColors}</span>
          <small className="ajuste-ayuda apariencia-nota">{uiText.textColorsHelp}</small>
        </div>
        <div className="apariencia-colores-del-texto">
          {TEXT_VARIABLES.map((variableName) => {
            const isAutomatic = !appearance.colores_fijos.includes(variableName);
            const color = appearanceColor(appearance, variableName);
            return (
              <div key={variableName} className="apariencia-color-del-texto">
                <input
                  type="color"
                  className="apariencia-muestra"
                  aria-label={uiText.colorNames[variableName]}
                  value={color}
                  onChange={(event) => changeAppearance(appearanceWithFixedColor(appearance, variableName, event.target.value), true)}
                />
                <span>{uiText.colorNames[variableName]}</span>
                <button
                  type="button"
                  className={`apariencia-auto${isAutomatic ? " activo" : ""}`}
                  aria-pressed={isAutomatic}
                  title={isAutomatic ? uiText.followsBackground : uiText.chosenByHand}
                  onClick={() =>
                    changeAppearance(
                      isAutomatic ? appearanceWithFixedColor(appearance, variableName, color) : appearanceWithAutomaticColor(appearance, variableName),
                    )
                  }
                >
                  {isAutomatic ? uiText.automaticColor : uiText.fixedColor}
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
function TypographyTab({ appearance, changeAppearance }: TabProps) {
  const uiText = useUiText();
  return (
    <>
      <p className="ajuste-ayuda apariencia-nota">{uiText.appTypography}</p>
      <div className="editor-lista">
        {TYPOGRAPHY_PARTS.map((part: TypographyPart) => {
          const { name, help } = uiText.typographyParts[part];
          const typography = appearance.tipografia[part] ?? { fuente: null, tamano: null };
          const size = typography.tamano ?? DEFAULT_SIZES[part];
          const changeSize = (difference: number) =>
            changeAppearance(
              appearanceWithTypography(appearance, part, {
                tamano: Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size + difference)),
              }),
            );
          const hasSomethingChosen = typography.fuente !== null || typography.tamano !== null;
          return (
            <div key={part} className="editor-fila apariencia-parte">
              <div className="editor-fila-texto">
                <span>{name}</span>
                <small>{help}</small>
              </div>
              <span className="apariencia-muestra-de-letra" aria-hidden="true" style={{ fontFamily: cssFont(typography.fuente) ?? "var(--fuente)" }}>
                Aa
              </span>
              <select
                className="ajuste-select apariencia-fuente"
                aria-label={uiText.fontOf(name)}
                value={typography.fuente ?? ""}
                onChange={(event) => changeAppearance(appearanceWithTypography(appearance, part, { fuente: event.target.value || null }))}
              >
                <option value="">{uiText.fontNames.porDefecto}</option>
                {FONTS.map((font) => (
                  <option key={font.id} value={font.id}>{uiText.fontNames[font.id]}</option>
                ))}
              </select>
              <div className="apariencia-tamano" role="group" aria-label={uiText.sizeOf(name)}>
                <button type="button" aria-label={uiText.smaller} onClick={() => changeSize(-1)}>−</button>
                <span className={typography.tamano === null ? "por-defecto" : ""}>{size} px</span>
                <button type="button" aria-label={uiText.larger} onClick={() => changeSize(1)}>+</button>
              </div>
              <button
                type="button"
                className="apariencia-restablecer"
                title={uiText.backToDefaults}
                aria-label={uiText.backToDefaults}
                disabled={!hasSomethingChosen}
                onClick={() => changeAppearance(appearanceWithTypography(appearance, part, { fuente: null, tamano: null }))}
              >
                <Icon iconName="rotate-ccw" sizeInPixels={14} />
              </button>
            </div>
          );
        })}
      </div>
      <p className="ajuste-ayuda apariencia-nota">{uiText.automaticEditorFont}</p>
    </>
  );
}

/**
 * Vista previa: una Ant en miniatura (barra lateral con la cámara, el editor con un título y un
 * párrafo, y la barra de estado) pintada con la apariencia que se está cambiando.
 */
function Preview({ appearance, chamberName }: { appearance: Appearance; chamberName: string }) {
  const uiText = useUiText();
  const color = (variableName: string) => appearanceColor(appearance, variableName);
  /** Letra y tamaño (a escala de la miniatura) de una parte. */
  const fontOf = (part: TypographyPart): CSSProperties => {
    const typography = appearance.tipografia[part];
    return {
      fontFamily: cssFont(typography?.fuente) ?? "var(--fuente)",
      fontSize: `${Math.round((typography?.tamano ?? DEFAULT_SIZES[part]) * 0.72)}px`,
    };
  };
  return (
    <div className="apariencia-vista-previa" role="img" aria-label={uiText.preview} style={{ background: windowBackground(appearance), color: color("texto") }}>
      <div className="vista-previa-cuerpo">
        <div className="vista-previa-barra" style={{ ...fontOf("barra"), color: color("tenue") }}>
          <div className="vista-previa-camara" style={{ background: color("fondo-bajo"), color: color("titulo") }}>{chamberName || "Ant"}</div>
          <div>01 – El hormiguero</div>
          <div style={{ color: color("titulo"), fontWeight: 700 }}>02 – La lluvia</div>
          <div style={{ color: color("acento"), paddingLeft: 10 }}>La cueva</div>
          <div>03 – La mudanza</div>
        </div>
        <div className="vista-previa-editor">
          <div style={{ ...fontOf("titulos"), color: color("titulo"), fontWeight: 700, lineHeight: 1.3 }}>La lluvia</div>
          <p style={{ ...fontOf("editor"), lineHeight: 1.6 }}>
            Llovió toda la noche sobre el hormiguero. En la cámara más honda,{" "}
            <span style={{ background: color("seleccion") }}>alguien escribía</span> a la luz de una{" "}
            <span style={{ color: color("codigo") }}>`vela`</span>.
          </p>
        </div>
      </div>
      <div className="vista-previa-estado" style={{ ...fontOf("estado"), background: color("fondo-bajo"), color: color("tenue") }}>
        <span>02 – La lluvia.md</span>
        <span>214</span>
      </div>
    </div>
  );
}

/** Interruptor: un botón con `role="switch"`, que se lee y se maneja con el teclado. */
function Interruptor({ isActive, name, onChange, small }: { isActive: boolean; name: string; onChange(isNowActive: boolean): void; small?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isActive}
      aria-label={name}
      className={`interruptor${isActive ? " activo" : ""}${small ? " pequeno" : ""}`}
      onClick={() => onChange(!isActive)}
    >
      <span className="interruptor-perilla" />
    </button>
  );
}
