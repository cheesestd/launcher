// Иконки контента: файл узнаётся по хэшу в Modrinth (sha1, запасной sha512),
// результат кэшируется на диске; если каталог файл не знает, берётся картинка
// из самого архива (jar мода или zip шейдерпака/ресурспака).
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::{json, Value};
use sha1::Sha1;
use sha2::Sha512;
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const ICON_LIMIT: usize = 320_000;
const POSITIVE_TTL: u64 = 30 * 24 * 3600;
const NEGATIVE_TTL: u64 = 24 * 3600;
const HASH_BUF: usize = 256 * 1024;

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
struct CachedHash {
    size: u64,
    mtime: u64,
    sha1: String,
    sha512: String,
    #[serde(default)]
    fingerprint: Option<u32>,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
struct CachedIcon {
    icon: String,
    at: u64,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
struct IconCache {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    hashes: HashMap<String, CachedHash>,
    #[serde(default)]
    icons: HashMap<String, CachedIcon>,
}

fn cache_path() -> PathBuf {
    crate::data_dir().join("cache").join("content_icons.json")
}

fn cache_lock() -> &'static Mutex<IconCache> {
    static CACHE: OnceLock<Mutex<IconCache>> = OnceLock::new();
    CACHE.get_or_init(|| {
        let mut loaded = fs::read_to_string(cache_path())
            .ok()
            .and_then(|t| serde_json::from_str::<IconCache>(&t).ok())
            .unwrap_or_default();
        // Версия 1 писала отрицательные ответы до того, как появился второй каталог.
        if loaded.version < 2 {
            loaded.icons.retain(|_, entry| !entry.icon.is_empty());
            loaded.version = 2;
        }
        Mutex::new(loaded)
    })
}

fn save_cache() {
    let cache = cache_lock();
    let Ok(data) = cache.lock() else { return };
    let path = cache_path();
    if let Some(dir) = path.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(text) = serde_json::to_string(&*data) {
        let _ = fs::write(path, text);
    }
}

fn image_data_uri(bytes: &[u8]) -> Option<String> {
    if bytes.len() < 8 || bytes.len() > ICON_LIMIT {
        return None;
    }
    let mime = if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        "image/png"
    } else if bytes.starts_with(&[0xFF, 0xD8]) {
        "image/jpeg"
    } else if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        return None;
    };
    Some(format!("data:{};base64,{}", mime, STANDARD.encode(bytes)))
}

fn read_disk_image(path: &Path) -> Option<Vec<u8>> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() < 8 || meta.len() > ICON_LIMIT as u64 {
        return None;
    }
    fs::read(path).ok()
}

fn read_zip_entry(archive: &mut zip::ZipArchive<fs::File>, want: &str, names: &[String]) -> Option<Vec<u8>> {
    let want = want.trim_start_matches('/').to_ascii_lowercase();
    let actual = names.iter().find(|n| n.to_ascii_lowercase() == want)?;
    let mut entry = archive.by_name(actual).ok()?;
    if entry.size() < 8 || entry.size() > ICON_LIMIT as u64 {
        return None;
    }
    let mut bytes = Vec::with_capacity(entry.size() as usize);
    entry.read_to_end(&mut bytes).ok()?;
    if bytes.len() > ICON_LIMIT {
        return None;
    }
    Some(bytes)
}

fn read_zip_text(archive: &mut zip::ZipArchive<fs::File>, want: &str, names: &[String]) -> Option<String> {
    let want = want.trim_start_matches('/').to_ascii_lowercase();
    let actual = names.iter().find(|n| n.to_ascii_lowercase() == want)?;
    let mut entry = archive.by_name(actual).ok()?;
    if entry.size() > 512 * 1024 {
        return None;
    }
    let mut text = String::new();
    entry.read_to_string(&mut text).ok()?;
    Some(text)
}

fn toml_value(text: &str, key: &str) -> Option<String> {
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with('#') {
            continue;
        }
        let Some(rest) = line.strip_prefix(key) else {
            continue;
        };
        let rest = rest.trim_start();
        let Some(rest) = rest.strip_prefix('=') else {
            continue;
        };
        let value = rest.trim().trim_matches('"').trim();
        if value.is_empty() || value.starts_with('$') || value.starts_with('{') {
            continue;
        }
        return Some(value.to_string());
    }
    None
}

fn zip_candidates_from_manifest(archive: &mut zip::ZipArchive<fs::File>, names: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    if let Some(text) = read_zip_text(archive, "fabric.mod.json", names) {
        if let Ok(value) = serde_json::from_str::<Value>(&text) {
            match value.get("icon") {
                Some(Value::String(s)) => out.push(s.clone()),
                Some(Value::Object(map)) => {
                    let mut entries: Vec<(&String, &Value)> = map.iter().collect();
                    entries.sort_by(|a, b| {
                        let ak = a.0.parse::<u32>().unwrap_or(0);
                        let bk = b.0.parse::<u32>().unwrap_or(0);
                        bk.cmp(&ak)
                    });
                    for (_, v) in entries {
                        if let Some(s) = v.as_str() {
                            out.push(s.to_string());
                        }
                    }
                }
                _ => {}
            }
            if let Some(id) = value.get("id").and_then(|v| v.as_str()) {
                if !id.is_empty() {
                    out.push(format!("assets/{}/icon.png", id));
                    out.push(format!("assets/{}/textures/logo.png", id));
                    out.push(format!("assets/{}/logo.png", id));
                }
            }
        }
    }
    for manifest in ["META-INF/neoforge.mods.toml", "META-INF/mods.toml"] {
        if let Some(text) = read_zip_text(archive, manifest, names) {
            if let Some(logo) = toml_value(&text, "logoFile") {
                out.push(logo);
            }
            if let Some(id) = toml_value(&text, "modId") {
                out.push(format!("assets/{}/icon.png", id));
                out.push(format!("assets/{}/textures/logo.png", id));
                out.push(format!("assets/{}/logo.png", id));
            }
            break;
        }
    }
    out.retain(|s| !s.trim().is_empty());
    out
}

fn common_names(kind: &str) -> &'static [&'static str] {
    match kind {
        "shader" => &[
            "shaderpack.png",
            "shaders.png",
            "pack.png",
            "shader.png",
            "thumbnail.png",
            "icon.png",
            "logo.png",
        ],
        "resourcepack" => &["pack.png", "icon.png", "logo.png"],
        _ => &["icon.png", "logo.png", "pack.png"],
    }
}

fn local_icon_dir(path: &Path, kind: &str) -> String {
    for name in common_names(kind) {
        if let Some(bytes) = read_disk_image(&path.join(name)) {
            if let Some(uri) = image_data_uri(&bytes) {
                return uri;
            }
        }
    }
    String::new()
}

/// Картинка из архива или папки контента. Пустая строка, если её нет.
pub(crate) fn local_icon(path: &Path, kind: &str) -> String {
    if path.is_dir() {
        return local_icon_dir(path, kind);
    }
    let Ok(file) = fs::File::open(path) else {
        return String::new();
    };
    let Ok(mut archive) = zip::ZipArchive::new(file) else {
        return String::new();
    };
    let mut names: Vec<String> = Vec::new();
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            names.push(entry.name().to_string());
        }
    }
    let mut candidates = zip_candidates_from_manifest(&mut archive, &names);
    let common = common_names(kind);
    for name in common {
        candidates.push((*name).to_string());
    }
    // Для шейдеров и ресурспаков картинка часто лежит внутри вложенной папки.
    if matches!(kind, "shader" | "resourcepack") {
        let mut nested: Vec<String> = names
            .iter()
            .filter(|n| {
                let low = n.to_ascii_lowercase();
                !low.ends_with('/') && common.iter().any(|c| low.ends_with(c))
            })
            .cloned()
            .collect();
        nested.sort_by_key(|n| n.matches('/').count());
        candidates.extend(nested);
    }
    // Для модов — assets/<любой id>/icon.png или logo.png как последний запасной вариант.
    if kind == "mod" {
        let mut asset_icons: Vec<String> = names
            .iter()
            .filter(|n| {
                let low = n.to_ascii_lowercase();
                low.starts_with("assets/") && (low.ends_with("/icon.png") || low.ends_with("/logo.png"))
            })
            .cloned()
            .collect();
        asset_icons.sort_by_key(|n| n.matches('/').count());
        candidates.extend(asset_icons);
    }
    for candidate in candidates {
        if let Some(bytes) = read_zip_entry(&mut archive, &candidate, &names) {
            if let Some(uri) = image_data_uri(&bytes) {
                return uri;
            }
        }
    }
    String::new()
}

fn sha1_of_file(path: &Path) -> Option<String> {
    use sha1::Digest;
    let mut file = fs::File::open(path).ok()?;
    let mut hasher = Sha1::new();
    let mut buf = vec![0u8; HASH_BUF];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

fn sha512_of_file(path: &Path) -> Option<String> {
    use sha2::Digest;
    let mut file = fs::File::open(path).ok()?;
    let mut hasher = Sha512::new();
    let mut buf = vec![0u8; HASH_BUF];
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

fn hash_file(path: &Path) -> Option<(String, String)> {
    Some((sha1_of_file(path)?, sha512_of_file(path)?))
}

const MURMUR_M: u32 = 0x5bd1_e995;
const MURMUR_R: u32 = 24;

fn is_skipped_byte(b: u8) -> bool {
    matches!(b, 9 | 10 | 13 | 32)
}

struct Murmur2 {
    h: u32,
    chunk: [u8; 4],
    filled: usize,
}

impl Murmur2 {
    fn new(len: u32, seed: u32) -> Murmur2 {
        Murmur2 {
            h: seed ^ len,
            chunk: [0; 4],
            filled: 0,
        }
    }

    fn feed(&mut self, byte: u8) {
        self.chunk[self.filled] = byte;
        self.filled += 1;
        if self.filled == 4 {
            let mut k = u32::from_le_bytes(self.chunk);
            k = k.wrapping_mul(MURMUR_M);
            k ^= k >> MURMUR_R;
            k = k.wrapping_mul(MURMUR_M);
            self.h = self.h.wrapping_mul(MURMUR_M);
            self.h ^= k;
            self.filled = 0;
        }
    }

    fn finish(mut self) -> u32 {
        if self.filled > 0 {
            if self.filled >= 3 {
                self.h ^= (self.chunk[2] as u32) << 16;
            }
            if self.filled >= 2 {
                self.h ^= (self.chunk[1] as u32) << 8;
            }
            self.h ^= self.chunk[0] as u32;
            self.h = self.h.wrapping_mul(MURMUR_M);
        }
        self.h ^= self.h >> 13;
        self.h = self.h.wrapping_mul(MURMUR_M);
        self.h ^= self.h >> 15;
        self.h
    }
}

/// CurseForge fingerprint: MurmurHash2 (seed 1) over the file without tab/LF/CR/space bytes.
fn fingerprint_file(path: &Path) -> Option<u32> {
    let mut buf = vec![0u8; HASH_BUF];
    let mut kept: u64 = 0;
    {
        let mut file = fs::File::open(path).ok()?;
        loop {
            let n = file.read(&mut buf).ok()?;
            if n == 0 {
                break;
            }
            kept += buf[..n]
                .iter()
                .filter(|b| !is_skipped_byte(**b))
                .count() as u64;
        }
    }
    let mut state = Murmur2::new(kept as u32, 1);
    let mut file = fs::File::open(path).ok()?;
    loop {
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        for b in buf[..n].iter().filter(|b| !is_skipped_byte(**b)) {
            state.feed(*b);
        }
    }
    Some(state.finish())
}

struct Prepared {
    idx: usize,
    sha1: String,
    sha512: String,
    fingerprint: u32,
    /// None — в кэше нет ответа; Some("") — каталог не знает файл; Some(url) — иконка.
    icon: Option<String>,
}

fn prepare(paths: Vec<PathBuf>) -> Vec<Prepared> {
    let mut out = Vec::new();
    let mut changed = false;
    let now = now_secs();
    {
        let cache = cache_lock();
        let Ok(mut cache) = cache.lock() else {
            return out;
        };
        for (idx, path) in paths.into_iter().enumerate() {
            if !path.is_file() {
                continue;
            }
            let meta = fs::metadata(&path).ok();
            let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let mtime = meta
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let key = path.to_string_lossy().to_string();
            let (sha1, sha512) = match cache.hashes.get(&key) {
                Some(h) if h.size == size && h.mtime == mtime && !h.sha1.is_empty() => {
                    (h.sha1.clone(), h.sha512.clone())
                }
                _ => match hash_file(&path) {
                    Some((a, b)) => {
                        cache.hashes.insert(
                            key.clone(),
                            CachedHash {
                                size,
                                mtime,
                                sha1: a.clone(),
                                sha512: b.clone(),
                                fingerprint: None,
                            },
                        );
                        changed = true;
                        (a, b)
                    }
                    None => continue,
                },
            };
            let cached_fp = cache.hashes.get(&key).and_then(|h| h.fingerprint);
            let fingerprint = match cached_fp {
                Some(fp) => fp,
                None => {
                    let fp = fingerprint_file(&path).unwrap_or(0);
                    if let Some(h) = cache.hashes.get_mut(&key) {
                        h.fingerprint = Some(fp);
                    }
                    changed = true;
                    fp
                }
            };
            let icon = cache.icons.get(&sha1).and_then(|entry| {
                let age = now.saturating_sub(entry.at);
                if !entry.icon.is_empty() {
                    if age < POSITIVE_TTL {
                        Some(entry.icon.clone())
                    } else {
                        None
                    }
                } else if age < NEGATIVE_TTL {
                    Some(String::new())
                } else {
                    None
                }
            });
            out.push(Prepared {
                idx,
                sha1,
                sha512,
                fingerprint,
                icon,
            });
        }
    }
    if changed {
        save_cache();
    }
    out
}

fn unique(values: impl Iterator<Item = String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for v in values {
        if !v.is_empty() && seen.insert(v.clone()) {
            out.push(v);
        }
    }
    out
}

async fn modrinth_versions(hashes: &[String], algorithm: &str) -> Option<HashMap<String, Value>> {
    if hashes.is_empty() {
        return Some(HashMap::new());
    }
    let mut out = HashMap::new();
    let client = crate::api_client();
    for chunk in hashes.chunks(100) {
        let body = json!({ "hashes": chunk, "algorithm": algorithm });
        let request = client
            .post("https://api.modrinth.com/v2/version_files")
            .json(&body)
            .send();
        let response = match tokio::time::timeout(Duration::from_secs(5), request).await {
            Ok(Ok(response)) if response.status().is_success() => response,
            _ => return None,
        };
        let value: Value = match tokio::time::timeout(Duration::from_secs(5), response.json()).await {
            Ok(Ok(value)) => value,
            _ => return None,
        };
        for (hash, version) in value.as_object().cloned().unwrap_or_default() {
            out.insert(hash, version);
        }
    }
    Some(out)
}

async fn modrinth_projects(ids: &[String]) -> Option<HashMap<String, String>> {
    if ids.is_empty() {
        return Some(HashMap::new());
    }
    let mut out = HashMap::new();
    let client = crate::api_client();
    for chunk in ids.chunks(50) {
        let list = serde_json::to_string(&chunk.to_vec()).ok()?;
        let request = client
            .get("https://api.modrinth.com/v2/projects")
            .query(&[("ids", list)])
            .send();
        let response = match tokio::time::timeout(Duration::from_secs(5), request).await {
            Ok(Ok(response)) if response.status().is_success() => response,
            _ => return None,
        };
        let value: Value = match tokio::time::timeout(Duration::from_secs(5), response.json()).await {
            Ok(Ok(value)) => value,
            _ => return None,
        };
        for project in value.as_array().cloned().unwrap_or_default() {
            if let Some(id) = project.get("id").and_then(|v| v.as_str()) {
                out.insert(
                    id.to_string(),
                    project
                        .get("icon_url")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                );
            }
        }
    }
    Some(out)
}

async fn curseforge_matches(fps: &[u32]) -> Option<HashMap<u32, String>> {
    if fps.is_empty() {
        return Some(HashMap::new());
    }
    let client = crate::api_client();
    let mut out = HashMap::new();
    for chunk in fps.chunks(200) {
        let request = client
            .post(crate::api_url("/launcher/cf/fingerprints"))
            .json(&json!({ "fingerprints": chunk }))
            .send();
        let response = match tokio::time::timeout(Duration::from_secs(6), request).await {
            Ok(Ok(response)) if response.status().is_success() => response,
            _ => return None,
        };
        let value: Value = match tokio::time::timeout(Duration::from_secs(6), response.json()).await {
            Ok(Ok(value)) => value,
            _ => return None,
        };
        for (key, item) in value
            .get("matches")
            .and_then(|v| v.as_object())
            .cloned()
            .unwrap_or_default()
        {
            let Ok(fp) = key.parse::<u32>() else {
                continue;
            };
            let icon = item
                .get("icon")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if !icon.is_empty() {
                out.insert(fp, icon);
            }
        }
    }
    Some(out)
}

fn file_stamp(path: &Path) -> Option<(u64, u64)> {
    let meta = fs::metadata(path).ok()?;
    let mtime = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_secs();
    Some((meta.len(), mtime))
}

/// Иконки из уже готового кэша. None значит, что часть файлов ещё не
/// разобрана или кэш устарел — тогда список отдаётся сразу с локальными
/// иконками, а каталог прогревается в фоне.
pub(crate) fn cached_icons(paths: &[PathBuf]) -> Option<Vec<String>> {
    if paths.is_empty() {
        return Some(Vec::new());
    }
    let cache = cache_lock();
    let Ok(cache) = cache.try_lock() else {
        return None;
    };
    let now = now_secs();
    let mut out = Vec::with_capacity(paths.len());
    for path in paths {
        let (size, mtime) = file_stamp(path)?;
        let key = path.to_string_lossy();
        let hash = cache.hashes.get(key.as_ref())?;
        if hash.size != size || hash.mtime != mtime {
            return None;
        }
        let entry = cache.icons.get(&hash.sha1)?;
        let age = now.saturating_sub(entry.at);
        if !entry.icon.is_empty() && age < POSITIVE_TTL {
            out.push(entry.icon.clone());
        } else if entry.icon.is_empty() && age < NEGATIVE_TTL {
            out.push(String::new());
        } else {
            return None;
        }
    }
    Some(out)
}

pub(crate) fn warm_catalog_icons(paths: Vec<PathBuf>) {
    static WARMING: OnceLock<AtomicBool> = OnceLock::new();
    let flag = WARMING.get_or_init(|| AtomicBool::new(false));
    if flag.swap(true, Ordering::AcqRel) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let _ = resolve_catalog_icons(&paths).await;
        flag.store(false, Ordering::Release);
    });
}

/// Возвращает иконку из каталога (URL) для каждого файла: сначала Modrinth
/// по sha1/sha512, затем CurseForge по fingerprint; пустую строку, если
/// каталоги файл не знают или сети нет.
pub(crate) async fn resolve_catalog_icons(paths: &[PathBuf]) -> Vec<String> {
    let mut out = vec![String::new(); paths.len()];
    if paths.is_empty() {
        return out;
    }
    let owned = paths.to_vec();
    let prepared = tauri::async_runtime::spawn_blocking(move || prepare(owned))
        .await
        .unwrap_or_default();
    let mut pending: Vec<&Prepared> = Vec::new();
    for item in &prepared {
        if let Some(icon) = &item.icon {
            out[item.idx] = icon.clone();
        } else {
            pending.push(item);
        }
    }
    if pending.is_empty() {
        return out;
    }

    let sha1_hashes = unique(pending.iter().map(|p| p.sha1.clone()));
    let sha1_res = modrinth_versions(&sha1_hashes, "sha1").await;
    let sha1_map = sha1_res.clone().unwrap_or_default();
    let mut sha512_map = HashMap::new();
    let mut sha512_ok = true;
    if sha1_res.is_some() {
        let missing = unique(
            pending
                .iter()
                .filter(|p| !sha1_map.contains_key(&p.sha1))
                .map(|p| p.sha512.clone()),
        );
        if !missing.is_empty() {
            if let Some(map) = modrinth_versions(&missing, "sha512").await {
                sha512_map = map;
            } else {
                sha512_ok = false;
            }
        }
    }

    let mut project_ids = Vec::new();
    for item in &pending {
        let version = sha1_map
            .get(&item.sha1)
            .or_else(|| sha512_map.get(&item.sha512));
        if let Some(pid) = version
            .and_then(|v| v.get("project_id"))
            .and_then(|v| v.as_str())
        {
            project_ids.push(pid.to_string());
        }
    }
    let projects = modrinth_projects(&unique(project_ids.into_iter())).await;

    let mut resolved: HashMap<String, String> = HashMap::new();
    let mut updates: Vec<(String, String)> = Vec::new();
    let mut modrinth_definitive: HashMap<String, bool> = HashMap::new();
    for item in &pending {
        let version = sha1_map
            .get(&item.sha1)
            .or_else(|| sha512_map.get(&item.sha512));
        let definitive = match version {
            Some(_) => projects.is_some(),
            None => {
                sha1_res.is_some() && (item.sha512.is_empty() || sha512_ok)
            }
        };
        modrinth_definitive.insert(item.sha1.clone(), definitive);
        let Some(version) = version else {
            continue;
        };
        let Some(projects) = &projects else {
            continue;
        };
        let pid = version
            .get("project_id")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let icon = projects.get(pid).cloned().unwrap_or_default();
        if !icon.is_empty() {
            resolved.insert(item.sha1.clone(), icon.clone());
            updates.push((item.sha1.clone(), icon));
        }
    }

    let need_cf: Vec<&Prepared> = pending
        .iter()
        .copied()
        .filter(|p| !resolved.contains_key(&p.sha1))
        .collect();
    if !need_cf.is_empty() {
        let mut seen_fp = std::collections::HashSet::new();
        let mut fps = Vec::new();
        for item in &need_cf {
            if item.fingerprint != 0 && seen_fp.insert(item.fingerprint) {
                fps.push(item.fingerprint);
            }
        }
        let cf_res = curseforge_matches(&fps).await;
        let cf_map = cf_res.clone().unwrap_or_default();
        for item in &need_cf {
            let icon = cf_map.get(&item.fingerprint).cloned().unwrap_or_default();
            if !icon.is_empty() {
                resolved.insert(item.sha1.clone(), icon.clone());
                updates.push((item.sha1.clone(), icon));
            } else if cf_res.is_some()
                && modrinth_definitive.get(&item.sha1).copied().unwrap_or(false)
            {
                resolved.insert(item.sha1.clone(), String::new());
                updates.push((item.sha1.clone(), String::new()));
            }
        }
    }

    if !updates.is_empty() {
        {
            let cache = cache_lock();
            if let Ok(mut cache) = cache.lock() {
                let now = now_secs();
                for (sha1, icon) in &updates {
                    cache.icons.insert(
                        sha1.clone(),
                        CachedIcon {
                            icon: icon.clone(),
                            at: now,
                        },
                    );
                }
            }
        }
        save_cache();
    }

    for item in &prepared {
        if out[item.idx].is_empty() {
            if let Some(icon) = resolved.get(&item.sha1) {
                out[item.idx] = icon.clone();
            }
        }
    }
    out
}
