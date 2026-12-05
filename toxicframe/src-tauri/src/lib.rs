mod datafs;
mod eelog;
mod inventory;
mod migrate;
mod ocr;
mod screen;
mod procs;
mod secrets;
mod timefmt;
mod tray;
mod updates;
mod wsbridge;

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

pub fn run() {
    // before the Builder: no window (config windows included) exists yet to write to the data folder
    if let Some(base) = dirs::data_dir() {
        migrate::run(&base);
    }
    tauri::Builder::default()
        // first, per the plugin docs: a second launch brings the (maybe hidden) window back
        .plugin(tauri_plugin_single_instance::init(|app, _, _| tray::show_main(app)))
        .on_window_event(tray::on_window_event)
        .manage(tray::CloseToTray::default())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        // main window only: the overlay is placed by code, the backend is hidden
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_denylist(&["overlay", "backend"])
                // main starts hidden and the page shows it once drawn (no empty blue window)
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            datafs::data_dir,
            timefmt::system_hour12,
            datafs::fs_read_text,
            datafs::fs_write_text,
            datafs::fs_exists,
            datafs::fs_modified,
            datafs::fs_remove,
            datafs::fs_list,
            eelog::eelog_read,
            inventory::inventory_fetch,
            ocr::ocr_start,
            ocr::ocr_send,
            ocr::ocr_stop,
            screen::capture_area,
            screen::shot_box,
            screen::shot_release,
            screen::overlay_open,
            screen::overlay_close,
            screen::overlay_show,
            screen::overlay_clickable,
            screen::foreground_window,
            procs::proc_running,
            secrets::secret_get,
            secrets::secret_set,
            wsbridge::ws_open,
            wsbridge::ws_send,
            wsbridge::ws_close,
            updates::update_check,
            updates::update_install,
            tray::set_close_to_tray
        ])
        .manage(wsbridge::Sockets::default())
        .manage(ocr::OcrProc::default())
        .manage(updates::Pending::default())
        .setup(|app| {
            // the overlay window is made only while Warframe runs (backend overlay.ts)
            // fallback if the page never shows the main window (failed to load)
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(5));
                if let Some(w) = handle.get_webview_window("main") {
                    // shortcut: also shows a window closed to the tray within the first 5 s
                    if !w.is_visible().unwrap_or(true) {
                        let _ = w.show();
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running ToxicFrame");
}
