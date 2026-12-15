//! Small local document store for sessions and councils: one JSON file per key in the
//! app data folder. Nothing here is secret (keys stay in the keychain), and nothing
//! leaves the machine.

use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_data_dir().map_err(|e| e.to_string())?.join("store");
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

fn file(app: &AppHandle, key: &str) -> Result<PathBuf, String> {
    if key.is_empty() || key.len() > 120 || !key.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)) || key.starts_with('.') {
        return Err("invalid key".into());
    }
    Ok(dir(app)?.join(format!("{key}.json")))
}

#[tauri::command]
pub fn store_get(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let f = file(&app, &key)?;
    match std::fs::read_to_string(&f) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn store_set(app: AppHandle, key: String, value: String) -> Result<(), String> {
    let f = file(&app, &key)?;
    // write to a temp file first so a crash never leaves half a session behind
    let tmp = f.with_extension("json.tmp");
    std::fs::write(&tmp, value).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &f).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn store_delete(app: AppHandle, key: String) -> Result<(), String> {
    let f = file(&app, &key)?;
    match std::fs::remove_file(&f) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Folder that holds the store, so the UI can tell the user where their data lives.
#[tauri::command]
pub fn store_path(app: AppHandle) -> Result<String, String> {
    Ok(dir(&app)?.display().to_string())
}
