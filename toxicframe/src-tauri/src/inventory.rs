/// Runs the helper's inventory fetch. Ok = JSON text; Err = exit code only
/// (1 not running, 2 open failed, 3 no session, 4 rejected, 5 network, 6 unsupported platform, 7 task failed).
/// The error message is dropped on purpose: it never reaches the frontend.
#[tauri::command]
pub async fn inventory_fetch() -> Result<String, i32> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(|| toxicframe_helper::inventory::fetch_inventory(false))
            .await
            .map_err(|_| 7)?
            .map(|v| v.to_string())
            .map_err(|(code, msg)| {
                // the helper keeps msg free of the session string
                eprintln!("Inventory refresh failed ({code}): {msg}");
                code
            })
    }
    #[cfg(not(windows))]
    {
        Err(6)
    }
}
