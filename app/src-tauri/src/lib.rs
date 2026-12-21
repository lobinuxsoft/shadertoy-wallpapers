mod api_key;
mod cache;
mod convert;
mod description;
mod error;
mod media;
mod plasma;
mod qsb;
mod shadertoy;

use reqwest::Client;
use tauri::State;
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

#[tauri::command]
async fn save_shader(http: State<'_, Http>, id: String) -> Result<cache::Entry> {
    let key = blocking(api_key::load).await?;
    let shader = shadertoy::fetch(&http.0, &key, &id).await?;
    cache::store(&http.0, &shader).await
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
async fn apply_wallpaper(id: String) -> Result<()> {
    let entry = cache::find(&id).await?;
    plasma::apply(&entry).await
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

pub fn run() {
    let http = Client::builder()
        .user_agent(concat!("shadertoy-wallpapers/", env!("CARGO_PKG_VERSION")))
        .build()
        .unwrap_or_default();

    let result = tauri::Builder::default()
        .manage(Http(http))
        .invoke_handler(tauri::generate_handler![
            search_shaders,
            save_shader,
            media,
            list_cached,
            apply_wallpaper,
            set_api_key,
            clear_api_key,
            has_api_key,
            qsb_available,
        ])
        .run(tauri::generate_context!());
    if let Err(e) = result {
        eprintln!("failed to run the app: {e}");
        std::process::exit(1);
    }
}
