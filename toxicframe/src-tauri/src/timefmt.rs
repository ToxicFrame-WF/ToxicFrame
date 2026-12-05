/// True when a Windows time pattern ("h:mm:ss tt") uses a 12-hour clock, false for "HH:mm:ss".
/// Text in single quotes is literal ("HH 'h' mm" in fr-CA is 24-hour).
pub fn pattern_is_12h(p: &str) -> Option<bool> {
    let p: String = p.split('\'').step_by(2).collect();
    if p.contains('h') {
        Some(true)
    } else if p.contains('H') {
        Some(false)
    } else {
        None
    }
}

/// The Windows "long time" pattern (HKCU\Control Panel\International\sTimeFormat); None elsewhere.
#[tauri::command]
pub fn system_hour12() -> Option<bool> {
    #[cfg(windows)]
    {
        use windows::core::w;
        use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
        let mut buf = [0u16; 64];
        let mut len = (buf.len() * 2) as u32;
        let ok = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!(r"Control Panel\International"),
                w!("sTimeFormat"),
                RRF_RT_REG_SZ,
                None,
                Some(buf.as_mut_ptr() as *mut _),
                Some(&mut len),
            )
        };
        if ok.is_err() {
            return None;
        }
        let n = (len as usize / 2).saturating_sub(1).min(buf.len());
        pattern_is_12h(&String::from_utf16_lossy(&buf[..n]))
    }
    #[cfg(not(windows))]
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn patterns() {
        assert_eq!(pattern_is_12h("h:mm:ss tt"), Some(true));
        assert_eq!(pattern_is_12h("hh:mm:ss tt"), Some(true));
        assert_eq!(pattern_is_12h("HH:mm:ss"), Some(false));
        assert_eq!(pattern_is_12h("H:mm:ss"), Some(false));
        assert_eq!(pattern_is_12h(""), None);
        assert_eq!(pattern_is_12h("HH 'h' mm"), Some(false));
    }
}
