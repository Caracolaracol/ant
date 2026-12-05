// Ajustes de la app: lo que es de este computador (idioma, modo escritor, el hormiguero y la cámara
// abierta, ancho de la barra lateral y del texto y colores), guardados como JSON en la carpeta de
// configuración de la app (en macOS, ~/Library/Application Support/cl.agus.ant/ajustes.json).
// Cada vez que se guardan, se avisa a la interfaz con el evento `settings-changed`. Si cambió el
// idioma, además se rehace el menú de la app en el idioma nuevo.
//
// Los nombres de los campos son los del archivo. Cuando uno cambia de nombre, el anterior se sigue
// aceptando con `#[serde(alias = …)]`, así los ajustes de versiones anteriores se leen igual (y
// al guardar quedan con el nombre nuevo).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

/// Nombre del evento que se emite a la interfaz al cambiar los ajustes.
pub const SETTINGS_CHANGED_EVENT: &str = "settings-changed";

/// Nombre del archivo de ajustes en la carpeta de configuración de la app.
const SETTINGS_FILE_NAME: &str = "ajustes.json";

/// Nombre de la copia que se guarda de un `ajustes.json` que no se pudo leer.
const UNREADABLE_SETTINGS_COPY: &str = "ajustes-ilegibles.json";

/// Preferencias del usuario. Los campos nuevos deben tener `#[serde(default)]` para que un
/// archivo de una versión anterior se siga leyendo. Debe coincidir con `Settings` de `src/settings.ts`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    /// El hormiguero: la carpeta donde viven todas las notas del usuario (lo que en Obsidian es la
    /// bóveda). Sin hormiguero, la interfaz muestra la bienvenida para elegirlo o crearlo. Antes se
    /// llamó `hormiguero_abierto` (cuando podía haber varios) y `folder`.
    #[serde(rename = "hormiguero", default, alias = "hormiguero_abierto", alias = "carpeta")]
    pub anthill: Option<String>,
    /// Cámara abierta: el nombre de una carpeta de primer nivel del hormiguero (un contexto: notas
    /// personales, una novela, el trabajo). La barra lateral muestra su contenido. Se guarda el
    /// nombre y no la ruta, así sigue sirviendo si el hormiguero se mueve.
    #[serde(rename = "camara_abierta", default)]
    pub open_chamber: Option<String>,
    /// Ruta de la última nota que se abrió: al volver a entrar a la app se abre esa. `None` si se
    /// cerró la última nota (la app arranca sin notas, con la invitación a crear una).
    #[serde(rename = "ultima_nota_abierta", default)]
    pub last_open_note: Option<String>,
    /// De antes: fijados con rutas completas (la ruta, o `ruta#título` para un capítulo). Ahora
    /// van en `.ant/` de cada cámara (`anthill_data.rs`); la interfaz pasa allá los de una
    /// cámara la primera vez que se abre y los quita de aquí.
    #[serde(rename = "fijados", default)]
    pub pinned: Vec<String>,
    /// De antes (ahora en `.ant/`): icono elegido para cada fijado, por su clave en `pinned`.
    #[serde(rename = "iconos_de_fijados", default, alias = "iconos")]
    pub pin_icons: BTreeMap<String, String>,
    /// De antes, cuando el modo diario era uno para todas las cámaras: ahora cada cámara tiene el
    /// suyo en `.ant/` (`anthill_data.rs`), y este solo vale para las que nunca lo eligieron.
    #[serde(rename = "modo_diario", default, alias = "diario")]
    pub diary_mode: bool,
    /// Diario para todo el hormiguero: el calendario siempre está y las notas van en `Daily` de la
    /// raíz del hormiguero, aparte de las cámaras. Si no, cada cámara decide si tiene diario.
    #[serde(rename = "diario_para_todo_el_hormiguero", default)]
    pub diary_for_whole_anthill: bool,
    /// Una lista de tareas para todo el hormiguero (en su carpeta `Tasks`, visible en todas las
    /// cámaras). Si no, cada cámara decide si tiene la suya (`tasks_mode` en `.ant/`).
    #[serde(rename = "tareas_para_todo_el_hormiguero", default)]
    pub tasks_for_whole_anthill: bool,
    /// Colores del tema que el usuario eligió, por nombre de variable CSS sin `--` (por ejemplo
    /// `"acento": "#e5ea15"`). Las variables que no están aquí usan el color por defecto.
    #[serde(rename = "colores_elegidos", default, alias = "colores")]
    pub chosen_colors: BTreeMap<String, String>,
    /// Fondo elegido con la rueda de colores (uno a tres colores y la dirección del degradado). Su
    /// forma la define la interfaz (`FondoPropio` en `src/settings.ts`); sin él, el fondo del tema.
    #[serde(rename = "fondo_propio", default)]
    pub custom_background: Option<serde_json::Value>,
    /// Colores del texto que el usuario fijó a mano: no siguen al fondo cuando este cambia.
    #[serde(rename = "colores_fijos", default)]
    pub fixed_colors: Vec<String>,
    /// Letra y tamaño de cada parte de la ventana (editor, títulos, barra lateral, barra de
    /// estado). Su forma la define la interfaz (`TipografiaDeLaApp` en `src/appearance.ts`).
    #[serde(rename = "tipografia", default)]
    pub typography: Option<serde_json::Value>,
    /// Si cada cámara puede tener su propia apariencia (en sus datos de `.ant/`). Las que no la
    /// tienen usan la de estos ajustes.
    #[serde(rename = "apariencia_por_camara", default)]
    pub appearance_per_chamber: bool,
    /// Ancho de la barra lateral en píxeles, si el usuario la ensanchó o achicó.
    #[serde(rename = "ancho_de_la_barra_lateral", default, alias = "ancho_barra")]
    pub sidebar_width: Option<f64>,
    /// Ancho máximo del texto en píxeles: `None` sigue la tipografía y `Some(0)` usa todo el ancho.
    #[serde(rename = "ancho_del_texto", default)]
    pub text_width: Option<u32>,
    /// Si las notas se abren en pestañas (arriba del editor) en vez de cerrar la anterior.
    #[serde(rename = "notas_en_pestanas", default)]
    pub notes_in_tabs: bool,
    /// Idioma de la interfaz: `"en"` (por defecto) o `"es"`.
    #[serde(rename = "idioma", default = "default_language")]
    pub language: String,
    /// Modo escritor del editor; activo por defecto (Ant es primero para escritores).
    #[serde(rename = "modo_escritor", default = "default_true", alias = "escritor")]
    pub writer_mode: bool,
    /// Opciones del modo escritor.
    #[serde(rename = "opciones_del_modo_escritor", default, alias = "opciones_escritor")]
    pub writer_mode_options: WriterModeOptions,
    /// Nombre del autor para las portadas al compilar y exportar.
    #[serde(rename = "nombre_del_autor", default, alias = "autor")]
    pub author_name: String,
    /// De antes (ahora en `.ant/`): opciones de «Compilar y exportar» de cada carpeta, por ruta.
    #[serde(rename = "opciones_de_compilacion_por_carpeta", default, alias = "compilaciones")]
    pub compile_options_by_folder: BTreeMap<String, serde_json::Value>,
    /// Atajos de teclado que el usuario cambió (Ajustes → Atajos), por id de acción (ver
    /// `src/shortcuts.ts`), como `CmdOrCtrl+Shift+KeyN`. El menú usa los de `settings`,
    /// `new_chamber` y `compile`; los demás, la ventana.
    #[serde(rename = "atajos_de_teclado", default)]
    pub keyboard_shortcuts: BTreeMap<String, String>,
}

/// Opciones del modo escritor (ver `src/editor/writer.ts`). Los campos que falten en el archivo
/// toman el valor de `Default`: todo activado y comillas según el idioma.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct WriterModeOptions {
    /// Comillas rectas → tipográficas.
    #[serde(rename = "comillas_tipograficas", alias = "comillas")]
    pub smart_quotes: bool,
    /// `"auto"` (según el idioma), `"curvas"` (“ ”) o `"latinas"` (« »).
    #[serde(rename = "estilo_de_comillas", alias = "estilo_comillas")]
    pub quote_style: String,
    /// `--` → raya.
    #[serde(rename = "rayas_de_dialogo", alias = "rayas")]
    pub dialogue_dashes: bool,
    /// `...` → puntos suspensivos.
    #[serde(rename = "puntos_suspensivos", alias = "puntos")]
    pub ellipsis: bool,
    /// `<<` `>>` → comillas latinas.
    #[serde(rename = "comillas_angulares", alias = "angulares")]
    pub angle_quotes: bool,
    /// `->` `<-` → flechas.
    #[serde(rename = "flechas")]
    pub arrows: bool,
    /// Letra con serifa, más grande y en columna más angosta.
    #[serde(rename = "letra_de_libro", alias = "letra_libro")]
    pub book_font: bool,
    /// Corrector ortográfico del sistema.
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

/// Para los campos que valen `true` si no están en el archivo.
fn default_true() -> bool {
    true
}

/// Ant está en inglés salvo que el usuario elija otro idioma.
fn default_language() -> String {
    "en".into()
}

/// Valores de una instalación nueva (o de un archivo de ajustes ilegible).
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

/// Ruta del archivo de ajustes dentro de la carpeta de configuración de la app.
fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let config_folder = app.path().app_config_dir().map_err(|error| error.to_string())?;
    Ok(config_folder.join(SETTINGS_FILE_NAME))
}

/// Lee los ajustes guardados. Si el archivo no existe o está dañado, devuelve los valores por defecto.
#[tauri::command]
pub fn read_settings(app: AppHandle) -> Settings {
    match settings_file_path(&app) {
        Ok(file_path) => read_settings_from_file(&file_path),
        Err(_) => Settings::default(),
    }
}

/// Lee `ajustes.json`. Si existe pero no se puede entender (se dañó), antes de seguir con los
/// valores por defecto guarda una copia (`ajustes-ilegibles.json`, junto al original), así los
/// el hormiguero y demás ajustes no se pierden para siempre al guardar los nuevos encima.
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

    /// Los nombres de los campos en el disco siguen siendo los de siempre (en español), aunque en
    /// el código estén en inglés: así otra versión de Ant lee el mismo `ajustes.json`.
    #[test]
    fn keeps_the_field_names_on_disk() {
        let text = serde_json::to_string(&Settings::default()).unwrap();
        for name in ["\"hormiguero\"", "\"camara_abierta\"", "\"fijados\"", "\"modo_diario\"", "\"colores_elegidos\"", "\"idioma\"", "\"atajos_de_teclado\"", "\"comillas_tipograficas\"", "\"corrector_ortografico\""] {
            assert!(text.contains(name), "falta {name} en {text}");
        }
        assert!(!text.contains("\"anthill\"") && !text.contains("\"pinned\""));
    }

    #[test]
    fn anthill_is_read_with_its_previous_names() {
        let from_version_0_2: Settings = serde_json::from_str(r#"{"carpeta": "/notas", "fijados": ["/notas/a.md"]}"#).unwrap();
        assert_eq!(from_version_0_2.anthill.as_deref(), Some("/notas"));
        assert_eq!(from_version_0_2.pinned, vec!["/notas/a.md".to_string()]);
        assert_eq!(from_version_0_2.open_chamber, None);
        // Con varios hormigueros, el abierto pasa a ser el hormiguero y la lista se ignora.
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

    /// Los ajustes antiguos conservan el ancho automático; los anchos elegidos se guardan tal cual.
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

/// Guarda los ajustes en disco y avisa a la interfaz. Si cambió el idioma o un atajo, rehace el
/// menú de la app. Escribe con `write_atomic` (archivo temporal + renombrar): un corte a mitad de
/// escritura nunca deja `ajustes.json` a medias.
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
