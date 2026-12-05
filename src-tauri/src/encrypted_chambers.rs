// Encrypted chambers: a chamber can be encrypted with a password (for example, to keep passwords).
// It protects against whoever uses the computer or gets into the cloud where the anthill syncs:
// each file of the chamber (notes, images…) is encrypted on disk.
//
// How it works (standard «age» format, https://age-encryption.org, which can also be decrypted
// outside Ant with the `age` tool):
//   · Each encrypted chamber has its key (an age X25519 identity), kept inside the chamber itself
//     in `.ant-llave.age`, encrypted in turn with the password (scrypt). That way the key travels
//     with the chamber. Without the password there's no way to recover it: everything is lost.
//   · Each file is saved encrypted with that key, with `.age` at the end: `Banco.md` → `Banco.md.age`.
//   · For the rest of the app nothing changes name: `Banco.md` is still requested, and here
//     `Banco.md.age` is read and written (`read_file`, `write_file`). That way pins, the last note
//     and image links keep working when encrypting or decrypting.
//   · Unlocking decrypts the key and keeps it in memory (`OpenKeys`) until the chamber is locked
//     or Ant closes. It's never written decrypted to disk.
//   · The names of notes and folders stay visible on disk; their content doesn't.

use age::secrecy::{ExposeSecret, SecretString};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::Manager;

/// File with the chamber's key (encrypted with the password), in the chamber's folder.
pub const KEY_FILE: &str = ".ant-llave.age";
/// What's added to the name of each encrypted file.
const ENCRYPTED_EXTENSION: &str = ".age";
/// Minimum password length.
const MIN_PASSWORD_LENGTH: usize = 8;

/// Errors the interface recognizes by their code and shows in the chosen language.
pub const ERROR_CHAMBER_LOCKED: &str = "chamber-locked";
pub const ERROR_WRONG_PASSWORD: &str = "wrong-password";

/// Keys of the unlocked chambers, by the chamber's folder. Only in memory.
#[derive(Default, Clone)]
pub struct OpenKeys(Arc<Mutex<HashMap<PathBuf, age::x25519::Identity>>>);

impl OpenKeys {
    /// Key of the chamber at `chamber_folder`, if it's unlocked.
    fn key_of(&self, chamber_folder: &Path) -> Option<age::x25519::Identity> {
        self.0.lock().ok()?.get(chamber_folder).cloned()
    }

    /// Forgets the key when locking a chamber or moving the folder that identifies it.
    pub fn forget_key(&self, chamber_folder: &Path) {
        if let Ok(mut keys) = self.0.lock() {
            keys.remove(chamber_folder);
        }
    }
}

/// The app's open keys (registered with `manage` on start).
pub fn keys_of(app: &tauri::AppHandle) -> OpenKeys {
    app.state::<OpenKeys>().inner().clone()
}

/// Folder of the encrypted chamber containing `path` (or that is `path`), if any: the first
/// folder, going up, that has the key file.
pub fn encrypted_chamber_containing(path: &Path) -> Option<PathBuf> {
    path.ancestors().find(|folder| folder.join(KEY_FILE).is_file()).map(Path::to_path_buf)
}

/// The path of `path`'s encrypted file (`Banco.md` → `Banco.md.age`).
pub fn encrypted_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(ENCRYPTED_EXTENSION);
    PathBuf::from(name)
}

/// Whether a path is an encrypted file's (ends in `.age`).
pub fn is_encrypted_path(path: &Path) -> bool {
    path.extension().is_some_and(|extension| extension == "age")
}

/// Whether `path`'s file exists, as is or encrypted.
pub fn file_exists(path: &Path) -> bool {
    path.exists() || encrypted_path(path).exists()
}

/// Key of the encrypted chamber containing `path`, or the locked chamber error.
fn key_for(keys: &OpenKeys, chamber_folder: &Path) -> Result<age::x25519::Identity, String> {
    keys.key_of(chamber_folder).ok_or_else(|| ERROR_CHAMBER_LOCKED.to_string())
}

/// Reads a file: as is if it exists that way, or decrypting its `.age` if it's in an encrypted
/// chamber (which has to be unlocked).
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

/// Writes a file. In an (unlocked) encrypted chamber it writes it encrypted in its `.age` and
/// deletes the unencrypted version if one was left; outside, as is. Always with `write_atomic`.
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

/// The chamber's files that get encrypted: all that aren't hidden (in subfolders too), except
/// `node_modules`. Hidden ones (`.ant-llave.age`, `.DS_Store`…) stay as they are.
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

/// Encrypts the chamber's files that aren't encrypted yet (one by one: each is written encrypted
/// before deleting the original, so a power cut never loses anything).
fn encrypt_unencrypted_files(chamber_folder: &Path, key: &age::x25519::Identity) -> Result<(), String> {
    let recipient = key.to_public();
    for file in chamber_files(chamber_folder).into_iter().filter(|file| !is_encrypted_path(file)) {
        let Ok(bytes) = fs::read(&file) else { continue }; // It may have been saved encrypted meanwhile.
        let encrypted_bytes = age::encrypt(&recipient, &bytes).map_err(|error| format!("Could not encrypt {}: {error}", file.display()))?;
        crate::write_atomic(&encrypted_path(&file), &encrypted_bytes)?;
        fs::remove_file(&file).map_err(|error| format!("Could not remove {}: {error}", file.display()))?;
    }
    Ok(())
}

/// scrypt recipient to encrypt the key with the password. Tests use a low work factor (in the
/// app, age's: about a second, so guessing is slow).
fn password_encryptor(password: &str) -> age::scrypt::Recipient {
    #[allow(unused_mut)]
    let mut recipient = age::scrypt::Recipient::new(SecretString::from(password.to_owned()));
    #[cfg(test)]
    recipient.set_work_factor(4);
    recipient
}

/// Reads the chamber's key with the password, or the wrong password error.
fn open_key(chamber_folder: &Path, password: &str) -> Result<age::x25519::Identity, String> {
    let encrypted_key = fs::read(chamber_folder.join(KEY_FILE)).map_err(|error| format!("Could not read the chamber key: {error}"))?;
    let key_as_text = age::decrypt(&age::scrypt::Identity::new(SecretString::from(password.to_owned())), &encrypted_key)
        .map_err(|_| ERROR_WRONG_PASSWORD.to_string())?;
    String::from_utf8(key_as_text)
        .ok()
        .and_then(|text| text.trim().parse::<age::x25519::Identity>().ok())
        .ok_or_else(|| "The chamber key is damaged".to_string())
}

/// Encrypts a chamber with a password: creates its key (protected with the password), keeps it
/// open and encrypts all its files. The chamber stays unlocked.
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
    // First the key (with it everything encrypted afterwards can be decrypted), then the files.
    crate::write_atomic(&chamber_folder.join(KEY_FILE), &encrypted_key)?;
    keys.0.lock().map_err(|_| "Key store unavailable")?.insert(chamber_folder.to_path_buf(), key.clone());
    encrypt_unencrypted_files(chamber_folder, &key)
}

/// Unlocks a chamber with its password. If unencrypted files were added while it was locked (from
/// the Finder, for example), it encrypts them.
fn unlock(keys: &OpenKeys, chamber_folder: &Path, password: &str) -> Result<(), String> {
    let key = open_key(chamber_folder, password)?;
    keys.0.lock().map_err(|_| "Key store unavailable")?.insert(chamber_folder.to_path_buf(), key.clone());
    encrypt_unencrypted_files(chamber_folder, &key)
}

/// Removes a chamber's encryption (asks for the password): decrypts all its files and deletes its key.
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

/// A chamber's encryption state: `"unencrypted"`, `"locked"` or `"unlocked"`.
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

/// Names of the anthill's encrypted chambers (to mark them with a padlock).
#[tauri::command]
pub fn encrypted_chambers_list(anthill_folder: String, chambers: Vec<String>) -> Vec<String> {
    chambers.into_iter().filter(|name| Path::new(&anthill_folder).join(name).join(KEY_FILE).is_file()).collect()
}

/// Encrypts a chamber with a password (see `encrypt_with_password`), off the main thread.
#[tauri::command]
pub async fn encrypt_chamber(app: tauri::AppHandle, chamber_folder: String, password: String) -> Result<(), String> {
    let keys = keys_of(&app);
    crate::in_background(move || encrypt_with_password(&keys, Path::new(&chamber_folder), &password)).await
}

/// Unlocks an encrypted chamber (see `unlock`), off the main thread.
#[tauri::command]
pub async fn unlock_chamber(app: tauri::AppHandle, chamber_folder: String, password: String) -> Result<(), String> {
    let keys = keys_of(&app);
    crate::in_background(move || unlock(&keys, Path::new(&chamber_folder), &password)).await
}

/// Locks a chamber: forgets its key until it's unlocked again.
#[tauri::command]
pub fn lock_chamber(app: tauri::AppHandle, chamber_folder: String) {
    keys_of(&app).forget_key(Path::new(&chamber_folder));
}

/// Removes a chamber's encryption (see `remove_encryption`), off the main thread.
#[tauri::command]
pub async fn remove_chamber_encryption(app: tauri::AppHandle, chamber_folder: String, password: String) -> Result<(), String> {
    let keys = keys_of(&app);
    crate::in_background(move || remove_encryption(&keys, Path::new(&chamber_folder), &password)).await
}

/// Whether an image is saved encrypted (its `.age` exists and not the unencrypted version).
#[tauri::command]
pub fn is_encrypted_image(path: String) -> bool {
    let path = Path::new(&path);
    !path.exists() && encrypted_path(path).exists()
}

/// Returns the decrypted bytes of an image in an (unlocked) encrypted chamber, to show it in the
/// note without writing it decrypted to disk.
#[tauri::command]
pub async fn read_encrypted_image(app: tauri::AppHandle, path: String) -> Result<tauri::ipc::Response, String> {
    let keys = keys_of(&app);
    crate::in_background(move || read_file(&keys, Path::new(&path))).await.map(tauri::ipc::Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A test chamber with a note, an image in a subfolder and a hidden file.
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
        assert!(encrypt_with_password(&keys, &chamber, "corta").is_err(), "password too short");
        encrypt_with_password(&keys, &chamber, "una contraseña larga").unwrap();

        // Only the encrypted ones remain on disk (and the hidden one, as is).
        assert!(!chamber.join("Banco.md").exists() && chamber.join("Banco.md.age").exists());
        assert!(chamber.join("Images/tarjeta.png.age").exists());
        assert!(chamber.join(".DS_Store").exists() && !chamber.join(".DS_Store.age").exists());
        assert!(!fs::read_to_string(chamber.join("Banco.md.age")).unwrap_or_default().contains("1234"));

        // For the app, the note is still called Banco.md.
        assert_eq!(read_file(&keys, &chamber.join("Banco.md")).unwrap(), b"clave: 1234");
        write_file(&keys, &chamber.join("Nueva.md"), b"secreto").unwrap();
        assert!(chamber.join("Nueva.md.age").exists() && !chamber.join("Nueva.md").exists());
        assert!(file_exists(&chamber.join("Nueva.md")));

        // Locked it isn't read; with the wrong password it doesn't unlock.
        keys.0.lock().unwrap().clear();
        assert_eq!(read_file(&keys, &chamber.join("Banco.md")).unwrap_err(), ERROR_CHAMBER_LOCKED);
        assert_eq!(write_file(&keys, &chamber.join("Banco.md"), b"x").unwrap_err(), ERROR_CHAMBER_LOCKED);
        assert_eq!(unlock(&keys, &chamber, "otra contraseña").unwrap_err(), ERROR_WRONG_PASSWORD);

        // An unencrypted file that arrived while it was locked gets encrypted on unlock.
        fs::write(chamber.join("Desde el Finder.md"), "hola").unwrap();
        unlock(&keys, &chamber, "una contraseña larga").unwrap();
        assert!(chamber.join("Desde el Finder.md.age").exists() && !chamber.join("Desde el Finder.md").exists());
        assert_eq!(read_file(&keys, &chamber.join("Nueva.md")).unwrap(), b"secreto");

        // Removing the encryption leaves everything as before.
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
