//! The Shadertoy API key lives in the system keyring (KWallet / Secret Service), never on disk.

use keyring::Entry;

use crate::error::{Error, Result};

const SERVICE: &str = "ar.lobinux.shadertoywallpapers";
const ACCOUNT: &str = "shadertoy-api-key";

fn entry() -> Result<Entry> {
    Ok(Entry::new(SERVICE, ACCOUNT)?)
}

pub fn save(key: &str) -> Result<()> {
    let key = key.trim();
    if key.is_empty() || key.len() > 64 || !key.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err(Error::InvalidKey);
    }
    entry()?.set_password(key)?;
    Ok(())
}

pub fn load() -> Result<String> {
    match entry()?.get_password() {
        Ok(key) => Ok(key),
        Err(keyring::Error::NoEntry) => Err(Error::MissingKey),
        Err(e) => Err(e.into()),
    }
}

pub fn clear() -> Result<()> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}
