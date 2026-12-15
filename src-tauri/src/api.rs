//! Local MAGI API: an OpenAI-compatible HTTP endpoint on 127.0.0.1, so other tools
//! (scripts, IDE plugins, agents) can ask the council a question.
//!
//! The server only does transport and security: it binds to loopback, checks the Host header
//! (against DNS rebinding) and a bearer token, caps the body size, and hands each request to the
//! web UI, which runs the deliberation with the user's linked units and answers through
//! `api_head` / `api_chunk` / `api_end`. If the client goes away, the UI gets `magi-api-cancel`.

use serde::Serialize;
use std::collections::HashMap;
use std::io::Read;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const MAX_BODY: u64 = 8 * 1024 * 1024;
/// How long the UI may take to start answering (it answers at once, even for long runs).
const HEAD_TIMEOUT: Duration = Duration::from_secs(30);
/// Longest silence between two chunks of a streamed answer (the UI sends keep-alives).
const CHUNK_TIMEOUT: Duration = Duration::from_secs(900);

#[derive(Debug)]
pub enum Part {
    Head { status: u16, content_type: String },
    Chunk(Vec<u8>),
    End,
}

#[derive(Clone, Serialize, Debug)]
pub struct ApiRequest {
    pub id: u64,
    pub method: String,
    pub path: String,
    pub body: String,
}

type Pending = Mutex<HashMap<u64, Sender<Part>>>;

fn pending() -> &'static Pending {
    static P: OnceLock<Pending> = OnceLock::new();
    P.get_or_init(|| Mutex::new(HashMap::new()))
}

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

pub struct Server {
    port: u16,
    stop: Arc<AtomicBool>,
    handle: Option<thread::JoinHandle<()>>,
}

impl Server {
    /// Bind 127.0.0.1:port and serve until stopped. `deliver` hands a request to the UI;
    /// `cancelled` tells it a client went away.
    pub fn start(
        port: u16,
        token: String,
        deliver: Arc<dyn Fn(ApiRequest) + Send + Sync>,
        cancelled: Arc<dyn Fn(u64) + Send + Sync>,
    ) -> Result<Server, String> {
        if token.len() < 16 {
            return Err("API token too short".into());
        }
        // A just-stopped server can hold the port for a moment while its accept thread winds down.
        let mut tries = 0;
        let server = loop {
            match tiny_http::Server::http(("127.0.0.1", port)) {
                Ok(s) => break s,
                Err(_) if tries < 20 && port != 0 => {
                    tries += 1;
                    thread::sleep(Duration::from_millis(100));
                }
                Err(e) => return Err(format!("cannot listen on 127.0.0.1:{port}: {e}")),
            }
        };
        let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(port);
        let stop = Arc::new(AtomicBool::new(false));
        let stop2 = stop.clone();
        let server = Arc::new(server);
        let handle = thread::spawn(move || {
            while !stop2.load(Ordering::Relaxed) {
                match server.recv_timeout(Duration::from_millis(300)) {
                    Ok(Some(req)) => {
                        let token = token.clone();
                        let deliver = deliver.clone();
                        let cancelled = cancelled.clone();
                        thread::spawn(move || handle_request(req, port, &token, &*deliver, &*cancelled));
                    }
                    Ok(None) => {}
                    Err(_) => break,
                }
            }
        });
        Ok(Server { port, stop, handle: Some(handle) })
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn stop(mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(h) = self.handle.take() {
            let _ = h.join();
        }
        // tiny_http's accept thread sits in accept() until a connection arrives; poke it so it
        // sees the shutdown and releases the port.
        let _ = std::net::TcpStream::connect_timeout(&std::net::SocketAddr::from(([127, 0, 0, 1], self.port)), Duration::from_millis(200));
    }
}

fn header<'a>(req: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    req.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

/// Constant-time comparison, so the token can't be guessed byte by byte from timing.
fn same(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn json_response(status: u16, msg: &str, kind: &str) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    let body = serde_json::json!({ "error": { "message": msg, "type": kind } }).to_string();
    tiny_http::Response::from_string(body)
        .with_status_code(status)
        .with_header(tiny_http::Header::from_bytes("Content-Type", "application/json").unwrap())
}

fn host_ok(host: Option<&str>, port: u16) -> bool {
    let Some(h) = host else { return false };
    let h = h.trim().to_ascii_lowercase();
    ["127.0.0.1", "localhost", "[::1]"]
        .iter()
        .any(|name| h == *name || h == format!("{name}:{port}"))
}

fn handle_request(mut req: tiny_http::Request, port: u16, token: &str, deliver: &(dyn Fn(ApiRequest) + Send + Sync), cancelled: &(dyn Fn(u64) + Send + Sync)) {
    if !host_ok(header(&req, "Host"), port) {
        let _ = req.respond(json_response(403, "bad Host header", "forbidden"));
        return;
    }
    // Browsers send an Origin; the API is for local tools, not web pages.
    if header(&req, "Origin").is_some() {
        let _ = req.respond(json_response(403, "browser requests are not allowed", "forbidden"));
        return;
    }
    let path = req.url().split('?').next().unwrap_or("/").to_string();
    if path == "/health" || path == "/v1/health" {
        let _ = req.respond(tiny_http::Response::from_string("{\"ok\":true}").with_header(tiny_http::Header::from_bytes("Content-Type", "application/json").unwrap()));
        return;
    }
    let auth = header(&req, "Authorization").unwrap_or("");
    let given = auth.strip_prefix("Bearer ").or_else(|| auth.strip_prefix("bearer ")).unwrap_or("").trim();
    if !same(given.as_bytes(), token.as_bytes()) {
        let _ = req.respond(json_response(401, "missing or wrong API token (see MAGI settings)", "invalid_api_key"));
        return;
    }
    if req.body_length().unwrap_or(0) as u64 > MAX_BODY {
        let _ = req.respond(json_response(413, "request body over 8 MB", "invalid_request_error"));
        return;
    }
    let mut body = String::new();
    if req.as_reader().take(MAX_BODY + 1).read_to_string(&mut body).is_err() || body.len() as u64 > MAX_BODY {
        let _ = req.respond(json_response(400, "body must be UTF-8 text up to 8 MB", "invalid_request_error"));
        return;
    }

    let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = mpsc::channel();
    pending().lock().unwrap().insert(id, tx);
    deliver(ApiRequest { id, method: req.method().as_str().to_string(), path, body });

    let head = rx.recv_timeout(HEAD_TIMEOUT);
    let (status, content_type) = match head {
        Ok(Part::Head { status, content_type }) => (status, content_type),
        _ => {
            pending().lock().unwrap().remove(&id);
            cancelled(id);
            let _ = req.respond(json_response(503, "MAGI window did not answer (is the app open?)", "unavailable"));
            return;
        }
    };
    let reader = PartReader { rx, buf: Vec::new(), pos: 0, done: false };
    let resp = tiny_http::Response::new(
        tiny_http::StatusCode(status),
        vec![
            tiny_http::Header::from_bytes("Content-Type", content_type.as_bytes()).unwrap(),
            tiny_http::Header::from_bytes("Cache-Control", "no-cache").unwrap(),
        ],
        reader,
        None, // chunked: the length isn't known until the council is done
        None,
    );
    let ok = req.respond(resp).is_ok();
    let still_open = pending().lock().unwrap().remove(&id).is_some();
    if !ok || still_open {
        cancelled(id);
    }
}

/// Feeds the response body from the UI's chunks; ends on End, a timeout or a dropped sender.
struct PartReader {
    rx: Receiver<Part>,
    buf: Vec<u8>,
    pos: usize,
    done: bool,
}

impl Read for PartReader {
    fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
        while self.pos >= self.buf.len() {
            if self.done {
                return Ok(0);
            }
            match self.rx.recv_timeout(CHUNK_TIMEOUT) {
                Ok(Part::Chunk(b)) => {
                    self.buf = b;
                    self.pos = 0;
                }
                Ok(Part::End) | Err(RecvTimeoutError::Disconnected) => self.done = true,
                Ok(Part::Head { .. }) => {}
                Err(RecvTimeoutError::Timeout) => self.done = true,
            }
        }
        let n = out.len().min(self.buf.len() - self.pos);
        out[..n].copy_from_slice(&self.buf[self.pos..self.pos + n]);
        self.pos += n;
        Ok(n)
    }
}

fn send(id: u64, part: Part) -> Result<(), String> {
    let end = matches!(part, Part::End);
    let mut map = pending().lock().unwrap();
    let tx = map.get(&id).ok_or("request is gone (client disconnected or timed out)")?;
    let res = tx.send(part).map_err(|_| "request is gone".to_string());
    if end || res.is_err() {
        map.remove(&id);
    }
    res
}

/* ---------------- Tauri commands ---------------- */

fn slot() -> &'static Mutex<Option<Server>> {
    static S: OnceLock<Mutex<Option<Server>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

#[derive(Serialize)]
pub struct ApiStatus {
    running: bool,
    port: Option<u16>,
}

#[tauri::command]
pub fn api_start(app: AppHandle, port: u16, token: String) -> Result<ApiStatus, String> {
    let mut s = slot().lock().unwrap();
    if let Some(old) = s.take() {
        old.stop();
    }
    let a1 = app.clone();
    let deliver = Arc::new(move |r: ApiRequest| {
        let _ = a1.emit("magi-api-request", r);
    });
    let cancelled = Arc::new(move |id: u64| {
        let _ = app.emit("magi-api-cancel", id);
    });
    let server = Server::start(port, token, deliver, cancelled)?;
    let port = server.port();
    *s = Some(server);
    Ok(ApiStatus { running: true, port: Some(port) })
}

#[tauri::command]
pub fn api_stop() {
    if let Some(old) = slot().lock().unwrap().take() {
        old.stop();
    }
}

#[tauri::command]
pub fn api_status() -> ApiStatus {
    let s = slot().lock().unwrap();
    ApiStatus { running: s.is_some(), port: s.as_ref().map(|x| x.port()) }
}

#[tauri::command]
pub fn api_head(id: u64, status: u16, content_type: String) -> Result<(), String> {
    send(id, Part::Head { status, content_type })
}

#[tauri::command]
pub fn api_chunk(id: u64, data: String) -> Result<(), String> {
    send(id, Part::Chunk(data.into_bytes()))
}

#[tauri::command]
pub fn api_end(id: u64) -> Result<(), String> {
    send(id, Part::End)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufReader, Write};
    use std::net::TcpStream;

    const TOKEN: &str = "test-token-0123456789abcdef";

    fn raw(port: u16, req: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
        s.write_all(req.as_bytes()).unwrap();
        let mut out = String::new();
        let _ = BufReader::new(s).read_to_string(&mut out);
        out
    }

    fn post(port: u16, token: &str, host: &str, body: &str) -> String {
        raw(
            port,
            &format!(
                "POST /v1/chat/completions HTTP/1.1\r\nHost: {host}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            ),
        )
    }

    fn start() -> Server {
        // A fake UI: echoes the body back in two chunks.
        let deliver = Arc::new(|r: ApiRequest| {
            thread::spawn(move || {
                send(r.id, Part::Head { status: 200, content_type: "text/plain".into() }).unwrap();
                send(r.id, Part::Chunk(format!("{} {} ", r.method, r.path).into_bytes())).unwrap();
                send(r.id, Part::Chunk(r.body.into_bytes())).unwrap();
                send(r.id, Part::End).unwrap();
            });
        });
        Server::start(0, TOKEN.into(), deliver, Arc::new(|_| {})).unwrap()
    }

    #[test]
    fn answers_through_the_ui_with_a_valid_token() {
        let s = start();
        let p = s.port();
        let out = post(p, TOKEN, &format!("127.0.0.1:{p}"), "{\"q\":1}");
        assert!(out.starts_with("HTTP/1.1 200"), "{out}");
        assert!(out.contains("POST /v1/chat/completions "), "{out}");
        assert!(out.contains("{\"q\":1}"), "{out}");
        s.stop();
    }

    #[test]
    fn rejects_wrong_token_bad_host_and_browsers() {
        let s = start();
        let p = s.port();
        assert!(post(p, "nope", &format!("localhost:{p}"), "{}").starts_with("HTTP/1.1 401"));
        assert!(post(p, TOKEN, "evil.example:80", "{}").starts_with("HTTP/1.1 403"));
        let with_origin = raw(
            p,
            &format!("GET /v1/models HTTP/1.1\r\nHost: localhost:{p}\r\nOrigin: https://evil.example\r\nAuthorization: Bearer {TOKEN}\r\nConnection: close\r\n\r\n"),
        );
        assert!(with_origin.starts_with("HTTP/1.1 403"), "{with_origin}");
        let health = raw(p, &format!("GET /health HTTP/1.1\r\nHost: localhost:{p}\r\nConnection: close\r\n\r\n"));
        assert!(health.contains("{\"ok\":true}"));
        s.stop();
    }

    #[test]
    fn times_out_when_ui_is_silent() {
        // Not run with the full 30 s timeout: just check that a missing head is a 503 via a dropped sender.
        let deliver = Arc::new(|r: ApiRequest| {
            pending().lock().unwrap().remove(&r.id);
        });
        let s = Server::start(0, TOKEN.into(), deliver, Arc::new(|_| {})).unwrap();
        let p = s.port();
        let out = post(p, TOKEN, &format!("localhost:{p}"), "{}");
        assert!(out.starts_with("HTTP/1.1 503"), "{out}");
        s.stop();
    }
}
#[cfg(test)]
mod restart_tests {
    use super::*;
    #[test]
    fn restarts_on_the_same_port() {
        let noop = Arc::new(|_r: ApiRequest| {});
        let a = Server::start(0, "x".repeat(20), noop.clone(), Arc::new(|_| {})).unwrap();
        let port = a.port();
        a.stop();
        let b = Server::start(port, "x".repeat(20), noop, Arc::new(|_| {}));
        assert!(b.is_ok(), "{:?}", b.err());
        b.unwrap().stop();
    }
}
