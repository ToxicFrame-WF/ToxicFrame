use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};

fn any_match(running: &[String], names: &[String]) -> bool {
    running
        .iter()
        .any(|r| names.iter().any(|n| r.eq_ignore_ascii_case(n)))
}

/// True if any running process has one of `names` as its executable name (case-insensitive).
#[tauri::command]
pub fn proc_running(names: Vec<String>) -> bool {
    let Ok(mut sys) = System::new() else { return false };
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());
    let running: Vec<String> = sys
        .processes()
        .values()
        .map(|p| p.name().to_string_lossy().into_owned())
        .collect();
    any_match(&running, &names)
}

#[cfg(test)]
mod tests {
    use super::any_match;

    #[test]
    fn matches_ignoring_case() {
        let running = vec!["explorer.exe".to_string(), "warframe.x64.EXE".to_string()];
        assert!(any_match(&running, &["Warframe.x64.exe".to_string()]));
        assert!(!any_match(&running, &["Warframe.exe".to_string()]));
        assert!(!any_match(&running, &[]));
    }
}
