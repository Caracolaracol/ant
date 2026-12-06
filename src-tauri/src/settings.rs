// App settings: what belongs to this computer (language, writer mode, the anthill and the open
// chamber, sidebar and text width and colors), saved as JSON in the app's config folder (on
// macOS, ~/Library/Application Support/cl.agus.ant/ajustes.json). Every time they're saved, the
// interface is notified with the `settings-changed` event. If the language changed, the app menu
// is also rebuilt in the new language.
//
// The field names on disk are the file's, in Spanish (`#[serde(rename = …)]`), even though the
// code uses English names. When one is renamed, the previous one is still accepted with
// `#[serde(alias = …)]`, so settings from earlier versions read the same (and are saved with the
// new name).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

/// Name of the event emitted to the interface when the settings change.
pub const SETTINGS_CHANGED_EVENT: &str = "settings-changed";

/// Name of the settings file in the app's config folder.
const SETTINGS_FILE_NAME: &str = "ajustes.json";

/// Name of the copy kept of an `ajustes.json` that couldn't be read.
const UNREADABLE_SETTINGS_COPY: &str = "ajustes-ilegibles.json";

/// User preferences. New fields must have `#[serde(default)]` so a file from an earlier version
/// can still be read. Must match `Settings` in `src/settings.ts`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    /// The anthill: the folder where all the user's notes live (what in Obsidian is the vault).
    /// Without an anthill, the interface shows the welcome to choose or create it. It used to be
    /// called `hormiguero_abierto` (when there could be several) and `carpeta`.
    #[serde(rename = "hormiguero", default, alias = "hormiguero_abierto", alias = "carpeta")]
    pub anthill: Option<String>,
    /// Open chamber: the name of a top-level folder of the anthill (a context: personal notes, a
    /// novel, work). The sidebar shows its contents. The name is saved and not the path, so it
    /// still works if the anthill moves.
    #[serde(rename = "camara_abierta", default)]
    pub open_chamber: Option<String>,
    /// Path of the last opened note: it opens again on the next start. `None` if the last note was
    /// closed (the app starts without notes, with the invitation to create one).
    #[serde(rename = "ultima_nota_abierta", default)]
    pub last_open_note: Option<String>,
    /// Legacy: pins with full paths (the path, or `path#heading` for a chapter). Now they go in each
    /// chamber's `.ant/` (`anthill_data.rs`); the interface moves a chamber's pins there the first
    /// time it opens and removes them from here.
    #[serde(rename = "fijados", default)]
    pub pinned: Vec<String>,
    /// Legacy (now in `.ant/`): icon chosen for each pin, by its key in `pinned`.
    #[serde(rename = "iconos_de_fijados", default, alias = "iconos")]
    pub pin_icons: BTreeMap<String, String>,
    /// Legacy, from when diary mode was one for all chambers: now each chamber has its own in
    /// `.ant/` (`anthill_data.rs`), and this one only applies to those that never chose.
    #[serde(rename = "modo_diario", default, alias = "diario")]
    pub diary_mode: bool,
    /// Diary for the whole anthill: the calendar is always there and the notes go in `Daily` at the
    /// anthill's root, apart from the chambers. Otherwise each chamber decides whether it has a diary.
    #[serde(rename = "diario_para_todo_el_hormiguero", default)]
    pub diary_for_whole_anthill: bool,
    /// One task list for the whole anthill (in its `Tasks` folder, visible in every chamber).
    /// Otherwise each chamber decides whether it has its own (`modo_tareas` in `.ant/`).
    #[serde(rename = "tareas_para_todo_el_hormiguero", default)]
    pub tasks_for_whole_anthill: bool,
    /// Turns off task lists without changing their scope, options, or files. A missing field in an
    /// older settings file preserves the old scope; a fresh installation starts with tasks off.
    #[serde(rename = "tareas_desactivadas", default)]
    pub tasks_disabled: bool,
    /// Theme colors the user chose, by saved color name (for example `"acento": "#e5ea15"`). The
    /// ones not here use the default color.
    #[serde(rename = "colores_elegidos", default, alias = "colores")]
    pub chosen_colors: BTreeMap<String, String>,
    /// Background chosen with the color wheel (one to three colors and the gradient's direction). Its
    /// shape is defined by the interface (`CustomBackground` in `src/settings.ts`); without it, the theme's background.
    #[serde(rename = "fondo_propio", default)]
    pub custom_background: Option<serde_json::Value>,
    /// Text colors the user fixed by hand: they don't follow the background when it changes.
    #[serde(rename = "colores_fijos", default)]
    pub fixed_colors: Vec<String>,
    /// Font and size of each part of the window (editor, headings, sidebar, status bar). Its shape is
    /// defined by the interface (`AppTypography` in `src/appearance.ts`).
    #[serde(rename = "tipografia", default)]
    pub typography: Option<serde_json::Value>,
    /// Whether each chamber can have its own appearance (in its `.ant/` data). Those without one use
    /// these settings'.
    #[serde(rename = "apariencia_por_camara", default)]
    pub appearance_per_chamber: bool,
    /// Sidebar width in pixels, if the user widened or narrowed it.
    #[serde(rename = "ancho_de_la_barra_lateral", default, alias = "ancho_barra")]
    pub sidebar_width: Option<f64>,
    /// Maximum text width in pixels: `None` follows the typography and `Some(0)` uses the full width.
    #[serde(rename = "ancho_del_texto", default)]
    pub text_width: Option<u32>,
    /// Whether notes open in tabs (above the editor) instead of closing the previous one.
    #[serde(rename = "notas_en_pestanas", default)]
    pub notes_in_tabs: bool,
    /// Interface language: `"en"` (default) or `"es"`.
    #[serde(rename = "idioma", default = "default_language")]
    pub language: String,
    /// The editor's writer mode; on by default (Ant is for writers first).
    #[serde(rename = "modo_escritor", default = "default_true", alias = "escritor")]
    pub writer_mode: bool,
    /// Writer mode options.
    #[serde(rename = "opciones_del_modo_escritor", default, alias = "opciones_escritor")]
    pub writer_mode_options: WriterModeOptions,
    /// Author name for the covers when compiling and exporting.
    #[serde(rename = "nombre_del_autor", default, alias = "autor")]
    pub author_name: String,
    /// Legacy (now in `.ant/`): «Compile and export» options of each folder, by path.
    #[serde(rename = "opciones_de_compilacion_por_carpeta", default, alias = "compilaciones")]
    pub compile_options_by_folder: BTreeMap<String, serde_json::Value>,
    /// Keyboard shortcuts the user changed (Settings → Shortcuts), by action id (see
    /// `src/shortcuts.ts`), like `CmdOrCtrl+Shift+KeyN`. The menu uses `ajustes`, `camara_nueva`
    /// and `compilar`; the window, the rest.
    #[serde(rename = "atajos_de_teclado", default)]
    pub keyboard_shortcuts: BTreeMap<String, String>,
}

/// Writer mode options (see `src/editor/writer.ts`). Fields missing in the file take the `Default`
/// value: everything on and quotes by language.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct WriterModeOptions {
    /// Straight quotes → typographic.
    #[serde(rename = "comillas_tipograficas", alias = "comillas")]
    pub smart_quotes: bool,
    /// `"auto"` (by language), `"curvas"` (“ ”) or `"latinas"` (« »).
    #[serde(rename = "estilo_de_comillas", alias = "estilo_comillas")]
    pub quote_style: String,
    /// `--` → dash.
    #[serde(rename = "rayas_de_dialogo", alias = "rayas")]
    pub dialogue_dashes: bool,
    /// `...` → ellipsis.
    #[serde(rename = "puntos_suspensivos", alias = "puntos")]
    pub ellipsis: bool,
    /// `<<` `>>` → angle quotes.
    #[serde(rename = "comillas_angulares", alias = "angulares")]
    pub angle_quotes: bool,
    /// `->` `<-` → arrows.
    #[serde(rename = "flechas")]
    pub arrows: bool,
    /// Serif font, bigger and in a narrower column.
    #[serde(rename = "letra_de_libro", alias = "letra_libro")]
    pub book_font: bool,
    /// The system spellchecker.
    #[serde(rename = "corrector_ortografico", alias = "corrector")]
    pub spellcheck: bool,
}

impl Default for WriterModeOptions {
    fn default() -> Self {
        WriterModeOptions {
            smart_quotes: true,
            quote_style: "auto".into(),
            dialogue_dashes: true,
            ellipsis: true,
            angle_quotes: true,
            arrows: true,
            book_font: true,
            spellcheck: true,
        }
    }
}

/// For the fields that are `true` when missing from the file.
fn default_true() -> bool {
    true
}

/// Ant is in English unless the user chooses another language.
fn default_language() -> String {
    "en".into()
}

/// Values of a new installation (or of an unreadable settings file).
impl Default for Settings {
    fn default() -> Self {
        Settings {
            anthill: None,
            open_chamber: None,
            last_open_note: None,
            pinned: Vec::new(),
            pin_icons: BTreeMap::new(),
            diary_mode: false,
            diary_for_whole_anthill: false,
            tasks_for_whole_anthill: false,
            tasks_disabled: true,
            chosen_colors: BTreeMap::new(),
            custom_background: None,
            fixed_colors: Vec::new(),
            typography: None,
            appearance_per_chamber: false,
            sidebar_width: None,
            text_width: None,
            notes_in_tabs: false,
            language: default_language(),
            writer_mode: true,
            writer_mode_options: WriterModeOptions::default(),
            author_name: String::new(),
            compile_options_by_folder: BTreeMap::new(),
            keyboard_shortcuts: BTreeMap::new(),
        }
    }
}

/// Path of the settings file inside the app's config folder.
fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let config_folder = app.path().app_config_dir().map_err(|error| error.to_string())?;
    Ok(config_folder.join(SETTINGS_FILE_NAME))
}

/// Reads the saved settings. If the file doesn't exist or is damaged, returns the defaults.
#[tauri::command]
pub fn read_settings(app: AppHandle) -> Settings {
    match settings_file_path(&app) {
        Ok(file_path) => read_settings_from_file(&file_path),
        Err(_) => Settings::default(),
    }
}

/// Reads `ajustes.json`. If it exists but can't be understood (it got damaged), before going on
/// with the defaults it keeps a copy (`ajustes-ilegibles.json`, next to the original), so the
/// anthill and the other settings aren't lost for good when the new ones are saved over it.
fn read_settings_from_file(file_path: &Path) -> Settings {
    let Ok(file_text) = fs::read_to_string(file_path) else { return Settings::default() };
    match serde_json::from_str::<Settings>(&file_text) {
        Ok(settings) => settings,
        Err(error) => {
            let copy_destination_path = file_path.with_file_name(UNREADABLE_SETTINGS_COPY);
            if !copy_destination_path.exists() {
                let _ = fs::copy(file_path, &copy_destination_path);
            }
            eprintln!("Could not read the settings ({error}); a copy was kept in {}", copy_destination_path.display());
            Settings::default()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The field names on disk stay the usual ones (in Spanish), even though they're in English in
    /// the code: that way another version of Ant reads the same `ajustes.json`.
    #[test]
    fn keeps_the_field_names_on_disk() {
        let text = serde_json::to_string(&Settings::default()).unwrap();
        for name in ["\"hormiguero\"", "\"camara_abierta\"", "\"fijados\"", "\"modo_diario\"", "\"colores_elegidos\"", "\"idioma\"", "\"atajos_de_teclado\"", "\"comillas_tipograficas\"", "\"corrector_ortografico\""] {
            assert!(text.contains(name), "{name} missing in {text}");
        }
        assert!(!text.contains("\"anthill\"") && !text.contains("\"pinned\""));
    }

    #[test]
    fn anthill_is_read_with_its_previous_names() {
        let from_version_0_2: Settings = serde_json::from_str(r#"{"carpeta": "/notas", "fijados": ["/notas/a.md"]}"#).unwrap();
        assert_eq!(from_version_0_2.anthill.as_deref(), Some("/notas"));
        assert_eq!(from_version_0_2.pinned, vec!["/notas/a.md".to_string()]);
        assert_eq!(from_version_0_2.open_chamber, None);
        // With several anthills, the open one becomes the anthill and the list is ignored.
        let with_several: Settings =
            serde_json::from_str(r#"{"hormiguero_abierto": "/novela", "hormigueros": ["/novela", "/diario"]}"#).unwrap();
        assert_eq!(with_several.anthill.as_deref(), Some("/novela"));
    }

    #[test]
    fn reads_previous_field_names_and_saves_new_ones() {
        let previous_settings = r##"{
            "carpeta": "/notas", "iconos": {"/notas/a.md": "star"}, "diario": true,
            "colores": {"acento": "#e5ea15"}, "ancho_barra": 240, "escritor": false,
            "opciones_escritor": {"comillas": false, "estilo_comillas": "latinas", "rayas": false,
              "puntos": false, "angulares": false, "letra_libro": false, "corrector": false},
            "autor": "Mira", "compilaciones": {"/notas": {"titulo": "La colonia"}}
        }"##;
        let settings: Settings = serde_json::from_str(previous_settings).unwrap();
        assert_eq!(settings.anthill.as_deref(), Some("/notas"));
        assert_eq!(settings.pin_icons.get("/notas/a.md").map(String::as_str), Some("star"));
        assert!(settings.diary_mode);
        assert_eq!(settings.chosen_colors.get("acento").map(String::as_str), Some("#e5ea15"));
        assert_eq!(settings.sidebar_width, Some(240.0));
        assert!(!settings.writer_mode);
        let options = &settings.writer_mode_options;
        assert!(!options.smart_quotes && !options.dialogue_dashes && !options.ellipsis);
        assert!(!options.angle_quotes && !options.book_font && !options.spellcheck);
        assert_eq!(options.quote_style, "latinas");
        assert!(options.arrows);
        assert_eq!(settings.author_name, "Mira");
        assert!(settings.compile_options_by_folder.contains_key("/notas"));
        let saved_settings = serde_json::to_string(&settings).unwrap();
        assert!(saved_settings.contains("\"hormiguero\"") && !saved_settings.contains("\"carpeta\""));
    }

    /// Fresh installations start with tasks off, even before a scope is configured.
    #[test]
    fn new_installations_start_with_tasks_off() {
        assert!(Settings::default().tasks_disabled);
    }

    /// Old settings keep their task scope; explicit choices survive a round trip.
    #[test]
    fn reads_and_saves_disabled_tasks() {
        let mut settings: Settings =
            serde_json::from_str(r#"{"tareas_para_todo_el_hormiguero": true}"#).unwrap();
        assert!(settings.tasks_for_whole_anthill);
        assert!(!settings.tasks_disabled);
        for tasks_disabled in [false, true] {
            settings.tasks_disabled = tasks_disabled;
            let saved_settings = serde_json::to_value(&settings).unwrap();
            assert_eq!(saved_settings["tareas_desactivadas"].as_bool(), Some(tasks_disabled));
            let loaded_settings: Settings = serde_json::from_value(saved_settings).unwrap();
            assert_eq!(loaded_settings.tasks_disabled, tasks_disabled);
            assert!(loaded_settings.tasks_for_whole_anthill);
        }
    }

    /// Old settings keep the automatic width; chosen widths are saved as they are.
    #[test]
    fn reads_and_saves_text_width() {
        let previous_settings: Settings = serde_json::from_str("{}").unwrap();
        assert_eq!(previous_settings.text_width, None);
        for text_width in [None, Some(0), Some(800)] {
            let settings = Settings { text_width, ..Settings::default() };
            let saved_text = serde_json::to_string(&settings).unwrap();
            let loaded_settings: Settings = serde_json::from_str(&saved_text).unwrap();
            assert_eq!(loaded_settings.text_width, text_width);
        }
    }

    #[test]
    fn keeps_a_copy_of_unreadable_settings() {
        let test_folder = std::env::temp_dir().join(format!("ant-ajustes-{}", std::process::id()));
        fs::create_dir_all(&test_folder).unwrap();
        let file_path = test_folder.join(SETTINGS_FILE_NAME);
        fs::write(&file_path, "{ esto no es JSON").unwrap();
        let settings = read_settings_from_file(&file_path);
        assert!(settings.anthill.is_none());
        let copy_text = fs::read_to_string(test_folder.join(UNREADABLE_SETTINGS_COPY)).unwrap();
        assert_eq!(copy_text, "{ esto no es JSON");
        fs::remove_dir_all(test_folder).unwrap();
    }
}

/// Saves the settings to disk and notifies the interface. If the language or a shortcut changed,
/// rebuilds the app menu. Writes with `write_atomic` (temporary file + rename): a cut in the middle
/// of writing never leaves `ajustes.json` half-written.
#[tauri::command]
pub fn save_settings(app: AppHandle, settings: Settings) -> Result<(), String> {
    let previous_settings = read_settings(app.clone());
    let file_path = settings_file_path(&app)?;
    if let Some(config_folder) = file_path.parent() {
        fs::create_dir_all(config_folder)
            .map_err(|error| format!("Could not create {}: {error}", config_folder.display()))?;
    }
    let settings_text = serde_json::to_string_pretty(&settings).map_err(|error| error.to_string())?;
    crate::write_atomic(&file_path, settings_text.as_bytes())
        .map_err(|error| format!("Could not save the settings: {error}"))?;
    if settings.language != previous_settings.language || settings.keyboard_shortcuts != previous_settings.keyboard_shortcuts {
        crate::menu::rebuild(&app, &settings);
    }
    app.emit(SETTINGS_CHANGED_EVENT, &settings).map_err(|error| error.to_string())
}
