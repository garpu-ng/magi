//! Calls a model API for a saved connection. The UI sends only a path and a JSON body;
//! the base URL and the key come from the connection, so the key never reaches the webview.

use crate::connections::{find, get_secret};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::Duration;
use tauri::AppHandle;

#[derive(Serialize)]
pub struct HttpResult {
    status: u16,
    body: String,
}

fn client() -> &'static reqwest::Client {
    static C: OnceLock<reqwest::Client> = OnceLock::new();
    C.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(300))
            .user_agent(concat!("magi-system/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("http client")
    })
}

#[tauri::command]
pub async fn llm_http(
    app: AppHandle,
    connection_id: String,
    method: String,
    path: String,
    body: Option<serde_json::Value>,
    headers: Option<HashMap<String, String>>,
) -> Result<HttpResult, String> {
    let conn = find(&app, &connection_id)?;
    if !path.starts_with('/') || path.contains("://") || path.contains("..") {
        return Err("invalid path".into());
    }
    let url = format!("{}{}", conn.base_url.trim_end_matches('/'), path);
    let mut req = match method.as_str() {
        "GET" => client().get(&url),
        "POST" => client().post(&url),
        _ => return Err("unsupported method".into()),
    };
    if let Some((key, _)) = get_secret(&app, &conn.id) {
        req = match conn.auth.as_str() {
            "bearer" => req.bearer_auth(key),
            "x-api-key" => req.header("x-api-key", key),
            "x-goog-api-key" => req.header("x-goog-api-key", key),
            _ => req,
        };
    }
    for (k, v) in conn.headers.iter().chain(headers.unwrap_or_default().iter()) {
        let lk = k.to_ascii_lowercase();
        if lk == "authorization" || lk == "x-api-key" || lk == "x-goog-api-key" {
            continue; // auth only from the keychain
        }
        req = req.header(k, v);
    }
    if let Some(b) = body {
        req = req.json(&b);
    }
    let res = req.send().await.map_err(|e| format!("network error: {e}"))?;
    let status = res.status().as_u16();
    let body = res.text().await.map_err(|e| e.to_string())?;
    Ok(HttpResult { status, body })
}
