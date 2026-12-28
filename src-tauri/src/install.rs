use serde_json::Value;
use sha1::{Digest, Sha1};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

static CANCELLED: AtomicBool = AtomicBool::new(false);
pub const CANCEL_MESSAGE: &str = "Запуск отменён";

pub fn reset_cancel() {
    CANCELLED.store(false, Ordering::Relaxed);
}

pub fn cancel() {
    CANCELLED.store(true, Ordering::Relaxed);
}

pub fn is_cancelled() -> bool {
    CANCELLED.load(Ordering::Relaxed)
}

pub(crate) fn ensure_not_cancelled() -> Result<(), String> {
    if is_cancelled() {
        Err(CANCEL_MESSAGE.into())
    } else {
        Ok(())
    }
}

pub const MC_VERSION: &str = "1.21.1";
pub const NEOFORGE_VERSION: &str = "21.1.268";
pub const NEOFORGE_ID: &str = "neoforge-21.1.268";
pub const JAVA_MAJOR: u32 = 21;

const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const RESOURCES: &str = "https://resources.download.minecraft.net";
const NEOFORGE_INSTALLER: &str =
    "https://maven.neoforged.net/releases/net/neoforged/neoforge/21.1.268/neoforge-21.1.268-installer.jar";

const WORKERS: usize = 12;
const ATTEMPTS: u32 = 3;

pub fn say(app: Option<&AppHandle>, stage: &str, pct: u32, msg: &str) {
    let Some(app) = app else {
        println!("[{stage}] {pct}% {msg}");
        return;
    };
    let _ = app.emit(
        "launch-progress",
        serde_json::json!({ "stage": stage, "pct": pct, "msg": msg }),
    );
}

/// Прогресс сборки: `pct` — общая шкала запуска (88–99), `pack_pct` — честный
/// процент именно скачивания/проверки файлов сборки (0–100) для баннера.
pub fn say_pack(app: Option<&AppHandle>, pct: u32, msg: &str, pack_pct: u32) {
    let Some(app) = app else {
        println!("[pack] {pct}% ({pack_pct}%) {msg}");
        return;
    };
    let _ = app.emit(
        "launch-progress",
        serde_json::json!({ "stage": "pack", "pct": pct, "msg": msg, "packPct": pack_pct }),
    );
}

pub fn client() -> Result<reqwest::Client, String> {
    crate::add_system_proxy(
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(20))
            .timeout(Duration::from_secs(180))
            .user_agent(concat!("Epoch Launcher/", env!("CARGO_PKG_VERSION"))),
    )
    .build()
    .map_err(|e| format!("Не удалось создать HTTP-клиент: {e}"))
}

pub async fn http_json(client: &reqwest::Client, url: &str) -> Result<Value, String> {
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Не открывается {url}: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("{url}: HTTP {}", response.status()));
    }
    response
        .json::<Value>()
        .await
        .map_err(|e| format!("{url}: некорректный JSON ({e})"))
}

fn sha1_hex(bytes: &[u8]) -> String {
    let mut hash = Sha1::new();
    hash.update(bytes);
    hex::encode(hash.finalize())
}

fn ready(dest: &Path, size: Option<u64>, sha1: Option<&str>) -> bool {
    let Ok(meta) = fs::metadata(dest) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    if let Some(size) = size {
        if meta.len() != size {
            return false;
        }
    } else if meta.len() == 0 {
        return false;
    }
    if let Some(expected) = sha1 {
        return fs::read(dest)
            .map(|bytes| sha1_hex(&bytes) == expected)
            .unwrap_or(false);
    }
    true
}

fn part_path(dest: &Path) -> PathBuf {
    let name = dest
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| "download".to_string());
    dest.with_file_name(format!("{name}.part"))
}

/// Скачивает файл в .part, проверяет sha1 и только потом ставит на место.
pub async fn fetch(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    size: Option<u64>,
    sha1: Option<&str>,
) -> Result<(), String> {
    ensure_not_cancelled()?;
    if ready(dest, size, sha1) {
        return Ok(());
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Не создать {}: {e}", parent.display()))?;
    }
    let mut last = String::new();
    for attempt in 1..=ATTEMPTS {
        ensure_not_cancelled()?;
        match fetch_once(client, url, dest, sha1).await {
            Ok(()) => return Ok(()),
            Err(e) => {
                if is_cancelled() {
                    return Err(CANCEL_MESSAGE.into());
                }
                last = e;
                let _ = fs::remove_file(part_path(dest));
                tokio::time::sleep(Duration::from_millis(300 * u64::from(attempt))).await;
            }
        }
    }
    Err(format!("Не скачалось {url}: {last}"))
}

async fn fetch_once(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    sha1: Option<&str>,
) -> Result<(), String> {
    let response = client.get(url).send().await.map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }
    let bytes = response.bytes().await.map_err(|e| e.to_string())?;
    if let Some(expected) = sha1 {
        let got = sha1_hex(&bytes);
        if got != expected {
            return Err(format!("хэш не совпал: {got} вместо {expected}"));
        }
    }
    let part = part_path(dest);
    fs::write(&part, &bytes).map_err(|e| format!("Не записать {}: {e}", part.display()))?;
    fs::rename(&part, dest).map_err(|e| format!("Не переименовать {}: {e}", dest.display()))?;
    Ok(())
}

struct Task {
    url: String,
    dest: PathBuf,
    sha1: Option<String>,
    size: Option<u64>,
}

fn library_tasks(root: &Path, version: &Value) -> Vec<Task> {
    let mut out = vec![];
    let Some(libs) = version.get("libraries").and_then(|v| v.as_array()) else {
        return out;
    };
    for lib in libs {
        if !crate::rules_allow(lib) {
            continue;
        }
        let Some(artifact) = lib.get("downloads").and_then(|d| d.get("artifact")) else {
            continue;
        };
        let (Some(path), Some(url)) = (
            artifact.get("path").and_then(|v| v.as_str()),
            artifact.get("url").and_then(|v| v.as_str()),
        ) else {
            continue;
        };
        if url.is_empty() {
            continue;
        }
        out.push(Task {
            url: url.to_string(),
            dest: root
                .join("libraries")
                .join(path.replace('/', std::path::MAIN_SEPARATOR_STR)),
            sha1: artifact
                .get("sha1")
                .and_then(|v| v.as_str())
                .map(str::to_string),
            size: artifact.get("size").and_then(|v| v.as_u64()),
        });
    }
    out
}

async fn run_tasks(
    app: Option<&AppHandle>,
    client: &reqwest::Client,
    tasks: Vec<Task>,
    stage: &str,
    from: u32,
    to: u32,
    label: &str,
) -> Result<(), String> {
    let total = tasks.len();
    if total == 0 {
        return Ok(());
    }
    let done = Arc::new(AtomicUsize::new(0));
    let last = Arc::new(AtomicU64::new(0));
    let mut pending = vec![];
    for task in tasks {
        if ready(&task.dest, task.size, task.sha1.as_deref()) {
            done.fetch_add(1, Ordering::Relaxed);
            continue;
        }
        pending.push(task);
    }
    if pending.is_empty() {
        say(app, stage, to, label);
        return Ok(());
    }
    let queue = Arc::new(std::sync::Mutex::new(pending.into_iter()));
    let error: Arc<std::sync::Mutex<Option<String>>> = Arc::new(std::sync::Mutex::new(None));
    let mut workers = vec![];
    for _ in 0..WORKERS.min(total.max(1)) {
        let queue = queue.clone();
        let client = client.clone();
        let done = done.clone();
        let last = last.clone();
        let error = error.clone();
        let app = app.cloned();
        let stage = stage.to_string();
        let label = label.to_string();
        workers.push(tauri::async_runtime::spawn(async move {
            loop {
                if error.lock().map(|e| e.is_some()).unwrap_or(true) {
                    return;
                }
                if is_cancelled() {
                    if let Ok(mut slot) = error.lock() {
                        if slot.is_none() {
                            *slot = Some(CANCEL_MESSAGE.into());
                        }
                    }
                    return;
                }
                let task = queue.lock().ok().and_then(|mut q| q.next());
                let Some(task) = task else {
                    return;
                };
                let outcome = fetch(&client, &task.url, &task.dest, task.size, task.sha1.as_deref()).await;
                match outcome {
                    Ok(()) => {
                        let count = done.fetch_add(1, Ordering::Relaxed) + 1;
                        let at = count as u64;
                        if at % 8 == 0 || count == total {
                            let pct = from + ((to - from) as f64 * count as f64 / total as f64) as u32;
                            let _ = last.swap(at, Ordering::Relaxed);
                            say(app.as_ref(), &stage, pct.min(to), &label);
                        }
                    }
                    Err(e) => {
                        if let Ok(mut slot) = error.lock() {
                            if slot.is_none() {
                                *slot = Some(e);
                            }
                        }
                        return;
                    }
                }
            }
        }));
    }
    for worker in workers {
        let _ = worker.await;
    }
    if let Some(e) = error.lock().ok().and_then(|e| e.clone()) {
        return Err(e);
    }
    Ok(())
}

async fn ensure_java(app: Option<&AppHandle>) -> Result<PathBuf, String> {
    ensure_not_cancelled()?;
    if let Some(found) = crate::files::managed_java(JAVA_MAJOR) {
        return Ok(found);
    }
    if let Some(found) = crate::files::system_java(JAVA_MAJOR) {
        say(app, "java", 4, "Используем установленную Java 21…");
        ensure_not_cancelled()?;
        return Ok(found);
    }
    say(app, "java", 4, "Скачиваем Java 21…");
    crate::files::download_java_runtime(JAVA_MAJOR).await?;
    ensure_not_cancelled()?;
    crate::files::managed_java(JAVA_MAJOR)
        .filter(|java| java.is_file())
        .ok_or_else(|| "Java скачалась, но файл не найден".to_string())
}

async fn version_json(
    app: Option<&AppHandle>,
    client: &reqwest::Client,
    root: &Path,
) -> Result<Value, String> {
    let dir = root.join("versions").join(MC_VERSION);
    let json_path = dir.join(format!("{MC_VERSION}.json"));
    if !json_path.is_file() {
        say(app, "files", 6, "Смотрим версию Minecraft…");
        let manifest = http_json(client, MANIFEST_URL).await?;
        let url = manifest
            .get("versions")
            .and_then(|v| v.as_array())
            .and_then(|list| {
                list.iter()
                    .find(|v| v.get("id").and_then(|i| i.as_str()) == Some(MC_VERSION))
            })
            .and_then(|v| v.get("url"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| format!("В манифесте Mojang нет версии {MC_VERSION}"))?;
        let body = client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("Не открывается {url}: {e}"))?
            .text()
            .await
            .map_err(|e| e.to_string())?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        fs::write(&json_path, body).map_err(|e| e.to_string())?;
    }
    let text = fs::read_to_string(&json_path).map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| format!("Некорректный {MC_VERSION}.json: {e}"))
}

async fn ensure_vanilla(app: Option<&AppHandle>, client: &reqwest::Client, root: &Path) -> Result<(), String> {
    ensure_not_cancelled()?;
    let dir = root.join("versions").join(MC_VERSION);
    say(app, "files", 6, "Проверяем Minecraft 1.21.1…");
    let version = version_json(app, client, root).await?;

    if let Some(client_file) = version.get("downloads").and_then(|d| d.get("client")) {
        if let Some(url) = client_file.get("url").and_then(|v| v.as_str()) {
            let jar = dir.join(format!("{MC_VERSION}.jar"));
            fetch(
                client,
                url,
                &jar,
                client_file.get("size").and_then(|v| v.as_u64()),
                client_file.get("sha1").and_then(|v| v.as_str()),
            )
            .await?;
        }
    }

    ensure_not_cancelled()?;
    let tasks = library_tasks(root, &version);
    run_tasks(app, client, tasks, "files", 10, 45, "Библиотеки Minecraft…").await?;
    ensure_not_cancelled()?;

    say(app, "assets", 46, "Проверяем ассеты…");
    let index_meta = version.get("assetIndex").cloned().unwrap_or(Value::Null);
    let index_id = index_meta
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if index_id.is_empty() {
        return Err("В профиле версии нет assetIndex".into());
    }
    let index_path = root
        .join("assets")
        .join("indexes")
        .join(format!("{index_id}.json"));
    if !index_path.is_file() {
        let url = index_meta
            .get("url")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "В assetIndex нет url".to_string())?;
        fetch(
            client,
            url,
            &index_path,
            index_meta.get("size").and_then(|v| v.as_u64()),
            index_meta.get("sha1").and_then(|v| v.as_str()),
        )
        .await?;
    }
    let index_text = fs::read_to_string(&index_path).map_err(|e| e.to_string())?;
    let index: Value = serde_json::from_str(&index_text)
        .map_err(|e| format!("Некорректный asset index {index_id}: {e}"))?;
    let mut seen = HashSet::new();
    let mut tasks = vec![];
    if let Some(objects) = index.get("objects").and_then(|v| v.as_object()) {
        for object in objects.values() {
            let (Some(hash), Some(size)) = (
                object.get("hash").and_then(|v| v.as_str()),
                object.get("size").and_then(|v| v.as_u64()),
            ) else {
                continue;
            };
            if !seen.insert(hash.to_string()) {
                continue;
            }
            let head = &hash[0..2];
            tasks.push(Task {
                url: format!("{RESOURCES}/{head}/{hash}"),
                dest: root.join("assets").join("objects").join(head).join(hash),
                sha1: Some(hash.to_string()),
                size: Some(size),
            });
        }
    }
    run_tasks(app, client, tasks, "assets", 46, 78, "Ассеты Minecraft…").await?;
    Ok(())
}

fn extract_modern_natives(root: &Path, version: &Value, out: &Path) -> Result<(), String> {
    let Some(libs) = version.get("libraries").and_then(|v| v.as_array()) else {
        return Ok(());
    };
    for lib in libs {
        if !crate::rules_allow(lib) {
            continue;
        }
        let name = lib.get("name").and_then(|v| v.as_str()).unwrap_or("");
        if !crate::has_native_classifier(name) {
            continue;
        }
        if let Some(path) = crate::artifact_path(lib) {
            crate::extract_natives(root, &path, out)?;
        }
    }
    Ok(())
}

fn has_patched_client(root: &Path) -> bool {
    let base = root.join("libraries").join("net").join("minecraft").join("client");
    let Ok(dirs) = fs::read_dir(&base) else {
        return false;
    };
    for dir in dirs.flatten() {
        let Ok(files) = fs::read_dir(dir.path()) else {
            continue;
        };
        for file in files.flatten() {
            if file
                .file_name()
                .to_string_lossy()
                .ends_with("-srg.jar")
            {
                return true;
            }
        }
    }
    false
}

fn neoforge_installed(root: &Path) -> bool {
    let dir = root.join("versions").join(NEOFORGE_ID);
    let json_path = dir.join(format!("{NEOFORGE_ID}.json"));
    let Ok(text) = fs::read_to_string(&json_path) else {
        return false;
    };
    let Ok(json) = serde_json::from_str::<Value>(&text) else {
        return false;
    };
    let Some(libs) = json.get("libraries").and_then(|v| v.as_array()) else {
        return false;
    };
    let mut checked = 0;
    for lib in libs {
        if !crate::rules_allow(lib) {
            continue;
        }
        let Some(rel) = crate::artifact_path(lib) else {
            continue;
        };
        let path = root
            .join("libraries")
            .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
        if !path.is_file() {
            return false;
        }
        checked += 1;
    }
    if checked == 0 {
        return false;
    }
    let maven = root
        .join("libraries")
        .join("net")
        .join("neoforged")
        .join("neoforge")
        .join(NEOFORGE_VERSION);
    for name in [
        format!("neoforge-{NEOFORGE_VERSION}-client.jar"),
        format!("neoforge-{NEOFORGE_VERSION}-universal.jar"),
    ] {
        if !maven.join(name).is_file() {
            return false;
        }
    }
    has_patched_client(root)
}

async fn ensure_neoforge(
    app: Option<&AppHandle>,
    client: &reqwest::Client,
    root: &Path,
    java: &Path,
) -> Result<(), String> {
    ensure_not_cancelled()?;
    if neoforge_installed(root) {
        return Ok(());
    }
    say(app, "files", 80, "Скачиваем установщик NeoForge…");
    let installer = crate::data_dir()
        .join("tmp")
        .join(format!("neoforge-{NEOFORGE_VERSION}-installer.jar"));
    fetch(client, NEOFORGE_INSTALLER, &installer, None, None).await?;
    ensure_not_cancelled()?;

    let profiles = root.join("launcher_profiles.json");
    if !profiles.is_file() {
        fs::create_dir_all(root).map_err(|e| e.to_string())?;
        let body = r#"{"profiles":{},"settings":{},"version":3}"#;
        let _ = fs::write(&profiles, body);
    }

    say(app, "files", 82, "Устанавливаем NeoForge 21.1.268…");
    let java = java.to_path_buf();
    let target = root.to_path_buf();
    let output = tauri::async_runtime::spawn_blocking(move || {
        crate::hidden_command(&java)
            .arg("-jar")
            .arg(&installer)
            .arg("--installClient")
            .arg(&target)
            .current_dir(&target)
            .stdin(Stdio::null())
            .output()
    })
    .await
    .map_err(|e| format!("Установщик NeoForge не запустился: {e}"))?
    .map_err(|e| format!("Установщик NeoForge не запустился: {e}"))?;
    ensure_not_cancelled()?;

    if !output.status.success() || !neoforge_installed(root) {
        let tail: String = String::from_utf8_lossy(&output.stdout)
            .lines()
            .chain(String::from_utf8_lossy(&output.stderr).lines())
            .rev()
            .take(8)
            .collect::<Vec<_>>()
            .join("\n");
        return Err(format!(
            "NeoForge не установился (код {}).\n{tail}",
            output.status.code().unwrap_or(-1)
        ));
    }
    Ok(())
}

/// Ставит всё, что нужно для запуска пака: Java 21, ваниль 1.21.1 и NeoForge.
pub async fn ensure(app: Option<&AppHandle>, root: &Path) -> Result<PathBuf, String> {
    ensure_not_cancelled()?;
    fs::create_dir_all(root).map_err(|e| format!("Не создать {}: {e}", root.display()))?;
    let java = ensure_java(app).await?;
    let client = client()?;
    ensure_vanilla(app, &client, root).await?;
    ensure_not_cancelled()?;
    ensure_neoforge(app, &client, root, &java).await?;
    ensure_not_cancelled()?;
    say(app, "pack", 88, "Проверяем сборку…");

    let merged = crate::merged_version(root, NEOFORGE_ID, 0)?;
    let natives = root.join("versions").join(NEOFORGE_ID).join("natives");
    let have_natives = natives
        .read_dir()
        .map(|mut dir| dir.next().is_some())
        .unwrap_or(false);
    if !have_natives {
        extract_modern_natives(root, &merged, &natives)?;
    }

    let own_jar = root
        .join("versions")
        .join(NEOFORGE_ID)
        .join(format!("{NEOFORGE_ID}.jar"));
    if !own_jar.is_file() {
        let vanilla = root
            .join("versions")
            .join(MC_VERSION)
            .join(format!("{MC_VERSION}.jar"));
        if vanilla.is_file() {
            fs::copy(&vanilla, &own_jar)
                .map_err(|e| format!("Не скопировать client.jar для NeoForge: {e}"))?;
        }
    }
    Ok(java)
}
