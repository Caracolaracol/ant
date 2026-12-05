// Modo diario: cada día del calendario de la barra lateral tiene su nota en la carpeta `Daily`
// de la cámara abierta, con la fecha como nombre (`Daily/2026-11-20.md`). Este módulo
// crea la carpeta y la nota la primera vez que se pide un día, y si ya existen no las toca. Si el
// cámara ya tiene una carpeta `Daily` (aunque esté escrita `daily` o `DAILY`), se usa esa. En
// una cámara cifrada la nota se crea cifrada (ver `encrypted_chambers.rs`).

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

/// Nombre de la carpeta de notas diarias, dentro de la cámara.
const DIARY_FOLDER_NAME: &str = "Daily";

/// Busca la carpeta de notas diarias de la cámara: la que ya exista con ese nombre, sin
/// importar mayúsculas, o si no hay ninguna, `Daily` dentro de la cámara (que se creará).
fn diary_folder(chamber_folder: &Path) -> PathBuf {
    fs::read_dir(chamber_folder)
        .ok()
        .and_then(|folder_contents| {
            folder_contents.filter_map(Result::ok).find(|entry| {
                entry.file_name().to_string_lossy().eq_ignore_ascii_case(DIARY_FOLDER_NAME) && entry.path().is_dir()
            })
        })
        .map(|entry| entry.path())
        .unwrap_or_else(|| chamber_folder.join(DIARY_FOLDER_NAME))
}

/// Acepta solo fechas con forma `AAAA-MM-DD`, para que el nombre del archivo nunca pueda
/// salirse de la carpeta `Daily` (nada de `/` ni `..`).
fn is_valid_day_key(day_key: &str) -> bool {
    let characters = day_key.as_bytes();
    characters.len() == 10
        && characters.iter().enumerate().all(|(position, character)| {
            if position == 4 || position == 7 { *character == b'-' } else { character.is_ascii_digit() }
        })
}

/// Devuelve la ruta de la nota del día `day_key` (`AAAA-MM-DD`) dentro de la carpeta
/// `Daily` de la cámara (ver `diary_folder`). Si esa carpeta no existe la crea, y si la
/// nota no existe la crea con `initial_text` (el título con la fecha, que arma la interfaz).
/// Una nota que ya existe no se modifica.
#[tauri::command]
pub fn open_or_create_daily_note(app: tauri::AppHandle, chamber_folder: String, day_key: String, initial_text: String) -> Result<String, String> {
    daily_note(&crate::encrypted_chambers::keys_of(&app), chamber_folder, day_key, initial_text)
}

/// Lo que hace `open_or_create_daily_note`, con las llaves de las cámaras cifradas a mano (para probarlo).
fn daily_note(keys: &crate::encrypted_chambers::OpenKeys, chamber_folder: String, day_key: String, initial_text: String) -> Result<String, String> {
    if !is_valid_day_key(&day_key) {
        return Err(format!("Invalid date: {day_key}"));
    }
    let chamber = Path::new(&chamber_folder);
    if !chamber.is_dir() {
        return Err(format!("The folder {chamber_folder} does not exist"));
    }
    let diary_folder = diary_folder(chamber);
    fs::create_dir_all(&diary_folder).map_err(|error| format!("Could not create {}: {error}", diary_folder.display()))?;
    let note_path = diary_folder.join(format!("{day_key}.md"));
    if crate::encrypted_chambers::encrypted_chamber_containing(&note_path).is_some() {
        if !crate::encrypted_chambers::file_exists(&note_path) {
            crate::encrypted_chambers::write_file(keys, &note_path, initial_text.as_bytes())?;
        }
        return Ok(note_path.to_string_lossy().into_owned());
    }
    // `create_new` falla si el archivo ya existe: así nunca se pisa una nota escrita.
    match OpenOptions::new().write(true).create_new(true).open(&note_path) {
        Ok(mut new_file) => new_file
            .write_all(initial_text.as_bytes())
            .map_err(|error| format!("Could not write {}: {error}", note_path.display()))?,
        Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
        Err(error) => return Err(format!("Could not create {}: {error}", note_path.display())),
    }
    Ok(note_path.to_string_lossy().into_owned())
}

/// Pruebas del modo diario: crea la carpeta y la nota, no pisa una nota existente y rechaza
/// fechas que podrían salirse de `Daily`.
#[cfg(test)]
mod tests {
    use super::*;

    /// Carpeta temporal vacía y única para cada prueba.
    fn temporary_folder(test_name: &str) -> String {
        let folder = std::env::temp_dir().join(format!("ant-diario-{test_name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        folder.to_string_lossy().into_owned()
    }

    #[test]
    fn creates_folder_and_note_without_overwriting() {
        let anthill = temporary_folder("crear");
        let note_path = daily_note(&Default::default(), anthill.clone(), "2026-11-20".into(), "# Hoy\n".into()).unwrap();
        assert!(note_path.ends_with("Daily/2026-11-20.md"));
        assert_eq!(fs::read_to_string(&note_path).unwrap(), "# Hoy\n");
        fs::write(&note_path, "escrito").unwrap();
        daily_note(&Default::default(), anthill, "2026-11-20".into(), "# Otro\n".into()).unwrap();
        assert_eq!(fs::read_to_string(&note_path).unwrap(), "escrito");
    }

    #[test]
    fn uses_the_existing_daily_folder() {
        let anthill = temporary_folder("existente");
        fs::create_dir_all(Path::new(&anthill).join("daily")).unwrap();
        let note_path = daily_note(&Default::default(), anthill.clone(), "2026-11-21".into(), String::new()).unwrap();
        assert!(note_path.ends_with("daily/2026-11-21.md"), "{note_path}");
        assert_eq!(fs::read_dir(&anthill).unwrap().count(), 1);
    }

    #[test]
    fn rejects_odd_dates() {
        let anthill = temporary_folder("raras");
        for odd_date in ["../../x.md", "2026-11-2", "2026/11/20", "aaaa-bb-cc"] {
            assert!(daily_note(&Default::default(), anthill.clone(), odd_date.into(), String::new()).is_err(), "{odd_date}");
        }
    }
}
