/// Every command gets an ACL permission; capabilities/default.json grants them to the main window
/// only, and to no page from the web.
const COMMANDS: &[&str] = &[
    "search_shaders",
    "save_shader",
    "import_json",
    "open_browser",
    "prepare_report",
    "open_report",
    "add_picture",
    "add_cubemap",
    "media",
    "list_cached",
    "apply_wallpaper",
    "list_screens",
    "delete_shader",
    "cached_shader",
    "set_api_key",
    "clear_api_key",
    "has_api_key",
    "qsb_available",
    "graphics_report",
    "sync_plugin",
    "update_mode",
    "retry_without_dmabuf",
];

fn main() {
    let attributes =
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS));
    if let Err(e) = tauri_build::try_build(attributes) {
        eprintln!("tauri build failed: {e:#}");
        std::process::exit(1);
    }
}
