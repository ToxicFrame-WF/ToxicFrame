use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const BASE: &str = "https://github.com/ToxicFrame-WF/ToxicFrame/releases/download/updater";

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(serde::Serialize)]
pub struct Found {
    version: String,
    notes: Option<String>,
    date: Option<String>,
}

/// Only these two fixed feeds exist; the page picks one by name.
fn feed_url(channel: &str) -> Result<String, String> {
    match channel {
        "stable" | "beta" => Ok(format!("{BASE}/{channel}.json")),
        _ => Err("unknown update channel".into()),
    }
}

#[tauri::command]
pub async fn update_check(
    app: AppHandle,
    pending: State<'_, Pending>,
    channel: String,
) -> Result<Option<Found>, String> {
    let url = feed_url(&channel)?.parse().map_err(|e| format!("{e}"))?;
    let update = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let found = update.as_ref().map(|u| Found {
        version: u.version.clone(),
        notes: u.body.clone(),
        date: u.date.map(|d| d.to_string()),
    });
    *pending.0.lock().unwrap() = update;
    Ok(found)
}

/// Installs the update the last `update_check` found.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    let update = app
        .state::<Pending>()
        .0
        .lock()
        .unwrap()
        .take()
        .ok_or("no update found")?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::feed_url;

    #[test]
    fn channel_maps_to_fixed_url() {
        assert!(feed_url("stable").unwrap().ends_with("/updater/stable.json"));
        assert!(feed_url("beta").unwrap().ends_with("/updater/beta.json"));
        assert!(feed_url("https://evil.example/x.json").is_err());
    }
}
