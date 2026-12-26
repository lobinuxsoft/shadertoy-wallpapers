//! The user's own browser: the app opens Shadertoy there, and the bookmark
//! (`app/src/bookmarklet.ts`) brings a shader back as a file. The app has no Shadertoy window of
//! its own: the site refuses embedded browsers.

use std::collections::HashMap;
use std::process::Stdio;
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use serde::Deserialize;
use serde_json::Value;
use tokio::process::Command;

use crate::appimage;
use crate::error::{Error, Result};
use crate::media;
use crate::shadertoy;

/// How long the opener gets to report a failure. Still running after this, it is the browser
/// itself (`xdg-open` turns into it on some desktops), so it is left alone.
const OPENER_GRACE: Duration = Duration::from_secs(5);

/// Opens `url` in the desktop's default browser. `by_hand` is what the error says to go to when
/// no browser opens.
pub async fn open(url: &str, by_hand: &'static str) -> Result<()> {
    // The browser can inherit this command's environment, so it gets the system's one and not
    // the AppImage's.
    open_with(appimage::host_command("xdg-open"), url, by_hand, OPENER_GRACE).await
}

async fn open_with(mut opener: Command, url: &str, by_hand: &'static str, grace: Duration) -> Result<()> {
    let failed = |reason: String| Error::Browser(format!("xdg-open: {reason}"), by_hand);
    let mut child = opener
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| failed(e.to_string()))?;
    match tokio::time::timeout(grace, child.wait()).await {
        Ok(Ok(status)) if !status.success() => Err(failed(status.to_string())),
        Ok(Err(e)) => Err(failed(e.to_string())),
        Ok(Ok(_)) | Err(_) => Ok(()),
    }
}

#[derive(Deserialize)]
pub struct PageShader {
    /// The shader as the page holds it (`{info, renderpass}`).
    shader: Value,
    /// Pictures the page already had in its cache, base64 by media path.
    #[serde(default)]
    media: HashMap<String, String>,
}

/// A shader read from a Shadertoy page by the bookmark in the user's browser, which saves
/// `{shader, media}` to a file. The pictures the page already had go to the media cache, so the
/// app does not have to download them.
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

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use crate::shadertoy::SITE;

    /// A shell line standing in for `xdg-open`: `$1` is what the app asks to open, `$0` a file
    /// for the test to look at.
    fn opener(line: &str, file: &std::path::Path) -> Command {
        let mut command = appimage::host_command("sh");
        command.args(["-c", line]).arg(file);
        command
    }

    fn temp(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("stw-open-{name}-{}", std::process::id()))
    }

    #[tokio::test]
    async fn opens_shadertoy_and_nothing_else() {
        let file = temp("url");
        open_with(opener("echo \"$#:$1\" > \"$0\"", &file), SITE, "", OPENER_GRACE).await.unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "1:https://www.shadertoy.com\n");
        let _ = std::fs::remove_file(file);
    }

    #[tokio::test]
    async fn says_when_no_browser_opens() {
        // What xdg-open answers when it finds nothing to open the address with.
        let none = open_with(opener("exit 3", &temp("none")), SITE, "", OPENER_GRACE).await;
        assert!(matches!(none, Err(Error::Browser(..))), "{none:?}");
        let missing = open_with(Command::new("/no/such/opener"), SITE, "", OPENER_GRACE).await;
        assert!(matches!(missing, Err(Error::Browser(..))), "{missing:?}");
    }

    #[tokio::test]
    async fn a_browser_that_keeps_running_is_neither_waited_for_nor_closed() {
        let file = temp("stays");
        let _ = std::fs::remove_file(&file);
        open_with(opener("sleep 1; touch \"$0\"", &file), SITE, "", Duration::from_millis(100)).await.unwrap();
        assert!(!file.exists(), "it returned with the browser still running");
        tokio::time::sleep(Duration::from_secs(2)).await;
        assert!(file.exists(), "the browser went on after the app stopped waiting");
        let _ = std::fs::remove_file(file);
    }
}
