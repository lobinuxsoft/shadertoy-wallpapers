//! Where the app keeps its data: `$XDG_DATA_HOME/shadertoy-wallpapers/`.

use std::path::PathBuf;

use crate::error::{Error, Result};

#[cfg(test)]
thread_local! {
    /// Tests point the app at a temporary folder instead of the real one.
    pub static OVERRIDE: std::cell::RefCell<Option<PathBuf>> = const { std::cell::RefCell::new(None) };
}

pub fn data_root() -> Result<PathBuf> {
    #[cfg(test)]
    if let Some(dir) = OVERRIDE.with(|o| o.borrow().clone()) {
        return Ok(dir);
    }
    let data = dirs::data_dir().ok_or(Error::NoDataDir)?;
    Ok(data.join("shadertoy-wallpapers"))
}
