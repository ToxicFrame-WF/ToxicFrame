use std::io::Write;
use std::sync::Mutex;
use tauri::{AppHandle, State};

#[derive(Default)]
pub struct OcrProc(Mutex<Option<OcrChild>>);

#[allow(dead_code)] // id/child are only read on Windows
struct OcrChild {
    id: u64,
    stdin: std::process::ChildStdin,
    child: std::process::Child,
}

#[cfg(windows)]
const SCRIPT: &str = include_str!("../ocr.ps1");

/// Lines go to the script's stdin one per request; embedded newlines would split a request.
fn clean_line(s: &str) -> Option<String> {
    let t = s.trim_end_matches(['\r', '\n']);
    if t.contains(['\r', '\n']) {
        None
    } else {
        Some(t.to_string())
    }
}

/// Spawns the bundled OCR script (nothing else can run). Replaces a previous child.
/// Events: `ocr-line` payload [id, line] (first line is {"ready":true}), `ocr-exit` payload id.
#[tauri::command]
pub fn ocr_start(app: AppHandle, state: State<OcrProc>) -> Result<(), String> {
    #[cfg(not(windows))]
    {
        let _ = (&app, &state); // shortcut: Windows OCR only; Linux tesseract/xdotool is a later step
        Err("OCR is Windows-only".into())
    }
    #[cfg(windows)]
    {
        use std::io::{BufRead, BufReader};
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        use tauri::Emitter;
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
        let dir = std::env::temp_dir().join("toxicframe-ocr");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let file = dir.join("ocr.ps1");
        std::fs::write(&file, SCRIPT).map_err(|e| e.to_string())?;
        let mut child = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(&file)
            .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        let id = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let stdout = child.stdout.take().ok_or("no stdout")?;
        let stdin = child.stdin.take().ok_or("no stdin")?;
        if let Some(mut old) = state.0.lock().unwrap().replace(OcrChild { id, stdin, child }) {
            let _ = old.child.kill();
        }
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let _ = app.emit("ocr-line", (id, line));
            }
            let _ = app.emit("ocr-exit", id);
        });
        Ok(())
    }
}

/// Writes one request line (PNG path, `::rect` or `::fg`). Errors if no child is running.
#[tauri::command]
pub fn ocr_send(state: State<OcrProc>, line: String) -> Result<(), String> {
    let line = clean_line(&line).ok_or("line contains a newline")?;
    let mut g = state.0.lock().unwrap();
    let c = g.as_mut().ok_or("OCR not running")?;
    writeln!(c.stdin, "{line}").and_then(|_| c.stdin.flush()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn ocr_stop(state: State<OcrProc>) {
    if let Some(mut c) = state.0.lock().unwrap().take() {
        let _ = c.child.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::clean_line;
    #[test]
    fn rejects_embedded_newlines() {
        assert_eq!(clean_line("a.png\n").as_deref(), Some("a.png"));
        assert_eq!(clean_line("a\nb"), None);
    }
}
