use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::{data_dir, find_java, game_root, installed_versions, slots};

const OLD_LOG_DAYS: u32 = 14;

/// Свободное место рядом с папкой. None, если определить не удалось.
pub fn free_bytes(dir: &Path) -> Option<u64> {
    let mut probe = dir.to_path_buf();
    for _ in 0..8 {
        if probe.exists() {
            break;
        }
        match probe.parent() {
            Some(parent) if parent != probe => probe = parent.to_path_buf(),
            _ => break,
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let wide: Vec<u16> = probe
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let mut free = 0u64;
        let ok = unsafe {
            windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(
                wide.as_ptr(),
                &mut free,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if ok != 0 {
            return Some(free);
        }
    }
    #[cfg(unix)]
    {
        let output = crate::hidden_command("df")
            .arg("-kP")
            .arg(&probe)
            .output()
            .ok()?;
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            if let Some(line) = text.lines().rev().find(|line| !line.trim().is_empty()) {
                let fields: Vec<&str> = line.split_whitespace().collect();
                if fields.len() >= 4 {
                    if let Ok(kb) = fields[3].parse::<u64>() {
                        return Some(kb.saturating_mul(1024));
                    }
                }
            }
        }
    }
    let _ = probe;
    None
}
const LOG_DIRS: [&str; 2] = ["logs", "crash-reports"];
const OWN_DIRS: [&str; 3] = ["versions", "profiles", "objects"];
const SHARED_DIRS: [&str; 4] = ["mods", "resourcepacks", "shaderpacks", "datapacks"];
const MIN_SHARE_BYTES: u64 = 64 * 1024;

fn dir_size(path: &Path) -> u64 {
    let Ok(rd) = fs::read_dir(path) else { return 0 };
    let mut total = 0;
    for e in rd.flatten() {
        let Ok(meta) = fs::symlink_metadata(e.path()) else {
            continue;
        };
        if meta.is_dir() {
            total += dir_size(&e.path());
        } else if meta.is_file() {
            total += meta.len();
        }
    }
    total
}

fn cutoff(days: u32) -> SystemTime {
    SystemTime::now()
        .checked_sub(Duration::from_secs(u64::from(days.max(1)) * 86_400))
        .unwrap_or(UNIX_EPOCH)
}

fn open_path(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|e| format!("Не удалось создать {}: {e}", path.display()))?;
    crate::open_native(path, false)
}

fn safe_name(name: &str) -> Option<&str> {
    let name = name.trim();
    if name.is_empty() || name == "." || name == ".." {
        return None;
    }
    if name.contains('/') || name.contains('\\') || name.contains(':') {
        return None;
    }
    Some(name)
}

fn build_dirs() -> Vec<(String, PathBuf)> {
    let root = game_root();
    let mut out: Vec<(String, PathBuf)> = installed_versions(&root)
        .map(|id| (id.clone(), root.join("versions").join(id)))
        .collect();
    if let Ok(rd) = fs::read_dir(root.join("profiles")) {
        for e in rd.flatten() {
            if !e.path().is_dir() {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            if out.iter().any(|(n, _)| n == &name) {
                continue;
            }
            out.push((name, e.path()));
        }
    }
    out
}

fn running_builds() -> HashSet<String> {
    slots()
        .lock()
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default()
}

fn cache_dirs() -> Vec<PathBuf> {
    let mut out = vec![data_dir().join("tmp"), data_dir().join("cache")];
    let root = game_root();
    for id in installed_versions(&root) {
        out.push(root.join("versions").join(id).join("natives"));
    }
    out
}

fn cache_size_impl() -> u64 {
    cache_dirs().iter().map(|p| dir_size(p)).sum()
}

#[tauri::command]
pub fn cache_size() -> u64 {
    cache_size_impl()
}

#[tauri::command]
pub fn clear_cache() -> u64 {
    let freed = cache_size_impl();
    for p in cache_dirs() {
        let _ = fs::remove_dir_all(p);
    }
    freed
}

fn copy_dir(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(|e| format!("Не удалось создать {}: {e}", to.display()))?;
    let rd =
        fs::read_dir(from).map_err(|e| format!("Не удалось прочитать {}: {e}", from.display()))?;
    for e in rd.flatten() {
        let src = e.path();
        let dst = to.join(e.file_name());
        let meta = fs::symlink_metadata(&src).map_err(|e| e.to_string())?;
        if meta.is_dir() {
            copy_dir(&src, &dst)?;
        } else if meta.is_file() {
            fs::copy(&src, &dst)
                .map_err(|e| format!("Не удалось скопировать {}: {e}", src.display()))?;
        }
    }
    Ok(())
}

fn move_entry(src: &Path, dst: &Path) -> Result<(), String> {
    if dst.exists() {
        return Err(format!("В новой папке уже есть {}", dst.display()));
    }
    match fs::rename(src, dst) {
        Ok(()) => Ok(()),
        Err(_) => {
            let meta = fs::symlink_metadata(src).map_err(|e| e.to_string())?;
            if meta.is_dir() {
                copy_dir(src, dst)?;
                fs::remove_dir_all(src).map_err(|e| e.to_string())?;
            } else {
                fs::copy(src, dst).map_err(|e| e.to_string())?;
                fs::remove_file(src).map_err(|e| e.to_string())?;
            }
            Ok(())
        }
    }
}

fn move_game_root(old: &Path, new: &Path) -> Result<(), String> {
    if old == new || !old.exists() {
        return Ok(());
    }
    let old_abs = old.canonicalize().unwrap_or_else(|_| old.to_path_buf());
    let new_abs = new.canonicalize().unwrap_or_else(|_| new.to_path_buf());
    if new_abs.starts_with(&old_abs) || old_abs.starts_with(&new_abs) {
        return Err("Новая папка не должна лежать внутри старой или содержать её".into());
    }
    let empty_target = fs::read_dir(new)
        .map(|mut rd| rd.next().is_none())
        .unwrap_or(true);
    if empty_target {
        let _ = fs::remove_dir(new);
        if let Some(parent) = new.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        match fs::rename(old, new) {
            Ok(()) => return Ok(()),
            Err(_) => {
                copy_dir(old, new)?;
                fs::remove_dir_all(old).map_err(|e| e.to_string())?;
                return Ok(());
            }
        }
    }
    let entries: Vec<_> = fs::read_dir(old)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|e| (e.path(), e.file_name()))
        .collect();
    for (_, name) in &entries {
        if new.join(name).exists() {
            return Err(format!(
                "В новой папке уже есть «{}» — выбери пустую папку",
                name.to_string_lossy()
            ));
        }
    }
    for (src, name) in entries {
        move_entry(&src, &new.join(name))?;
    }
    let _ = fs::remove_dir(old);
    Ok(())
}

#[tauri::command]
pub async fn set_game_dir(path: String, move_data: bool) -> Result<String, String> {
    let path = path.trim().to_string();
    if path.is_empty() {
        return Err("Путь к папке пуст".into());
    }
    let old = game_root();
    let new = PathBuf::from(&path);
    let target = path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        fs::create_dir_all(&new)
            .map_err(|e| format!("Не удалось создать {}: {e}", new.display()))?;
        if move_data {
            move_game_root(&old, &new)?;
        }
        let mut cfg = crate::read_config();
        if let Some(obj) = cfg.as_object_mut() {
            obj.insert("gameDir".into(), Value::String(target.clone()));
        }
        crate::write_config(&cfg)?;
        Ok::<_, String>(target)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn pick_game_dir() -> Option<String> {
    rfd::FileDialog::new()
        .set_title("Папка игры Epoch")
        .set_directory(game_root())
        .pick_folder()
        .map(|p| p.to_string_lossy().into_owned())
}

fn backups_root_file() -> PathBuf {
    data_dir().join("backups-root.txt")
}

fn backups_root() -> Option<PathBuf> {
    let raw = fs::read_to_string(backups_root_file()).ok()?;
    let p = PathBuf::from(raw.trim());
    (p.is_absolute() && p.is_dir()).then_some(p)
}

#[tauri::command]
pub fn backups_root_dir() -> Option<String> {
    backups_root().map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn pick_backups_root() -> Result<Option<String>, String> {
    let start = backups_root().unwrap_or_else(game_root);
    let Some(dir) = rfd::FileDialog::new()
        .set_title("Папка для бэкапов")
        .set_directory(start)
        .pick_folder()
    else {
        return Ok(None);
    };
    let probe = dir.join(".epoch-write-test");
    fs::write(&probe, b"ok").map_err(|e| format!("В эту папку нельзя записывать: {e}"))?;
    let _ = fs::remove_file(&probe);
    let file = backups_root_file();
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&file, dir.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    Ok(Some(dir.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn reset_backups_root() -> Result<(), String> {
    match fs::remove_file(backups_root_file()) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Не удалось сбросить папку бэкапов: {e}")),
    }
}

#[tauri::command]
pub fn open_profile_folder(name: String) -> Result<(), String> {
    let root = game_root();
    if crate::pack::is_managed(&name) {
        return open_path(&crate::pack::game_dir(&root));
    }
    let Some(name) = safe_name(&name) else {
        return Err("Некорректное имя сборки".into());
    };
    let versions = root.join("versions").join(name);
    let profiles = root.join("profiles").join(name);
    let dir = if versions.is_dir() {
        versions
    } else if profiles.is_dir() {
        profiles
    } else {
        versions
    };
    open_path(&dir)
}

#[derive(Default)]
struct Seen {
    links: HashMap<(u64, u64), (u64, u32)>,
}

impl Seen {
    fn shared(&self) -> u64 {
        self.links.values().map(|(size, _)| *size).sum()
    }
    fn saved(&self) -> u64 {
        self.links
            .values()
            .map(|(size, refs)| size * u64::from(refs.saturating_sub(1)))
            .sum()
    }
}

#[cfg(windows)]
fn linked_key(path: &Path, _meta: &fs::Metadata) -> Option<(u64, u64)> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
    };
    let file = fs::File::open(path).ok()?;
                                                                                        
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    let ok = unsafe { GetFileInformationByHandle(file.as_raw_handle() as _, &mut info) };
    if ok == 0 || info.nNumberOfLinks < 2 {
        return None;
    }
    Some((
        info.dwVolumeSerialNumber as u64,
        ((info.nFileIndexHigh as u64) << 32) | info.nFileIndexLow as u64,
    ))
}

#[cfg(not(windows))]
fn linked_key(_path: &Path, _meta: &fs::Metadata) -> Option<(u64, u64)> {
    None
}

fn add_usage(u: &mut BuildUsage, top: &str, bytes: u64) {
    match top {
        "mods" => u.mods += bytes,
        "saves" => u.saves += bytes,
        "screenshots" => u.screenshots += bytes,
        "logs" => u.logs += bytes,
        "crash-reports" => u.crash_reports += bytes,
        "resourcepacks" => u.resourcepacks += bytes,
        "shaderpacks" => u.shaderpacks += bytes,
        _ => u.other += bytes,
    }
    u.total += bytes;
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildUsage {
    pub name: String,
    pub total: u64,
    pub mods: u64,
    pub saves: u64,
    pub screenshots: u64,
    pub logs: u64,
    pub crash_reports: u64,
    pub resourcepacks: u64,
    pub shaderpacks: u64,
    pub other: u64,
    pub shared: u64,
    pub old_logs: u64,
}

#[derive(Default, Serialize)]
pub struct DiskUsage {
    pub builds: Vec<BuildUsage>,
    pub shared: u64,
    pub saved: u64,
    pub game: u64,
}

fn walk_usage(dir: &Path, top: &str, u: &mut BuildUsage, seen: &mut Seen, cutoff: SystemTime) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    let may_link = SHARED_DIRS.contains(&top);
    for e in rd.flatten() {
        let path = e.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.is_dir() {
            walk_usage(&path, top, u, seen, cutoff);
            continue;
        }
        if !meta.is_file() {
            continue;
        }
        if may_link {
            if let Some(key) = linked_key(&path, &meta) {
                let entry = seen.links.entry(key).or_insert((meta.len(), 0));
                entry.1 += 1;
                u.shared += meta.len();
                continue;
            }
        }
        if LOG_DIRS.contains(&top) && meta.modified().map(|t| t < cutoff).unwrap_or(false) {
            u.old_logs += meta.len();
        }
        add_usage(u, top, meta.len());
    }
}

fn measure_build(name: &str, dir: &Path, seen: &mut Seen, cutoff: SystemTime) -> BuildUsage {
    let mut u = BuildUsage {
        name: name.to_string(),
        ..Default::default()
    };
    let Ok(rd) = fs::read_dir(dir) else { return u };
    for e in rd.flatten() {
        let path = e.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        let top = e.file_name().to_string_lossy().to_string();
        if meta.is_dir() {
            walk_usage(&path, &top, &mut u, seen, cutoff);
        } else if meta.is_file() {
            add_usage(&mut u, "", meta.len());
        }
    }
    u
}

fn disk_usage_impl() -> DiskUsage {
    let cut = cutoff(OLD_LOG_DAYS);
    let mut seen = Seen::default();
    let mut builds: Vec<BuildUsage> = build_dirs()
        .iter()
        .map(|(name, dir)| measure_build(name, dir, &mut seen, cut))
        .collect();
    builds.sort_by(|a, b| b.total.cmp(&a.total).then_with(|| a.name.cmp(&b.name)));
    let root = game_root();
    let game = fs::read_dir(&root)
        .map(|rd| {
            rd.flatten()
                .filter(|e| !OWN_DIRS.contains(&e.file_name().to_string_lossy().as_ref()))
                .map(|e| {
                    let p = e.path();
                    match fs::symlink_metadata(&p) {
                        Ok(m) if m.is_dir() => dir_size(&p),
                        Ok(m) => m.len(),
                        Err(_) => 0,
                    }
                })
                .sum()
        })
        .unwrap_or(0);
    DiskUsage {
        builds,
        shared: seen.shared(),
        saved: seen.saved(),
        game,
    }
}

#[tauri::command]
pub async fn disk_usage() -> Result<DiskUsage, String> {
    tauri::async_runtime::spawn_blocking(disk_usage_impl)
        .await
        .map_err(|e| e.to_string())
}

fn remove_old_logs(dir: &Path, cut: SystemTime) -> u64 {
    let Ok(rd) = fs::read_dir(dir) else { return 0 };
    let mut freed = 0;
    for e in rd.flatten() {
        let path = e.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.is_dir() {
            freed += remove_old_logs(&path, cut);
            let _ = fs::remove_dir(&path);
        } else if meta.is_file()
            && meta.modified().map(|t| t < cut).unwrap_or(false)
            && fs::remove_file(&path).is_ok()
        {
            freed += meta.len();
        }
    }
    freed
}

fn clean_old_logs_impl(profile: Option<String>) -> Result<u64, String> {
    let running = running_builds();
    let dirs: Vec<PathBuf> = match profile {
        Some(name) => {
            let Some(name) = safe_name(&name) else {
                return Err("Некорректное имя сборки".into());
            };
            if running.contains(name) {
                return Err("Закрой игру этой сборки, чтобы удалить её логи".into());
            }
            let root = game_root();
            let dir = if root.join("versions").join(name).is_dir() {
                root.join("versions").join(name)
            } else {
                root.join("profiles").join(name)
            };
            vec![dir]
        }
        None => build_dirs()
            .into_iter()
            .filter(|(name, _)| !running.contains(name))
            .map(|(_, dir)| dir)
            .collect(),
    };
    let cut = cutoff(OLD_LOG_DAYS);
    let mut freed = 0;
    for dir in dirs {
        for sub in LOG_DIRS {
            freed += remove_old_logs(&dir.join(sub), cut);
        }
    }
    Ok(freed)
}

#[tauri::command]
pub async fn clean_old_logs(profile: Option<String>) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || clean_old_logs_impl(profile))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DedupReport {
    pub files: u32,
    pub unique: u32,
    pub linked: u32,
    pub total_bytes: u64,
    pub saved_bytes: u64,
    pub store_bytes: u64,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub note: String,
}

fn file_hash(path: &Path) -> Option<String> {
    use md5::{Digest, Md5};
    let mut file = fs::File::open(path).ok()?;
    let mut h = Md5::new();
    let mut buf = vec![0u8; 128 * 1024];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => h.update(&buf[..n]),
            Err(_) => return None,
        }
    }
    Some(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

fn object_path(hash: &str) -> Option<PathBuf> {
    if hash.len() != 32 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let hash = hash.to_ascii_lowercase();
    Some(game_root().join("objects").join(&hash[..2]).join(hash))
}

fn shared_files() -> Vec<(PathBuf, u64)> {
    let root = game_root();
    let mut dirs = vec![root.clone()];
    dirs.extend(build_dirs().into_iter().map(|(_, d)| d));
    let mut out = vec![];
    for dir in dirs {
        for sub in SHARED_DIRS {
            let Ok(rd) = fs::read_dir(dir.join(sub)) else {
                continue;
            };
            for e in rd.flatten() {
                let Ok(meta) = e.metadata() else { continue };
                if meta.is_file() && meta.len() >= MIN_SHARE_BYTES {
                    out.push((e.path(), meta.len()));
                }
            }
        }
    }
    out
}

fn link_over(object: &Path, dest: &Path) -> bool {
    let Some(dir) = dest.parent() else {
        return false;
    };
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let mut tmp_name = dest
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    tmp_name.push(".link");
    let tmp = dest.with_file_name(tmp_name);
    let _ = fs::remove_file(&tmp);
    if fs::hard_link(object, &tmp).is_err() {
        let _ = fs::remove_file(&tmp);
        return false;
    }
    if fs::rename(&tmp, dest).is_err() {
        let _ = fs::remove_file(&tmp);
        return false;
    }
    true
}

fn dedupe_impl(apply: bool) -> DedupReport {
    let mut by_hash: HashMap<String, Vec<(PathBuf, u64)>> = HashMap::new();
    for (path, size) in shared_files() {
        if let Some(hash) = file_hash(&path) {
            by_hash.entry(hash).or_default().push((path, size));
        }
    }
    let mut report = DedupReport::default();
    for (hash, group) in &by_hash {
        let size = group.first().map(|(_, s)| *s).unwrap_or(0);
        report.files += group.len() as u32;
        report.unique += 1;
        report.total_bytes += size;
        report.saved_bytes += size * (group.len() as u64 - 1);
        if !apply {
            continue;
        }
        let Some(object) = object_path(hash) else {
            continue;
        };
        if !object.exists() {
            if let (Some((first, _)), Some(parent)) = (group.first(), object.parent()) {
                if fs::create_dir_all(parent).is_ok() {
                    let _ = fs::hard_link(first, &object);
                }
            }
        }
        if !object.exists() {
            continue;
        }
        for (path, _) in group {
            if link_over(&object, path) {
                report.linked += 1;
            }
        }
    }
    report.store_bytes = dir_size(&game_root().join("objects"));
    if apply && report.files > 0 && report.linked == 0 {
        report.note =
            "Файловая система не поддерживает жёсткие ссылки — общее хранилище не включилось"
                .into();
    }
    report
}

#[tauri::command]
pub async fn dedupe_scan() -> Result<DedupReport, String> {
    tauri::async_runtime::spawn_blocking(|| dedupe_impl(false))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn dedupe_run() -> Result<DedupReport, String> {
    tauri::async_runtime::spawn_blocking(|| dedupe_impl(true))
        .await
        .map_err(|e| e.to_string())
}

fn store_gc_impl() -> u64 {
    let alive: HashSet<String> = shared_files()
        .iter()
        .filter_map(|(p, _)| file_hash(p))
        .collect();
    let store = game_root().join("objects");
    let mut freed = 0;
    let Ok(shards) = fs::read_dir(&store) else {
        return 0;
    };
    for shard in shards.flatten() {
        if !shard.path().is_dir() {
            continue;
        }
        let Ok(objects) = fs::read_dir(shard.path()) else {
            continue;
        };
        for obj in objects.flatten() {
            let name = obj.file_name().to_string_lossy().to_string();
            if alive.contains(&name) {
                continue;
            }
            let size = obj.metadata().map(|m| m.len()).unwrap_or(0);
            if fs::remove_file(obj.path()).is_ok() {
                freed += size;
            }
        }
        let _ = fs::remove_dir(shard.path());
    }
    freed
}

#[tauri::command]
pub async fn dedupe_gc() -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(store_gc_impl)
        .await
        .map_err(|e| e.to_string())
}

fn managed_java_dir() -> PathBuf {
    data_dir().join("java")
}

fn java_bin(dir: &Path) -> Option<PathBuf> {
    for name in ["javaw.exe", "java.exe", "java"] {
        let p = dir.join("bin").join(name);
        if p.is_file() {
            return Some(p);
        }
        let p = dir.join(name);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

fn java_version_uncached(path: &Path) -> Option<String> {
    let out = crate::hidden_command(path).arg("-version").output().ok()?;
    let text = String::from_utf8_lossy(&out.stderr);
    for line in text.lines() {
        let Some(i) = line.find("version \"") else {
            continue;
        };
        let rest = &line[i + 9..];
        let Some(j) = rest.find('"') else { continue };
        let version = rest[..j].trim();
        if !version.is_empty() {
            return Some(version.to_string());
        }
    }
    None
}

fn java_version_cache() -> &'static Mutex<HashMap<PathBuf, Option<String>>> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, Option<String>>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

pub(crate) fn java_version(path: &Path) -> Option<String> {
    if !path.is_file() {
        return None;
    }
    if let Ok(cache) = java_version_cache().lock() {
        if let Some(hit) = cache.get(path) {
            return hit.clone();
        }
    }
    let version = java_version_uncached(path);
    if let Ok(mut cache) = java_version_cache().lock() {
        cache.insert(path.to_path_buf(), version.clone());
    }
    version
}

pub(crate) fn java_major_from_version(version: &str) -> Option<u32> {
    let version = version.trim();
    let rest = version.strip_prefix("1.").unwrap_or(version);
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse().ok()
}

pub(crate) fn java_major(path: &Path) -> Option<u32> {
    java_version(path).and_then(|v| java_major_from_version(&v))
}

fn collect_java_homes(root: &Path, depth: u32, out: &mut Vec<PathBuf>) {
    if depth > 4 || !root.is_dir() {
        return;
    }
    if let Some(bin) = java_bin(root) {
        out.push(bin);
        return;
    }
    let Ok(rd) = fs::read_dir(root) else {
        return;
    };
    let mut children: Vec<PathBuf> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    children.sort();
    for child in children {
        collect_java_homes(&child, depth + 1, out);
    }
}

#[cfg(windows)]
fn windows_java_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    let program_dirs: Vec<PathBuf> = ["ProgramFiles", "ProgramFiles(x86)"]
        .iter()
        .filter_map(|key| std::env::var(key).ok())
        .map(PathBuf::from)
        .collect();
    let vendors = [
        "Java",
        "Eclipse Adoptium",
        "Eclipse Foundation",
        "AdoptOpenJDK",
        "Zulu",
        "Amazon Corretto",
        "BellSoft",
        "OpenJDK",
    ];
    for base in &program_dirs {
        for vendor in vendors {
            roots.push(base.join(vendor));
        }
    }
    let programs = std::env::var("LOCALAPPDATA")
        .ok()
        .map(|p| PathBuf::from(p).join("Programs"));
    if let Some(programs) = &programs {
        for vendor in vendors {
            roots.push(programs.join(vendor));
        }
    }
    // Microsoft OpenJDK ставится в Microsoft\jdk-*, не трогаем всю папку Microsoft.
    let bases: Vec<PathBuf> = program_dirs
        .into_iter()
        .chain(programs.into_iter())
        .collect();
    for base in bases {
        let microsoft = base.join("Microsoft");
        if let Ok(rd) = fs::read_dir(&microsoft) {
            for e in rd.flatten() {
                let name = e.file_name().to_string_lossy().to_ascii_lowercase();
                if name.starts_with("jdk") {
                    roots.push(e.path());
                }
            }
        }
    }
    for key in ["USERPROFILE", "HOME"] {
        if let Ok(home) = std::env::var(key) {
            roots.push(PathBuf::from(home).join(".jdks"));
        }
    }
    roots
}

#[cfg(not(windows))]
fn unix_java_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = [
        "/usr/lib/jvm",
        "/usr/java",
        "/opt/java",
        "/opt/jdk",
        "/usr/local/sdkman/candidates/java",
    ]
    .iter()
    .map(PathBuf::from)
    .collect();
    if let Ok(home) = std::env::var("HOME") {
        roots.push(PathBuf::from(&home).join(".jdks"));
        roots.push(PathBuf::from(home).join(".sdkman").join("candidates").join("java"));
    }
    roots
}

fn minecraft_runtime_roots() -> Vec<PathBuf> {
    let mut roots = vec![game_root().join("runtime")];
    #[cfg(windows)]
    if let Ok(appdata) = std::env::var("APPDATA") {
        roots.push(
            PathBuf::from(appdata)
                .join(".minecraft")
                .join("runtime"),
        );
    }
    #[cfg(target_os = "macos")]
    if let Ok(home) = std::env::var("HOME") {
        roots.push(
            PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join("minecraft")
                .join("runtime"),
        );
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    if let Ok(home) = std::env::var("HOME") {
        roots.push(PathBuf::from(home).join(".minecraft").join("runtime"));
    }
    roots
}

/// Все Java, которые есть на компьютере: явно заданные, JAVA_HOME, PATH,
/// стандартные папки установки, рантаймы лаунчера Minecraft и системные JVM.
pub(crate) fn system_java_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(path) = std::env::var("EPOCH_JAVA") {
        let path = PathBuf::from(path.trim());
        if path.is_file() {
            out.push(path);
        }
    }
    if let Some(path) = default_java_path() {
        out.push(path);
    }
    if let Ok(home) = std::env::var("JAVA_HOME") {
        if let Some(bin) = java_bin(&PathBuf::from(home.trim())) {
            out.push(bin);
        }
    }
    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            if let Some(bin) = java_bin(&dir) {
                out.push(bin);
            }
        }
    }
    #[cfg(windows)]
    for root in windows_java_roots() {
        collect_java_homes(&root, 0, &mut out);
    }
    #[cfg(not(windows))]
    for root in unix_java_roots() {
        collect_java_homes(&root, 0, &mut out);
    }
    #[cfg(target_os = "macos")]
    for path in macos_java_paths() {
        if path.is_file() {
            out.push(path);
        }
    }
    for root in minecraft_runtime_roots() {
        collect_java_homes(&root, 0, &mut out);
    }
    let mut seen = HashSet::new();
    out.retain(|path| {
        path.is_file() && seen.insert(path.to_string_lossy().to_lowercase())
    });
    out
}

/// Ищет установленную в системе Java нужной мажорной версии (8, 17, 21...).
pub(crate) fn system_java(major: u32) -> Option<PathBuf> {
    system_java_candidates()
        .into_iter()
        .find(|path| java_major(path) == Some(major))
}

pub(crate) fn managed_java(major: u32) -> Option<PathBuf> {
    find_managed_java(Some(major))
}

fn find_managed_java(major: Option<u32>) -> Option<PathBuf> {
    let root = managed_java_dir();
    let Ok(rd) = fs::read_dir(&root) else {
        return None;
    };
    let mut best: Option<(u32, PathBuf)> = None;
    for e in rd.flatten() {
        if !e.path().is_dir() {
            continue;
        }
        let name = e.file_name().to_string_lossy().to_string();
        let Some(parsed) = name
            .split(['~', '-'])
            .next()
            .and_then(|n| n.parse::<u32>().ok())
        else {
            continue;
        };
        if let Some(want) = major {
            if parsed != want {
                continue;
            }
        }
        let Some(bin) = java_bin(&e.path()) else {
            continue;
        };
        if best.as_ref().map(|(n, _)| parsed > *n).unwrap_or(true) {
            best = Some((parsed, bin));
        }
    }
    best.map(|(_, p)| p)
}

fn default_java_path() -> Option<PathBuf> {
    crate::read_config()
        .get("defaultJava")
        .and_then(|v| v.as_str())
        .map(PathBuf::from)
        .filter(|p| p.is_file())
}

#[tauri::command]
pub fn default_java() -> Value {
    match default_java_path() {
        Some(path) => json!({
            "path": path.to_string_lossy(),
            "version": java_version(&path).unwrap_or_else(|| "Java".into()),
        }),
        None => Value::Null,
    }
}

#[tauri::command]
pub fn set_default_java(path: Option<String>) -> Result<(), String> {
    let path = path.map(|p| p.trim().to_string()).filter(|p| !p.is_empty());
    let mut cfg = crate::read_config();
    let Some(path) = path else {
        if let Some(obj) = cfg.as_object_mut() {
            obj.remove("defaultJava");
        }
        return crate::write_config(&cfg);
    };
    let p = PathBuf::from(&path);
    if !p.is_file() {
        return Err("Файл Java не найден".into());
    }
    if java_version(&p).is_none() {
        return Err("Этот файл не запускается как Java".into());
    }
    if let Some(obj) = cfg.as_object_mut() {
        obj.insert("defaultJava".into(), Value::String(path));
    }
    crate::write_config(&cfg)
}

#[tauri::command]
pub fn java_majors() -> Value {
    json!([8, 11, 17, 21])
}

fn required_java_majors() -> HashSet<u32> {
    let root = game_root();
    let mut out = HashSet::new();
    for id in installed_versions(&root) {
        if let Ok(version) = crate::merged_version(&root, &id, 0) {
            if let Some(major) = version
                .get("javaVersion")
                .and_then(|j| j.get("majorVersion"))
                .and_then(Value::as_u64)
            {
                out.insert(major as u32);
            }
        }
    }
    out
}

#[tauri::command]
pub fn list_java_runtimes() -> Value {
    let need = required_java_majors();
    let mut out = vec![];
    if let Ok(rd) = fs::read_dir(managed_java_dir()) {
        for e in rd.flatten() {
            let path = e.path();
            if !path.is_dir() {
                continue;
            }
            let name = e.file_name().to_string_lossy().to_string();
            let Some(major) = name
                .split(['~', '-'])
                .next()
                .and_then(|n| n.parse::<u32>().ok())
            else {
                continue;
            };
            let size = dir_size(&path);
            let p = path.to_string_lossy().to_string();
            let in_use = need.contains(&major);
            out.push(json!({ "major": major, "size": size, "path": p, "in_use": in_use }));
        }
    }
    out.sort_by_key(|v| v.get("major").and_then(Value::as_u64).unwrap_or(0));
    Value::Array(out)
}

#[tauri::command]
pub fn remove_java_runtime(major: u32) -> Result<u64, String> {
    if slots().lock().map(|m| !m.is_empty()).unwrap_or(false) {
        return Err("Сначала закрой игру — она сейчас работает на этой Java".into());
    }
    let root = managed_java_dir();
    let Ok(rd) = fs::read_dir(&root) else {
        return Err("Такая Java не установлена".into());
    };
    let dirs: Vec<PathBuf> = rd
        .flatten()
        .filter(|e| {
            e.path().is_dir()
                && e.file_name()
                    .to_string_lossy()
                    .split(['~', '-'])
                    .next()
                    .and_then(|n| n.parse::<u32>().ok())
                    == Some(major)
        })
        .map(|e| e.path())
        .collect();
    if dirs.is_empty() {
        return Err("Такая Java не установлена".into());
    }
    let mut freed = 0;
    for dir in dirs {
        freed += dir_size(&dir);
        fs::remove_dir_all(&dir).map_err(|e| format!("Не удалось удалить: {e}"))?;
    }
    Ok(freed)
}

/// Ищет установленные системные Java на macOS: через java_home и в стандартных
/// папках виртуальных машин. GUI-процесс не наследует PATH из shell, поэтому
/// одного поиска по PATH недостаточно.
#[cfg(target_os = "macos")]
pub(crate) fn macos_java_paths() -> Vec<PathBuf> {
    let mut out = vec![];
    if let Ok(output) = std::process::Command::new("/usr/libexec/java_home").output() {
        if output.status.success() {
            let home = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !home.is_empty() {
                let java = PathBuf::from(home).join("bin").join("java");
                if java.is_file() {
                    out.push(java);
                }
            }
        }
    }
    let mut roots = vec![PathBuf::from("/Library/Java/JavaVirtualMachines")];
    if let Ok(home) = std::env::var("HOME") {
        roots.push(PathBuf::from(home).join("Library/Java/JavaVirtualMachines"));
    }
    for root in roots {
        let Ok(entries) = fs::read_dir(root) else {
            continue;
        };
        for entry in entries.flatten() {
            let java = entry.path().join("Contents").join("Home").join("bin").join("java");
            if java.is_file() {
                out.push(java);
            }
        }
    }
    out
}

#[tauri::command]
pub fn pick_java_path() -> Result<Option<Value>, String> {
    let dialog = rfd::FileDialog::new().set_title(if cfg!(windows) {
        "Файл java (java.exe / bin/java)"
    } else {
        "Файл java (bin/java)"
    });
    #[cfg(windows)]
    let dialog = dialog.add_filter("Java", &["exe"]);
    let Some(file) = dialog.pick_file() else {
        return Ok(None);
    };
    let version =
        java_version(&file).ok_or_else(|| "Не удалось запустить Java по этому пути".to_string())?;
    Ok(Some(json!({
        "path": file.to_string_lossy(),
        "version": version,
    })))
}

#[tauri::command]
pub fn test_java(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if !p.is_file() {
        return Err("Файл Java не найден".into());
    }
    java_version(&p).ok_or_else(|| "Не удалось запустить Java по этому пути".to_string())
}

#[tauri::command]
pub fn detect_java() -> Value {
    let mut seen = HashSet::new();
    let mut out = vec![];
    {
        let mut add = |path: PathBuf| {
            let key = path.to_string_lossy().to_lowercase();
            if !seen.insert(key) {
                return;
            }
            if let Some(version) = java_version(&path) {
                out.push(json!({ "path": path.to_string_lossy(), "version": version }));
            }
        };
        if let Some(p) = find_managed_java(None) {
            add(p);
        }
        for path in system_java_candidates() {
            add(path);
        }
        if let Some(p) = find_java(&game_root()) {
            add(p);
        }
    }
    Value::Array(out)
}

fn set_unix_mode(path: &Path, mode: Option<u32>) -> Result<(), String> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Some(mode) = mode.filter(|mode| mode & 0o777 != 0) {
            fs::set_permissions(path, fs::Permissions::from_mode(mode & 0o777))
                .map_err(|e| format!("Не выставить права на {}: {e}", path.display()))?;
        }
    }
    #[cfg(not(unix))]
    let _ = (path, mode);
    Ok(())
}

fn extract_zip(zip_path: &Path, dest: &Path) -> Result<(), String> {
    let file = fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = entry.enclosed_name() else {
            continue;
        };
        let out = dest.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut f = fs::File::create(&out).map_err(|e| e.to_string())?;
        std::io::copy(&mut entry, &mut f).map_err(|e| e.to_string())?;
        drop(f);
        set_unix_mode(&out, entry.unix_mode())?;
    }
    Ok(())
}

/// Распаковывает .tar.gz с Java (так Adoptium и Semeru отдают JRE для macOS),
/// не выпуская пути за пределы папки распаковки и сохраняя права на bin/java.
fn extract_tar_gz(archive_path: &Path, dest: &Path) -> Result<(), String> {
    let file = fs::File::open(archive_path).map_err(|e| e.to_string())?;
    let decoder = flate2::read::GzDecoder::new(file);
    let mut archive = tar::Archive::new(decoder);
    let entries = archive.entries().map_err(|e| e.to_string())?;
    for entry in entries {
        let mut entry = entry.map_err(|e| e.to_string())?;
        let mode = entry.header().mode().ok();
        let is_file = entry.header().entry_type().is_file();
        let path = entry.path().map_err(|e| e.to_string())?.into_owned();
        if !entry.unpack_in(dest).map_err(|e| e.to_string())? {
            continue;
        }
        if is_file {
            set_unix_mode(&dest.join(path), mode)?;
        }
    }
    Ok(())
}

fn java_target() -> Result<(&'static str, &'static str), String> {
    let os = if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "mac"
    } else {
        "linux"
    };
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "aarch64",
        other => return Err(format!("Нет Java для архитектуры {other}")),
    };
    Ok((os, arch))
}

/// Скачивает архив по ссылке, распаковывает и кладёт рантайм в data/java/<folder>.
async fn install_java_archive(url: &str, major: u32, folder: &str) -> Result<String, String> {
    crate::install::ensure_not_cancelled()?;
    let client = crate::install::client()?;
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Не удалось скачать Java: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("Сервер Java ответил HTTP {}", response.status()));
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Не удалось прочитать Java: {e}"))?;
    crate::install::ensure_not_cancelled()?;

    let tmp = data_dir().join("tmp");
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let unpack = tmp.join(format!("java-{major}-{folder}-unpack"));
    let _ = fs::remove_dir_all(&unpack);
    fs::create_dir_all(&unpack).map_err(|e| e.to_string())?;
    let gzip = bytes.starts_with(&[0x1f, 0x8b]);
    let zip = bytes.starts_with(b"PK\x03\x04");
    let (archive_path, archive_kind) = if gzip {
        (tmp.join(format!("java-{major}-{folder}.tar.gz")), "tar.gz")
    } else if zip {
        (tmp.join(format!("java-{major}-{folder}.zip")), "zip")
    } else {
        let _ = fs::remove_dir_all(&unpack);
        return Err("Архив Java неизвестного формата".into());
    };
    fs::write(&archive_path, &bytes).map_err(|e| e.to_string())?;
    let extracted = if archive_kind == "tar.gz" {
        extract_tar_gz(&archive_path, &unpack)
    } else {
        extract_zip(&archive_path, &unpack)
    };
    if let Err(e) = extracted {
        let _ = fs::remove_file(&archive_path);
        let _ = fs::remove_dir_all(&unpack);
        return Err(e);
    }

    let java_name = if cfg!(windows) { "java.exe" } else { "java" };
    let java = match crate::find_executable(&unpack, java_name, 0) {
        Some(java) => java,
        None => {
            let _ = fs::remove_file(&archive_path);
            let _ = fs::remove_dir_all(&unpack);
            return Err("В скачанном архиве нет Java".into());
        }
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = fs::metadata(&java)
            .map_err(|e| format!("Не прочитать {}: {e}", java.display()))?
            .permissions();
        perms.set_mode(perms.mode() | 0o111);
        fs::set_permissions(&java, perms)
            .map_err(|e| format!("Не выставить права на {}: {e}", java.display()))?;
    }
    let home = java
        .parent()
        .and_then(|bin| bin.parent())
        .ok_or_else(|| "Не удалось найти корень Java".to_string())?
        .to_path_buf();

    let dest = managed_java_dir().join(folder);
    if dest.exists() {
        fs::remove_dir_all(&dest).map_err(|e| format!("Не удалось заменить Java: {e}"))?;
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    match fs::rename(&home, &dest) {
        Ok(()) => {}
        Err(_) => {
            copy_dir(&home, &dest)?;
            let _ = fs::remove_dir_all(&home);
        }
    }
    let _ = fs::remove_file(&archive_path);
    let _ = fs::remove_dir_all(&unpack);
    Ok(java_version(&dest.join("bin").join(java_name))
        .unwrap_or_else(|| format!("Java {major}")))
}

fn java_vendor_folder(major: u32, vendor: &str) -> String {
    if vendor == "temurin" {
        major.to_string()
    } else {
        format!("{major}-{vendor}")
    }
}

pub(crate) fn managed_java_for(major: u32, vendor: &str) -> Option<PathBuf> {
    let root = managed_java_dir();
    let folder = java_vendor_folder(major, vendor);
    let exact = root.join(&folder);
    if let Some(bin) = java_bin(&exact) {
        return Some(bin);
    }
    let prefix = format!("{folder}~");
    if let Ok(rd) = fs::read_dir(&root) {
        for entry in rd.flatten() {
            if entry.path().is_dir()
                && entry.file_name().to_string_lossy().starts_with(&prefix)
            {
                if let Some(bin) = java_bin(&entry.path()) {
                    return Some(bin);
                }
            }
        }
    }
    None
}

async fn java_download_url(
    major: u32,
    vendor: &str,
    os: &str,
    arch: &str,
) -> Result<String, String> {
    let client = crate::install::client()?;
    // Adoptium и AdoptOpenJDK (Semeru) в пути называют macOS просто `mac`,
    // а Azul Metadata API — `macos` (принимает и `mac`).
    let os_azul = if os == "mac" { "macos" } else { os };
    match vendor {
        "zulu" => {
            let list_url = format!(
                "https://api.azul.com/metadata/v1/zulu/packages/?java_version={major}&os={os_azul}&arch={arch}&archive_type=zip&java_package_type=jre&javafx_bundled=false&release_status=ga&latest=true&availability_types=CA&page_size=1"
            );
            let response = client
                .get(&list_url)
                .send()
                .await
                .map_err(|e| format!("Каталог Azul недоступен: {e}"))?;
            if !response.status().is_success() {
                return Err(format!("Каталог Azul ответил HTTP {}", response.status()));
            }
            let list: Value = response.json().await.map_err(|e| e.to_string())?;
            let uuid = list
                .as_array()
                .and_then(|a| a.first())
                .and_then(|p| p.get("package_uuid"))
                .and_then(|v| v.as_str())
                .filter(|u| u.len() <= 64 && u.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
                .ok_or_else(|| "У Azul нет JRE для этой Java".to_string())?
                .to_string();
            let response = client
                .get(format!("https://api.azul.com/metadata/v1/zulu/packages/{uuid}"))
                .send()
                .await
                .map_err(|e| format!("Каталог Azul недоступен: {e}"))?;
            if !response.status().is_success() {
                return Err(format!("Каталог Azul ответил HTTP {}", response.status()));
            }
            let detail: Value = response.json().await.map_err(|e| e.to_string())?;
            Ok(detail
                .get("download_url")
                .and_then(|v| v.as_str())
                .filter(|u| u.starts_with("https://cdn.azul.com/"))
                .ok_or_else(|| "У Azul нет ссылки на архив".to_string())?
                .to_string())
        }
        "semeru" => {
            let url = format!(
                "https://api.adoptopenjdk.net/v3/assets/latest/{major}/openj9?architecture={arch}&image_type=jre&os={os}&vendor=ibm"
            );
            let response = client
                .get(&url)
                .send()
                .await
                .map_err(|e| format!("Каталог Semeru недоступен: {e}"))?;
            if !response.status().is_success() {
                return Err(format!("Каталог Semeru ответил HTTP {}", response.status()));
            }
            let assets: Value = response.json().await.map_err(|e| e.to_string())?;
            Ok(assets
                .as_array()
                .and_then(|a| a.first())
                .and_then(|p| p.pointer("/binary/package/link"))
                .and_then(|v| v.as_str())
                .filter(|u| u.starts_with("https://"))
                .ok_or_else(|| "У Semeru нет JRE для этой Java".to_string())?
                .to_string())
        }
        _ => Ok(format!(
            "https://api.adoptium.net/v3/binary/latest/{major}/ga/{os}/{arch}/jre/hotspot/normal/eclipse"
        )),
    }
}

fn java_vendor_fallback_chain(vendor: &str) -> Vec<&'static str> {
    match vendor {
        "zulu" => vec!["zulu", "temurin", "semeru"],
        "semeru" => vec!["semeru", "temurin", "zulu"],
        _ => vec!["temurin", "zulu", "semeru"],
    }
}

/// Ставит Java выбранного вендора: temurin (Adoptium), zulu (Azul) или semeru (IBM).
/// Если каталог вендора недоступен, пробует другие источники и кладёт JRE
/// в папку запрошенного вендора, чтобы сборка всё равно запустилась.
pub(crate) async fn install_java_vendor(major: u32, vendor: &str) -> Result<String, String> {
    let folder = java_vendor_folder(major, vendor);
    if let Some(bin) = managed_java_for(major, vendor) {
        return Ok(java_version(&bin).unwrap_or_else(|| format!("Java {major}")));
    }
    crate::install::ensure_not_cancelled()?;
    let (os, arch) = java_target()?;
    let mut failures = Vec::new();
    for source in java_vendor_fallback_chain(vendor) {
        crate::install::ensure_not_cancelled()?;
        match java_download_url(major, source, os, arch).await {
            Ok(url) => match install_java_archive(&url, major, &folder).await {
                Ok(version) => return Ok(version),
                Err(e) => failures.push(format!("{source}: {e}")),
            },
            Err(e) => failures.push(format!("{source}: {e}")),
        }
    }
    Err(format!(
        "Не удалось скачать Java {major} ({}).",
        failures.join("; ")
    ))
}

#[tauri::command]
pub async fn download_java_runtime(major: u32) -> Result<String, String> {
    install_java_vendor(major, "temurin").await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_java_major_versions() {
        assert_eq!(java_major_from_version("21.0.12"), Some(21));
        assert_eq!(java_major_from_version("17"), Some(17));
        assert_eq!(java_major_from_version("1.8.0_431"), Some(8));
        assert_eq!(java_major_from_version("1.7.0_80"), Some(7));
        assert_eq!(java_major_from_version("21-ea"), Some(21));
        assert_eq!(java_major_from_version(""), None);
        assert_eq!(java_major_from_version("unknown"), None);
    }
}
