//! Save an export (Markdown report, JSON record, council file) where the user chooses.

use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub async fn save_text_file(app: AppHandle, default_name: String, content: String) -> Result<Option<String>, String> {
    let name: String = default_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || "-_. ".contains(c) { c } else { '_' })
        .take(120)
        .collect();
    let picked = app.dialog().file().set_file_name(&name).blocking_save_file();
    let Some(fp) = picked else { return Ok(None) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}

/// Open a text file the user picks (council import). Capped at 1 MB.
#[tauri::command]
pub async fn open_text_file(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app.dialog().file().add_filter("JSON", &["json"]).blocking_pick_file();
    let Some(fp) = picked else { return Ok(None) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > 1_000_000 {
        return Err("file is larger than 1 MB".into());
    }
    std::fs::read_to_string(&path).map(Some).map_err(|e| e.to_string())
}
