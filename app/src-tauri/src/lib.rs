mod api_key;
mod appimage;
mod browser;
mod builtins;
mod cache;
mod desktop;
mod convert;
mod description;
mod error;
mod graphics;
mod media;
mod paths;
mod plasma;
mod plugin;
mod qsb;
mod shadertoy;
mod window;

use reqwest::Client;
use tauri::{AppHandle, Builder, Runtime, State};
use tauri::ipc::Response;

use crate::error::{Error, Result};

/// Shadertoy's API caps a page; more than this only slows the per-shader fetches.
const MAX_PAGE: u32 = 24;

struct Http(Client);

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| Error::Join(e.to_string()))?
}

#[tauri::command]
async fn search_shaders(http: State<'_, Http>, query: String, from: u32, num: u32) -> Result<Vec<shadertoy::Shader>> {
    let key = blocking(api_key::load).await?;
    shadertoy::search_shaders(&http.0, &key, query.trim(), from, num.min(MAX_PAGE)).await
}

/// Saves a shader the app already holds: from a search, the Shadertoy window, a JSON file or
/// pasted code, possibly with pictures the user swapped in. Everything is checked again here.
#[tauri::command]
async fn save_shader(http: State<'_, Http>, shader: shadertoy::Shader) -> Result<cache::Entry> {
    cache::store(&http.0, &shader).await
}

/// Shaders from JSON text: the file the bookmark saves from the user's browser, the profile's
/// export, an API answer or what the paste form builds.
#[tauri::command]
async fn import_json(text: String) -> Result<Vec<shadertoy::Shader>> {
    let value: serde_json::Value = serde_json::from_str(&text)?;
    if value.get("shadertoyWallpapers").is_some() {
        let page: browser::PageShader = serde_json::from_value(value)?;
        return Ok(vec![browser::page_shader(page).await?]);
    }
    shadertoy::parse_json(&text)
}

#[tauri::command]
async fn open_browser<R: Runtime>(app: AppHandle<R>) -> Result<()> {
    browser::open(&app)
}

/// Called from shadertoy.com pages in the Shadertoy window only.
#[tauri::command]
async fn browser_import<R: Runtime>(app: AppHandle<R>, page: browser::PageShader) -> Result<String> {
    browser::import(&app, page).await
}

/// Called from shadertoy.com pages in the Shadertoy window only: an error a page ran into.
#[tauri::command]
async fn browser_log<R: Runtime>(app: AppHandle<R>, entry: browser::LogEntry) -> Result<()> {
    browser::log(&app, entry).await
}

#[tauri::command]
async fn browser_devtools<R: Runtime>(app: AppHandle<R>) -> Result<()> {
    browser::devtools(&app)
}

/// A picture the user chose for a channel; the request body is the file itself.
#[tauri::command]
async fn add_picture(request: tauri::ipc::Request<'_>) -> Result<String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => media::add_picture(bytes).await,
        tauri::ipc::InvokeBody::Json(_) => Err(Error::InvalidMedia("cuerpo vacío".into())),
    }
}

#[tauri::command]
async fn add_cubemap(faces: Vec<String>) -> Result<String> {
    media::add_cubemap(&faces).await
}

/// Raw bytes of a texture or cubemap face for the preview, downloaded once into the cache.
#[tauri::command]
async fn media(http: State<'_, Http>, path: String) -> Result<Response> {
    Ok(Response::new(media::read(&http.0, &path).await?))
}

#[tauri::command]
async fn list_cached() -> Result<Vec<cache::Entry>> {
    cache::list().await
}

#[tauri::command]
async fn apply_wallpaper(id: String, screens: Vec<i32>, playback: plasma::Playback) -> Result<()> {
    let entry = cache::find(&id).await?;
    plasma::apply(&entry, &screens, playback).await
}

/// Plasma's screens with a desktop, for choosing where the wallpaper goes.
#[tauri::command]
async fn list_screens() -> Result<Vec<plasma::Screen>> {
    plasma::screens().await
}

#[tauri::command]
async fn cached_shader(id: String) -> Result<shadertoy::Shader> {
    cache::load(&id).await
}

#[tauri::command]
async fn delete_shader(id: String) -> Result<()> {
    cache::remove(&id).await
}

#[tauri::command]
async fn set_api_key(key: String) -> Result<()> {
    blocking(move || api_key::save(&key)).await
}

#[tauri::command]
async fn clear_api_key() -> Result<()> {
    blocking(api_key::clear).await
}

#[tauri::command]
async fn has_api_key() -> Result<bool> {
    match blocking(api_key::load).await {
        Ok(_) => Ok(true),
        Err(Error::MissingKey) => Ok(false),
        Err(e) => Err(e),
    }
}

#[tauri::command]
fn qsb_available() -> bool {
    qsb::locate().is_some()
}

/// Puts this app's Plasma plugin in place if the installed one differs (run on start).
#[tauri::command]
async fn sync_plugin() -> Result<plugin::Sync> {
    plugin::sync().await
}

/// How this copy of the app updates: "self" through the updater, or "system" when it lives in
/// an image-based system's /usr (YaguareteOS, Bazzite…), where new versions come with the system.
#[tauri::command]
fn update_mode() -> &'static str {
    let immutable = std::path::Path::new("/run/ostree-booted").exists();
    let in_usr = std::env::current_exe().is_ok_and(|p| p.starts_with("/usr"));
    if immutable && in_usr && std::env::var_os("APPIMAGE").is_none() { "system" } else { "self" }
}

/// Asked by the preview when it gets no WebGL2, so it can say why.
#[tauri::command]
fn graphics_report() -> graphics::Report {
    graphics::report()
}

/// The preview got no WebGL2: starts the app again with WebKit's DMA-BUF renderer off and
/// closes this one. False when it was already off.
#[tauri::command]
fn retry_without_dmabuf<R: Runtime>(app: AppHandle<R>) -> Result<bool> {
    let restarted = graphics::retry_without_dmabuf()?;
    if restarted {
        app.exit(0);
    }
    Ok(restarted)
}

/// State and commands, shared by the app and the ACL tests below.
fn setup<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    let http = Client::builder()
        .user_agent(concat!("shadertoy-wallpapers/", env!("CARGO_PKG_VERSION")))
        .build()
        .unwrap_or_default();
    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(Http(http))
        .invoke_handler(tauri::generate_handler![
            search_shaders,
            save_shader,
            import_json,
            open_browser,
            browser_import,
            browser_log,
            browser_devtools,
            add_picture,
            add_cubemap,
            media,
            list_cached,
            apply_wallpaper,
            list_screens,
            delete_shader,
            cached_shader,
            set_api_key,
            clear_api_key,
            has_api_key,
            qsb_available,
            graphics_report,
            sync_plugin,
            update_mode,
            retry_without_dmabuf,
        ])
}

pub fn run() {
    if let Some(code) = graphics::relaunch_if_marked() {
        std::process::exit(code);
    }
    desktop::announce();
    if let Err(e) = desktop::ensure_entry() {
        eprintln!("could not write the app's desktop entry: {e}");
    }
    let result = setup(tauri::Builder::default())
        .setup(|app| Ok(window::open(app)?))
        .run(tauri::generate_context!());
    if let Err(e) = result {
        eprintln!("failed to run the app: {e}");
        std::process::exit(1);
    }
}

/// The capabilities decide which page may call what; a mistake there either breaks the app or
/// lets shadertoy.com reach commands it should not. These run the real capability files.
#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod acl_tests {
    use tauri::test::{INVOKE_KEY, get_ipc_response, mock_builder};
    use tauri::webview::InvokeRequest;
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    fn request(cmd: &str, url: &str, body: serde_json::Value) -> InvokeRequest {
        let mut headers = tauri::http::HeaderMap::new();
        headers.insert("Tauri-Invoke-Key", INVOKE_KEY.parse().unwrap());
        InvokeRequest {
            cmd: cmd.into(),
            callback: tauri::ipc::CallbackFn(0),
            error: tauri::ipc::CallbackFn(1),
            url: url.parse().unwrap(),
            body: tauri::ipc::InvokeBody::Json(body),
            headers,
            invoke_key: INVOKE_KEY.to_string(),
        }
    }

    #[test]
    fn main_window_and_shadertoy_window_get_what_they_need_only() {
        let app = super::setup(mock_builder()).build(tauri::generate_context!()).expect("app builds");
        let main = WebviewWindowBuilder::new(&app, "main", WebviewUrl::default()).build().unwrap();
        let browser = WebviewWindowBuilder::new(&app, super::browser::LABEL, WebviewUrl::default()).build().unwrap();
        let local = "tauri://localhost";
        let page = serde_json::json!({ "page": { "shader": serde_json::from_str::<serde_json::Value>(
            include_str!("../tests/fixtures/single.json")).unwrap()["Shader"] } });

        // The main window runs the app.
        assert!(get_ipc_response(&main, request("qsb_available", local, serde_json::json!({}))).is_ok());
        // The main window has no use for the page-only command.
        assert!(get_ipc_response(&main, request("browser_import", local, page.clone())).is_err());
        // shadertoy.com pages may hand over a shader…
        let shader_page = "https://www.shadertoy.com/view/tstONE";
        assert!(get_ipc_response(&browser, request("browser_import", shader_page, page.clone())).is_ok());
        // …and report its errors, from any shadertoy.com page (sign-in included).
        let entry = serde_json::json!({ "entry": { "kind": "error", "message": "x", "source": "", "page": "" } });
        assert!(get_ipc_response(&browser, request("browser_log", "https://www.shadertoy.com/signin", entry.clone())).is_ok());
        assert!(get_ipc_response(&browser, request("browser_log", "https://evil.example/", entry)).is_err());
        // …and nothing else, from no other site.
        assert!(get_ipc_response(&browser, request("save_shader", shader_page, serde_json::json!({}))).is_err());
        assert!(get_ipc_response(&browser, request("set_api_key", shader_page, serde_json::json!({"key": "x"}))).is_err());
        let denied = get_ipc_response(&browser, request("browser_import", "https://evil.example/view/tstONE", page));
        assert!(denied.is_err(), "{denied:?}");
        eprintln!("denied as expected: {}", denied.unwrap_err());
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod import_tests {
    use base64::Engine as _;

    /// The file the bookmark saves (see app/tests/browser): the shader in the site's format,
    /// plus its pictures, which must end up in the media cache.
    #[tokio::test]
    async fn bookmark_file_imports_with_its_pictures() {
        let data = std::env::temp_dir().join(format!("stw-import-{}", std::process::id()));
        crate::paths::OVERRIDE.with(|o| *o.borrow_mut() = Some(data.clone()));
        let fixtures = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
        let api = std::fs::read_to_string(fixtures.join("multipass.json")).unwrap();
        let site = api.replace("\"ctype\"", "\"type\"").replace("\"src\"", "\"filepath\"");
        let shader: serde_json::Value = serde_json::from_str::<serde_json::Value>(&site).unwrap()["Shader"].clone();
        let texture = std::fs::read(fixtures.join("media/fixturetexture.png")).unwrap();
        let file = serde_json::json!({
            "shadertoyWallpapers": 1,
            "shader": shader,
            "media": {
                "/media/a/fixturetexture.png": base64::engine::general_purpose::STANDARD.encode(&texture),
                "/media/a/not-this-shaders.png": base64::engine::general_purpose::STANDARD.encode(&texture),
            },
        });
        let shaders = super::import_json(file.to_string()).await.unwrap();
        assert_eq!(shaders.len(), 1);
        assert_eq!(shaders[0].id, "tstMPS");
        let media = data.join("media");
        assert_eq!(std::fs::read(media.join("fixturetexture.png")).unwrap(), texture);
        assert!(!media.join("not-this-shaders.png").exists(), "pictures the shader does not read are ignored");
        let _ = std::fs::remove_dir_all(&data);
    }
}
