//! Secrets in the OS credential store via the keyring crate.
//! On macOS each secret is a Keychain "generic password" with
//!   service = "grok-overlay", account = "xai_api_key" | "canvas_token".
//! install.sh writes the same items with:
//!   security add-generic-password -s grok-overlay -a xai_api_key -w <key>
//! Secret values are never sent to the web UI; it only learns whether one is set.

pub const SERVICE: &str = "grok-overlay";
pub const XAI_API_KEY: &str = "xai_api_key";
pub const CANVAS_TOKEN: &str = "canvas_token";

fn entry(name: &str) -> Result<keyring::Entry, String> {
    if name != XAI_API_KEY && name != CANVAS_TOKEN {
        return Err(format!("unknown secret '{name}'"));
    }
    keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string())
}

pub fn get(name: &str) -> Result<Option<String>, String> {
    match entry(name)?.get_password() {
        Ok(v) if !v.trim().is_empty() => Ok(Some(v.trim().to_string())),
        Ok(_) | Err(keyring::Error::NoEntry) => {
            // Developer fallback: environment variables (never written anywhere).
            let env = match name {
                XAI_API_KEY => "XAI_API_KEY",
                _ => "CANVAS_TOKEN",
            };
            Ok(std::env::var(env).ok().filter(|v| !v.trim().is_empty()))
        }
        Err(e) => Err(format!("Keychain read failed: {e}")),
    }
}

pub fn set(name: &str, value: &str) -> Result<(), String> {
    let v = value.trim();
    if v.is_empty() {
        return Err("value is empty".into());
    }
    entry(name)?.set_password(v).map_err(|e| format!("Keychain write failed: {e}"))
}

pub fn delete(name: &str) -> Result<(), String> {
    match entry(name)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Keychain delete failed: {e}")),
    }
}

pub fn is_set(name: &str) -> bool {
    matches!(get(name), Ok(Some(_)))
}
