//! Sets the wallpaper on every Plasma desktop through the shell's scripting D-Bus API.

use crate::cache::{self, Entry};
use crate::error::Result;

/// Must match `KPlugin.Id` in `plasma/package/metadata.json`.
const PLUGIN: &str = "ar.lobinux.shadertoywallpaper";

#[zbus::proxy(
    interface = "org.kde.PlasmaShell",
    default_service = "org.kde.plasmashell",
    default_path = "/PlasmaShell"
)]
trait PlasmaShell {
    fn evaluate_script(&self, script: &str) -> zbus::Result<()>;
}

pub async fn apply(entry: &Entry) -> Result<()> {
    let scene = cache::scene_json(entry).await?;
    let connection = zbus::Connection::session().await?;
    let shell = PlasmaShellProxy::new(&connection).await?;
    shell.evaluate_script(&script(entry, &scene)?).await?;
    Ok(())
}

/// Values travel as a JSON literal so names and authors cannot break out of the script.
/// The plugin gets the whole scene as text: QML may not read local files on its own.
fn script(entry: &Entry, scene: &str) -> Result<String> {
    let config = serde_json::to_string(&serde_json::json!({
        "ShaderScene": scene,
        // The badge links to Shadertoy only for shaders that come from there.
        "ShaderId": if entry.url.is_empty() { "" } else { entry.id.as_str() },
        "ShaderName": entry.name,
        "ShaderAuthor": entry.author,
    }))?;
    Ok(format!(
        r#"const config = {config};
for (const desktop of desktops()) {{
    desktop.wallpaperPlugin = "{PLUGIN}";
    desktop.currentConfigGroup = ["Wallpaper", "{PLUGIN}", "General"];
    for (const key in config) {{
        desktop.writeConfig(key, config[key]);
    }}
}}"#
    ))
}
