//! Per-panel overlay windows (`panel-recommend`, `panel-rewards`, `panel-riven`, and
//! `panel-rivenNew` for the new roll on the riven confirm screen).
use serde::Serialize;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const NAMES: [&str; 4] = ["recommend", "rewards", "riven", "rivenNew"];
/// HWND of the window that had focus when the mouse was taken (isize: HWND is not Send).
static GAME: Mutex<Option<isize>> = Mutex::new(None);
/// Panels whose click-through is currently off.
static TAKEN: Mutex<Vec<String>> = Mutex::new(Vec::new());
static MOVE_GEN: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize, Clone)]
struct Moved {
    name: String,
    x: i32,
    y: i32,
}
#[derive(Serialize, Clone)]
struct Blur {
    name: String,
}

pub fn valid(name: &str) -> bool {
    NAMES.contains(&name)
}

fn label(name: &str) -> Result<String, String> {
    if valid(name) { Ok(format!("panel-{name}")) } else { Err(format!("unknown panel {name}")) }
}

fn win(app: &AppHandle, name: &str) -> Result<tauri::WebviewWindow, String> {
    app.get_webview_window(&label(name)?).ok_or_else(|| format!("panel {name} is not open"))
}

/// Creates the hidden panel window if missing; true if just created.
/// Async: creating a window from a sync command deadlocks on Windows.
// Tauri's defaults plus no background throttling: Chromium slows timers in hidden windows to
// once a minute after 5 minutes, which froze the hidden backend's screen checks
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows";

#[tauri::command]
pub async fn panel_open(app: AppHandle, name: String) -> Result<bool, String> {
    let l = label(&name)?;
    if app.get_webview_window(&l).is_some() {
        return Ok(false);
    }
    let w = WebviewWindowBuilder::new(&app, &l, WebviewUrl::App(format!("index.html#panel={name}").into()))
        .title(format!("ToxicFrame {name}"))
        .inner_size(400.0, 300.0)
        .visible(false)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        // the same args as tauri.conf.json's windows: WebView2 refuses a second set
        .additional_browser_args(BROWSER_ARGS)
        .build()
        .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE};
        if let Ok(h) = w.hwnd() {
            let _ = SetWindowDisplayAffinity(HWND(h.0), WDA_EXCLUDEFROMCAPTURE);
        }
        set_through(&w, true);
    }
    let handle = app.clone();
    w.on_window_event(move |ev| match ev {
        // only a clickable panel can be dragged: moves made by panel_place are not the player's
        WindowEvent::Moved(p) if TAKEN.lock().is_ok_and(|t| t.contains(&name)) => {
            // report once the drag has been still for ~300 ms
            let gen = MOVE_GEN.fetch_add(1, Ordering::SeqCst) + 1;
            let (h, n, p) = (handle.clone(), name.clone(), *p);
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(300));
                if MOVE_GEN.load(Ordering::SeqCst) == gen {
                    let _ = h.emit("panel:moved", Moved { name: n, x: p.x, y: p.y });
                }
            });
        }
        WindowEvent::Focused(false) => {
            // focus moving to another clickable panel (the two riven cards) is not a blur
            let (h, n) = (handle.clone(), name.clone());
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(100));
                if !front_is_taken(&h) {
                    let _ = h.emit("panel:blur", Blur { name: n });
                }
            });
        }
        _ => {}
    });
    Ok(true)
}

#[tauri::command]
pub fn panel_close(app: AppHandle, name: String) -> Result<(), String> {
    match app.get_webview_window(&label(&name)?) {
        Some(w) => w.destroy().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Shows without activating, so the game keeps focus.
#[tauri::command]
pub fn panel_show(app: AppHandle, name: String) -> Result<(), String> {
    let w = win(&app, &name)?;
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        let h = w.hwnd().map_err(|e| e.to_string())?;
        let _ = ShowWindow(HWND(h.0), SW_SHOWNOACTIVATE);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        w.show().map_err(|e| e.to_string()) // shortcut: plain show, may take focus on some Linux WMs
    }
}

#[tauri::command]
pub fn panel_hide(app: AppHandle, name: String) -> Result<(), String> {
    let w = win(&app, &name)?;
    // raw, like panel_show: Tauri never saw the raw show, thinks the window is hidden and
    // skips its own hide (the panel stayed on screen)
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
        let h = w.hwnd().map_err(|e| e.to_string())?;
        let _ = ShowWindow(HWND(h.0), SW_HIDE);
        Ok(())
    }
    #[cfg(not(windows))]
    {
        w.hide().map_err(|e| e.to_string())
    }
}

/// `visible`: the panel shows in screenshots and streams (Discord); else it is left out of
/// every capture, the app's own screen reads included.
#[tauri::command]
pub fn panel_capture(app: AppHandle, name: String, visible: bool) -> Result<(), String> {
    let w = win(&app, &name)?;
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE};
        let h = w.hwnd().map_err(|e| e.to_string())?;
        SetWindowDisplayAffinity(HWND(h.0), if visible { WDA_NONE } else { WDA_EXCLUDEFROMCAPTURE })
            .map_err(|e| e.to_string())
    }
    #[cfg(not(windows))]
    {
        let _ = (w, visible);
        Ok(())
    }
}

/// Physical px, screen coordinates.
#[tauri::command]
pub fn panel_place(app: AppHandle, name: String, x: i32, y: i32, w: u32, h: u32) -> Result<(), String> {
    use tauri::{PhysicalPosition, PhysicalSize};
    let win = win(&app, &name)?;
    win.set_size(PhysicalSize::new(w, h)).map_err(|e| e.to_string())?;
    win.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())
}

/// Whether the front window is one of the panels that currently have the mouse.
fn front_is_taken(app: &AppHandle) -> bool {
    #[cfg(windows)]
    unsafe {
        let fg = windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow();
        let taken = TAKEN.lock().map(|t| t.clone()).unwrap_or_default();
        taken.iter().filter_map(|n| win(app, n).ok()).any(|w| w.hwnd().is_ok_and(|h| h.0 == fg.0))
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        false
    }
}

#[cfg(windows)]
unsafe fn set_through(w: &tauri::WebviewWindow, through: bool) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_LAYERED, WS_EX_TRANSPARENT,
    };
    // not Tauri's set_ignore_cursor_events: it re-applies Tauri's own visibility flag (see screen.rs)
    let Ok(h) = w.hwnd() else { return };
    let h = HWND(h.0);
    let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
    let on = (WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0) as isize;
    SetWindowLongPtrW(h, GWL_EXSTYLE, if through { ex | on } else { ex & !(WS_EX_TRANSPARENT.0 as isize) });
}

#[cfg(windows)]
/// Foreground hand-over via AttachThreadInput (plain SetForegroundWindow never works from a
/// hotkey; owner-tested in the S1 spike).
unsafe fn focus(target: windows::Win32::Foundation::HWND) -> bool {
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::Input::KeyboardAndMouse::SetFocus;
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, SetForegroundWindow,
    };
    let (me, fg) = (GetCurrentThreadId(), GetWindowThreadProcessId(GetForegroundWindow(), None));
    let attached = fg != 0 && fg != me && AttachThreadInput(me, fg, true).as_bool();
    let _ = BringWindowToTop(target);
    let ok = SetForegroundWindow(target).as_bool();
    let _ = SetFocus(Some(target));
    if attached {
        let _ = AttachThreadInput(me, fg, false);
    }
    ok
}

/// Remembers the foreground window, makes the panels clickable and focuses the first one.
#[tauri::command]
pub fn panel_take_mouse(app: AppHandle, names: Vec<String>) -> Result<bool, String> {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
        let wins: Vec<_> = names.iter().filter_map(|n| win(&app, n).ok()).collect();
        let Some(first) = wins.first() else { return Ok(false) };
        let fg = GetForegroundWindow();
        let mine = HWND(first.hwnd().map_err(|e| e.to_string())?.0);
        if fg != mine && !wins.iter().any(|w| w.hwnd().is_ok_and(|h| h.0 == fg.0)) {
            *GAME.lock().unwrap() = Some(fg.0 as isize);
        }
        for w in &wins {
            set_through(w, false);
        }
        *TAKEN.lock().unwrap() = names;
        Ok(focus(mine))
    }
    #[cfg(not(windows))]
    {
        let _ = (app, names);
        Err("not supported".into())
    }
}

/// Click-through again and focus back on the remembered window.
#[tauri::command]
pub fn panel_give_back(app: AppHandle) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::Foundation::HWND;
        let names = std::mem::take(&mut *TAKEN.lock().unwrap());
        for n in names {
            if let Ok(w) = win(&app, &n) {
                set_through(&w, true);
            }
        }
        if let Some(h) = GAME.lock().unwrap().take() {
            focus(HWND(h as *mut _));
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Err("not supported".into())
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn names() {
        assert!(super::valid("riven") && super::valid("rivenNew") && !super::valid("main"));
        assert_eq!(super::label("rewards").unwrap(), "panel-rewards");
    }

    #[test]
    fn browser_args_match_config() {
        // WebView2 fails to make a panel whose args differ from the first window's
        let conf = include_str!("../tauri.conf.json");
        let want = format!("\"additionalBrowserArgs\": \"{}\"", super::BROWSER_ARGS);
        assert_eq!(conf.matches(&want).count(), 2);
    }
}
