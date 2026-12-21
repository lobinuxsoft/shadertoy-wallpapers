//! Sets the wallpaper on every Plasma desktop through the shell's scripting D-Bus API.

use crate::cache::Entry;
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
    let connection = zbus::Connection::session().await?;
    let shell = PlasmaShellProxy::new(&connection).await?;
    shell.evaluate_script(&script(entry)?).await?;
    Ok(())
}

/// Values travel as a JSON literal so names and authors cannot break out of the script.
fn script(entry: &Entry) -> Result<String> {
    let config = serde_json::to_string(&serde_json::json!({
        "ShaderPath": entry.qsb_path,
        "ShaderId": entry.id,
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
