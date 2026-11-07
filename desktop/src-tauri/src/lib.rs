use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{Emitter, Manager};
use tauri_plugin_deep_link::DeepLinkExt;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

// ---------------------------------------------------------------------------
// Backend Lifecycle Supervisor — manages embedded Node.js backend on Desktop
// ---------------------------------------------------------------------------

#[cfg(desktop)]
pub struct BackendSupervisor {
    pub child: Mutex<Option<Child>>,
    pub port: Mutex<u16>,
    pub is_ready: Mutex<bool>,
    pub error_msg: Mutex<Option<String>>,
}

#[cfg(desktop)]
impl Drop for BackendSupervisor {
    fn drop(&mut self) {
        if let Ok(mut lock) = self.child.lock() {
            if let Some(mut child) = lock.take() {
                log::info!("[Backend] Dropping supervisor. Terminating backend child process (PID: {})...", child.id());
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

/// Actively sends an HTTP GET request to verify the backend health endpoint
#[cfg(desktop)]
fn verify_http_health(port: u16, timeout: Duration) -> bool {
    use std::io::{Read, Write};
    let addr_str = format!("127.0.0.1:{}", port);
    let Ok(addr) = addr_str.parse() else { return false };
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, timeout) else { return false };
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));

    let request = format!(
        "GET /api/v1/health HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\nUser-Agent: AURA-Desktop-Supervisor\r\n\r\n",
        port
    );
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }

    let mut buf = [0u8; 4096];
    if let Ok(n) = stream.read(&mut buf) {
        let resp = String::from_utf8_lossy(&buf[..n]);
        return resp.contains("200 OK") && (resp.contains("\"status\":\"ok\"") || resp.contains("\"status\": \"ok\""));
    }
    false
}

/// Checks if a local port is available to bind
#[cfg(desktop)]
fn is_port_bindable(port: u16) -> bool {
    use std::net::TcpListener;
    TcpListener::bind(("127.0.0.1", port)).is_ok()
}

/// Spawns the embedded AURA backend server with health verification and conflict handling
#[cfg(desktop)]
fn start_backend_if_needed(app: &tauri::App, sup: &Arc<BackendSupervisor>) -> Option<Child> {
    // 1. Check if an active AURA backend is already running on standard port 4000
    if verify_http_health(4000, Duration::from_millis(400)) {
        log::info!("[Backend] Verified active AURA backend on http://127.0.0.1:4000. Reusing service.");
        if let Ok(mut port_lock) = sup.port.lock() {
            *port_lock = 4000;
        }
        if let Ok(mut ready_lock) = sup.is_ready.lock() {
            *ready_lock = true;
        }
        return None;
    }

    // 2. Select port: if 4000 is free, use 4000; otherwise resolve next free port (4001..=4010)
    let chosen_port = if is_port_bindable(4000) {
        4000
    } else {
        let mut alt_port = 4001;
        while alt_port <= 4010 && !is_port_bindable(alt_port) {
            alt_port += 1;
        }
        if alt_port > 4010 {
            let err = "All ports 4000-4010 are unavailable. Could not bind local backend.".to_string();
            log::error!("[Backend] {}", err);
            if let Ok(mut err_lock) = sup.error_msg.lock() {
                *err_lock = Some(err);
            }
            return None;
        }
        log::warn!("[Backend] Port 4000 occupied by foreign process. Binding AURA backend to port {}.", alt_port);
        alt_port
    };

    if let Ok(mut port_lock) = sup.port.lock() {
        *port_lock = chosen_port;
    }

    log::info!("[Backend] Initializing embedded backend process on port {}...", chosen_port);

    let resource_dir = app.path().resource_dir().unwrap_or_default();
    let current_exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()))
        .unwrap_or_default();

    // 3. Locate Node.js executable
    let node_candidates = [
        resource_dir.join("resources").join("node").join("node.exe"),
        resource_dir.join("node").join("node.exe"),
        resource_dir.join("node.exe"),
        current_exe_dir.join("node.exe"),
        PathBuf::from("C:\\Program Files\\nodejs\\node.exe"),
        PathBuf::from("node.exe"),
        PathBuf::from("node"),
    ];

    let mut node_bin: Option<PathBuf> = None;
    for cand in &node_candidates {
        if cand.exists() {
            node_bin = Some(cand.clone());
            break;
        }
    }
    let node_path = node_bin.unwrap_or_else(|| PathBuf::from("node"));

    // 4. Locate server.js
    let server_candidates = [
        resource_dir.join("resources").join("backend").join("dist").join("server.js"),
        resource_dir.join("backend").join("dist").join("server.js"),
        current_exe_dir.join("backend").join("dist").join("server.js"),
        current_exe_dir.join("../../../backend/dist/server.js"),
        current_exe_dir.join("../../backend/dist/server.js"),
        PathBuf::from("backend/dist/server.js"),
        PathBuf::from("../backend/dist/server.js"),
    ];

    let mut server_js: Option<PathBuf> = None;
    for cand in &server_candidates {
        if cand.exists() {
            server_js = Some(cand.clone());
            break;
        }
    }

    let server_path = match server_js {
        Some(p) => p,
        None => {
            let err = "Could not locate backend/dist/server.js in standard bundle paths.".to_string();
            log::warn!("[Backend] {}", err);
            if let Ok(mut err_lock) = sup.error_msg.lock() {
                *err_lock = Some(err);
            }
            return None;
        }
    };

    // Determine working directory (backend folder containing package.json and node_modules)
    let working_dir = server_path
        .parent()
        .and_then(|p| p.parent())
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));

    // 5. Persistent SQLite database path in AppData
    let app_data = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("AURA"));
    let _ = std::fs::create_dir_all(&app_data);
    let target_db = app_data.join("dev.db");

    // Copy template dev.db on first boot if not present
    if !target_db.exists() {
        let template_candidates = [
            working_dir.join("prisma").join("dev.db"),
            resource_dir.join("backend").join("prisma").join("dev.db"),
            resource_dir.join("resources").join("backend").join("prisma").join("dev.db"),
            PathBuf::from("backend/prisma/dev.db"),
        ];
        for tpl in &template_candidates {
            if tpl.exists() {
                if let Ok(_) = std::fs::copy(tpl, &target_db) {
                    log::info!("[Backend] Initialized persistent user database at {:?}", target_db);
                    break;
                }
            }
        }
    }

    let mut cmd = Command::new(&node_path);
    cmd.arg(&server_path);
    cmd.current_dir(&working_dir);
    cmd.env("PORT", chosen_port.to_string());
    cmd.env("NODE_ENV", "production");
    cmd.env("DATABASE_URL", format!("file:{}", target_db.to_string_lossy()));

    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    match cmd.spawn() {
        Ok(child) => {
            log::info!("[Backend] Spawned backend process (PID: {}). Awaiting health readiness on port {}...", child.id(), chosen_port);

            let sup_health = sup.clone();
            let child_id = child.id();
            std::thread::spawn(move || {
                for _ in 0..30 {
                    std::thread::sleep(Duration::from_millis(400));
                    if verify_http_health(chosen_port, Duration::from_millis(300)) {
                        log::info!("[Backend] Embedded backend is online and health verified on http://127.0.0.1:{}/api/v1/health", chosen_port);
                        if let Ok(mut ready_lock) = sup_health.is_ready.lock() {
                            *ready_lock = true;
                        }
                        return;
                    }
                }
                let err = format!("Backend process spawned (PID: {}) but failed to return 200 OK on /api/v1/health within timeout.", child_id);
                log::error!("[Backend] {}", err);
                if let Ok(mut err_lock) = sup_health.error_msg.lock() {
                    *err_lock = Some(err);
                }
            });

            Some(child)
        }
        Err(err) => {
            let err_msg = format!("Failed to spawn backend process: {}", err);
            log::error!("[Backend] {}", err_msg);
            if let Ok(mut err_lock) = sup.error_msg.lock() {
                *err_lock = Some(err_msg);
            }
            None
        }
    }
}

// ---------------------------------------------------------------------------
// Tauri Commands — called from the React frontend via invoke()
// ---------------------------------------------------------------------------

/// Update OS-level media metadata (System Media Transport Controls on Windows,
/// MPRIS on Linux, Now Playing widget on macOS).
/// The frontend calls this via: invoke('update_media_metadata', { ... })
#[tauri::command]
fn update_media_metadata(
    title: String,
    artist: String,
    album: String,
    artwork: String,
    is_playing: bool,
    position_sec: u32,
    duration_sec: u32,
) {
    log::debug!(
        "Media metadata: {} - {} ({}) playing={} pos={}s/{}s",
        artist, title, album, is_playing, position_sec, duration_sec
    );

    #[cfg(target_os = "windows")]
    windows_smtc::update(
        &title, &artist, &album, &artwork, is_playing, position_sec, duration_sec,
    );
}

/// Get the AURA app version from Cargo.toml
#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// Open the AURA downloads directory in the system file manager
#[tauri::command]
fn open_downloads_folder(app: tauri::AppHandle) -> Result<(), String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let downloads = data_dir.join("downloads");
    std::fs::create_dir_all(&downloads).ok();

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(downloads)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(downloads)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(downloads)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Returns the absolute path to the app's managed downloads directory
#[tauri::command]
fn get_app_downloads_dir(app: tauri::AppHandle) -> Result<String, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    let downloads = data_dir.join("downloads");
    std::fs::create_dir_all(&downloads).map_err(|e| e.to_string())?;
    Ok(downloads.to_string_lossy().to_string())
}

/// Atomically write binary data to a file path
#[tauri::command]
fn save_download_file(path: String, data: Vec<u8>) -> Result<(), String> {
    let target_path = PathBuf::from(&path);
    if let Some(parent) = target_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {}", e))?;
    }
    let temp_path = target_path.with_extension(format!("part.{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis()));
    std::fs::write(&temp_path, &data).map_err(|e| format!("Failed to write data: {}", e))?;
    
    // On Windows, rename fails if target already exists; remove existing first
    if target_path.exists() {
        let _ = std::fs::remove_file(&target_path);
    }

    if let Err(e) = std::fs::rename(&temp_path, &target_path) {
        // Fallback for cross-device or Windows locked moves
        if let Err(copy_err) = std::fs::copy(&temp_path, &target_path) {
            let _ = std::fs::remove_file(&temp_path);
            return Err(format!("Failed to move temp file to target: {} / {}", e, copy_err));
        }
        let _ = std::fs::remove_file(&temp_path);
    }
    Ok(())
}

fn decode_base64(s: &str) -> Result<Vec<u8>, String> {
    const TABLE: [i8; 256] = {
        let mut t = [-1i8; 256];
        let b = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut i = 0;
        while i < 64 {
            t[b[i] as usize] = i as i8;
            i += 1;
        }
        t
    };
    let s = s.trim().as_bytes();
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let mut buf = 0u32;
    let mut bits = 0;
    for &byte in s {
        if byte == b'=' {
            break;
        }
        let val = TABLE[byte as usize];
        if val < 0 {
            if byte == b'\r' || byte == b'\n' || byte == b' ' {
                continue;
            }
            return Err("Invalid base64 character in stream".to_string());
        }
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    Ok(out)
}

/// Atomically write base64-encoded audio data to a file path
#[tauri::command]
fn save_download_file_base64(path: String, base64_data: String) -> Result<u64, String> {
    let bytes = decode_base64(&base64_data)?;
    let len = bytes.len() as u64;
    save_download_file(path, bytes)?;
    Ok(len)
}

#[derive(serde::Serialize)]
pub struct AudioVerificationResult {
    pub exists: bool,
    pub size_bytes: u64,
    pub format: String,
    pub is_playable: bool,
    pub error: Option<String>,
}

/// Inspects audio file integrity on disk (verifying it is real audio and not HTML/JSON error text)
#[tauri::command]
fn verify_audio_file(path: String) -> Result<AudioVerificationResult, String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Ok(AudioVerificationResult {
            exists: false,
            size_bytes: 0,
            format: "unknown".to_string(),
            is_playable: false,
            error: Some("File does not exist on disk".to_string()),
        });
    }

    let meta = std::fs::metadata(&p).map_err(|e| e.to_string())?;
    let size_bytes = meta.len();

    if size_bytes < 100 {
        return Ok(AudioVerificationResult {
            exists: true,
            size_bytes,
            format: "unknown".to_string(),
            is_playable: false,
            error: Some("File is empty or truncated (<100 bytes)".to_string()),
        });
    }

    // Read first 64 bytes to inspect magic signatures
    use std::io::Read;
    let mut file = std::fs::File::open(&p).map_err(|e| e.to_string())?;
    let mut header = [0u8; 64];
    let n = file.read(&mut header).unwrap_or(0);
    let slice = &header[..n];

    // Check for HTML or JSON error responses
    let header_str = String::from_utf8_lossy(slice).to_lowercase();
    if header_str.contains("<!doctype")
        || header_str.contains("<html")
        || header_str.contains("<head")
        || header_str.starts_with("{\"error")
        || header_str.starts_with("{\"message")
        || header_str.starts_with("{\"status")
    {
        return Ok(AudioVerificationResult {
            exists: true,
            size_bytes,
            format: "error_payload".to_string(),
            is_playable: false,
            error: Some("File contains an HTML or JSON error page instead of valid audio stream".to_string()),
        });
    }

    let mut format = "unknown".to_string();
    let mut is_playable = false;

    // ID3v2 tag (MP3)
    if slice.len() >= 3 && &slice[0..3] == b"ID3" {
        format = "mp3".to_string();
        is_playable = true;
    }
    // MPEG Audio Frame Sync (MP3)
    else if slice.len() >= 2 && slice[0] == 0xFF && (slice[1] & 0xE0) == 0xE0 {
        format = "mp3".to_string();
        is_playable = true;
    }
    // FLAC
    else if slice.len() >= 4 && &slice[0..4] == b"fLaC" {
        format = "flac".to_string();
        is_playable = true;
    }
    // Ogg (Vorbis / Opus)
    else if slice.len() >= 4 && &slice[0..4] == b"OggS" {
        format = "ogg".to_string();
        is_playable = true;
    }
    // WAV (RIFF ... WAVE)
    else if slice.len() >= 12 && &slice[0..4] == b"RIFF" && &slice[8..12] == b"WAVE" {
        format = "wav".to_string();
        is_playable = true;
    }
    // MP4 / M4A / AAC container ('ftyp' at byte 4..8)
    else if slice.len() >= 8 && &slice[4..8] == b"ftyp" {
        format = "m4a".to_string();
        is_playable = true;
    }
    // AAC ADTS sync 0xFF followed by 0xF0..0xF9
    else if slice.len() >= 2 && slice[0] == 0xFF && (slice[1] & 0xF6) == 0xF0 {
        format = "aac".to_string();
        is_playable = true;
    } else {
        if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
            let ext_lower = ext.to_lowercase();
            if matches!(ext_lower.as_str(), "mp3" | "m4a" | "aac" | "flac" | "wav" | "ogg" | "opus") {
                format = ext_lower;
                is_playable = size_bytes > 1024;
            }
        }
    }

    Ok(AudioVerificationResult {
        exists: true,
        size_bytes,
        format,
        is_playable,
        error: if is_playable { None } else { Some("Unrecognized audio format or corrupted stream".to_string()) },
    })
}

/// Reveals a file in the native desktop file manager
#[tauri::command]
fn reveal_in_file_manager(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err(format!("File does not exist: {}", path));
    }

    #[cfg(target_os = "windows")]
    {
        // explorer /select,"C:\path\to\file" opens Explorer and selects the target file
        let path_str = p.to_string_lossy().to_string();
        let _ = std::process::Command::new("explorer")
            .arg(format!("/select,{}", path_str))
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open")
            .arg("-R")
            .arg(&p)
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    #[cfg(target_os = "linux")]
    {
        let parent = p.parent().unwrap_or(&p);
        let _ = std::process::Command::new("xdg-open")
            .arg(parent)
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    Ok(())
}

/// Get size of a file in bytes
#[tauri::command]
fn get_file_size(path: String) -> Result<u64, String> {
    let p = PathBuf::from(path);
    let meta = std::fs::metadata(p).map_err(|e| e.to_string())?;
    Ok(meta.len())
}

/// Check if a file exists on disk
#[tauri::command]
fn check_file_exists(path: String) -> bool {
    PathBuf::from(path).exists()
}

/// Delete a file safely
#[tauri::command]
fn delete_download_file(path: String) -> Result<(), String> {
    let target_path = PathBuf::from(path);
    if target_path.exists() {
        std::fs::remove_file(target_path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

/// Safely read audio file bytes directly from Windows filesystem
#[tauri::command]
fn read_audio_file(path: String) -> Result<Vec<u8>, String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err(format!("File does not exist: {}", path));
    }
    let meta = std::fs::metadata(&p).map_err(|e| format!("Cannot read file metadata: {}", e))?;
    if !meta.is_file() {
        return Err("Selected path is a directory, not a file".to_string());
    }
    let size = meta.len();
    if size == 0 {
        return Err("The selected audio file is empty (0 bytes)".to_string());
    }
    if size > 300 * 1024 * 1024 {
        return Err(format!(
            "File size ({} MB) exceeds maximum allowed size (300 MB)",
            size / (1024 * 1024)
        ));
    }
    std::fs::read(&p).map_err(|e| format!("Failed to read file from disk: {}", e))
}

/// Safely read audio file as base64 string
#[tauri::command]
fn read_audio_file_base64(path: String) -> Result<String, String> {
    let bytes = read_audio_file(path)?;
    Ok(encode_base64(&bytes))
}

/// Query the embedded desktop backend status and active port
#[tauri::command]
fn get_desktop_backend_status(
    #[cfg(desktop)] state: tauri::State<Arc<BackendSupervisor>>,
) -> Result<serde_json::Value, String> {
    #[cfg(desktop)]
    {
        let port = *state.port.lock().unwrap_or_else(|e| e.into_inner());
        let is_ready = *state.is_ready.lock().unwrap_or_else(|e| e.into_inner());
        let error = state.error_msg.lock().unwrap_or_else(|e| e.into_inner()).clone();
        Ok(serde_json::json!({
            "is_ready": is_ready,
            "port": port,
            "api_url": format!("http://127.0.0.1:{}/api/v1", port),
            "error": error
        }))
    }
    #[cfg(not(desktop))]
    {
        Ok(serde_json::json!({
            "is_ready": false,
            "port": 0,
            "api_url": "",
            "error": "Not a desktop platform"
        }))
    }
}

// ---------------------------------------------------------------------------
// Windows SMTC (System Media Transport Controls)
// ---------------------------------------------------------------------------

#[cfg(target_os = "windows")]
mod windows_smtc {
    pub fn update(
        title: &str,
        artist: &str,
        album: &str,
        _artwork: &str,
        is_playing: bool,
        _position_sec: u32,
        _duration_sec: u32,
    ) {
        log::info!(
            "[SMTC] {} - {} | {} | playing={}",
            artist, title, album, is_playing
        );
    }
}

// ---------------------------------------------------------------------------
// App setup
// ---------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    let supervisor = Arc::new(BackendSupervisor {
        child: Mutex::new(None),
        port: Mutex::new(4000),
        is_ready: Mutex::new(false),
        error_msg: Mutex::new(None),
    });

    #[cfg(desktop)]
    let sup_clone = supervisor.clone();

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder
            .manage(supervisor.clone())
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())
            .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_focus();
                    if let Some(url) = args.get(1) {
                        let _ = window.emit("deep-link://new-url", url.clone());
                    }
                }
            }))
            .on_window_event({
                let sup = supervisor.clone();
                move |window, event| {
                    if let tauri::WindowEvent::Destroyed = event {
                        if window.label() == "main" {
                            if let Ok(mut lock) = sup.child.lock() {
                                if let Some(mut child) = lock.take() {
                                    log::info!("[Backend] Main window closed. Terminating backend child process...");
                                    let _ = child.kill();
                                    let _ = child.wait();
                                }
                            }
                        }
                    }
                }
            });
    }

    builder
        // -- Core Plugins (Desktop + Mobile) --
        .plugin(tauri_plugin_log::Builder::default().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        // -- Commands --
        .invoke_handler(tauri::generate_handler![
            get_desktop_backend_status,
            update_media_metadata,
            get_app_version,
            open_downloads_folder,
            get_app_downloads_dir,
            save_download_file,
            save_download_file_base64,
            verify_audio_file,
            reveal_in_file_manager,
            get_file_size,
            check_file_exists,
            delete_download_file,
            read_audio_file,
            read_audio_file_base64,
        ])
        // -- Setup --
        .setup(move |app| {
            #[cfg(desktop)]
            {
                // Start embedded backend with verified health and conflict handling
                if let Some(child) = start_backend_if_needed(app, &sup_clone) {
                    if let Ok(mut lock) = sup_clone.child.lock() {
                        *lock = Some(child);
                    }
                }

                // Show main window after setup to avoid white flash
                if let Some(window) = app.get_webview_window("main") {
                    log::info!("[Setup] Revealing and focusing main window...");
                    let _ = window.show();
                    let _ = window.set_focus();
                } else {
                    log::error!("[Setup] Webview window 'main' not found!");
                }

                // Register deep-link URL scheme (aura://) safely
                #[cfg(any(target_os = "windows", target_os = "macos", target_os = "linux"))]
                if let Err(err) = app.deep_link().register_all() {
                    log::warn!("[DeepLink] Registration warning: {}", err);
                }
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running AURA application");
}
