use base64::{engine::general_purpose::STANDARD, Engine as _};
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::data_dir;

const PNG_SIG: [u8; 8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_TEXTURE_BYTES: usize = 4 * 1024 * 1024;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TextureEntry {
    file: String,
    name: String,
    slim: bool,
    slim_manual: bool,
    data: String,
}

#[derive(Serialize, Deserialize, Clone)]
struct TextureMeta {
    file: String,
    name: String,
    #[serde(default)]
    slim: bool,
    #[serde(default)]
    slim_manual: bool,
    #[serde(default)]
    created: u64,
}

fn valid_kind(kind: &str) -> Result<&str, String> {
    match kind {
        "skins" | "capes" => Ok(kind),
        _ => Err("Неизвестный тип текстуры".into()),
    }
}

fn kind_dir(kind: &str) -> Result<PathBuf, String> {
    let kind = valid_kind(kind)?;
    let dir = data_dir().join("textures").join(kind);
    fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать {}: {e}", dir.display()))?;
    Ok(dir)
}

fn index_path(kind: &str) -> Result<PathBuf, String> {
    Ok(kind_dir(kind)?.join("index.json"))
}

fn read_index(kind: &str) -> Result<Vec<TextureMeta>, String> {
    let path = index_path(kind)?;
    let Ok(text) = fs::read_to_string(&path) else {
        return Ok(Vec::new());
    };
    Ok(serde_json::from_str::<Vec<TextureMeta>>(&text).unwrap_or_default())
}

fn write_index(kind: &str, items: &[TextureMeta]) -> Result<(), String> {
    let path = index_path(kind)?;
    let body = serde_json::to_vec_pretty(items).map_err(|e| e.to_string())?;
    fs::write(&path, body).map_err(|e| format!("Не удалось сохранить библиотеку: {e}"))
}

fn data_url(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", STANDARD.encode(bytes))
}

fn decode_png(data: &str) -> Result<Vec<u8>, String> {
    let raw = data.trim();
    let payload = if let Some((prefix, rest)) = raw.split_once(',') {
        if prefix.starts_with("data:") && !prefix.to_ascii_lowercase().contains("image/png") {
            return Err("Нужен PNG-скин".into());
        }
        rest
    } else {
        raw
    };
    let clean: String = payload.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = STANDARD
        .decode(clean)
        .map_err(|_| "Некорректный PNG-скин".to_string())?;
    if bytes.len() < 33 || bytes.len() > MAX_TEXTURE_BYTES || bytes[..8] != PNG_SIG {
        return Err("Нужен PNG-скин".into());
    }
    if &bytes[12..16] != b"IHDR" {
        return Err("Некорректный PNG-скин".into());
    }
    Ok(bytes)
}

fn safe_file(file: &str) -> Option<&str> {
    let name = file.trim();
    if name.is_empty() || name.contains('/') || name.contains('\\') || name.contains("..") {
        return None;
    }
    Some(name)
}

fn list_entries(kind: &str) -> Result<Vec<TextureEntry>, String> {
    let dir = kind_dir(kind)?;
    let mut items = read_index(kind)?;
    items.sort_by(|a, b| b.created.cmp(&a.created).then_with(|| a.name.cmp(&b.name)));
    let mut out = Vec::new();
    for item in items {
        let Some(file) = safe_file(&item.file) else {
            continue;
        };
        let Ok(bytes) = fs::read(dir.join(file)) else {
            continue;
        };
        out.push(TextureEntry {
            file: item.file,
            name: item.name,
            slim: item.slim,
            slim_manual: item.slim_manual,
            data: data_url(&bytes),
        });
    }
    Ok(out)
}

#[tauri::command]
pub fn list_textures(kind: String) -> Result<Vec<TextureEntry>, String> {
    list_entries(&kind)
}

#[tauri::command]
pub fn save_texture(
    kind: String,
    name: String,
    data: String,
    slim: bool,
) -> Result<Vec<TextureEntry>, String> {
    let kind = valid_kind(&kind)?.to_string();
    let bytes = decode_png(&data)?;
    let dir = kind_dir(&kind)?;
    let file = format!("{}.png", hex::encode(Md5::digest(&bytes)));
    fs::write(dir.join(&file), &bytes)
        .map_err(|e| format!("Не удалось сохранить скин: {e}"))?;
    let display = {
        let clean = name.trim();
        if clean.is_empty() {
            "Скин".to_string()
        } else {
            clean.chars().take(64).collect()
        }
    };
    let mut items = read_index(&kind)?;
    if let Some(existing) = items.iter_mut().find(|item| item.file == file) {
        existing.name = display;
        existing.slim = slim;
        existing.slim_manual = false;
        existing.created = crate::now_ms() as u64;
    } else {
        items.push(TextureMeta {
            file,
            name: display,
            slim,
            slim_manual: false,
            created: crate::now_ms() as u64,
        });
    }
    write_index(&kind, &items)?;
    list_entries(&kind)
}

#[tauri::command]
pub fn delete_texture(kind: String, file: String) -> Result<Vec<TextureEntry>, String> {
    let kind = valid_kind(&kind)?.to_string();
    let Some(file) = safe_file(&file).map(|s| s.to_string()) else {
        return Err("Некорректный файл".into());
    };
    let mut items = read_index(&kind)?;
    items.retain(|item| item.file != file);
    write_index(&kind, &items)?;
    let _ = fs::remove_file(kind_dir(&kind)?.join(&file));
    list_entries(&kind)
}

#[tauri::command]
pub fn set_texture_slim(
    kind: String,
    file: String,
    slim: bool,
    manual: bool,
) -> Result<Vec<TextureEntry>, String> {
    let kind = valid_kind(&kind)?.to_string();
    let Some(file) = safe_file(&file).map(|s| s.to_string()) else {
        return Err("Некорректный файл".into());
    };
    let mut items = read_index(&kind)?;
    if let Some(item) = items.iter_mut().find(|item| item.file == file) {
        item.slim = slim;
        item.slim_manual = manual;
        write_index(&kind, &items)?;
    }
    list_entries(&kind)
}

fn read_picked_texture(path: &Path) -> Result<Option<Value>, String> {
    let meta = fs::metadata(path).map_err(|e| format!("Не удалось прочитать файл: {e}"))?;
    if !meta.is_file() {
        return Err("Это не файл".into());
    }
    if meta.len() > MAX_TEXTURE_BYTES as u64 {
        return Err("PNG слишком большой".into());
    }
    let bytes = fs::read(path).map_err(|e| format!("Не удалось прочитать файл: {e}"))?;
    if bytes.len() < 33 || bytes[..8] != PNG_SIG || &bytes[12..16] != b"IHDR" {
        return Err("Нужен PNG-скин".into());
    }
    let name = path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .filter(|stem| !stem.trim().is_empty())
        .unwrap_or("skin")
        .to_string();
    Ok(Some(json!({ "name": name, "data": data_url(&bytes) })))
}

#[tauri::command]
pub async fn pick_texture(app: AppHandle) -> Result<Option<Value>, String> {
    let mut dialog = rfd::AsyncFileDialog::new()
        .set_title("Выбери PNG-скин")
        .add_filter("PNG", &["png"]);
    if let Some(win) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&win);
    }
    let Some(file) = dialog.pick_file().await else {
        return Ok(None);
    };
    let path = file.path().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || read_picked_texture(&path))
        .await
        .map_err(|e| e.to_string())?
}

static DIRECT_TEXTURE_CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();

fn direct_texture_client() -> Result<reqwest::Client, String> {
    if let Some(client) = DIRECT_TEXTURE_CLIENT.get() {
        return Ok(client.clone());
    }
    let client = crate::add_epoch_edges(
        reqwest::Client::builder()
            .no_proxy()
            .connect_timeout(std::time::Duration::from_secs(10))
            .timeout(std::time::Duration::from_secs(20))
            .user_agent(concat!("Epoch Launcher/", env!("CARGO_PKG_VERSION"))),
    )
    .build()
    .map_err(|e| format!("нет связи ({e})"))?;
    let _ = DIRECT_TEXTURE_CLIENT.set(client.clone());
    Ok(client)
}

async fn fetch_png(client: &reqwest::Client, url: &str) -> Result<Vec<u8>, String> {
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("нет связи ({e})"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("http {}", status.as_u16()));
    }
    if response.content_length().unwrap_or(0) > MAX_TEXTURE_BYTES as u64 {
        return Err("Файл слишком большой".into());
    }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() < 33 || bytes.len() > MAX_TEXTURE_BYTES || bytes[..8] != PNG_SIG {
        return Err("Ответ не PNG".into());
    }
    Ok(bytes.to_vec())
}

#[tauri::command]
pub async fn fetch_texture(url: String) -> Result<String, String> {
    let url = url.trim();
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Некорректная ссылка".into());
    }
    // Direct first: the system proxy can return a default Steve image for mc-heads.
    let mut last = String::new();
    if let Ok(client) = direct_texture_client() {
        match fetch_png(&client, url).await {
            Ok(bytes) => return Ok(data_url(&bytes)),
            Err(e) => last = e,
        }
    }
    match fetch_png(&crate::api_client(), url).await {
        Ok(bytes) => Ok(data_url(&bytes)),
        Err(_) => Err(last),
    }
}

#[tauri::command]
pub fn set_local_skin(
    skin: Option<String>,
    cape: Option<String>,
    slim: bool,
) -> Result<(), String> {
    let dir = data_dir().join("local-skin");
    fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать {}: {e}", dir.display()))?;
    match skin.filter(|value| !value.trim().is_empty()) {
        Some(data) => {
            let bytes = decode_png(&data)?;
            fs::write(dir.join("skin.png"), bytes).map_err(|e| e.to_string())?;
        }
        None => {
            let _ = fs::remove_file(dir.join("skin.png"));
        }
    }
    match cape.filter(|value| !value.trim().is_empty()) {
        Some(data) => {
            let bytes = decode_png(&data)?;
            fs::write(dir.join("cape.png"), bytes).map_err(|e| e.to_string())?;
        }
        None => {
            let _ = fs::remove_file(dir.join("cape.png"));
        }
    }
    let look = serde_json::to_vec(&json!({ "slim": slim })).map_err(|e| e.to_string())?;
    fs::write(dir.join("look.json"), look).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn export_png(name: String, data: String) -> Result<Option<String>, String> {
    let bytes = decode_png(&data)?;
    let default = if name.to_ascii_lowercase().ends_with(".png") {
        name
    } else {
        format!("{name}.png")
    };
    let Some(path) = rfd::FileDialog::new()
        .set_title("Сохранить PNG")
        .set_file_name(&default)
        .add_filter("PNG", &["png"])
        .save_file()
    else {
        return Ok(None);
    };
    fs::write(&path, bytes).map_err(|e| format!("Не удалось сохранить PNG: {e}"))?;
    Ok(Some(path.to_string_lossy().to_string()))
}
