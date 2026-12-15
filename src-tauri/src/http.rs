//! Calls a model API for a saved connection. The UI sends only a path and a JSON body;
//! the base URL and the key come from the connection, so the key never reaches the webview.
//! `llm_http` returns the whole body; `llm_stream` forwards the raw response bytes (SSE)
//! to the UI over a channel as they arrive, and can be cancelled with `llm_cancel`.

use crate::cancel;
use crate::connections::{find, get_secret};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::Duration;
use tauri::AppHandle;
use tauri::ipc::Channel;

#[derive(Serialize)]
pub struct HttpResult {
    status: u16,
    body: String,
}

fn client() -> &'static reqwest::Client {
    static C: OnceLock<reqwest::Client> = OnceLock::new();
    C.get_or_init(|| {
        reqwest::Client::builder()
            // Generous ceiling: the UI enforces the user's own per-call timeout and cancels.
            .timeout(Duration::from_secs(900))
            .connect_timeout(Duration::from_secs(20))
            .user_agent(concat!("magi-system/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("http client")
    })
}

fn build(
    app: &AppHandle,
    connection_id: &str,
    method: &str,
    path: &str,
    body: Option<serde_json::Value>,
    headers: Option<HashMap<String, String>>,
) -> Result<reqwest::RequestBuilder, String> {
    let conn = find(app, connection_id)?;
    crate::policy::check(app, &conn.provider, Some(&conn.base_url))?;
    if !path.starts_with('/') || path.contains("://") || path.contains("..") {
        return Err("invalid path".into());
    }
    let url = format!("{}{}", conn.base_url.trim_end_matches('/'), path);
    let mut req = match method {
        "GET" => client().get(&url),
        "POST" => client().post(&url),
        _ => return Err("unsupported method".into()),
    };
    if let Some((key, _)) = get_secret(app, &conn.id) {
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
    Ok(req)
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
    let req = build(&app, &connection_id, &method, &path, body, headers)?;
    let res = req.send().await.map_err(|e| format!("network error: {e}"))?;
    let status = res.status().as_u16();
    let body = res.text().await.map_err(|e| e.to_string())?;
    Ok(HttpResult { status, body })
}

#[derive(Clone, Serialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum StreamEvent {
    /// HTTP status and the retry-after header (seconds), sent once before any data.
    Status { status: u16, retry_after: Option<f64> },
    /// A piece of the response body, decoded as UTF-8 (split points are handled).
    Data { text: String },
}

#[tauri::command]
pub async fn llm_stream(
    app: AppHandle,
    connection_id: String,
    request_id: String,
    path: String,
    body: serde_json::Value,
    headers: Option<HashMap<String, String>>,
    on_event: Channel<StreamEvent>,
) -> Result<(), String> {
    let (cancelled, _guard) = cancel::register(&request_id);
    let req = build(&app, &connection_id, "POST", &path, Some(body), headers)?;
    let work = async {
        let mut res = req.send().await.map_err(|e| format!("network error: {e}"))?;
        let retry_after = res
            .headers()
            .get("retry-after")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.trim().parse::<f64>().ok());
        on_event
            .send(StreamEvent::Status { status: res.status().as_u16(), retry_after })
            .map_err(|e| e.to_string())?;
        let mut pending: Vec<u8> = Vec::new();
        while let Some(chunk) = res.chunk().await.map_err(|e| format!("stream error: {e}"))? {
            pending.extend_from_slice(&chunk);
            // Send only complete UTF-8; keep a split multi-byte character for the next chunk.
            let cut = match std::str::from_utf8(&pending) {
                Ok(_) => pending.len(),
                Err(e) if e.error_len().is_none() => e.valid_up_to(),
                Err(_) => pending.len(),
            };
            if cut > 0 {
                let text = String::from_utf8_lossy(&pending[..cut]).into_owned();
                pending.drain(..cut);
                on_event.send(StreamEvent::Data { text }).map_err(|e| e.to_string())?;
            }
        }
        if !pending.is_empty() {
            let text = String::from_utf8_lossy(&pending).into_owned();
            on_event.send(StreamEvent::Data { text }).map_err(|e| e.to_string())?;
        }
        Ok::<(), String>(())
    };
    tokio::select! {
        r = work => r,
        _ = cancelled.notified() => Err("CANCELLED".into()),
    }
}
