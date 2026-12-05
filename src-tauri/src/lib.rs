// The app's native core: builds the Tauri application, registers the plugins, the menu and the
// commands the interface (React) calls to read and save notes, settings, the anthill and its
// chambers (folders), each chamber's data in `.ant/` (`anthill_data.rs`), the notes' images
// (`images.rs`), encrypted chambers (`encrypted_chambers.rs`), daily notes and the files
// «Compile and export» generates (Word and PDF).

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

/// Set to `true` when the interface has saved what was pending and the app can quit.
static APP_CAN_QUIT: AtomicBool = AtomicBool::new(false);

/// How long the app waits for the interface to save what's pending before quitting anyway.
const MAX_WAIT_BEFORE_QUIT: Duration = Duration::from_secs(3);

/// Quits the app. The interface calls it after saving the notes with changes, when Rust notified
/// it with `before-quit` (see `run`).
#[tauri::command]
fn quit(app: tauri::AppHandle) {
    APP_CAN_QUIT.store(true, Ordering::SeqCst);
    app.exit(0);
}

/// Runs a disk job on a separate thread and waits for its result. Commands without `async` run on
/// the main thread, the same one that draws the window: reading a huge note or an anthill with
/// thousands of files would freeze it meanwhile.
pub(crate) async fn in_background<CommandResult: Send + 'static>(
    work: impl FnOnce() -> Result<CommandResult, String> + Send + 'static,
) -> Result<CommandResult, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("Background task failed: {error}"))?
}

/// Reads a note and returns its content as UTF-8 text. Called from the interface when opening a
/// file («Open» dialog or a click in the sidebar) and before each autosave (so changes made outside
/// Ant aren't overwritten).
/// In an encrypted chamber, it decrypts it (see `encrypted_chambers.rs`).
#[tauri::command]
async fn read_note_from_disk(app: tauri::AppHandle, file_path: String) -> Result<String, String> {
    let keys = encrypted_chambers::keys_of(&app);
    in_background(move || {
        let bytes = encrypted_chambers::read_file(&keys, Path::new(&file_path))?;
        String::from_utf8(bytes).map_err(|_| format!("{file_path} is not a text file"))
    })
    .await
}

/// Reads a text file that may not exist yet (the `todo.txt` and `done.txt` of a chamber's tasks):
/// returns `None` if it isn't there, neither as is nor encrypted. In an encrypted chamber it
/// decrypts it, like `read_note_from_disk`.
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

/// Task list files, moved to the `Tasks` folder if they were somewhere else.
const TASK_FILES: [&str; 2] = ["todo.txt", "done.txt"];

/// Gets the tasks folder ready: creates `base_folder` if missing (the chamber, or the anthill's
/// `Queen's chamber`) and, inside it, the `Tasks` folder (it uses the existing one, ignoring
/// case). If `previous_folder` has a `todo.txt` or `done.txt` (as is or encrypted) that isn't in
/// the new one yet, it moves it there: that's where they used to go. Returns the path of the
/// `Tasks` folder. It never deletes anything: turning the list off later leaves the folders and
/// the files where they are.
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

/// Prepares the tasks folder (see `prepare_folder`), off the main thread.
#[tauri::command]
async fn prepare_tasks_folder(base_folder: String, previous_folder: Option<String>) -> Result<String, String> {
    in_background(move || {
        prepare_folder(Path::new(&base_folder), previous_folder.as_deref().map(Path::new)).map(|path| path.to_string_lossy().into_owned())
    })
    .await
}

/// Creates a text file with `text` (and the folders it's missing) only if it doesn't exist yet,
/// neither as is nor encrypted: a task's linked note (`Tasks/….md`). Returns whether it created it.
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

/// Saves a note's text, creating the file or replacing it (with `write_atomic`: a power cut in the
/// middle of writing never leaves the note half-written). In an encrypted chamber, it encrypts it.
#[tauri::command]
async fn save_note_to_disk(app: tauri::AppHandle, file_path: String, note_text: String) -> Result<(), String> {
    let keys = encrypted_chambers::keys_of(&app);
    in_background(move || encrypted_chambers::write_file(&keys, Path::new(&file_path), note_text.as_bytes())).await
}

/// Writes to a temporary file next to the destination and then renames it, so a cut in the middle
/// of writing never leaves the file half-written. Used by notes, the «Compile and export» files
/// and `ajustes.json`.
pub(crate) fn write_atomic(destination_path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut temporary_name = destination_path.as_os_str().to_owned();
    temporary_name.push(".tmp");
    let temporary_path = PathBuf::from(temporary_name);
    let destination = destination_path.display();
    fs::write(&temporary_path, bytes).map_err(|error| format!("Could not write {destination}: {error}"))?;
    fs::rename(&temporary_path, destination_path).map_err(|error| format!("Could not save {destination}: {error}"))
}

/// Undoes the `encodeURIComponent` the interface uses to send the path in a header (headers only
/// allow ASCII and paths can have accents or ñ).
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

/// Saves a binary file (the Word or PDF from «Compile and export»). The bytes arrive raw in the
/// body of the call, without going through JSON, and the path in the `path` header.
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
        // An existing «tasks» folder is used as is, and the queen's one is created if missing.
        std::fs::create_dir_all(root.join("Queen's chamber/tasks")).unwrap();
        assert_eq!(super::prepare_folder(&root.join("Queen's chamber"), None).unwrap(), root.join("Queen's chamber/tasks"));
        assert!(super::prepare_folder(&root.join("Otra/Queen's chamber"), None).unwrap().is_dir());
        std::fs::remove_dir_all(&root).unwrap();
    }
}

/// Shows a file in the Finder (or in the file manager on Windows and Linux).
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

/// Entry point: starts Tauri with the dialog plugin, the custom menu and the commands.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Keys of the unlocked encrypted chambers: only in memory, lost on quit.
        .manage(encrypted_chambers::OpenKeys::default())
        // The menu is born in the saved language; `save_settings` rebuilds it if it changes later.
        .menu(|app| menu::create(app, &settings::read_settings(app.clone())))
        // Settings, welcome, new chamber and compile live in the main window: it's brought
        // to the front and notified with the item's event.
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
        .expect("error while starting the app")
        // When quitting is requested (Cmd+Q, the Dock) with the main window open, it doesn't quit right
        // away: it tells the interface to save the notes with changes and the interface calls `quit`.
        // If it doesn't answer in time, it quits anyway.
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
