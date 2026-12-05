// Images in notes. An image dragged into a note (from outside the anthill) or pasted is saved in
// the `Images/` folder next to the note, with a name that doesn't overwrite another, and the note
// links it in Markdown with its relative path (`![](Images/photo.png)`). To show them, the window
// reads them with Tauri's file protocol (`asset:`), which only lets the folders allowed here be
// read (`allow_showing_images_from`). Images linked Obsidian-style, only by their name
// (`![[photo.png]]`), are also looked up in the anthill. In an encrypted chamber the image is
// saved encrypted (`Images/photo.png.age`) and the link doesn't change; to show it, the interface
// asks for its decrypted bytes (`encrypted_chambers::read_encrypted_image`).

use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

/// Folder, next to the note, where added images are saved.
pub const IMAGES_FOLDER: &str = "Images";
/// File extensions considered images.
pub const IMAGE_EXTENSIONS: [&str; 8] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];
/// Maximum depth when looking for an image by name in the anthill.
const MAX_SEARCH_DEPTH: usize = 12;

/// A file name safe for a Markdown link: without spaces (they become `-`) or characters that break
/// the link or the file system. It keeps accented letters.
fn safe_name(name: &str) -> String {
    let clean: String = name
        .trim()
        .chars()
        .map(|character| if character.is_whitespace() { '-' } else { character })
        .filter(|character| !"()[]<>#%?*:\"|\\/".contains(*character))
        .collect();
    let without_leading_dots = clean.trim_start_matches('.');
    if without_leading_dots.is_empty() { "imagen".into() } else { without_leading_dots.to_string() }
}

/// A free path for `file_name` inside `folder`: if an equal one already exists (also encrypted), it
/// adds `-2`, `-3`… before the extension. It never overwrites an image.
fn free_path(folder: &Path, file_name: &str) -> PathBuf {
    let requested_path = folder.join(file_name);
    if !crate::encrypted_chambers::file_exists(&requested_path) {
        return requested_path;
    }
    let base_name = Path::new(file_name).file_stem().map(|base| base.to_string_lossy().into_owned()).unwrap_or_default();
    let extension = Path::new(file_name).extension().map(|extension| format!(".{}", extension.to_string_lossy())).unwrap_or_default();
    (2..)
        .map(|number| folder.join(format!("{base_name}-{number}{extension}")))
        .find(|path| !crate::encrypted_chambers::file_exists(path))
        .expect("there is always a free number")
}

/// Creates `Images/` next to the note if missing and returns the free path for the image and the
/// relative link that goes in the note (`Images/photo.png`, always with `/`).
fn prepare_destination(note_folder: &Path, image_name: &str) -> Result<(PathBuf, String), String> {
    if !note_folder.is_dir() {
        return Err(format!("The folder {} does not exist", note_folder.display()));
    }
    let images_folder = note_folder.join(IMAGES_FOLDER);
    fs::create_dir_all(&images_folder).map_err(|error| format!("Could not create {}: {error}", images_folder.display()))?;
    let destination_path = free_path(&images_folder, &safe_name(image_name));
    let final_name = destination_path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    Ok((destination_path, format!("{IMAGES_FOLDER}/{final_name}")))
}

/// Whether the path has an image extension.
fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| IMAGE_EXTENSIONS.contains(&extension.to_lowercase().as_str()))
}

/// Copies an image (dragged from outside the anthill) to `Images/` next to the note and returns
/// the relative link for the note.
#[tauri::command]
pub async fn copy_image_next_to_note(app: tauri::AppHandle, image_path: String, note_folder: String) -> Result<String, String> {
    let keys = crate::encrypted_chambers::keys_of(&app);
    crate::in_background(move || {
        let imagen = Path::new(&image_path);
        if !is_image(imagen) || !imagen.is_file() {
            return Err(format!("{image_path} is not an image"));
        }
        let name = imagen.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let (destination_path, link) = prepare_destination(Path::new(&note_folder), &name)?;
        let image_bytes = fs::read(imagen).map_err(|error| format!("Could not read {image_path}: {error}"))?;
        crate::encrypted_chambers::write_file(&keys, &destination_path, &image_bytes)?;
        Ok(link)
    })
    .await
}

/// Saves a pasted image (the bytes arrive raw in the body; the note's folder and the name, in the
/// `folder` and `name` headers) in `Images/` next to the note, and returns the relative link for
/// the note.
#[tauri::command]
pub fn save_pasted_image(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(image_bytes) = request.body() else {
        return Err("Expected binary data".into());
    };
    let header = |name: &str| {
        request.headers().get(name).and_then(|value| value.to_str().ok()).map(crate::decode_header_path)
    };
    let note_folder = header("folder").ok_or("Missing note folder")?;
    let name = header("name").ok_or("Missing image name")?;
    let (destination_path, link) = prepare_destination(Path::new(&note_folder), &name)?;
    crate::encrypted_chambers::write_file(&crate::encrypted_chambers::keys_of(&app), &destination_path, image_bytes)?;
    Ok(link)
}

/// Lets the window show the images of a folder (without its subfolders) with the `asset:`
/// protocol. It's requested for each image's folder before showing it.
#[tauri::command]
pub fn allow_showing_images_from(app: tauri::AppHandle, folder: String) -> Result<(), String> {
    app.asset_protocol_scope().allow_directory(&folder, false).map_err(|error| error.to_string())
}

/// Recursively looks for a file named `name` (ignoring case), skipping hidden things.
fn find_by_name(folder: &Path, name: &str, profundidad: usize) -> Option<PathBuf> {
    let mut subfolders = Vec::new();
    for dir_entry in fs::read_dir(folder).ok()?.filter_map(Result::ok) {
        let entry_name = dir_entry.file_name().to_string_lossy().into_owned();
        if entry_name.starts_with('.') || entry_name == "node_modules" {
            continue;
        }
        let path = dir_entry.path();
        if path.is_dir() {
            subfolders.push(path);
        } else if entry_name.eq_ignore_ascii_case(name) {
            return Some(path);
        }
    }
    if profundidad >= MAX_SEARCH_DEPTH {
        return None;
    }
    subfolders.iter().find_map(|subfolder| find_by_name(subfolder, name, profundidad + 1))
}

/// Finds an image linked Obsidian-style, only with its name or a partial path (`![[photo.png]]`):
/// first next to the note, then from the anthill's root and, if not, in any folder of the
/// anthill. Returns its full path, or `None`.
#[tauri::command]
pub async fn find_image_in_anthill(name: String, note_folder: String, anthill: Option<String>) -> Result<Option<String>, String> {
    crate::in_background(move || {
        let candidates = [Some(PathBuf::from(&note_folder).join(&name)), anthill.as_ref().map(|root| Path::new(root).join(&name))];
        if let Some(found) = candidates.into_iter().flatten().find(|path| path.is_file()) {
            return Ok(Some(found.to_string_lossy().into_owned()));
        }
        let only_the_name = Path::new(&name).file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
        Ok(anthill
            .and_then(|root| find_by_name(Path::new(&root), &only_the_name, 0))
            .map(|path| path.to_string_lossy().into_owned()))
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn name_is_safe_for_a_link() {
        assert_eq!(safe_name("Captura de pantalla (1).png"), "Captura-de-pantalla-1.png");
        assert_eq!(safe_name("canción#2.jpg"), "canción2.jpg");
        assert_eq!(safe_name("..oculta.png"), "oculta.png");
        assert_eq!(safe_name("   "), "imagen");
    }

    #[test]
    fn saves_in_images_without_overwriting_and_finds_by_name() {
        let anthill = std::env::temp_dir().join(format!("ant-imagenes-{}", std::process::id()));
        let note_folder = anthill.join("Novela");
        fs::create_dir_all(&note_folder).unwrap();
        let (first, link) = prepare_destination(&note_folder, "mapa del nido.png").unwrap();
        assert_eq!(link, "Images/mapa-del-nido.png");
        fs::write(&first, "png").unwrap();
        let (_, second_link) = prepare_destination(&note_folder, "mapa del nido.png").unwrap();
        assert_eq!(second_link, "Images/mapa-del-nido-2.png");

        assert_eq!(find_by_name(&anthill, "MAPA-del-nido.png", 0), Some(first));
        assert_eq!(find_by_name(&anthill, "no-esta.png", 0), None);
        fs::remove_dir_all(&anthill).unwrap();
    }

    #[test]
    fn recognizes_images_by_extension() {
        assert!(is_image(Path::new("/a/foto.JPG")));
        assert!(!is_image(Path::new("/a/nota.md")));
    }
}
