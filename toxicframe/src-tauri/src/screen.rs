use serde::Serialize;

/// Intersects a request with a monitor rect; returns (x, y, w, h) relative to the monitor.
#[allow(clippy::too_many_arguments)]
pub fn clamp(x: i32, y: i32, w: u32, h: u32, mx: i32, my: i32, mw: u32, mh: u32) -> Option<(u32, u32, u32, u32)> {
    let (x0, y0) = (x.max(mx), y.max(my));
    let x1 = (x as i64 + w as i64).min(mx as i64 + mw as i64);
    let y1 = (y as i64 + h as i64).min(my as i64 + mh as i64);
    if x1 <= x0 as i64 || y1 <= y0 as i64 {
        return None;
    }
    Some(((x0 - mx) as u32, (y0 - my) as u32, (x1 - x0 as i64) as u32, (y1 - y0 as i64) as u32))
}

use image::RgbaImage;
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

const MAX_SHOTS: usize = 4;
const SHOT_TTL: Duration = Duration::from_secs(60);
static SHOTS: LazyLock<Mutex<(u32, HashMap<u32, (Instant, RgbaImage)>)>> =
    LazyLock::new(|| Mutex::new((0, HashMap::new())));

#[derive(Serialize)]
pub struct ShotInfo {
    pub id: u32,
    pub width: u32,
    pub height: u32,
}

/// Crops a (clamped) box, enlarges it by `factor` (Lanczos3, like Electron's 'best') and optionally
/// inverts it to dark-on-light grey (same weights as Electron's `inverted`).
pub fn crop_scale_invert(img: &RgbaImage, x: u32, y: u32, w: u32, h: u32, factor: u32, invert: bool) -> RgbaImage {
    let c = image::imageops::crop_imm(img, x, y, w, h).to_image();
    let mut out = if factor > 1 {
        image::imageops::resize(&c, c.width() * factor, c.height() * factor, image::imageops::FilterType::Lanczos3)
    } else {
        c
    };
    if invert {
        for p in out.pixels_mut() {
            let g = 255 - (p[2] as f32 * 0.11 + p[1] as f32 * 0.59 + p[0] as f32 * 0.3).round() as u8;
            p.0 = [g, g, g, p[3]];
        }
    }
    out
}

/// Captures a physical-pixel area (on the monitor holding its top-left) once and keeps it in
/// memory (max 4 shots, 60 s) for `shot_box` to crop from. Release with `shot_release`.
#[tauri::command]
pub async fn capture_area(x: i32, y: i32, w: u32, h: u32) -> Result<ShotInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let e = |e: xcap::XCapError| e.to_string();
        let mons = xcap::Monitor::all().map_err(e)?;
        let m = mons
            .iter()
            .find(|m| {
                let (mx, my) = (m.x().unwrap_or(0), m.y().unwrap_or(0));
                x >= mx && y >= my && x < mx + m.width().unwrap_or(0) as i32 && y < my + m.height().unwrap_or(0) as i32
            })
            .ok_or("no monitor contains the region")?;
        let (mx, my) = (m.x().map_err(e)?, m.y().map_err(e)?);
        let (rx, ry, cw, ch) = clamp(x, y, w, h, mx, my, m.width().map_err(e)?, m.height().map_err(e)?)
            .ok_or("empty region")?;
        let img = m.capture_image().map_err(e)?;
        let area = image::imageops::crop_imm(&img, rx, ry, cw, ch).to_image();
        let mut g = SHOTS.lock().map_err(|e| e.to_string())?;
        g.1.retain(|_, (t, _)| t.elapsed() < SHOT_TTL);
        while g.1.len() >= MAX_SHOTS {
            let oldest = *g.1.iter().min_by_key(|(_, (t, _))| *t).map(|(k, _)| k).ok_or("no shots")?;
            g.1.remove(&oldest);
        }
        g.0 += 1;
        let id = g.0;
        let info = ShotInfo { id, width: area.width(), height: area.height() };
        g.1.insert(id, (Instant::now(), area));
        Ok(info)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Writes a box of a stored shot (coordinates relative to the shot) as a PNG in the OCR temp
/// folder, enlarged by `scale` and optionally inverted; returns the file path.
#[tauri::command]
pub async fn shot_box(id: u32, x: u32, y: u32, w: u32, h: u32, scale: u32, invert: bool, name: String) -> Result<String, String> {
    if name.is_empty() || name.contains(['/', '\\', ':']) || !name.ends_with(".png") {
        return Err("bad file name".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let part = {
            let g = SHOTS.lock().map_err(|e| e.to_string())?;
            let img = &g.1.get(&id).ok_or("shot expired")?.1;
            let (cx, cy, cw, ch) = clamp(x as i32, y as i32, w, h, 0, 0, img.width(), img.height()).ok_or("empty box")?;
            crop_scale_invert(img, cx, cy, cw, ch, scale.clamp(1, 4), invert)
        };
        let dir = std::env::temp_dir().join("toxicframe-ocr");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let out = dir.join(name);
        part.save(&out).map_err(|e| e.to_string())?;
        Ok(out.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn shot_release(id: u32) {
    if let Ok(mut g) = SHOTS.lock() {
        g.1.remove(&id);
    }
}

/// Creates the hidden overlay window if it is missing; true if it was just created. It only
/// exists while Warframe runs: even hidden, its webview costs ~70 MB.
/// Async: creating a window from a sync command deadlocks on Windows.
#[tauri::command]
pub async fn overlay_open(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
    if app.get_webview_window("overlay").is_some() {
        return Ok(false);
    }
    // Built in code, not tauri.conf.json: a transparent window declared in the config
    // clashes with the other config windows' WebView2 environment (error 0x8007139F).
    WebviewWindowBuilder::new(&app, "overlay", WebviewUrl::App("index.html#overlay".into()))
        .title("ToxicFrame overlay")
        .inner_size(400.0, 300.0)
        .visible(false)
        .transparent(true)
        .decorations(false)
        // Windows draws a 1px border + shadow around undecorated windows (the grey frame)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(true)
}

/// Closes the overlay window (frees its webview); no-op if it is not open.
#[tauri::command]
pub fn overlay_close(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    match app.get_webview_window("overlay") {
        Some(w) => w.destroy().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Shows the overlay window without activating it (never takes focus from the game).
#[tauri::command]
pub fn overlay_show(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    let w = app.get_webview_window("overlay").ok_or("no overlay window")?;
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNOACTIVATE};
        let h = w.hwnd().map_err(|e| e.to_string())?;
        unsafe {
            let _ = ShowWindow(HWND(h.0), SW_SHOWNOACTIVATE);
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        w.show().map_err(|e| e.to_string()) // shortcut: plain show, may take focus on some Linux WMs
    }
}

/// Makes the overlay clickable or click-through. Not Tauri's set_ignore_cursor_events: that
/// re-applies Tauri's own visibility flag, which still says "hidden" because overlay_show
/// bypasses it, so every Ctrl+Tab hid the panel.
#[tauri::command]
pub fn overlay_clickable(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    use tauri::Manager;
    let w = app.get_webview_window("overlay").ok_or("no overlay window")?;
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{
            GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_LAYERED, WS_EX_TRANSPARENT,
        };
        let h = HWND(w.hwnd().map_err(|e| e.to_string())?.0);
        unsafe {
            let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
            let through = (WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0) as isize;
            let next = if on { ex & !(WS_EX_TRANSPARENT.0 as isize) } else { ex | through };
            SetWindowLongPtrW(h, GWL_EXSTYLE, next);
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        w.set_ignore_cursor_events(!on).map_err(|e| e.to_string())
    }
}

#[derive(Serialize)]
pub struct Foreground {
    pub process: String,
    /// Client area [x, y, w, h] in physical screen pixels.
    pub rect: Option<[i32; 4]>,
}

/// Foreground window's process name and client rect. Non-Windows: None.
#[tauri::command]
pub fn foreground_window() -> Option<Foreground> {
    #[cfg(not(windows))]
    {
        None // shortcut: no xdotool on Linux yet
    }
    #[cfg(windows)]
    {
        use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
        use windows::Win32::Foundation::{POINT, RECT};
        use windows::Win32::Graphics::Gdi::ClientToScreen;
        use windows::Win32::UI::WindowsAndMessaging::{GetClientRect, GetForegroundWindow, GetWindowThreadProcessId};
        unsafe {
            let h = GetForegroundWindow();
            if h.0.is_null() {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid));
            let pid = Pid::from_u32(pid);
            let mut sys = System::new().ok()?;
            sys.refresh_processes_specifics(ProcessesToUpdate::Some(&[pid]), true, ProcessRefreshKind::nothing());
            let process = sys.process(pid)?.name().to_string_lossy().into_owned();
            let (mut r, mut p) = (RECT::default(), POINT::default());
            let rect = (GetClientRect(h, &mut r).is_ok() && ClientToScreen(h, &mut p).as_bool())
                .then_some([p.x, p.y, r.right, r.bottom]);
            Some(Foreground { process, rect })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{clamp, crop_scale_invert};
    use image::{Rgba, RgbaImage};

    #[test]
    fn crop_scale_invert_works() {
        let mut img = RgbaImage::from_pixel(4, 4, Rgba([255, 255, 255, 255]));
        img.put_pixel(1, 1, Rgba([0, 0, 0, 255]));
        let plain = crop_scale_invert(&img, 1, 1, 2, 2, 1, false);
        assert_eq!((plain.width(), plain.height()), (2, 2));
        assert_eq!(plain.get_pixel(0, 0).0, [0, 0, 0, 255]);
        let big = crop_scale_invert(&img, 1, 1, 2, 2, 2, false);
        assert_eq!((big.width(), big.height()), (4, 4));
        let inv = crop_scale_invert(&img, 1, 1, 2, 2, 1, true);
        assert_eq!(inv.get_pixel(0, 0).0, [255, 255, 255, 255]);
        assert_eq!(inv.get_pixel(1, 1).0, [0, 0, 0, 255]);
    }

    #[test]
    fn clamps_to_monitor() {
        assert_eq!(clamp(100, 100, 50, 50, 0, 0, 1920, 1080), Some((100, 100, 50, 50)));
        assert_eq!(clamp(1900, 1000, 100, 100, 0, 0, 1920, 1080), Some((1900, 1000, 20, 80)));
        assert_eq!(clamp(-50, 10, 100, 20, 0, 0, 1920, 1080), Some((0, 10, 50, 20)));
        assert_eq!(clamp(2000, 0, 10, 10, 0, 0, 1920, 1080), None);
        assert_eq!(clamp(2000, 100, 50, 50, 1920, 0, 1920, 1080), Some((80, 100, 50, 50)));
    }
}
