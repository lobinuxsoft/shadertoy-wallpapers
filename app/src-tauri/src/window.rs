//! The main window opens maximized the first time, and after that the way it was left:
//! maximized, full screen or at its own size. The state lives in `window.json` in the app's data
//! folder, so it outlives updates.
//!
//! It is read from GTK rather than through Tauri: Tauri only knows about full screen when the app
//! itself asked for it, not when KWin's menu or shortcut did, and under Wayland the size it reports
//! can include the shadow and title bar GTK draws, which would make the window grow on each start.
//!
//! The position is left to the desktop: Wayland neither tells it to apps nor lets them choose it.

use std::cell::{Cell, RefCell};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::Duration;

use gtk::gdk::WindowState;
use gtk::prelude::*;
use serde::{Deserialize, Serialize};
use tauri::{App, Runtime, WebviewWindowBuilder};

use crate::error::Result;

const LABEL: &str = "main";
/// Room for the title bar the desktop draws around a window, when shrinking it to fit a screen.
const TITLE_BAR: i32 = 40;
/// How long the window has to stay still before its state is saved. Besides sparing the disk
/// while it is being resized, this skips the in-between steps of a change: a window that opens
/// maximized shows up at its own size first, and X11 may report the new size before the new state.
const SETTLE: Duration = Duration::from_millis(500);

/// Sizes in GTK's logical pixels, without decorations: the window's own size, kept while it is
/// maximized or full screen so that it can go back to it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
struct State {
    width: i32,
    height: i32,
    maximized: bool,
    fullscreen: bool,
}

impl State {
    /// Shrinks the window to the largest of `screens` when it fits in none of them: the screen it
    /// was used on may be gone. Which one it opens on is up to the desktop.
    fn fitting(self, screens: &[(i32, i32)]) -> Self {
        let fits = |&(w, h): &(i32, i32)| self.width <= w && self.height <= h - TITLE_BAR;
        match screens.iter().max_by_key(|(w, h)| i64::from(*w) * i64::from(*h)) {
            Some((w, h)) if !screens.iter().any(fits) => {
                Self { width: self.width.min(*w), height: self.height.min(h - TITLE_BAR), ..self }
            }
            _ => self,
        }
    }
}

fn path() -> Result<PathBuf> {
    Ok(crate::paths::data_root()?.join("window.json"))
}

/// None when there is nothing usable, as on the first start.
fn load(path: &Path) -> Option<State> {
    let state: State = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    (state.width > 0 && state.height > 0).then_some(state)
}

/// Written aside and renamed, so that a session that ends halfway leaves the previous file whole.
fn save(path: &Path, state: State) -> Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let partial = path.with_extension("json.part");
    std::fs::write(&partial, serde_json::to_vec(&state)?)?;
    std::fs::rename(&partial, path)?;
    Ok(())
}

/// Opens the main window, described in `tauri.conf.json` (with `create: false`, so that Tauri
/// leaves it to this function). Meant for its `setup` hook, hence the error type.
pub fn open<R: Runtime>(app: &App<R>) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let config = app.config().app.windows.iter().find(|w| w.label == LABEL).ok_or(tauri::Error::WindowNotFound)?;
    let path = path()?;
    let first = State { width: config.width as i32, height: config.height as i32, maximized: true, fullscreen: false };
    let screens: Vec<(i32, i32)> = app
        .available_monitors()?
        .iter()
        .map(|m| m.work_area().size.to_logical::<i32>(m.scale_factor()).into())
        .collect();
    let state = load(&path).unwrap_or(first).fitting(&screens);
    let window = WebviewWindowBuilder::from_config(app.handle(), config)?
        .inner_size(state.width.into(), state.height.into())
        .maximized(state.maximized)
        .fullscreen(state.fullscreen && !state.maximized)
        .build()?;
    let window = window.gtk_window()?;
    if state.fullscreen && state.maximized {
        fullscreen_once_maximized(&window);
    }
    remember(&window, path, state);
    Ok(())
}

/// Opened full screen right away, the window would forget it was maximized underneath (KWin
/// ignores that request then) and leaving full screen would shrink it.
fn fullscreen_once_maximized(window: &gtk::ApplicationWindow) {
    let pending = Cell::new(true);
    window.connect_window_state_event(move |window, event| {
        if event.new_window_state().contains(WindowState::MAXIMIZED) && pending.replace(false) {
            window.fullscreen();
        }
        glib::Propagation::Proceed
    });
}

/// Saves the window's state shortly after each change, and when it closes.
fn remember(window: &gtk::ApplicationWindow, path: PathBuf, state: State) {
    let memory = Rc::new(Memory { path, saved: Cell::new(state), seen: Cell::new(state), timer: RefCell::new(None) });
    let on_resize = Rc::clone(&memory);
    window.connect_size_allocate(move |window, _| on_resize.look(window));
    let on_state = Rc::clone(&memory);
    window.connect_window_state_event(move |window, _| {
        on_state.look(window);
        glib::Propagation::Proceed
    });
    window.connect_destroy(move |_| memory.settle());
}

struct Memory {
    path: PathBuf,
    saved: Cell<State>,
    seen: Cell<State>,
    timer: RefCell<Option<glib::SourceId>>,
}

impl Memory {
    fn look(self: &Rc<Self>, window: &gtk::ApplicationWindow) {
        let Some(flags) = window.window().map(|w| w.state()) else { return };
        // A window on its way out says nothing about how the user left it.
        if flags.contains(WindowState::WITHDRAWN) {
            return;
        }
        let seen = observed(flags, window.size(), self.saved.get());
        if seen == self.seen.replace(seen) {
            return;
        }
        let memory = Rc::clone(self);
        let timer = glib::timeout_add_local_once(SETTLE, move || {
            // Already fired: there is nothing left to cancel.
            memory.timer.replace(None);
            memory.settle();
        });
        if let Some(previous) = self.timer.replace(Some(timer)) {
            previous.remove();
        }
    }

    fn settle(&self) {
        let state = self.seen.get();
        if state == self.saved.replace(state) {
            return;
        }
        if let Err(e) = save(&self.path, state) {
            eprintln!("could not save the window's state: {e}");
        }
    }
}

/// The state to remember for a window with these flags. Its size counts only when it is the
/// window's own: not maximized, full screen or snapped to a side of the screen.
fn observed(flags: WindowState, (width, height): (i32, i32), last: State) -> State {
    let maximized = flags.contains(WindowState::MAXIMIZED);
    let fullscreen = flags.contains(WindowState::FULLSCREEN);
    let snapped = flags.intersects(
        WindowState::TILED
            | WindowState::TOP_TILED
            | WindowState::RIGHT_TILED
            | WindowState::BOTTOM_TILED
            | WindowState::LEFT_TILED,
    );
    let (width, height) = if maximized || fullscreen || snapped { (last.width, last.height) } else { (width, height) };
    State { width, height, maximized, fullscreen }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    const LEFT: State = State { width: 1000, height: 700, maximized: false, fullscreen: false };

    #[test]
    fn comes_back_as_saved_and_ignores_a_broken_file() {
        let dir = std::env::temp_dir().join(format!("stw-window-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let path = dir.join("data/window.json");
        assert_eq!(load(&path), None, "first start");
        for state in [LEFT, State { maximized: true, ..LEFT }, State { fullscreen: true, ..LEFT }] {
            save(&path, state).unwrap();
            assert_eq!(load(&path), Some(state));
        }
        for broken in ["", "{\"width\":", "{}", r#"{"width":0,"height":-5,"maximized":false,"fullscreen":false}"#] {
            std::fs::write(&path, broken).unwrap();
            assert_eq!(load(&path), None, "{broken}");
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_the_windows_own_size_while_it_fills_the_screen() {
        let screen = (1920, 1080);
        assert_eq!(observed(WindowState::FOCUSED, (900, 600), LEFT), State { width: 900, height: 600, ..LEFT });
        assert_eq!(observed(WindowState::MAXIMIZED, screen, LEFT), State { maximized: true, ..LEFT });
        assert_eq!(observed(WindowState::FULLSCREEN, screen, LEFT), State { fullscreen: true, ..LEFT });
        assert_eq!(
            observed(WindowState::FULLSCREEN | WindowState::MAXIMIZED, screen, LEFT),
            State { fullscreen: true, maximized: true, ..LEFT }
        );
        assert_eq!(observed(WindowState::LEFT_TILED, (960, 1080), LEFT), LEFT);
    }

    #[test]
    fn shrinks_only_when_no_screen_can_hold_it() {
        let big = State { width: 2200, height: 1200, ..LEFT };
        assert_eq!(big.fitting(&[(1280, 800), (2560, 1440)]), big);
        assert_eq!(big.fitting(&[(1280, 800), (1920, 1080)]), State { width: 1920, height: 1040, ..big });
        // The default size on a handheld at 200 %.
        assert_eq!(State { width: 1200, height: 800, ..LEFT }.fitting(&[(1280, 800)]).height, 760);
        assert_eq!(big.fitting(&[]), big);
    }
}
