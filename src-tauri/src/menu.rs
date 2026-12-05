// Menú de la app (barra de menús de macOS). Reemplaza el menú por defecto de Tauri: así los
// textos siguen el idioma elegido en Ajustes (inglés por defecto, o español) y Cmd+W ya no
// cierra la ventana principal (antes se perdía una nota sin guardar sin aviso).
// Los ítems propios (Ajustes, bienvenida, cámara nueva, compilar) no hacen nada aquí: avisan
// a la ventana principal con un evento (`EVENTS`) y la interfaz abre lo que corresponda.
// Sus atajos se pueden cambiar en Ajustes → Atajos (`Ajustes.atajos_de_teclado`, con los mismos
// ids y valores por defecto que `src/shortcuts.ts`).

use crate::settings::Settings;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Runtime};

/// Identificador del ítem «Ajustes…» del menú.
pub const ID_SETTINGS: &str = "settings";
/// Identificador del ítem «Bienvenida…» del menú.
pub const ID_WELCOME: &str = "welcome";
/// Identificador del ítem «Cámara nueva…» del menú.
pub const ID_NEW_CHAMBER: &str = "new-chamber";
/// Identificador del ítem «Compilar y exportar…» del menú.
pub const ID_COMPILE: &str = "compile";

/// Evento que se emite a la ventana principal por cada ítem propio del menú.
pub const EVENTS: [(&str, &str); 4] = [
    (ID_SETTINGS, "open-settings"),
    (ID_WELCOME, "open-welcome"),
    (ID_NEW_CHAMBER, "new-chamber"),
    (ID_COMPILE, "open-compile"),
];

/// Atajo por defecto de cada ítem del menú que tiene uno, por su id en `Ajustes.atajos_de_teclado`
/// (deben coincidir con `ACCIONES_CON_ATAJO` de `src/shortcuts.ts`).
const DEFAULT_SHORTCUTS: [(&str, &str); 3] = [
    ("ajustes", "CmdOrCtrl+Comma"),
    ("camara_nueva", "CmdOrCtrl+Shift+KeyN"),
    ("compilar", "CmdOrCtrl+Shift+KeyE"),
];

/// Ítem propio del menú con su atajo: el que eligió el usuario o, si no eligió (o el suyo no se
/// entiende), el de por defecto.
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

/// Elige el texto en inglés o en español según `language` (`"es"` o cualquier otro valor = inglés).
fn text<'a>(language: &str, in_english: &'a str, in_spanish: &'a str) -> &'a str {
    if language == "es" {
        in_spanish
    } else {
        in_english
    }
}

/// Arma el menú en el idioma de los ajustes y con sus atajos: «Ant» (acerca de, bienvenida, ajustes, ocultar, salir), «File»
/// (cámara nueva, compilar y exportar), «Edit» y «Window».
/// El menú de edición es necesario en macOS para que copiar, pegar y deshacer funcionen.
pub fn create<R: Runtime>(app: &AppHandle<R>, settings: &Settings) -> tauri::Result<Menu<R>> {
    let language = settings.language.as_str();
    // Texto de un ítem predefinido en el idioma elegido (esos ítems lo piden como `Option`).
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

/// Rehace el menú de la app con los ajustes. Se llama al guardarlos con otro idioma u otros atajos.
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

    /// Los atajos por defecto del menú tienen que ser los mismos que muestra Ajustes → Atajos.
    #[test]
    fn default_shortcuts_match_the_interface() {
        let interface_shortcuts = include_str!("../../src/shortcuts.ts");
        for (id, shortcut) in DEFAULT_SHORTCUTS {
            let expected_line = format!("{{ id: \"{id}\", byDefault: \"{shortcut}\", isInMenu: true }}");
            assert!(interface_shortcuts.contains(&expected_line), "falta en src/shortcuts.ts: {expected_line}");
        }
    }
}
