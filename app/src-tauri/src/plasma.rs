//! Sets the wallpaper on Plasma desktops through the shell's scripting D-Bus API.

use serde::{Deserialize, Serialize};

use crate::cache::{self, Entry};
use crate::error::{Error, Result};

/// Must match `KPlugin.Id` in `plasma/package/metadata.json`.
const PLUGIN: &str = "ar.lobinux.shadertoywallpaper";

const SERVICE: &str = "org.kde.plasmashell";
const PATH: &str = "/PlasmaShell";
const INTERFACE: &str = "org.kde.PlasmaShell";

/// The desktops of the current activity, one per screen that shows one. Other activities keep
/// their own desktops, which are not drawn while hidden.
const DESKTOPS: &str = r#"const shown = (typeof desktopsForActivity === "function" && typeof currentActivity === "function"
    ? desktopsForActivity(currentActivity()) : desktops()).filter(d => d.screen >= 0);"#;

/// One screen with a desktop, as Plasma numbers and places it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Screen {
    pub screen: i32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// It already shows this plugin.
    pub ours: bool,
}

/// How the plugin plays, written with the shader.
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Playback {
    /// Frames per second, 1 to 144.
    pub fps: u32,
    /// Percent of the screen's pixels the shader draws at, 25 to 100.
    pub scale: u32,
}

/// Runs a script in plasmashell and returns what it printed. Plasma 6 answers with that text
/// (`s`); older shells answered with nothing, which reads as empty.
async fn evaluate(script: &str) -> Result<String> {
    evaluate_on(&zbus::Connection::session().await?, script).await
}

async fn evaluate_on(connection: &zbus::Connection, script: &str) -> Result<String> {
    let reply = connection
        .call_method(Some(SERVICE), PATH, Some(INTERFACE), "evaluateScript", &(script,))
        .await?;
    let body = reply.body();
    if body.signature().to_string() == "s" {
        Ok(body.deserialize::<String>()?)
    } else {
        Ok(String::new())
    }
}

pub async fn screens() -> Result<Vec<Screen>> {
    parse_screens(&evaluate(&screens_script()).await?)
}

fn screens_script() -> String {
    format!(
        r#"{DESKTOPS}
print(JSON.stringify(shown.map(d => {{
    const g = screenGeometry(d.screen);
    return {{ screen: d.screen, x: g.x, y: g.y, width: g.width, height: g.height,
             ours: d.wallpaperPlugin === "{PLUGIN}" }};
}})));"#
    )
}

/// Plasma's print() may add a line break; the JSON is the first line that parses.
fn parse_screens(output: &str) -> Result<Vec<Screen>> {
    let mut screens: Vec<Screen> = output
        .lines()
        .find_map(|line| serde_json::from_str(line.trim()).ok())
        .ok_or_else(|| Error::Plasma(format!("Plasma no dijo qué pantallas hay: {}", output.trim())))?;
    screens.sort_by_key(|s| s.screen);
    screens.dedup_by_key(|s| s.screen);
    Ok(screens)
}

pub async fn apply(entry: &Entry, screens: &[i32], playback: Playback) -> Result<()> {
    if screens.is_empty() {
        return Err(Error::Plasma("elegí al menos una pantalla".into()));
    }
    let scene = cache::scene_json(entry).await?;
    applied(&evaluate(&script(entry, &scene, screens, playback)?).await?)
}

/// The script prints how many desktops it changed; zero means no chosen screen matched.
fn applied(output: &str) -> Result<()> {
    match output.lines().find_map(|l| l.trim().strip_prefix("applied ")).and_then(|n| n.parse::<u32>().ok()) {
        Some(0) => Err(Error::Plasma("ninguna de las pantallas elegidas tiene escritorio".into())),
        _ => Ok(()),
    }
}

/// Whether a desktop of any activity shows the shader saved in `dir`: its scene names files
/// there. False when Plasma cannot be asked (not running), since then nothing shows it.
pub async fn shows(dir: &std::path::Path) -> bool {
    match shows_script(dir) {
        Some(script) => evaluate(&script).await.is_ok_and(|out| out.contains("in use")),
        None => false,
    }
}

fn shows_script(dir: &std::path::Path) -> Option<String> {
    let needle = serde_json::to_string(&format!("{}/", dir.display())).ok()?;
    Some(format!(
        r#"const needle = {needle};
let found = false;
for (const desktop of desktops()) {{
    if (desktop.wallpaperPlugin !== "{PLUGIN}") continue;
    desktop.currentConfigGroup = ["Wallpaper", "{PLUGIN}", "General"];
    if (String(desktop.readConfig("ShaderScene")).includes(needle)) found = true;
}}
print(found ? "in use" : "free");"#
    ))
}

/// Values travel as a JSON literal so names and authors cannot break out of the script.
/// The plugin gets the whole scene as text: QML may not read local files on its own.
fn script(entry: &Entry, scene: &str, screens: &[i32], playback: Playback) -> Result<String> {
    let config = serde_json::to_string(&serde_json::json!({
        "ShaderScene": scene,
        // The badge links to Shadertoy only for shaders that come from there.
        "ShaderId": if entry.url.is_empty() { "" } else { entry.id.as_str() },
        "ShaderName": entry.name,
        "ShaderAuthor": entry.author,
        "FpsLimit": playback.fps.clamp(1, 144),
        "RenderScale": playback.scale.clamp(25, 100),
    }))?;
    let screens = serde_json::to_string(screens)?;
    Ok(format!(
        r#"const config = {config};
const screens = {screens};
{DESKTOPS}
let applied = 0;
for (const desktop of shown) {{
    if (!screens.includes(desktop.screen)) continue;
    desktop.wallpaperPlugin = "{PLUGIN}";
    desktop.currentConfigGroup = ["Wallpaper", "{PLUGIN}", "General"];
    for (const key in config) {{
        desktop.writeConfig(key, config[key]);
    }}
    applied += 1;
}}
print("applied " + applied);"#
    ))
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use std::path::{Path, PathBuf};
    use std::sync::{Arc, Mutex};

    use super::*;

    /// A plasmashell for tests: runs each script in node against a small copy of Plasma's
    /// scripting API (two screens in the current activity, one desktop of another activity,
    /// one without a screen) and answers with what it printed, as Plasma 6 does. The desktops'
    /// state after each script is kept for the test to look at.
    struct FakeShell {
        state: Arc<Mutex<String>>,
    }

    const STUB: &str = r#"
const fs = require("fs");
const state = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const out = [];
function print(text) { out.push(String(text)); }
function currentActivity() { return "home"; }
function screenGeometry(screen) { return { x: screen * 1920, y: 0, width: 1920, height: 1080 }; }
function wrap(d) {
  return {
    get screen() { return d.screen; },
    get wallpaperPlugin() { return d.plugin; },
    set wallpaperPlugin(v) { d.plugin = v; },
    currentConfigGroup: [],
    writeConfig(key, value) { d.config[this.currentConfigGroup.join("/") + "/" + key] = value; },
    readConfig(key) { return d.config[this.currentConfigGroup.join("/") + "/" + key] ?? ""; },
  };
}
function desktops() { return state.map(wrap); }
function desktopsForActivity(id) { return state.filter(d => d.activity === id).map(wrap); }
SCRIPT
fs.writeFileSync(process.argv[2], JSON.stringify(state));
process.stdout.write(out.join("\n"));
"#;

    #[zbus::interface(name = "org.kde.PlasmaShell")]
    impl FakeShell {
        #[zbus(name = "evaluateScript")]
        fn evaluate_script(&self, script: String) -> String {
            let dir = tempfile_dir();
            let program = dir.join("run.js");
            let state = dir.join("state.json");
            std::fs::write(&program, STUB.replace("SCRIPT", &script)).unwrap();
            std::fs::write(&state, self.state.lock().unwrap().as_bytes()).unwrap();
            let output = std::process::Command::new("node").arg(&program).arg(&state).output().unwrap();
            assert!(output.status.success(), "script failed: {}", String::from_utf8_lossy(&output.stderr));
            *self.state.lock().unwrap() = std::fs::read_to_string(&state).unwrap();
            String::from_utf8(output.stdout).unwrap()
        }
    }

    fn tempfile_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("plasma-fake-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// A private bus from `dbus-daemon` with the fake shell on it, or None when dbus-daemon or
    /// node is missing.
    async fn fake_shell(state: Arc<Mutex<String>>) -> Option<(tokio::process::Child, zbus::Connection, zbus::Connection)> {
        use tokio::io::AsyncBufReadExt;
        if std::process::Command::new("node").arg("--version").output().is_err() {
            return None;
        }
        let mut daemon = tokio::process::Command::new("dbus-daemon")
            .args(["--session", "--nofork", "--print-address"])
            .stdout(std::process::Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .ok()?;
        let mut address = String::new();
        tokio::io::BufReader::new(daemon.stdout.take().unwrap()).read_line(&mut address).await.unwrap();
        let address = address.trim().to_owned();
        let server = zbus::connection::Builder::address(address.as_str())
            .unwrap()
            .name(SERVICE)
            .unwrap()
            .serve_at(PATH, FakeShell { state })
            .unwrap()
            .build()
            .await
            .unwrap();
        let client = zbus::connection::Builder::address(address.as_str()).unwrap().build().await.unwrap();
        Some((daemon, server, client))
    }

    fn entry() -> Entry {
        Entry {
            id: "abc123".into(),
            name: "Nombre".into(),
            author: "Autor".into(),
            description: String::new(),
            url: "https://www.shadertoy.com/view/abc123".into(),
            scene: PathBuf::new(),
            graph: false,
        }
    }

    #[tokio::test]
    async fn screens_apply_and_in_use_against_plasma_scripting() {
        let desktops = r#"[
            {"activity": "home", "screen": 0, "plugin": "org.kde.image", "config": {}},
            {"activity": "home", "screen": 1, "plugin": "org.kde.image", "config": {}},
            {"activity": "work", "screen": 0, "plugin": "org.kde.image", "config": {}},
            {"activity": "home", "screen": -1, "plugin": "org.kde.image", "config": {}}
        ]"#;
        let state = Arc::new(Mutex::new(desktops.to_owned()));
        let Some((_daemon, _server, client)) = fake_shell(state.clone()).await else {
            eprintln!("dbus-daemon or node not installed; skipping");
            return;
        };

        let screens = parse_screens(&evaluate_on(&client, &screens_script()).await.unwrap()).unwrap();
        assert_eq!(screens.iter().map(|s| (s.screen, s.x, s.ours)).collect::<Vec<_>>(), [(0, 0.0, false), (1, 1920.0, false)]);

        let scene = r#"{"passes":[{"qsb":"/data/shaders/abc123/image.frag.qsb"}]}"#;
        let playback = Playback { fps: 24, scale: 50 };
        applied(&evaluate_on(&client, &script(&entry(), scene, &[1], playback).unwrap()).await.unwrap()).unwrap();
        let after: serde_json::Value = serde_json::from_str(&state.lock().unwrap()).unwrap();
        let group = format!("Wallpaper/{PLUGIN}/General/");
        assert_eq!(after[0]["plugin"], "org.kde.image", "screen 0 keeps its wallpaper");
        assert_eq!(after[1]["plugin"], PLUGIN);
        assert_eq!(after[1]["config"][format!("{group}ShaderScene")], scene);
        assert_eq!(after[1]["config"][format!("{group}FpsLimit")], 24);
        assert_eq!(after[1]["config"][format!("{group}RenderScale")], 50);
        assert_eq!(after[2]["plugin"], "org.kde.image", "another activity keeps its wallpaper");

        let screens = parse_screens(&evaluate_on(&client, &screens_script()).await.unwrap()).unwrap();
        assert_eq!(screens.iter().map(|s| s.ours).collect::<Vec<_>>(), [false, true]);

        // No chosen screen has a desktop: an error, not a silent success.
        assert!(applied(&evaluate_on(&client, &script(&entry(), scene, &[5], playback).unwrap()).await.unwrap()).is_err());

        let shows_on = |dir: &str| {
            let script = shows_script(Path::new(dir)).unwrap();
            let client = client.clone();
            async move { evaluate_on(&client, &script).await.unwrap().contains("in use") }
        };
        assert!(shows_on("/data/shaders/abc123").await);
        assert!(!shows_on("/data/shaders/abc12").await);
        assert!(!shows_on("/data/shaders/other1").await);
    }
}
