// Imágenes en las notas. Una imagen que se arrastra a una nota (desde fuera del hormiguero) o se
// pega se guarda en la carpeta `Images/` junto a la nota, con un nombre que no pisa otro, y la
// nota la enlaza en Markdown con su ruta relativa (`![](Images/foto.png)`). Para mostrarlas, la
// ventana las lee con el protocolo de archivos de Tauri (`asset:`), que solo deja leer las
// carpetas permitidas aquí (`allow_showing_images_from`). También se buscan en el hormiguero
// las imágenes enlazadas como en Obsidian, solo con su nombre (`![[foto.png]]`). En una cámara
// cifrada la imagen se guarda cifrada (`Images/foto.png.age`) y el enlace no cambia; para
// mostrarla, la interfaz pide sus bytes descifrados (`encrypted_chambers::leer_imagen_cifrada`).

use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

/// Carpeta, junto a la nota, donde se guardan las imágenes que se agregan.
pub const IMAGES_FOLDER: &str = "Images";
/// Extensiones de archivo que se consideran imágenes.
pub const IMAGE_EXTENSIONS: [&str; 8] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];
/// Profundidad máxima al buscar una imagen por nombre en el hormiguero.
const MAX_SEARCH_DEPTH: usize = 12;

/// Nombre de archivo seguro para un enlace de Markdown: sin espacios (pasan a `-`) ni caracteres
/// que rompen el enlace o el sistema de archivos. Conserva letras con tilde.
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

/// Ruta libre para `file_name` dentro de `folder`: si ya existe uno igual (también
/// cifrado), le agrega `-2`, `-3`… antes de la extensión. Nunca pisa una imagen.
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
        .expect("siempre hay un número libre")
}

/// Crea `Images/` junto a la nota si falta y devuelve la ruta libre para la imagen y el enlace
/// relativo que va en la nota (`Images/foto.png`, siempre con `/`).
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

/// Si la ruta tiene extensión de imagen.
fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| IMAGE_EXTENSIONS.contains(&extension.to_lowercase().as_str()))
}

/// Copia una imagen (arrastrada desde fuera del hormiguero) a `Images/` junto a la nota y devuelve
/// el enlace relativo para la nota.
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

/// Guarda una imagen pegada (los bytes llegan crudos en el cuerpo; la carpeta de la nota y el
/// nombre, en los encabezados `folder` y `name`) en `Images/` junto a la nota, y devuelve el
/// enlace relativo para la nota.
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

/// Deja que la ventana muestre las imágenes de una carpeta (sin sus subcarpetas) con el protocolo
/// `asset:`. Se pide para la carpeta de cada imagen antes de mostrarla.
#[tauri::command]
pub fn allow_showing_images_from(app: tauri::AppHandle, folder: String) -> Result<(), String> {
    app.asset_protocol_scope().allow_directory(&folder, false).map_err(|error| error.to_string())
}

/// Busca recursivamente un archivo llamado `name` (sin distinguir mayúsculas), saltándose lo oculto.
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

/// Encuentra una imagen enlazada como en Obsidian, solo con su nombre o una ruta parcial
/// (`![[foto.png]]`): primero junto a la nota, después desde la raíz del hormiguero y, si no, en
/// cualquier carpeta del hormiguero. Devuelve su ruta completa, o `None`.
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
