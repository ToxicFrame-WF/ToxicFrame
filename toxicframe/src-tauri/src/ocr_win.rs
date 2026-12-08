//! In-process Windows OCR (Windows.Media.Ocr) over boxes of a stored shot. No files, no child process.
use crate::screen::{clamp, crop_scale_invert, shot_image};
use image::RgbaImage;
use serde::Deserialize;

#[derive(Deserialize, Clone, Copy, Debug)]
pub struct OcrBox {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
    /// 1..=4
    pub scale: u32,
    pub invert: bool,
}

#[derive(Deserialize, Clone, Copy, Debug)]
pub struct Rect {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

/// Mean RGB per rect, clamped to the image; an empty rect gives black.
pub fn mean_colors(img: &RgbaImage, rects: &[Rect]) -> Vec<[u8; 3]> {
    rects
        .iter()
        .map(|r| {
            let Some((x, y, w, h)) = clamp(r.x as i32, r.y as i32, r.w, r.h, 0, 0, img.width(), img.height()) else {
                return [0, 0, 0];
            };
            let mut s = [0u64; 3];
            for py in y..y + h {
                for px in x..x + w {
                    let p = img.get_pixel(px, py);
                    (0..3).for_each(|i| s[i] += p[i] as u64);
                }
            }
            let n = (w as u64 * h as u64).max(1);
            [(s[0] / n) as u8, (s[1] / n) as u8, (s[2] / n) as u8]
        })
        .collect()
}

#[cfg(windows)]
mod engine {
    use super::*;
    use std::sync::{Mutex, OnceLock};
    use windows::{
        core::HSTRING,
        Globalization::Language,
        Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap},
        Media::Ocr::OcrEngine,
        Storage::Streams::DataWriter,
        Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED},
    };

    // One engine, calls serialised by the mutex.
    static ENGINE: OnceLock<Mutex<OcrEngine>> = OnceLock::new();

    fn engine() -> Result<&'static Mutex<OcrEngine>, String> {
        if let Some(e) = ENGINE.get() {
            return Ok(e);
        }
        let e = (|| -> windows::core::Result<OcrEngine> {
            unsafe { RoInitialize(RO_INIT_MULTITHREADED).ok() }; // S_FALSE / changed-mode: already set up
            OcrEngine::TryCreateFromUserProfileLanguages()
                .or_else(|_| OcrEngine::TryCreateFromLanguage(&Language::CreateLanguage(&HSTRING::from("en-US"))?))
        })()
        .map_err(|e| e.to_string())?;
        Ok(ENGINE.get_or_init(|| Mutex::new(e)))
    }

    fn recognise(e: &OcrEngine, img: &RgbaImage) -> windows::core::Result<Vec<String>> {
        let max = OcrEngine::MaxImageDimension()?;
        if img.width() > max || img.height() > max || img.width() == 0 || img.height() == 0 {
            return Ok(vec![]);
        }
        let mut bgra = Vec::with_capacity(img.as_raw().len());
        for p in img.pixels() {
            bgra.extend_from_slice(&[p[2], p[1], p[0], p[3]]);
        }
        let w = DataWriter::new()?;
        w.WriteBytes(&bgra)?;
        let bmp = SoftwareBitmap::CreateCopyFromBuffer(
            &w.DetachBuffer()?,
            BitmapPixelFormat::Bgra8,
            img.width() as i32,
            img.height() as i32,
        )?;
        let res = e.RecognizeAsync(&bmp)?.join()?;
        Ok(res
            .Lines()?
            .into_iter()
            .filter_map(|l| l.Text().ok().map(|t| t.to_string()))
            .filter(|s| !s.trim().is_empty())
            .collect())
    }

    pub fn warm() -> Result<(), String> {
        let e = engine()?.lock().map_err(|e| e.to_string())?;
        let img = RgbaImage::from_pixel(64, 24, image::Rgba([255, 255, 255, 255]));
        recognise(&e, &img).map(|_| ()).map_err(|e| e.to_string())
    }

    pub fn read(img: &RgbaImage, boxes: &[OcrBox]) -> Result<Vec<Vec<String>>, String> {
        let e = engine()?.lock().map_err(|e| e.to_string())?;
        let dump = std::env::var("TOXICFRAME_OCR_DUMP").is_ok_and(|v| v == "1");
        Ok(boxes
            .iter()
            .enumerate()
            .map(|(i, b)| {
                let Some((x, y, w, h)) = clamp(b.x as i32, b.y as i32, b.w, b.h, 0, 0, img.width(), img.height())
                else {
                    return vec![];
                };
                let part = crop_scale_invert(img, x, y, w, h, b.scale.clamp(1, 4), b.invert);
                if dump {
                    let d = std::env::temp_dir().join("toxicframe-ocr");
                    let _ = std::fs::create_dir_all(&d);
                    let _ = part.save(d.join(format!("box-{i}.png")));
                }
                recognise(&e, &part).unwrap_or_default()
            })
            .collect())
    }
}

/// Core of `ocr_read`: boxes of an in-memory image, one list of lines per box.
pub fn read_boxes(img: &RgbaImage, boxes: &[OcrBox]) -> Result<Vec<Vec<String>>, String> {
    #[cfg(windows)]
    {
        engine::read(img, boxes)
    }
    #[cfg(not(windows))]
    {
        let _ = (img, boxes);
        Err("not supported".into())
    }
}

#[tauri::command]
pub async fn ocr_warm() -> Result<(), String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(engine::warm).await.map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        Err("not supported".into())
    }
}

#[tauri::command]
pub async fn ocr_read(id: u32, boxes: Vec<OcrBox>) -> Result<Vec<Vec<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let img = shot_image(id)?;
        read_boxes(&img, &boxes)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn shot_colors(id: u32, rects: Vec<Rect>) -> Result<Vec<[u8; 3]>, String> {
    tauri::async_runtime::spawn_blocking(move || Ok(mean_colors(&shot_image(id)?, &rects)))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn mean_colors_clamps_and_averages() {
        let mut img = RgbaImage::from_pixel(4, 2, Rgba([10, 20, 30, 255]));
        img.put_pixel(0, 0, Rgba([30, 40, 50, 255]));
        let c = mean_colors(
            &img,
            &[Rect { x: 0, y: 0, w: 2, h: 1 }, Rect { x: 3, y: 1, w: 9, h: 9 }, Rect { x: 9, y: 9, w: 1, h: 1 }],
        );
        assert_eq!(c, vec![[20, 30, 40], [10, 20, 30], [0, 0, 0]]);
    }

    /// Real Windows OCR on the riven screenshots in tests/fixtures/riven, with the boxes the
    /// reader uses. Each box's text must hold the `expect` parts (name, numbers, stat names); the
    /// full text this read gave is kept in `read`, which rivenOcr.test.ts parses and which also
    /// checks the boxes. Skips when this Windows has no OCR language.
    #[cfg(windows)]
    #[test]
    fn reads_riven_fixtures() {
        if engine::read(&RgbaImage::new(8, 8), &[]).is_err() {
            return;
        }
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/riven");
        let fx: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(dir.join("ocr.json")).unwrap()).unwrap();
        let boxes: Vec<OcrBox> = serde_json::from_value(fx["boxes"].clone()).unwrap();
        let norm = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
        for (file, want) in fx["expect"].as_object().unwrap() {
            let img = image::open(dir.join(file)).unwrap().to_rgba8();
            let got = read_boxes(&img, &boxes).unwrap();
            println!("{file}: {}", serde_json::to_string(&got).unwrap());
            for (i, parts) in want.as_array().unwrap().iter().enumerate() {
                let all = norm(&got[i].join(" "));
                for p in parts.as_array().unwrap() {
                    let p = p.as_str().unwrap();
                    assert!(all.contains(p), "{file} box {i}: {p:?} not in {all:?}");
                }
            }
        }
    }

    #[cfg(windows)]
    #[test]
    fn reads_labelled_set() {
        let dir = std::path::Path::new(r"C:\Coding\ToxicFrame\.scratch\redo\ocr-set");
        let Ok(labels) = std::fs::read_to_string(dir.join("labels.json")) else { return };
        let labels: serde_json::Value = serde_json::from_str(&labels).unwrap();
        let norm = |s: &str| s.to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ");
        let sim = |a: &str, b: &str| {
            let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
            let mut p: Vec<usize> = (0..=b.len()).collect();
            for i in 1..=a.len() {
                let mut c = vec![i];
                for j in 1..=b.len() {
                    c.push((p[j] + 1).min(c[j - 1] + 1).min(p[j - 1] + (a[i - 1] != b[j - 1]) as usize));
                }
                p = c;
            }
            1.0 - p[b.len()] as f64 / a.len().max(b.len()).max(1) as f64
        };
        let (mut rn, mut rn_hit, mut wl, mut wl_hit) = (0, 0, 0, 0);
        let (mut ms_riven, mut ms_reward, mut n_riven, mut n_reward) = (0.0, 0.0, 0, 0);
        for (file, lab) in labels.as_object().unwrap() {
            let kind = lab["kind"].as_str().unwrap();
            if kind != "riven" && kind != "reward" {
                continue;
            }
            let Ok(img) = image::open(dir.join("images").join(file)) else { continue };
            let img = img.to_rgba8();
            let b = OcrBox { x: 0, y: 0, w: img.width(), h: img.height(), scale: 1, invert: false };
            let t = std::time::Instant::now();
            let got: Vec<String> = read_boxes(&img, &[b]).unwrap().remove(0).iter().map(|s| norm(s)).collect();
            let ms = t.elapsed().as_secs_f64() * 1000.0;
            let exp: Vec<String> = lab["expected"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_string()).collect();
            if kind == "riven" {
                n_riven += 1;
                ms_riven += ms;
                let all = got.join(" ");
                for e in exp.iter().flat_map(|e| e.split(|c: char| !(c.is_ascii_digit() || c == '.' || c == ',')).filter(|t| t.chars().any(|c| c.is_ascii_digit()))) {
                    rn += 1;
                    rn_hit += all.contains(&e.replace(',', ".")) as usize + (!all.contains(&e.replace(',', ".")) && all.contains(e)) as usize;
                }
            } else {
                n_reward += 1;
                ms_reward += ms;
                for e in &exp {
                    wl += 1;
                    wl_hit += got.iter().any(|g| sim(&norm(e), g) >= 0.9) as usize;
                }
            }
        }
        if rn == 0 || wl == 0 {
            return;
        }
        println!("riven {rn_hit}/{rn} numbers, {:.0} ms/box; reward {wl_hit}/{wl} lines, {:.0} ms/box",
            ms_riven / n_riven.max(1) as f64, ms_reward / n_reward.max(1) as f64);
        assert!(rn_hit as f64 >= 0.9 * rn as f64, "riven numbers {rn_hit}/{rn}");
        assert!(wl_hit as f64 >= 0.75 * wl as f64, "reward lines {wl_hit}/{wl}");
    }
}
