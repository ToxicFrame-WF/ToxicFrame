// First start of the Tauri build: copy the Electron build's data folder (Roaming\warframe-tracker)
// into the Tauri data root. The source is only read, never changed.
use std::fs;
use std::path::{Path, PathBuf};

// Denylist, not allowlist: a missed app file would be lost user data, a missed Chromium entry
// is only junk. Names are compared case-insensitively.
const SKIP: &[&str] = &[
    "cache", "code cache", "gpucache", "dawncache", "dawngraphitecache", "dawnwebgpucache",
    "local storage", "session storage", "indexeddb", "blob_storage", "network",
    "shared dictionary", "sharedstorage", "crashpad", "preferences", "local state",
    "trust tokens", "webstorage", "partitions", "logs", "lockfile", "dictionaries",
    "videodecodestats", "shared_proto_db", "service worker", "file system", "databases",
    "cookies", "cookies-journal", "scoped_dir", "component_crx_cache", "grshadercache",
    "graphitedawncache", "singletonlock", "singletoncookie", "singletonsocket",
    // seen in the owner's real Electron folder (2026-12-01); some are locked while Electron runs
    "dips", "dips-wal", "gpupersistentcache", "shadercache", "devtoolsactiveport",
    "declarative_performance_observer.db", "declarative_performance_observer.db-journal",
    // Electron safeStorage token: only Electron can decrypt it
    "wfm-account.json",
];

fn skipped(name: &str) -> bool {
    let n = name.to_lowercase();
    n.ends_with(".log") || n.ends_with(".tmp") || SKIP.contains(&n.as_str())
}

fn is_empty_dir(p: &Path) -> bool {
    match fs::read_dir(p) {
        Ok(mut r) => r.next().is_none(),
        Err(_) => !p.exists(),
    }
}

fn copy_tree(from: &Path, to: &Path, top: bool, stats: &mut (u64, u64)) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let name = e.file_name().to_string_lossy().into_owned();
        if top && skipped(&name) {
            continue;
        }
        let (src, dst) = (e.path(), to.join(&name));
        let t = e.file_type()?;
        if t.is_dir() {
            copy_tree(&src, &dst, false, stats)?;
        } else if t.is_file() {
            stats.1 += fs::copy(&src, &dst)?;
            stats.0 += 1;
        }
    }
    Ok(())
}

/// Ok(None): nothing to do. Ok(Some((files, bytes))): copied. On Err the target is untouched.
pub fn migrate(src: &Path, dst: &Path) -> std::io::Result<Option<(u64, u64)>> {
    if !src.is_dir() || !is_empty_dir(dst) {
        return Ok(None);
    }
    let name = dst.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let tmp = dst.with_file_name(format!("{name}.migrating"));
    let _ = fs::remove_dir_all(&tmp); // left by a crash
    let mut stats = (0, 0);
    let res = (|| {
        copy_tree(src, &tmp, true, &mut stats)?;
        if dst.exists() {
            fs::remove_dir(dst)?; // only succeeds while empty
        }
        fs::rename(&tmp, dst)
    })();
    if let Err(e) = res {
        let _ = fs::remove_dir_all(&tmp);
        return Err(e);
    }
    Ok(Some(stats))
}

pub fn data_root(base: &Path) -> PathBuf {
    match std::env::var_os("TOXICFRAME_DATA_DIR") {
        Some(d) if !d.is_empty() => PathBuf::from(d),
        _ => base.join("ToxicFrame"),
    }
}

/// Called in lib.rs run() before the Tauri Builder, so no window can write to the data folder yet.
pub fn run(base: &Path) {
    let src = match std::env::var_os("TOXICFRAME_ELECTRON_DIR") {
        Some(d) if !d.is_empty() => PathBuf::from(d),
        _ => base.join("warframe-tracker"),
    };
    match migrate(&src, &data_root(base)) {
        Ok(Some((f, b))) => eprintln!("migrate: copied {f} files, {b} bytes from {}", src.display()),
        Ok(None) => {}
        Err(e) => eprintln!("migrate: failed ({e}); starting with an empty data folder"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("tf-mig-{}-{}", n, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn put(p: PathBuf, s: &str) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, s).unwrap();
    }
    fn snapshot(d: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut v = vec![];
        fn walk(d: &Path, v: &mut Vec<(PathBuf, Vec<u8>)>) {
            for e in fs::read_dir(d).unwrap().flatten() {
                if e.path().is_dir() { walk(&e.path(), v) } else { v.push((e.path(), fs::read(e.path()).unwrap())) }
            }
        }
        walk(d, &mut v);
        v.sort();
        v
    }

    #[test]
    fn copies_app_data_skips_profile() {
        let r = tmp("a");
        let (s, d) = (r.join("warframe-tracker"), r.join("ToxicFrame"));
        put(s.join("trade-log.json"), "t");
        put(s.join("riven-history/x.json"), "r");
        put(s.join("browse-exports/a.json"), "b");
        put(s.join("settings.json"), "{}");
        put(s.join("wfm-account.json"), "secret");
        put(s.join("Local Storage/leveldb/1"), "x");
        put(s.join("Cache/c"), "x");
        put(s.join("Preferences"), "x");
        put(s.join("main.log"), "x");
        let before = snapshot(&s);
        assert_eq!(migrate(&s, &d).unwrap(), Some((4, 5)));
        assert_eq!(fs::read_to_string(d.join("riven-history/x.json")).unwrap(), "r");
        assert!(d.join("settings.json").exists());
        for n in ["wfm-account.json", "Local Storage", "Cache", "Preferences", "main.log"] {
            assert!(!d.join(n).exists(), "{n}");
        }
        assert!(!r.join("ToxicFrame.migrating").exists());
        assert_eq!(snapshot(&s), before);
    }

    #[test]
    fn does_nothing_when_target_has_data_or_source_missing() {
        let r = tmp("b");
        let (s, d) = (r.join("src"), r.join("ToxicFrame"));
        assert_eq!(migrate(&s, &d).unwrap(), None);
        assert!(!d.exists());
        put(s.join("a.json"), "a");
        put(d.join("mine.json"), "m");
        assert_eq!(migrate(&s, &d).unwrap(), None);
        assert!(!d.join("a.json").exists());
    }

    #[test]
    fn empty_target_and_crash_leftover() {
        let r = tmp("c");
        let (s, d) = (r.join("src"), r.join("ToxicFrame"));
        put(s.join("a.json"), "a");
        fs::create_dir_all(&d).unwrap();
        put(r.join("ToxicFrame.migrating/stale.json"), "old");
        assert_eq!(migrate(&s, &d).unwrap(), Some((1, 1)));
        assert!(d.join("a.json").exists() && !d.join("stale.json").exists());
        assert!(!r.join("ToxicFrame.migrating").exists());
    }
}
