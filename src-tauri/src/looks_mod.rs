// Installs the Looks Mod jar (cosmetics renderer) into the managed pack's mods/ folder.
// Integrity: the jar is downloaded from our CDN and its sha256 is verified against the manifest.
// Manual fallback: a jar copied into mods/ by hand is left in place and older copies are still pruned.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

const MANIFEST_URL: &str = "https://cdn.cheesestd.xyz/looks-mod/manifest.json";
const DOWNLOAD_BASE: &str = "https://cdn.cheesestd.xyz/looks-mod/";
const PACK_LATEST_URL: &str = "https://cdn.cheesestd.xyz/packs/brasshorizon/latest.json";
const TARGET_MC: &str = "1.21.1";
const TARGET_LOADER: &str = "neoforge";
const FILE_PREFIX: &str = "looks-mod-neoforge-1.21.1-";
const MAX_JAR_BYTES: u64 = 64 * 1024 * 1024;

fn is_ours(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.ends_with(".jar") && n.starts_with(FILE_PREFIX)
}

fn sha256_file(path: &Path) -> Option<String> {
    let mut file = fs::File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buf).ok()?;
        if read == 0 {
            break;
        }
        hasher.update(&buf[..read]);
    }
    Some(hasher.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

fn valid_sha(value: &str) -> bool {
    value.len() == 64 && value.chars().all(|c| c.is_ascii_hexdigit())
}

fn safe_jar_name(name: &str) -> bool {
    is_ours(name) && !name.contains('/') && !name.contains('\\') && !name.contains("..")
}

async fn fetch_json(url: &str) -> Option<Value> {
    let response = crate::api_client()
        .get(url)
        .timeout(Duration::from_secs(12))
        .header("Accept", "application/json")
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    response.json().await.ok()
}

fn manifest_cache_path() -> PathBuf {
    crate::data_dir().join("looks-mod-manifest.json")
}

async fn manifest() -> Option<Value> {
    if let Some(value) = fetch_json(MANIFEST_URL).await {
        if let Some(dir) = manifest_cache_path().parent().map(|p| p.to_path_buf()) {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string_pretty(&value) {
            let _ = fs::write(manifest_cache_path(), text);
        }
        return Some(value);
    }
    let text = fs::read_to_string(manifest_cache_path()).ok()?;
    serde_json::from_str(&text).ok()
}

fn pick_variant<'a>(manifest: &'a Value) -> Option<&'a Value> {
    if let Some(variants) = manifest.get("variants").and_then(|v| v.as_array()) {
        return variants.iter().find(|v| {
            v.get("minecraft").and_then(|m| m.as_str()) == Some(TARGET_MC)
                && v.get("loader").and_then(|l| l.as_str()) == Some(TARGET_LOADER)
        });
    }
    Some(manifest)
}

fn variant_field<'a>(variant: &'a Value, key: &str) -> Option<&'a str> {
    variant.get(key).and_then(|v| v.as_str())
}

/// The managed pack must itself be on Minecraft 1.21.1 NeoForge: a Forge 1.20.1 pack cannot load this jar.
async fn pack_target() -> Option<(String, String)> {
    let latest = fetch_json(PACK_LATEST_URL).await?;
    Some((
        latest.get("minecraft").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        latest.get("loader").and_then(|v| v.as_str()).unwrap_or("").to_string(),
    ))
}

fn installed_ours(mods: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(mods) else {
        return vec![];
    };
    let mut out: Vec<String> = entries
        .flatten()
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| is_ours(n))
        .collect();
    out.sort();
    out
}

fn prune_others(mods: &Path, keep: &str) -> Vec<String> {
    let mut stuck = vec![];
    for name in installed_ours(mods) {
        if name == keep {
            continue;
        }
        if fs::remove_file(mods.join(&name)).is_err() {
            stuck.push(name);
        }
    }
    stuck
}

/// Best-effort install before launch. Never blocks the launch: errors are returned for logging/UI only.
pub async fn install(dir: &Path) -> Result<String, String> {
    let mods = dir.join("mods");
    fs::create_dir_all(&mods).map_err(|e| format!("looks-mod: cannot create mods dir: {e}"))?;

    match pack_target().await {
        Some((mc, loader)) if mc == TARGET_MC && loader == TARGET_LOADER => {}
        Some((mc, loader)) => {
            return Ok(format!("looks-mod: skipped, pack target is {mc}/{loader}, mod needs {TARGET_MC}/{TARGET_LOADER}"));
        }
        None => {
            // Offline or pack metadata unavailable: keep a manually copied jar, never delete anything.
            let existing = installed_ours(&mods);
            if existing.is_empty() {
                return Ok("looks-mod: pack target unknown and no local jar; skipping install".into());
            }
            return Ok(format!("looks-mod: pack target unknown; keeping manual jar {}", existing[0]));
        }
    }

    let Some(list) = manifest().await else {
        let existing = installed_ours(&mods);
        if existing.is_empty() {
            return Err("looks-mod: manifest is unavailable and no jar is installed".into());
        }
        let _ = prune_others(&mods, &existing[existing.len() - 1]);
        return Ok(format!("looks-mod: manifest unavailable, keeping {}", existing[existing.len() - 1]));
    };
    let Some(variant) = pick_variant(&list) else {
        return Err("looks-mod: manifest has no neoforge-1.21.1 variant".into());
    };
    let version = variant_field(variant, "version")
        .or_else(|| variant_field(&list, "version"))
        .unwrap_or("0.0.0");
    let jar = variant_field(variant, "jar").unwrap_or("");
    let sha = variant_field(variant, "sha256").unwrap_or("").to_ascii_lowercase();
    let url = variant_field(variant, "url").unwrap_or("");
    if !safe_jar_name(jar) || !valid_sha(&sha) {
        return Err("looks-mod: manifest has an invalid jar name or sha256".into());
    }
    let size = variant.get("size").and_then(|v| v.as_u64()).unwrap_or(0);

    let dest = mods.join(jar);
    if dest.is_file() && sha256_file(&dest).as_deref() == Some(sha.as_str()) {
        let stuck = prune_others(&mods, jar);
        return Ok(if stuck.is_empty() {
            format!("looks-mod: {jar} is up to date")
        } else {
            format!("looks-mod: {jar} is up to date, could not remove: {}", stuck.join(", "))
        });
    }

    let download_url = if url.is_empty() {
        format!("{DOWNLOAD_BASE}{jar}")
    } else if url.starts_with("https://cdn.cheesestd.xyz/looks-mod/") && !url.contains("..") {
        url.to_string()
    } else {
        return Err("looks-mod: manifest points outside our CDN folder".into());
    };

    let client = crate::api_client();
    let response = client
        .get(&download_url)
        .timeout(Duration::from_secs(45))
        .send()
        .await
        .map_err(|e| format!("looks-mod: download failed ({e})"))?;
    if !response.status().is_success() {
        return Err(format!("looks-mod: download http {}", response.status().as_u16()));
    }
    if response.content_length().unwrap_or(0) > MAX_JAR_BYTES {
        return Err("looks-mod: jar is too large".into());
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("looks-mod: download read failed ({e})"))?;
    if bytes.len() as u64 > MAX_JAR_BYTES || (size > 0 && bytes.len() as u64 != size) {
        return Err("looks-mod: jar size mismatch".into());
    }
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let got: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if got != sha {
        return Err("looks-mod: jar sha256 mismatch".into());
    }

    let tmp_dir = crate::data_dir().join("looks-mod");
    fs::create_dir_all(&tmp_dir).map_err(|e| format!("looks-mod: temp dir failed ({e})"))?;
    let tmp = tmp_dir.join(format!("{jar}.part"));
    fs::write(&tmp, &bytes).map_err(|e| format!("looks-mod: temp write failed ({e})"))?;
    // A manual copy with the same name may sit in mods/: replace it only after integrity passed.
    if dest.is_file() {
        let _ = fs::remove_file(&dest);
    }
    if fs::rename(&tmp, &dest).is_err() {
        fs::copy(&tmp, &dest).map_err(|e| format!("looks-mod: copy into mods failed ({e})"))?;
        let _ = fs::remove_file(&tmp);
    }
    let stuck = prune_others(&mods, jar);
    if stuck.is_empty() {
        Ok(format!("looks-mod: installed {jar} ({version})"))
    } else {
        Ok(format!("looks-mod: installed {jar}, could not remove: {}", stuck.join(", ")))
    }
}
