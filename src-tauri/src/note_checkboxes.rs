// Las tareas escritas en las notas con casillas de Markdown (`- [ ]` y `- [x]`), para que la lista
// de tareas (`src/tasks/`) las muestre junto a las de `todo.txt` si el usuario lo pide. Se buscan
// en todas las notas Markdown de una carpeta (la cámara o el hormiguero entero), fuera de los
// bloques de código, y se marcan o desmarcan en su nota sin tocar nada más de la línea.
// Leer y escribir pasa por `encrypted_chambers_list`, así sirve también en las cámaras cifradas (una
// bloqueada se salta en silencio).

use crate::encrypted_chambers::{self, OpenKeys};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

/// Extensiones de las notas que se revisan (las `.txt` no tienen casillas de Markdown).
const CHECKBOX_EXTENSIONS: [&str; 2] = ["md", "markdown"];
/// Hasta dónde se baja en las carpetas y cuántas notas se leen como mucho, para que un hormiguero
/// enorme no trabe la búsqueda.
const MAX_DEPTH: usize = 12;
const MAX_NOTES: usize = 10_000;
/// Las notas más grandes que esto no se revisan (no son notas escritas a mano).
const MAX_BYTES_PER_NOTE: u64 = 2_000_000;

/// Una casilla encontrada: en qué nota y línea (contando desde 0), la línea entera (para
/// comprobar al marcarla que no cambió), su sangría en espacios, si está marcada y su texto.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NoteCheckbox {
    path: String,
    line_number: usize,
    line: String,
    indent: usize,
    done: bool,
    text: String,
}

/// Si la línea es una casilla de lista (`- [ ] texto`, `* [x] texto`, `1. [ ] texto`):
/// devuelve su sangría, si está marcada, su texto y en qué byte está la marca de adentro.
fn parse_checkbox(line: &str) -> Option<(usize, bool, String, usize)> {
    let without_indent = line.trim_start_matches([' ', '\t']);
    let indent: usize = line[..line.len() - without_indent.len()].chars().map(|character| if character == '\t' { 4 } else { 1 }).sum();
    let after_bullet = if let Some(rest) = without_indent.strip_prefix(['-', '*', '+']) {
        rest
    } else {
        let digits = without_indent.chars().take_while(char::is_ascii_digit).count();
        if digits == 0 {
            return None;
        }
        without_indent[digits..].strip_prefix(['.', ')'])?
    };
    let after_space = after_bullet.strip_prefix(' ')?;
    let mut characters = after_space.chars();
    if characters.next()? != '[' {
        return None;
    }
    let mark = characters.next()?;
    if !matches!(mark, ' ' | 'x' | 'X') || characters.next()? != ']' {
        return None;
    }
    let text = characters.as_str().strip_prefix(' ')?.trim().to_string();
    if text.is_empty() {
        return None;
    }
    let mark_byte = line.len() - after_space.len() + 1;
    Some((indent, mark != ' ', text, mark_byte))
}

/// Las casillas de un texto, saltando los bloques de código (``` o ~~~) y el encabezado YAML.
fn checkboxes_in_text(path: &str, text: &str) -> Vec<NoteCheckbox> {
    let mut checkboxes = Vec::new();
    let mut code_fence: Option<&str> = None;
    let mut in_header = false;
    for (line_number, line) in text.lines().enumerate() {
        let trimmed = line.trim_start();
        if line_number == 0 && line.trim_end() == "---" {
            in_header = true;
            continue;
        }
        if in_header {
            if matches!(line.trim_end(), "---" | "...") {
                in_header = false;
            }
            continue;
        }
        let fence = if trimmed.starts_with("```") { Some("```") } else if trimmed.starts_with("~~~") { Some("~~~") } else { None };
        if let Some(fence) = fence {
            match code_fence {
                None => code_fence = Some(fence),
                Some(opening_fence) if opening_fence == fence => code_fence = None,
                Some(_) => {}
            }
            continue;
        }
        if code_fence.is_some() {
            continue;
        }
        if let Some((indent, done, task_text, _)) = parse_checkbox(line) {
            checkboxes.push(NoteCheckbox {
                path: path.to_string(),
                line_number,
                line: line.to_string(),
                indent,
                done,
                text: task_text,
            });
        }
    }
    checkboxes
}

/// Las notas Markdown de una carpeta (sus subcarpetas también, salvo con `only_loose_notes`),
/// sin las ocultas ni las de dependencias. Una nota cifrada (`x.md.age`) va con su nombre sin `.age`.
fn notes_of(folder: &Path, only_loose_notes: bool, profundidad: usize, notes: &mut Vec<PathBuf>) {
    if notes.len() >= MAX_NOTES || profundidad > MAX_DEPTH {
        return;
    }
    let Ok(contents) = fs::read_dir(folder) else { return };
    let mut dir_entries: Vec<PathBuf> = contents.filter_map(Result::ok).map(|dir_entry| dir_entry.path()).collect();
    // En orden alfabético sin distinguir mayúsculas, como el árbol de la barra lateral.
    dir_entries.sort_by_key(|path| path.file_name().map(|name| name.to_string_lossy().to_lowercase()).unwrap_or_default());
    for path in dir_entries {
        let name = path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
        if name.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            if !only_loose_notes && !crate::folders::is_skipped_folder(&name) {
                notes_of(&path, false, profundidad + 1, notes);
            }
            continue;
        }
        let note_path = if name.ends_with(".age") { path.with_extension("") } else { path.clone() };
        let is_markdown = note_path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| CHECKBOX_EXTENSIONS.contains(&extension.to_lowercase().as_str()));
        let is_small = fs::metadata(&path).is_ok_and(|data| data.len() <= MAX_BYTES_PER_NOTE);
        if is_markdown && is_small && !notes.contains(&note_path) {
            notes.push(note_path);
        }
        if notes.len() >= MAX_NOTES {
            return;
        }
    }
}

/// Busca las casillas de todas las notas de `folder` (lo que no se puede leer, como una cámara
/// cifrada bloqueada, se salta).
fn find_checkboxes(keys: &OpenKeys, folder: &Path, only_loose_notes: bool) -> Vec<NoteCheckbox> {
    let mut notes = Vec::new();
    notes_of(folder, only_loose_notes, 0, &mut notes);
    notes
        .iter()
        .filter_map(|path| {
            let bytes = encrypted_chambers::read_file(keys, path).ok()?;
            let text = String::from_utf8(bytes).ok()?;
            Some(checkboxes_in_text(&path.to_string_lossy(), &text))
        })
        .flatten()
        .collect()
}

/// Las casillas (`- [ ]`, `- [x]`) de las notas de una carpeta y sus subcarpetas (o solo de su
/// primer nivel, la «Entrada»), en un hilo aparte.
#[tauri::command]
pub async fn find_checkboxes_in_notes(app: tauri::AppHandle, folder: String, only_loose_notes: Option<bool>) -> Result<Vec<NoteCheckbox>, String> {
    let keys = encrypted_chambers::keys_of(&app);
    crate::in_background(move || Ok(find_checkboxes(&keys, Path::new(&folder), only_loose_notes.unwrap_or(false)))).await
}

/// El texto con la casilla de la línea `line_number` marcada o desmarcada, si esa línea sigue
/// siendo `expected_line` (si no, la nota cambió y no se toca: error `checkbox-changed`). Conserva
/// los saltos de línea del archivo (`\n` o `\r\n`).
fn text_with_checkbox(text: &str, line_number: usize, expected_line: &str, done: bool) -> Result<String, String> {
    let mut result = String::with_capacity(text.len());
    let mut found = false;
    for (number, line_with_break) in text.split_inclusive('\n').enumerate() {
        if number != line_number {
            result.push_str(line_with_break);
            continue;
        }
        let line = line_with_break.trim_end_matches(['\n', '\r']);
        let line_break = &line_with_break[line.len()..];
        if line != expected_line {
            return Err(ERROR_CHECKBOX_CHANGED.to_string());
        }
        let (_, _, _, mark_byte) = parse_checkbox(line).ok_or_else(|| ERROR_CHECKBOX_CHANGED.to_string())?;
        result.push_str(&line[..mark_byte]);
        result.push(if done { 'x' } else { ' ' });
        result.push_str(&line[mark_byte + 1..]);
        result.push_str(line_break);
        found = true;
    }
    if found { Ok(result) } else { Err(ERROR_CHECKBOX_CHANGED.to_string()) }
}

/// Error cuando la línea de la casilla ya no es la que se mostró (se editó la nota entretanto).
const ERROR_CHECKBOX_CHANGED: &str = "checkbox-changed";

/// Marca (`done`) o desmarca la casilla de una línea de una nota, si la línea sigue igual.
#[tauri::command]
pub async fn toggle_checkbox_in_note(app: tauri::AppHandle, path: String, line_number: usize, expected_line: String, done: bool) -> Result<(), String> {
    let keys = encrypted_chambers::keys_of(&app);
    crate::in_background(move || {
        let path = Path::new(&path);
        let bytes = encrypted_chambers::read_file(&keys, path)?;
        let text = String::from_utf8(bytes).map_err(|_| format!("{} is not a text file", path.display()))?;
        let new_value = text_with_checkbox(&text, line_number, &expected_line, done)?;
        encrypted_chambers::write_file(&keys, path, new_value.as_bytes())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_checkboxes_outside_code_and_front_matter() {
        let text = "---\ntitulo: - [ ] no\n---\n# Lista\n- [ ] Comprar pan +casa\n  * [x] Sub hecha\n1. [ ] Numerada\n```\n- [ ] en código\n```\n- [] mal\n- [ ]\n";
        let checkboxes = checkboxes_in_text("n.md", text);
        let summary: Vec<(usize, usize, bool, &str)> = checkboxes.iter().map(|checkbox| (checkbox.line_number, checkbox.indent, checkbox.done, checkbox.text.as_str())).collect();
        assert_eq!(summary, vec![(4, 0, false, "Comprar pan +casa"), (5, 2, true, "Sub hecha"), (6, 0, false, "Numerada")]);
    }

    #[test]
    fn checks_and_unchecks_without_touching_the_rest() {
        let text = "Hola\r\n- [ ] Tarea\r\nchao";
        let checked = text_with_checkbox(text, 1, "- [ ] Tarea", true).unwrap();
        assert_eq!(checked, "Hola\r\n- [x] Tarea\r\nchao");
        assert_eq!(text_with_checkbox(&checked, 1, "- [x] Tarea", false).unwrap(), text);
        assert!(text_with_checkbox(text, 1, "- [ ] Otra", true).is_err());
    }

    #[test]
    fn searches_subfolders_without_hidden_ones() {
        let folder = std::env::temp_dir().join(format!("ant-casillas-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(folder.join("Libro")).unwrap();
        fs::create_dir_all(folder.join(".ant")).unwrap();
        fs::write(folder.join("a.md"), "- [ ] Uno\n").unwrap();
        fs::write(folder.join("Libro/b.md"), "- [x] Dos\n").unwrap();
        fs::write(folder.join(".ant/c.md"), "- [ ] Oculta\n").unwrap();
        fs::write(folder.join("todo.txt"), "- [ ] No es Markdown\n").unwrap();
        let keys = OpenKeys::default();
        let texts: Vec<String> = find_checkboxes(&keys, &folder, false).into_iter().map(|checkbox| checkbox.text).collect();
        assert_eq!(texts, vec!["Uno", "Dos"]);
        let loose: Vec<String> = find_checkboxes(&keys, &folder, true).into_iter().map(|checkbox| checkbox.text).collect();
        assert_eq!(loose, vec!["Uno"]);
        fs::remove_dir_all(&folder).unwrap();
    }
}
