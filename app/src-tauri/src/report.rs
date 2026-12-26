//! "Reportar un problema": what a new GitHub issue starts with. The app sends nothing: it opens
//! the repo's issue form in the user's browser with these fields filled in, and the person
//! reviews it and submits it from their own account.
//!
//! The repo is public, so what goes in is cleaned first: no home folder, user name or query of an
//! address (Shadertoy's API key travels there), and never a shader's code, only its link.

use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::appimage;
use crate::browser;
use crate::error::Result;
use crate::shadertoy;

const REPO: &str = "https://github.com/lobinuxsoft/nanduti";
/// Shown when no browser opens; it lists the forms too.
const ISSUES: &str = "github.com/lobinuxsoft/nanduti/issues";

/// GitHub's servers refuse an address over about 8 KB. Without a session it goes to the login
/// page with the whole address encoded once more, so that longer form is the one that must fit.
const MAX_ADDRESS: usize = 7000;
const MAX_TITLE: usize = 90;
const CUT: &str = "\n… (sigue, acá entra solo el principio)";

/// How long a program gets to tell its version.
const VERSION_WAIT: Duration = Duration::from_secs(60);

/// The shader the problem is about, as the page names it.
#[derive(Debug, Deserialize)]
pub struct About {
    id: String,
    /// "3 pasadas · texturas"; empty when not known.
    summary: String,
}

/// The form's fields, already clean, as the page shows them before opening GitHub.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Report {
    pub error: String,
    pub shader: String,
    pub system: String,
    /// The error does not fit whole in the address: GitHub gets its start.
    pub cut: bool,
}

/// The form to open; the names match the files in `.github/ISSUE_TEMPLATE`.
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Form {
    Error,
    Idea,
}

pub async fn prepare(error: &str, shader: Option<&About>) -> Report {
    let private = Private::here();
    let mut report = Report {
        error: private.clean(error.trim()),
        shader: shader.map(about).unwrap_or_default(),
        system: private.clean(&system().await),
        cut: false,
    };
    report.cut = error_address(&report).1;
    report
}

pub async fn open(form: Form, report: &Report) -> Result<()> {
    let address = match form {
        Form::Error => error_address(report).0,
        Form::Idea => address("idea.yml", &[]),
    };
    browser::open(&address, ISSUES).await
}

fn about(shader: &About) -> String {
    let link = shadertoy::page_url(&shader.id);
    let link = if link.is_empty() { "sin enlace a Shadertoy (código pegado, un archivo o el editor)".to_owned() } else { link };
    if shader.summary.is_empty() { link } else { format!("{link} ({})", shader.summary) }
}

fn encode(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => char::from(b).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn address(template: &str, fields: &[(&str, &str)]) -> String {
    let mut address = format!("{REPO}/issues/new?template={template}");
    for (name, value) in fields.iter().filter(|(_, v)| !v.is_empty()) {
        address.push_str(&format!("&{name}={}", encode(value)));
    }
    address
}

/// The error form's address, and whether the error had to be cut for it to fit.
fn error_address(report: &Report) -> (String, bool) {
    let title: String = report.error.lines().next().unwrap_or_default().chars().take(MAX_TITLE).collect();
    let build = |error: &str| {
        address("error.yml", &[("title", &title), ("error", error), ("shader", &report.shader), ("sistema", &report.system)])
    };
    let fits = |address: &str| encode(address).len() <= MAX_ADDRESS;
    let whole = build(&report.error);
    if fits(&whole) {
        return (whole, false);
    }
    // The longest start that fits: the first error is usually the one that matters.
    let ends: Vec<usize> = report.error.char_indices().map(|(i, _)| i).collect();
    let cut = |end: usize| build(&format!("{}{CUT}", &report.error[..end]));
    let fitting = ends.partition_point(|&end| fits(&cut(end)));
    (cut(fitting.checked_sub(1).map_or(0, |i| ends[i])), true)
}

/// What must not leave this computer: the home folder and the user's name.
struct Private {
    home: String,
    user: String,
}

impl Private {
    fn here() -> Self {
        let home = dirs::home_dir().unwrap_or_default();
        let user = std::env::var("USER").ok().filter(|u| !u.is_empty());
        Private {
            user: user.or_else(|| home.file_name().map(|n| n.to_string_lossy().into_owned())).unwrap_or_default(),
            home: home.to_string_lossy().into_owned(),
        }
    }

    fn clean(&self, text: &str) -> String {
        let mut text = without_queries(text);
        if self.home.len() > 1 {
            // Image-based systems keep the homes in /var, where /home points.
            text = text.replace(&format!("/var{}", self.home), "~").replace(&self.home, "~");
        }
        // Anyone else's home.
        for homes in ["/var/home/", "/home/"] {
            text = replace_after(&text, homes, "~", |c| c == '/' || ends_word(c));
        }
        without_word(&text, &self.user, "<usuario>")
    }
}

fn ends_word(c: char) -> bool {
    c.is_whitespace() || "\"'`«»()[]<>,;:".contains(c)
}

/// Replaces each `start` and what follows it, up to a character `stop` accepts, with `new`.
fn replace_after(text: &str, start: &str, new: &str, stop: impl Fn(char) -> bool) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find(start) {
        out.push_str(&rest[..at]);
        out.push_str(new);
        let after = &rest[at + start.len()..];
        rest = &after[after.find(&stop).unwrap_or(after.len())..];
    }
    out + rest
}

/// Web addresses without their query, which can carry the API key or what was searched.
fn without_queries(text: &str) -> String {
    text.split_inclusive(ends_query)
        .map(|word| match (word.contains("//"), word.find('?')) {
            (true, Some(query)) => {
                let end = word.chars().next_back().filter(|c| ends_query(*c)).map_or("", |c| &word[word.len() - c.len_utf8()..]);
                format!("{}{end}", &word[..query])
            }
            _ => word.to_owned(),
        })
        .collect()
}

fn ends_query(c: char) -> bool {
    c.is_whitespace() || "\"'`«»()<>".contains(c)
}

/// Replaces `word` where it stands alone, not inside a longer name such as `ar.lobinux.app`.
fn without_word(text: &str, word: &str, new: &str) -> String {
    if word.is_empty() {
        return text.to_owned();
    }
    let part = |c: char| c.is_alphanumeric() || c == '_' || c == '-';
    let mut out = String::with_capacity(text.len());
    let mut done = 0;
    for (at, _) in text.match_indices(word) {
        let mut after = text[at + word.len()..].chars();
        let next = after.next();
        let joined = text[..at].chars().next_back().is_some_and(|c| part(c) || c == '.')
            || next.is_some_and(part)
            || (next == Some('.') && after.next().is_some_and(part));
        if !joined {
            out.push_str(&text[done..at]);
            out.push_str(new);
            done = at + word.len();
        }
    }
    out + &text[done..]
}

/// The app, the system, Plasma, Qt's compiler and the graphics, one per line.
async fn system() -> String {
    let (plasma, qsb) = futures::join!(version(Some("plasmashell".into())), version(crate::qsb::locate()));
    let mut lines = vec![
        format!("Ñandutí {} ({})", env!("CARGO_PKG_VERSION"), installed_as()),
        format!("Sistema: {}", system_name(&std::fs::read_to_string("/etc/os-release").unwrap_or_default())),
        format!("Plasma: {}", plasma.unwrap_or_else(|| "no encontrado".into())),
        format!("qsb: {}", qsb.unwrap_or_else(|| "no encontrado".into())),
    ];
    let graphics = gpus(Path::new("/sys/class/drm"));
    lines.push(format!("Gráfica: {}", if graphics.is_empty() { "ninguna a la vista".into() } else { graphics.join("; ") }));
    lines.push(format!("Entorno: {}", crate::graphics::report().facts.join(", ")));
    lines.join("\n")
}

fn installed_as() -> &'static str {
    if std::env::var_os("APPIMAGE").is_some_and(|p| !p.is_empty()) {
        return "AppImage";
    }
    let in_usr = std::env::current_exe().is_ok_and(|p| p.starts_with("/usr"));
    match (in_usr, Path::new("/run/ostree-booted").exists()) {
        (true, true) => "en la imagen del sistema",
        (true, false) => "paquete .rpm o .deb",
        _ => "compilada desde el código",
    }
}

fn system_name(os_release: &str) -> String {
    os_release
        .lines()
        .find_map(|l| l.strip_prefix("PRETTY_NAME="))
        .map_or_else(|| "desconocido".to_owned(), |name| name.trim_matches(['"', '\'']).to_owned())
}

/// The last word of the first line `program --version` prints: "plasmashell 6.4.0", "qsb 6.9.1".
async fn version(program: Option<std::path::PathBuf>) -> Option<String> {
    let output = appimage::host_command(program?).arg("--version").kill_on_drop(true).output();
    let output = tokio::time::timeout(VERSION_WAIT, output).await.ok()?.ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines().next()?.split_whitespace().next_back().map(str::to_owned)
}

/// The graphics cards the kernel lists: name if the system knows it, PCI ids and driver.
fn gpus(drm: &Path) -> Vec<String> {
    let mut cards: Vec<_> = std::fs::read_dir(drm)
        .map(|dir| dir.filter_map(|e| e.ok()).map(|e| e.path()).collect())
        .unwrap_or_default();
    // `card0`, and not its outputs (`card0-DP-1`).
    cards.retain(|p| {
        let name = p.file_name().and_then(|n| n.to_str()).and_then(|n| n.strip_prefix("card"));
        name.is_some_and(|n| n.parse::<u32>().is_ok())
    });
    cards.sort();
    let names = ["/usr/share/hwdata/pci.ids", "/usr/share/misc/pci.ids"]
        .iter()
        .find_map(|p| std::fs::read(p).ok())
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .unwrap_or_default();
    cards
        .iter()
        .filter_map(|card| {
            let id = |file: &str| {
                let text = std::fs::read_to_string(card.join("device").join(file)).ok()?;
                Some(text.trim().trim_start_matches("0x").to_owned())
            };
            let (vendor, device) = (id("vendor")?, id("device")?);
            let mut driver = std::fs::read_link(card.join("device/driver"))
                .ok()
                .and_then(|d| Some(d.file_name()?.to_str()?.to_owned()))
                .unwrap_or_else(|| "sin driver".to_owned());
            if driver == "nvidia"
                && let Ok(version) = std::fs::read_to_string("/sys/module/nvidia/version")
            {
                driver = format!("nvidia {}", version.trim());
            }
            let name = pci_name(&names, &vendor, &device).unwrap_or("sin nombre");
            Some(format!("{name} ({vendor}:{device}, {driver})"))
        })
        .collect()
}

/// A device's name in the PCI id list: vendors start a line, their devices follow after a tab.
fn pci_name<'a>(list: &'a str, vendor: &str, device: &str) -> Option<&'a str> {
    list.lines()
        .skip_while(|l| !l.strip_prefix(vendor).is_some_and(|r| r.starts_with("  ")))
        .skip(1)
        .take_while(|l| l.starts_with('\t') || l.starts_with('#') || l.is_empty())
        .find_map(|l| l.strip_prefix('\t')?.strip_prefix(device)?.strip_prefix("  "))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn me() -> Private {
        Private { home: "/home/maria".into(), user: "maria".into() }
    }

    fn report(error: &str) -> Report {
        Report { error: error.into(), shader: "https://www.shadertoy.com/view/NfVGDm".into(), system: "Ñandutí 1".into(), cut: false }
    }

    #[test]
    fn nothing_private_is_left() {
        let clean = |t: &str| me().clean(t);
        assert_eq!(
            clean("qsb: ERROR: /home/maria/.local/share/x/bufferA.frag:98: 'highp'"),
            "qsb: ERROR: ~/.local/share/x/bufferA.frag:98: 'highp'"
        );
        assert_eq!(clean("/var/home/maria/a y /home/otra/b, \"/home/otra\""), "~/a y ~/b, \"~\"");
        assert_eq!(clean("/run/media/maria/DISCO: maria no puede. Fue maria."), "/run/media/<usuario>/DISCO: <usuario> no puede. Fue <usuario>.");
        // Not part of longer names.
        assert_eq!(clean("ar.maria.app mariana x-maria maria.rs"), "ar.maria.app mariana x-maria maria.rs");
        assert_eq!(
            clean("HTTP 403 for url (https://www.shadertoy.com/api/v1/shaders/query/mar?key=Bd8jXYZ&sort=popular), ¿seguro?"),
            "HTTP 403 for url (https://www.shadertoy.com/api/v1/shaders/query/mar), ¿seguro?"
        );
        let elsewhere = Private { home: "/data/ana maría".into(), user: String::new() };
        assert_eq!(elsewhere.clean("/var/data/ana maría/x /data/ana maría"), "~/x ~");
    }

    #[test]
    fn the_address_fills_the_form() {
        let (address, cut) = error_address(&report("falló: a&b=c #1\nlínea 2"));
        assert!(!cut);
        let url = reqwest::Url::parse(&address).unwrap();
        assert_eq!((url.host_str(), url.path()), (Some("github.com"), "/lobinuxsoft/nanduti/issues/new"));
        let fields: Vec<_> = url.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect();
        let expected = [
            ("template", "error.yml"),
            ("title", "falló: a&b=c #1"),
            ("error", "falló: a&b=c #1\nlínea 2"),
            ("shader", "https://www.shadertoy.com/view/NfVGDm"),
            ("sistema", "Ñandutí 1"),
        ]
        .map(|(k, v)| (k.to_owned(), v.to_owned()));
        assert_eq!(fields, expected);
        // Without an error, the person writes the title.
        assert!(!error_address(&report("")).0.contains("title"));
    }

    #[test]
    fn a_huge_error_is_cut_to_fit_even_after_the_login_page() {
        for line in ["ERROR: ~/x.frag:98: 'ñ' : «»\n", "aaaaaaaaaaaaaaaaaaaaaaaa", "漢字"] {
            let (address, cut) = error_address(&report(&line.repeat(5000)));
            assert!(cut);
            let length = encode(&address).len();
            assert!((MAX_ADDRESS - 100..=MAX_ADDRESS).contains(&length), "{length}");
            let url = reqwest::Url::parse(&address).unwrap();
            let error = url.query_pairs().find(|(k, _)| k == "error").unwrap().1.into_owned();
            assert!(line.repeat(5000).starts_with(error.strip_suffix(CUT).unwrap()));
            assert!(address.contains("&sistema="), "the rest of the form is still there");
        }
    }

    #[test]
    fn the_forms_have_the_fields_the_app_fills() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.github/ISSUE_TEMPLATE");
        let form = std::fs::read_to_string(dir.join("error.yml")).unwrap();
        for field in ["error", "shader", "sistema"] {
            assert!(form.contains(&format!("id: {field}\n")), "{field}");
        }
        assert!(dir.join("idea.yml").exists());
    }

    #[test]
    fn a_shader_goes_by_its_link_only() {
        let shader = |id: &str, summary: &str| about(&About { id: id.into(), summary: summary.into() });
        assert_eq!(shader("NfVGDm", "3 pasadas"), "https://www.shadertoy.com/view/NfVGDm (3 pasadas)");
        assert_eq!(shader("local-0123", ""), "sin enlace a Shadertoy (código pegado, un archivo o el editor)");
    }

    #[test]
    fn names_the_system_and_the_graphics() {
        assert_eq!(system_name("ID=x\nPRETTY_NAME=\"YaguareteOS 43\"\n"), "YaguareteOS 43");
        assert_eq!(system_name(""), "desconocido");
        let list = "# x\n1002  AMD\n\t7550  Navi 48\n\t\t1002 0001  Sub\n10de  NVIDIA\n\t7551  Otra\n";
        assert_eq!(pci_name(list, "1002", "7550"), Some("Navi 48"));
        assert_eq!(pci_name(list, "1002", "7551"), None);
        assert_eq!(pci_name(list, "10de", "7551"), Some("Otra"));

        let drm = std::env::temp_dir().join(format!("stw-drm-{}", std::process::id()));
        for (name, vendor) in [("card1", "0x1002\n"), ("card1-DP-1", "0x9999\n")] {
            std::fs::create_dir_all(drm.join(name).join("device")).unwrap();
            std::fs::write(drm.join(name).join("device/vendor"), vendor).unwrap();
            std::fs::write(drm.join(name).join("device/device"), "0x7550\n").unwrap();
        }
        std::os::unix::fs::symlink("/bus/pci/drivers/amdgpu", drm.join("card1/device/driver")).unwrap();
        let found = gpus(&drm);
        std::fs::remove_dir_all(&drm).unwrap();
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(found[0].ends_with("(1002:7550, amdgpu)"), "{found:?}");
    }
}
