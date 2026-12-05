// The app menu (the macOS menu bar). It replaces Tauri's default menu: that way the texts follow
// the language chosen in Settings (English by default, or Spanish) and Cmd+W no longer closes the
// main window (an unsaved note used to be lost without warning).
// The custom items (Settings, welcome, new chamber, compile) do nothing here: they notify the
// main window with an event (`EVENTS`) and the interface opens what's needed.
// Their shortcuts can be changed in Settings → Shortcuts (`Settings.atajos_de_teclado`, with the
// same ids and defaults as `src/shortcuts.ts`).

use crate::settings::Settings;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Runtime};

/// Identifier of the «Settings…» menu item.
pub const ID_SETTINGS: &str = "settings";
/// Identifier of the «Welcome…» menu item.
pub const ID_WELCOME: &str = "welcome";
/// Identifier of the «New chamber…» menu item.
pub const ID_NEW_CHAMBER: &str = "new-chamber";
/// Identifier of the «Compile and export…» menu item.
pub const ID_COMPILE: &str = "compile";

/// Event emitted to the main window for each custom menu item.
pub const EVENTS: [(&str, &str); 4] = [
    (ID_SETTINGS, "open-settings"),
    (ID_WELCOME, "open-welcome"),
    (ID_NEW_CHAMBER, "new-chamber"),
    (ID_COMPILE, "open-compile"),
];

/// Default shortcut of each menu item that has one, by its id in `Settings.atajos_de_teclado`
/// (they must match `SHORTCUT_ACTIONS` in `src/shortcuts.ts`).
const DEFAULT_SHORTCUTS: [(&str, &str); 3] = [
    ("ajustes", "CmdOrCtrl+Comma"),
    ("camara_nueva", "CmdOrCtrl+Shift+KeyN"),
    ("compilar", "CmdOrCtrl+Shift+KeyE"),
];

/// A custom menu item with its shortcut: the one the user chose or, if none was chosen (or theirs
/// can't be understood), the default.
fn item_with_shortcut<R: Runtime>(app: &AppHandle<R>, settings: &Settings, item_id: &str, shortcut_id: &str, item_text: &str) -> tauri::Result<MenuItem<R>> {
    let by_default = DEFAULT_SHORTCUTS.iter().find(|(id, _)| *id == shortcut_id).map(|(_, shortcut)| *shortcut);
    let item_with_chosen_shortcut = settings
        .keyboard_shortcuts
        .get(shortcut_id)
        .and_then(|chosen| MenuItem::with_id(app, item_id, item_text, true, Some(chosen.as_str())).ok());
    match item_with_chosen_shortcut {
        Some(item) => Ok(item),
        None => MenuItem::with_id(app, item_id, item_text, true, by_default),
    }
}

/// Chooses the English or Spanish text according to `language` (`"es"` or any other value = English).
fn text<'a>(language: &str, in_english: &'a str, in_spanish: &'a str) -> &'a str {
    if language == "es" {
        in_spanish
    } else {
        in_english
    }
}

/// Builds the menu in the settings' language and with their shortcuts: «Ant» (about, welcome, settings, hide, quit), «File»
/// (new chamber, compile and export), «Edit» and «Window».
/// The edit menu is needed on macOS for copy, paste and undo to work.
pub fn create<R: Runtime>(app: &AppHandle<R>, settings: &Settings) -> tauri::Result<Menu<R>> {
    let language = settings.language.as_str();
    // Text of a predefined item in the chosen language (those items take it as an `Option`).
    let item_text = |in_english, in_spanish| Some(text(language, in_english, in_spanish));
    let settings_item = item_with_shortcut(app, settings, ID_SETTINGS, "ajustes", text(language, "Settings…", "Ajustes…"))?;
    let welcome = MenuItem::with_id(app, ID_WELCOME, text(language, "Welcome to Ant…", "Bienvenida a Ant…"), true, None::<&str>)?;
    let separator_item = || PredefinedMenuItem::separator(app);

    let app_menu = Submenu::with_items(
        app,
        "Ant",
        true,
        &[
            &PredefinedMenuItem::about(app, item_text("About Ant", "Acerca de Ant"), None)?,
            &welcome,
            &separator_item()?,
            &settings_item,
            &separator_item()?,
            &PredefinedMenuItem::services(app, item_text("Services", "Servicios"))?,
            &separator_item()?,
            &PredefinedMenuItem::hide(app, item_text("Hide Ant", "Ocultar Ant"))?,
            &PredefinedMenuItem::hide_others(app, item_text("Hide Others", "Ocultar otros"))?,
            &PredefinedMenuItem::show_all(app, item_text("Show All", "Mostrar todo"))?,
            &separator_item()?,
            &PredefinedMenuItem::quit(app, item_text("Quit Ant", "Salir de Ant"))?,
        ],
    )?;

    let new_chamber = item_with_shortcut(app, settings, ID_NEW_CHAMBER, "camara_nueva", text(language, "New Chamber…", "Cámara nueva…"))?;
    let compile = item_with_shortcut(app, settings, ID_COMPILE, "compilar", text(language, "Compile and Export…", "Compilar y exportar…"))?;
    let file_menu = Submenu::with_items(app, text(language, "File", "Archivo"), true, &[&new_chamber, &separator_item()?, &compile])?;

    let edit_menu = Submenu::with_items(
        app,
        text(language, "Edit", "Edición"),
        true,
        &[
            &PredefinedMenuItem::undo(app, item_text("Undo", "Deshacer"))?,
            &PredefinedMenuItem::redo(app, item_text("Redo", "Rehacer"))?,
            &separator_item()?,
            &PredefinedMenuItem::cut(app, item_text("Cut", "Cortar"))?,
            &PredefinedMenuItem::copy(app, item_text("Copy", "Copiar"))?,
            &PredefinedMenuItem::paste(app, item_text("Paste", "Pegar"))?,
            &PredefinedMenuItem::select_all(app, item_text("Select All", "Seleccionar todo"))?,
        ],
    )?;

    let window_menu = Submenu::with_items(
        app,
        text(language, "Window", "Ventana"),
        true,
        &[
            &PredefinedMenuItem::minimize(app, item_text("Minimize", "Minimizar"))?,
            &PredefinedMenuItem::maximize(app, item_text("Zoom", "Zoom"))?,
            &separator_item()?,
            &PredefinedMenuItem::fullscreen(app, item_text("Enter Full Screen", "Pantalla completa"))?,
        ],
    )?;

    Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &window_menu])
}

/// Rebuilds the app menu with the settings. Called when they're saved with another language or other shortcuts.
pub fn rebuild<R: Runtime>(app: &AppHandle<R>, settings: &Settings) {
    match create(app, settings) {
        Ok(new_menu) => {
            let _ = app.set_menu(new_menu);
        }
        Err(error) => eprintln!("Could not rebuild the menu: {error}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The menu's default shortcuts have to be the same ones Settings → Shortcuts shows.
    #[test]
    fn default_shortcuts_match_the_interface() {
        let interface_shortcuts = include_str!("../../src/shortcuts.ts");
        for (id, shortcut) in DEFAULT_SHORTCUTS {
            let expected_line = format!("{{ id: \"{id}\", byDefault: \"{shortcut}\", isInMenu: true }}");
            assert!(interface_shortcuts.contains(&expected_line), "missing in src/shortcuts.ts: {expected_line}");
        }
    }
}
