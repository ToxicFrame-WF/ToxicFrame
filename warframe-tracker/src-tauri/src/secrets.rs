//! OS credential store (Windows Credential Manager) for the warframe.market token.
const SERVICE: &str = "com.toxicframe.app";

fn entry(name: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn secret_get(name: String) -> Result<Option<String>, String> {
    match entry(&name)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// `None` deletes the entry (deleting a missing one is fine).
#[tauri::command]
pub fn secret_set(name: String, value: Option<String>) -> Result<(), String> {
    let e = entry(&name)?;
    let r = match value {
        Some(v) => e.set_password(&v),
        None => e.delete_credential(),
    };
    match r {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
