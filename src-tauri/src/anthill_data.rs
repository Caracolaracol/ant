// Datos del hormiguero en su carpeta oculta `.ant/` (como `.obsidian/` en una bóveda): lo que es
// de las notas y no de este computador, así viaja con el hormiguero al moverlo, sincronizarlo
// (iCloud, Dropbox, git) o respaldarlo. Un archivo para todo el hormiguero y uno por cámara:
//
//   .ant/hormiguero.json          lo de todo el hormiguero: las carpetas que no son cámaras
//   .ant/camaras/Novela.json      fijados, sus iconos, las opciones de «Compilar y exportar»
//                                 las opciones del editor y el modo diario de la cámara
//   .ant/camaras/.entrada.json    lo mismo para la «Entrada» (las notas sueltas de la raíz)
//
// Las rutas de adentro son relativas a la cámara y con `/` (las convierte la interfaz, en
// `src/anthill/chamberData.ts`), así sirven en otro computador o sistema. Lo que es de
// este computador (idioma, colores, ancho del panel, dónde está el hormiguero) sigue en
// `ajustes.json`. Más adelante aquí puede ir la protección de las cámaras con contraseña.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use crate::folders::ENTRANCE_CHAMBER;

/// Carpeta oculta de los datos, en la raíz del hormiguero.
pub const DATA_FOLDER: &str = ".ant";
/// Subcarpeta con un archivo por cámara.
const CHAMBERS_FOLDER: &str = "camaras";
/// Archivo de la «Entrada»: empieza con «.» porque ninguna cámara de verdad puede llamarse así.
const ENTRANCE_FILE: &str = ".entrada.json";
/// Archivo con lo que es de todo el hormiguero, no de una cámara.
const ANTHILL_FILE: &str = "hormiguero.json";
/// Versión del formato de los archivos, por si más adelante cambia su forma.
const FORMAT_VERSION: u32 = 1;

/// Lo que se guarda de una cámara. Los campos que falten en el archivo quedan vacíos. Debe
/// coincidir con `ChamberData` de `src/anthill/chamberData.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ChamberData {
    /// Versión del formato (`FORMAT_VERSION`).
    pub version: u32,
    /// Notas, carpetas y capítulos fijados, en orden: ruta relativa a la cámara, o
    /// `ruta#título` para un capítulo.
    #[serde(rename = "fijados")]
    pub pinned: Vec<String>,
    /// Icono elegido para cada fijado, por su clave en `pinned`.
    #[serde(rename = "iconos_de_fijados")]
    pub pin_icons: BTreeMap<String, String>,
    /// Opciones de «Compilar y exportar» por carpeta (relativa a la cámara; `.` es la cámara misma).
    /// Su forma la define la interfaz (`OpcionesDeCompilacion`).
    #[serde(rename = "opciones_de_compilacion_por_carpeta")]
    pub compile_options_by_folder: BTreeMap<String, serde_json::Value>,
    /// Opciones del editor de la cámara (tipografía, página y código). Su forma la define la
    /// interfaz (`OpcionesDelEditor`); sin ellas, la cámara usa las de los ajustes generales.
    #[serde(rename = "opciones_del_editor", skip_serializing_if = "Option::is_none")]
    pub editor_options: Option<serde_json::Value>,
    /// Forma de antes de las opciones del editor (un modo: escritor, programador o simple). La
    /// interfaz la convierte al leerla y la quita al guardar las opciones nuevas.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub editor: Option<serde_json::Value>,
    /// Modo diario de la cámara (calendario en la barra lateral y notas en `Daily/`). Sin él, la
    /// cámara usa `diary_mode` de los ajustes generales (de cuando era uno solo para todas).
    #[serde(rename = "modo_diario", skip_serializing_if = "Option::is_none")]
    pub diary_mode: Option<bool>,
    /// Lista de tareas de la cámara (el `todo.txt` de su raíz, en el formato de Tuxedo Task): el
    /// botón Tareas arriba de la barra lateral. Sin él, la cámara no tiene lista de tareas.
    #[serde(rename = "modo_tareas", skip_serializing_if = "Option::is_none")]
    pub tasks_mode: Option<bool>,
    /// Cómo se ve su lista de tareas (orden, filtros, paneles, búsquedas guardadas…). Su forma la
    /// define la interfaz (`OpcionesDeLasTareas` en `src/tasks/taskOptions.ts`).
    #[serde(rename = "opciones_de_tareas", skip_serializing_if = "Option::is_none")]
    pub task_options: Option<serde_json::Value>,
    /// Apariencia propia de la cámara (colores, fondo y tipografía), si el usuario le dio una. Su
    /// forma la define la interfaz (`Apariencia` en `src/appearance.ts`).
    #[serde(rename = "apariencia", skip_serializing_if = "Option::is_none")]
    pub appearance: Option<serde_json::Value>,
}

impl Default for ChamberData {
    fn default() -> Self {
        ChamberData {
            version: FORMAT_VERSION,
            pinned: Vec::new(),
            pin_icons: BTreeMap::new(),
            compile_options_by_folder: BTreeMap::new(),
            editor_options: None,
            editor: None,
            diary_mode: None,
            tasks_mode: None,
            task_options: None,
            appearance: None,
        }
    }
}

/// Lo que se guarda de todo el hormiguero. Debe coincidir con `AnthillData` de
/// `src/anthill/anthillData.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct AnthillData {
    /// Versión del formato (`FORMAT_VERSION`).
    pub version: u32,
    /// Carpetas de primer nivel que el usuario dijo que no son cámaras (por ejemplo, una de
    /// adjuntos o plantillas): siguen en el disco, pero la app no las ofrece como cámaras.
    #[serde(rename = "carpetas_ignoradas")]
    pub hidden_folders: Vec<String>,
    /// Cómo se ve la lista de tareas de todo el hormiguero (si se eligió una para todo). Su forma
    /// la define la interfaz (`OpcionesDeLasTareas` en `src/tasks/taskOptions.ts`).
    #[serde(rename = "opciones_de_tareas", skip_serializing_if = "Option::is_none")]
    pub task_options: Option<serde_json::Value>,
}

impl Default for AnthillData {
    fn default() -> Self {
        AnthillData { version: FORMAT_VERSION, hidden_folders: Vec::new(), task_options: None }
    }
}

/// Lee los datos de todo el hormiguero: los de por defecto si todavía no tiene archivo. Si está
/// dañado, lo deja a un lado (`hormiguero.ilegible.json`) y empieza de cero.
fn read_anthill_data_in(anthill_folder: &Path) -> Result<AnthillData, String> {
    let file = anthill_folder.join(DATA_FOLDER).join(ANTHILL_FILE);
    let text = match fs::read_to_string(&file) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(AnthillData::default()),
        Err(error) => return Err(format!("Could not read {}: {error}", file.display())),
    };
    Ok(serde_json::from_str(&text).unwrap_or_else(|_| {
        let _ = fs::rename(&file, file.with_extension("ilegible.json"));
        AnthillData::default()
    }))
}

/// Guarda los datos de todo el hormiguero (creando `.ant/` si falta), con `write_atomic`.
fn save_anthill_data_in(anthill_folder: &Path, data: &AnthillData) -> Result<(), String> {
    if !anthill_folder.is_dir() {
        return Err(format!("The anthill {} does not exist", anthill_folder.display()));
    }
    let folder = anthill_folder.join(DATA_FOLDER);
    fs::create_dir_all(&folder).map_err(|error| format!("Could not create {}: {error}", folder.display()))?;
    let data_with_version = AnthillData { version: FORMAT_VERSION, ..data.clone() };
    let text = serde_json::to_string_pretty(&data_with_version).map_err(|error| error.to_string())?;
    crate::write_atomic(&folder.join(ANTHILL_FILE), text.as_bytes())
}

/// Devuelve los datos de todo el hormiguero, fuera del hilo principal.
#[tauri::command]
pub async fn read_anthill_data(anthill_folder: String) -> Result<AnthillData, String> {
    crate::in_background(move || read_anthill_data_in(Path::new(&anthill_folder))).await
}

/// Guarda los datos de todo el hormiguero, fuera del hilo principal.
#[tauri::command]
pub async fn save_anthill_data(anthill_folder: String, data: AnthillData) -> Result<(), String> {
    crate::in_background(move || save_anthill_data_in(Path::new(&anthill_folder), &data)).await
}

/// Ruta del archivo de datos de una cámara. Rechaza nombres que podrían salirse de `.ant/`.
pub(crate) fn chamber_file(anthill_folder: &Path, chamber_name: &str) -> Result<PathBuf, String> {
    let file_name = if chamber_name == ENTRANCE_CHAMBER {
        ENTRANCE_FILE.to_string()
    } else if chamber_name.is_empty() || chamber_name.starts_with('.') || chamber_name.contains(['/', '\\', ':']) {
        return Err(format!("“{chamber_name}” is not a chamber"));
    } else {
        format!("{chamber_name}.json")
    };
    Ok(anthill_folder.join(DATA_FOLDER).join(CHAMBERS_FOLDER).join(file_name))
}

/// Lee los datos de una cámara: `None` si todavía no tiene archivo. Si el archivo está dañado, lo
/// deja a un lado (`….ilegible.json`, para no perderlo ni pisarlo) y también devuelve `None`.
fn read_data(anthill_folder: &Path, chamber_name: &str) -> Result<Option<ChamberData>, String> {
    let file = chamber_file(anthill_folder, chamber_name)?;
    let text = match fs::read_to_string(&file) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("Could not read {}: {error}", file.display())),
    };
    match serde_json::from_str(&text) {
        Ok(data) => Ok(Some(data)),
        Err(_) => {
            let _ = fs::rename(&file, file.with_extension("ilegible.json"));
            Ok(None)
        }
    }
}

/// Guarda los datos de una cámara (creando `.ant/camaras/` si falta), con `write_atomic`.
fn save_data(anthill_folder: &Path, chamber_name: &str, data: &ChamberData) -> Result<(), String> {
    if !anthill_folder.is_dir() {
        return Err(format!("The anthill {} does not exist", anthill_folder.display()));
    }
    let file = chamber_file(anthill_folder, chamber_name)?;
    if let Some(folder) = file.parent() {
        fs::create_dir_all(folder).map_err(|error| format!("Could not create {}: {error}", folder.display()))?;
    }
    let data_with_version = ChamberData { version: FORMAT_VERSION, ..data.clone() };
    let text = serde_json::to_string_pretty(&data_with_version).map_err(|error| error.to_string())?;
    crate::write_atomic(&file, text.as_bytes())
}

/// Devuelve los datos de una cámara (o `None` si todavía no tiene), fuera del hilo principal.
#[tauri::command]
pub async fn read_chamber_data(anthill_folder: String, chamber_name: String) -> Result<Option<ChamberData>, String> {
    crate::in_background(move || read_data(Path::new(&anthill_folder), &chamber_name)).await
}

/// Guarda los datos de una cámara, fuera del hilo principal.
#[tauri::command]
pub async fn save_chamber_data(anthill_folder: String, chamber_name: String, data: ChamberData) -> Result<(), String> {
    crate::in_background(move || save_data(Path::new(&anthill_folder), &chamber_name, &data)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Los nombres de los campos en `.ant/` siguen siendo los de siempre, aunque en el código estén en inglés.
    #[test]
    fn keeps_the_field_names_on_disk() {
        let chamber = serde_json::to_string(&ChamberData { diary_mode: Some(true), ..ChamberData::default() }).unwrap();
        for name in ["\"fijados\"", "\"iconos_de_fijados\"", "\"opciones_de_compilacion_por_carpeta\"", "\"modo_diario\""] {
            assert!(chamber.contains(name), "falta {name} en {chamber}");
        }
        let anthill = serde_json::to_string(&AnthillData::default()).unwrap();
        assert!(anthill.contains("\"carpetas_ignoradas\""), "{anthill}");
    }

    #[test]
    fn saves_and_reads_each_chamber_data_in_hidden_folder() {
        let anthill = std::env::temp_dir().join(format!("ant-datos-{}", std::process::id()));
        fs::create_dir_all(&anthill).unwrap();
        assert_eq!(read_data(&anthill, "Novela").unwrap(), None, "sin archivo todavía");

        let data = ChamberData { pinned: vec!["Libro I/01.md#Inicio".into()], ..Default::default() };
        save_data(&anthill, "Novela", &data).unwrap();
        save_data(&anthill, ENTRANCE_CHAMBER, &ChamberData::default()).unwrap();
        assert!(anthill.join(".ant/camaras/Novela.json").is_file());
        assert!(anthill.join(".ant/camaras/.entrada.json").is_file());
        assert_eq!(read_data(&anthill, "Novela").unwrap(), Some(data));

        // Un archivo dañado se deja a un lado, sin perderlo, y la cámara empieza de cero.
        fs::write(anthill.join(".ant/camaras/Novela.json"), "{ esto no es JSON").unwrap();
        assert_eq!(read_data(&anthill, "Novela").unwrap(), None);
        assert!(anthill.join(".ant/camaras/Novela.ilegible.json").is_file());

        // Faltan campos: quedan vacíos.
        fs::write(anthill.join(".ant/camaras/Trabajo.json"), r#"{ "fijados": ["a.md"] }"#).unwrap();
        let incomplete_data = read_data(&anthill, "Trabajo").unwrap().unwrap();
        assert_eq!(incomplete_data.pinned, vec!["a.md"]);
        assert!(incomplete_data.pin_icons.is_empty());

        fs::remove_dir_all(&anthill).unwrap();
    }

    #[test]
    fn saves_and_reads_hidden_folders_of_anthill() {
        let anthill = std::env::temp_dir().join(format!("ant-datos-hormiguero-{}", std::process::id()));
        fs::create_dir_all(&anthill).unwrap();
        assert_eq!(read_anthill_data_in(&anthill).unwrap(), AnthillData::default(), "sin archivo todavía");

        let data = AnthillData { hidden_folders: vec!["Adjuntos".into()], ..Default::default() };
        save_anthill_data_in(&anthill, &data).unwrap();
        assert!(anthill.join(".ant/hormiguero.json").is_file());
        assert_eq!(read_anthill_data_in(&anthill).unwrap(), data);

        // Un archivo dañado se deja a un lado y se empieza de cero.
        fs::write(anthill.join(".ant/hormiguero.json"), "{ roto").unwrap();
        assert_eq!(read_anthill_data_in(&anthill).unwrap(), AnthillData::default());
        assert!(anthill.join(".ant/hormiguero.ilegible.json").is_file());

        fs::remove_dir_all(&anthill).unwrap();
    }

    #[test]
    fn rejects_names_that_escape_the_folder() {
        let anthill = Path::new("/h");
        for odd_name in ["", "..", "../otra", "a/b", "a\\b", ".oculta"] {
            assert!(chamber_file(anthill, odd_name).is_err(), "{odd_name}");
        }
        assert!(chamber_file(anthill, "Mi novela").unwrap().ends_with(".ant/camaras/Mi novela.json"));
    }
}
