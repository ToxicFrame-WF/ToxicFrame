//! Async-safe file access scoped to the app data dir. Paths come from the webview: untrusted.
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Manager};

/// Resolve `path` (absolute or relative to `root`), normalise `..` lexically, require it inside `root`.
pub fn resolve(root: &Path, path: &str) -> Result<PathBuf, String> {
    let p = Path::new(path);
    let joined = if p.is_absolute() { p.to_path_buf() } else { root.join(p) };
    let mut out = PathBuf::new();
    for c in joined.components() {
        match c {
            Component::ParentDir => {
                if !out.pop() {
                    return Err("path outside data dir".into());
                }
            }
            Component::CurDir => {}
            c => out.push(c.as_os_str()),
        }
    }
    let mut root_n = PathBuf::new();
    for c in root.components() {
        if c != Component::CurDir {
            root_n.push(c.as_os_str());
        }
    }
    // Path::starts_with compares whole components (case-sensitive; the data dir is canonical case).
    if out.starts_with(&root_n) {
        Ok(out)
    } else {
        Err("path outside data dir".into())
    }
}

static SEQ: AtomicU64 = AtomicU64::new(0);

/// Atomic write: temp file in the same folder, sync, rename. `before_rename` is a test hook.
pub fn atomic_write(
    target: &Path,
    text: &str,
    before_rename: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    let dir = target.parent().ok_or("no parent dir")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let name = target.file_name().ok_or("no file name")?.to_string_lossy();
    let tmp = dir.join(format!(
        ".{}.{}.{}.tmp",
        name,
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let res = (|| {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        f.flush().map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
        drop(f);
        before_rename()?;
        fs::rename(&tmp, target).map_err(|e| e.to_string())
    })();
    if res.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    res
}

fn root(app: &AppHandle) -> Result<PathBuf, String> {
    // Roaming AppData on Windows (~/.local/share on Linux), not the bundle-identifier folder.
    let d = crate::migrate::data_root(&app.path().data_dir().map_err(|e| e.to_string())?);
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

#[tauri::command]
pub fn data_dir(app: AppHandle) -> Result<String, String> {
    Ok(root(&app)?.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn fs_read_text(app: AppHandle, path: String) -> Result<Option<String>, String> {
    let p = resolve(&root(&app)?, &path)?;
    match fs::read_to_string(p) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn fs_write_text(app: AppHandle, path: String, text: String) -> Result<(), String> {
    let p = resolve(&root(&app)?, &path)?;
    atomic_write(&p, &text, || Ok(()))
}

#[tauri::command]
pub async fn fs_exists(app: AppHandle, path: String) -> Result<bool, String> {
    Ok(resolve(&root(&app)?, &path)?.exists())
}

/// Modification time in ms since the epoch; None when the file is missing.
#[tauri::command]
pub async fn fs_modified(app: AppHandle, path: String) -> Result<Option<f64>, String> {
    match fs::metadata(resolve(&root(&app)?, &path)?) {
        Ok(m) => {
            let t = m.modified().map_err(|e| e.to_string())?;
            let ms = t
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs_f64() * 1000.0)
                .unwrap_or(0.0);
            Ok(Some(ms))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn fs_remove(app: AppHandle, path: String) -> Result<(), String> {
    match fs::remove_file(resolve(&root(&app)?, &path)?) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn fs_list(app: AppHandle, dir: String) -> Result<Vec<String>, String> {
    let rd = match fs::read_dir(resolve(&root(&app)?, &dir)?) {
        Ok(r) => r,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.to_string()),
    };
    Ok(rd
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("tf-datafs-{}-{}", n, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn write_replaces_content() {
        let d = tmpdir("a");
        let t = d.join("sub").join("x.json");
        atomic_write(&t, "old old old", || Ok(())).unwrap();
        atomic_write(&t, "new", || Ok(())).unwrap();
        assert_eq!(fs::read_to_string(&t).unwrap(), "new");
    }

    #[test]
    fn interrupted_write_keeps_old_and_cleans_temp() {
        let d = tmpdir("b");
        let t = d.join("x.json");
        atomic_write(&t, "old", || Ok(())).unwrap();
        assert!(atomic_write(&t, "new", || Err("boom".into())).is_err());
        assert_eq!(fs::read_to_string(&t).unwrap(), "old");
        let names: Vec<_> = fs::read_dir(&d).unwrap().flatten().collect();
        assert_eq!(names.len(), 1);
    }

    #[test]
    fn scope_check() {
        let root = tmpdir("c");
        assert!(resolve(&root, r"..\..\x").is_err());
        assert!(resolve(&root, "../x").is_err());
        assert!(resolve(&root, "a/../../x").is_err());
        assert!(resolve(&root, r"C:\Windows\x").is_err());
        assert!(resolve(&root, r"a\b/c.json").unwrap().starts_with(&root));
        assert!(resolve(&root, &root.join("q.json").to_string_lossy()).is_ok());
    }
}
