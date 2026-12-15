//! Cancellation for in-flight model calls. The UI gives each call a request id; `llm_cancel`
//! wakes the task waiting on it, which then drops the HTTP stream or kills the CLI process.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use tokio::sync::Notify;

fn registry() -> &'static Mutex<HashMap<String, Arc<Notify>>> {
    static R: OnceLock<Mutex<HashMap<String, Arc<Notify>>>> = OnceLock::new();
    R.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Registers a request id. The guard removes it again when the call ends.
pub struct Guard(String);

impl Drop for Guard {
    fn drop(&mut self) {
        if let Ok(mut r) = registry().lock() {
            r.remove(&self.0);
        }
    }
}

pub fn register(id: &str) -> (Arc<Notify>, Guard) {
    let n = Arc::new(Notify::new());
    if let Ok(mut r) = registry().lock() {
        r.insert(id.to_string(), n.clone());
    }
    (n, Guard(id.to_string()))
}

#[tauri::command]
pub fn llm_cancel(request_id: String) {
    if let Ok(r) = registry().lock()
        && let Some(n) = r.get(&request_id) {
            // notify_one keeps a permit, so a cancel that races ahead of the wait still lands.
            n.notify_one();
        }
}
