//! Local sound pack. The app ships no recorded audio; a user may drop their own clips into
//! `<app config dir>/sounds/`, one file per event (e.g. `approve.mp3`). Events without a
//! file fall back to the built-in synthesised tones. Only whitelisted names are ever read.

use std::fs;
use std::path::PathBuf;
use tauri::{ipc::Response, AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

/// Events the UI knows about. Keep in sync with `src/lib/sound.ts`.
pub const EVENTS: &[&str] = &[
    "boot", "ready", "submit", "think", "stage", "unit", "lock", "approve", "reject", "cancel", "alarm", "click",
];
const EXTS: &[&str] = &["mp3", "wav", "ogg", "m4a", "flac"];

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_config_dir().map_err(|e| e.to_string())?.join("sounds");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

/// The file for one event, if the user provided one.
fn find(app: &AppHandle, event: &str) -> Result<Option<PathBuf>, String> {
    if !EVENTS.contains(&event) {
        return Err(format!("unknown sound event: {event}"));
    }
    let d = dir(app)?;
    Ok(EXTS.iter().map(|e| d.join(format!("{event}.{e}"))).find(|p| p.is_file()))
}

/// Folder path and the events that have a custom file.
#[tauri::command]
pub fn sound_pack(app: AppHandle) -> Result<(String, Vec<String>), String> {
    let d = dir(&app)?;
    let mut have = vec![];
    for ev in EVENTS {
        if find(&app, ev)?.is_some() {
            have.push(ev.to_string());
        }
    }
    Ok((d.to_string_lossy().into_owned(), have))
}

/// Raw bytes of one event's clip (capped at 10 MB).
#[tauri::command]
pub fn sound_read(app: AppHandle, event: String) -> Result<Response, String> {
    let p = find(&app, &event)?.ok_or("no file for this event")?;
    let len = fs::metadata(&p).map_err(|e| e.to_string())?.len();
    if len > 10 * 1024 * 1024 {
        return Err("sound file is larger than 10 MB".into());
    }
    Ok(Response::new(fs::read(&p).map_err(|e| e.to_string())?))
}

/// Open the sound folder in the system file manager.
#[tauri::command]
pub fn sound_open_dir(app: AppHandle) -> Result<(), String> {
    let d = dir(&app)?;
    app.opener()
        .open_path(d.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}
