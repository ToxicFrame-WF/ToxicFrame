use serde::Serialize;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const MAX_READ: u64 = 16 * 1024 * 1024;

#[derive(Serialize, Debug)]
pub struct LogChunk {
    size: u64,
    id: Option<String>,
    bytes: Vec<u8>,
}

// shortcut: Windows only (Linux/Proton path lookup lives in electron.ts), add it when Linux ships on Tauri.
fn game_log_path() -> Option<PathBuf> {
    if !cfg!(windows) {
        return None;
    }
    let local = std::env::var_os("LOCALAPPDATA")?;
    Some(PathBuf::from(local).join("Warframe").join("EE.log"))
}

/// Reads up to `max_bytes` from `offset`. std opens with FILE_SHARE_READ|WRITE|DELETE on Windows,
/// so the game can keep writing. Size comes from the open handle, not the path.
fn read_chunk(path: &Path, offset: u64, max_bytes: u64) -> Option<LogChunk> {
    let mut f = File::open(path).ok()?;
    let meta = f.metadata().ok()?;
    let size = meta.len();
    let id = meta
        .created()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_nanos().to_string());
    let want = max_bytes.min(MAX_READ).min(size.saturating_sub(offset));
    let mut bytes = Vec::new();
    if want > 0 {
        f.seek(SeekFrom::Start(offset)).ok()?;
        // take() + read_to_end loops until `want` bytes or EOF
        f.take(want).read_to_end(&mut bytes).ok()?;
    }
    Some(LogChunk { size, id, bytes })
}

/// Chunk of Warframe's EE.log, or null if it doesn't exist. Never takes a path from the caller.
#[tauri::command]
pub fn eelog_read(offset: u64, max_bytes: u64) -> Option<LogChunk> {
    read_chunk(&game_log_path()?, offset, max_bytes)
}

#[cfg(test)]
mod tests {
    use super::read_chunk;

    #[test]
    fn reads_ranges() {
        let p = std::env::temp_dir().join(format!("tf-eelog-{}.log", std::process::id()));
        std::fs::write(&p, b"0123456789").unwrap();
        let full = read_chunk(&p, 0, 100).unwrap();
        assert_eq!((full.size, full.bytes.as_slice()), (10, &b"0123456789"[..]));
        assert_eq!(read_chunk(&p, 4, 3).unwrap().bytes, b"456");
        assert_eq!(read_chunk(&p, 8, 100).unwrap().bytes, b"89");
        assert!(read_chunk(&p, 10, 100).unwrap().bytes.is_empty());
        assert!(read_chunk(&p, 99, 100).unwrap().bytes.is_empty());
        assert!(read_chunk(&p.with_extension("nope"), 0, 1).is_none());
        std::fs::remove_file(&p).unwrap();
    }
}
