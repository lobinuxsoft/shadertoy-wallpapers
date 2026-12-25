//! Shadertoy inside the app: a second window on shadertoy.com where the user browses as in any
//! browser (and passes Cloudflare's check themselves, if it shows). On a shader's page,
//! `browser/inject.js` adds a "Usar como fondo" button that hands the shader the page already
//! loaded to [`browser_import`]. That command only proposes it: the main window shows it in the
//! preview, and saving or applying it is still the user's click there.

use std::collections::HashMap;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde::Deserialize;
use serde_json::Value;
use serde::Serialize;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};
use tokio::io::AsyncWriteExt;

use crate::error::{Error, Result};
use crate::media;
use crate::shadertoy::{self, SITE};

pub const LABEL: &str = "shadertoy";
/// Event the main window listens to; carries a [`shadertoy::Shader`].
pub const IMPORTED: &str = "shader-imported";
/// Event with a [`LogEntry`]: an error the Shadertoy window ran into.
pub const LOGGED: &str = "browser-log";
/// The log file stops growing here; it is for reading a failure, not for keeping history.
const MAX_LOG_BYTES: u64 = 1024 * 1024;
const SCRIPT: &str = include_str!("browser/inject.js");

pub fn open<R: Runtime>(app: &AppHandle<R>) -> Result<()> {
    if let Some(window) = app.get_webview_window(LABEL) {
        window.show()?;
        window.set_focus()?;
        return Ok(());
    }
    let url = tauri::Url::parse(SITE).map_err(|e| Error::Api(e.to_string()))?;
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title("Shadertoy")
        .inner_size(1280.0, 860.0)
        .initialization_script(SCRIPT)
        // Right click → Inspect, also in release builds, to read what a page complains about.
        .devtools(true)
        // Pages may open their own windows (sign-in helpers, links with target=_blank), as in
        // any browser; they share this window's session. Tauri refuses them by default.
        .on_new_window(|url, _features| {
            if url.scheme() == "https" { NewWindowResponse::Allow } else { NewWindowResponse::Deny }
        })
        .build()?;
    Ok(())
}

/// Opens the web inspector of the Shadertoy window (console, network), for diagnosing.
pub fn devtools<R: Runtime>(app: &AppHandle<R>) -> Result<()> {
    open(app)?;
    if let Some(window) = app.get_webview_window(LABEL) {
        window.open_devtools();
    }
    Ok(())
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LogEntry {
    pub kind: String,
    pub message: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub page: String,
}

fn log_path() -> Result<std::path::PathBuf> {
    Ok(crate::paths::data_root()?.join("browser.log"))
}

/// An error from a shadertoy.com page: printed to the terminal, appended to `browser.log` in
/// the app's data folder and shown in the main window's Shadertoy tab.
pub async fn log<R: Runtime>(app: &AppHandle<R>, mut entry: LogEntry) -> Result<()> {
    entry.message.truncate(2000);
    entry.source.truncate(300);
    entry.page.truncate(300);
    let line = format!("[{}] {} {} ({})", entry.kind, entry.message, entry.source, entry.page);
    eprintln!("shadertoy window: {line}");
    let path = log_path()?;
    if let Some(dir) = path.parent() {
        tokio::fs::create_dir_all(dir).await?;
    }
    let size = tokio::fs::metadata(&path).await.map(|m| m.len()).unwrap_or(0);
    if size < MAX_LOG_BYTES {
        let mut file = tokio::fs::OpenOptions::new().create(true).append(true).open(&path).await?;
        file.write_all(format!("{line}\n").as_bytes()).await?;
    }
    app.emit_to("main", LOGGED, &entry)?;
    Ok(())
}

#[derive(Deserialize)]
pub struct PageShader {
    /// The shader as the page holds it (`{info, renderpass}`).
    shader: Value,
    /// Pictures the page already had in its cache, base64 by media path.
    #[serde(default)]
    media: HashMap<String, String>,
}

/// A shader read from a Shadertoy page, by this window's button or by the bookmark in the
/// user's own browser (which saves the same `{shader, media}` to a file). The pictures the page
/// already had go to the media cache, so the app does not have to download them.
pub async fn page_shader(page: PageShader) -> Result<shadertoy::Shader> {
    let shader = shadertoy::parse_page_shader(page.shader)?;
    let wanted = shader.program.media();
    for (path, data) in &page.media {
        // Only pictures this shader reads; anything else is ignored.
        if !wanted.contains(&path.as_str()) {
            continue;
        }
        if let Ok(bytes) = STANDARD.decode(data) {
            // A bad picture is simply downloaded later, or replaced by the user.
            let _ = media::seed(path, &bytes).await;
        }
    }
    Ok(shader)
}

/// Runs only for pages on shadertoy.com (see `capabilities/shadertoy-browser.json`).
pub async fn import<R: Runtime>(app: &AppHandle<R>, page: PageShader) -> Result<String> {
    let shader = page_shader(page).await?;
    let name = shader.name.clone();
    app.emit_to("main", IMPORTED, &shader)?;
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.set_focus();
    }
    Ok(name)
}
