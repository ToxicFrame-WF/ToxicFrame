fn main() {
    // Generates allow-<command> permissions so capabilities can grant them per window.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "data_dir",
            "fs_read_text",
            "fs_write_text",
            "fs_exists",
            "fs_modified",
            "fs_remove",
            "fs_list",
            "eelog_read",
            "inventory_fetch",
            "ocr_start",
            "ocr_send",
            "ocr_stop",
            "capture_area",
            "shot_box",
            "shot_release",
            "overlay_open",
            "overlay_close",
            "overlay_show",
            "overlay_clickable",
            "foreground_window",
            "proc_running",
            "secret_get",
            "secret_set",
            "ws_open",
            "ws_send",
            "ws_close",
            "update_check",
            "update_install",
            "set_close_to_tray",
        ]),
    ))
    .expect("tauri build failed");
}
