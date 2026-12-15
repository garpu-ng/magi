//! Organisation policy: a JSON file an IT department deploys to control what MAGI may do.
//!
//! Looked up in this order (the first file found wins):
//! 1. machine-wide, writable only by administrators:
//!    Windows `%ProgramData%\MAGI\policy.json`, macOS `/Library/Application Support/MAGI/policy.json`,
//!    Linux `/etc/magi/policy.json`
//! 2. the app's config folder (`policy.json`), for single users and testing.
//!
//! The web UI applies the whole policy (rules, councils, API, retention). This side enforces the
//! parts that matter for data leaving the machine, so they hold even if the UI is bypassed:
//! which providers and hosts a model call may go to. A policy file that exists but can't be read
//! blocks every model call (fail closed), so a broken deployment is noticed at once.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Deserialize, Default, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Policy {
    /// Allowed provider preset ids (anthropic, openai, ollama, claude-cli, ...). None = any.
    pub providers: Option<Vec<String>>,
    /// Allowed API hosts ("api.anthropic.com", "*.openai.azure.com", "localhost"). None = any.
    pub hosts: Option<Vec<String>>,
}

#[derive(Serialize)]
pub struct PolicyInfo {
    /// Where the policy came from; None = no policy.
    source: Option<String>,
    /// The raw policy for the UI to apply (it validates the rest itself).
    policy: Option<serde_json::Value>,
    /// Set if the file exists but is unreadable or invalid: everything is blocked.
    error: Option<String>,
}

fn system_path() -> PathBuf {
    #[cfg(windows)]
    {
        let base = std::env::var_os("ProgramData").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\ProgramData"));
        base.join("MAGI").join("policy.json")
    }
    #[cfg(target_os = "macos")]
    {
        PathBuf::from("/Library/Application Support/MAGI/policy.json")
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        PathBuf::from("/etc/magi/policy.json")
    }
}

fn candidates(app: &AppHandle) -> Vec<PathBuf> {
    let mut v = vec![system_path()];
    if let Ok(dir) = app.path().app_config_dir() {
        v.push(dir.join("policy.json"));
    }
    v
}

/// A policy file read from disk: the raw JSON (for the UI) and the parts enforced here.
type Loaded = (serde_json::Value, Policy);

/// Ok(None) = no policy file; Err = a file exists but is broken.
fn read(path: &Path) -> Result<Option<Loaded>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let text = std::fs::read_to_string(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    let raw: serde_json::Value = serde_json::from_str(&text).map_err(|e| format!("{} is not valid JSON: {e}", path.display()))?;
    if !raw.is_object() {
        return Err(format!("{} must hold a JSON object", path.display()));
    }
    let p: Policy = serde_json::from_value(raw.clone()).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(Some((raw, p)))
}

fn active(app: &AppHandle) -> (Option<PathBuf>, Result<Option<Loaded>, String>) {
    for path in candidates(app) {
        match read(&path) {
            Ok(None) => continue,
            other => return (Some(path), other),
        }
    }
    (None, Ok(None))
}

#[tauri::command]
pub fn policy_get(app: AppHandle) -> PolicyInfo {
    let (path, res) = active(&app);
    let source = path.map(|p| p.display().to_string());
    match res {
        Ok(Some((raw, _))) => PolicyInfo { source, policy: Some(raw), error: None },
        Ok(None) => PolicyInfo { source: None, policy: None, error: None },
        Err(e) => PolicyInfo { source, policy: None, error: Some(e) },
    }
}

pub fn host_matches(pattern: &str, host: &str) -> bool {
    let pattern = pattern.trim().to_ascii_lowercase();
    let host = host.to_ascii_lowercase();
    match pattern.strip_prefix("*.") {
        Some(suffix) => host.ends_with(&format!(".{suffix}")),
        None => host == pattern,
    }
}

/// Is a call to this provider and base URL allowed? `base_url` is None for CLI tools.
pub fn allowed(p: &Policy, provider: &str, base_url: Option<&str>) -> Result<(), String> {
    if let Some(list) = &p.providers
        && !list.iter().any(|x| x == provider)
    {
        return Err(format!("blocked by your organisation's policy: provider \"{provider}\" is not allowed"));
    }
    if let (Some(hosts), Some(url)) = (&p.hosts, base_url) {
        let host = reqwest::Url::parse(url)
            .ok()
            .and_then(|u| u.host_str().map(|h| h.trim_matches(['[', ']']).to_string()))
            .ok_or_else(|| format!("blocked by policy: cannot read the host of {url}"))?;
        if !hosts.iter().any(|h| host_matches(h, &host)) {
            return Err(format!("blocked by your organisation's policy: host \"{host}\" is not allowed"));
        }
    }
    Ok(())
}

/// Enforce the active policy for one model call.
pub fn check(app: &AppHandle, provider: &str, base_url: Option<&str>) -> Result<(), String> {
    match active(app).1 {
        Ok(None) => Ok(()),
        Ok(Some((_, p))) => allowed(&p, provider, base_url),
        Err(e) => Err(format!("blocked: the organisation policy file is broken ({e})")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pol(json: &str) -> Policy {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn no_lists_allow_everything() {
        assert!(allowed(&pol("{}"), "openai", Some("https://api.openai.com/v1")).is_ok());
    }

    #[test]
    fn provider_list_is_enforced() {
        let p = pol(r#"{"providers":["anthropic","claude-cli"]}"#);
        assert!(allowed(&p, "anthropic", Some("https://api.anthropic.com/v1")).is_ok());
        assert!(allowed(&p, "claude-cli", None).is_ok());
        let e = allowed(&p, "openai", Some("https://api.openai.com/v1")).unwrap_err();
        assert!(e.contains("\"openai\""), "{e}");
    }

    #[test]
    fn host_list_catches_custom_urls() {
        let p = pol(r#"{"hosts":["api.anthropic.com","*.openai.azure.com","localhost"]}"#);
        assert!(allowed(&p, "custom", Some("https://acme.openai.azure.com/openai/v1")).is_ok());
        assert!(allowed(&p, "ollama", Some("http://localhost:11434/v1")).is_ok());
        assert!(allowed(&p, "custom", Some("https://openai.azure.com.evil.io/v1")).is_err());
        assert!(allowed(&p, "custom", Some("https://evil.io/?x=api.anthropic.com")).is_err());
        assert!(allowed(&p, "custom", Some("not a url")).is_err());
        assert!(allowed(&p, "codex-cli", None).is_ok(), "CLIs are governed by the provider list");
    }

    #[test]
    fn broken_file_is_an_error() {
        let dir = std::env::temp_dir().join(format!("magi-policy-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("policy.json");
        std::fs::write(&f, "{ nope").unwrap();
        assert!(read(&f).is_err());
        std::fs::write(&f, "[1]").unwrap();
        assert!(read(&f).is_err());
        std::fs::write(&f, r#"{"name":"ACME","providers":["ollama"]}"#).unwrap();
        let (_, p) = read(&f).unwrap().unwrap();
        assert_eq!(p.providers.unwrap(), vec!["ollama"]);
        assert!(read(&dir.join("missing.json")).unwrap().is_none());
        let _ = std::fs::remove_dir_all(dir);
    }
}
