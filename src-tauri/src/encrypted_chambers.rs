// Cámaras cifradas: una cámara se puede cifrar con una contraseña (por ejemplo, para guardar
// contraseñas). Protege contra quien use el computador o acceda a la nube donde se sincroniza el
// hormiguero: cada archivo de la cámara (notas, imágenes…) queda cifrado en el disco.
//
// Cómo funciona (formato estándar «age», https://age-encryption.org, que se puede descifrar
// también fuera de Ant con la herramienta `age`):
//   · Cada cámara cifrada tiene su llave (una identidad X25519 de age), guardada dentro de la
//     misma cámara en `.ant-llave.age`, cifrada a su vez con la contraseña (scrypt). Así la llave
//     viaja con la cámara. Sin la contraseña no hay forma de recuperarla: se pierde todo.
//   · Cada archivo se guarda cifrado con esa llave, con `.age` al final: `Banco.md` → `Banco.md.age`.
//   · Para el resto de la app nada cambia de nombre: se sigue pidiendo `Banco.md`, y aquí se lee
//     y escribe `Banco.md.age` (`read_file`, `write_file`). Así los fijados, la última
//     nota y los enlaces a imágenes siguen sirviendo al cifrar o descifrar.
//   · Desbloquear descifra la llave y la deja en memoria (`OpenKeys`) hasta que se bloquea
//     la cámara o se cierra Ant. Nunca se escribe descifrada en el disco.
//   · Los nombres de las notas y carpetas siguen visibles en el disco; su contenido no.

use age::secrecy::{ExposeSecret, SecretString};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::Manager;

/// Archivo con la llave de la cámara (cifrada con la contraseña), en la carpeta de la cámara.
pub const KEY_FILE: &str = ".ant-llave.age";
/// Lo que se agrega al nombre de cada archivo cifrado.
const ENCRYPTED_EXTENSION: &str = ".age";
/// Largo mínimo de la contraseña.
const MIN_PASSWORD_LENGTH: usize = 8;

/// Errores que la interfaz reconoce por su código y muestra en el idioma elegido.
pub const ERROR_CHAMBER_LOCKED: &str = "chamber-locked";
pub const ERROR_WRONG_PASSWORD: &str = "wrong-password";

/// Llaves de las cámaras desbloqueadas, por la carpeta de la cámara. Solo en memoria.
#[derive(Default, Clone)]
pub struct OpenKeys(Arc<Mutex<HashMap<PathBuf, age::x25519::Identity>>>);

impl OpenKeys {
    /// Llave de la cámara de `chamber_folder`, si está desbloqueada.
    fn key_of(&self, chamber_folder: &Path) -> Option<age::x25519::Identity> {
        self.0.lock().ok()?.get(chamber_folder).cloned()
    }

    /// Olvida la llave al bloquear una cámara o mover la carpeta que la identifica.
    pub fn forget_key(&self, chamber_folder: &Path) {
        if let Ok(mut keys) = self.0.lock() {
            keys.remove(chamber_folder);
        }
    }
}

/// Las llaves abiertas de la app (se registran con `manage` al arrancar).
pub fn keys_of(app: &tauri::AppHandle) -> OpenKeys {
    app.state::<OpenKeys>().inner().clone()
}

/// Carpeta de la cámara cifrada que contiene `path` (o que es `path`), si hay una: la primera
/// carpeta, subiendo, que tiene el archivo de la llave.
pub fn encrypted_chamber_containing(path: &Path) -> Option<PathBuf> {
    path.ancestors().find(|folder| folder.join(KEY_FILE).is_file()).map(Path::to_path_buf)
}

/// La ruta del archivo cifrado de `path` (`Banco.md` → `Banco.md.age`).
pub fn encrypted_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(ENCRYPTED_EXTENSION);
    PathBuf::from(name)
}

/// Si una ruta es de un archivo cifrado (termina en `.age`).
pub fn is_encrypted_path(path: &Path) -> bool {
    path.extension().is_some_and(|extension| extension == "age")
}

/// Si existe el archivo de `path`, tal cual o cifrado.
pub fn file_exists(path: &Path) -> bool {
    path.exists() || encrypted_path(path).exists()
}

/// Llave de la cámara cifrada que contiene `path`, o el error de cámara bloqueada.
fn key_for(keys: &OpenKeys, chamber_folder: &Path) -> Result<age::x25519::Identity, String> {
    keys.key_of(chamber_folder).ok_or_else(|| ERROR_CHAMBER_LOCKED.to_string())
}

/// Lee un archivo: tal cual si existe así, o descifrando su `.age` si está en una cámara cifrada
/// (que tiene que estar desbloqueada).
pub fn read_file(keys: &OpenKeys, path: &Path) -> Result<Vec<u8>, String> {
    let encrypted_file = encrypted_path(path);
    let chamber = (!path.exists() && encrypted_file.exists()).then(|| encrypted_chamber_containing(path)).flatten();
    if let Some(chamber) = chamber {
        let key = key_for(keys, &chamber)?;
        let encrypted_bytes = fs::read(&encrypted_file).map_err(|error| format!("Could not read {}: {error}", path.display()))?;
        return age::decrypt(&key, &encrypted_bytes).map_err(|error| format!("Could not decrypt {}: {error}", path.display()));
    }
    fs::read(path).map_err(|error| format!("Could not read {}: {error}", path.display()))
}

/// Escribe un archivo. En una cámara cifrada (desbloqueada) lo escribe cifrado en su `.age` y
/// borra la versión sin cifrar si quedaba una; fuera, tal cual. Siempre con `write_atomic`.
pub fn write_file(keys: &OpenKeys, path: &Path, bytes: &[u8]) -> Result<(), String> {
    let Some(chamber) = encrypted_chamber_containing(path) else {
        return crate::write_atomic(path, bytes);
    };
    let key = key_for(keys, &chamber)?;
    let encrypted_bytes = age::encrypt(&key.to_public(), bytes).map_err(|error| format!("Could not encrypt {}: {error}", path.display()))?;
    crate::write_atomic(&encrypted_path(path), &encrypted_bytes)?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| format!("Could not remove {}: {error}", path.display()))?;
    }
    Ok(())
}

/// Archivos de la cámara que se cifran: todos los que no están ocultos (en subcarpetas también),
/// salvo `node_modules`. Los ocultos (`.ant-llave.age`, `.DS_Store`…) quedan como están.
fn chamber_files(folder: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let Ok(contents) = fs::read_dir(folder) else { return files };
    for dir_entry in contents.filter_map(Result::ok) {
        let name = dir_entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let path = dir_entry.path();
        if path.is_dir() {
            files.extend(chamber_files(&path));
        } else if path.is_file() {
            files.push(path);
        }
    }
    files
}

/// Cifra los archivos de la cámara que todavía no lo están (uno por uno: cada uno se escribe
/// cifrado antes de borrar el original, así un corte nunca pierde nada).
fn encrypt_unencrypted_files(chamber_folder: &Path, key: &age::x25519::Identity) -> Result<(), String> {
    let recipient = key.to_public();
    for file in chamber_files(chamber_folder).into_iter().filter(|file| !is_encrypted_path(file)) {
        let Ok(bytes) = fs::read(&file) else { continue }; // Pudo guardarse cifrado mientras tanto.
        let encrypted_bytes = age::encrypt(&recipient, &bytes).map_err(|error| format!("Could not encrypt {}: {error}", file.display()))?;
        crate::write_atomic(&encrypted_path(&file), &encrypted_bytes)?;
        fs::remove_file(&file).map_err(|error| format!("Could not remove {}: {error}", file.display()))?;
    }
    Ok(())
}

/// Destinatario de scrypt para cifrar la llave con la contraseña. En las pruebas se usa un factor
/// de trabajo bajo (en la app, el de age: cerca de un segundo, para que adivinar sea lento).
fn password_encryptor(password: &str) -> age::scrypt::Recipient {
    #[allow(unused_mut)]
    let mut recipient = age::scrypt::Recipient::new(SecretString::from(password.to_owned()));
    #[cfg(test)]
    recipient.set_work_factor(4);
    recipient
}

/// Lee la llave de la cámara con la contraseña, o el error de contraseña incorrecta.
fn open_key(chamber_folder: &Path, password: &str) -> Result<age::x25519::Identity, String> {
    let encrypted_key = fs::read(chamber_folder.join(KEY_FILE)).map_err(|error| format!("Could not read the chamber key: {error}"))?;
    let key_as_text = age::decrypt(&age::scrypt::Identity::new(SecretString::from(password.to_owned())), &encrypted_key)
        .map_err(|_| ERROR_WRONG_PASSWORD.to_string())?;
    String::from_utf8(key_as_text)
        .ok()
        .and_then(|text| text.trim().parse::<age::x25519::Identity>().ok())
        .ok_or_else(|| "The chamber key is damaged".to_string())
}

/// Cifra una cámara con una contraseña: crea su llave (protegida con la contraseña), la deja
/// abierta y cifra todos sus archivos. La cámara queda desbloqueada.
fn encrypt_with_password(keys: &OpenKeys, chamber_folder: &Path, password: &str) -> Result<(), String> {
    if password.chars().count() < MIN_PASSWORD_LENGTH {
        return Err(format!("The password needs at least {MIN_PASSWORD_LENGTH} characters"));
    }
    if !chamber_folder.is_dir() {
        return Err(format!("The chamber {} does not exist", chamber_folder.display()));
    }
    if encrypted_chamber_containing(chamber_folder).is_some() {
        return Err("This chamber is already encrypted".into());
    }
    let key = age::x25519::Identity::generate();
    let encrypted_key = age::encrypt(&password_encryptor(password), key.to_string().expose_secret().as_bytes())
        .map_err(|error| format!("Could not protect the key: {error}"))?;
    // Primero la llave (con ella todo lo que se cifre después se puede descifrar), luego los archivos.
    crate::write_atomic(&chamber_folder.join(KEY_FILE), &encrypted_key)?;
    keys.0.lock().map_err(|_| "Key store unavailable")?.insert(chamber_folder.to_path_buf(), key.clone());
    encrypt_unencrypted_files(chamber_folder, &key)
}

/// Desbloquea una cámara con su contraseña. Si mientras estaba bloqueada se agregaron archivos sin
/// cifrar (desde el Finder, por ejemplo), los cifra.
fn unlock(keys: &OpenKeys, chamber_folder: &Path, password: &str) -> Result<(), String> {
    let key = open_key(chamber_folder, password)?;
    keys.0.lock().map_err(|_| "Key store unavailable")?.insert(chamber_folder.to_path_buf(), key.clone());
    encrypt_unencrypted_files(chamber_folder, &key)
}

/// Quita el cifrado de una cámara (pide la contraseña): descifra todos sus archivos y borra su llave.
fn remove_encryption(keys: &OpenKeys, chamber_folder: &Path, password: &str) -> Result<(), String> {
    let key = open_key(chamber_folder, password)?;
    for encrypted_file in chamber_files(chamber_folder).into_iter().filter(|file| is_encrypted_path(file)) {
        let encrypted_bytes = fs::read(&encrypted_file).map_err(|error| format!("Could not read {}: {error}", encrypted_file.display()))?;
        let bytes = age::decrypt(&key, &encrypted_bytes).map_err(|error| format!("Could not decrypt {}: {error}", encrypted_file.display()))?;
        crate::write_atomic(&encrypted_file.with_extension(""), &bytes)?;
        fs::remove_file(&encrypted_file).map_err(|error| format!("Could not remove {}: {error}", encrypted_file.display()))?;
    }
    fs::remove_file(chamber_folder.join(KEY_FILE)).map_err(|error| format!("Could not remove the key: {error}"))?;
    keys.0.lock().map_err(|_| "Key store unavailable")?.remove(chamber_folder);
    Ok(())
}

/// Estado de cifrado de una cámara: `"unencrypted"`, `"locked"` o `"unlocked"`.
#[tauri::command]
pub fn encryption_state(app: tauri::AppHandle, chamber_folder: String) -> &'static str {
    let folder = Path::new(&chamber_folder);
    if !folder.join(KEY_FILE).is_file() {
        "unencrypted"
    } else if keys_of(&app).key_of(folder).is_some() {
        "unlocked"
    } else {
        "locked"
    }
}

/// Nombres de las cámaras cifradas del hormiguero (para marcarlas con un candado).
#[tauri::command]
pub fn encrypted_chambers_list(anthill_folder: String, chambers: Vec<String>) -> Vec<String> {
    chambers.into_iter().filter(|name| Path::new(&anthill_folder).join(name).join(KEY_FILE).is_file()).collect()
}

/// Cifra una cámara con una contraseña (ver `encrypt_with_password`), fuera del hilo principal.
#[tauri::command]
pub async fn encrypt_chamber(app: tauri::AppHandle, chamber_folder: String, password: String) -> Result<(), String> {
    let keys = keys_of(&app);
    crate::in_background(move || encrypt_with_password(&keys, Path::new(&chamber_folder), &password)).await
}

/// Desbloquea una cámara cifrada (ver `unlock`), fuera del hilo principal.
#[tauri::command]
pub async fn unlock_chamber(app: tauri::AppHandle, chamber_folder: String, password: String) -> Result<(), String> {
    let keys = keys_of(&app);
    crate::in_background(move || unlock(&keys, Path::new(&chamber_folder), &password)).await
}

/// Bloquea una cámara: olvida su llave hasta que se vuelva a desbloquear.
#[tauri::command]
pub fn lock_chamber(app: tauri::AppHandle, chamber_folder: String) {
    keys_of(&app).forget_key(Path::new(&chamber_folder));
}

/// Quita el cifrado de una cámara (ver `remove_encryption`), fuera del hilo principal.
#[tauri::command]
pub async fn remove_chamber_encryption(app: tauri::AppHandle, chamber_folder: String, password: String) -> Result<(), String> {
    let keys = keys_of(&app);
    crate::in_background(move || remove_encryption(&keys, Path::new(&chamber_folder), &password)).await
}

/// Si una imagen está guardada cifrada (existe su `.age` y no la versión sin cifrar).
#[tauri::command]
pub fn is_encrypted_image(path: String) -> bool {
    let path = Path::new(&path);
    !path.exists() && encrypted_path(path).exists()
}

/// Devuelve los bytes descifrados de una imagen de una cámara cifrada (desbloqueada), para
/// mostrarla en la nota sin escribirla descifrada en el disco.
#[tauri::command]
pub async fn read_encrypted_image(app: tauri::AppHandle, path: String) -> Result<tauri::ipc::Response, String> {
    let keys = keys_of(&app);
    crate::in_background(move || read_file(&keys, Path::new(&path))).await.map(tauri::ipc::Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Una cámara de prueba con una nota, una imagen en una subcarpeta y un archivo oculto.
    fn test_chamber(name: &str) -> PathBuf {
        let chamber = std::env::temp_dir().join(format!("ant-cifrada-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&chamber);
        fs::create_dir_all(chamber.join("Images")).unwrap();
        fs::write(chamber.join("Banco.md"), "clave: 1234").unwrap();
        fs::write(chamber.join("Images/tarjeta.png"), [137, 80, 78, 71]).unwrap();
        fs::write(chamber.join(".DS_Store"), "").unwrap();
        chamber
    }

    #[test]
    fn encrypts_reads_writes_and_removes_encryption() {
        let keys = OpenKeys::default();
        let chamber = test_chamber("todo");
        assert!(encrypt_with_password(&keys, &chamber, "corta").is_err(), "contraseña muy corta");
        encrypt_with_password(&keys, &chamber, "una contraseña larga").unwrap();

        // En el disco solo quedan los cifrados (y lo oculto, tal cual).
        assert!(!chamber.join("Banco.md").exists() && chamber.join("Banco.md.age").exists());
        assert!(chamber.join("Images/tarjeta.png.age").exists());
        assert!(chamber.join(".DS_Store").exists() && !chamber.join(".DS_Store.age").exists());
        assert!(!fs::read_to_string(chamber.join("Banco.md.age")).unwrap_or_default().contains("1234"));

        // Para la app, la nota sigue llamándose Banco.md.
        assert_eq!(read_file(&keys, &chamber.join("Banco.md")).unwrap(), b"clave: 1234");
        write_file(&keys, &chamber.join("Nueva.md"), b"secreto").unwrap();
        assert!(chamber.join("Nueva.md.age").exists() && !chamber.join("Nueva.md").exists());
        assert!(file_exists(&chamber.join("Nueva.md")));

        // Bloqueada no se lee; con la contraseña equivocada no se desbloquea.
        keys.0.lock().unwrap().clear();
        assert_eq!(read_file(&keys, &chamber.join("Banco.md")).unwrap_err(), ERROR_CHAMBER_LOCKED);
        assert_eq!(write_file(&keys, &chamber.join("Banco.md"), b"x").unwrap_err(), ERROR_CHAMBER_LOCKED);
        assert_eq!(unlock(&keys, &chamber, "otra contraseña").unwrap_err(), ERROR_WRONG_PASSWORD);

        // Un archivo sin cifrar que llegó mientras estaba bloqueada se cifra al desbloquear.
        fs::write(chamber.join("Desde el Finder.md"), "hola").unwrap();
        unlock(&keys, &chamber, "una contraseña larga").unwrap();
        assert!(chamber.join("Desde el Finder.md.age").exists() && !chamber.join("Desde el Finder.md").exists());
        assert_eq!(read_file(&keys, &chamber.join("Nueva.md")).unwrap(), b"secreto");

        // Quitar el cifrado deja todo como antes.
        remove_encryption(&keys, &chamber, "una contraseña larga").unwrap();
        assert_eq!(fs::read_to_string(chamber.join("Banco.md")).unwrap(), "clave: 1234");
        assert!(chamber.join("Images/tarjeta.png").exists() && !chamber.join(KEY_FILE).exists());
        fs::remove_dir_all(&chamber).unwrap();
    }

    #[test]
    fn outside_encrypted_chamber_nothing_changes() {
        let keys = OpenKeys::default();
        let chamber = test_chamber("normal");
        write_file(&keys, &chamber.join("Libre.md"), b"texto").unwrap();
        assert_eq!(fs::read_to_string(chamber.join("Libre.md")).unwrap(), "texto");
        assert!(encrypted_chamber_containing(&chamber.join("Libre.md")).is_none());
        fs::remove_dir_all(&chamber).unwrap();
    }
}
