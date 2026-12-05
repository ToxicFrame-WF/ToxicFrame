use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Listener, Manager, State, WindowEvent};

const ID: &str = "tray";

#[derive(Default)]
pub struct CloseToTray(AtomicBool);

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn add_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = MenuBuilder::new(app)
        .item(&MenuItemBuilder::with_id("open", "Open ToxicFrame").build(app)?)
        .item(&MenuItemBuilder::with_id("quit", "Quit ToxicFrame").build(app)?)
        .build()?;
    let mut b = TrayIconBuilder::with_id(ID)
        .tooltip("ToxicFrame")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" => show_main(app),
            "quit" => quit_app(app),
            _ => {}
        })
        .on_tray_icon_event(|t, e| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = e
            {
                show_main(t.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        b = b.icon(icon.clone());
    }
    b.build(app)?;
    Ok(())
}

#[tauri::command]
pub fn set_close_to_tray(app: AppHandle, state: State<'_, CloseToTray>, on: bool) -> Result<(), String> {
    state.0.store(on, Ordering::Relaxed);
    if on && app.tray_by_id(ID).is_none() {
        add_tray(&app).map_err(|e| e.to_string())?;
    } else if !on {
        // the main window may be hidden in the tray: bring it back before the icon goes
        app.remove_tray_by_id(ID);
        show_main(&app);
    }
    Ok(())
}

/// Real quit: let the backend set the warframe.market status to invisible first (it answers
/// `app:quit-done`), but never wait more than 2 s.
fn quit_app(app: &AppHandle) {
    static QUITTING: AtomicBool = AtomicBool::new(false);
    if QUITTING.swap(true, Ordering::Relaxed) {
        return;
    }
    let (tx, rx) = std::sync::mpsc::channel();
    app.listen_any("app:quit-done", move |_| {
        let _ = tx.send(());
    });
    if app.emit_to("backend", "app:quit", ()).is_err() {
        return app.exit(0);
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = rx.recv_timeout(std::time::Duration::from_secs(2));
        app.exit(0);
    });
}

/// Main window X: hide to the tray, or quit (destroying the main window also ends the app,
/// which closes the hidden backend and the overlay with it).
pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    let app = window.app_handle();
    match event {
        WindowEvent::CloseRequested { api, .. }
            if app.state::<CloseToTray>().0.load(Ordering::Relaxed) =>
        {
            api.prevent_close();
            let _ = window.hide();
            if let Some(o) = app.get_webview_window("overlay") {
                let _ = o.hide();
            }
        }
        WindowEvent::Destroyed => quit_app(app),
        _ => {}
    }
}
