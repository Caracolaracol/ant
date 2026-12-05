// The anthill's folders and its chambers: the chambers the anthill has (its top-level folders and,
// if there are loose notes at the root, the «Entrance»), the open chamber's tree for the sidebar
// (subfolders and .md, .markdown, .txt notes, folders first and then by name), creating new
// folders and notes and renaming a chamber.

use serde::Serialize;
use std::fs;
use std::path::Path;

/// File extensions considered notes.
const NOTE_EXTENSIONS: [&str; 3] = ["md", "markdown", "txt"];
/// Folders never shown (project dependencies), besides the hidden ones (starting with «.»).
const SKIPPED_FOLDERS: [&str; 2] = ["node_modules", "target"];
/// Name the «Entrance» is listed with: the chamber of the loose notes at the anthill's root. It's
/// «.» (the folder itself) because no real folder can be named that; the interface shows it as
/// «Entrance» (`ENTRANCE_CHAMBER` in `src/anthill/anthill.ts`).
pub const ENTRANCE_CHAMBER: &str = ".";
/// Maximum depth of the tree, so huge folders aren't walked endlessly.
const MAX_TREE_DEPTH: usize = 12;

/// An element of the tree: a folder (with its children) or a note. Sent to the interface with
/// camelCase names (`isFolder`), like `TreeEntry` in `src/folderTree.ts`.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeEntry {
    name: String,
    path: String,
    is_folder: bool,
    children: Vec<TreeEntry>,
}

/// Reads a folder recursively. Folders without any note inside are left out so the tree shows only
/// what's useful (for example, an images folder), except completely empty ones: a just-created one
/// (right click → New folder…) has to show so it can be filled. Read errors in a subfolder
/// (permissions) are skipped silently.
fn read_tree(folder: &Path, profundidad: usize) -> Vec<TreeEntry> {
    let Ok(folder_contents) = fs::read_dir(folder) else { return Vec::new() };
    let mut entries: Vec<TreeEntry> = folder_contents
        .filter_map(Result::ok)
        .filter_map(|dir_entry| {
            let name = dir_entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                return None;
            }
            let path = dir_entry.path();
            if path.is_dir() {
                if is_skipped_folder(&name) || profundidad >= MAX_TREE_DEPTH {
                    return None;
                }
                let children = read_tree(&path, profundidad + 1);
                if children.is_empty() && !is_empty_folder(&path) {
                    return None;
                }
                Some(TreeEntry { name, path: path.to_string_lossy().into_owned(), is_folder: true, children })
            } else {
                // An encrypted note (`Banco.md.age`, in an encrypted chamber) shows with its name
                // without `.age`: for the rest of the app it's called `Banco.md`.
                let (name, path) = match name.strip_suffix(".age") {
                    Some(unencrypted_name) => (unencrypted_name.to_string(), path.with_extension("")),
                    None => (name, path),
                };
                let extension = path.extension()?.to_str()?.to_lowercase();
                NOTE_EXTENSIONS.contains(&extension.as_str()).then(|| TreeEntry {
                    name,
                    path: path.to_string_lossy().into_owned(),
                    is_folder: false,
                    children: Vec::new(),
                })
            }
        })
        .collect();
    // If a note ended up both encrypted and unencrypted (a cut in the middle of encrypting), it goes once.
    entries.sort_by(|una, other| una.path.cmp(&other.path));
    entries.dedup_by(|una, other| una.path == other.path);
    // Folders first; within each group, alphabetical order ignoring case.
    entries.sort_by(|una, other| {
        other.is_folder.cmp(&una.is_folder).then_with(|| una.name.to_lowercase().cmp(&other.name.to_lowercase()))
    });
    entries
}

/// Whether a folder is always ignored: hidden ones (`.ant`, `.obsidian`, `.git`…) and project
/// dependency ones.
pub(crate) fn is_skipped_folder(name: &str) -> bool {
    name.starts_with('.') || SKIPPED_FOLDERS.contains(&name)
}

/// Whether a folder has nothing visible inside (ignores hidden things, like `.DS_Store`).
fn is_empty_folder(folder: &Path) -> bool {
    fs::read_dir(folder).is_ok_and(|mut contents| {
        !contents.any(|dir_entry| dir_entry.is_ok_and(|dir_entry| !dir_entry.file_name().to_string_lossy().starts_with('.')))
    })
}

/// Whether the file is a note (by its extension, ignoring case) and isn't hidden.
fn is_note_file(path: &Path) -> bool {
    let is_hidden = path.file_name().is_some_and(|name| name.to_string_lossy().starts_with('.'));
    let extension = path.extension().and_then(|extension| extension.to_str()).map(str::to_lowercase);
    !is_hidden && extension.is_some_and(|extension| NOTE_EXTENSIONS.contains(&extension.as_str()))
}

/// Loose notes of a folder: only its note files, without going into subfolders. It's the
/// «Entrance»'s tree (those at the anthill's root; the subfolders are the other chambers).
fn notas_sueltas_de(folder: &Path) -> Vec<TreeEntry> {
    let Ok(folder_contents) = fs::read_dir(folder) else { return Vec::new() };
    let mut notes: Vec<TreeEntry> = folder_contents
        .filter_map(Result::ok)
        .map(|dir_entry| dir_entry.path())
        .filter(|path| path.is_file() && is_note_file(path))
        .map(|path| TreeEntry {
            name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
            path: path.to_string_lossy().into_owned(),
            is_folder: false,
            children: Vec::new(),
        })
        .collect();
    notes.sort_by_key(|note| note.name.to_lowercase());
    notes
}

/// Returns a folder's tree of notes or, with `only_loose_notes` (the «Entrance»), only the notes
/// at its top level. Runs on a separate thread (`in_background`): an anthill with thousands of
/// notes doesn't freeze the window while it's read.
#[tauri::command]
pub async fn read_folder_tree(folder_path: String, only_loose_notes: Option<bool>) -> Result<Vec<TreeEntry>, String> {
    crate::in_background(move || {
        let folder = Path::new(&folder_path);
        if !folder.is_dir() {
            return Err(format!("The folder {folder_path} does not exist"));
        }
        Ok(if only_loose_notes.unwrap_or(false) { notas_sueltas_de(folder) } else { read_tree(folder, 0) })
    })
    .await
}

/// The anthill's chambers: the names of its top-level folders (without hidden or dependency ones),
/// in alphabetical order ignoring case. Unlike the tree, it includes empty folders: a just-dug
/// chamber has no notes yet. If there are loose notes at the root, the first is the «Entrance»
/// (`ENTRANCE_CHAMBER`); without loose notes, it doesn't appear.
fn chambers_of(anthill_folder: &Path) -> Result<Vec<String>, String> {
    let contents = fs::read_dir(anthill_folder)
        .map_err(|error| format!("Could not read the anthill {}: {error}", anthill_folder.display()))?;
    let mut has_loose_notes = false;
    let mut chamber_names: Vec<String> = Vec::new();
    for dir_entry in contents.filter_map(Result::ok) {
        let path = dir_entry.path();
        if path.is_dir() {
            let name = dir_entry.file_name().to_string_lossy().into_owned();
            if !is_skipped_folder(&name) {
                chamber_names.push(name);
            }
        } else if is_note_file(&path) {
            has_loose_notes = true;
        }
    }
    chamber_names.sort_by_key(|name| name.to_lowercase());
    if has_loose_notes {
        chamber_names.insert(0, ENTRANCE_CHAMBER.to_string());
    }
    Ok(chamber_names)
}

/// Returns the anthill's chambers (see `chambers_of`), off the main thread.
#[tauri::command]
pub async fn list_chambers(anthill_folder: String) -> Result<Vec<String>, String> {
    crate::in_background(move || chambers_of(Path::new(&anthill_folder))).await
}

/// Checks that a rename doesn't overwrite another entry; it accepts the same entry if the file
/// system is case-insensitive and only the name's casing changed.
fn check_rename_destination(source: &Path, destination: &Path) -> Result<(), String> {
    match fs::symlink_metadata(destination) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Ok(data) if !data.is_symlink() && fs::canonicalize(source).is_ok_and(|path| fs::canonicalize(destination).is_ok_and(|other| path == other)) => Ok(()),
        Ok(_) => Err(format!("{} already exists", destination.display())),
        Err(error) => Err(format!("Could not check {}: {error}", destination.display())),
    }
}

/// Renames a real chamber and moves its `.ant/` file without changing its content. That file's
/// paths are relative, so they aren't rewritten. If the second rename fails, it tries to put the
/// folder back and deletes nothing.
fn change_chamber_name(anthill: &Path, previous_name: &str, new_name: &str) -> Result<(), String> {
    if previous_name.is_empty() || is_skipped_folder(previous_name) || previous_name.contains(['/', '\\', ':', '\0']) {
        return Err(format!("“{previous_name}” is not a chamber"));
    }
    if new_name.is_empty() || is_skipped_folder(new_name) || new_name.ends_with('.')
        || new_name.contains(['/', '\\', ':', '\0', '"', '*', '?', '<', '>', '|'])
    {
        return Err(format!("“{new_name}” cannot be a chamber name"));
    }
    let previous_folder = anthill.join(previous_name);
    let new_folder = anthill.join(new_name);
    if !fs::symlink_metadata(&previous_folder).is_ok_and(|data| data.is_dir()) {
        return Err(format!("{} is not a chamber folder", previous_folder.display()));
    }
    if previous_name == new_name { return Ok(()); }

    let previous_file = crate::anthill_data::chamber_file(anthill, previous_name)?;
    let new_file = crate::anthill_data::chamber_file(anthill, new_name)?;
    let has_file = match fs::symlink_metadata(&previous_file) {
        Ok(data) if data.is_file() => true,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
        _ => return Err(format!("Could not access the chamber settings at {}", previous_file.display())),
    };
    check_rename_destination(&previous_folder, &new_folder)?;
    check_rename_destination(&previous_file, &new_file)?;
    fs::rename(&previous_folder, &new_folder)
        .map_err(|error| format!("Could not rename {}: {error}", previous_folder.display()))?;
    if has_file && let Err(error) = fs::rename(&previous_file, &new_file) {
        let message = format!("Could not move the chamber settings at {}: {error}", previous_file.display());
        return match fs::rename(&new_folder, &previous_folder) {
            Ok(()) => Err(message),
            Err(error_on_restore) => Err(format!("{message}. The folder is at {} and couldn't be moved back: {error_on_restore}", new_folder.display())),
        };
    }
    Ok(())
}

/// Renames in the background; an encrypted chamber is unlocked again at its new path.
#[tauri::command]
pub async fn rename_chamber(app: tauri::AppHandle, anthill_folder: String, previous_name: String, new_name: String) -> Result<String, String> {
    let keys = crate::encrypted_chambers::keys_of(&app);
    crate::in_background(move || {
        let anthill = Path::new(&anthill_folder);
        let new_name = new_name.trim();
        change_chamber_name(anthill, &previous_name, new_name)?;
        if previous_name != new_name {
            keys.forget_key(&anthill.join(&previous_name));
        }
        Ok(new_name.to_string())
    }).await
}

/// Creates the folder `folder_name` inside `folder_to_create_it_in` and returns its path: a new
/// anthill (in Documents or elsewhere) or a new chamber (inside the anthill). It doesn't use an
/// existing folder (that's what «choose a folder» or opening that chamber are for), so it never
/// mixes something new with what was already there.
#[tauri::command]
pub fn create_new_folder(folder_to_create_it_in: String, folder_name: String) -> Result<String, String> {
    let name = folder_name.trim();
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':']) {
        return Err(format!("“{name}” cannot be a folder name"));
    }
    let parent_folder = Path::new(&folder_to_create_it_in);
    if !parent_folder.is_dir() {
        return Err(format!("The folder {} does not exist", parent_folder.display()));
    }
    let new_folder = parent_folder.join(name);
    if new_folder.exists() {
        return Err(format!("There is already a “{name}” folder in {}", parent_folder.display()));
    }
    fs::create_dir(&new_folder).map_err(|error| format!("Could not create {}: {error}", new_folder.display()))?;
    Ok(new_folder.to_string_lossy().into_owned())
}

/// Creates an empty note `note_name` inside `folder_to_create_it_in` (adding `.md` if it doesn't
/// end in a note extension) and returns its path. It's «New note» (Cmd+N, right click). It never
/// overwrites an existing note: if the name is taken, it fails with a notice. In an encrypted
/// chamber it creates it encrypted (see `encrypted_chambers.rs`).
#[tauri::command]
pub fn create_new_note(app: tauri::AppHandle, folder_to_create_it_in: String, note_name: String) -> Result<String, String> {
    create_note(&crate::encrypted_chambers::keys_of(&app), &folder_to_create_it_in, &note_name)
}

/// What `create_new_note` does, with the encrypted chambers' keys passed by hand (to test it).
fn create_note(keys: &crate::encrypted_chambers::OpenKeys, folder_to_create_it_in: &str, note_name: &str) -> Result<String, String> {
    let name = note_name.trim();
    if name.is_empty() || name.starts_with('.') || name.contains(['/', '\\', ':']) {
        return Err(format!("“{name}” cannot be a note name"));
    }
    let folder = Path::new(&folder_to_create_it_in);
    if !folder.is_dir() {
        return Err(format!("The folder {} does not exist", folder.display()));
    }
    let file_name = if is_note_file(Path::new(name)) { name.to_string() } else { format!("{name}.md") };
    let note_path = folder.join(&file_name);
    if crate::encrypted_chambers::encrypted_chamber_containing(&note_path).is_some() {
        if crate::encrypted_chambers::file_exists(&note_path) {
            return Err(format!("There is already a note “{file_name}” in {}", folder.display()));
        }
        crate::encrypted_chambers::write_file(keys, &note_path, b"")?;
        return Ok(note_path.to_string_lossy().into_owned());
    }
    // `create_new` fails if the file already exists, without the race of checking first and creating after.
    fs::OpenOptions::new().write(true).create_new(true).open(&note_path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::AlreadyExists {
            format!("There is already a note “{file_name}” in {}", folder.display())
        } else {
            format!("Could not create {}: {error}", note_path.display())
        }
    })?;
    Ok(note_path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_folder_without_overwriting_existing() {
        let test_folder = std::env::temp_dir().join(format!("ant-hormiguero-{}", std::process::id()));
        fs::create_dir_all(&test_folder).unwrap();
        let parent_folder = test_folder.to_string_lossy().into_owned();
        let created_folder = create_new_folder(parent_folder.clone(), " Novela ".into()).unwrap();
        assert!(Path::new(&created_folder).is_dir());
        assert!(created_folder.ends_with("Novela"));
        assert!(create_new_folder(parent_folder.clone(), "Novela".into()).is_err());
        assert!(create_new_folder(parent_folder.clone(), "a/b".into()).is_err());
        assert!(create_new_folder(parent_folder.clone(), "  ".into()).is_err());
        assert!(create_new_folder(parent_folder, ".oculta".into()).is_err());
        fs::remove_dir_all(test_folder).unwrap();
    }

    #[test]
    fn chambers_are_the_top_level_folders() {
        let anthill = std::env::temp_dir().join(format!("ant-camaras-{}", std::process::id()));
        for folder in ["trabajo", "Novela/Capítulos", "Personal", ".ant", "node_modules"] {
            fs::create_dir_all(anthill.join(folder)).unwrap();
        }
        fs::write(anthill.join("imagen.png"), "no es una nota").unwrap();
        assert_eq!(chambers_of(&anthill).unwrap(), vec!["Novela", "Personal", "trabajo"]);
        // With a loose note at the root the «Entrance» appears, first, and its tree has only that note.
        fs::write(anthill.join("Suelta.MD"), "nota fuera de las cámaras").unwrap();
        assert_eq!(chambers_of(&anthill).unwrap(), vec![ENTRANCE_CHAMBER, "Novela", "Personal", "trabajo"]);
        let entrance_notes = notas_sueltas_de(&anthill);
        assert_eq!(entrance_notes.len(), 1);
        assert_eq!(entrance_notes[0].name, "Suelta.MD");
        fs::remove_dir_all(&anthill).unwrap();
        assert!(chambers_of(&anthill).is_err());
    }

    /// Moves notes and settings without touching their bytes, and never mixes chambers or overwrites orphaned data.
    #[test]
    fn renames_chamber_and_its_data() {
        let anthill = std::env::temp_dir().join(format!("ant-renombrar-camara-{}", std::process::id()));
        for folder in ["Novela/Capitulos", "Trabajo", ".ant/camaras"] {
            fs::create_dir_all(anthill.join(folder)).unwrap();
        }
        fs::write(anthill.join("Novela/Capitulos/01.md.age"), b"nota cifrada").unwrap();
        fs::write(anthill.join("Novela/.ant-llave.age"), b"llave cifrada").unwrap();
        let settings = br#"{"fijados":["Capitulos/01.md"]}"#;
        fs::write(anthill.join(".ant/camaras/Novela.json"), settings).unwrap();
        fs::write(anthill.join(".ant/camaras/Personal.json"), b"datos previos").unwrap();
        for new_name in ["Trabajo", "Personal", "..", "../otra", "target", "con/barra"] {
            assert!(change_chamber_name(&anthill, "Novela", new_name).is_err(), "{new_name}");
        }
        assert!(change_chamber_name(&anthill, ENTRANCE_CHAMBER, "Entrada real").is_err());
        assert!(anthill.join("Novela").is_dir());
        assert_eq!(fs::read(anthill.join(".ant/camaras/Personal.json")).unwrap(), b"datos previos");

        change_chamber_name(&anthill, "Novela", "Libro").unwrap();
        assert!(!anthill.join("Novela").exists());
        assert!(!anthill.join(".ant/camaras/Novela.json").exists());
        assert_eq!(fs::read(anthill.join("Libro/Capitulos/01.md.age")).unwrap(), b"nota cifrada");
        assert_eq!(fs::read(anthill.join("Libro/.ant-llave.age")).unwrap(), b"llave cifrada");
        assert_eq!(fs::read(anthill.join(".ant/camaras/Libro.json")).unwrap(), settings);
        change_chamber_name(&anthill, "Libro", "libro").unwrap();
        assert_eq!(chambers_of(&anthill).unwrap(), vec!["libro", "Trabajo"]);
        fs::remove_dir_all(&anthill).unwrap();
    }

    #[test]
    fn creates_new_note_without_overwriting_another() {
        let test_folder = std::env::temp_dir().join(format!("ant-nota-nueva-{}", std::process::id()));
        fs::create_dir_all(&test_folder).unwrap();
        let folder = test_folder.to_string_lossy().into_owned();
        let created_note = create_note(&Default::default(), &folder, " Capítulo 1 ").unwrap();
        assert!(created_note.ends_with("Capítulo 1.md"));
        assert_eq!(fs::read_to_string(&created_note).unwrap(), "");
        fs::write(&created_note, "texto que no se pisa").unwrap();
        assert!(create_note(&Default::default(), &folder, "Capítulo 1").is_err());
        assert_eq!(fs::read_to_string(&created_note).unwrap(), "texto que no se pisa");
        assert!(create_note(&Default::default(), &folder, "ideas.txt").unwrap().ends_with("ideas.txt"));
        assert!(create_note(&Default::default(), &folder, "a/b").is_err());
        assert!(create_note(&Default::default(), &folder, "").is_err());
        fs::remove_dir_all(test_folder).unwrap();
    }

    #[test]
    fn tree_shows_empty_folders_but_not_ones_with_only_other_files() {
        let chamber = std::env::temp_dir().join(format!("ant-arbol-{}", std::process::id()));
        for folder in ["Vacia", "Imagenes", "Libro"] {
            fs::create_dir_all(chamber.join(folder)).unwrap();
        }
        fs::write(chamber.join("Vacia/.DS_Store"), "").unwrap();
        fs::write(chamber.join("Imagenes/mapa.png"), "").unwrap();
        fs::write(chamber.join("Libro/01.md"), "").unwrap();
        let names: Vec<String> = read_tree(&chamber, 0).into_iter().map(|entry| entry.name).collect();
        assert_eq!(names, vec!["Libro", "Vacia"]);
        fs::remove_dir_all(&chamber).unwrap();
    }

    #[test]
    fn sends_is_folder_in_camel_case() {
        let entry = TreeEntry { name: "a".into(), path: "/a".into(), is_folder: true, children: Vec::new() };
        assert!(serde_json::to_string(&entry).unwrap().contains("\"isFolder\":true"));
    }
}
