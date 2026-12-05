// The anthill's data in its hidden `.ant/` folder (like `.obsidian/` in a vault): what belongs to
// the notes and not to this computer, so it travels with the anthill when it's moved, synced
// (iCloud, Dropbox, git) or backed up. One file for the whole anthill and one per chamber:
//
//   .ant/hormiguero.json          the whole anthill's: the folders that aren't chambers
//   .ant/camaras/Novela.json      pins, their icons, the «Compile and export» options,
//                                 the editor options and the chamber's diary mode
//   .ant/camaras/.entrada.json    the same for the «Entrance» (the loose notes at the root)
//
// The paths inside are relative to the chamber and use `/` (the interface converts them, in
// `src/anthill/chamberData.ts`), so they work on another computer or system. What belongs to this
// computer (language, colors, panel width, where the anthill is) stays in `ajustes.json`. The
// field names on disk keep their Spanish names (`#[serde(rename = "…")]`).

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use crate::folders::ENTRANCE_CHAMBER;

/// Hidden data folder, at the anthill's root.
pub const DATA_FOLDER: &str = ".ant";
/// Subfolder with one file per chamber.
const CHAMBERS_FOLDER: &str = "camaras";
/// The «Entrance»'s file: it starts with «.» because no real chamber can be named that.
const ENTRANCE_FILE: &str = ".entrada.json";
/// File with what belongs to the whole anthill, not to a chamber.
const ANTHILL_FILE: &str = "hormiguero.json";
/// Version of the files' format, in case its shape changes later.
const FORMAT_VERSION: u32 = 1;

/// What's saved for a chamber. Fields missing in the file stay empty. Must match `ChamberData`
/// in `src/anthill/chamberData.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ChamberData {
    /// Format version (`FORMAT_VERSION`).
    pub version: u32,
    /// Pinned notes, folders and chapters, in order: path relative to the chamber, or
    /// `path#heading` for a chapter.
    #[serde(rename = "fijados")]
    pub pinned: Vec<String>,
    /// Icon chosen for each pin, by its key in `pinned`.
    #[serde(rename = "iconos_de_fijados")]
    pub pin_icons: BTreeMap<String, String>,
    /// «Compile and export» options per folder (relative to the chamber; `.` is the chamber itself).
    /// Its shape is defined by the interface (`CompileOptions`).
    #[serde(rename = "opciones_de_compilacion_por_carpeta")]
    pub compile_options_by_folder: BTreeMap<String, serde_json::Value>,
    /// The chamber's editor options (typography, page and code). Their shape is defined by the
    /// interface (`EditorOptions`); without them, the chamber uses the general settings'.
    #[serde(rename = "opciones_del_editor", skip_serializing_if = "Option::is_none")]
    pub editor_options: Option<serde_json::Value>,
    /// Old shape of the editor options (a mode: escritor, programador or simple). The interface
    /// converts it when reading it and removes it when saving the new options.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub editor: Option<serde_json::Value>,
    /// The chamber's diary mode (calendar in the sidebar and notes in `Daily/`). Without it, the
    /// chamber uses the general settings' `diary_mode` (from when there was one for all).
    #[serde(rename = "modo_diario", skip_serializing_if = "Option::is_none")]
    pub diary_mode: Option<bool>,
    /// The chamber's task list (the `todo.txt` at its root, in Tuxedo Task's format): the Tasks
    /// button at the top of the sidebar. Without it, the chamber has no task list.
    #[serde(rename = "modo_tareas", skip_serializing_if = "Option::is_none")]
    pub tasks_mode: Option<bool>,
    /// How its task list looks (sort order, filters, panels, saved searches…). Its shape is defined
    /// by the interface (`TaskOptions` in `src/tasks/taskOptions.ts`).
    #[serde(rename = "opciones_de_tareas", skip_serializing_if = "Option::is_none")]
    pub task_options: Option<serde_json::Value>,
    /// The chamber's own appearance (colors, background and typography), if the user gave it one.
    /// Its shape is defined by the interface (`Appearance` in `src/appearance.ts`).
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

/// What's saved for the whole anthill. Must match `AnthillData` in `src/anthill/anthillData.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct AnthillData {
    /// Format version (`FORMAT_VERSION`).
    pub version: u32,
    /// Top-level folders the user said aren't chambers (for example, one for attachments or
    /// templates): they stay on disk, but the app doesn't offer them as chambers.
    #[serde(rename = "carpetas_ignoradas")]
    pub hidden_folders: Vec<String>,
    /// How the whole anthill's task list looks (if one was chosen for everything). Its shape is
    /// defined by the interface (`TaskOptions` in `src/tasks/taskOptions.ts`).
    #[serde(rename = "opciones_de_tareas", skip_serializing_if = "Option::is_none")]
    pub task_options: Option<serde_json::Value>,
}

impl Default for AnthillData {
    fn default() -> Self {
        AnthillData { version: FORMAT_VERSION, hidden_folders: Vec::new(), task_options: None }
    }
}

/// Reads the whole anthill's data: the defaults if it has no file yet. If it's damaged, it's set
/// aside (`hormiguero.ilegible.json`) and starts from scratch.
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

/// Saves the whole anthill's data (creating `.ant/` if missing), with `write_atomic`.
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

/// Returns the whole anthill's data, off the main thread.
#[tauri::command]
pub async fn read_anthill_data(anthill_folder: String) -> Result<AnthillData, String> {
    crate::in_background(move || read_anthill_data_in(Path::new(&anthill_folder))).await
}

/// Saves the whole anthill's data, off the main thread.
#[tauri::command]
pub async fn save_anthill_data(anthill_folder: String, data: AnthillData) -> Result<(), String> {
    crate::in_background(move || save_anthill_data_in(Path::new(&anthill_folder), &data)).await
}

/// Path of a chamber's data file. Rejects names that could escape `.ant/`.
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

/// Reads a chamber's data: `None` if it has no file yet. If the file is damaged, it's set aside
/// (`….ilegible.json`, so it isn't lost or overwritten) and `None` is returned too.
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

/// Saves a chamber's data (creating `.ant/camaras/` if missing), with `write_atomic`.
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

/// Returns a chamber's data (or `None` if it has none yet), off the main thread.
#[tauri::command]
pub async fn read_chamber_data(anthill_folder: String, chamber_name: String) -> Result<Option<ChamberData>, String> {
    crate::in_background(move || read_data(Path::new(&anthill_folder), &chamber_name)).await
}

/// Saves a chamber's data, off the main thread.
#[tauri::command]
pub async fn save_chamber_data(anthill_folder: String, chamber_name: String, data: ChamberData) -> Result<(), String> {
    crate::in_background(move || save_data(Path::new(&anthill_folder), &chamber_name, &data)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The field names in `.ant/` stay the usual ones, even though they're in English in the code.
    #[test]
    fn keeps_the_field_names_on_disk() {
        let chamber = serde_json::to_string(&ChamberData { diary_mode: Some(true), ..ChamberData::default() }).unwrap();
        for name in ["\"fijados\"", "\"iconos_de_fijados\"", "\"opciones_de_compilacion_por_carpeta\"", "\"modo_diario\""] {
            assert!(chamber.contains(name), "{name} missing in {chamber}");
        }
        let anthill = serde_json::to_string(&AnthillData::default()).unwrap();
        assert!(anthill.contains("\"carpetas_ignoradas\""), "{anthill}");
    }

    #[test]
    fn saves_and_reads_each_chamber_data_in_hidden_folder() {
        let anthill = std::env::temp_dir().join(format!("ant-datos-{}", std::process::id()));
        fs::create_dir_all(&anthill).unwrap();
        assert_eq!(read_data(&anthill, "Novela").unwrap(), None, "no file yet");

        let data = ChamberData { pinned: vec!["Libro I/01.md#Inicio".into()], ..Default::default() };
        save_data(&anthill, "Novela", &data).unwrap();
        save_data(&anthill, ENTRANCE_CHAMBER, &ChamberData::default()).unwrap();
        assert!(anthill.join(".ant/camaras/Novela.json").is_file());
        assert!(anthill.join(".ant/camaras/.entrada.json").is_file());
        assert_eq!(read_data(&anthill, "Novela").unwrap(), Some(data));

        // A damaged file is set aside, without losing it, and the chamber starts from scratch.
        fs::write(anthill.join(".ant/camaras/Novela.json"), "{ esto no es JSON").unwrap();
        assert_eq!(read_data(&anthill, "Novela").unwrap(), None);
        assert!(anthill.join(".ant/camaras/Novela.ilegible.json").is_file());

        // Missing fields: they stay empty.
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
        assert_eq!(read_anthill_data_in(&anthill).unwrap(), AnthillData::default(), "no file yet");

        let data = AnthillData { hidden_folders: vec!["Adjuntos".into()], ..Default::default() };
        save_anthill_data_in(&anthill, &data).unwrap();
        assert!(anthill.join(".ant/hormiguero.json").is_file());
        assert_eq!(read_anthill_data_in(&anthill).unwrap(), data);

        // A damaged file is set aside and it starts from scratch.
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
