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
    /// Plasma names it in camel case; zbus would ask for `EvaluateScript` otherwise.
    #[zbus(name = "evaluateScript")]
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

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use std::sync::{Arc, Mutex};

    use super::PlasmaShellProxy;

    /// Stands in for plasmashell, with the method spelled exactly as Plasma spells it.
    struct FakeShell(Arc<Mutex<Vec<String>>>);

    #[zbus::interface(name = "org.kde.PlasmaShell")]
    impl FakeShell {
        #[zbus(name = "evaluateScript")]
        fn evaluate_script(&self, script: String) {
            self.0.lock().unwrap().push(script);
        }
    }

    /// Runs on a private bus from `dbus-daemon`, when it is installed.
    #[tokio::test]
    async fn calls_plasma_by_its_own_method_name() {
        use tokio::io::AsyncBufReadExt;
        let Ok(mut daemon) = tokio::process::Command::new("dbus-daemon")
            .args(["--session", "--nofork", "--print-address"])
            .stdout(std::process::Stdio::piped())
            .kill_on_drop(true)
            .spawn()
        else {
            eprintln!("dbus-daemon not installed; skipping");
            return;
        };
        let mut address = String::new();
        tokio::io::BufReader::new(daemon.stdout.take().unwrap()).read_line(&mut address).await.unwrap();
        let address = address.trim();

        let seen = Arc::new(Mutex::new(Vec::new()));
        let _shell = zbus::connection::Builder::address(address)
            .unwrap()
            .name("org.kde.plasmashell")
            .unwrap()
            .serve_at("/PlasmaShell", FakeShell(seen.clone()))
            .unwrap()
            .build()
            .await
            .unwrap();
        let client = zbus::connection::Builder::address(address).unwrap().build().await.unwrap();
        PlasmaShellProxy::new(&client).await.unwrap().evaluate_script("print(1)").await.unwrap();
        assert_eq!(seen.lock().unwrap().as_slice(), ["print(1)"]);
    }
}
