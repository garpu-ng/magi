//! AI connections: non-secret settings in `connections.json`, API keys in the OS keychain.
//! If no keychain is available (for example a headless Linux box without Secret Service),
//! keys fall back to `secrets.json` in the app config folder and the UI shows "FILE".

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const SERVICE: &str = "dev.magi.system";

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub id: String,
    pub name: String,
    /// Provider preset id from the UI (anthropic, openai, gemini, openrouter, ollama, codex-cli, ...).
    pub provider: String,
    /// Wire format: "openai" | "anthropic" | "gemini" | "cli".
    pub api: String,
    #[serde(default)]
    pub base_url: String,
    /// How the key is attached: "bearer" | "x-api-key" | "x-goog-api-key" | "none".
    #[serde(default)]
    pub auth: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    /// Filled in when listing; never stored.
    #[serde(default)]
    pub has_key: bool,
    #[serde(default)]
    pub key_store: String,
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub fn load(app: &AppHandle) -> Result<Vec<Connection>, String> {
    let p = config_dir(app)?.join("connections.json");
    if !p.exists() {
        return Ok(vec![]);
    }
    let s = fs::read_to_string(p).map_err(|e| e.to_string())?;
    serde_json::from_str(&s).map_err(|e| e.to_string())
}

fn store(app: &AppHandle, list: &[Connection]) -> Result<(), String> {
    let p = config_dir(app)?.join("connections.json");
    let mut clean = list.to_vec();
    for c in clean.iter_mut() {
        c.has_key = false;
        c.key_store.clear();
    }
    fs::write(p, serde_json::to_string_pretty(&clean).unwrap()).map_err(|e| e.to_string())
}

pub fn find(app: &AppHandle, id: &str) -> Result<Connection, String> {
    load(app)?
        .into_iter()
        .find(|c| c.id == id)
        .ok_or_else(|| format!("connection {id} not found"))
}

// ---- secrets ----

fn file_secrets(app: &AppHandle) -> Result<HashMap<String, String>, String> {
    let p = config_dir(app)?.join("secrets.json");
    if !p.exists() {
        return Ok(HashMap::new());
    }
    serde_json::from_str(&fs::read_to_string(p).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

fn write_file_secrets(app: &AppHandle, m: &HashMap<String, String>) -> Result<(), String> {
    let p = config_dir(app)?.join("secrets.json");
    fs::write(&p, serde_json::to_string(m).unwrap()).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&p, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

/// Returns (key, store) where store is "KEYCHAIN" or "FILE".
pub fn get_secret(app: &AppHandle, id: &str) -> Option<(String, &'static str)> {
    if let Ok(entry) = keyring::Entry::new(SERVICE, id) {
        if let Ok(k) = entry.get_password() {
            return Some((k, "KEYCHAIN"));
        }
    }
    file_secrets(app).ok()?.get(id).cloned().map(|k| (k, "FILE"))
}

fn set_secret(app: &AppHandle, id: &str, key: &str) -> Result<(), String> {
    let keychain_ok = keyring::Entry::new(SERVICE, id)
        .and_then(|e| e.set_password(key))
        .is_ok()
        && keyring::Entry::new(SERVICE, id)
            .and_then(|e| e.get_password())
            .map(|k| k == key)
            .unwrap_or(false);
    let mut m = file_secrets(app)?;
    if keychain_ok {
        if m.remove(id).is_some() {
            write_file_secrets(app, &m)?;
        }
    } else {
        m.insert(id.to_string(), key.to_string());
        write_file_secrets(app, &m)?;
    }
    Ok(())
}

fn delete_secret(app: &AppHandle, id: &str) -> Result<(), String> {
    if let Ok(e) = keyring::Entry::new(SERVICE, id) {
        let _ = e.delete_credential();
    }
    let mut m = file_secrets(app)?;
    if m.remove(id).is_some() {
        write_file_secrets(app, &m)?;
    }
    Ok(())
}

// ---- commands ----

#[tauri::command]
pub fn connections_list(app: AppHandle) -> Result<Vec<Connection>, String> {
    let mut list = load(&app)?;
    for c in list.iter_mut() {
        if let Some((_, store)) = get_secret(&app, &c.id) {
            c.has_key = true;
            c.key_store = store.to_string();
        }
    }
    Ok(list)
}

/// Create or update a connection. `api_key`: Some("") clears it, None keeps the current one.
#[tauri::command]
pub fn connection_save(app: AppHandle, connection: Connection, api_key: Option<String>) -> Result<(), String> {
    if connection.id.is_empty() || connection.id.len() > 64 {
        return Err("invalid id".into());
    }
    if connection.api != "cli" {
        let u = connection.base_url.to_lowercase();
        let local = u.starts_with("http://localhost") || u.starts_with("http://127.0.0.1") || u.starts_with("http://[::1]");
        if !(u.starts_with("https://") || local) {
            return Err("Base URL must use https:// (plain http is only allowed for localhost)".into());
        }
    }
    let mut list = load(&app)?;
    match list.iter_mut().find(|c| c.id == connection.id) {
        Some(c) => *c = connection.clone(),
        None => list.push(connection.clone()),
    }
    store(&app, &list)?;
    match api_key.as_deref() {
        Some("") => delete_secret(&app, &connection.id)?,
        Some(k) => set_secret(&app, &connection.id, k.trim())?,
        None => {}
    }
    Ok(())
}

#[tauri::command]
pub fn connection_delete(app: AppHandle, id: String) -> Result<(), String> {
    let list: Vec<_> = load(&app)?.into_iter().filter(|c| c.id != id).collect();
    store(&app, &list)?;
    delete_secret(&app, &id)
}
