//! Runs AI command-line tools the user installed and signed in to themselves, so their
//! existing subscriptions can power a MAGI unit (same idea as T3 Code driving Codex).
//! The binaries run unmodified, in an empty temp folder, read-only where the CLI supports it.
//! MAGI never reads or stores their credentials.

use serde::Serialize;
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::cancel;

#[derive(Serialize)]
pub struct CliInfo {
    id: &'static str,
    label: &'static str,
    found: bool,
    path: Option<String>,
}

const CLIS: [(&str, &str, &str); 3] = [
    ("codex", "codex", "OpenAI Codex CLI (ChatGPT plan)"),
    ("claude", "claude", "Claude Code (Claude plan)"),
    ("gemini", "gemini", "Gemini CLI (Google account)"),
];

fn locate(bin: &str) -> Option<std::path::PathBuf> {
    if let Ok(p) = which::which(bin) {
        return Some(p);
    }
    // GUI apps on macOS/Linux don't inherit the shell PATH; try common install folders.
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"))?;
    let home = std::path::PathBuf::from(home);
    let mut dirs = vec![
        home.join(".local/bin"),
        home.join(".npm-global/bin"),
        home.join(".bun/bin"),
        home.join(".volta/bin"),
        home.join("AppData/Roaming/npm"),
        home.join(".claude/local"),
        "/opt/homebrew/bin".into(),
        "/usr/local/bin".into(),
    ];
    if let Ok(appdata) = std::env::var("APPDATA") {
        dirs.push(std::path::PathBuf::from(appdata).join("npm"));
    }
    let path = std::env::join_paths(dirs).ok()?;
    which::which_in(bin, Some(path), &home).ok()
}

#[tauri::command]
pub fn cli_detect() -> Vec<CliInfo> {
    CLIS.iter()
        .map(|(id, bin, label)| {
            let p = locate(bin);
            CliInfo { id, label, found: p.is_some(), path: p.map(|p| p.display().to_string()) }
        })
        .collect()
}

#[derive(Serialize)]
pub struct CliResult {
    text: String,
    stderr: String,
    code: i32,
}

/// Models the installed CLI reports itself, where it can (Gemini CLI 0.67+: `gemini models -o json`).
/// Empty when the CLI can't list them; the UI then shows its built-in list.
#[tauri::command]
pub async fn cli_models(id: String) -> Vec<String> {
    if id != "gemini" {
        return vec![];
    }
    let Some(exe) = locate("gemini") else { return vec![] };
    let mut cmd = Command::new(exe);
    cmd.args(["models", "-o", "json"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    let Ok(Ok(out)) = tokio::time::timeout(Duration::from_secs(20), cmd.output()).await else { return vec![] };
    let text = String::from_utf8_lossy(&out.stdout);
    let start = text.find('[').unwrap_or(0);
    let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(&text[start..]) else { return vec![] };
    items
        .iter()
        .filter_map(|m| m.get("modelId").or_else(|| m.get("id")).and_then(|v| v.as_str()).map(|s| s.trim_start_matches("models/").to_string()))
        .filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-._:/".contains(c)))
        .collect()
}

#[tauri::command]
pub async fn cli_run(
    app: tauri::AppHandle,
    id: String,
    prompt: String,
    model: Option<String>,
    request_id: Option<String>,
) -> Result<CliResult, String> {
    let (cancelled, _guard) = cancel::register(request_id.as_deref().unwrap_or(""));
    let (_, bin, _) = CLIS.iter().find(|(i, _, _)| *i == id).ok_or("unknown CLI")?;
    crate::policy::check(&app, &format!("{id}-cli"), None)?;
    let exe = locate(bin).ok_or_else(|| format!("{bin} not found on this computer"))?;
    let work = std::env::temp_dir().join(format!("magi-{}-{}", id, std::process::id()));
    std::fs::create_dir_all(&work).map_err(|e| e.to_string())?;
    let out_file = work.join(format!("last-{}.txt", rand_suffix()));
    let model = model.filter(|m| !m.trim().is_empty() && m.chars().all(|c| c.is_ascii_alphanumeric() || "-._:/".contains(c)));

    let mut cmd = Command::new(&exe);
    cmd.current_dir(&work);
    match id.as_str() {
        "codex" => {
            cmd.args(["exec", "--skip-git-repo-check", "--ephemeral", "-o"]);
            cmd.arg(&out_file);
            if let Some(m) = &model {
                cmd.args(["-m", m]);
            }
            cmd.arg("-");
        }
        "claude" => {
            cmd.args(["-p", "--output-format", "json", "--permission-mode", "dontAsk"]);
            if let Some(m) = &model {
                cmd.args(["--model", m]);
            }
        }
        "gemini" => {
            cmd.args(["-p", "Follow the instructions given above.", "--output-format", "json"]);
            if let Some(m) = &model {
                cmd.args(["-m", m]);
            }
        }
        _ => unreachable!(),
    }
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(windows)]
    {
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flashing
    }

    let mut child = cmd.spawn().map_err(|e| format!("could not start {bin}: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(prompt.as_bytes()).await.map_err(|e| e.to_string())?;
        drop(stdin);
    }
    // kill_on_drop: a cancel or timeout drops the child, which ends the process.
    let out = tokio::select! {
        r = tokio::time::timeout(Duration::from_secs(900), child.wait_with_output()) => r
            .map_err(|_| format!("{bin} timed out after 15 minutes"))?
            .map_err(|e| e.to_string())?,
        _ = cancelled.notified() => return Err("CANCELLED".into()),
    };

    let stdout = String::from_utf8_lossy(&out.stdout).to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).chars().rev().take(2000).collect::<String>().chars().rev().collect();
    let text = match id.as_str() {
        "codex" => std::fs::read_to_string(&out_file).unwrap_or(stdout),
        "claude" => json_field(&stdout, "result").unwrap_or(stdout),
        "gemini" => json_field(&stdout, "response").unwrap_or(stdout),
        _ => stdout,
    };
    let _ = std::fs::remove_file(&out_file);
    Ok(CliResult { text, stderr, code: out.status.code().unwrap_or(-1) })
}

fn json_field(s: &str, field: &str) -> Option<String> {
    let start = s.find('{')?;
    let v: serde_json::Value = serde_json::from_str(s[start..].trim()).ok()?;
    v.get(field)?.as_str().map(|x| x.to_string())
}

fn rand_suffix() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    format!("{:x}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos())
}
