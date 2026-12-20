use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Deserialize;
use std::fs;
#[cfg(all(unix, not(target_os = "macos")))]
use std::io::Write;
use std::path::PathBuf;
#[cfg(unix)]
use std::process::{Command, Stdio};

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub struct PictureSource {
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub path: Option<String>,
}

fn extension_of(url: &str, path: Option<&str>) -> &'static str {
    let raw = path.unwrap_or(url);
    let clean = raw.split(['?', '#']).next().unwrap_or(raw);
    let ext = clean.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" => "jpg",
        "webp" => "webp",
        "gif" => "gif",
        "bmp" => "bmp",
        _ => "png",
    }
}

fn decode_data_url(url: &str) -> Result<Vec<u8>, String> {
    let Some((meta, data)) = url.split_once(',') else {
        return Err("Некорректная картинка".into());
    };
    let payload = data.trim();
    if meta.to_ascii_lowercase().contains(";base64") {
        return STANDARD
            .decode(payload)
            .map_err(|_| "Некорректная картинка".to_string());
    }
    let bytes = payload
        .as_bytes()
        .iter()
        .map(|b| match b {
            b'%' => None,
            _ => Some(*b),
        })
        .collect::<Option<Vec<u8>>>()
        .ok_or_else(|| "Некорректная картинка".to_string())?;
    Ok(bytes)
}

fn local_path_from_url(url: &str) -> Option<PathBuf> {
    let parsed = url.trim();
    if let Some(rest) = parsed.strip_prefix("file://") {
        return Some(PathBuf::from(rest));
    }
    for prefix in ["http://asset.localhost/", "https://asset.localhost/", "asset://localhost/"] {
        if let Some(rest) = parsed.strip_prefix(prefix) {
            let decoded = percent_decode(rest);
            return Some(PathBuf::from(decoded));
        }
    }
    if parsed.starts_with('/') || (parsed.len() > 2 && parsed.as_bytes()[1] == b':') {
        return Some(PathBuf::from(parsed));
    }
    None
}

fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(value) = u8::from_str_radix(&text[i + 1..i + 3], 16) {
                out.push(value);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

async fn picture_bytes(src: &PictureSource) -> Result<(Vec<u8>, String), String> {
    if let Some(path) = src.path.as_deref().map(str::trim).filter(|p| !p.is_empty()) {
        let bytes = fs::read(path).map_err(|e| format!("Не удалось прочитать картинку: {e}"))?;
        return Ok((bytes, extension_of("", Some(path)).to_string()));
    }
    let url = src
        .url
        .as_deref()
        .map(str::trim)
        .filter(|u| !u.is_empty())
        .ok_or_else(|| "Нет картинки для сохранения".to_string())?;
    if url.starts_with("data:") {
        return Ok((decode_data_url(url)?, extension_of("", None).to_string()));
    }
    if let Some(path) = local_path_from_url(url) {
        if path.is_file() {
            let bytes = fs::read(&path).map_err(|e| format!("Не удалось прочитать картинку: {e}"))?;
            let ext = extension_of(url, path.to_str()).to_string();
            return Ok((bytes, ext));
        }
    }
    if url.starts_with("http://") || url.starts_with("https://") {
        let response = crate::api_client()
            .get(url)
            .timeout(std::time::Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| format!("Не удалось скачать картинку: {e}"))?;
        if !response.status().is_success() {
            return Err(format!("Не удалось скачать картинку: HTTP {}", response.status().as_u16()));
        }
        let bytes = response
            .bytes()
            .await
            .map_err(|e| format!("Не удалось скачать картинку: {e}"))?
            .to_vec();
        return Ok((bytes, extension_of(url, None).to_string()));
    }
    Err("Некорректная картинка".into())
}

#[cfg(windows)]
fn copy_png_to_clipboard(png: &[u8]) -> Result<(), String> {
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    let image = image::load_from_memory(png).map_err(|e| format!("Не удалось прочитать картинку: {e}"))?.to_rgba8();
    let (width, height) = image.dimensions();
    if width == 0 || height == 0 || width > 16_384 || height > 16_384 {
        return Err("Слишком большая картинка".into());
    }
    let mut dib = Vec::with_capacity(124 + width as usize * height as usize * 4);
    dib.extend_from_slice(&124u32.to_le_bytes());
    dib.extend_from_slice(&(width as i32).to_le_bytes());
    dib.extend_from_slice(&(height as i32).to_le_bytes());
    dib.extend_from_slice(&1u16.to_le_bytes());
    dib.extend_from_slice(&32u16.to_le_bytes());
    dib.extend_from_slice(&3u32.to_le_bytes());
    dib.extend_from_slice(&(width * height * 4).to_le_bytes());
    dib.extend_from_slice(&2835i32.to_le_bytes());
    dib.extend_from_slice(&2835i32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&0x00ff_0000u32.to_le_bytes());
    dib.extend_from_slice(&0x0000_ff00u32.to_le_bytes());
    dib.extend_from_slice(&0x0000_00ffu32.to_le_bytes());
    dib.extend_from_slice(&0xff00_0000u32.to_le_bytes());
    dib.extend_from_slice(&0x7352_4742u32.to_le_bytes());
    dib.extend_from_slice(&[0u8; 36]);
    dib.extend_from_slice(&[0u8; 12]);
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    dib.extend_from_slice(&0u32.to_le_bytes());
    for y in (0..height).rev() {
        for x in 0..width {
            let pixel = image.get_pixel(x, y).0;
            dib.extend_from_slice(&[pixel[2], pixel[1], pixel[0], pixel[3]]);
        }
    }
    const CF_DIBV5: u32 = 17;
    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Err("Не удалось открыть буфер обмена".into());
        }
        let _ = EmptyClipboard();
        let handle = GlobalAlloc(GMEM_MOVEABLE, dib.len());
        if handle.is_null() {
            CloseClipboard();
            return Err("Не удалось выделить память для буфера обмена".into());
        }
        let ptr = GlobalLock(handle);
        if ptr.is_null() {
            GlobalFree(handle);
            CloseClipboard();
            return Err("Не удалось записать картинку в буфер обмена".into());
        }
        std::ptr::copy_nonoverlapping(dib.as_ptr(), ptr as *mut u8, dib.len());
        let _ = GlobalUnlock(handle);
        if SetClipboardData(CF_DIBV5, handle as _).is_null() {
            GlobalFree(handle);
            CloseClipboard();
            return Err("Не удалось положить картинку в буфер обмена".into());
        }
        let _ = CloseClipboard();
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn copy_png_to_clipboard(png: &[u8]) -> Result<(), String> {
    let path = std::env::temp_dir().join(format!("epoch-clipboard-{}.png", std::process::id()));
    fs::write(&path, png).map_err(|e| e.to_string())?;
    let escaped = path.to_string_lossy().replace('\\', "\\\\").replace('"', "\\\"");
    let script = format!("set the clipboard to (read (POSIX file \"{escaped}\") as «class PNGf»)");
    let status = Command::new("osascript")
        .arg("-e")
        .arg(script)
        .status()
        .map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&path);
    if status.success() {
        Ok(())
    } else {
        Err("Не удалось скопировать картинку в буфер обмена".into())
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn copy_png_to_clipboard(png: &[u8]) -> Result<(), String> {
    let (program, args): (&str, &[&str]) = if crate::which("wl-copy").is_some() {
        ("wl-copy", &["--type", "image/png"])
    } else if crate::which("xclip").is_some() {
        ("xclip", &["-selection", "clipboard", "-t", "image/png", "-i"])
    } else {
        return Err("Копирование картинок не поддерживается: установи wl-copy или xclip".into());
    };
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(png).map_err(|e| e.to_string())?;
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("Не удалось скопировать картинку в буфер обмена".into())
    }
}

#[tauri::command]
pub async fn copy_picture(src: PictureSource) -> Result<(), String> {
    let (bytes, _) = picture_bytes(&src).await?;
    tauri::async_runtime::spawn_blocking(move || copy_png_to_clipboard(&bytes))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn save_picture_as(src: PictureSource) -> Result<Option<String>, String> {
    let (bytes, ext) = picture_bytes(&src).await?;
    let default = format!("picture.{ext}");
    let Some(path) = rfd::FileDialog::new()
        .set_title("Сохранить картинку")
        .set_file_name(&default)
        .add_filter("Изображение", &["png", "jpg", "jpeg", "webp", "gif", "bmp"])
        .save_file()
    else {
        return Ok(None);
    };
    fs::write(&path, bytes).map_err(|e| format!("Не удалось сохранить картинку: {e}"))?;
    Ok(Some(path.to_string_lossy().to_string()))
}
