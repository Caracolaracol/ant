// Las tareas escritas en las notas con casillas de Markdown (`- [ ]` y `- [x]`), para que la lista
// de tareas (`src/tasks/`) las muestre junto a las de `todo.txt` si el usuario lo pide. Se buscan
// en todas las notas Markdown de una carpeta (la cámara o el hormiguero entero), fuera de los
// bloques de código, y se marcan o desmarcan en su nota sin tocar nada más de la línea.
// Leer y escribir pasa por `camaras_cifradas`, así sirve también en las cámaras cifradas (una
// bloqueada se salta en silencio).

use crate::encrypted_chambers::{self, LlavesAbiertas};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

/// Extensiones de las notas que se revisan (las `.txt` no tienen casillas de Markdown).
const EXTENSIONES_CON_CASILLAS: [&str; 2] = ["md", "markdown"];
/// Hasta dónde se baja en las carpetas y cuántas notas se leen como mucho, para que un hormiguero
/// enorme no trabe la búsqueda.
const PROFUNDIDAD_MAXIMA: usize = 12;
const NOTAS_COMO_MAXIMO: usize = 10_000;
/// Las notas más grandes que esto no se revisan (no son notas escritas a mano).
const BYTES_COMO_MAXIMO_POR_NOTA: u64 = 2_000_000;

/// Una casilla encontrada: en qué nota y línea (contando desde 0), la línea entera (para
/// comprobar al marcarla que no cambió), su sangría en espacios, si está marcada y su texto.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CasillaDeNota {
    ruta: String,
    numero_de_linea: usize,
    linea: String,
    sangria: usize,
    hecha: bool,
    texto: String,
}

/// Si la línea es una casilla de lista (`- [ ] texto`, `* [x] texto`, `1. [ ] texto`):
/// devuelve su sangría, si está marcada, su texto y en qué byte está la marca de adentro.
fn leer_casilla(linea: &str) -> Option<(usize, bool, String, usize)> {
    let sin_sangria = linea.trim_start_matches([' ', '\t']);
    let sangria: usize = linea[..linea.len() - sin_sangria.len()].chars().map(|caracter| if caracter == '\t' { 4 } else { 1 }).sum();
    let despues_de_la_vineta = if let Some(resto) = sin_sangria.strip_prefix(['-', '*', '+']) {
        resto
    } else {
        let cifras = sin_sangria.chars().take_while(char::is_ascii_digit).count();
        if cifras == 0 {
            return None;
        }
        sin_sangria[cifras..].strip_prefix(['.', ')'])?
    };
    let despues_del_espacio = despues_de_la_vineta.strip_prefix(' ')?;
    let mut caracteres = despues_del_espacio.chars();
    if caracteres.next()? != '[' {
        return None;
    }
    let marca = caracteres.next()?;
    if !matches!(marca, ' ' | 'x' | 'X') || caracteres.next()? != ']' {
        return None;
    }
    let texto = caracteres.as_str().strip_prefix(' ')?.trim().to_string();
    if texto.is_empty() {
        return None;
    }
    let byte_de_la_marca = linea.len() - despues_del_espacio.len() + 1;
    Some((sangria, marca != ' ', texto, byte_de_la_marca))
}

/// Las casillas de un texto, saltando los bloques de código (``` o ~~~) y el encabezado YAML.
fn casillas_del_texto(ruta: &str, texto: &str) -> Vec<CasillaDeNota> {
    let mut casillas = Vec::new();
    let mut cerca_de_codigo: Option<&str> = None;
    let mut en_el_encabezado = false;
    for (numero_de_linea, linea) in texto.lines().enumerate() {
        let recortada = linea.trim_start();
        if numero_de_linea == 0 && linea.trim_end() == "---" {
            en_el_encabezado = true;
            continue;
        }
        if en_el_encabezado {
            if matches!(linea.trim_end(), "---" | "...") {
                en_el_encabezado = false;
            }
            continue;
        }
        let cerca = if recortada.starts_with("```") { Some("```") } else if recortada.starts_with("~~~") { Some("~~~") } else { None };
        if let Some(cerca) = cerca {
            match cerca_de_codigo {
                None => cerca_de_codigo = Some(cerca),
                Some(abierta) if abierta == cerca => cerca_de_codigo = None,
                Some(_) => {}
            }
            continue;
        }
        if cerca_de_codigo.is_some() {
            continue;
        }
        if let Some((sangria, hecha, texto_de_la_tarea, _)) = leer_casilla(linea) {
            casillas.push(CasillaDeNota {
                ruta: ruta.to_string(),
                numero_de_linea,
                linea: linea.to_string(),
                sangria,
                hecha,
                texto: texto_de_la_tarea,
            });
        }
    }
    casillas
}

/// Las notas Markdown de una carpeta (sus subcarpetas también, salvo con `solo_notas_sueltas`),
/// sin las ocultas ni las de dependencias. Una nota cifrada (`x.md.age`) va con su nombre sin `.age`.
fn notas_de(carpeta: &Path, solo_notas_sueltas: bool, profundidad: usize, notas: &mut Vec<PathBuf>) {
    if notas.len() >= NOTAS_COMO_MAXIMO || profundidad > PROFUNDIDAD_MAXIMA {
        return;
    }
    let Ok(contenido) = fs::read_dir(carpeta) else { return };
    let mut elementos: Vec<PathBuf> = contenido.filter_map(Result::ok).map(|elemento| elemento.path()).collect();
    // En orden alfabético sin distinguir mayúsculas, como el árbol de la barra lateral.
    elementos.sort_by_key(|ruta| ruta.file_name().map(|nombre| nombre.to_string_lossy().to_lowercase()).unwrap_or_default());
    for ruta in elementos {
        let nombre = ruta.file_name().map(|nombre| nombre.to_string_lossy().into_owned()).unwrap_or_default();
        if nombre.starts_with('.') {
            continue;
        }
        if ruta.is_dir() {
            if !solo_notas_sueltas && !crate::folders::es_carpeta_ignorada(&nombre) {
                notas_de(&ruta, false, profundidad + 1, notas);
            }
            continue;
        }
        let ruta_de_la_nota = if nombre.ends_with(".age") { ruta.with_extension("") } else { ruta.clone() };
        let es_markdown = ruta_de_la_nota
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| EXTENSIONES_CON_CASILLAS.contains(&extension.to_lowercase().as_str()));
        let es_chica = fs::metadata(&ruta).is_ok_and(|datos| datos.len() <= BYTES_COMO_MAXIMO_POR_NOTA);
        if es_markdown && es_chica && !notas.contains(&ruta_de_la_nota) {
            notas.push(ruta_de_la_nota);
        }
        if notas.len() >= NOTAS_COMO_MAXIMO {
            return;
        }
    }
}

/// Busca las casillas de todas las notas de `carpeta` (lo que no se puede leer, como una cámara
/// cifrada bloqueada, se salta).
fn buscar_casillas(llaves: &LlavesAbiertas, carpeta: &Path, solo_notas_sueltas: bool) -> Vec<CasillaDeNota> {
    let mut notas = Vec::new();
    notas_de(carpeta, solo_notas_sueltas, 0, &mut notas);
    notas
        .iter()
        .filter_map(|ruta| {
            let bytes = encrypted_chambers::leer_archivo(llaves, ruta).ok()?;
            let texto = String::from_utf8(bytes).ok()?;
            Some(casillas_del_texto(&ruta.to_string_lossy(), &texto))
        })
        .flatten()
        .collect()
}

/// Las casillas (`- [ ]`, `- [x]`) de las notas de una carpeta y sus subcarpetas (o solo de su
/// primer nivel, la «Entrada»), en un hilo aparte.
#[tauri::command]
pub async fn buscar_casillas_en_las_notas(app: tauri::AppHandle, carpeta: String, solo_notas_sueltas: Option<bool>) -> Result<Vec<CasillaDeNota>, String> {
    let llaves = encrypted_chambers::llaves_de(&app);
    crate::en_segundo_plano(move || Ok(buscar_casillas(&llaves, Path::new(&carpeta), solo_notas_sueltas.unwrap_or(false)))).await
}

/// El texto con la casilla de la línea `numero_de_linea` marcada o desmarcada, si esa línea sigue
/// siendo `linea_esperada` (si no, la nota cambió y no se toca: error `casilla-cambiada`). Conserva
/// los saltos de línea del archivo (`\n` o `\r\n`).
fn texto_con_la_casilla(texto: &str, numero_de_linea: usize, linea_esperada: &str, hecha: bool) -> Result<String, String> {
    let mut resultado = String::with_capacity(texto.len());
    let mut encontrada = false;
    for (numero, linea_con_salto) in texto.split_inclusive('\n').enumerate() {
        if numero != numero_de_linea {
            resultado.push_str(linea_con_salto);
            continue;
        }
        let linea = linea_con_salto.trim_end_matches(['\n', '\r']);
        let salto = &linea_con_salto[linea.len()..];
        if linea != linea_esperada {
            return Err(ERROR_CASILLA_CAMBIADA.to_string());
        }
        let (_, _, _, byte_de_la_marca) = leer_casilla(linea).ok_or_else(|| ERROR_CASILLA_CAMBIADA.to_string())?;
        resultado.push_str(&linea[..byte_de_la_marca]);
        resultado.push(if hecha { 'x' } else { ' ' });
        resultado.push_str(&linea[byte_de_la_marca + 1..]);
        resultado.push_str(salto);
        encontrada = true;
    }
    if encontrada { Ok(resultado) } else { Err(ERROR_CASILLA_CAMBIADA.to_string()) }
}

/// Error cuando la línea de la casilla ya no es la que se mostró (se editó la nota entretanto).
const ERROR_CASILLA_CAMBIADA: &str = "casilla-cambiada";

/// Marca (`hecha`) o desmarca la casilla de una línea de una nota, si la línea sigue igual.
#[tauri::command]
pub async fn marcar_casilla_en_la_nota(app: tauri::AppHandle, ruta: String, numero_de_linea: usize, linea_esperada: String, hecha: bool) -> Result<(), String> {
    let llaves = encrypted_chambers::llaves_de(&app);
    crate::en_segundo_plano(move || {
        let ruta = Path::new(&ruta);
        let bytes = encrypted_chambers::leer_archivo(&llaves, ruta)?;
        let texto = String::from_utf8(bytes).map_err(|_| format!("{} is not a text file", ruta.display()))?;
        let nuevo = texto_con_la_casilla(&texto, numero_de_linea, &linea_esperada, hecha)?;
        encrypted_chambers::escribir_archivo(&llaves, ruta, nuevo.as_bytes())
    })
    .await
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn encuentra_las_casillas_fuera_del_codigo_y_del_encabezado() {
        let texto = "---\ntitulo: - [ ] no\n---\n# Lista\n- [ ] Comprar pan +casa\n  * [x] Sub hecha\n1. [ ] Numerada\n```\n- [ ] en código\n```\n- [] mal\n- [ ]\n";
        let casillas = casillas_del_texto("n.md", texto);
        let resumen: Vec<(usize, usize, bool, &str)> = casillas.iter().map(|casilla| (casilla.numero_de_linea, casilla.sangria, casilla.hecha, casilla.texto.as_str())).collect();
        assert_eq!(resumen, vec![(4, 0, false, "Comprar pan +casa"), (5, 2, true, "Sub hecha"), (6, 0, false, "Numerada")]);
    }

    #[test]
    fn marca_y_desmarca_sin_tocar_el_resto() {
        let texto = "Hola\r\n- [ ] Tarea\r\nchao";
        let marcado = texto_con_la_casilla(texto, 1, "- [ ] Tarea", true).unwrap();
        assert_eq!(marcado, "Hola\r\n- [x] Tarea\r\nchao");
        assert_eq!(texto_con_la_casilla(&marcado, 1, "- [x] Tarea", false).unwrap(), texto);
        assert!(texto_con_la_casilla(texto, 1, "- [ ] Otra", true).is_err());
    }

    #[test]
    fn busca_en_las_subcarpetas_sin_las_ocultas() {
        let carpeta = std::env::temp_dir().join(format!("ant-casillas-{}", std::process::id()));
        let _ = fs::remove_dir_all(&carpeta);
        fs::create_dir_all(carpeta.join("Libro")).unwrap();
        fs::create_dir_all(carpeta.join(".ant")).unwrap();
        fs::write(carpeta.join("a.md"), "- [ ] Uno\n").unwrap();
        fs::write(carpeta.join("Libro/b.md"), "- [x] Dos\n").unwrap();
        fs::write(carpeta.join(".ant/c.md"), "- [ ] Oculta\n").unwrap();
        fs::write(carpeta.join("todo.txt"), "- [ ] No es Markdown\n").unwrap();
        let llaves = LlavesAbiertas::default();
        let textos: Vec<String> = buscar_casillas(&llaves, &carpeta, false).into_iter().map(|casilla| casilla.texto).collect();
        assert_eq!(textos, vec!["Uno", "Dos"]);
        let sueltas: Vec<String> = buscar_casillas(&llaves, &carpeta, true).into_iter().map(|casilla| casilla.texto).collect();
        assert_eq!(sueltas, vec!["Uno"]);
        fs::remove_dir_all(&carpeta).unwrap();
    }
}
