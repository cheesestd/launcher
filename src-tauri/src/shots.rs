use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::Manager;

const NOTES_FILE: &str = ".epoch-notes.json";
const MAX_CAPTION: usize = 200;
const MAX_ALBUM: usize = 40;
const MAX_LISTED: usize = 400;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct ShotNote {
    caption: String,
    album: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub struct CropRect {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

fn screenshots_dir(profile: &str) -> PathBuf {
    let (dir, _) = crate::content_dir(profile, "mod").unwrap_or((crate::game_root(), "mods"));
    dir.parent().map(|p| p.join("screenshots")).unwrap_or_default()
}

fn is_png(name: &str) -> bool {
    name.to_ascii_lowercase().ends_with(".png")
}

fn safe_file_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.contains('\0')
        || trimmed.ends_with('.')
        || trimmed.ends_with(' ')
    {
        return Err("Это не скриншот".into());
    }
    let stem = trimmed.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit());
    if reserved {
        return Err("Это не скриншот".into());
    }
    Ok(trimmed.to_string())
}

fn shot_path(profile: &str, name: &str) -> Result<(PathBuf, String), String> {
    let file = safe_file_name(name)?;
    if !is_png(&file) {
        return Err("Это не скриншот".into());
    }
    let path = screenshots_dir(profile).join(&file);
    if !path.is_file() {
        return Err("Скриншот не найден".into());
    }
    Ok((path, file))
}

fn png_size(path: &Path) -> (u32, u32) {
    use std::io::Read;
    let Ok(mut f) = fs::File::open(path) else {
        return (0, 0);
    };
    let mut head = [0u8; 24];
    if f.read_exact(&mut head).is_err() {
        return (0, 0);
    }
    if &head[..8] != b"\x89PNG\r\n\x1a\n" || &head[12..16] != b"IHDR" {
        return (0, 0);
    }
    let num = |o: usize| u32::from_be_bytes(head[o..o + 4].try_into().unwrap_or([0; 4]));
    (num(16), num(20))
}

fn notes_path(dir: &Path) -> PathBuf {
    dir.join(NOTES_FILE)
}

fn read_notes(dir: &Path) -> BTreeMap<String, ShotNote> {
    fs::read_to_string(notes_path(dir))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn write_notes(dir: &Path, notes: &BTreeMap<String, ShotNote>) -> Result<(), String> {
    let path = notes_path(dir);
    if notes.is_empty() {
        if path.exists() {
            let _ = fs::remove_file(&path);
        }
        return Ok(());
    }
    let text = serde_json::to_string_pretty(notes).map_err(|e| format!("Не удалось сохранить: {}", e))?;
    let tmp = dir.join(format!("{}.tmp", NOTES_FILE));
    fs::write(&tmp, text).map_err(|e| format!("Не удалось сохранить: {}", e))?;
    if let Err(e) = fs::rename(&tmp, &path) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("Не удалось сохранить: {}", e));
    }
    Ok(())
}

fn clean_note_text(raw: &str, max: usize) -> Result<String, String> {
    let text = raw.trim();
    if text.chars().any(char::is_control) {
        return Err("Подпись должна быть одной строкой".into());
    }
    if text.chars().count() > max {
        return Err(format!("Не длиннее {} символов", max));
    }
    Ok(text.to_string())
}

pub(crate) fn crop_fits(r: CropRect, w: u32, h: u32) -> bool {
    r.width >= 16
        && r.height >= 16
        && r.x.checked_add(r.width).is_some_and(|e| e <= w)
        && r.y.checked_add(r.height).is_some_and(|e| e <= h)
}

#[tauri::command]
pub fn list_screenshots(app: tauri::AppHandle, profile: String) -> Value {
    let base = screenshots_dir(&profile);
    let scope = app.asset_protocol_scope();
    let notes = read_notes(&base);
    let mut out = vec![];
    if let Ok(entries) = fs::read_dir(&base) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !is_png(&name) {
                continue;
            }
            let path = entry.path();
            let meta = match entry.metadata() {
                Ok(m) if m.is_file() => m,
                _ => continue,
            };
            let _ = scope.allow_file(&path);
            let (width, height) = png_size(&path);
            let note = notes.get(&name).cloned().unwrap_or_default();
            out.push(json!({
                "name": name,
                "path": path.to_string_lossy(),
                "size": meta.len(),
                "at": meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0),
                "width": width,
                "height": height,
                "caption": note.caption,
                "album": note.album,
            }));
        }
    }
    out.sort_by(|a, b| {
        b.get("at")
            .and_then(|v| v.as_u64())
            .unwrap_or(0)
            .cmp(&a.get("at").and_then(|v| v.as_u64()).unwrap_or(0))
    });
    out.truncate(MAX_LISTED);
    Value::Array(out)
}

#[tauri::command]
pub fn open_screenshots(profile: String) -> Result<(), String> {
    let base = screenshots_dir(&profile);
    fs::create_dir_all(&base).ok();
    crate::open_native(&base, false)
}

#[tauri::command]
pub fn count_screenshots(profile: String) -> u64 {
    fs::read_dir(screenshots_dir(&profile))
        .map(|entries| {
            entries
                .flatten()
                .filter(|entry| is_png(&entry.file_name().to_string_lossy()))
                .count() as u64
        })
        .unwrap_or(0)
}

#[tauri::command]
pub fn delete_screenshot(profile: String, name: String) -> Result<(), String> {
    let (path, file) = shot_path(&profile, &name)?;
    fs::remove_file(&path).map_err(|e| format!("Не удалось удалить скриншот: {}", e))?;
    let dir = screenshots_dir(&profile);
    let mut notes = read_notes(&dir);
    if notes.remove(&file).is_some() {
        notes.retain(|n, _| dir.join(n).is_file());
        let _ = write_notes(&dir, &notes);
    }
    Ok(())
}

#[tauri::command]
pub fn save_screenshot_as(profile: String, name: String) -> Result<Option<String>, String> {
    let (src, file) = shot_path(&profile, &name)?;
    let Some(path) = rfd::FileDialog::new()
        .set_title("Куда сохранить скриншот")
        .set_file_name(&file)
        .add_filter("Изображение PNG", &["png"])
        .save_file()
    else {
        return Ok(None);
    };
    fs::copy(&src, &path).map_err(|e| format!("Не удалось сохранить: {}", e))?;
    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
pub fn set_screenshot_note(profile: String, name: String, caption: String, album: String) -> Result<Value, String> {
    let (_, file) = shot_path(&profile, &name)?;
    let note = ShotNote {
        caption: clean_note_text(&caption, MAX_CAPTION)?,
        album: clean_note_text(&album, MAX_ALBUM)?,
    };
    let dir = screenshots_dir(&profile);
    let mut notes = read_notes(&dir);
    if note == ShotNote::default() {
        notes.remove(&file);
    } else {
        notes.insert(file, note.clone());
    }
    notes.retain(|n, _| dir.join(n).is_file());
    write_notes(&dir, &notes)?;
    Ok(json!({ "caption": note.caption, "album": note.album }))
}

#[tauri::command]
pub async fn crop_screenshot(profile: String, name: String, rect: CropRect) -> Result<String, String> {
    let (src, file) = shot_path(&profile, &name)?;
    tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&src).map_err(|e| format!("Не удалось открыть скриншот: {}", e))?;
        if !crop_fits(rect, img.width(), img.height()) {
            return Err("Рамка выходит за картинку".into());
        }
        let cut = img.crop_imm(rect.x, rect.y, rect.width, rect.height);
        let stem = &file[..file.len() - 4];
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let dir = src.parent().map(Path::to_path_buf).unwrap_or_default();
        let mut counter = 1;
        let out = loop {
            let suffix = if counter == 1 { String::new() } else { format!("-{}", counter) };
            let candidate = dir.join(format!("{}-crop-{}{}.png", stem, ts, suffix));
            if !candidate.exists() {
                break candidate;
            }
            counter += 1;
        };
        cut.save_with_format(&out, image::ImageFormat::Png)
            .map_err(|e| format!("Не удалось сохранить обрезку: {}", e))?;
        Ok(out.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(width: u32, height: u32) -> Vec<u8> {
        let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
        out.extend_from_slice(&13u32.to_be_bytes());
        out.extend_from_slice(b"IHDR");
        out.extend_from_slice(&width.to_be_bytes());
        out.extend_from_slice(&height.to_be_bytes());
        out.extend_from_slice(&[8, 6, 0, 0, 0]);
        out
    }

    #[test]
    fn crop_rect_stays_inside_the_picture() {
        let r = |x, y, width, height| CropRect { x, y, width, height };
        let cases: [(CropRect, bool, &str); 5] = [
            (r(0, 0, 1920, 1080), true, "the whole picture"),
            (r(100, 100, 200, 200), true, "a part inside"),
            (r(1800, 0, 200, 100), false, "runs past the right edge"),
            (r(0, 0, 8, 8), false, "too small to be a picture"),
            (r(u32::MAX, 0, 20, 20), false, "overflow must not wrap around"),
        ];
        for (rect, ok, why) in cases {
            assert_eq!(crop_fits(rect, 1920, 1080), ok, "{why}");
        }
    }

    #[test]
    fn note_text_is_one_bounded_line() {
        assert_eq!(clean_note_text("  Закат над базой ", MAX_CAPTION).as_deref(), Ok("Закат над базой"));
        assert!(clean_note_text("a\nb", MAX_CAPTION).is_err(), "a second line would break the grid card");
        assert!(clean_note_text(&"x".repeat(MAX_ALBUM + 1), MAX_ALBUM).is_err());
    }

    #[test]
    fn resolution_comes_from_the_png_header() {
        let dir = std::env::temp_dir().join("epoch-shots-test").join("size");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let good = dir.join("shot.png");
        fs::write(&good, png(2560, 1440)).unwrap();
        assert_eq!(png_size(&good), (2560, 1440));
        let bad = dir.join("fake.png");
        fs::write(&bad, b"GIF89a and then some").unwrap();
        assert_eq!(png_size(&bad), (0, 0));
        let _ = fs::remove_dir_all(&dir);
    }
}
