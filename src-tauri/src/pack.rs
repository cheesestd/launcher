use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::AppHandle;

use crate::install;

pub const PACK_ID: &str = "evolution";
pub const PACK_NAME: &str = "Epoch: Evolution";
const OLD_PACK_ID: &str = "brasshorizon";
const BRASS_HORIZON_VERSION: &str = "1.0.0";
const CDN: &str = "https://cdn.cheesestd.xyz/packs";
const STATE_FILE: &str = ".epoch-pack.json";
/// Папки и файлы, которые синхронизация не удаляет как лишние. Конфиги модов
/// приходят из манифеста сборки, но пользовательские файлы внутри `config`
/// всё равно переживают обновления, если их нет в манифесте. Карты и точки
/// маршрута Xaero/JourneyMap хранят вне манифеста, поэтому их папки обязаны
/// быть здесь — иначе синхронизация стирает прогресс карты при каждом запуске.
const PROTECTED: [&str; 10] = [
    "config",
    "saves",
    "screenshots",
    "logs",
    "crash-reports",
    "backups",
    "xaero",
    "journeymap",
    "XaeroWaypoints",
    "XaeroWorldMap",
];
const PROTECTED_FILES: [&str; 7] = [
    "options.txt",
    "optionsof.txt",
    "servers.dat",
    "servers.dat_old",
    "usercache.json",
    "usernamecache.json",
    "realms_persistent.json",
];
const WORKERS: usize = 6;
const CANCEL_TEXT: &str = "Загрузка сборки отменена";

fn is_protected_file(path: &str) -> bool {
    !path.contains('/') && !path.contains('\\') && PROTECTED_FILES.contains(&path)
}

fn file_satisfied(path: &str, dest: &Path, state: &State, sha: &str) -> bool {
    if !dest.is_file() {
        return false;
    }
    is_protected_file(path) || state.files.get(path).map(String::as_str) == Some(sha)
}

fn control() -> &'static (AtomicBool, AtomicBool) {
    static CONTROL: OnceLock<(AtomicBool, AtomicBool)> = OnceLock::new();
    CONTROL.get_or_init(|| (AtomicBool::new(false), AtomicBool::new(false)))
}

pub fn cancel() {
    control().0.store(true, Ordering::Relaxed)
}

pub fn reset_cancel() {
    control().0.store(false, Ordering::Relaxed);
}

pub fn pause(on: bool) {
    control().1.store(on, Ordering::Relaxed)
}

fn busy() -> &'static AtomicBool {
    static BUSY: OnceLock<AtomicBool> = OnceLock::new();
    BUSY.get_or_init(|| AtomicBool::new(false))
}

fn cancelled() -> bool {
    control().0.load(Ordering::Relaxed)
}

fn paused() -> bool {
    control().1.load(Ordering::Relaxed)
}

#[derive(Serialize, Deserialize, Default, Clone)]
struct State {
    #[serde(default)]
    version: String,
    #[serde(default)]
    files: HashMap<String, String>,
}

#[derive(Serialize, Clone, Default)]
pub struct PackStatus {
    pub version: String,
    pub local_version: String,
    pub update: bool,
    pub files: u64,
    pub total_bytes: u64,
    pub missing_files: u64,
    pub missing_bytes: u64,
    pub free_bytes: u64,
    pub legacy: bool,
}

pub fn game_dir(root: &Path) -> PathBuf {
    root.join("packs").join(PACK_ID)
}

fn old_pack_dir(root: &Path) -> PathBuf {
    root.join("packs").join(OLD_PACK_ID)
}

/// Переносит уже установленную Evolution из старой папки brasshorizon в evolution,
/// не заставляя скачивать те же файлы заново. Старый Brass Horizon не переносится.
fn migrate_old_pack_dir(root: &Path) -> Result<(), String> {
    let old = old_pack_dir(root);
    let new = game_dir(root);
    if old.is_dir() && !new.exists() && !brass_horizon_present(&old) {
        if let Some(parent) = new.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Не создать {}: {e}", parent.display()))?;
        }
        fs::rename(&old, &new)
            .map_err(|e| format!("Не перенести {} в {}: {e}", old.display(), new.display()))?;
    }
    Ok(())
}

/// Старая Epoch: Brass Horizon (Forge 1.20.1) лежит в той же папке пакета,
/// поэтому узнаём её по версии состояния или по старым модам Forge 1.20.1.
fn brass_horizon_present(dir: &Path) -> bool {
    let state = read_state(dir);
    if state.version.is_empty() {
        return false;
    }
    if state.version == BRASS_HORIZON_VERSION {
        return true;
    }
    state.files.keys().any(|path| {
        path.starts_with("mods/") && path.contains("1.20.1")
    })
}

pub fn legacy_present(root: &Path) -> bool {
    brass_horizon_present(&old_pack_dir(root))
}

/// Удаляет папку прошлой сборки Brass Horizon вместе с её мирами, скриншотами и настройками.
pub fn delete_legacy(root: &Path) -> Result<(), String> {
    let old_pack = old_pack_dir(root);
    if brass_horizon_present(&old_pack) && old_pack.exists() {
        fs::remove_dir_all(&old_pack)
            .map_err(|e| format!("Не удалось удалить старую сборку {}: {e}", old_pack.display()))?;
    }
    Ok(())
}

pub fn is_managed(name: &str) -> bool {
    name == PACK_ID || name == PACK_NAME
}

fn read_state(dir: &Path) -> State {
    fs::read_to_string(dir.join(STATE_FILE))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn write_state(dir: &Path, state: &State) -> Result<(), String> {
    let text = serde_json::to_string(state).map_err(|e| e.to_string())?;
    let part = dir.join(format!("{STATE_FILE}.part"));
    fs::write(&part, text).map_err(|e| format!("Не записать состояние сборки: {e}"))?;
    fs::rename(&part, dir.join(STATE_FILE))
        .map_err(|e| format!("Не сохранить состояние сборки: {e}"))
}

pub fn local_version(root: &Path) -> String {
    read_state(&game_dir(root)).version
}

fn hash_file(path: &Path) -> Result<String, String> {
    use std::io::Read;
    let file = fs::File::open(path).map_err(|e| format!("Не прочитать {}: {e}", path.display()))?;
    let mut reader = std::io::BufReader::with_capacity(1 << 20, file);
    let mut hash = Sha256::new();
    let mut buffer = vec![0u8; 1 << 20];
    loop {
        let read = reader
            .read(&mut buffer)
            .map_err(|e| format!("Не прочитать {}: {e}", path.display()))?;
        if read == 0 {
            break;
        }
        hash.update(&buffer[..read]);
    }
    Ok(hex::encode(hash.finalize()))
}

fn safe_relative(path: &str) -> Result<PathBuf, String> {
    let clean = path.replace('\\', "/");
    if clean.is_empty()
        || clean.starts_with('/')
        || clean.contains(':')
        || clean.split('/').any(|part| part.is_empty() || part == "." || part == "..")
    {
        return Err(format!("Некорректный путь в манифесте сборки: {path}"));
    }
    Ok(clean
        .split('/')
        .collect::<PathBuf>())
}

fn local_path(dir: &Path, path: &str) -> Result<PathBuf, String> {
    Ok(dir.join(safe_relative(path)?))
}

struct Plan {
    version: String,
    base: String,
    wanted: HashMap<String, String>,
    queue: Vec<(String, u64, String)>,
    total_bytes: u64,
    total_all: u64,
    files_all: u64,
}

async fn plan(client: &reqwest::Client, dir: &Path) -> Result<Plan, String> {
    let latest = install::http_json(client, &format!("{CDN}/{PACK_ID}/latest.json")).await?;
    let version = latest
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if version.is_empty() {
        return Err("В latest.json нет версии сборки".into());
    }
    let manifest =
        install::http_json(client, &format!("{CDN}/{PACK_ID}/{version}/manifest.json")).await?;
    let files = manifest
        .get("files")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    if files.is_empty() {
        return Err(format!("Манифест сборки {version} пуст"));
    }

    let state = read_state(dir);
    let mut wanted: HashMap<String, String> = HashMap::new();
    let mut queue: Vec<(String, u64, String)> = vec![];
    let mut total_all = 0u64;
    for file in &files {
        let (Some(path), Some(sha)) = (
            file.get("path").and_then(|v| v.as_str()),
            file.get("sha256").and_then(|v| v.as_str()),
        ) else {
            continue;
        };
        let dest = local_path(dir, path)?;
        let size = file.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
        total_all += size;
        wanted.insert(path.to_string(), sha.to_string());
        // Файл считается установленным, если он записан в состоянии с тем же хэшем
        // и ещё существует на диске. Размер не сверяем: часть конфигов (iris,
        // indigo, packetfixer) игра переписывает при запуске, и это не должно
        // выглядеть как доступное обновление сборки. Пользовательские файлы
        // верхнего уровня (options.txt и т. п.) не перезаписываем, если они уже есть.
        let same = file_satisfied(path, &dest, &state, sha);
        if !same {
            queue.push((path.to_string(), size, sha.to_string()));
        }
    }
    let total_bytes = queue.iter().map(|(_, size, _)| *size).sum();
    Ok(Plan {
        base: format!("{CDN}/{PACK_ID}/{version}"),
        version,
        wanted,
        queue,
        total_bytes,
        total_all,
        files_all: files.len() as u64,
    })
}

/// Сравнивает локальную сборку с CDN, ничего не скачивая.
pub async fn check(root: &Path) -> Result<PackStatus, String> {
    migrate_old_pack_dir(root)?;
    let dir = game_dir(root);
    let client = install::client()?;
    let plan = plan(&client, &dir).await?;
    let state = read_state(&dir);
    Ok(PackStatus {
        // Обновление сборки — это новая версия, а не пропавший файл рантайм-кэша
        // (например, yt-cache DreamDisplays, который игра сама чистит при запуске).
        // Целостность файлов при той же версии проверяет отдельная сверка.
        update: state.version != plan.version,
        version: plan.version,
        local_version: state.version,
        files: plan.files_all,
        total_bytes: plan.total_all,
        missing_files: plan.queue.len() as u64,
        missing_bytes: plan.total_bytes,
        free_bytes: crate::files::free_bytes(&dir).unwrap_or(0),
        legacy: legacy_present(root),
    })
}

/// Полная сверка sha256 всех файлов сборки.
pub async fn verify(app: Option<&AppHandle>, root: &Path) -> Result<Vec<String>, String> {
    migrate_old_pack_dir(root)?;
    let dir = game_dir(root);
    let client = install::client()?;
    let plan = plan(&client, &dir).await?;
    let total = plan.files_all.max(1);
    let mut broken = vec![];
    let mut index = 0u64;
    for (path, want) in &plan.wanted {
        if cancelled() {
            return Err(CANCEL_TEXT.into());
        }
        index += 1;
        if index % 20 == 0 {
            let pct = 88 + (index * 10 / total).min(10) as u32;
            let pack_pct = (index * 100 / total).min(100) as u32;
            install::say_pack(
                app,
                pct.min(99),
                &format!("Проверяем файлы: {index} из {total}"),
                pack_pct.min(99),
            );
        }
        let dest = local_path(&dir, path)?;
        if !dest.is_file() {
            broken.push(path.clone());
            continue;
        }
        if is_protected_file(path) {
            continue;
        }
        match hash_file(&dest) {
            Ok(got) if &got == want => {}
            _ => broken.push(path.clone()),
        }
    }
    install::say_pack(app, 99, "Сверка файлов закончена", 100);
    Ok(broken)
}

/// Удаляет управляемые файлы сборки, сохраняя миры, скриншоты и личные настройки.
fn wipe(dir: &Path) -> Result<(), String> {
    let state = read_state(dir);
    for path in state.files.keys() {
        let dest = local_path(dir, path)?;
        if dest.is_file() {
            let _ = fs::remove_file(&dest);
        }
    }
    let _ = fs::remove_file(dir.join(STATE_FILE));
    Ok(())
}

pub async fn reinstall(app: Option<&AppHandle>, root: &Path) -> Result<String, String> {
    migrate_old_pack_dir(root)?;
    let dir = game_dir(root);
    fs::create_dir_all(&dir).map_err(|e| format!("Не создать {}: {e}", dir.display()))?;
    install::say_pack(app, 88, "Готовим переустановку сборки…", 0);
    wipe(&dir)?;
    sync(app, root).await
}

/// Скачивает отличия и удаляет лишнее. Уважает паузу и отмену.
async fn sync_inner(app: Option<&AppHandle>, root: &Path) -> Result<String, String> {
    migrate_old_pack_dir(root)?;
    let dir = game_dir(root);
    fs::create_dir_all(&dir).map_err(|e| format!("Не создать {}: {e}", dir.display()))?;
    control().1.store(false, Ordering::Relaxed);
    let client = install::client()?;
    install::say_pack(app, 88, "Смотрим версию сборки…", 0);

    let plan = plan(&client, &dir).await?;
    let Plan {
        version,
        base,
        wanted,
        queue,
        total_bytes: total,
        ..
    } = plan;
    let state = read_state(&dir);

    if let Some(free) = crate::files::free_bytes(&dir) {
        if total > 0 && total + 64 * 1024 * 1024 > free {
            return Err(format!(
                "Мало места на диске: нужно {} МБ, свободно {} МБ",
                (total + 64 * 1024 * 1024) / 1_048_576,
                free / 1_048_576
            ));
        }
    }

    let done = Arc::new(AtomicU64::new(0));
    let done_files = Arc::new(AtomicUsize::new(0));
    let shown = Arc::new(AtomicU64::new(0));
    // Версию в состоянии обновляем только после успешной докачки всех файлов,
    // чтобы отменённое обновление не выглядело установленным.
    let checked = Arc::new(Mutex::new(State {
        version: state.version.clone(),
        files: state.files.clone(),
    }));
    let saved_at = Arc::new(AtomicU64::new(0));
    let count = queue.len();
    let files_total = queue.len();
    if count > 0 {
        install::say_pack(
            app,
            89,
            &format!("Обновляем сборку: {count} файлов, {} МБ…", total / 1_048_576),
            0,
        );
        let queue = Arc::new(Mutex::new(queue.into_iter()));
        let error: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
        let mut workers = vec![];
        for _ in 0..WORKERS.min(count.max(1)) {
            let queue = queue.clone();
            let client = client.clone();
            let done = done.clone();
            let done_files = done_files.clone();
            let shown = shown.clone();
            let checked = checked.clone();
            let saved_at = saved_at.clone();
            let error = error.clone();
            let app = app.cloned();
            let base = base.clone();
            let dir = dir.clone();
            let initial_cancel = cancelled();
            if initial_cancel {
                if let Ok(mut slot) = error.lock() {
                    if slot.is_none() {
                        *slot = Some(CANCEL_TEXT.into());
                    }
                }
                break;
            }
            workers.push(tauri::async_runtime::spawn(async move {
                loop {
                    if error.lock().map(|e| e.is_some()).unwrap_or(true) {
                        return;
                    }
                    while paused() {
                        if cancelled() {
                            if let Ok(mut slot) = error.lock() {
                                if slot.is_none() {
                                    *slot = Some(CANCEL_TEXT.into());
                                }
                            }
                            return;
                        }
                        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
                    }
                    if cancelled() {
                        if let Ok(mut slot) = error.lock() {
                            if slot.is_none() {
                                *slot = Some(CANCEL_TEXT.into());
                            }
                        }
                        return;
                    }
                    let item = queue.lock().ok().and_then(|mut q| q.next());
                    let Some((path, size, sha)) = item else {
                        return;
                    };
                    let url = format!("{base}/{path}");
                    let dest = match local_path(&dir, &path) {
                        Ok(dest) => dest,
                        Err(e) => {
                            if let Ok(mut slot) = error.lock() {
                                if slot.is_none() {
                                    *slot = Some(e);
                                }
                            }
                            return;
                        }
                    };
                    if let Err(e) = download(&client, &url, &dest, size, &sha).await {
                        if let Ok(mut slot) = error.lock() {
                            if slot.is_none() {
                                *slot = Some(e);
                            }
                        }
                        return;
                    }
                    if let Ok(mut st) = checked.lock() {
                        st.files.insert(path.clone(), sha.clone());
                    }
                    let now = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_millis() as u64)
                        .unwrap_or(0);
                    if now.saturating_sub(saved_at.load(Ordering::Relaxed)) > 3000 {
                        saved_at.store(now, Ordering::Relaxed);
                        if let Ok(st) = checked.lock() {
                            let _ = write_state(&dir, &st);
                        }
                    }
                    let at = done.fetch_add(size, Ordering::Relaxed) + size;
                    let files = done_files.fetch_add(1, Ordering::Relaxed) + 1;
                    let before = shown.load(Ordering::Relaxed);
                    if at < total && at.saturating_sub(before) < 1024 * 1024 {
                        continue;
                    }
                    shown.store(at, Ordering::Relaxed);
                    let pct = 89 + ((total.max(1) as f64).min(at as f64) * 10.0 / total.max(1) as f64) as u32;
                    let pack_pct = ((total.max(1) as f64).min(at as f64) * 100.0 / total.max(1) as f64) as u32;
                    install::say_pack(
                        app.as_ref(),
                        pct.min(99),
                        &format!(
                            "Сборка: {} из {} файлов · {} из {} МБ",
                            files,
                            files_total,
                            at / 1_048_576,
                            total / 1_048_576
                        ),
                        pack_pct.min(99),
                    );
                }
            }));
        }
        for worker in workers {
            let _ = worker.await;
        }
        if let Some(e) = error.lock().ok().and_then(|e| e.clone()) {
            return Err(e);
        }
    }

    let mut extra = vec![];
    let wanted_set: HashSet<String> = wanted.keys().cloned().collect();
    collect_extra(&dir, &dir, &wanted_set, &mut extra);
    for path in extra {
        if path.is_dir() {
            let _ = fs::remove_dir_all(&path);
        } else {
            let _ = fs::remove_file(&path);
        }
    }

    let mut final_state = checked
        .lock()
        .map(|st| st.clone())
        .unwrap_or_else(|_| State::default());
    final_state.version = version.clone();
    for (path, sha) in wanted {
        final_state.files.insert(path, sha);
    }
    final_state.files.retain(|path, _| wanted_set.contains(path));
    write_state(&dir, &final_state)?;
    install::say_pack(app, 99, &format!("Сборка {version} готова"), 100);
    Ok(version)
}

fn part_path(dest: &Path) -> PathBuf {
    let name = dest
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| "download".to_string());
    dest.with_file_name(format!("{name}.part"))
}

async fn try_download(
    client: &reqwest::Client,
    url: &str,
    part: &Path,
    dest: &Path,
    size: u64,
    sha256: &str,
) -> Result<(), String> {
    use std::io::Write;
    let resume = fs::metadata(part).map(|m| m.len()).unwrap_or(0);
    let mut request = client.get(url);
    if resume > 0 && resume < size {
        request = request.header(reqwest::header::RANGE, format!("bytes={resume}-"));
    }
    let response = request.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    if !status.is_success() && status.as_u16() != 206 {
        return Err(format!("HTTP {status}"));
    }
    let append = resume > 0 && status.as_u16() == 206;
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    let mut file = if append {
        fs::OpenOptions::new().append(true).open(part)
    } else {
        fs::File::create(part)
    }
    .map_err(|e| format!("Не записать {}: {e}", part.display()))?;
    file.write_all(&bytes)
        .map_err(|e| format!("Не записать {}: {e}", part.display()))?;
    drop(file);
    let got = fs::metadata(part).map(|m| m.len()).unwrap_or(0);
    if got != size {
        let _ = fs::remove_file(part);
        return Err(format!("ожидали {size} байт, получили {got}"));
    }
    if hash_file(part)? != sha256 {
        let _ = fs::remove_file(part);
        return Err("хэш не совпал".into());
    }
    fs::rename(part, dest).map_err(|e| format!("Не переименовать {}: {e}", dest.display()))
}

async fn download(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    size: u64,
    sha256: &str,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Не создать {}: {e}", parent.display()))?;
    }
    if dest.is_file() {
        let good = fs::metadata(dest).map(|m| m.len() == size).unwrap_or(false)
            && hash_file(dest).map(|h| h == sha256).unwrap_or(false);
        if good {
            return Ok(());
        }
        let _ = fs::remove_file(dest);
    }
    let part = part_path(dest);
    let mut last = String::new();
    for attempt in 1..=3u32 {
        if cancelled() {
            return Err(CANCEL_TEXT.into());
        }
        match try_download(client, url, &part, dest, size, sha256).await {
            Ok(()) => return Ok(()),
            Err(e) => {
                if cancelled() {
                    let _ = fs::remove_file(&part);
                    return Err(CANCEL_TEXT.into());
                }
                last = e;
                let _ = fs::remove_file(&part);
                tokio::time::sleep(std::time::Duration::from_millis(400 * u64::from(attempt))).await;
            }
        }
    }
    Err(format!("Не скачалось {url}: {last}"))
}

fn collect_extra(base: &Path, dir: &Path, wanted: &HashSet<String>, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let relative = path
            .strip_prefix(base)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
            if !relative.contains('/') && PROTECTED.contains(&name.as_str()) {
                continue;
            }
            collect_extra(base, &path, wanted, out);
            continue;
        }
        if name == STATE_FILE || name.ends_with(".part") {
            continue;
        }
        if !relative.contains('/') && PROTECTED_FILES.contains(&name.as_str()) {
            continue;
        }
        if !wanted.contains(&relative) {
            out.push(path);
        }
    }
}

/// Единая точка входа: не даёт запустить две загрузки одновременно.
pub async fn sync(app: Option<&AppHandle>, root: &Path) -> Result<String, String> {
    if busy().swap(true, Ordering::Relaxed) {
        return Err("Загрузка сборки уже идёт".into());
    }
    let out = sync_inner(app, root).await;
    busy().store(false, Ordering::Relaxed);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collect_extra_keeps_user_config_and_protected_dirs() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let root = std::env::temp_dir().join(format!("epoch-pack-extra-{}-{stamp}", std::process::id()));
        for path in [
            "config/mod/user.toml",
            "config/mod/extra.toml",
            "saves/world/level.dat",
            "journeymap/data/mp/server/overworld/0/0.png",
            "xaero/XaeroWaypoints/server/waypoints.txt",
            "mods/pack.jar",
            "stray.txt",
        ] {
            let full = root.join(path);
            fs::create_dir_all(full.parent().unwrap()).unwrap();
            fs::write(&full, b"data").unwrap();
        }
        let wanted: HashSet<String> = ["mods/pack.jar".to_string()].into_iter().collect();
        let mut extra = vec![];
        collect_extra(&root, &root, &wanted, &mut extra);
        let names: Vec<String> = extra
            .iter()
            .map(|path| path.strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/"))
            .collect();
        assert_eq!(names, vec!["stray.txt".to_string()]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn protected_files_keep_local_copy_on_pack_update() {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let root = std::env::temp_dir().join(format!("epoch-pack-protected-{}-{stamp}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let options = root.join("options.txt");
        fs::write(&options, b"user settings").unwrap();
        let state = State {
            version: "1.3.0".into(),
            files: HashMap::from([("options.txt".to_string(), "old-sha".to_string())]),
        };
        assert!(file_satisfied("options.txt", &options, &state, "new-sha"));
        assert!(!file_satisfied("options.txt", &root.join("missing.txt"), &state, "new-sha"));
        assert!(!file_satisfied("config/mod.toml", &root.join("mod.toml"), &state, "new-sha"));
        let cfg = root.join("mod.toml");
        fs::write(&cfg, b"old").unwrap();
        assert!(!file_satisfied("config/mod.toml", &cfg, &state, "new-sha"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn part_path_does_not_collide_for_same_stem() {
        let json = part_path(Path::new("emotes/SPE_Gait4.json"));
        let png = part_path(Path::new("emotes/SPE_Gait4.png"));
        assert_ne!(json, png);
        assert_eq!(json.file_name().unwrap(), "SPE_Gait4.json.part");
    }
}
