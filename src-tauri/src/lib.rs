// Núcleo nativo de la app: arma la aplicación Tauri, registra los plugins, el menú y los
// comandos que la interfaz (React) llama para leer y guardar notas, ajustes, el hormiguero
// y sus cámaras (carpetas), los datos de cada cámara en `.ant/` (`anthill_data.rs`), las
// imágenes de las notas (`images.rs`), las cámaras cifradas (`encrypted_chambers.rs`), notas
// diarias y los archivos que genera «Compilar y exportar» (Word y PDF).

mod settings;
mod encrypted_chambers;
mod folders;
mod anthill_data;
mod diary;
mod images;
mod menu;
mod note_checkboxes;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{Emitter, Manager};

/// Se pone en `true` cuando la interfaz ya guardó lo pendiente y la app puede salir.
static APP_CAN_QUIT: AtomicBool = AtomicBool::new(false);

/// Cuánto espera la app a que la interfaz guarde lo pendiente antes de salir igual.
const MAX_WAIT_BEFORE_QUIT: Duration = Duration::from_secs(3);

/// Sale de la app. La interfaz lo llama después de guardar las notas con cambios, cuando Rust le
/// avisó con `before-quit` (ver `run`).
#[tauri::command]
fn quit(app: tauri::AppHandle) {
    APP_CAN_QUIT.store(true, Ordering::SeqCst);
    app.exit(0);
}

/// Corre un trabajo de disco en un hilo aparte y espera su resultado. Los comandos sin `async`
/// corren en el hilo principal, el mismo que dibuja la ventana: leer una nota enorme o un
/// hormiguero con miles de archivos la dejaría trabada mientras tanto.
pub(crate) async fn in_background<CommandResult: Send + 'static>(
    work: impl FnOnce() -> Result<CommandResult, String> + Send + 'static,
) -> Result<CommandResult, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("Background task failed: {error}"))?
}

/// Lee una nota y devuelve su contenido como texto UTF-8. Se llama desde la interfaz al abrir un
/// archivo (diálogo «Abrir» o clic en la barra lateral) y antes de cada guardado automático (para
/// no pisar cambios hechos fuera de Ant).
/// En una cámara cifrada, la descifra (ver `encrypted_chambers.rs`).
#[tauri::command]
async fn read_note_from_disk(app: tauri::AppHandle, file_path: String) -> Result<String, String> {
    let keys = encrypted_chambers::keys_of(&app);
    in_background(move || {
        let bytes = encrypted_chambers::read_file(&keys, Path::new(&file_path))?;
        String::from_utf8(bytes).map_err(|_| format!("{file_path} is not a text file"))
    })
    .await
}

/// Lee un archivo de texto que puede no existir todavía (el `todo.txt` y el `done.txt` de las
/// tareas de una cámara): devuelve `None` si no está, ni tal cual ni cifrado. En una cámara cifrada
/// lo descifra, como `read_note_from_disk`.
#[tauri::command]
async fn read_text_if_exists(app: tauri::AppHandle, file_path: String) -> Result<Option<String>, String> {
    let keys = encrypted_chambers::keys_of(&app);
    in_background(move || {
        let path = Path::new(&file_path);
        if !encrypted_chambers::file_exists(path) {
            return Ok(None);
        }
        let bytes = encrypted_chambers::read_file(&keys, path)?;
        String::from_utf8(bytes).map(Some).map_err(|_| format!("{file_path} is not a text file"))
    })
    .await
}

/// Archivos de la lista de tareas, que se mudan a la carpeta `Tasks` si estaban en otro lugar.
const TASK_FILES: [&str; 2] = ["todo.txt", "done.txt"];

/// Deja lista la carpeta de las tareas: crea `base_folder` si falta (la cámara, o la
/// `Queen's chamber` del hormiguero) y, dentro, la carpeta `Tasks` (usa la que ya exista, sin
/// importar mayúsculas). Si `previous_folder` tiene un `todo.txt` o `done.txt` (tal cual o
/// cifrado) que todavía no está en la nueva, lo muda ahí: es donde iban antes. Devuelve la ruta de
/// la carpeta `Tasks`. Nunca borra nada: desactivar la lista después deja las carpetas y los
/// archivos donde están.
fn prepare_folder(base_folder: &Path, previous_folder: Option<&Path>) -> Result<PathBuf, String> {
    fs::create_dir_all(base_folder).map_err(|error| format!("Could not create {}: {error}", base_folder.display()))?;
    let existing = fs::read_dir(base_folder)
        .map_err(|error| format!("Could not read {}: {error}", base_folder.display()))?
        .filter_map(Result::ok)
        .map(|dir_entry| dir_entry.path())
        .find(|path| path.is_dir() && path.file_name().is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("tasks")));
    let tasks_folder = existing.unwrap_or_else(|| base_folder.join("Tasks"));
    fs::create_dir_all(&tasks_folder).map_err(|error| format!("Could not create {}: {error}", tasks_folder.display()))?;
    if let Some(previous) = previous_folder {
        for name in TASK_FILES {
            let destination = tasks_folder.join(name);
            if previous == tasks_folder || encrypted_chambers::file_exists(&destination) {
                continue;
            }
            for (source, destination) in [(previous.join(name), destination.clone()), (encrypted_chambers::encrypted_path(&previous.join(name)), encrypted_chambers::encrypted_path(&destination))] {
                if source.is_file() {
                    fs::rename(&source, &destination).map_err(|error| format!("Could not move {}: {error}", source.display()))?;
                }
            }
        }
    }
    Ok(tasks_folder)
}

/// Prepara la carpeta de las tareas (ver `prepare_folder`), fuera del hilo principal.
#[tauri::command]
async fn prepare_tasks_folder(base_folder: String, previous_folder: Option<String>) -> Result<String, String> {
    in_background(move || {
        prepare_folder(Path::new(&base_folder), previous_folder.as_deref().map(Path::new)).map(|path| path.to_string_lossy().into_owned())
    })
    .await
}

/// Crea un archivo de texto con `text` (y las carpetas que le falten) solo si todavía no existe,
/// ni tal cual ni cifrado: la nota enlazada de una tarea (`Tasks/….md`). Devuelve si lo creó.
#[tauri::command]
async fn create_file_if_missing(app: tauri::AppHandle, file_path: String, text: String) -> Result<bool, String> {
    let keys = encrypted_chambers::keys_of(&app);
    in_background(move || {
        let path = Path::new(&file_path);
        if encrypted_chambers::file_exists(path) {
            return Ok(false);
        }
        if let Some(folder) = path.parent() {
            fs::create_dir_all(folder).map_err(|error| format!("Could not create {}: {error}", folder.display()))?;
        }
        encrypted_chambers::write_file(&keys, path, text.as_bytes())?;
        Ok(true)
    })
    .await
}

/// Guarda el texto de una nota, creando el archivo o reemplazándolo (con `write_atomic`: un
/// corte a mitad de escritura nunca deja la nota a medias). En una cámara cifrada, la cifra.
#[tauri::command]
async fn save_note_to_disk(app: tauri::AppHandle, file_path: String, note_text: String) -> Result<(), String> {
    let keys = encrypted_chambers::keys_of(&app);
    in_background(move || encrypted_chambers::write_file(&keys, Path::new(&file_path), note_text.as_bytes())).await
}

/// Escribe en un archivo temporal junto al destino y luego lo renombra, para que un corte a
/// mitad de escritura nunca deje el archivo a medias. La usan las notas, los archivos de
/// «Compilar y exportar» y `ajustes.json`.
pub(crate) fn write_atomic(destination_path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut temporary_name = destination_path.as_os_str().to_owned();
    temporary_name.push(".tmp");
    let temporary_path = PathBuf::from(temporary_name);
    let destination = destination_path.display();
    fs::write(&temporary_path, bytes).map_err(|error| format!("Could not write {destination}: {error}"))?;
    fs::rename(&temporary_path, destination_path).map_err(|error| format!("Could not save {destination}: {error}"))
}

/// Deshace el `encodeURIComponent` con que la interfaz manda la ruta en un encabezado (los
/// encabezados solo admiten ASCII y las rutas pueden tener tildes o eñes).
pub(crate) fn decode_header_path(encoded_path: &str) -> String {
    let encoded_bytes = encoded_path.as_bytes();
    let mut decoded_bytes = Vec::with_capacity(encoded_bytes.len());
    let hex_value = |character: u8| (character as char).to_digit(16);
    let mut position = 0;
    while position < encoded_bytes.len() {
        if encoded_bytes[position] == b'%' && position + 2 < encoded_bytes.len() {
            if let (Some(high_digit), Some(low_digit)) =
                (hex_value(encoded_bytes[position + 1]), hex_value(encoded_bytes[position + 2]))
            {
                decoded_bytes.push((high_digit * 16 + low_digit) as u8);
                position += 3;
                continue;
            }
        }
        decoded_bytes.push(encoded_bytes[position]);
        position += 1;
    }
    String::from_utf8_lossy(&decoded_bytes).into_owned()
}

/// Guarda un archivo binario (el Word o el PDF de «Compilar y exportar»). Los bytes llegan
/// crudos en el cuerpo de la llamada, sin pasar por JSON, y la ruta en el encabezado `path`.
#[tauri::command]
fn save_binary_file(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(file_bytes) = request.body() else {
        return Err("Expected binary data".into());
    };
    let file_path = request
        .headers()
        .get("path")
        .and_then(|value| value.to_str().ok())
        .map(decode_header_path)
        .ok_or("Missing file path")?;
    write_atomic(Path::new(&file_path), file_bytes)
}

#[cfg(test)]
mod tests {
    #[test]
    fn decodes_paths_with_accents() {
        assert_eq!(
            super::decode_header_path("%2FUsers%2Fyo%2FBa%C3%BAl%2FLa%20colonia.pdf"),
            "/Users/yo/Baúl/La colonia.pdf"
        );
    }

    #[test]
    fn prepares_tasks_folder_and_moves_old_todo() {
        let root = std::env::temp_dir().join(format!("ant-tareas-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let chamber = root.join("Novela");
        std::fs::create_dir_all(&chamber).unwrap();
        std::fs::write(chamber.join("todo.txt"), "Una tarea\n").unwrap();
        let tasks = super::prepare_folder(&chamber, Some(&chamber)).unwrap();
        assert_eq!(tasks, chamber.join("Tasks"));
        assert_eq!(std::fs::read_to_string(tasks.join("todo.txt")).unwrap(), "Una tarea\n");
        assert!(!chamber.join("todo.txt").exists());
        // Una carpeta «tasks» que ya existe se usa tal cual, y se crea la de la reina si falta.
        std::fs::create_dir_all(root.join("Queen's chamber/tasks")).unwrap();
        assert_eq!(super::prepare_folder(&root.join("Queen's chamber"), None).unwrap(), root.join("Queen's chamber/tasks"));
        assert!(super::prepare_folder(&root.join("Otra/Queen's chamber"), None).unwrap().is_dir());
        std::fs::remove_dir_all(&root).unwrap();
    }
}

/// Muestra un archivo en el Finder (o en el explorador de archivos en Windows y Linux).
#[tauri::command]
fn show_file_in_folder(file_path: String) -> Result<(), String> {
    use std::process::Command;
    #[cfg(target_os = "macos")]
    let result = Command::new("open").arg("-R").arg(&file_path).spawn();
    #[cfg(target_os = "windows")]
    let result = Command::new("explorer").arg(format!("/select,{file_path}")).spawn();
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let result = Command::new("xdg-open")
        .arg(Path::new(&file_path).parent().unwrap_or(Path::new("/")))
        .spawn();
    result.map(|_| ()).map_err(|error| format!("Could not open the folder: {error}"))
}

/// Punto de entrada: inicia Tauri con el plugin de diálogos, el menú propio y los comandos.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Llaves de las cámaras cifradas desbloqueadas: solo en memoria, se pierden al salir.
        .manage(encrypted_chambers::OpenKeys::default())
        // El menú nace en el idioma guardado; `save_settings` lo rehace si después cambia.
        .menu(|app| menu::create(app, &settings::read_settings(app.clone())))
        // Ajustes, bienvenida, cámara nueva y compilar viven en la ventana principal: se la
        // trae al frente y se le avisa con el evento del ítem.
        .on_menu_event(|app, menu_event| {
            if let Some((_, event_name)) = menu::EVENTS.iter().find(|(item_id, _)| menu_event.id() == *item_id) {
                if let Some(main_window) = app.get_webview_window("main") {
                    let _ = main_window.set_focus();
                }
                let _ = app.emit_to("main", *event_name, ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            read_note_from_disk,
            read_text_if_exists,
            create_file_if_missing,
            prepare_tasks_folder,
            note_checkboxes::find_checkboxes_in_notes,
            note_checkboxes::toggle_checkbox_in_note,
            save_note_to_disk,
            save_binary_file,
            show_file_in_folder,
            settings::read_settings,
            settings::save_settings,
            folders::read_folder_tree,
            folders::create_new_folder,
            folders::list_chambers,
            folders::rename_chamber,
            folders::create_new_note,
            anthill_data::read_chamber_data,
            anthill_data::save_chamber_data,
            anthill_data::read_anthill_data,
            anthill_data::save_anthill_data,
            images::copy_image_next_to_note,
            images::save_pasted_image,
            images::allow_showing_images_from,
            images::find_image_in_anthill,
            encrypted_chambers::encryption_state,
            encrypted_chambers::encrypted_chambers_list,
            encrypted_chambers::encrypt_chamber,
            encrypted_chambers::unlock_chamber,
            encrypted_chambers::lock_chamber,
            encrypted_chambers::remove_chamber_encryption,
            encrypted_chambers::is_encrypted_image,
            encrypted_chambers::read_encrypted_image,
            quit,
            diary::open_or_create_daily_note
        ])
        .build(tauri::generate_context!())
        .expect("error al iniciar la aplicación")
        // Al pedir salir (Cmd+Q, el Dock) con la ventana principal abierta, no se sale enseguida:
        // se avisa a la interfaz para que guarde las notas con cambios y ella llama a `quit`.
        // Si no responde a tiempo, se sale igual.
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if APP_CAN_QUIT.load(Ordering::SeqCst) || app.get_webview_window("main").is_none() {
                    return;
                }
                api.prevent_exit();
                let _ = app.emit_to("main", "before-quit", ());
                let app_to_quit = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(MAX_WAIT_BEFORE_QUIT);
                    APP_CAN_QUIT.store(true, Ordering::SeqCst);
                    app_to_quit.exit(0);
                });
            }
        });
}
