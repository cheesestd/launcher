use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use md5::{Digest, Md5};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

mod app_icon;
mod auth;
mod content_icons;
mod cosmetics;
mod discord;
mod files;
mod gfx;
pub mod install;
#[allow(dead_code)]
mod looks_mod;
mod music;
#[cfg(windows)]
mod oauth_window;
pub mod pack;
mod picture;
mod playtime;
mod secrets;
mod skins;

type Slot = Arc<Mutex<Child>>;
type Slots = Mutex<HashMap<String, Slot>>;

fn slots() -> &'static Slots {
    static RUNNING: OnceLock<Slots> = OnceLock::new();
    RUNNING.get_or_init(|| Mutex::new(HashMap::new()))
}

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

pub(crate) fn data_dir() -> PathBuf {
    if let Ok(p) = std::env::var("EPOCH_DATA_DIR") {
        return PathBuf::from(p);
    }
    #[cfg(windows)]
    if let Ok(appdata) = std::env::var("APPDATA") {
        return PathBuf::from(appdata).join("Epoch Launcher");
    }
    #[cfg(not(windows))]
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".epoch-launcher");
    }
    PathBuf::from(".")
}

fn config_file() -> PathBuf {
    data_dir().join("config.json")
}

fn read_config() -> Value {
    fs::read_to_string(config_file())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| json!({}))
}

fn write_config(cfg: &Value) -> Result<(), String> {
    let dir = data_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать {}: {e}", dir.display()))?;
    fs::write(
        config_file(),
        serde_json::to_string_pretty(cfg).unwrap_or_default(),
    )
    .map_err(|e| format!("Не удалось сохранить настройки: {e}"))
}

pub(crate) fn game_root() -> PathBuf {
    if let Ok(p) = std::env::var("EPOCH_GAME_DIR") {
        if !p.trim().is_empty() {
            return PathBuf::from(p);
        }
    }
    if let Some(p) = read_config().get("gameDir").and_then(|v| v.as_str()) {
        if !p.trim().is_empty() {
            return PathBuf::from(p);
        }
    }
    let mut candidates = vec![data_dir().join("game")];
    #[cfg(windows)]
    if let Ok(appdata) = std::env::var("APPDATA") {
        candidates.push(PathBuf::from(appdata).join(".minecraft"));
    }
    if let Ok(home) = std::env::var("HOME") {
        candidates.push(PathBuf::from(home).join(".minecraft"));
    }
    for c in &candidates {
        if installed_versions(c).next().is_some() {
            return c.clone();
        }
    }
    candidates.remove(0)
}

pub(crate) fn installed_versions(root: &Path) -> impl Iterator<Item = String> {
    let dir = root.join("versions");
    let mut out = vec![];
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            if !e.path().is_dir() {
                continue;
            }
            let id = e.file_name().to_string_lossy().to_string();
            if e.path().join(format!("{id}.json")).is_file() {
                out.push(id);
            }
        }
    }
    out.sort();
    out.into_iter()
}

fn latest_installed(root: &Path) -> Option<String> {
    let dir = root.join("versions");
    let mut best: Option<(SystemTime, String)> = None;
    for id in installed_versions(root) {
        let stamp = fs::metadata(dir.join(&id).join(format!("{id}.json")))
            .and_then(|m| m.modified())
            .unwrap_or(UNIX_EPOCH);
        if best.as_ref().map(|(t, _)| stamp > *t).unwrap_or(true) {
            best = Some((stamp, id));
        }
    }
    best.map(|(_, id)| id)
}

fn read_version_json(root: &Path, id: &str) -> Result<Value, String> {
    let path = root.join("versions").join(id).join(format!("{id}.json"));
    let text = fs::read_to_string(&path)
        .map_err(|e| format!("Не удалось прочитать {}: {e}", path.display()))?;
    serde_json::from_str(&text).map_err(|e| format!("Некорректный {}: {e}", path.display()))
}

fn merge_version(base: &mut Value, child: Value) {
    let (Some(base), Some(child)) = (base.as_object_mut(), child.as_object()) else {
        return;
    };
    for (key, value) in child {
        match key.as_str() {
            "id" | "inheritsFrom" => {}
            "libraries" => {
                let mut libs = base
                    .get("libraries")
                    .and_then(|v| v.as_array())
                    .cloned()
                    .unwrap_or_default();
                if let Some(more) = value.as_array() {
                    libs.extend(more.iter().cloned());
                }
                base.insert(key.clone(), Value::Array(libs));
            }
            "arguments" => {
                let mut args = base
                    .get("arguments")
                    .and_then(|v| v.as_object())
                    .cloned()
                    .unwrap_or_default();
                if let Some(more) = value.as_object() {
                    for (k, v) in more {
                        if let Some(arr) = v.as_array() {
                            let mut list = args
                                .get(k)
                                .and_then(|x| x.as_array())
                                .cloned()
                                .unwrap_or_default();
                            list.extend(arr.iter().cloned());
                            args.insert(k.clone(), Value::Array(list));
                        } else {
                            args.insert(k.clone(), v.clone());
                        }
                    }
                }
                base.insert(key.clone(), Value::Object(args));
            }
            _ => {
                base.insert(key.clone(), value.clone());
            }
        }
    }
}

pub(crate) fn merged_version(root: &Path, id: &str, depth: u32) -> Result<Value, String> {
    if depth > 8 {
        return Err("Слишком длинная цепочка inheritsFrom в профиле версии".into());
    }
    let child = read_version_json(root, id)?;
    if let Some(parent) = child.get("inheritsFrom").and_then(|v| v.as_str()) {
        if parent != id {
            let mut base = merged_version(root, parent, depth + 1)?;
            merge_version(&mut base, child);
            return Ok(base);
        }
    }
    Ok(child)
}

/// Имя ОС в правилах Mojang: `osx` — это macOS, а не Linux.
fn current_os_name() -> &'static str {
    if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn os_matches(os: &Value) -> bool {
    if let Some(name) = os.get("name").and_then(|v| v.as_str()) {
        if !name.eq_ignore_ascii_case(current_os_name()) {
            return false;
        }
    }
    if let Some(arch) = os.get("arch").and_then(|v| v.as_str()) {
        let fits = match std::env::consts::ARCH {
            "x86_64" => matches!(arch, "x86_64" | "amd64" | "x64"),
            "x86" => arch == "x86",
            "aarch64" => matches!(arch, "aarch64" | "arm64"),
            _ => false,
        };
        if !fits {
            return false;
        }
    }
    true
}

pub(crate) fn rules_allow(item: &Value) -> bool {
    let Some(rules) = item.get("rules").and_then(|v| v.as_array()) else {
        return true;
    };
    let mut allowed = false;
    for rule in rules {
        let action = rule
            .get("action")
            .and_then(|v| v.as_str())
            .unwrap_or("allow");
        let mut matches = true;
        if let Some(os) = rule.get("os") {
            matches = os_matches(os);
        }
        if matches {
            if let Some(features) = rule.get("features").and_then(|v| v.as_object()) {
                if features.values().any(|v| v.as_bool().unwrap_or(false)) {
                    matches = false;
                }
            }
        }
        if matches {
            allowed = action == "allow";
        }
    }
    allowed
}

fn maven_path(name: &str, classifier: Option<&str>) -> Option<String> {
    let parts: Vec<&str> = name.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let group = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    let ext = if parts.len() > 4 { parts[4] } else { "jar" };
    let suffix = classifier
        .map(|c| format!("-{c}"))
        .or_else(|| parts.get(3).map(|c| format!("-{c}")))
        .unwrap_or_default();
    Some(format!(
        "{group}/{artifact}/{version}/{artifact}-{version}{suffix}.{ext}"
    ))
}

pub(crate) fn artifact_path(lib: &Value) -> Option<String> {
    if let Some(path) = lib
        .get("downloads")
        .and_then(|d| d.get("artifact"))
        .and_then(|a| a.get("path"))
        .and_then(|v| v.as_str())
    {
        return Some(path.to_string());
    }
    maven_path(lib.get("name").and_then(|v| v.as_str())?, None)
}

pub(crate) fn native_artifact(lib: &Value) -> Option<String> {
    let key = lib
        .get("natives")?
        .get(current_os_name())?
        .as_str()?;
    let arch = if cfg!(target_pointer_width = "64") {
        "64"
    } else {
        "32"
    };
    let classifier = key.replace("${arch}", arch);
    if let Some(path) = lib
        .get("downloads")
        .and_then(|d| d.get("classifiers"))
        .and_then(|c| c.get(&classifier))
        .and_then(|a| a.get("path"))
        .and_then(|v| v.as_str())
    {
        return Some(path.to_string());
    }
    maven_path(lib.get("name").and_then(|v| v.as_str())?, Some(&classifier))
}

pub(crate) fn extract_natives(root: &Path, relative: &str, out: &Path) -> Result<(), String> {
    let file = root
        .join("libraries")
        .join(relative.replace('/', std::path::MAIN_SEPARATOR_STR));
    if !file.is_file() {
        return Err(format!("Не хватает native-библиотеки: {}", file.display()));
    }
    fs::create_dir_all(out).map_err(|e| format!("Не удалось создать {}: {e}", out.display()))?;
    let handle =
        fs::File::open(&file).map_err(|e| format!("Не открыть {}: {e}", file.display()))?;
    let mut archive = zip::ZipArchive::new(handle)
        .map_err(|e| format!("Повреждён архив {}: {e}", file.display()))?;
    for i in 0..archive.len() {
        let mut entry = match archive.by_index(i) {
            Ok(e) => e,
            Err(_) => continue,
        };
        if entry.is_dir() {
            continue;
        }
        let Some(name) = entry.enclosed_name() else {
            continue;
        };
        if name.components().any(|c| {
            c.as_os_str()
                .to_string_lossy()
                .eq_ignore_ascii_case("META-INF")
        }) {
            continue;
        }
        let dest = out.join(name);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).ok();
        }
        if let Ok(mut writer) = fs::File::create(&dest) {
            let _ = std::io::copy(&mut entry, &mut writer);
        }
    }
    Ok(())
}

fn client_jar(root: &Path, id: &str) -> Option<PathBuf> {
    let jar = root.join("versions").join(id).join(format!("{id}.jar"));
    if jar.is_file() {
        return Some(jar);
    }
    let json = read_version_json(root, id).ok()?;
    let parent = json.get("inheritsFrom")?.as_str()?;
    if parent == id {
        None
    } else {
        client_jar(root, parent)
    }
}

fn build_classpath(
    root: &Path,
    id: &str,
    version: &Value,
    natives: &Path,
) -> Result<String, String> {
    let libs = version
        .get("libraries")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut entries = vec![];
    let mut seen = HashSet::new();
    for lib in libs {
        if !rules_allow(&lib) {
            continue;
        }
        let name = lib.get("name").and_then(|v| v.as_str()).unwrap_or("");
        if !name.is_empty() && !seen.insert(name.to_string()) {
            continue;
        }
        if let Some(rel) = artifact_path(&lib) {
            let path = root
                .join("libraries")
                .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
            if !path.is_file() {
                return Err(format!(
                    "Не хватает библиотеки: {}\nПереустанови версию или проверь папку игры.",
                    path.display()
                ));
            }
            entries.push(path.to_string_lossy().to_string());
        }
        if let Some(rel) = native_artifact(&lib) {
            extract_natives(root, &rel, natives)?;
        }
    }
    let jar = client_jar(root, id)
        .ok_or_else(|| format!("Не найден client.jar для версии {id}. Переустанови версию."))?;
    entries.push(jar.to_string_lossy().to_string());
    Ok(entries.join(classpath_separator()))
}

/// В version JSON Mojang библиотеки лежат с классификатором `:natives-*`
/// (например `natives-macos-arm64`), а не в старом поле `natives`.
/// Возвращаем классификаторы, подходящие текущей системе и архитектуре.
#[cfg(all(target_os = "windows", target_arch = "x86_64"))]
const NATIVE_CLASSIFIERS: &[&str] = &["natives-windows"];
#[cfg(all(target_os = "windows", target_arch = "aarch64"))]
const NATIVE_CLASSIFIERS: &[&str] = &["natives-windows-arm64"];
#[cfg(all(target_os = "windows", target_arch = "x86"))]
const NATIVE_CLASSIFIERS: &[&str] = &["natives-windows-x86"];
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
const NATIVE_CLASSIFIERS: &[&str] = &["natives-macos-arm64", "natives-macos-patch"];
#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
const NATIVE_CLASSIFIERS: &[&str] = &["natives-macos", "natives-macos-patch"];
#[cfg(all(target_os = "linux", target_arch = "aarch64"))]
const NATIVE_CLASSIFIERS: &[&str] = &["natives-linux-arm64", "natives-linux"];
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
const NATIVE_CLASSIFIERS: &[&str] = &["natives-linux"];
#[cfg(not(any(
    all(target_os = "windows", any(target_arch = "x86_64", target_arch = "aarch64", target_arch = "x86")),
    all(target_os = "macos", any(target_arch = "aarch64", target_arch = "x86_64")),
    all(target_os = "linux", any(target_arch = "aarch64", target_arch = "x86_64")),
)))]
const NATIVE_CLASSIFIERS: &[&str] = &[];

pub(crate) fn native_classifiers() -> &'static [&'static str] {
    NATIVE_CLASSIFIERS
}

pub(crate) fn has_native_classifier(name: &str) -> bool {
    let classifier = name.split(':').nth(3).unwrap_or("");
    native_classifiers().contains(&classifier)
}

pub(crate) fn classpath_separator() -> &'static str {
    if cfg!(windows) {
        ";"
    } else {
        ":"
    }
}

fn fill(text: &str, ctx: &HashMap<&'static str, String>) -> String {
    let mut value = text.to_string();
    for (key, replacement) in ctx {
        value = value.replace(&format!("${{{key}}}"), replacement);
    }
    value
}

fn collect_args(list: Option<&Vec<Value>>, ctx: &HashMap<&'static str, String>) -> Vec<String> {
    let mut out = vec![];
    let Some(items) = list else {
        return out;
    };
    for item in items {
        if let Some(text) = item.as_str() {
            out.push(fill(text, ctx));
            continue;
        }
        if !rules_allow(item) {
            continue;
        }
        match item.get("value") {
            Some(Value::String(text)) => out.push(fill(text, ctx)),
            Some(Value::Array(values)) => {
                for value in values {
                    if let Some(text) = value.as_str() {
                        out.push(fill(text, ctx));
                    }
                }
            }
            _ => {}
        }
    }
    out
}

fn ensure_pair(args: &mut Vec<String>, flag: &str, value: &str) {
    if !args.iter().any(|a| a == flag) {
        args.push(flag.to_string());
        args.push(value.to_string());
    }
}

fn offline_uuid(nick: &str) -> String {
    let mut hash = Md5::digest(format!("OfflinePlayer:{nick}").as_bytes());
    hash[6] = (hash[6] & 0x0f) | 0x30;
    hash[8] = (hash[8] & 0x3f) | 0x80;
    let hex: String = hash.iter().map(|b| format!("{b:02x}")).collect();
    format!(
        "{}-{}-{}-{}-{}",
        &hex[0..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..32]
    )
}

fn find_executable(root: &Path, name: &str, depth: u32) -> Option<PathBuf> {
    if depth > 6 || !root.is_dir() {
        return None;
    }
    if let Ok(rd) = fs::read_dir(root) {
        let entries: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
        for path in &entries {
            if path.is_file()
                && path
                    .file_name()
                    .map(|n| n.to_string_lossy().eq_ignore_ascii_case(name))
                    .unwrap_or(false)
            {
                return Some(path.clone());
            }
        }
        for path in entries {
            if path.is_dir() {
                if let Some(found) = find_executable(&path, name, depth + 1) {
                    return Some(found);
                }
            }
        }
    }
    None
}

/// Внутренние консольные утилиты (where, reg, java -version и т.п.) не должны
/// мелькать окном cmd у пользователя: запускаем их без консоли.
pub(crate) fn hidden_command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let command = Command::new(program.as_ref());
    #[cfg(windows)]
    let command = {
        use std::os::windows::process::CommandExt;
        let mut cmd = command;
        cmd.creation_flags(0x0800_0000);
        cmd
    };
    command
}

pub(crate) fn which(name: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let output = hidden_command("where").arg(name).output().ok()?;
        if !output.status.success() {
            return None;
        }
        String::from_utf8_lossy(&output.stdout)
            .lines()
            .map(str::trim)
            .find(|line| !line.is_empty())
            .map(PathBuf::from)
    }
    #[cfg(not(windows))]
    {
        let path = std::env::var_os("PATH")?;
        for dir in std::env::split_paths(&path) {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        None
    }
}

pub(crate) fn find_java(root: &Path) -> Option<PathBuf> {
    find_java_for(root, None)
}

/// Ищет Java для запуска: явный выбор (EPOCH_JAVA / настройки) главнее всего,
/// затем Java нужной мажорной версии (сначала от лаунчера, потом системная),
/// и только потом любая найденная Java.
pub(crate) fn find_java_for(root: &Path, major: Option<u32>) -> Option<PathBuf> {
    if let Ok(path) = std::env::var("EPOCH_JAVA") {
        let path = PathBuf::from(path);
        if path.is_file() {
            return Some(path);
        }
    }
    if let Some(path) = read_config()
        .get("defaultJava")
        .and_then(|v| v.as_str())
        .map(PathBuf::from)
        .filter(|p| p.is_file())
    {
        return Some(path);
    }
    if let Some(major) = major {
        if let Some(found) = files::managed_java(major) {
            return Some(found);
        }
        if let Some(found) = files::system_java(major) {
            return Some(found);
        }
    }
    if let Some(found) = find_executable(&data_dir().join("java"), "java.exe", 0)
        .or_else(|| find_executable(&data_dir().join("java"), "java", 0))
    {
        return Some(found);
    }
    let java_names: &[&str] = if cfg!(windows) {
        &["javaw.exe", "java.exe"]
    } else {
        &["java"]
    };
    if let Ok(home) = std::env::var("JAVA_HOME") {
        for name in java_names {
            let path = PathBuf::from(&home).join("bin").join(name);
            if path.is_file() {
                return Some(path);
            }
        }
    }
    for name in java_names {
        if let Some(found) = find_executable(&root.join("runtime"), name, 0) {
            return Some(found);
        }
        #[cfg(windows)]
        if let Ok(appdata) = std::env::var("APPDATA") {
            if let Some(found) = find_executable(
                &PathBuf::from(appdata).join(".minecraft").join("runtime"),
                name,
                0,
            ) {
                return Some(found);
            }
        }
    }
    #[cfg(target_os = "macos")]
    if let Some(found) = files::macos_java_paths().into_iter().next() {
        return Some(found);
    }
    which(java_names[0]).or_else(|| {
        if cfg!(windows) {
            which("java.exe")
        } else {
            None
        }
    })
}

fn loader_of(id: &str, version: &Value) -> String {
    let main = version
        .get("mainClass")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let lower = id.to_lowercase();
    if lower.contains("fabric") || main.contains("fabric") {
        "fabric".into()
    } else if lower.contains("neoforge") || main.contains("neoforge") {
        "neoforge".into()
    } else if lower.contains("forge") || main.contains("forge") {
        "forge".into()
    } else if lower.contains("quilt") || main.contains("quilt") {
        "quilt".into()
    } else {
        "vanilla".into()
    }
}

fn resolve_version_id(root: &Path, requested: &str) -> Result<String, String> {
    let id = if requested == "latest" {
        latest_installed(root).ok_or_else(|| {
            "Minecraft не установлен: в папке игры нет ни одной версии.".to_string()
        })?
    } else {
        requested.to_string()
    };
    let folder = root.join("versions").join(&id);
    if folder.join(format!("{id}.json")).is_file() {
        return Ok(id);
    }
    let stripped = requested
        .strip_prefix("Minecraft ")
        .unwrap_or(requested)
        .trim();
    if stripped != requested {
        let folder = root.join("versions").join(stripped);
        if folder.join(format!("{stripped}.json")).is_file() {
            return Ok(stripped.to_string());
        }
    }
    Err(format!(
        "Версия «{requested}» не найдена в {}. Установи её или выбери другую.",
        root.join("versions").display()
    ))
}

/// Последняя причина вылета из crash-reports, иначе — хвост latest.log.
fn crash_reason(game_dir: &Path) -> Option<String> {
    let reports = game_dir.join("crash-reports");
    let newest = fs::read_dir(&reports)
        .ok()?
        .flatten()
        .filter(|entry| {
            entry
                .path()
                .extension()
                .map(|ext| ext.eq_ignore_ascii_case("txt"))
                .unwrap_or(false)
        })
        .filter_map(|entry| {
            entry
                .metadata()
                .ok()
                .and_then(|meta| meta.modified().ok())
                .map(|at| (at, entry.path()))
        })
        .max_by_key(|(at, _)| *at)?
        .1;
    let text = fs::read_to_string(&newest).ok()?;
    for line in text.lines() {
        if let Some(rest) = line.trim().strip_prefix("Description:") {
            let rest = rest.trim();
            if !rest.is_empty() {
                return Some(rest.chars().take(300).collect());
            }
        }
    }
    let log = game_dir.join("logs").join("latest.log");
    let tail = fs::read_to_string(log).ok()?;
    let line = tail
        .lines()
        .rev()
        .find(|line| {
            let line = line.trim();
            !line.is_empty() && (line.contains("ERROR") || line.contains("Exception"))
        })
        .map(|line| line.trim().to_string())
        .or_else(|| tail.lines().rev().find(|line| !line.trim().is_empty()).map(|line| line.trim().to_string()));
    line.map(|line| line.chars().take(300).collect())
}

fn pump_log<R: Read + Send + 'static>(reader: R, app: Option<AppHandle>, profile: String, shown: Arc<std::sync::atomic::AtomicBool>) {
    std::thread::spawn(move || {
        for line in BufReader::new(reader).lines().map_while(Result::ok) {
            let window_up = line.contains("Sound engine started")
                || line.contains("Backend library:")
                || line.contains("OpenAL initialized");
            match &app {
                Some(app) => {
                    let _ = app.emit("game-log", line.clone());
                    if window_up && !shown.swap(true, std::sync::atomic::Ordering::Relaxed) {
                        let _ = app.emit("game-window", profile.clone());
                    }
                }
                None => println!("{line}"),
            }
        }
    });
}

pub async fn launch_version(
    app: Option<&AppHandle>,
    requested: &str,
    nick: &str,
    ram_mb: u32,
    auth: &Value,
    dir: Option<&Path>,
    server: Option<&str>,
    world: Option<&str>,
    label: Option<&str>,
) -> Result<String, String> {
    install::ensure_not_cancelled()?;
    let root = game_root();
    let id = resolve_version_id(&root, requested)?;
    // Имя, под которым сборка живёт в интерфейсе: по нему приходят game-exit и game-window.
    let slot_key = label.map(str::to_string).unwrap_or_else(|| id.clone());
    if slots()
        .lock()
        .map(|m| m.contains_key(&slot_key))
        .unwrap_or(false)
    {
        return Ok("running".into());
    }
    let game_dir = dir.map(|p| p.to_path_buf()).unwrap_or_else(|| root.clone());

    let progress = |stage: &str, pct: u32, msg: &str| {
        let Some(app) = app else {
            println!("[{stage}] {pct}% {msg}");
            return;
        };
        let _ = app.emit(
            "launch-progress",
            json!({ "stage": stage, "pct": pct, "msg": msg }),
        );
    };
    let (at_prepare, at_java, at_launch) = if dir.is_some() { (92, 94, 98) } else { (8, 35, 75) };
    progress("prepare", at_prepare, "Читаем профиль версии…");
    let version = merged_version(&root, &id, 0)?;

    let natives = root.join("versions").join(&id).join("natives");
    let classpath = build_classpath(&root, &id, &version, &natives)?;
    let required_major = version
        .get("javaVersion")
        .and_then(|j| j.get("majorVersion"))
        .and_then(Value::as_u64)
        .map(|m| m as u32)
        .or_else(|| {
            if slot_key == pack::PACK_NAME {
                Some(install::JAVA_MAJOR)
            } else {
                None
            }
        });
    progress("java", at_java, "Ищем Java…");
    let mut java = find_java_for(&root, required_major).ok_or_else(|| {
        "Java не найдена. Установи Java 21 или задай JAVA_HOME / EPOCH_JAVA.".to_string()
    })?;
    if slot_key == pack::PACK_NAME {
        if let Some(bin) = files::managed_java_for(install::JAVA_MAJOR, "temurin")
            .or_else(|| files::system_java(install::JAVA_MAJOR))
        {
            java = bin;
        }
    }
    let settings = read_profile_settings(&slot_key);
    let mut java_pinned = false;
    if let Some(path) = settings
        .get("javaPath")
        .and_then(|v| v.as_str())
        .filter(|p| !p.trim().is_empty())
    {
        let custom = PathBuf::from(path.trim());
        if custom.is_file() {
            java = custom;
            java_pinned = true;
        }
    }
    if !java_pinned {
        if let Some(major) = settings
            .get("javaMajor")
            .and_then(|v| v.as_u64())
            .filter(|m| *m >= 8)
        {
            let major = major as u32;
            let vendor = settings
                .get("javaVendor")
                .and_then(|v| v.as_str())
                .unwrap_or("temurin");
            if let Some(bin) = files::managed_java_for(major, vendor)
                .or_else(|| files::system_java(major))
            {
                java = bin;
            }
        }
    }

    let asset_index = version
        .get("assetIndex")
        .and_then(|a| a.get("id"))
        .and_then(|v| v.as_str())
        .or_else(|| version.get("assets").and_then(|v| v.as_str()))
        .unwrap_or("legacy")
        .to_string();
    let assets = root.join("assets");
    let game_assets = {
        let legacy = assets.join("virtual").join("legacy");
        if legacy.is_dir() {
            legacy
        } else {
            assets.clone()
        }
    };
    let main_class = version
        .get("mainClass")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "В профиле версии нет mainClass".to_string())?
        .to_string();

    let kind = auth
        .get("kind")
        .and_then(|v| v.as_str())
        .unwrap_or("offline");
    let mut login_name = nick.to_string();
    let mut access_token = "0".to_string();
    let mut uuid = auth
        .get("uuid")
        .and_then(|v| v.as_str())
        .filter(|v| !v.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| offline_uuid(nick));
    let mut user_type = if kind == "offline" { "legacy" } else { "msa" };
    let mut xuid = auth.get("xuid").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let mut authlib_agent: Option<String> = None;
    if kind == "microsoft" {
        let account_id = auth
            .get("accountId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "Не указан аккаунт Microsoft".to_string())?;
        access_token = auth::mc_token(account_id)
            .ok_or_else(|| "Вход по лицензии Microsoft устарел — войди заново".to_string())?;
    } else if kind == "epoch" {
        progress("prepare", at_prepare, "Готовим вход в игру…");
        let epoch = auth::epoch_launch().await?;
        login_name = epoch.name;
        uuid = epoch.uuid;
        access_token = epoch.access_token;
        user_type = "msa";
        xuid.clear();
        authlib_agent = Some(format!(
            "-javaagent:{}={}",
            epoch.injector.display(),
            auth::yggdrasil_public_url()
        ));
    }
    let version_type = version
        .get("type")
        .and_then(|v| v.as_str())
        .unwrap_or("release");
    let saved_ram = settings.get("ramMb").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    let ram = if ram_mb >= 1024 {
        ram_mb
    } else if saved_ram >= 1024 {
        saved_ram
    } else {
        auto_heap_mb()
    };

    let account_kind = kind.to_string();
    let account_nick = login_name.clone();
    let account_uuid = uuid.clone();
    let mut ctx: HashMap<&'static str, String> = HashMap::new();
    ctx.insert("auth_player_name", login_name.clone());
    ctx.insert("auth_uuid", uuid);
    ctx.insert("auth_access_token", access_token.clone());
    ctx.insert("auth_session", access_token.clone());
    ctx.insert("auth_xuid", xuid);
    ctx.insert("clientid", String::new());
    ctx.insert("user_type", user_type.into());
    ctx.insert("user_properties", "{}".into());
    ctx.insert("version_name", id.clone());
    ctx.insert("version_type", version_type.into());
    ctx.insert("game_directory", game_dir.to_string_lossy().to_string());
    ctx.insert("assets_root", assets.to_string_lossy().to_string());
    ctx.insert("game_assets", game_assets.to_string_lossy().to_string());
    ctx.insert("assets_index_name", asset_index.clone());
    ctx.insert(
        "library_directory",
        root.join("libraries").to_string_lossy().to_string(),
    );
    ctx.insert("classpath", classpath.clone());
    ctx.insert("classpath_separator", classpath_separator().into());
    ctx.insert("natives_directory", natives.to_string_lossy().to_string());
    ctx.insert("launcher_name", "Epoch Launcher".into());
    ctx.insert("launcher_version", env!("CARGO_PKG_VERSION").to_string());
    ctx.insert("resolution_width", "854".into());
    ctx.insert("resolution_height", "480".into());
    ctx.insert("quickPlayPath", String::new());

    let jvm_list = version
        .get("arguments")
        .and_then(|a| a.get("jvm"))
        .and_then(|v| v.as_array());
    let mut jvm = vec![format!("-Xmx{ram}M"), "-Dfile.encoding=UTF-8".into()];
    // Java не использует системный прокси (VPN) по умолчанию; без этого
    // HttpClient мода косметики и другие сетевые запросы игры идут напрямую.
    if !jvm.iter().any(|a| a.starts_with("-Djava.net.useSystemProxies")) {
        jvm.push("-Djava.net.useSystemProxies=true".into());
    }
    if let Some(agent) = authlib_agent {
        jvm.push(agent);
    }
    jvm.extend(collect_args(jvm_list, &ctx));
    if !jvm.iter().any(|a| a == "-cp" || a == "-classpath") {
        jvm.push("-cp".into());
        jvm.push(classpath);
    }
    if !jvm.iter().any(|a| a.starts_with("-Djava.library.path")) {
        jvm.push(format!("-Djava.library.path={}", natives.display()));
    }
    let own_args = settings
        .get("jvmArgs")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    for arg in own_args.split_whitespace() {
        jvm.push(arg.to_string());
    }
    // Официальный запуск на macOS просит первый поток через правила версии; дублируем
    // здесь на случай профиля без правил, иначе GLFW/LWJGL не поднимет окно.
    #[cfg(target_os = "macos")]
    if !jvm.iter().any(|arg| arg == "-XstartOnFirstThread") {
        jvm.push("-XstartOnFirstThread".into());
    }
    if settings.get("cds").and_then(|v| v.as_bool()).unwrap_or(false)
        && !settings
            .get("cdsBroken")
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
    {
        let major = files::java_version(&java).and_then(|v| java_major_of(&v));
        let overridden = own_args.split_whitespace().any(|a| {
            a.contains("SharedArchive")
                || a.starts_with("-Xshare")
                || a.contains("ArchiveClassesAtExit")
                || a.contains("DumpLoadedClassList")
        });
        if let Some(major) = major.filter(|m| *m >= 19).filter(|_| !overridden) {
            let key: String = slot_key
                .chars()
                .map(|c| {
                    if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                        c
                    } else {
                        '_'
                    }
                })
                .collect();
            let archive = data_dir()
                .join("cds")
                .join(format!("{key}-{id}-j{major}.jsa"));
            if let Some(dir) = archive.parent() {
                let _ = fs::create_dir_all(dir);
            }
            let at = usize::from(jvm.first().is_some_and(|a| a.starts_with("-Xmx")));
            jvm.insert(
                at,
                format!("-XX:SharedArchiveFile={}", archive.to_string_lossy()),
            );
            jvm.insert(at, "-XX:+AutoCreateSharedArchive".into());
        }
    }

    let mut game = if let Some(list) = version
        .get("arguments")
        .and_then(|a| a.get("game"))
        .and_then(|v| v.as_array())
    {
        collect_args(Some(list), &ctx)
    } else {
        version
            .get("minecraftArguments")
            .and_then(|v| v.as_str())
            .map(|s| s.split_whitespace().map(|a| fill(a, &ctx)).collect())
            .unwrap_or_default()
    };

    let missing = || "В профиле версии нет аргументов запуска".to_string();
    if game.is_empty() {
        return Err(missing());
    }
    ensure_pair(&mut game, "--username", &login_name);
    ensure_pair(
        &mut game,
        "--uuid",
        ctx.get("auth_uuid").map(String::as_str).unwrap_or(""),
    );
    ensure_pair(&mut game, "--accessToken", &access_token);
    ensure_pair(&mut game, "--userType", user_type);
    ensure_pair(&mut game, "--version", &id);
    ensure_pair(&mut game, "--gameDir", &game_dir.to_string_lossy());
    ensure_pair(&mut game, "--assetsDir", &assets.to_string_lossy());
    ensure_pair(&mut game, "--assetIndex", &asset_index);
    ensure_pair(&mut game, "--userProperties", "{}");
    if let (Some(width), Some(height)) = (
        settings.get("width").and_then(|v| v.as_u64()),
        settings.get("height").and_then(|v| v.as_u64()),
    ) {
        if width >= 320 && height >= 240 {
            ensure_pair(&mut game, "--width", &width.to_string());
            ensure_pair(&mut game, "--height", &height.to_string());
        }
    }
    if settings
        .get("fullscreen")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
        && !game.iter().any(|a| a == "--fullscreen")
    {
        game.push("--fullscreen".into());
    }
    if let Some(address) = server {
        if !address.trim().is_empty() {
            game.push("--quickPlayMultiplayer".into());
            game.push(address.trim().to_string());
        }
    } else if let Some(name) = world {
        if !name.trim().is_empty() {
            game.push("--quickPlaySingleplayer".into());
            game.push(name.trim().to_string());
        }
    }

    progress("launch", at_launch, "Запускаем Minecraft…");
    let hooks = stored_hooks(&slot_key);
    if !hooks.pre_launch.is_empty() {
        progress("prepare", at_launch, "Команда перед запуском…");
        run_pre_launch(&hooks, &game_dir, &slot_key)?;
    }
    let bridge_lease = if is_cheesebridge_server(server) {
        progress("launch", at_launch, "Получаем пропуск CheeseBridge…");
        Some(issue_cheesebridge_ticket_for_nickname(&login_name).await?)
    } else if !login_name.trim().is_empty() && secrets::get("epoch:token").is_some() {
        // Игрок может зайти на сервер CheeseBridge вручную из меню игры после
        // запуска любой сборки: выдаём пропуск заранее, но не блокируем запуск,
        // если сервер API временно недоступен.
        issue_cheesebridge_ticket_for_nickname(&login_name).await.ok()
    } else {
        None
    };
    install::ensure_not_cancelled()?;
    let mut command = match split_command(&hooks.wrapper).split_first() {
        Some((program, args)) => {
            let mut cmd = Command::new(program);
            cmd.args(args).arg(&java);
            cmd
        }
        None => Command::new(&java),
    };
    command
        .args(&jvm)
        .arg(&main_class)
        .args(&game)
        .current_dir(&game_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (k, v) in &hooks.env {
        command.env(k, v);
    }
    if dir.is_some() {
        if let Some(token) = cosmetics::game_token().await {
            command.env("EPOCH_COSMETICS_TOKEN", token);
        }
        command.env("EPOCH_API_BASE", api_base());
    }
    apply_gpu_pref(&mut command, &java, &settings);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut child = command.spawn().map_err(|e| {
        format!(
            "Не удалось запустить Java ({}): {e}\nПроверь, что Java 21 установлена.",
            java.display()
        )
    })?;
    let game_pid = child.id();

    // CheeseBridge: пока процесс Minecraft жив, продлеваем пропуск.
    // Если пропуск потерян (например, API перезапустился), выпускаем новый.
    let bridge_stop = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let bridge_state = bridge_lease.map(|lease| Arc::new(Mutex::new(lease)));
    if let Some(state) = bridge_state.clone() {
        let stop = bridge_stop.clone();
        tauri::async_runtime::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(20)).await;
                if stop.load(std::sync::atomic::Ordering::Relaxed) {
                    break;
                }
                let current = state
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .clone();
                if heartbeat_cheesebridge_ticket(&current).await.is_ok() {
                    continue;
                }
                if let Ok(next) = issue_cheesebridge_ticket_for_nickname(&current.nickname).await {
                    let mut slot = state.lock().unwrap_or_else(|e| e.into_inner());
                    *slot = next;
                }
            }
        });
    }

    let shown_window = Arc::new(std::sync::atomic::AtomicBool::new(false));
    if let Some(stdout) = child.stdout.take() {
        pump_log(stdout, app.cloned(), slot_key.clone(), shown_window.clone());
    }
    if let Some(stderr) = child.stderr.take() {
        pump_log(stderr, app.cloned(), slot_key.clone(), shown_window);
    }

    let slot: Slot = Arc::new(Mutex::new(child));
    slots()
        .lock()
        .map_err(|_| "Список запущенных игр занят".to_string())?
        .insert(slot_key.clone(), slot.clone());

    let handle = app.cloned();
    let profile = slot_key.clone();
    let crash_dir = game_dir.clone();
    let post_hooks = hooks.clone();
    let post_dir = game_dir.clone();
    let post_profile = slot_key.clone();
    let bridge_stop_exit = bridge_stop;
    let bridge_state_exit = bridge_state;
    let mut reporter = playtime::SessionReporter::new(
        game_pid,
        slot_key.clone(),
        id.clone(),
        account_kind,
        account_uuid,
        account_nick,
    );
    let mut last_tick = Instant::now();
    std::thread::spawn(move || loop {
        let now = Instant::now();
        let delta = now.duration_since(last_tick);
        last_tick = now;
        let finished = {
            let mut child = slot.lock().unwrap_or_else(|e| e.into_inner());
            match child.try_wait() {
                Ok(Some(status)) => Some(status.code()),
                Ok(None) => None,
                Err(_) => Some(None),
            }
        };
        if let Some(code) = finished {
            bridge_stop_exit.store(true, std::sync::atomic::Ordering::Relaxed);
            if let Some(state) = bridge_state_exit.clone() {
                tauri::async_runtime::spawn(async move {
                    let lease = state
                        .lock()
                        .unwrap_or_else(|e| e.into_inner())
                        .clone();
                    revoke_cheesebridge_ticket(&lease).await;
                });
            }
            reporter.flush_if_due(true);
            let _ = slots().lock().map(|mut map| map.remove(&profile));
            if let Some(handle) = &handle {
                let _ = handle.emit("game-exit", profile.clone());
            }
            if code.unwrap_or(1) != 0 {
                let reason = crash_reason(&crash_dir);
                if let Some(handle) = &handle {
                    let _ = handle.emit(
                        "game-crash",
                        json!({ "profile": profile, "reason": reason.clone() }),
                    );
                    let _ = handle.emit(
                        "launch-warning",
                        "Игра завершилась с ошибкой. Подробности — в логе игры.",
                    );
                }
            }
            if !post_hooks.post_exit.is_empty() {
                run_post_exit(&post_hooks, &post_dir, &post_profile);
            }
            break;
        }
        if playtime::game_window_active(game_pid) {
            reporter.add_seconds(delta.as_secs_f64().min(2.0));
        }
        reporter.flush_if_due(false);
        std::thread::sleep(Duration::from_millis(500));
    });

    if let Some(app) = app {
        let _ = app.emit("game-log-start", id.clone());
    }
    progress("done", 100, "Игра запущена");
    Ok("started".into())
}

#[tauri::command]
fn page_boot_note(text: Option<String>) -> Result<(), String> {
    use std::io::Write;
    let dir = data_dir().join("logs");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let line = format!(
        "{} {}\n",
        chrono::Local::now().format("%Y-%m-%d %H:%M:%S"),
        text.unwrap_or_else(|| "boot".into()).replace(['\r', '\n'], " ")
    );
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("boot.log"))
        .map_err(|e| format!("Не записать boot.log: {e}"))?;
    file.write_all(line.as_bytes())
        .map_err(|e| format!("Не записать boot.log: {e}"))
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").into()
}

#[tauri::command]
fn core_version() -> String {
    env!("CARGO_PKG_VERSION").into()
}

#[tauri::command]
fn frontend_ready() -> Value {
    json!({ "emergency": false })
}

#[tauri::command]
fn session_status(account_ids: Vec<String>) -> Result<Value, String> {
    let keys: Vec<String> = account_ids.iter().map(|id| auth::token_key(id)).collect();
    let present = secrets::present(&keys)?;
    let accounts: serde_json::Map<String, Value> = account_ids
        .into_iter()
        .map(|id| {
            let has = present.get(&auth::token_key(&id)).copied().unwrap_or(false);
            (id, Value::Bool(has))
        })
        .collect();
    let epoch = secrets::get("epoch:token").is_some();
    Ok(json!({ "epoch": epoch, "accounts": accounts }))
}

fn prefs_path() -> PathBuf {
    data_dir().join("ui-prefs.json")
}

fn read_prefs() -> serde_json::Map<String, Value> {
    std::fs::read_to_string(prefs_path())
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| value.as_object().cloned())
        .unwrap_or_default()
}

#[tauri::command]
fn ui_prefs() -> Value {
    Value::Object(read_prefs())
}

#[tauri::command]
fn set_ui_pref(key: String, value: String) -> Result<(), String> {
    let mut prefs = read_prefs();
    prefs.insert(key, Value::String(value));
    let path = prefs_path();
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(
        &path,
        serde_json::to_vec_pretty(&Value::Object(prefs)).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("Не удалось сохранить настройки: {e}"))
}

#[tauri::command]
fn list_profiles() -> Value {
    let root = game_root();
    let installed = installed_versions(&root).collect::<Vec<_>>();
    let managed_icon = read_profile_settings(pack::PACK_NAME)
        .get("icon")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(Value::from)
        .unwrap_or(Value::Null);
    let mut out = vec![json!({
        "name": pack::PACK_NAME,
        "version": install::MC_VERSION,
        "fabric": false,
        "loader": "neoforge",
        "icon": managed_icon,
        "pack": pack::PACK_ID,
        "installed": installed.iter().any(|id| id == install::NEOFORGE_ID),
    })];
    for id in installed {
        if id == install::NEOFORGE_ID {
            continue;
        }
        let version = read_version_json(&root, &id).unwrap_or_else(|_| json!({}));
        let loader = loader_of(&id, &version);
        let game_version = version
            .get("inheritsFrom")
            .and_then(|v| v.as_str())
            .unwrap_or(&id)
            .to_string();
        out.push(json!({
            "name": id,
            "version": game_version,
            "fabric": loader == "fabric",
            "loader": loader,
            "icon": Value::Null
        }));
    }
    Value::Array(out)
}

#[tauri::command]
fn get_profile_groups() -> Value {
    let group = read_profile_settings(pack::PACK_NAME)
        .get("group")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if group.is_empty() {
        json!({})
    } else {
        json!({ pack::PACK_NAME: group })
    }
}

#[tauri::command]
fn protected_builds() -> Value {
    json!([])
}



fn profile_settings_path(name: &str) -> PathBuf {
    let safe: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    data_dir().join("settings").join(format!("{safe}.json"))
}

pub(crate) fn read_profile_settings(name: &str) -> Value {
    fs::read_to_string(profile_settings_path(name))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_else(|| json!({}))
}

pub(crate) fn write_profile_settings(name: &str, value: &Value) -> Result<(), String> {
    let path = profile_settings_path(name);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("Не создать {}: {e}", dir.display()))?;
    }
    let text = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    fs::write(&path, text).map_err(|e| format!("Не записать настройки сборки: {e}"))
}

#[tauri::command]
fn load_profile_settings(profile: String) -> Value {
    let v = read_profile_settings(&profile);
    json!({
        "note": v.get("note").and_then(|x| x.as_str()).unwrap_or(""),
        "ramMb": v.get("ramMb").and_then(|x| x.as_u64()).unwrap_or(0),
        "jvmArgs": v.get("jvmArgs").and_then(|x| x.as_str()).unwrap_or(""),
        "javaPath": v.get("javaPath").and_then(|x| x.as_str()).unwrap_or(""),
        "javaMajor": v.get("javaMajor").and_then(|x| x.as_u64()).unwrap_or(0),
        "width": v.get("width").and_then(|x| x.as_u64()).unwrap_or(0),
        "height": v.get("height").and_then(|x| x.as_u64()).unwrap_or(0),
        "fullscreen": v.get("fullscreen").and_then(|x| x.as_bool()).unwrap_or(false),
        "gpu": v.get("gpu").and_then(|x| x.as_str()).unwrap_or("auto"),
        "cds": v.get("cds").and_then(|x| x.as_bool()).unwrap_or(false),
        "cdsBroken": v.get("cdsBroken").and_then(|x| x.as_bool()).unwrap_or(false),
        "javaVendor": v.get("javaVendor").and_then(|x| x.as_str()).unwrap_or("temurin"),
        "icon": v.get("icon").and_then(|x| x.as_str()).unwrap_or(""),
        "group": v.get("group").and_then(|x| x.as_str()).unwrap_or(""),
    })
}

fn merge_profile_settings(profile: &str, patch: serde_json::Map<String, Value>) -> Result<(), String> {
    let mut current = read_profile_settings(profile);
    if let Some(target) = current.as_object_mut() {
        for (key, value) in patch {
            target.insert(key, value);
        }
    }
    write_profile_settings(profile, &current)
}

#[tauri::command]
fn set_profile_gpu(profile: String, pref: String) -> Result<String, String> {
    let pref = match pref.as_str() {
        "discrete" => "discrete",
        "integrated" => "integrated",
        _ => "auto",
    };
    let mut patch = serde_json::Map::new();
    patch.insert("gpu".into(), json!(pref));
    merge_profile_settings(&profile, patch)?;
    Ok(pref.to_string())
}

#[tauri::command]
fn gpu_switch_supported() -> bool {
    cfg!(windows) || cfg!(target_os = "linux")
}

#[tauri::command]
fn set_profile_cds(profile: String, on: bool) -> Result<bool, String> {
    let mut patch = serde_json::Map::new();
    patch.insert("cds".into(), json!(on));
    patch.insert("cdsBroken".into(), json!(false));
    merge_profile_settings(&profile, patch)?;
    Ok(on)
}

#[tauri::command]
fn set_profile_group(name: String, group: String) -> Result<(), String> {
    let mut patch = serde_json::Map::new();
    patch.insert("group".into(), json!(group.trim()));
    merge_profile_settings(&name, patch)
}

#[tauri::command]
fn set_profile_icon(name: String, icon: String) -> Value {
    let mut patch = serde_json::Map::new();
    patch.insert("icon".into(), json!(icon));
    let _ = merge_profile_settings(&name, patch);
    list_profiles()
}

#[tauri::command]
async fn set_profile_java_major(profile: String, major: Option<u32>) -> Result<String, String> {
    let Some(major) = major else {
        let mut patch = serde_json::Map::new();
        patch.insert("javaMajor".into(), Value::Null);
        patch.insert("javaPath".into(), json!(""));
        merge_profile_settings(&profile, patch)?;
        return Ok(String::new());
    };
    let version = match files::managed_java_for(major, "temurin") {
        Some(bin) => files::java_version(&bin).unwrap_or_else(|| format!("Java {major}")),
        None => match files::system_java(major) {
            Some(bin) => files::java_version(&bin).unwrap_or_else(|| format!("Java {major}")),
            None => files::download_java_runtime(major).await?,
        },
    };
    let mut patch = serde_json::Map::new();
    patch.insert("javaMajor".into(), json!(major));
    patch.insert("javaPath".into(), json!(""));
    merge_profile_settings(&profile, patch)?;
    Ok(version)
}

#[tauri::command]
async fn set_profile_java_vendor(profile: String, vendor: String) -> Result<String, String> {
    if !matches!(vendor.as_str(), "temurin" | "zulu" | "semeru") {
        return Err("Такую сборку Java лаунчер не ставит".into());
    }
    let settings = read_profile_settings(&profile);
    let major = settings
        .get("javaMajor")
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;
    if major < 8 {
        return Err("Сначала выбери версию Java для сборки".into());
    }
    let version = files::install_java_vendor(major, &vendor).await?;
    let mut patch = serde_json::Map::new();
    patch.insert("javaVendor".into(), json!(vendor));
    merge_profile_settings(&profile, patch)?;
    Ok(version)
}

#[derive(Debug, Clone, Default, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct LaunchHooks {
    wrapper: String,
    pre_launch: String,
    post_exit: String,
    env: std::collections::BTreeMap<String, String>,
}

impl LaunchHooks {
    fn is_empty(&self) -> bool {
        self.wrapper.trim().is_empty()
            && self.pre_launch.trim().is_empty()
            && self.post_exit.trim().is_empty()
            && self.env.is_empty()
    }
}

fn hooks_path() -> PathBuf {
    data_dir().join("launch-hooks.json")
}

fn load_all_hooks() -> std::collections::BTreeMap<String, LaunchHooks> {
    fs::read_to_string(hooks_path())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn split_command(line: &str) -> Vec<String> {
    let mut out = vec![];
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut started = false;
    for c in line.chars() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => cur.push(c),
            (None, '"' | '\'') => {
                quote = Some(c);
                started = true;
            }
            (None, c) if c.is_whitespace() => {
                if started {
                    out.push(std::mem::take(&mut cur));
                    started = false;
                }
            }
            (None, c) => {
                cur.push(c);
                started = true;
            }
        }
    }
    if started {
        out.push(cur);
    }
    out
}

fn hook_display_safe(text: &str) -> bool {
    !text.chars().any(|c| {
        c.is_control()
            || matches!(
                c,
                '\u{2028}'
                    | '\u{2029}'
                    | '\u{200E}'
                    | '\u{200F}'
                    | '\u{061C}'
                    | '\u{202A}'..='\u{202E}'
                    | '\u{2066}'..='\u{2069}'
            )
    })
}

fn env_name_ok(name: &str) -> bool {
    const DENIED: [&str; 6] = [
        "JAVA_TOOL_OPTIONS",
        "_JAVA_OPTIONS",
        "JDK_JAVA_OPTIONS",
        "CLASSPATH",
        "LD_PRELOAD",
        "LD_AUDIT",
    ];
    let mut chars = name.chars();
    let first_ok = chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_');
    let upper = name.to_ascii_uppercase();
    first_ok
        && name.len() <= 64
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
        && !DENIED.contains(&upper.as_str())
        && !upper.starts_with("EPOCH_")
        && !upper.starts_with("DYLD_")
}

fn validate_hooks(h: &LaunchHooks) -> Result<LaunchHooks, String> {
    let mut clean = LaunchHooks::default();
    for (field, value) in [
        (&mut clean.wrapper, &h.wrapper),
        (&mut clean.pre_launch, &h.pre_launch),
        (&mut clean.post_exit, &h.post_exit),
    ] {
        let v = value.trim();
        if v.chars().count() > 1024 {
            return Err("Команда длиннее 1024 символов".into());
        }
        if !hook_display_safe(v) {
            return Err("Команда должна быть одной строкой".into());
        }
        if !v.is_empty() && split_command(v).is_empty() {
            return Err("В команде нет программы".into());
        }
        *field = v.to_string();
    }
    if h.env.len() > 32 {
        return Err("Переменных окружения больше 32".into());
    }
    for (k, v) in &h.env {
        let k = k.trim();
        if !env_name_ok(k) {
            return Err(format!("Переменную {} задать нельзя", k));
        }
        if v.chars().count() > 2048 || !hook_display_safe(v) {
            return Err(format!("Значение переменной {} не подходит", k));
        }
        clean.env.insert(k.to_string(), v.to_string());
    }
    Ok(clean)
}

fn stored_hooks(profile: &str) -> LaunchHooks {
    load_all_hooks()
        .remove(profile)
        .and_then(|h| validate_hooks(&h).ok())
        .unwrap_or_default()
}

#[tauri::command]
fn launch_hooks(profile: String) -> LaunchHooks {
    stored_hooks(&profile)
}

#[tauri::command]
async fn set_launch_hooks(profile: String, hooks: LaunchHooks) -> Result<bool, String> {
    let clean = validate_hooks(&hooks)?;
    if clean == stored_hooks(&profile) {
        return Ok(true);
    }
    if !clean.is_empty() {
        let mut lines = vec![format!("Сборка / Build «{}»", profile), String::new()];
        for (label, v) in [
            ("Обёртка / Wrapper", &clean.wrapper),
            ("Перед запуском / Before launch", &clean.pre_launch),
            ("После выхода / After exit", &clean.post_exit),
        ] {
            if !v.is_empty() {
                lines.push(format!("{label}: {v}"));
            }
        }
        for (k, v) in &clean.env {
            lines.push(format!("{k}={v}"));
        }
        lines.push(String::new());
        lines.push("Лаунчер будет запускать эти программы от твоего имени. Нажми OK, только если вписал их сам.".into());
        lines.push("The launcher will run these programs as you. Press OK only if you typed them yourself.".into());
        let answer = rfd::MessageDialog::new()
            .set_title("Epoch Launcher")
            .set_description(lines.join("\n"))
            .set_level(rfd::MessageLevel::Warning)
            .set_buttons(rfd::MessageButtons::OkCancel)
            .show();
        if !matches!(
            answer,
            rfd::MessageDialogResult::Ok | rfd::MessageDialogResult::Yes
        ) {
            return Ok(false);
        }
    }
    let mut all = load_all_hooks();
    if clean.is_empty() {
        all.remove(&profile);
    } else {
        all.insert(profile, clean);
    }
    let dir = data_dir();
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(&all).map_err(|e| e.to_string())?;
    fs::write(hooks_path(), text).map_err(|e| format!("Не сохранить команды запуска: {e}"))?;
    Ok(true)
}

fn hook_command(line: &str, game_dir: &Path, profile: &str) -> Option<Command> {
    let parts = split_command(line);
    let (program, args) = parts.split_first()?;
    let mut cmd = Command::new(program);
    cmd.args(args)
        .current_dir(game_dir)
        .env("EPOCH_PROFILE", profile)
        .env("EPOCH_GAME_DIR", game_dir);
    Some(cmd)
}

fn run_pre_launch(h: &LaunchHooks, game_dir: &Path, profile: &str) -> Result<(), String> {
    let Some(mut cmd) = hook_command(&h.pre_launch, game_dir, profile) else {
        return Ok(());
    };
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Команда перед запуском не запустилась: {e}"))?;
    let started = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Ok(()),
            Ok(Some(status)) => {
                let code = status
                    .code()
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| "?".into());
                return Err(format!("Команда перед запуском завершилась с кодом {code}"));
            }
            Ok(None) if started.elapsed() > Duration::from_secs(120) => {
                let _ = child.kill();
                return Err("Команда перед запуском не закончилась за 120 с".into());
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => return Err(format!("Команда перед запуском: {e}")),
        }
    }
}

fn run_post_exit(h: &LaunchHooks, game_dir: &Path, profile: &str) {
    if let Some(mut cmd) = hook_command(&h.post_exit, game_dir, profile) {
        if let Err(e) = cmd.spawn() {
            eprintln!("[hooks] post-exit command failed to start: {e}");
        }
    }
}

fn apply_gpu_pref(cmd: &mut Command, java: &Path, settings: &Value) {
    let pref = settings
        .get("gpu")
        .and_then(|v| v.as_str())
        .unwrap_or("auto");
    #[cfg(windows)]
    {
        let value = match pref {
            "discrete" => "GpuPreference=2;",
            "integrated" => "GpuPreference=1;",
            _ => "GpuPreference=2;",
        };
        if let Some(exe) = java.to_str() {
            let _ = hidden_command("reg")
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\DirectX\UserGpuPreferences",
                    "/v",
                    exe,
                    "/t",
                    "REG_SZ",
                    "/d",
                    value,
                    "/f",
                ])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
    }
    #[cfg(target_os = "linux")]
    match pref {
        "discrete" => {
            cmd.env("DRI_PRIME", "1");
            cmd.env("__NV_PRIME_RENDER_OFFLOAD", "1");
            cmd.env("__GLX_VENDOR_LIBRARY_NAME", "nvidia");
            cmd.env("__VK_LAYER_NV_optimus", "NVIDIA_only");
        }
        "integrated" => {
            cmd.env("DRI_PRIME", "0");
        }
        _ => {}
    }
    let _ = (cmd, java, pref);
}

fn java_major_of(version: &str) -> Option<u32> {
    let v = version.trim();
    let first = v.split(['.', '_', '-', '+']).next()?;
    if first == "1" {
        v.split('.').nth(1).and_then(|s| s.parse().ok())
    } else {
        first.parse().ok()
    }
}

#[tauri::command]
fn save_profile_settings(profile: String, settings: Value) -> Result<(), String> {
    let mut current = read_profile_settings(&profile);
    if let (Some(target), Some(patch)) = (current.as_object_mut(), settings.as_object()) {
        for (key, value) in patch {
            target.insert(key.clone(), value.clone());
        }
    }
    write_profile_settings(&profile, &current)
}

#[tauri::command]
fn set_profile_ram(profile: String, mb: u32) -> Result<(), String> {
    let mut current = read_profile_settings(&profile);
    if let Some(obj) = current.as_object_mut() {
        obj.insert("ramMb".into(), json!(mb));
    }
    write_profile_settings(&profile, &current)
}

/// Память для сборки без своего значения: авто-подбор или половина ОЗУ.
fn auto_heap_mb() -> u32 {
    let total_mb = total_ram_mb();
    if total_mb == 0 {
        return 6144;
    }
    let total_gb = ((total_mb + 512) / 1024) as u32;
    let reserve = (total_gb / 4).max(2);
    let cap_gb = total_gb.saturating_sub(reserve).clamp(1, 32);
    let auto = read_config()
        .get("autoTuneGlobal")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let pick_gb = if auto {
        cap_gb.min(8).max(1)
    } else {
        (total_gb / 2).max(1).min(cap_gb)
    };
    pick_gb * 1024
}

#[tauri::command]
fn auto_tune_global() -> bool {
    read_config()
        .get("autoTuneGlobal")
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

#[tauri::command]
fn set_auto_tune_global(on: bool) -> Result<(), String> {
    let mut cfg = read_config();
    if let Some(obj) = cfg.as_object_mut() {
        obj.insert("autoTuneGlobal".into(), json!(on));
    }
    write_config(&cfg)
}

fn content_dir(profile: &str, kind: &str) -> Option<(PathBuf, &'static str)> {
    let sub = match kind {
        "mod" => "mods",
        "resourcepack" => "resourcepacks",
        "shader" => "shaderpacks",
        _ => return None,
    };
    let root = game_root();
    let base = if pack::is_managed(profile) {
        pack::game_dir(&root)
    } else {
        root
    };
    Some((base.join(sub), sub))
}

fn pack_manifest_files() -> HashSet<String> {
    let root = game_root();
    let dir = pack::game_dir(&root);
    let Ok(text) = fs::read_to_string(dir.join(".epoch-pack.json")) else {
        return HashSet::new();
    };
    let Ok(value) = serde_json::from_str::<Value>(&text) else {
        return HashSet::new();
    };
    value
        .get("files")
        .and_then(|v| v.as_object())
        .map(|m| m.keys().cloned().collect())
        .unwrap_or_default()
}

async fn allowed_extra() -> Vec<String> {
    let cache = data_dir().join("cache").join("allowed.json");
    let fresh = fs::metadata(&cache)
        .and_then(|m| m.modified())
        .map(|at| at.elapsed().map(|age| age.as_secs() < 3600).unwrap_or(false))
        .unwrap_or(false);
    if fresh {
        if let Ok(text) = fs::read_to_string(&cache) {
            if let Ok(value) = serde_json::from_str::<Value>(&text) {
                return allowed_from(&value);
            }
        }
    }
    let url = format!(
        "https://cdn.cheesestd.xyz/packs/{}/allowed.json",
        pack::PACK_ID
    );
    let url = url.as_str();
    let client = match add_system_proxy(reqwest::Client::builder().timeout(Duration::from_secs(6))).build() { Ok(c) => c, Err(_) => return Vec::new() };
    let value = match client.get(url).send().await { Ok(r) if r.status().is_success() => r.json::<Value>().await.ok(), _ => None };
    let Some(value) = value else {
        return fs::read_to_string(&cache)
            .ok()
            .and_then(|text| serde_json::from_str::<Value>(&text).ok())
            .map(|v| allowed_from(&v))
            .unwrap_or_default();
    };
    if let Some(dir) = cache.parent() {
        let _ = fs::create_dir_all(dir);
    }
    let _ = fs::write(&cache, serde_json::to_string(&value).unwrap_or_default());
    allowed_from(&value)
}

fn allowed_from(value: &Value) -> Vec<String> {
    value
        .get("allowed")
        .and_then(|v| v.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|item| item.as_str().map(|s| s.to_lowercase()))
                .collect()
        })
        .unwrap_or_default()
}

fn name_matches(pattern: &str, name: &str) -> bool {
    let pattern = pattern.to_lowercase();
    let name = name.to_lowercase();
    if let Some(prefix) = pattern.strip_suffix('*') {
        return name.starts_with(prefix);
    }
    pattern == name
}

fn jar_text(path: &Path, name: &str) -> Option<String> {
    use std::io::Read;
    let file = fs::File::open(path).ok()?;
    let mut archive = zip::ZipArchive::new(file).ok()?;
    let mut entry = archive.by_name(name).ok()?;
    let mut text = String::new();
    entry.read_to_string(&mut text).ok()?;
    Some(text)
}

fn toml_field(text: &str, key: &str) -> Option<String> {
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with('#') {
            continue;
        }
        let Some(rest) = line.strip_prefix(key) else {
            continue;
        };
        let rest = rest.trim_start();
        if !rest.starts_with('=') {
            continue;
        }
        let value = rest[1..].trim().trim_matches('"').trim();
        if value.is_empty() || value.starts_with('$') || value.starts_with('{') {
            continue;
        }
        return Some(value.chars().take(80).collect());
    }
    None
}

fn jar_meta(path: &Path) -> Value {
    if let Some(text) = jar_text(path, "fabric.mod.json") {
        if let Ok(value) = serde_json::from_str::<Value>(&text) {
            let authors = value
                .get("authors")
                .and_then(|v| v.as_array())
                .map(|list| {
                    list.iter()
                        .filter_map(|item| {
                            item.as_str()
                                .map(str::to_string)
                                .or_else(|| item.get("name").and_then(|n| n.as_str()).map(str::to_string))
                        })
                        .take(3)
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .unwrap_or_default();
            return json!({
                "title": value.get("name").and_then(|v| v.as_str()),
                "version": value.get("version").and_then(|v| v.as_str()),
                "authors": authors,
                "source": "Fabric",
            });
        }
    }
    for name in ["META-INF/neoforge.mods.toml", "META-INF/mods.toml"] {
        if let Some(text) = jar_text(path, name) {
            return json!({
                "title": toml_field(&text, "displayName"),
                "version": toml_field(&text, "version"),
                "authors": toml_field(&text, "authors").unwrap_or_default(),
                "source": "NeoForge",
            });
        }
    }
    json!({ "title": Value::Null, "version": Value::Null, "authors": "", "source": "" })
}

fn content_meta(path: &Path, kind: &str) -> Value {
    static CACHE: OnceLock<Mutex<HashMap<String, (u64, u64, Value)>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let meta = fs::metadata(path).ok();
    let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let at = meta
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let key = path.to_string_lossy().to_string();
    if let Ok(cache) = cache.lock() {
        if let Some((cached_size, cached_at, value)) = cache.get(&key) {
            if *cached_size == size && *cached_at == at {
                return value.clone();
            }
        }
    }
    let mut value = if path
        .extension()
        .map(|ext| ext.eq_ignore_ascii_case("jar"))
        .unwrap_or(false)
    {
        jar_meta(path)
    } else {
        json!({ "title": Value::Null, "version": Value::Null, "authors": "", "source": "" })
    };
    let icon = content_icons::local_icon(path, kind);
    if let Some(obj) = value.as_object_mut() {
        obj.insert("icon".into(), json!(icon));
    }
    if let Ok(mut cache) = cache.lock() {
        cache.insert(key, (size, at, value.clone()));
    }
    value
}

#[tauri::command]
async fn list_content(profile: String, kind: String) -> Value {
    let Some((dir, sub)) = content_dir(&profile, &kind) else {
        return json!([]);
    };
    let manifest = pack_manifest_files();
    let allowed = allowed_extra().await;
    let mut rows: Vec<(Value, PathBuf)> = vec![];
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let enabled = !name.ends_with(".disabled");
            let base = name.trim_end_matches(".disabled").to_string();
            let relative = format!("{sub}/{base}");
            let server = manifest.contains(&relative);
            let own_allowed = !server && allowed.iter().any(|p| name_matches(p, &base));
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            let meta = content_meta(&entry.path(), &kind);
            rows.push((
                json!({
                    "name": base,
                    "file": name,
                    "kind": kind,
                    "enabled": enabled,
                    "server": server,
                    "allowed": own_allowed,
                    "size": size,
                    "title": meta.get("title").cloned().unwrap_or(Value::Null),
                    "version": meta.get("version").cloned().unwrap_or(Value::Null),
                    "authors": meta.get("authors").cloned().unwrap_or_else(|| json!("")),
                    "source": meta.get("source").cloned().unwrap_or_else(|| json!("")),
                    "icon": meta.get("icon").cloned().unwrap_or_else(|| json!("")),
                }),
                entry.path(),
            ));
        }
    }
    let label = |value: &Value| -> String {
        value
            .get("title")
            .and_then(|v| v.as_str())
            .filter(|v| !v.is_empty())
            .or_else(|| value.get("name").and_then(|v| v.as_str()))
            .unwrap_or("")
            .to_lowercase()
    };
    rows.sort_by(|a, b| label(&a.0).cmp(&label(&b.0)));
    let paths: Vec<PathBuf> = rows.iter().map(|(_, path)| path.clone()).collect();
    let catalog = match content_icons::cached_icons(&paths) {
        Some(icons) => icons,
        None => {
            content_icons::warm_catalog_icons(paths);
            Vec::new()
        }
    };
    let out: Vec<Value> = rows
        .into_iter()
        .enumerate()
        .map(|(idx, (mut row, _))| {
            let icon = catalog.get(idx).cloned().unwrap_or_default();
            if !icon.is_empty() {
                if let Some(obj) = row.as_object_mut() {
                    obj.insert("icon".into(), json!(icon));
                }
            }
            row
        })
        .collect();
    Value::Array(out)
}

#[tauri::command]
async fn toggle_content(profile: String, kind: String, name: String, enable: bool) -> Result<(), String> {
    let Some((dir, _)) = content_dir(&profile, &kind) else {
        return Err("Неизвестный тип контента".into());
    };
    let base = name.trim_end_matches(".disabled").to_string();
    let current = dir.join(&name);
    let plain = dir.join(&base);
    let disabled = dir.join(format!("{base}.disabled"));
    if !current.is_file() && !plain.is_file() && !disabled.is_file() {
        return Err(format!("Файл {name} не найден"));
    }
    let server = pack_manifest_files().contains(&format!("{}/{}", content_dir(&profile, &kind).map(|(_, s)| s).unwrap_or("mods"), base));
    if server {
        return Err("Это мод сборки: его нельзя выключить".into());
    }
    if !allowed_extra().await.iter().any(|p| name_matches(p, &base)) {
        return Err("Этот мод не входит в список разрешённых".into());
    }
    if enable {
        if disabled.is_file() {
            fs::rename(&disabled, &plain).map_err(|e| e.to_string())?;
        }
    } else if plain.is_file() {
        fs::rename(&plain, &disabled).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn build_file_path(profile: &str, path: &str) -> Result<PathBuf, String> {
    let (dir, _) = content_dir(profile, "mod").unwrap_or((game_root(), "mods"));
    let base = dir.parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let clean = path.replace('\\', "/");
    if clean.starts_with('/') || clean.contains("..") {
        return Err("Некорректный путь".into());
    }
    Ok(base.join(clean.replace('/', std::path::MAIN_SEPARATOR_STR)))
}

fn service_file(name: &str) -> bool {
    matches!(name, ".epoch-pack.json" | "launcher_profiles.json") || name.starts_with(".epoch")
}

#[tauri::command]
fn list_build_files(profile: String, path: Option<String>) -> Value {
    let at = path.unwrap_or_default();
    let Ok(dir) = build_file_path(&profile, &at) else {
        return json!([]);
    };
    let mut out = vec![];
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let meta = entry.metadata().ok();
            let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
            out.push(json!({
                "name": name,
                "dir": is_dir,
                "size": if is_dir { 0 } else { meta.as_ref().map(|m| m.len()).unwrap_or(0) },
                "modified": meta
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0),
                "service": !is_dir && service_file(&name),
            }));
        }
    }
    out.sort_by(|a, b| {
        let ad = a.get("dir").and_then(|v| v.as_bool()).unwrap_or(false);
        let bd = b.get("dir").and_then(|v| v.as_bool()).unwrap_or(false);
        bd.cmp(&ad).then_with(|| {
            a.get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_lowercase()
                .cmp(&b.get("name").and_then(|v| v.as_str()).unwrap_or("").to_lowercase())
        })
    });
    Value::Array(out)
}

#[tauri::command]
fn delete_build_file(profile: String, path: String) -> Result<(), String> {
    let clean = path.replace('\\', "/");
    let top = clean.split('/').next().unwrap_or("");
    if matches!(top, "saves" | "screenshots" | "logs" | "backups" | "crash-reports") {
        return Err("Эту папку лаунчер не удаляет".into());
    }
    if service_file(top) {
        return Err("Служебный файл сборки".into());
    }
    let target = build_file_path(&profile, &clean)?;
    if !target.exists() {
        return Err("Файл не найден".into());
    }
    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| e.to_string())
    } else {
        fs::remove_file(&target).map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn reveal_build_file(profile: String, name: String) -> Result<(), String> {
    let target = build_file_path(&profile, &name)?;
    if !target.exists() {
        return Err("Файл не найден".into());
    }
    open_native(&target, !target.is_dir())
}

/// Открывает путь штатным проводником: Проводник Windows, Finder macOS или
/// xdg-open. С `reveal` по возможности выделяет сам файл в его папке.
pub(crate) fn open_native(target: &Path, reveal: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        if reveal && target.is_file() {
            Command::new("explorer")
                .arg(format!("/select,{}", target.display()))
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            use std::os::windows::ffi::OsStrExt;
            let wide: Vec<u16> = target
                .as_os_str()
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            let result = unsafe {
                windows_sys::Win32::UI::Shell::ShellExecuteW(
                    std::ptr::null_mut(),
                    windows_sys::w!("open"),
                    wide.as_ptr(),
                    std::ptr::null(),
                    std::ptr::null(),
                    windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL,
                )
            };
            if result as isize <= 32 {
                return Err(format!(
                    "Не удалось открыть {}: {}",
                    target.display(),
                    std::io::Error::last_os_error()
                ));
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        let mut cmd = Command::new("open");
        if reveal {
            cmd.arg("-R");
        }
        cmd.arg(target).spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let path = if reveal {
            target.parent().unwrap_or(target)
        } else {
            target
        };
        Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn log_file_path(profile: &str, name: &str) -> Result<PathBuf, String> {
    let (dir, _) = content_dir(profile, "mod").unwrap_or((game_root(), "mods"));
    let base = dir.parent().map(|p| p.join("logs")).unwrap_or_default();
    let clean = name.trim();
    if clean.is_empty()
        || clean == "."
        || clean == ".."
        || clean.contains("..")
        || clean.contains('/')
        || clean.contains('\\')
        || clean.contains('\0')
        || clean.contains(':')
    {
        return Err("Некорректное имя лога".into());
    }
    Ok(base.join(clean))
}

#[tauri::command]
async fn share_log(profile: String, name: String) -> Result<String, String> {
    let file = log_file_path(&profile, &name)?;
    let meta = fs::metadata(&file).map_err(|e| format!("Лог не найден: {e}"))?;
    if meta.len() > 2 * 1024 * 1024 {
        return Err("Лог больше 2 МБ".into());
    }
    let text = fs::read_to_string(&file).map_err(|e| format!("Не прочитать лог: {e}"))?;
    let client = api_client();
    let response = client
        .post(api_url("/launcher/logs"))
        .json(&json!({ "text": text, "profile": profile, "name": name }))
        .send()
        .await
        .map_err(|e| format!("Нет связи с сервером: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("Сервер ответил {}", response.status().as_u16()));
    }
    let value: Value = response.json().await.map_err(|e| e.to_string())?;
    value
        .get("url")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .ok_or_else(|| "Сервер не вернул ссылку".to_string())
}

fn screenshots_dir(profile: &str) -> PathBuf {
    let (dir, _) = content_dir(profile, "mod").unwrap_or((game_root(), "mods"));
    dir.parent().map(|p| p.join("screenshots")).unwrap_or_default()
}

#[tauri::command]
fn list_screenshots(app: AppHandle, profile: String) -> Value {
    let base = screenshots_dir(&profile);
    let scope = app.asset_protocol_scope();
    let mut out = vec![];
    if let Ok(entries) = fs::read_dir(&base) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.to_lowercase().ends_with(".png") {
                continue;
            }
            let path = entry.path();
            // Each screenshot is granted to the asset protocol explicitly: the
            // webview must not be able to read the rest of the game folder.
            let _ = scope.allow_file(&path);
            let meta = entry.metadata().ok();
            out.push(json!({
                "name": name,
                "path": path.to_string_lossy(),
                "size": meta.as_ref().map(|m| m.len()).unwrap_or(0),
                "at": meta.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0),
            }));
        }
    }
    out.sort_by(|a, b| {
        b.get("at").and_then(|v| v.as_u64()).unwrap_or(0).cmp(&a.get("at").and_then(|v| v.as_u64()).unwrap_or(0))
    });
    Value::Array(out)
}

#[tauri::command]
fn open_screenshots(profile: String) -> Result<(), String> {
    let base = screenshots_dir(&profile);
    fs::create_dir_all(&base).ok();
    open_native(&base, false)
}

#[tauri::command]
fn list_logs(profile: String) -> Value {
    let (dir, _) = content_dir(&profile, "mod").unwrap_or((game_root(), "mods"));
    let base = dir.parent().map(|p| p.join("logs")).unwrap_or_default();
    let mut out = vec![];
    if let Ok(entries) = fs::read_dir(&base) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let meta = entry.metadata().ok();
            out.push(json!({
                "name": name,
                "size": meta.as_ref().map(|m| m.len()).unwrap_or(0),
                "at": meta.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0),
            }));
        }
    }
    out.sort_by(|a, b| {
        b.get("at").and_then(|v| v.as_u64()).unwrap_or(0).cmp(&a.get("at").and_then(|v| v.as_u64()).unwrap_or(0))
    });
    Value::Array(out)
}

#[tauri::command]
fn read_log(profile: String, name: String) -> Result<String, String> {
    let file = log_file_path(&profile, &name)?;
    let meta = fs::metadata(&file).map_err(|e| format!("Лог не найден: {e}"))?;
    if meta.len() > 4 * 1024 * 1024 {
        return Err("Лог слишком большой (больше 4 МБ)".into());
    }
    fs::read_to_string(&file).map_err(|e| format!("Не прочитать лог: {e}"))
}

#[tauri::command]
fn fps_boost_state(_profile: String) -> Value {
    json!({ "enabled": false, "mods": [], "skipped": [], "flags": [], "video": false, "vanilla": true, "stale": false })
}

#[tauri::command]
fn active_installs() -> Value {
    json!([])
}

#[tauri::command]
fn tray_available() -> bool {
    true
}

#[cfg(windows)]
pub(crate) fn total_ram_mb() -> u64 {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..unsafe { std::mem::zeroed() }
    };
    if unsafe { GlobalMemoryStatusEx(&mut status) } != 0 {
        status.ullTotalPhys / (1024 * 1024)
    } else {
        0
    }
}

#[cfg(target_os = "macos")]
pub(crate) fn total_ram_mb() -> u64 {
    Command::new("sysctl")
        .args(["-n", "hw.memsize"])
        .output()
        .ok()
        .filter(|out| out.status.success())
        .and_then(|out| String::from_utf8_lossy(&out.stdout).trim().parse::<u64>().ok())
        .map(|bytes| bytes / (1024 * 1024))
        .unwrap_or(0)
}

#[cfg(all(unix, not(target_os = "macos")))]
pub(crate) fn total_ram_mb() -> u64 {
    fs::read_to_string("/proc/meminfo")
        .ok()
        .and_then(|text| {
            text.lines().find_map(|line| {
                let rest = line.strip_prefix("MemTotal:")?;
                rest.split_whitespace().next()?.parse::<u64>().ok()
            })
        })
        .map(|kb| kb / 1024)
        .unwrap_or(0)
}

#[cfg(not(any(windows, unix)))]
pub(crate) fn total_ram_mb() -> u64 {
    0
}

#[cfg(windows)]
fn available_ram_mb() -> u64 {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..unsafe { std::mem::zeroed() }
    };
    if unsafe { GlobalMemoryStatusEx(&mut status) } != 0 {
        status.ullAvailPhys / (1024 * 1024)
    } else {
        0
    }
}

#[cfg(target_os = "macos")]
fn available_ram_mb() -> u64 {
    0
}

#[cfg(all(unix, not(target_os = "macos")))]
fn available_ram_mb() -> u64 {
    fs::read_to_string("/proc/meminfo")
        .ok()
        .and_then(|text| {
            text.lines().find_map(|line| {
                let rest = line.strip_prefix("MemAvailable:")?;
                rest.split_whitespace().next()?.parse::<u64>().ok()
            })
        })
        .map(|kb| kb / 1024)
        .unwrap_or(0)
}

#[cfg(not(any(windows, unix)))]
fn available_ram_mb() -> u64 {
    0
}

#[tauri::command]
fn device_specs() -> Value {
    let os = if cfg!(windows) {
        "Windows"
    } else if cfg!(target_os = "macos") {
        "macOS"
    } else {
        "Linux"
    };
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(0);
    json!({
        "os": os,
        "os_version": gfx::os_version(),
        "arch": std::env::consts::ARCH,
        "cpu": gfx::cpu_name(),
        "cpu_cores": threads,
        "cpu_threads": threads,
        "ram_mb": total_ram_mb(),
        "gpus": gfx::gpu_names()
    })
}

#[tauri::command]
fn disk_kind() -> String {
    "ssd".into()
}

#[tauri::command]
fn take_webview_failure() -> Option<Value> {
    None
}

#[tauri::command]
fn read_crashes() -> Value {
    json!([])
}

#[tauri::command]
fn clear_crashes() -> Value {
    Value::Null
}

#[tauri::command]
fn remember_install_id(_id: String) -> Value {
    Value::Null
}

#[tauri::command]
fn minecraft_news() -> Value {
    json!([])
}

#[tauri::command]
async fn api_reachability() -> Value {
    let started = now_ms();
    let ok = api_client()
        .get("https://api.minecraftservices.com")
        .timeout(std::time::Duration::from_secs(6))
        .send()
        .await
        .map(|response| response.status().as_u16() < 500)
        .unwrap_or(false);
    json!({ "ok": ok, "latency_ms": (now_ms().saturating_sub(started)) as u64 })
}

#[tauri::command]
fn modpack_info(_profile: String) -> Option<Value> {
    None
}

#[tauri::command]
fn modpack_versions(_slug: String) -> Value {
    json!([])
}

#[tauri::command]
fn list_backups(_profile: String) -> Value {
    json!([])
}

#[tauri::command]
fn count_screenshots(profile: String) -> u64 {
    fs::read_dir(screenshots_dir(&profile))
        .map(|entries| {
            entries
                .flatten()
                .filter(|entry| entry.file_name().to_string_lossy().to_lowercase().ends_with(".png"))
                .count() as u64
        })
        .unwrap_or(0)
}

#[tauri::command]
fn free_disk_space() -> Option<u64> {
    files::free_bytes(&game_root())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct RamCheck {
    heap_mb: u32,
    need_mb: u32,
    fit_mb: u32,
    total_mb: u64,
    available_mb: u64,
    mods: u32,
    manual: bool,
    pack_owned: bool,
    own_args_mb: u32,
    pack_min_mb: u32,
    pack_max_mb: u32,
}

#[tauri::command]
fn ram_check(profile: String, requested: u32) -> RamCheck {
    let dir = gfx::profile_dir(&profile);
    let settings = read_profile_settings(&profile);
    let saved = settings.get("ramMb").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    let heap = if requested >= 1024 {
        requested
    } else if saved >= 1024 {
        saved
    } else {
        auto_heap_mb()
    };
    let total = total_ram_mb();
    let total_gb = if total == 0 { 0 } else { ((total + 512) / 1024) as u32 };
    let fit_gb = if total_gb == 0 {
        0
    } else {
        total_gb.saturating_sub((total_gb / 4).max(2)).clamp(1, 32)
    };
    let mods = fs::read_dir(dir.join("mods"))
        .map(|entries| {
            entries
                .flatten()
                .filter(|entry| entry.file_name().to_string_lossy().to_lowercase().ends_with(".jar"))
                .count() as u32
        })
        .unwrap_or(0);
    let (need_mb, pack_min_mb, pack_max_mb) = if pack::is_managed(&profile) {
        let mut min_mb = 8192u32;
        let mut max_mb = 14336u32;
        if let Ok(text) = fs::read_to_string(dir.join("config/memorysettings.json")) {
            if let Ok(value) = serde_json::from_str::<Value>(&text) {
                if let Some(v) = value
                    .get("minimumClient")
                    .and_then(|v| v.get("minimumClient"))
                    .and_then(Value::as_u64)
                {
                    min_mb = v as u32;
                }
                if let Some(v) = value
                    .get("maximumClient")
                    .and_then(|v| v.get("maximumClient"))
                    .and_then(Value::as_u64)
                {
                    max_mb = v as u32;
                }
            }
        }
        (min_mb, min_mb, max_mb)
    } else {
        let need = if mods >= 20 {
            6144
        } else if mods > 0 {
            3072
        } else {
            2048
        };
        (need, 0, 0)
    };
    let own_args = settings
        .get("jvmArgs")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let own_args_mb = own_xmx_mb(own_args);
    RamCheck {
        heap_mb: heap,
        need_mb,
        fit_mb: fit_gb.saturating_mul(1024),
        total_mb: total,
        available_mb: available_ram_mb(),
        mods,
        manual: requested >= 1024 || saved >= 1024,
        pack_owned: pack::is_managed(&profile),
        own_args_mb,
        pack_min_mb,
        pack_max_mb,
    }
}

fn own_xmx_mb(args: &str) -> u32 {
    for arg in args.split_whitespace() {
        let Some(rest) = arg.strip_prefix("-Xmx") else {
            continue;
        };
        let (digits, mult) = if let Some(v) = rest.strip_suffix(['g', 'G']) {
            (v, 1024u32)
        } else if let Some(v) = rest.strip_suffix(['m', 'M']) {
            (v, 1u32)
        } else {
            (rest, 0u32)
        };
        if let Ok(n) = digits.parse::<u32>() {
            if n > 0 {
                return if mult == 0 { n / (1024 * 1024) } else { n.saturating_mul(mult) };
            }
        }
    }
    0
}

#[tauri::command]
fn seed_video_options(profile: String, video: Option<Vec<(String, String)>>) -> Result<bool, String> {
    gfx::seed_video(&profile, video)
}

#[tauri::command]
fn ui_sounds() -> Vec<Value> {
    vec![]
}

#[tauri::command]
fn download_ui_sounds() -> Result<Vec<Value>, String> {
    Ok(vec![])
}

#[tauri::command]
async fn mc_textures(query: String) -> Result<Value, String> {
    auth::mc_textures(&query).await
}

#[tauri::command]
fn head_avatar(nick: String, size: u32) -> String {
    format!("https://mc-heads.net/avatar/{nick}/{size}")
}

#[tauri::command]
fn ui_text_keys() -> Value {
    json!([])
}

#[tauri::command]
fn set_ui_texts(_texts: Value) -> u64 {
    0
}

#[tauri::command]
fn set_webview_low_memory(_on: bool) {}

#[tauri::command]
fn set_game_telemetry(_on: bool) {}

#[tauri::command]
fn music_tracks(app: AppHandle) -> Vec<music::MusicTrack> {
    let tracks = music::music_tracks();
    let scope = app.asset_protocol_scope();
    for track in &tracks {
        let _ = scope.allow_file(Path::new(&track.path));
    }
    tracks
}

#[tauri::command]
fn open_music_folder() -> Result<(), String> {
    let dir = data_dir().join("music");
    fs::create_dir_all(&dir).ok();
    open_native(&dir, false)
}

#[tauri::command]
async fn music_add(app: AppHandle) -> Result<music::MusicAdded, String> {
    let mut dialog = rfd::AsyncFileDialog::new()
        .set_title("Своя музыка")
        .add_filter("Музыка", &music::MUSIC_EXTS);
    if let Some(win) = app.get_webview_window("main") {
        dialog = dialog.set_parent(&win);
    }
    let Some(files) = dialog.pick_files().await else {
        return Ok(music::MusicAdded {
            added: 0,
            too_big: vec![],
        });
    };
    let paths: Vec<PathBuf> = files.into_iter().map(|f| f.path().to_path_buf()).collect();
    tauri::async_runtime::spawn_blocking(move || music::add_music_files(paths))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn music_remove(file: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || music::remove_music_track(&file))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn epoch_logout() -> Value {
    let _ = secrets::delete("epoch:token");
    Value::Null
}

#[tauri::command]
fn ms_session_forget(account_id: String) -> Result<(), String> {
    auth::forget(&account_id)
}

#[tauri::command]
async fn ms_device_start(_app: AppHandle) -> Result<Value, String> {
    #[cfg(windows)]
    {
        auth::ms_webview_login(_app).await
    }
    #[cfg(not(windows))]
    {
        auth::ms_device_start().await
    }
}

#[tauri::command]
async fn ms_device_poll(device_code: String) -> Result<Value, String> {
    auth::ms_login_poll(device_code).await
}

#[tauri::command]
fn ms_session_commit(device_code: String, account_id: String) -> Result<(), String> {
    auth::ms_login_commit(&device_code, &account_id)
}

#[tauri::command]
async fn ms_session_refresh(account_id: String) -> Result<Value, String> {
    auth::ms_session_refresh(&account_id).await
}

#[tauri::command]
async fn ms_session_validate(account_id: String) -> Result<Value, String> {
    auth::ms_session_validate(&account_id).await
}

#[tauri::command]
async fn ms_profile(account_id: String) -> Result<Value, String> {
    auth::ms_profile(&account_id).await
}

#[tauri::command]
async fn ms_upload_skin(
    account_id: String,
    png_base64: String,
    slim: bool,
) -> Result<Value, String> {
    auth::ms_upload_skin(&account_id, &png_base64, slim).await
}

#[tauri::command]
async fn ms_reset_skin(account_id: String) -> Result<Value, String> {
    auth::ms_reset_skin(&account_id).await
}

#[tauri::command]
async fn ms_set_cape(account_id: String, cape_id: String) -> Result<Value, String> {
    auth::ms_set_cape(&account_id, &cape_id).await
}

#[tauri::command]
async fn discord_presence(
    details: String,
    state: String,
    playing: bool,
    large_image: Option<String>,
    large_text: Option<String>,
    join_url: Option<String>,
    profile_slug: Option<String>,
) -> discord::DiscordStatus {
    let _ = (join_url, profile_slug);
    discord::set_activity(discord::Presence {
        details,
        state,
        playing,
        large_image: large_image.unwrap_or_default(),
        large_text: large_text.unwrap_or_default(),
    })
    .await;
    discord::status()
}

#[tauri::command]
fn discord_status() -> discord::DiscordStatus {
    discord::status()
}

#[tauri::command]
async fn discord_reconnect() -> discord::DiscordStatus {
    discord::reconnect().await;
    discord::status()
}

#[tauri::command]
async fn discord_clear() {
    discord::clear().await;
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Можно открывать только http(s)-ссылки".into());
    }
    #[cfg(windows)]
    if auth::suppress_native_verification(&url) {
        return Ok(());
    }
    #[cfg(windows)]
    {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn game_dir() -> String {
    game_root().to_string_lossy().to_string()
}

#[tauri::command]
fn open_game_folder() -> Result<(), String> {
    let root = game_root();
    fs::create_dir_all(&root).ok();
    open_native(&root, false)
}

#[tauri::command]
fn running_games() -> Vec<String> {
    let mut map = match slots().lock() {
        Ok(m) => m,
        Err(_) => return vec![],
    };
    let mut alive = vec![];
    let mut dead = vec![];
    for (name, slot) in map.iter() {
        let mut child = slot.lock().unwrap_or_else(|e| e.into_inner());
        match child.try_wait() {
            Ok(Some(_)) => dead.push(name.clone()),
            Ok(None) => alive.push(name.clone()),
            Err(_) => dead.push(name.clone()),
        }
    }
    for name in dead {
        map.remove(&name);
    }
    alive
}

#[tauri::command]
fn raise_running(profile: String) -> Option<String> {
    let map = slots().lock().ok()?;
    let slot = map.get(&profile)?;
    let mut child = slot.lock().unwrap_or_else(|e| e.into_inner());
    match child.try_wait() {
        Ok(None) => Some("running".into()),
        _ => None,
    }
}

#[tauri::command]
fn stop_game(profile: Option<String>) -> Result<(), String> {
    let map = match slots().lock() {
        Ok(m) => m,
        Err(_) => return Ok(()),
    };
    let targets: Vec<String> = match profile {
        Some(name) => vec![name],
        None => map.keys().cloned().collect(),
    };
    for name in targets {
        if let Some(slot) = map.get(&name) {
            let mut child = slot.lock().unwrap_or_else(|e| e.into_inner());
            let _ = child.kill();
        }
    }
    Ok(())
}

#[tauri::command]
fn cancel_launch() -> Result<(), String> {
    install::cancel();
    pack::cancel();
    Ok(())
}

#[tauri::command]
fn set_tray_last_build(_build: String) {}

#[tauri::command]
fn hide_to_tray(app: AppHandle) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    window.hide().map_err(|e| e.to_string())?;
    let _ = app.emit("window-visibility", false);
    Ok(())
}

fn reveal_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        let _ = app.emit("window-visibility", true);
    }
}

#[tauri::command]
fn show_from_tray(app: AppHandle) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    window.show().map_err(|e| e.to_string())?;
    let _ = window.unminimize();
    let _ = window.set_focus();
    let _ = app.emit("window-visibility", true);
    Ok(())
}

#[tauri::command]
fn take_window_resume() -> Value {
    json!({ "reopened": false, "screen": Value::Null, "links": [] })
}

#[tauri::command]
fn main_window_visible(app: AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

#[tauri::command]
fn unload_main_window(
    app: AppHandle,
    _reason: String,
    _hold: Option<String>,
    _screen: Option<String>,
) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window.hide().map_err(|e| e.to_string())?;
        let _ = app.emit("window-visibility", false);
    }
    Ok(())
}

#[tauri::command]
fn set_restore_on_exit(_on: bool) {}

async fn launch_managed(
    app: &AppHandle,
    nick: &str,
    ram_mb: u32,
    auth: &Value,
    server: Option<&str>,
    world: Option<&str>,
) -> Result<String, String> {
    install::reset_cancel();
    pack::reset_cancel();
    let root = game_root();
    install::ensure(Some(app), &root).await?;
    install::ensure_not_cancelled()?;
    pack::sync(Some(app), &root).await?;
    if let Err(err) = gfx::reapply_after_sync(pack::PACK_NAME) {
        eprintln!("[gfx] reapply after sync: {err}");
    }
    install::ensure_not_cancelled()?;
    let dir = pack::game_dir(&root);
    fs::create_dir_all(&dir).map_err(|e| format!("Не создать {}: {e}", dir.display()))?;
    // Управляемая сборка всегда запускается на нашем сервере CheeseBridge:
    // даже если кнопка запуска не передала адрес, подставляем его, чтобы
    // лаунчер выдал пропуск и Minecraft сразу подключился к серверу.
    let target_server = match (server, world) {
        (Some(address), _) => Some(address.to_string()),
        (None, None) => Some(MANAGED_SERVER_ADDR.to_string()),
        (None, Some(_)) => None,
    };
    // Looks Mod is not rolled out yet: the jar is not installed and cosmetics stay closed.
    launch_version(
        Some(app),
        install::NEOFORGE_ID,
        nick,
        ram_mb,
        auth,
        Some(&dir),
        target_server.as_deref(),
        world,
        Some(pack::PACK_NAME),
    )
    .await
}

#[tauri::command]
async fn launch_profile(
    app: AppHandle,
    profile: String,
    nick: String,
    ram_mb: u32,
    auth: Value,
    _prep_ms: Option<u64>,
) -> Result<String, String> {
    if pack::is_managed(&profile) {
        return launch_managed(&app, &nick, ram_mb, &auth, None, None).await;
    }
    install::reset_cancel();
    pack::reset_cancel();
    launch_version(
        Some(&app),
        &profile,
        &nick,
        ram_mb,
        &auth,
        None,
        None,
        None,
        Some(&profile),
    )
    .await
}

#[tauri::command]
async fn quick_play(
    app: AppHandle,
    profile: String,
    nick: String,
    ram_mb: u32,
    world: Option<String>,
    server: Option<String>,
    auth: Option<Value>,
    _prep_ms: Option<u64>,
) -> Result<String, String> {
    let auth = auth.unwrap_or_else(|| json!({ "kind": "offline" }));
    let _ = profile;
    launch_managed(
        &app,
        &nick,
        ram_mb,
        &auth,
        server.as_deref(),
        world.as_deref(),
    )
    .await
}

#[tauri::command]
async fn pack_status() -> Result<pack::PackStatus, String> {
    pack::check(&game_root()).await
}

#[tauri::command]
async fn pack_update(app: AppHandle) -> Result<String, String> {
    pack::reset_cancel();
    let version = pack::sync(Some(&app), &game_root()).await?;
    if let Err(err) = gfx::reapply_after_sync(pack::PACK_NAME) {
        eprintln!("[gfx] reapply after update: {err}");
    }
    Ok(version)
}

#[tauri::command]
async fn pack_verify(app: AppHandle) -> Result<Value, String> {
    pack::reset_cancel();
    pack::pause(false);
    let broken = pack::verify(Some(&app), &game_root()).await?;
    Ok(json!({ "broken": broken, "count": broken.len() }))
}

#[tauri::command]
async fn pack_reinstall(app: AppHandle) -> Result<String, String> {
    pack::reset_cancel();
    let version = pack::reinstall(Some(&app), &game_root()).await?;
    if let Err(err) = gfx::reapply_after_sync(pack::PACK_NAME) {
        eprintln!("[gfx] reapply after reinstall: {err}");
    }
    Ok(version)
}

#[tauri::command]
fn pack_pause(on: bool) {
    pack::pause(on)
}

#[tauri::command]
fn pack_delete_legacy() -> Result<(), String> {
    pack::delete_legacy(&game_root())
}

#[tauri::command]
fn pack_info() -> Value {
    let root = game_root();
    let dir = pack::game_dir(&root);
    let state: Value = fs::read_to_string(dir.join(".epoch-pack.json"))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_else(|| json!({}));
    json!({
        "pack": pack::PACK_ID,
        "name": pack::PACK_NAME,
        "version": state.get("version").cloned().unwrap_or(Value::Null),
        "files": state.get("files").and_then(|v| v.as_object()).map(|m| m.len()).unwrap_or(0),
        "gameDir": dir.to_string_lossy(),
        "installed": dir.join(".epoch-pack.json").is_file(),
    })
}

#[tauri::command]
async fn launch_game(
    app: AppHandle,
    version: String,
    nick: String,
    _fabric: bool,
    ram_mb: u32,
    auth: Value,
    _prep_ms: Option<u64>,
) -> Result<String, String> {
    install::reset_cancel();
    pack::reset_cancel();
    launch_version(
        Some(&app),
        &version,
        &nick,
        ram_mb,
        &auth,
        None,
        None,
        None,
        None,
    )
    .await
}

#[tauri::command]
fn warm_launch(_profile: String, _auth: Option<Value>) -> Result<Value, String> {
    Ok(json!({ "state": "skipped", "why": "launch only", "ms": 0, "missingDeps": 0 }))
}

fn api_base() -> String {
    std::env::var("EPOCH_API_BASE")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "https://api.cheesestd.xyz/v2".to_string())
}

pub(crate) fn api_url(path: &str) -> String {
    if path.starts_with("http://") || path.starts_with("https://") {
        return path.to_string();
    }
    let base = api_base();
    let base = base.trim_end_matches('/');
    if path.starts_with('/') {
        format!("{base}{path}")
    } else {
        format!("{base}/{path}")
    }
}

const MANAGED_SERVER_ADDR: &str = "45.93.200.58:25565";
const CHEESEBRIDGE_SERVERS: &[&str] = &[MANAGED_SERVER_ADDR];

#[derive(Clone)]
struct CheeseBridgeLease {
    ticket: String,
    nickname: String,
}

// Приводит адрес к виду "хост" без порта по умолчанию, схемы и регистра.
fn canonical_server_address(raw: &str) -> String {
    let mut value = raw.trim().to_ascii_lowercase();
    if let Some(rest) = value.strip_prefix("minecraft://") {
        value = rest.to_string();
    }
    while value.ends_with('/') {
        value.pop();
    }
    if let Some((host, port)) = value.rsplit_once(':') {
        if !host.contains(':') && port == "25565" {
            value = host.to_string();
        }
    }
    while value.ends_with('.') {
        value.pop();
    }
    value
}

fn is_cheesebridge_server(server: Option<&str>) -> bool {
    let Some(address) = server.map(str::trim).filter(|value| !value.is_empty()) else {
        return false;
    };
    let address = canonical_server_address(address);
    if address.is_empty() {
        return false;
    }
    CHEESEBRIDGE_SERVERS
        .iter()
        .any(|target| canonical_server_address(target) == address)
}

fn bridge_ticket_client() -> Result<reqwest::Client, String> {
    add_epoch_edges(
        reqwest::Client::builder()
            .user_agent(concat!("Epoch Launcher/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(5))
            .no_proxy()
            .local_address(std::net::IpAddr::V4(std::net::Ipv4Addr::UNSPECIFIED)),
    )
    .build()
    .map_err(|_| "Не удалось подготовить запрос пропуска CheeseBridge.".to_string())
}

async fn issue_cheesebridge_ticket_for_nickname(
    login_name: &str,
) -> Result<CheeseBridgeLease, String> {
    let nickname = login_name.trim();
    if nickname.is_empty() {
        return Err("Не удалось определить ник для пропуска CheeseBridge.".into());
    }
    let token = secrets::get("epoch:token")
        .ok_or_else(|| "Сессия Epoch не найдена — войди в аккаунт Epoch заново.".to_string())?;
    let client = bridge_ticket_client()?;
    let response = client
        .post(api_url("/launcher/join-ticket"))
        .bearer_auth(token)
        .header("Accept", "application/json")
        .json(&json!({ "nickname": nickname }))
        .send()
        .await
        .map_err(|_| {
            "Не удалось получить пропуск CheeseBridge для входа на сервер. Проверь соединение и попробуй снова."
                .to_string()
        })?;
    let status = response.status();
    if !status.is_success() {
        if status.as_u16() == 401 {
            return Err("Сессия Epoch истекла — войди в аккаунт Epoch заново.".into());
        }
        return Err(format!(
            "Сервер не выдал пропуск CheeseBridge для входа (HTTP {}). Попробуй ещё раз чуть позже.",
            status.as_u16()
        ));
    }
    let value = response
        .json::<Value>()
        .await
        .map_err(|_| "Сервер вернул некорректный пропуск CheeseBridge.".to_string())?;
    let ticket = value
        .get("ticket")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    if ticket.is_empty() {
        return Err("Сервер не вернул пропуск CheeseBridge.".into());
    }
    Ok(CheeseBridgeLease {
        ticket,
        nickname: nickname.to_string(),
    })
}

async fn heartbeat_cheesebridge_ticket(lease: &CheeseBridgeLease) -> Result<(), String> {
    let token = secrets::get("epoch:token")
        .ok_or_else(|| "Сессия Epoch не найдена".to_string())?;
    let client = bridge_ticket_client()?;
    let response = client
        .post(api_url("/launcher/join-ticket/heartbeat"))
        .bearer_auth(token)
        .header("Accept", "application/json")
        .json(&json!({ "nickname": lease.nickname, "ticket": lease.ticket }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status().as_u16()));
    }
    Ok(())
}

async fn revoke_cheesebridge_ticket(lease: &CheeseBridgeLease) {
    let Some(token) = secrets::get("epoch:token") else {
        return;
    };
    let Ok(client) = bridge_ticket_client() else {
        return;
    };
    let _ = client
        .post(api_url("/launcher/join-ticket/revoke"))
        .bearer_auth(token)
        .header("Accept", "application/json")
        .json(&json!({ "nickname": lease.nickname, "ticket": lease.ticket }))
        .send()
        .await;
}

/// Cloudflare anycast address that works from Russian ISPs where the default
/// 188.114.96.11 / 188.114.97.11 pair stalls after ~20 KB. TLS SNI and Host
/// still use the original hostname because only the IP lookup is overridden.
const EPOCH_EDGE_IP: [u8; 4] = [172, 64, 80, 1];

pub(crate) fn add_epoch_edges(builder: reqwest::ClientBuilder) -> reqwest::ClientBuilder {
    let addr = std::net::SocketAddr::from((EPOCH_EDGE_IP, 443));
    builder
        .resolve("api.cheesestd.xyz", addr)
        .resolve("cdn.cheesestd.xyz", addr)
}

pub(crate) fn add_system_proxy(builder: reqwest::ClientBuilder) -> reqwest::ClientBuilder {
    let builder = add_epoch_edges(builder);
    if let Some(proxy) = system_proxy() {
        if let Ok(proxy) = reqwest::Proxy::all(&proxy) {
            return builder.proxy(proxy);
        }
    }
    builder
}

fn system_proxy() -> Option<String> {
    for key in [
        "HTTPS_PROXY",
        "https_proxy",
        "HTTP_PROXY",
        "http_proxy",
        "ALL_PROXY",
        "all_proxy",
    ] {
        if let Ok(value) = std::env::var(key) {
            let value = value.trim();
            if !value.is_empty() {
                return Some(if value.contains("://") {
                    value.to_string()
                } else {
                    format!("http://{value}")
                });
            }
        }
    }

    #[cfg(windows)]
    {
        let enabled = hidden_command("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings",
                "/v",
                "ProxyEnable",
            ])
            .output()
            .ok()
            .map(|out| {
                let text = String::from_utf8_lossy(&out.stdout);
                text.lines()
                    .find(|line| line.contains("ProxyEnable"))
                    .and_then(|line| line.split_whitespace().last())
                    .is_some_and(|value| value.trim() == "0x1" || value.trim() == "1")
            })
            .unwrap_or(false);
        if !enabled {
            return None;
        }
        let output = hidden_command("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings",
                "/v",
                "ProxyServer",
            ])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let text = String::from_utf8_lossy(&output.stdout);
        for line in text.lines() {
            if !line.contains("ProxyServer") {
                continue;
            }
            let raw = line.split_whitespace().last()?.trim();
            if raw.is_empty() {
                return None;
            }
            let server = raw
                .split(';')
                .find_map(|part| part.strip_prefix("https="))
                .or_else(|| raw.split(';').find_map(|part| part.strip_prefix("http=")))
                .unwrap_or(raw);
            if server.is_empty() {
                return None;
            }
            return Some(if server.contains("://") {
                server.to_string()
            } else {
                format!("http://{server}")
            });
        }
    }

    #[cfg(target_os = "macos")]
    if let Some(proxy) = macos_system_proxy() {
        return Some(proxy);
    }

    None
}

/// Системный HTTP/HTTPS-прокси macOS из настроек сети (`scutil --proxy`).
#[cfg(target_os = "macos")]
fn macos_system_proxy() -> Option<String> {
    let output = Command::new("/usr/sbin/scutil")
        .arg("--proxy")
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut values = std::collections::HashMap::new();
    for line in text.lines() {
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        values.insert(key.trim().to_string(), value.trim().to_string());
    }
    let on = |key: &str| values.get(key).is_some_and(|value| value == "1");
    let (host_key, port_key) = if on("HTTPSEnable") && values.contains_key("HTTPSProxy") {
        ("HTTPSProxy", "HTTPSPort")
    } else if on("HTTPEnable") && values.contains_key("HTTPProxy") {
        ("HTTPProxy", "HTTPPort")
    } else {
        return None;
    };
    let host = values.get(host_key)?;
    if host.is_empty() {
        return None;
    }
    let port = values
        .get(port_key)
        .filter(|port| !port.is_empty())
        .map(|port| format!(":{port}"))
        .unwrap_or_default();
    Some(format!("http://{host}{port}"))
}

pub(crate) fn api_client() -> reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            let builder = reqwest::Client::builder()
                .user_agent(concat!("Epoch Launcher/", env!("CARGO_PKG_VERSION")))
                .timeout(Duration::from_secs(25));
            add_system_proxy(builder).build().unwrap_or_else(|_| reqwest::Client::new())
        })
        .clone()
}

#[tauri::command]
async fn epoch_login_poll(device_code: String) -> Result<Value, String> {
    let code = device_code.trim();
    if code.is_empty() || code.len() > 128 || !code.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("неверный код устройства".into());
    }
    let response = api_client()
        .get(api_url(&format!("/auth/launcher/poll?deviceCode={code}")))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("нет связи ({e})"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("http {}", status.as_u16()));
    }
    let mut value: Value = response
        .json()
        .await
        .map_err(|e| format!("сервер вернул не JSON ({e})"))?;
    if value.get("status").and_then(|v| v.as_str()) == Some("ok") {
        if let Some(token) = value.get("token").and_then(|v| v.as_str()) {
            if !token.is_empty() {
                secrets::set_many(vec![("epoch:token".to_string(), token.to_string())])?;
            }
        }
    }
    if let Some(object) = value.as_object_mut() {
        object.remove("token");
    }
    Ok(value)
}

#[tauri::command]
async fn epoch_api(
    path: String,
    method: String,
    body: Option<Value>,
    market: Option<String>,
    lang: Option<String>,
    tz: Option<String>,
) -> Result<Value, String> {
    let method = reqwest::Method::from_bytes(method.to_uppercase().as_bytes())
        .map_err(|_| "неверный HTTP-метод".to_string())?;
    let clean_path = path.trim();
    if !clean_path.starts_with('/') || clean_path.starts_with("//") || clean_path.contains('\\') {
        return Err("Некорректный путь API".into());
    }
    let mut request = api_client()
        .request(method, api_url(clean_path))
        .header("Accept", "application/json");

    if let Some(token) = secrets::get("epoch:token") {
        request = request.bearer_auth(token);
    }
    if let Some(market) = market.filter(|value| !value.is_empty()) {
        request = request.header("X-Market", market);
    }
    if let Some(lang) = lang.filter(|value| !value.is_empty()) {
        request = request.header("X-Lang", lang);
    }
    if let Some(tz) = tz.filter(|value| !value.is_empty()) {
        request = request.header("X-Tz", tz);
    }
    if let Some(body) = body {
        request = request.json(&body);
    }

    let response = request
        .send()
        .await
        .map_err(|e| format!("нет связи ({e})"))?;
    let status = response.status();
    if status.as_u16() == 401 {
        return Err("unauthorized".into());
    }
    if !status.is_success() {
        return Err(format!("http {}", status.as_u16()));
    }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Ok(Value::Null);
    }
    Ok(serde_json::from_slice(&bytes)
        .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).to_string())))
}

#[derive(Clone, serde::Serialize)]
struct CliAction {
    action: &'static str,
    build: Option<String>,
}

fn cli_action_from_args() -> Option<CliAction> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut action: Option<&'static str> = None;
    let mut build: Option<String> = None;
    for arg in &args {
        if arg == "--clean" || arg == "clean" {
            action = Some("clean");
        } else if arg == "--launch" || arg == "launch" {
            action = Some("launch");
        } else if let Some(value) = arg.strip_prefix("--build=") {
            if !value.trim().is_empty() {
                build = Some(value.trim().to_string());
            }
        }
    }
    let action = action?;
    if action == "launch" && build.is_none() {
        build = Some(pack::PACK_NAME.to_string());
    }
    Some(CliAction { action, build })
}

#[tauri::command]
fn take_cli_action() -> Option<CliAction> {
    static ONCE: OnceLock<Option<CliAction>> = OnceLock::new();
    ONCE.get_or_init(cli_action_from_args).clone()
}

#[tauri::command]
fn is_flatpak() -> bool {
    #[cfg(target_os = "linux")]
    {
        std::path::Path::new("/.flatpak-info").exists() || std::env::var_os("FLATPAK_ID").is_some()
    }
    #[cfg(not(target_os = "linux"))]
    {
        false
    }
}

#[tauri::command]
fn skin_diagnose(nick: String, _online: bool, _kind: String) -> Value {
    json!({
        "nick": nick,
        "verdict": "ok",
        "text": "Скин выдаётся аккаунтом при входе в игру",
        "fix": Value::Null,
        "server": Value::Null,
        "session": Value::Null,
        "owned": Value::Null,
        "builds": [],
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png"))?;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_icon(icon.clone());
            }
            // The webview plays the player's own tracks through the asset protocol.
            // Only the music folder is opened to it; secrets and the game folder stay out.
            let music_dir = data_dir().join("music");
            let _ = fs::create_dir_all(&music_dir);
            let _ = app.asset_protocol_scope().allow_directory(&music_dir, true);
            #[cfg(debug_assertions)]
            app_icon::apply_from_env(app.handle());

            let show = MenuItem::with_id(app, "show", "Открыть", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            let _ = TrayIconBuilder::with_id("epoch")
                .icon(icon)
                .tooltip("Epoch Launcher")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => reveal_main_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        reveal_main_window(tray.app_handle());
                    }
                })
                .build(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_version,
            core_version,
            page_boot_note,
            frontend_ready,
            session_status,
            ui_prefs,
            set_ui_pref,
            app_icon::set_app_icon,
            list_profiles,
            get_profile_groups,
            protected_builds,
            list_content,
            load_profile_settings,
            save_profile_settings,
            set_profile_ram,
            set_profile_gpu,
            gpu_switch_supported,
            set_profile_cds,
            set_profile_group,
            set_profile_icon,
            set_profile_java_major,
            set_profile_java_vendor,
            auto_tune_global,
            set_auto_tune_global,
            launch_hooks,
            set_launch_hooks,
            toggle_content,
            list_build_files,
            delete_build_file,
            share_log,
            reveal_build_file,
            list_screenshots,
            open_screenshots,
            list_logs,
            read_log,
            files::default_java,
            files::detect_java,
            files::java_majors,
            files::list_java_runtimes,
            files::set_default_java,
            files::pick_java_path,
            files::test_java,
            files::download_java_runtime,
            files::remove_java_runtime,
            fps_boost_state,
            gfx::gfx_preset_state,
            gfx::apply_gfx_preset,
            gfx::revert_gfx_preset,
            gfx::gfx_unchosen_builds,
            gfx::choose_gfx_preset,
            gfx::gpu_driver_issue,
            gfx::gfx_keep_current,
            active_installs,
            tray_available,
            device_specs,
            is_flatpak,
            skin_diagnose,
            take_cli_action,
            picture::copy_picture,
            picture::save_picture_as,
            disk_kind,
            take_webview_failure,
            read_crashes,
            clear_crashes,
            remember_install_id,
            minecraft_news,
            api_reachability,
            modpack_info,
            modpack_versions,
            list_backups,
            count_screenshots,
            free_disk_space,
            ram_check,
            seed_video_options,
            ui_sounds,
            download_ui_sounds,
            mc_textures,
            head_avatar,
            ui_text_keys,
            set_ui_texts,
            set_webview_low_memory,
            set_game_telemetry,
            music_tracks,
            open_music_folder,
            music_add,
            music_remove,
            epoch_logout,
            epoch_login_poll,
            cosmetics::cosmetics_asset,
            cosmetics::cosmetics_store_token,
            cosmetics::cosmetics_clear_token,
            ms_session_forget,
            ms_device_start,
            ms_device_poll,
            ms_session_commit,
            ms_session_refresh,
            ms_session_validate,
            ms_profile,
            ms_upload_skin,
            ms_reset_skin,
            ms_set_cape,
            discord_presence,
            discord_status,
            discord_reconnect,
            discord_clear,
            skins::list_textures,
            skins::save_texture,
            skins::delete_texture,
            skins::set_texture_slim,
            skins::pick_texture,
            skins::fetch_texture,
            skins::set_local_skin,
            skins::export_png,
            open_url,
            game_dir,
            files::set_game_dir,
            files::pick_game_dir,
            open_game_folder,
            files::cache_size,
            files::clear_cache,
            files::disk_usage,
            files::clean_old_logs,
            files::dedupe_scan,
            files::dedupe_run,
            files::dedupe_gc,
            files::backups_root_dir,
            files::pick_backups_root,
            files::reset_backups_root,
            files::open_profile_folder,
            running_games,
            raise_running,
            stop_game,
            cancel_launch,
            set_tray_last_build,
            hide_to_tray,
            show_from_tray,
            take_window_resume,
            main_window_visible,
            unload_main_window,
            set_restore_on_exit,
            launch_profile,
            launch_game,
            quick_play,
            pack_info,
            pack_status,
            pack_update,
            pack_verify,
            pack_reinstall,
            pack_pause,
            pack_delete_legacy,
            warm_launch,
            epoch_api
        ])
        .run(tauri::generate_context!())
        .expect("error while running Epoch Launcher");
}
