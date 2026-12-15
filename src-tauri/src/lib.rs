//! Desktop shell for the MAGI web UI.
//!
//! The Rust side owns everything secret or privileged:
//! - AI connections (provider, base URL, auth style) in `connections.json` in the app config dir,
//! - their API keys in the OS keychain (Windows Credential Manager, macOS Keychain,
//!   Linux Secret Service), never sent back to the web UI,
//! - HTTP calls to model APIs (the key is attached here, so it never enters the webview),
//! - running AI command-line tools the user has installed and signed in to themselves
//!   (Codex CLI, Claude Code, Gemini CLI), so existing subscriptions can be used.

mod api;
mod cancel;
mod cli;
mod connections;
mod files;
mod http;
mod policy;
mod sounds;
mod store;

use serde::Serialize;

#[derive(Serialize)]
struct HostInfo {
    shell: &'static str,
    os: &'static str,
    version: &'static str,
}

#[tauri::command]
fn host_info() -> HostInfo {
    HostInfo {
        shell: "DESKTOP",
        os: std::env::consts::OS,
        version: env!("CARGO_PKG_VERSION"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            host_info,
            policy::policy_get,
            api::api_start,
            api::api_stop,
            api::api_status,
            api::api_head,
            api::api_chunk,
            api::api_end,
            connections::connections_list,
            connections::connection_save,
            connections::connection_delete,
            http::llm_http,
            http::llm_stream,
            cancel::llm_cancel,
            store::store_get,
            store::store_set,
            store::store_delete,
            store::store_path,
            store::audit_append,
            store::audit_read,
            files::save_text_file,
            files::open_text_file,
            cli::cli_detect,
            cli::cli_run,
            cli::cli_models,
            sounds::sound_pack,
            sounds::sound_read,
            sounds::sound_open_dir,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MAGI");
}
