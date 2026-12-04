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
static LA_APP_PUEDE_SALIR: AtomicBool = AtomicBool::new(false);

/// Cuánto espera la app a que la interfaz guarde lo pendiente antes de salir igual.
const ESPERA_MAXIMA_ANTES_DE_SALIR: Duration = Duration::from_secs(3);

/// Sale de la app. La interfaz lo llama después de guardar las notas con cambios, cuando Rust le
/// avisó con `antes-de-salir` (ver `run`).
#[tauri::command]
fn salir(app: tauri::AppHandle) {
    LA_APP_PUEDE_SALIR.store(true, Ordering::SeqCst);
    app.exit(0);
}

/// Corre un trabajo de disco en un hilo aparte y espera su resultado. Los comandos sin `async`
/// corren en el hilo principal, el mismo que dibuja la ventana: leer una nota enorme o un
/// hormiguero con miles de archivos la dejaría trabada mientras tanto.
pub(crate) async fn en_segundo_plano<Resultado: Send + 'static>(
    trabajo: impl FnOnce() -> Result<Resultado, String> + Send + 'static,
) -> Result<Resultado, String> {
    tauri::async_runtime::spawn_blocking(trabajo)
        .await
        .map_err(|error| format!("Background task failed: {error}"))?
}

/// Lee una nota y devuelve su contenido como texto UTF-8. Se llama desde la interfaz al abrir un
/// archivo (diálogo «Abrir» o clic en la barra lateral) y antes de cada guardado automático (para
/// no pisar cambios hechos fuera de Ant).
/// En una cámara cifrada, la descifra (ver `encrypted_chambers.rs`).
#[tauri::command]
async fn leer_nota_del_disco(app: tauri::AppHandle, ruta_del_archivo: String) -> Result<String, String> {
    let llaves = encrypted_chambers::llaves_de(&app);
    en_segundo_plano(move || {
        let bytes = encrypted_chambers::leer_archivo(&llaves, Path::new(&ruta_del_archivo))?;
        String::from_utf8(bytes).map_err(|_| format!("{ruta_del_archivo} is not a text file"))
    })
    .await
}

/// Lee un archivo de texto que puede no existir todavía (el `todo.txt` y el `done.txt` de las
/// tareas de una cámara): devuelve `None` si no está, ni tal cual ni cifrado. En una cámara cifrada
/// lo descifra, como `leer_nota_del_disco`.
#[tauri::command]
async fn leer_texto_si_existe(app: tauri::AppHandle, ruta_del_archivo: String) -> Result<Option<String>, String> {
    let llaves = encrypted_chambers::llaves_de(&app);
    en_segundo_plano(move || {
        let ruta = Path::new(&ruta_del_archivo);
        if !encrypted_chambers::existe(ruta) {
            return Ok(None);
        }
        let bytes = encrypted_chambers::leer_archivo(&llaves, ruta)?;
        String::from_utf8(bytes).map(Some).map_err(|_| format!("{ruta_del_archivo} is not a text file"))
    })
    .await
}

/// Archivos de la lista de tareas, que se mudan a la carpeta `Tasks` si estaban en otro lugar.
const ARCHIVOS_DE_TAREAS: [&str; 2] = ["todo.txt", "done.txt"];

/// Deja lista la carpeta de las tareas: crea `carpeta_base` si falta (la cámara, o la
/// `Queen's chamber` del hormiguero) y, dentro, la carpeta `Tasks` (usa la que ya exista, sin
/// importar mayúsculas). Si `carpeta_anterior` tiene un `todo.txt` o `done.txt` (tal cual o
/// cifrado) que todavía no está en la nueva, lo muda ahí: es donde iban antes. Devuelve la ruta de
/// la carpeta `Tasks`. Nunca borra nada: desactivar la lista después deja las carpetas y los
/// archivos donde están.
fn preparar_carpeta(carpeta_base: &Path, carpeta_anterior: Option<&Path>) -> Result<PathBuf, String> {
    fs::create_dir_all(carpeta_base).map_err(|error| format!("Could not create {}: {error}", carpeta_base.display()))?;
    let existente = fs::read_dir(carpeta_base)
        .map_err(|error| format!("Could not read {}: {error}", carpeta_base.display()))?
        .filter_map(Result::ok)
        .map(|elemento| elemento.path())
        .find(|ruta| ruta.is_dir() && ruta.file_name().is_some_and(|nombre| nombre.to_string_lossy().eq_ignore_ascii_case("tasks")));
    let carpeta_de_tareas = existente.unwrap_or_else(|| carpeta_base.join("Tasks"));
    fs::create_dir_all(&carpeta_de_tareas).map_err(|error| format!("Could not create {}: {error}", carpeta_de_tareas.display()))?;
    if let Some(anterior) = carpeta_anterior {
        for nombre in ARCHIVOS_DE_TAREAS {
            let destino = carpeta_de_tareas.join(nombre);
            if anterior == carpeta_de_tareas || encrypted_chambers::existe(&destino) {
                continue;
            }
            for (origen, destino) in [(anterior.join(nombre), destino.clone()), (encrypted_chambers::ruta_cifrada(&anterior.join(nombre)), encrypted_chambers::ruta_cifrada(&destino))] {
                if origen.is_file() {
                    fs::rename(&origen, &destino).map_err(|error| format!("Could not move {}: {error}", origen.display()))?;
                }
            }
        }
    }
    Ok(carpeta_de_tareas)
}

/// Prepara la carpeta de las tareas (ver `preparar_carpeta`), fuera del hilo principal.
#[tauri::command]
async fn preparar_carpeta_de_tareas(carpeta_base: String, carpeta_anterior: Option<String>) -> Result<String, String> {
    en_segundo_plano(move || {
        preparar_carpeta(Path::new(&carpeta_base), carpeta_anterior.as_deref().map(Path::new)).map(|ruta| ruta.to_string_lossy().into_owned())
    })
    .await
}

/// Crea un archivo de texto con `texto` (y las carpetas que le falten) solo si todavía no existe,
/// ni tal cual ni cifrado: la nota enlazada de una tarea (`Tasks/….md`). Devuelve si lo creó.
#[tauri::command]
async fn crear_archivo_si_no_existe(app: tauri::AppHandle, ruta_del_archivo: String, texto: String) -> Result<bool, String> {
    let llaves = encrypted_chambers::llaves_de(&app);
    en_segundo_plano(move || {
        let ruta = Path::new(&ruta_del_archivo);
        if encrypted_chambers::existe(ruta) {
            return Ok(false);
        }
        if let Some(carpeta) = ruta.parent() {
            fs::create_dir_all(carpeta).map_err(|error| format!("Could not create {}: {error}", carpeta.display()))?;
        }
        encrypted_chambers::escribir_archivo(&llaves, ruta, texto.as_bytes())?;
        Ok(true)
    })
    .await
}

/// Guarda el texto de una nota, creando el archivo o reemplazándolo (con `escribir_atomico`: un
/// corte a mitad de escritura nunca deja la nota a medias). En una cámara cifrada, la cifra.
#[tauri::command]
async fn guardar_nota_en_el_disco(app: tauri::AppHandle, ruta_del_archivo: String, texto_de_la_nota: String) -> Result<(), String> {
    let llaves = encrypted_chambers::llaves_de(&app);
    en_segundo_plano(move || encrypted_chambers::escribir_archivo(&llaves, Path::new(&ruta_del_archivo), texto_de_la_nota.as_bytes())).await
}

/// Escribe en un archivo temporal junto al destino y luego lo renombra, para que un corte a
/// mitad de escritura nunca deje el archivo a medias. La usan las notas, los archivos de
/// «Compilar y exportar» y `ajustes.json`.
pub(crate) fn escribir_atomico(ruta_de_destino: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut nombre_temporal = ruta_de_destino.as_os_str().to_owned();
    nombre_temporal.push(".tmp");
    let ruta_temporal = PathBuf::from(nombre_temporal);
    let destino = ruta_de_destino.display();
    fs::write(&ruta_temporal, bytes).map_err(|error| format!("Could not write {destino}: {error}"))?;
    fs::rename(&ruta_temporal, ruta_de_destino).map_err(|error| format!("Could not save {destino}: {error}"))
}

/// Deshace el `encodeURIComponent` con que la interfaz manda la ruta en un encabezado (los
/// encabezados solo admiten ASCII y las rutas pueden tener tildes o eñes).
pub(crate) fn decodificar_ruta_del_encabezado(ruta_codificada: &str) -> String {
    let bytes_codificados = ruta_codificada.as_bytes();
    let mut bytes_decodificados = Vec::with_capacity(bytes_codificados.len());
    let valor_hexadecimal = |caracter: u8| (caracter as char).to_digit(16);
    let mut posicion = 0;
    while posicion < bytes_codificados.len() {
        if bytes_codificados[posicion] == b'%' && posicion + 2 < bytes_codificados.len() {
            if let (Some(cifra_alta), Some(cifra_baja)) =
                (valor_hexadecimal(bytes_codificados[posicion + 1]), valor_hexadecimal(bytes_codificados[posicion + 2]))
            {
                bytes_decodificados.push((cifra_alta * 16 + cifra_baja) as u8);
                posicion += 3;
                continue;
            }
        }
        bytes_decodificados.push(bytes_codificados[posicion]);
        posicion += 1;
    }
    String::from_utf8_lossy(&bytes_decodificados).into_owned()
}

/// Guarda un archivo binario (el Word o el PDF de «Compilar y exportar»). Los bytes llegan
/// crudos en el cuerpo de la llamada, sin pasar por JSON, y la ruta en el encabezado `ruta`.
#[tauri::command]
fn guardar_archivo_binario(pedido: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes_del_archivo) = pedido.body() else {
        return Err("Expected binary data".into());
    };
    let ruta_del_archivo = pedido
        .headers()
        .get("ruta")
        .and_then(|valor| valor.to_str().ok())
        .map(decodificar_ruta_del_encabezado)
        .ok_or("Missing file path")?;
    escribir_atomico(Path::new(&ruta_del_archivo), bytes_del_archivo)
}

#[cfg(test)]
mod pruebas {
    #[test]
    fn decodifica_rutas_con_tildes() {
        assert_eq!(
            super::decodificar_ruta_del_encabezado("%2FUsers%2Fyo%2FBa%C3%BAl%2FLa%20colonia.pdf"),
            "/Users/yo/Baúl/La colonia.pdf"
        );
    }

    #[test]
    fn prepara_la_carpeta_de_tareas_y_muda_el_todo_de_antes() {
        let raiz = std::env::temp_dir().join(format!("ant-tareas-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&raiz);
        let camara = raiz.join("Novela");
        std::fs::create_dir_all(&camara).unwrap();
        std::fs::write(camara.join("todo.txt"), "Una tarea\n").unwrap();
        let tareas = super::preparar_carpeta(&camara, Some(&camara)).unwrap();
        assert_eq!(tareas, camara.join("Tasks"));
        assert_eq!(std::fs::read_to_string(tareas.join("todo.txt")).unwrap(), "Una tarea\n");
        assert!(!camara.join("todo.txt").exists());
        // Una carpeta «tasks» que ya existe se usa tal cual, y se crea la de la reina si falta.
        std::fs::create_dir_all(raiz.join("Queen's chamber/tasks")).unwrap();
        assert_eq!(super::preparar_carpeta(&raiz.join("Queen's chamber"), None).unwrap(), raiz.join("Queen's chamber/tasks"));
        assert!(super::preparar_carpeta(&raiz.join("Otra/Queen's chamber"), None).unwrap().is_dir());
        std::fs::remove_dir_all(&raiz).unwrap();
    }
}

/// Muestra un archivo en el Finder (o en el explorador de archivos en Windows y Linux).
#[tauri::command]
fn mostrar_archivo_en_su_carpeta(ruta_del_archivo: String) -> Result<(), String> {
    use std::process::Command;
    #[cfg(target_os = "macos")]
    let resultado = Command::new("open").arg("-R").arg(&ruta_del_archivo).spawn();
    #[cfg(target_os = "windows")]
    let resultado = Command::new("explorer").arg(format!("/select,{ruta_del_archivo}")).spawn();
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let resultado = Command::new("xdg-open")
        .arg(Path::new(&ruta_del_archivo).parent().unwrap_or(Path::new("/")))
        .spawn();
    resultado.map(|_| ()).map_err(|error| format!("Could not open the folder: {error}"))
}

/// Punto de entrada: inicia Tauri con el plugin de diálogos, el menú propio y los comandos.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Llaves de las cámaras cifradas desbloqueadas: solo en memoria, se pierden al salir.
        .manage(encrypted_chambers::LlavesAbiertas::default())
        // El menú nace en el idioma guardado; `guardar_ajustes` lo rehace si después cambia.
        .menu(|app| menu::crear(app, &settings::leer_ajustes(app.clone())))
        // Ajustes, bienvenida, cámara nueva y compilar viven en la ventana principal: se la
        // trae al frente y se le avisa con el evento del ítem.
        .on_menu_event(|app, evento_del_menu| {
            if let Some((_, nombre_del_evento)) = menu::EVENTOS.iter().find(|(id_del_item, _)| evento_del_menu.id() == *id_del_item) {
                if let Some(ventana_principal) = app.get_webview_window("main") {
                    let _ = ventana_principal.set_focus();
                }
                let _ = app.emit_to("main", *nombre_del_evento, ());
            }
        })
        .invoke_handler(tauri::generate_handler![
            leer_nota_del_disco,
            leer_texto_si_existe,
            crear_archivo_si_no_existe,
            preparar_carpeta_de_tareas,
            note_checkboxes::buscar_casillas_en_las_notas,
            note_checkboxes::marcar_casilla_en_la_nota,
            guardar_nota_en_el_disco,
            guardar_archivo_binario,
            mostrar_archivo_en_su_carpeta,
            settings::leer_ajustes,
            settings::guardar_ajustes,
            folders::leer_arbol_de_carpeta,
            folders::crear_carpeta_nueva,
            folders::listar_camaras,
            folders::renombrar_camara,
            folders::crear_nota_nueva,
            anthill_data::leer_datos_de_la_camara,
            anthill_data::guardar_datos_de_la_camara,
            anthill_data::leer_datos_del_hormiguero,
            anthill_data::guardar_datos_del_hormiguero,
            images::copiar_imagen_junto_a_la_nota,
            images::guardar_imagen_pegada,
            images::permitir_mostrar_imagenes_de,
            images::buscar_imagen_en_el_hormiguero,
            encrypted_chambers::estado_de_cifrado,
            encrypted_chambers::camaras_cifradas,
            encrypted_chambers::cifrar_camara,
            encrypted_chambers::desbloquear_camara,
            encrypted_chambers::bloquear_camara,
            encrypted_chambers::quitar_cifrado_de_la_camara,
            encrypted_chambers::es_imagen_cifrada,
            encrypted_chambers::leer_imagen_cifrada,
            salir,
            diary::abrir_o_crear_nota_del_dia
        ])
        .build(tauri::generate_context!())
        .expect("error al iniciar la aplicación")
        // Al pedir salir (Cmd+Q, el Dock) con la ventana principal abierta, no se sale enseguida:
        // se avisa a la interfaz para que guarde las notas con cambios y ella llama a `salir`.
        // Si no responde a tiempo, se sale igual.
        .run(|app, evento| {
            if let tauri::RunEvent::ExitRequested { api, .. } = evento {
                if LA_APP_PUEDE_SALIR.load(Ordering::SeqCst) || app.get_webview_window("main").is_none() {
                    return;
                }
                api.prevent_exit();
                let _ = app.emit_to("main", "antes-de-salir", ());
                let app_para_salir = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(ESPERA_MAXIMA_ANTES_DE_SALIR);
                    LA_APP_PUEDE_SALIR.store(true, Ordering::SeqCst);
                    app_para_salir.exit(0);
                });
            }
        });
}
