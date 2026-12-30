use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::pack;

pub const PRESETS: [&str; 5] = ["potato", "low", "standard", "high", "epic"];
const CHOICES: [&str; 7] = ["auto", "none", "potato", "low", "standard", "high", "epic"];

fn is_preset(value: &str) -> bool {
    PRESETS.contains(&value)
}

fn is_choice(value: &str) -> bool {
    CHOICES.contains(&value)
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn safe_profile(name: &str) -> String {
    name.chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect()
}

fn gfx_root() -> PathBuf {
    crate::data_dir().join("gfx")
}

fn state_path(profile: &str) -> PathBuf {
    gfx_root().join(safe_profile(profile)).join("state.json")
}

fn backup_root(profile: &str) -> PathBuf {
    gfx_root().join(safe_profile(profile)).join("backup")
}

pub(crate) fn profile_dir(profile: &str) -> PathBuf {
    let root = crate::game_root();
    if pack::is_managed(profile) {
        pack::game_dir(&root)
    } else {
        root
    }
}

fn applicable(profile: &str) -> bool {
    if profile.trim().is_empty() {
        return false;
    }
    if pack::is_managed(profile) {
        return true;
    }
    crate::installed_versions(&crate::game_root()).any(|id| id == profile)
}

fn mods_present(profile: &str) -> bool {
    let dir = profile_dir(profile).join("mods");
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().any(|entry| {
        entry
            .file_name()
            .to_string_lossy()
            .to_lowercase()
            .ends_with(".jar")
    })
}

fn shaders_ok(profile: &str) -> bool {
    let dir = profile_dir(profile).join("mods");
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().any(|entry| {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        name.ends_with(".jar") && (name.contains("iris") || name.contains("oculus"))
    })
}

fn has_existing_settings(profile: &str) -> bool {
    let dir = profile_dir(profile);
    if dir.join("options.txt").is_file() {
        return true;
    }
    pack::is_managed(profile) && dir.join(".epoch-pack.json").is_file()
}

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(default)]
struct State {
    want: Option<String>,
    source: Option<String>,
    preset: Option<String>,
    battery: bool,
    auto: bool,
    custom: bool,
    fresh: bool,
    video: Vec<(String, String)>,
    backups: BTreeMap<String, bool>,
    orig_ram: Option<u32>,
    orig_ram_set: bool,
    applied_at: u64,
}

fn load_state(profile: &str) -> (State, bool) {
    let path = state_path(profile);
    if let Ok(text) = fs::read_to_string(&path) {
        if let Ok(mut state) = serde_json::from_str::<State>(&text) {
            state.want = state.want.filter(|v| is_choice(v));
            state.preset = state.preset.filter(|v| is_preset(v));
            return (state, true);
        }
    }
    let legacy = applicable(profile) && has_existing_settings(profile);
    (
        State {
            fresh: !legacy,
            custom: legacy,
            ..State::default()
        },
        false,
    )
}

fn save_state(profile: &str, state: &State) -> Result<(), String> {
    let path = state_path(profile);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("{e}"))?;
    }
    let text = serde_json::to_string_pretty(state).map_err(|e| format!("{e}"))?;
    write_atomic(&path, text.as_bytes())
}

fn state_value(profile: &str, state: &State) -> Value {
    let can_revert = !state.backups.is_empty() || state.orig_ram_set;
    json!({
        "preset": state.preset,
        "source": state.source,
        "want": state.want,
        "canRevert": can_revert,
        "applicable": applicable(profile),
        "fresh": state.fresh,
        "mods": mods_present(profile),
        "shadersOk": shaders_ok(profile),
        "lastFps": Value::Null,
        "beforeFps": Value::Null,
        "skipped": [],
        "driver": Value::Null,
        "battery": state.battery,
        "auto": state.auto,
        "custom": state.custom,
    })
}

#[tauri::command]
pub fn gfx_preset_state(profile: String) -> Value {
    let (state, _) = load_state(&profile);
    state_value(&profile, &state)
}

#[tauri::command]
pub fn gfx_unchosen_builds() -> Vec<String> {
    let mut out = Vec::new();
    for name in profile_names() {
        if !applicable(&name) {
            continue;
        }
        let (state, _) = load_state(&name);
        if state.fresh {
            continue;
        }
        if state.want.is_none() && state.source.as_deref() != Some("global") {
            out.push(name);
        }
    }
    out
}

#[tauri::command]
pub fn choose_gfx_preset(profile: String, preset: Option<String>) -> Result<Value, String> {
    if let Some(ref value) = preset {
        if !is_choice(value) {
            return Err("Неизвестный пресет графики".into());
        }
    }
    if !applicable(&profile) {
        return Ok(state_value(&profile, &load_state(&profile).0));
    }
    let (mut state, _) = load_state(&profile);
    match preset.as_deref() {
        None => {
            state.want = None;
            state.source = Some("global".into());
            state.custom = false;
            state.fresh = false;
        }
        Some("none") => {
            restore_profile_files(&profile, &mut state)?;
            restore_original_ram(&profile, &mut state)?;
            clear_backup_files(&profile, &mut state);
            state.want = Some("none".into());
            state.source = None;
            state.preset = None;
            state.custom = true;
            state.fresh = false;
            state.auto = false;
            state.battery = false;
            state.video.clear();
        }
        Some(choice) => {
            state.want = Some(choice.to_string());
            state.custom = false;
            state.fresh = false;
        }
    }
    save_state(&profile, &state)?;
    Ok(state_value(&profile, &state))
}

#[tauri::command]
pub fn gfx_keep_current() -> bool {
    let mut ok = true;
    for name in profile_names() {
        if !applicable(&name) {
            continue;
        }
        let (mut state, existed) = load_state(&name);
        if !existed {
            state.want = None;
            state.source = None;
            state.custom = true;
            state.fresh = false;
            if let Err(err) = save_state(&name, &state) {
                eprintln!("[gfx] keep current for {name}: {err}");
                ok = false;
            }
        }
    }
    ok
}

#[tauri::command]
pub fn gpu_driver_issue() -> Option<Value> {
    None
}

#[tauri::command]
pub fn apply_gfx_preset(
    profile: String,
    preset: String,
    video: Option<Vec<(String, String)>>,
    source: String,
    battery: bool,
    auto: bool,
) -> Result<Value, String> {
    if !is_preset(&preset) {
        return Err("Неизвестный пресет графики".into());
    }
    if !applicable(&profile) {
        return Ok(state_value(&profile, &load_state(&profile).0));
    }
    let dir = profile_dir(&profile);
    fs::create_dir_all(&dir).map_err(|e| format!("{e}"))?;
    let (mut state, _) = load_state(&profile);
    let rows = match video {
        Some(list) if !list.is_empty() => list,
        _ => default_video_rows(&preset),
    };
    let rows = sanitize_video_rows(&rows);
    let root = backup_root(&profile);
    apply_profile_files(&dir, &preset, &rows, &mut state, &root, false)?;

    let total_mb = crate::total_ram_mb();
    let ram_mb = recommended_ram_mb(&profile, &preset, total_mb);
    if ram_mb > 0 {
        if !state.orig_ram_set {
            let settings = crate::read_profile_settings(&profile);
            state.orig_ram = settings
                .get("ramMb")
                .and_then(Value::as_u64)
                .map(|v| v as u32);
            state.orig_ram_set = true;
        }
        let mut settings = crate::read_profile_settings(&profile);
        if let Some(obj) = settings.as_object_mut() {
            obj.insert("ramMb".into(), json!(ram_mb));
        }
        crate::write_profile_settings(&profile, &settings)?;
    }

    state.preset = Some(preset.clone());
    state.source = Some(source.clone());
    if source == "own" && state.want.is_none() {
        state.want = Some(preset.clone());
    }
    state.battery = battery;
    state.auto = auto;
    state.custom = false;
    state.fresh = false;
    state.video = rows;
    state.applied_at = now_secs();
    save_state(&profile, &state)?;
    Ok(state_value(&profile, &state))
}

#[tauri::command]
pub fn revert_gfx_preset(profile: String) -> Result<Value, String> {
    let (mut state, _) = load_state(&profile);
    restore_profile_files(&profile, &mut state)?;
    restore_original_ram(&profile, &mut state)?;
    clear_backup_files(&profile, &mut state);
    state.want = None;
    state.source = None;
    state.preset = None;
    state.battery = false;
    state.auto = false;
    state.custom = true;
    state.fresh = false;
    state.video.clear();
    if applicable(&profile) {
        save_state(&profile, &state)?;
    }
    Ok(state_value(&profile, &state))
}

/// Re-applies a saved preset after pack sync/reinstall replaced config files.
pub(crate) fn reapply_after_sync(profile: &str) -> Result<(), String> {
    let (mut state, existed) = load_state(profile);
    if !existed || state.custom || state.preset.is_none() {
        return Ok(());
    }
    if state.want.as_deref() == Some("none") {
        return Ok(());
    }
    let Some(preset) = state.preset.clone() else {
        return Ok(());
    };
    let rows = if state.video.is_empty() {
        default_video_rows(&preset)
    } else {
        state.video.clone()
    };
    let rows = sanitize_video_rows(&rows);
    state.video = rows.clone();
    let root = backup_root(profile);
    let dir = profile_dir(profile);
    apply_profile_files(&dir, &preset, &rows, &mut state, &root, true)?;
    save_state(profile, &state)
}

pub(crate) fn seed_video(profile: &str, video: Option<Vec<(String, String)>>) -> Result<bool, String> {
    let Some(rows) = video
        .map(|rows| sanitize_video_rows(&rows))
        .filter(|rows| !rows.is_empty())
    else {
        return Ok(false);
    };
    if !applicable(profile) {
        return Ok(false);
    }
    let dir = profile_dir(profile);
    fs::create_dir_all(&dir).map_err(|e| format!("{e}"))?;
    let path = dir.join("options.txt");
    let original = fs::read_to_string(&path).unwrap_or_default();
    let updated = patch_options(&original, &rows);
    if path.is_file() && updated == original {
        return Ok(false);
    }
    write_atomic(&path, updated.as_bytes())?;
    Ok(true)
}

fn profile_names() -> Vec<String> {
    vec![pack::PACK_NAME.to_string()]
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("{e}"))?;
    }
    let tmp = path.with_extension(format!(
        "{}tmp",
        path.extension()
            .map(|e| format!("{}.", e.to_string_lossy()))
            .unwrap_or_default()
    ));
    fs::write(&tmp, bytes).map_err(|e| format!("{e}"))?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path).map_err(|e| format!("{e}"))
}

fn ensure_backup(
    dir: &Path,
    rel: &str,
    state: &mut State,
    root: &Path,
) -> Result<(), String> {
    if state.backups.contains_key(rel) {
        return Ok(());
    }
    let source = dir.join(rel);
    if source.is_file() {
        let dest = root.join(rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("{e}"))?;
        }
        fs::copy(&source, &dest).map_err(|e| format!("{e}"))?;
        state.backups.insert(rel.to_string(), true);
    } else {
        state.backups.insert(rel.to_string(), false);
    }
    Ok(())
}

const PRESET_OPTION_KEYS: &[&str] = &[
    "graphicsMode",
    "fancyGraphics",
    "graphicsPreset",
    "renderDistance",
    "simulationDistance",
    "entityDistanceScaling",
    "entityShadows",
    "particles",
    "ao",
    "mipmapLevels",
    "biomeBlendRadius",
    "renderClouds",
    "cloudRange",
    "cutoutLeaves",
    "weatherRadius",
    "improvedTransparency",
    "textureFiltering",
    "enableVsync",
    "maxFps",
    "prioritizeChunkUpdates",
];

fn sanitize_video_rows(rows: &[(String, String)]) -> Vec<(String, String)> {
    rows.iter()
        .filter(|(key, _)| PRESET_OPTION_KEYS.contains(&key.as_str()))
        .cloned()
        .collect()
}

fn managed_keys_from_rows(rows: &[(String, String)]) -> Vec<String> {
    let mut out = Vec::new();
    for (key, _) in rows {
        if PRESET_OPTION_KEYS.contains(&key.as_str()) && !out.contains(key) {
            out.push(key.clone());
        }
    }
    out
}

fn is_legacy_interface_config(rel: &str) -> bool {
    let lower = rel.to_lowercase();
    let name = lower.rsplit('/').next().unwrap_or("");
    (name == "options.txt" && lower.contains("fancymenu"))
        || name == "sodiumextras-client.toml"
        || name == "embeddiumextras-client.toml"
}

fn is_managed_option_line<'a>(line: &str, managed: &'a [String]) -> Option<&'a str> {
    let (key, _) = line.split_once(':')?;
    managed.iter().find(|name| name.as_str() == key).map(String::as_str)
}

fn strip_managed_options(current: &str, managed: &[String]) -> String {
    let (lines, eol) = lines_of(current);
    let kept: Vec<String> = lines
        .into_iter()
        .filter(|line| is_managed_option_line(line, managed).is_none())
        .collect();
    join_lines(&kept, eol)
}

/// Restores the pre-preset values only for keys the preset owns, keeping every
/// other option (interface scale, chat, keybinds, language, ...) from the
/// current file. A pack update or re-apply must never wipe settings the player
/// changed after choosing a preset.
fn merge_restored_managed_options(current: &str, restored: &str, managed: &[String]) -> String {
    let (current_lines, eol) = lines_of(current);
    let (restored_lines, _) = lines_of(restored);
    let mut out: Vec<String> = current_lines
        .into_iter()
        .filter(|line| is_managed_option_line(line, managed).is_none())
        .collect();
    for line in restored_lines {
        if is_managed_option_line(&line, managed).is_some() {
            out.push(line);
        }
    }
    join_lines(&out, eol)
}

fn restore_baseline(
    dir: &Path,
    state: &mut State,
    root: &Path,
    refresh_missing: bool,
    managed_options: &[String],
) -> Result<(), String> {
    let legacy: Vec<String> = state
        .backups
        .keys()
        .filter(|rel| is_legacy_interface_config(rel))
        .cloned()
        .collect();
    for rel in legacy {
        state.backups.remove(&rel);
    }
    let entries: Vec<(String, bool)> = state.backups.iter().map(|(k, v)| (k.clone(), *v)).collect();
    for (rel, existed) in entries {
        let target = dir.join(&rel);
        let saved = root.join(&rel);
        let mut existed = existed;
        if !existed && refresh_missing && target.is_file() {
            if let Some(parent) = saved.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("{e}"))?;
            }
            fs::copy(&target, &saved).map_err(|e| format!("{e}"))?;
            state.backups.insert(rel.clone(), true);
            existed = true;
        }
        if rel == "options.txt" {
            if existed && saved.is_file() {
                if let Some(parent) = target.parent() {
                    fs::create_dir_all(parent).map_err(|e| format!("{e}"))?;
                }
                if target.is_file() {
                    let current = fs::read_to_string(&target).map_err(|e| format!("{e}"))?;
                    let restored = fs::read_to_string(&saved).map_err(|e| format!("{e}"))?;
                    let merged = merge_restored_managed_options(&current, &restored, managed_options);
                    write_atomic(&target, merged.as_bytes())?;
                } else {
                    fs::copy(&saved, &target).map_err(|e| format!("{e}"))?;
                }
            } else if !existed && target.is_file() {
                let current = fs::read_to_string(&target).map_err(|e| format!("{e}"))?;
                let stripped = strip_managed_options(&current, managed_options);
                if stripped.trim().is_empty() {
                    let _ = fs::remove_file(&target);
                } else if stripped != current {
                    write_atomic(&target, stripped.as_bytes())?;
                }
            }
            continue;
        }
        if existed {
            if saved.is_file() {
                if let Some(parent) = target.parent() {
                    fs::create_dir_all(parent).map_err(|e| format!("{e}"))?;
                }
                fs::copy(&saved, &target).map_err(|e| format!("{e}"))?;
            }
        } else if target.is_file() {
            let _ = fs::remove_file(&target);
        }
    }
    Ok(())
}

fn restore_profile_files(profile: &str, state: &mut State) -> Result<(), String> {
    let dir = profile_dir(profile);
    let root = backup_root(profile);
    let fallback = state
        .preset
        .as_deref()
        .map(default_video_rows)
        .unwrap_or_default();
    let rows = if state.video.is_empty() {
        fallback.as_slice()
    } else {
        state.video.as_slice()
    };
    let managed = managed_keys_from_rows(rows);
    restore_baseline(&dir, state, &root, false, &managed)
}

fn clear_backup_files(profile: &str, state: &mut State) {
    state.backups.clear();
    let root = backup_root(profile);
    let _ = fs::remove_dir_all(root);
}

fn restore_original_ram(profile: &str, state: &mut State) -> Result<(), String> {
    if !state.orig_ram_set {
        return Ok(());
    }
    let mut settings = crate::read_profile_settings(profile);
    if let Some(obj) = settings.as_object_mut() {
        match state.orig_ram {
            Some(value) => {
                obj.insert("ramMb".into(), json!(value));
            }
            None => {
                obj.remove("ramMb");
            }
        }
    }
    crate::write_profile_settings(profile, &settings)?;
    state.orig_ram_set = false;
    state.orig_ram = None;
    Ok(())
}

fn modify_file<F>(
    dir: &Path,
    rel: &str,
    state: &mut State,
    root: &Path,
    edit: F,
) -> Result<(), String>
where
    F: FnOnce(&str) -> String,
{
    let path = dir.join(rel);
    if !path.is_file() {
        return Ok(());
    }
    let original = fs::read_to_string(&path).map_err(|e| format!("{e}"))?;
    let updated = edit(&original);
    if updated == original {
        return Ok(());
    }
    ensure_backup(dir, rel, state, root)?;
    write_atomic(&path, updated.as_bytes())
}

fn apply_profile_files(
    dir: &Path,
    preset: &str,
    rows: &[(String, String)],
    state: &mut State,
    root: &Path,
    refresh_missing: bool,
) -> Result<(), String> {
    let rows = sanitize_video_rows(rows);
    let rows = rows.as_slice();
    let mut managed = managed_keys_from_rows(&state.video);
    for key in managed_keys_from_rows(rows) {
        if !managed.contains(&key) {
            managed.push(key);
        }
    }
    restore_baseline(dir, state, root, refresh_missing, &managed)?;

    let options_path = dir.join("options.txt");
    if options_path.is_file() {
        modify_file(&dir, "options.txt", state, root, |text| patch_options(text, rows))?;
    } else {
        ensure_backup(&dir, "options.txt", state, root)?;
        write_atomic(&options_path, patch_options("", rows).as_bytes())?;
    }

    patch_mod_configs(&dir, preset, state, root)?;
    Ok(())
}

fn shaderpack_ready(dir: &Path) -> bool {
    let Ok(text) = fs::read_to_string(dir.join("config/iris.properties")) else {
        return false;
    };
    let pack = text
        .lines()
        .filter(|line| !line.trim_start().starts_with('#'))
        .find_map(|line| line.split_once('=').or_else(|| line.split_once(':')))
        .filter(|(key, _)| key.trim() == "shaderPack")
        .map(|(_, value)| value.trim().to_string());
    let Some(pack) = pack.filter(|value| !value.is_empty()) else {
        return false;
    };
    let dir = dir.join("shaderpacks");
    dir.join(&pack).exists() || dir.join(pack.trim_end_matches(".zip")).exists()
}

fn collect_config_files(dir: &Path) -> Vec<String> {
    fn walk(base: &Path, current: &Path, depth: usize, out: &mut Vec<String>) {
        if depth > 4 {
            return;
        }
        let Ok(entries) = fs::read_dir(current) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            if kind.is_dir() {
                walk(base, &path, depth + 1, out);
            } else if kind.is_file() {
                if let Ok(rel) = path.strip_prefix(base) {
                    out.push(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
    let mut out = Vec::new();
    walk(dir, &dir.join("config"), 0, &mut out);
    out.sort();
    out
}

fn patch_toml_any(original: &str, updates: &[(&str, &str)]) -> String {
    let (mut lines, eol) = lines_of(original);
    let mut done = vec![false; updates.len()];
    for line in &mut lines {
        let owned = line.clone();
        let trimmed = owned.trim_start();
        if trimmed.starts_with('#') {
            continue;
        }
        let Some(eq) = trimmed.find('=') else {
            continue;
        };
        let key = trimmed[..eq].trim();
        if let Some(index) = updates.iter().position(|(name, _)| *name == key) {
            if !done[index] {
                let indent = &owned[..owned.len() - trimmed.len()];
                *line = format!("{indent}{key} = {}", updates[index].1);
                done[index] = true;
            }
        }
    }
    if done.iter().any(|v| *v) {
        join_lines(&lines, eol)
    } else {
        original.to_string()
    }
}

fn patch_mod_configs(
    dir: &Path,
    preset: &str,
    state: &mut State,
    root: &Path,
) -> Result<(), String> {
    let low = preset == "low";
    let potato = preset == "potato";
    let weak = low || potato;
    let files = collect_config_files(dir);

    for rel in files {
        let lower = rel.to_lowercase();
        let name = lower.rsplit('/').next().unwrap_or("").to_string();

        if name == "iris.properties" || name == "oculus.properties" {
            let shaders = preset == "epic" && shaderpack_ready(dir);
            modify_file(dir, &rel, state, root, |text| {
                patch_properties(
                    text,
                    &[("enableShaders", if shaders { "true" } else { "false" })],
                )
            })?;
            continue;
        }
        if !weak {
            continue;
        }

        if name.ends_with(".json") && name.contains("sodium-extra-options") {
            modify_file(dir, &rel, state, root, |text| {
                patch_json_text(text, |value| {
                    if let Some(particle) = value
                        .get_mut("particle_settings")
                        .and_then(Value::as_object_mut)
                    {
                        if potato && particle.contains_key("particles") {
                            particle.insert("particles".into(), json!(false));
                        }
                        for key in ["rain_splash", "block_break", "block_breaking"] {
                            if particle.contains_key(key) {
                                particle.insert(key.into(), json!(false));
                            }
                        }
                    }
                    if let Some(animation) = value
                        .get_mut("animation_settings")
                        .and_then(Value::as_object_mut)
                    {
                        for key in ["water", "lava", "fire", "portal", "sculk_sensor"] {
                            if animation.contains_key(key) {
                                animation.insert(key.into(), json!(false));
                            }
                        }
                        if potato && animation.contains_key("block_animations") {
                            animation.insert("block_animations".into(), json!(false));
                        }
                    }
                })
            })?;
        } else if name.ends_with(".json")
            && (name == "sodium-options.json" || name == "embeddium-options.json")
        {
            modify_file(dir, &rel, state, root, |text| {
                patch_json_text(text, |value| {
                    if let Some(quality) = value.get_mut("quality").and_then(Value::as_object_mut) {
                        if quality.contains_key("weather_quality") {
                            quality.insert("weather_quality".into(), json!("FAST"));
                        }
                        if quality.contains_key("leaves_quality") {
                            quality.insert("leaves_quality".into(), json!("FAST"));
                        }
                        if potato && quality.contains_key("enable_vignette") {
                            quality.insert("enable_vignette".into(), json!(false));
                        }
                    }
                    if let Some(adv) = value.get_mut("advanced").and_then(Value::as_object_mut) {
                        if adv.contains_key("cpu_render_ahead_limit") {
                            adv.insert(
                                "cpu_render_ahead_limit".into(),
                                json!(if potato { 1 } else { 2 }),
                            );
                        }
                    }
                })
            })?;
        } else if name.ends_with(".toml") && name.starts_with("particle_core") {
            modify_file(dir, &rel, state, root, |text| {
                let all = if potato { "0.6" } else { "0.35" };
                let distance = if potato { "0.4" } else { "0.65" };
                let sheet = if potato { "4096" } else { "8192" };
                let decreased = if potato { "0.5" } else { "0.3" };
                patch_toml(
                    text,
                    &[(
                        "",
                        &[
                            ("reduceAllChance", all),
                            ("reduceDecreasedChance", decreased),
                            ("particleRenderDistanceMultiplier", distance),
                            ("maxParticlesPerSheet", sheet),
                            ("asynchronousTicking", "true"),
                        ],
                    )],
                )
            })?;
        } else if name.ends_with(".toml") && name.starts_with("particular") {
            modify_file(dir, &rel, state, root, |text| {
                let mut off = vec![
                    "fireflies",
                    "fallingLeaves",
                    "caveDust",
                    "leafSnow",
                    "coldBreath",
                    "footstepDust",
                    "pollen",
                    "spores",
                    "embers",
                    "tumbleweeds",
                    "rainbows",
                    "cascadeMist",
                    "waterfallSpray",
                    "cascades",
                    "chestBubbles",
                    "barrelBubbles",
                    "poppingBubbles",
                    "waterDripRipples",
                    "cakeEatingParticles",
                    "emissiveLavaDrips",
                    "sableSplashes",
                ];
                if potato {
                    off.extend([
                        "waterSplash",
                        "lavaSplash",
                        "rainRipples",
                        "soulSandBubbles",
                        "screenShake",
                    ]);
                }
                let updates: Vec<(&str, &str)> = off.into_iter().map(|key| (key, "false")).collect();
                patch_toml(text, &[("general.enabledEffects", &updates)])
            })?;
        } else if name.ends_with(".toml") && name.starts_with("fallingleaves") {
            modify_file(dir, &rel, state, root, |text| {
                let rate = if potato { "1" } else { "2" };
                let snow = if potato { "1" } else { "2" };
                patch_toml(
                    text,
                    &[
                        (
                            "leaf_settings",
                            &[("leafSpawnRate", rate), ("coniferLeafSpawnRate", "1")],
                        ),
                        ("wind", &[("disableWind", "true")]),
                        ("snow", &[("disableSnow", "true"), ("snowSpawnRate", snow)]),
                    ],
                )
            })?;
        } else if name.ends_with(".toml") && lower.contains("visuality") {
            modify_file(dir, &rel, state, root, |text| {
                patch_toml(
                    text,
                    &[
                        ("slime", &[("enabled", "false")]),
                        ("charge", &[("enabled", "false")]),
                        (
                            "waterCircle",
                            &[
                                ("enabled", "false"),
                                ("density", if potato { "0" } else { "4" }),
                            ],
                        ),
                    ],
                )
            })?;
        } else if name.ends_with(".toml")
            && (name.contains("sodiumdynamiclights") || lower.contains("sodium_dynamic_lights"))
        {
            modify_file(dir, &rel, state, root, |text| {
                let mode = if potato { "\"OFF\"" } else { "\"SLOW\"" };
                patch_toml_any(text, &[("mode", mode)])
            })?;
        } else if name.ends_with(".toml") && name.starts_with("lambdynlights") {
            modify_file(dir, &rel, state, root, |text| {
                let mode = if potato { "\"off\"" } else { "\"simple\"" };
                patch_toml_any(text, &[("mode", mode)])
            })?;
        } else if name.ends_with(".properties")
            && (name == "soundphysics.properties" || name.contains("soundphysics"))
        {
            modify_file(dir, &rel, state, root, |text| {
                if potato {
                    patch_properties(text, &[("enabled", "false")])
                } else {
                    patch_properties(
                        text,
                        &[
                            ("environment_evaluation_ray_count", "12"),
                            ("environment_evaluation_ray_bounces", "2"),
                            ("max_occlusion_rays", "8"),
                        ],
                    )
                }
            })?;
        } else if name.ends_with(".toml") && name.starts_with("distanthorizons") {
            modify_file(dir, &rel, state, root, |text| {
                patch_toml_any(text, &[("rendererMode", "\"DISABLED\"")])
            })?;
        } else if name.ends_with(".toml") && name.starts_with("flywheel") {
            modify_file(dir, &rel, state, root, |text| {
                patch_toml_any(text, &[("lightSmoothness", "\"FLAT\"")])
            })?;
        } else if name.ends_with(".toml") && name.starts_with("sable") {
            modify_file(dir, &rel, state, root, |text| {
                patch_toml_any(
                    text,
                    &[
                        ("sub_level_dynamic_shading", "false"),
                        ("sub_level_water_occlusion", "false"),
                    ],
                )
            })?;
        } else if name.ends_with(".toml") && name.starts_with("create-client") {
            modify_file(dir, &rel, state, root, |text| {
                let density = if potato { "0.0" } else { "0.15" };
                patch_toml_any(text, &[("fanParticleDensity", density)])
            })?;
        } else if name.ends_with(".toml")
            && name.starts_with("create")
            && (name.contains("radar"))
        {
            modify_file(dir, &rel, state, root, |text| {
                patch_toml_any(text, &[("disableMonitorRendering", "true")])
            })?;
        } else if name.ends_with(".json") && name.starts_with("entity_model_features") {
            modify_file(dir, &rel, state, root, |text| {
                patch_json_text(text, |value| {
                    let lod = if potato { 6 } else { 12 };
                    if let Some(obj) = value.as_object_mut() {
                        if obj.contains_key("animationLODDistance") {
                            obj.insert("animationLODDistance".into(), json!(lod));
                        }
                        if obj.contains_key("retainDetailOnLowFps") {
                            obj.insert("retainDetailOnLowFps".into(), json!(false));
                        }
                    }
                })
            })?;
        } else if name.ends_with(".json") && name.starts_with("skinlayers") {
            modify_file(dir, &rel, state, root, |text| {
                patch_json_text(text, |value| {
                    let lod = if potato { 4 } else { 8 };
                    if let Some(obj) = value.as_object_mut() {
                        if obj.contains_key("renderDistanceLOD") {
                            obj.insert("renderDistanceLOD".into(), json!(lod));
                        }
                        if obj.contains_key("fastRender") {
                            obj.insert("fastRender".into(), json!(true));
                        }
                    }
                })
            })?;
        } else if name.ends_with(".toml")
            && name == "settings.toml"
            && lower.contains("euphoria_patcher")
        {
            modify_file(dir, &rel, state, root, |text| {
                patch_toml(
                    text,
                    &[("advanced", &[("extraDimensionShaderCacheSize", "0")])],
                )
            })?;
        }
    }
    Ok(())
}

fn lines_of(text: &str) -> (Vec<String>, &'static str) {
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let body = text.strip_suffix('\n').unwrap_or(text);
    let body = body.strip_suffix('\r').unwrap_or(body);
    let lines: Vec<String> = if body.is_empty() {
        Vec::new()
    } else {
        body.split('\n')
            .map(|line| line.strip_suffix('\r').unwrap_or(line).to_string())
            .collect()
    };
    (lines, eol)
}

fn join_lines(lines: &[String], eol: &str) -> String {
    if lines.is_empty() {
        return String::new();
    }
    let mut out = lines.join(eol);
    out.push_str(eol);
    out
}

fn patch_options(original: &str, rows: &[(String, String)]) -> String {
    let (mut lines, eol) = lines_of(original);
    let mut remaining: Vec<(String, String)> = rows
        .iter()
        .filter(|(k, _)| !k.trim().is_empty() && !k.contains(['\n', '\r', ':']))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    for line in &mut lines {
        let Some((key, _)) = line.split_once(':') else {
            continue;
        };
        if let Some(pos) = remaining.iter().position(|(name, _)| name == key) {
            let (name, value) = remaining.remove(pos);
            *line = format!("{name}:{value}");
        }
    }
    for (key, value) in remaining {
        lines.push(format!("{key}:{value}"));
    }
    join_lines(&lines, eol)
}

fn patch_properties(original: &str, updates: &[(&str, &str)]) -> String {
    let (mut lines, eol) = lines_of(original);
    let mut done = vec![false; updates.len()];
    for line in &mut lines {
        let owned = line.clone();
        let trimmed = owned.trim_start();
        if trimmed.starts_with('#') || trimmed.starts_with('!') {
            continue;
        }
        let Some(pos) = trimmed.find(['=', ':']) else {
            continue;
        };
        let key = trimmed[..pos].trim();
        if let Some(index) = updates.iter().position(|(name, _)| *name == key) {
            if !done[index] {
                let indent = &owned[..owned.len() - trimmed.len()];
                *line = format!("{indent}{key}={}", updates[index].1);
                done[index] = true;
            }
        }
    }
    for (index, (key, value)) in updates.iter().enumerate() {
        if !done[index] {
            lines.push(format!("{key}={value}"));
        }
    }
    join_lines(&lines, eol)
}

fn patch_toml(original: &str, updates: &[(&str, &[(&str, &str)])]) -> String {
    let (mut lines, eol) = lines_of(original);
    let mut done: Vec<Vec<bool>> = updates
        .iter()
        .map(|(_, keys)| vec![false; keys.len()])
        .collect();
    let mut section = String::new();
    for line in &mut lines {
        let owned = line.clone();
        let trimmed = owned.trim_start();
        if trimmed.starts_with('[') && trimmed.trim_end().ends_with(']') {
            let header = trimmed.trim_end().trim_matches(|c| c == '[' || c == ']');
            section = header.trim().to_string();
            continue;
        }
        let Some(eq) = trimmed.find('=') else {
            continue;
        };
        let key = trimmed[..eq].trim();
        if key.is_empty() || key.contains(' ') || key.starts_with('#') {
            continue;
        }
        for (si, (target_section, keys)) in updates.iter().enumerate() {
            if *target_section != section {
                continue;
            }
            for (ki, (target_key, value)) in keys.iter().enumerate() {
                if !done[si][ki] && key == *target_key {
                    let indent = &owned[..owned.len() - trimmed.len()];
                    *line = format!("{indent}{key} = {value}");
                    done[si][ki] = true;
                }
            }
        }
    }
    join_lines(&lines, eol)
}

#[cfg(test)]
fn ensure_object<'a>(root: &'a mut Value, path: &[&str]) -> &'a mut serde_json::Map<String, Value> {
    let mut cursor = root;
    for part in path {
        if !cursor.is_object() {
            *cursor = json!({});
        }
        let obj = cursor.as_object_mut().expect("object");
        cursor = obj.entry((*part).to_string()).or_insert_with(|| json!({}));
    }
    if !cursor.is_object() {
        *cursor = json!({});
    }
    cursor.as_object_mut().expect("object")
}

fn patch_json_text<F>(original: &str, edit: F) -> String
where
    F: FnOnce(&mut Value),
{
    let Ok(mut value) = serde_json::from_str::<Value>(original) else {
        return original.to_string();
    };
    let before = value.clone();
    edit(&mut value);
    if value == before {
        return original.to_string();
    }
    let mut text = serde_json::to_string_pretty(&value).unwrap_or_else(|_| original.to_string());
    text.push('\n');
    text
}

fn default_video_rows(preset: &str) -> Vec<(String, String)> {
    let table: Vec<(&str, &str)> = match preset {
        "potato" => vec![
            ("graphicsMode", "0"),
            ("fancyGraphics", "false"),
            ("graphicsPreset", "\"fast\""),
            ("renderDistance", "4"),
            ("simulationDistance", "5"),
            ("entityDistanceScaling", "0.5"),
            ("entityShadows", "false"),
            ("particles", "2"),
            ("ao", "false"),
            ("mipmapLevels", "0"),
            ("biomeBlendRadius", "0"),
            ("renderClouds", "\"false\""),
            ("cutoutLeaves", "false"),
            ("weatherRadius", "3"),
            ("improvedTransparency", "false"),
            ("textureFiltering", "0"),
            ("enableVsync", "false"),
            ("maxFps", "260"),
            ("prioritizeChunkUpdates", "0"),
        ],
        "low" => vec![
            ("graphicsMode", "0"),
            ("fancyGraphics", "false"),
            ("graphicsPreset", "\"fast\""),
            ("renderDistance", "6"),
            ("simulationDistance", "5"),
            ("entityDistanceScaling", "0.5"),
            ("entityShadows", "false"),
            ("particles", "2"),
            ("ao", "false"),
            ("mipmapLevels", "0"),
            ("biomeBlendRadius", "0"),
            ("renderClouds", "\"false\""),
            ("cutoutLeaves", "false"),
            ("weatherRadius", "3"),
            ("improvedTransparency", "false"),
            ("textureFiltering", "0"),
            ("enableVsync", "false"),
            ("maxFps", "260"),
            ("prioritizeChunkUpdates", "0"),
        ],
        "standard" => vec![
            ("graphicsMode", "1"),
            ("fancyGraphics", "true"),
            ("graphicsPreset", "\"fancy\""),
            ("renderDistance", "12"),
            ("simulationDistance", "12"),
            ("entityDistanceScaling", "1.0"),
            ("entityShadows", "true"),
            ("particles", "0"),
            ("ao", "true"),
            ("mipmapLevels", "4"),
            ("biomeBlendRadius", "2"),
            ("renderClouds", "\"true\""),
            ("cutoutLeaves", "true"),
            ("weatherRadius", "10"),
            ("improvedTransparency", "false"),
            ("enableVsync", "false"),
            ("maxFps", "260"),
            ("prioritizeChunkUpdates", "0"),
        ],
        "high" => vec![
            ("graphicsMode", "1"),
            ("fancyGraphics", "true"),
            ("graphicsPreset", "\"fancy\""),
            ("renderDistance", "16"),
            ("simulationDistance", "12"),
            ("entityDistanceScaling", "1.0"),
            ("entityShadows", "true"),
            ("particles", "0"),
            ("ao", "true"),
            ("mipmapLevels", "4"),
            ("biomeBlendRadius", "5"),
            ("renderClouds", "\"true\""),
            ("cloudRange", "64"),
            ("cutoutLeaves", "true"),
            ("weatherRadius", "10"),
            ("improvedTransparency", "false"),
            ("enableVsync", "false"),
            ("maxFps", "260"),
            ("prioritizeChunkUpdates", "0"),
        ],
        _ => vec![
            ("graphicsMode", "1"),
            ("fancyGraphics", "true"),
            ("graphicsPreset", "\"fancy\""),
            ("renderDistance", "16"),
            ("simulationDistance", "12"),
            ("entityDistanceScaling", "1.0"),
            ("entityShadows", "true"),
            ("particles", "0"),
            ("ao", "true"),
            ("mipmapLevels", "4"),
            ("biomeBlendRadius", "7"),
            ("renderClouds", "\"true\""),
            ("cloudRange", "64"),
            ("cutoutLeaves", "true"),
            ("weatherRadius", "10"),
            ("improvedTransparency", "false"),
            ("enableVsync", "false"),
            ("maxFps", "260"),
            ("prioritizeChunkUpdates", "0"),
        ],
    };
    table
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
}

fn pack_memory_gb(dir: &Path, total_mb: u64) -> Option<u32> {
    let text = fs::read_to_string(dir.join("config/memorysettings.json")).ok()?;
    let value: Value = serde_json::from_str(&text).ok()?;
    let mut best: Option<(u64, u32)> = None;
    if let Some(list) = value
        .get("recommendedMemory")
        .and_then(|v| v.get("memory values"))
        .and_then(Value::as_array)
    {
        for item in list.iter().filter_map(Value::as_str) {
            let Some((sys, rec)) = item.split_once(':') else {
                continue;
            };
            let (Ok(sys), Ok(rec)) = (sys.trim().parse::<u64>(), rec.trim().parse::<u32>()) else {
                continue;
            };
            if sys <= total_mb {
                if best.map(|(cur, _)| sys >= cur).unwrap_or(true) {
                    best = Some((sys, rec));
                }
            }
        }
    }
    if let Some((_, rec)) = best {
        return Some(((rec + 512) / 1024).max(1));
    }
    value
        .get("minimumClient")
        .and_then(|v| v.get("minimumClient"))
        .and_then(Value::as_u64)
        .map(|mb| ((mb as u32 + 512) / 1024).max(1))
}

fn mods_count(dir: &Path) -> u32 {
    fs::read_dir(dir.join("mods"))
        .map(|entries| {
            entries
                .flatten()
                .filter(|entry| {
                    entry
                        .file_name()
                        .to_string_lossy()
                        .to_lowercase()
                        .ends_with(".jar")
                })
                .count() as u32
        })
        .unwrap_or(0)
}

fn recommended_ram_mb(profile: &str, preset: &str, total_mb: u64) -> u32 {
    let dir = profile_dir(profile);
    let total_gb = if total_mb == 0 {
        8u32
    } else {
        ((total_mb + 512) / 1024) as u32
    };
    let reserve = (total_gb / 4).max(2);
    let cap = total_gb.saturating_sub(reserve).clamp(1, 32);
    let mods = mods_count(&dir);
    let desired = if let Some(pack_gb) = pack_memory_gb(&dir, total_mb) {
        match preset {
            "potato" | "low" => pack_gb.min(8),
            "standard" => pack_gb,
            _ => pack_gb,
        }
    } else if mods >= 80 {
        match preset {
            "potato" => 4,
            "low" => 6,
            "standard" => 8,
            "high" => 8,
            _ => {
                if total_gb >= 31 { 12 } else { 8 }
            }
        }
    } else if mods >= 20 {
        match preset {
            "potato" => 4,
            "low" => 4,
            "standard" => 6,
            "high" => 8,
            _ => 8,
        }
    } else {
        match preset {
            "potato" => 2,
            "low" => 3,
            "standard" => 4,
            "high" => 6,
            _ => 8,
        }
    };
    desired.min(cap).max(1) * 1024
}

pub(crate) fn cpu_name() -> String {
    #[cfg(windows)]
    {
        if let Ok(output) = crate::hidden_command("reg")
            .args([
                "query",
                r"HKLM\HARDWARE\DESCRIPTION\System\CentralProcessor\0",
                "/v",
                "ProcessorNameString",
            ])
            .output()
        {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                for line in text.lines() {
                    if let Some(pos) = line.find("REG_SZ") {
                        let value = line[pos + 6..].trim();
                        if !value.is_empty() {
                            return value.to_string();
                        }
                    }
                }
            }
        }
        return std::env::var("PROCESSOR_IDENTIFIER").unwrap_or_default();
    }
    #[cfg(target_os = "macos")]
    {
        return crate::hidden_command("sysctl")
            .args(["-n", "machdep.cpu.brand_string"])
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
            .unwrap_or_default();
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Ok(text) = fs::read_to_string("/proc/cpuinfo") {
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix("model name") {
                    if let Some(value) = rest.split_once(':') {
                        return value.1.trim().to_string();
                    }
                }
            }
        }
        String::new()
    }
    #[cfg(not(any(windows, unix)))]
    {
        String::new()
    }
}

pub(crate) fn gpu_names() -> Vec<String> {
    #[cfg(windows)]
    {
        use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE};
        let mut out: Vec<String> = Vec::new();
        unsafe {
            let factory: Result<IDXGIFactory1, _> = CreateDXGIFactory1();
            let Ok(factory) = factory else {
                return out;
            };
            let mut index = 0u32;
            loop {
                let Ok(adapter) = factory.EnumAdapters1(index) else {
                    break;
                };
                index += 1;
                let Ok(desc) = adapter.GetDesc1() else {
                    continue;
                };
                let end = desc
                    .Description
                    .iter()
                    .position(|&ch| ch == 0)
                    .unwrap_or(desc.Description.len());
                let name = String::from_utf16_lossy(&desc.Description[..end]).trim().to_string();
                if name.is_empty() {
                    continue;
                }
                if desc.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32) != 0 {
                    continue;
                }
                if !out.iter().any(|existing| existing == &name) {
                    out.push(name);
                }
            }
        }
        return out;
    }
    #[cfg(target_os = "macos")]
    {
        let mut out = Vec::new();
        if let Ok(output) = crate::hidden_command("system_profiler")
            .arg("SPDisplaysDataType")
            .output()
        {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                for line in text.lines() {
                    let trimmed = line.trim();
                    if let Some(value) = trimmed.strip_prefix("Chipset Model:") {
                        let name = value.trim().to_string();
                        if !name.is_empty() && !out.contains(&name) {
                            out.push(name);
                        }
                    }
                }
            }
        }
        return out;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let mut out = Vec::new();
        if let Ok(entries) = fs::read_dir("/sys/class/drm") {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !name.starts_with("card") || name.contains('-') {
                    continue;
                }
                let vendor = fs::read_to_string(entry.path().join("device/vendor"))
                    .unwrap_or_default()
                    .trim()
                    .to_string();
                if vendor.is_empty() {
                    continue;
                }
                let label = match vendor.as_str() {
                    "0x10de" => "NVIDIA GPU",
                    "0x1002" => "AMD GPU",
                    "0x8086" => "Intel GPU",
                    _ => continue,
                };
                if !out.iter().any(|existing| existing == label) {
                    out.push(label.to_string());
                }
            }
        }
        return out;
    }
    #[allow(unreachable_code)]
    Vec::new()
}

pub(crate) fn os_version() -> String {
    #[cfg(windows)]
    {
        let query = |name: &str| -> String {
            crate::hidden_command("reg")
                .args([
                    "query",
                    r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion",
                    "/v",
                    name,
                ])
                .output()
                .ok()
                .filter(|out| out.status.success())
                .map(|out| String::from_utf8_lossy(&out.stdout).to_string())
                .and_then(|text| {
                    text.lines().find_map(|line| {
                        if !line.contains(name) {
                            return None;
                        }
                        let pos = line.find("REG_SZ")?;
                        let value = line[pos + 6..].trim();
                        (!value.is_empty()).then(|| value.to_string())
                    })
                })
                .unwrap_or_default()
        };
        let build = query("CurrentBuildNumber");
        let version = build.parse::<u32>().unwrap_or(0);
        if version >= 22000 {
            "11".into()
        } else if !build.is_empty() {
            "10".into()
        } else {
            String::new()
        }
    }
    #[cfg(target_os = "macos")]
    {
        crate::hidden_command("sw_vers")
            .arg("-productVersion")
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
            .unwrap_or_default()
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Ok(text) = fs::read_to_string("/etc/os-release") {
            for line in text.lines() {
                if let Some(value) = line.strip_prefix("VERSION_ID=") {
                    return value.trim_matches('"').to_string();
                }
            }
        }
        String::new()
    }
    #[cfg(not(any(windows, unix)))]
    {
        String::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn options_patch_keeps_unknown_and_keybinds() {
        let original = "version:3955\nrenderDistance:16\nkey_key.attack:key.mouse.left\nlang:ru_ru\n";
        let rows = vec![
            ("renderDistance".to_string(), "6".to_string()),
            ("particles".to_string(), "2".to_string()),
        ];
        let out = patch_options(original, &rows);
        assert!(out.contains("version:3955\n"));
        assert!(out.contains("renderDistance:6\n"));
        assert!(out.contains("key_key.attack:key.mouse.left\n"));
        assert!(out.contains("lang:ru_ru\n"));
        assert!(out.ends_with("particles:2\n"));
        // idempotent
        assert_eq!(patch_options(&out, &rows), out);
    }

    #[test]
    fn options_patch_preserves_crlf() {
        let out = patch_options("renderDistance:12\r\nlang:en_us\r\n", &[("renderDistance".into(), "8".into())]);
        assert_eq!(out, "renderDistance:8\r\nlang:en_us\r\n");
    }

    #[test]
    fn toml_patch_respects_sections() {
        let original = "[a]\n\tmode = \"old\"\n\tother = 1\n[b]\n\tmode = \"keep\"\n";
        let out = patch_toml(
            original,
            &[("a", &[("mode", "\"new\""), ("missing", "true")])],
        );
        assert!(out.contains("[a]\n\tmode = \"new\"\n"));
        assert!(out.contains("\tother = 1\n"));
        assert!(out.contains("[b]\n\tmode = \"keep\"\n"));
        assert!(!out.contains("missing"));
    }

    #[test]
    fn toml_any_finds_key_in_any_section() {
        let original = "[client]\n\tmode = \"fancy\"\n";
        assert!(patch_toml_any(original, &[("mode", "\"off\"")]).contains("mode = \"off\""));
        assert_eq!(patch_toml_any(original, &[("absent", "1")]), original);
    }

    #[test]
    fn properties_patch_updates_only_target_keys() {
        let original = "# enableShaders=false\nenableShaders=false\nshaderPack=foo.zip\n";
        let out = patch_properties(original, &[("enableShaders", "true")]);
        assert!(out.contains("# enableShaders=false\n"));
        assert!(out.contains("enableShaders=true\n"));
        assert!(out.contains("shaderPack=foo.zip\n"));
    }

    #[test]
    fn ram_scales_with_pc_and_preset() {
        assert_eq!(recommended_ram_mb("test-a", "low", 16 * 1024), 3 * 1024);
        assert_eq!(recommended_ram_mb("test-a", "standard", 16 * 1024), 4 * 1024);
        assert_eq!(recommended_ram_mb("test-a", "epic", 32 * 1024), 8 * 1024);
        assert_eq!(recommended_ram_mb("test-a", "potato", 8 * 1024), 2 * 1024);
        assert_eq!(recommended_ram_mb("test-a", "potato", 4 * 1024), 2 * 1024);
    }

    #[test]
    fn json_patch_keeps_structure() {
        let original = r#"{"particle_settings":{"particles":true,"rain_splash":true},"other":1}"#;
        let out = patch_json_text(original, |value| {
            let p = ensure_object(value, &["particle_settings"]);
            p.insert("rain_splash".into(), json!(false));
        });
        let value: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(value["particle_settings"]["rain_splash"], json!(false));
        assert_eq!(value["particle_settings"]["particles"], json!(true));
        assert_eq!(value["other"], json!(1));
    }

    #[test]
    fn default_videos_cover_all_presets() {
        for preset in PRESETS {
            let rows = default_video_rows(preset);
            assert!(rows.iter().any(|(k, _)| k == "renderDistance"));
            assert!(rows.iter().any(|(k, _)| k == "particles"));
            for (key, _) in rows {
                assert!(
                    key != "guiScale" && key != "bobView",
                    "{preset} must not change interface or view settings: {key}"
                );
            }
        }
    }

    #[test]
    fn legacy_video_rows_cannot_touch_interface_keys() {
        let legacy = vec![
            ("renderDistance".to_string(), "6".to_string()),
            ("guiScale".to_string(), "3".to_string()),
            ("bobView".to_string(), "false".to_string()),
            ("chatOpacity".to_string(), "0.4".to_string()),
        ];
        let clean = sanitize_video_rows(&legacy);
        assert_eq!(clean, vec![("renderDistance".to_string(), "6".to_string())]);
        let merged = merge_restored_managed_options(
            "renderDistance:6\nguiScale:2\n",
            "renderDistance:16\nguiScale:3\n",
            &managed_keys_from_rows(&legacy),
        );
        assert!(merged.contains("renderDistance:16\n"));
        assert!(merged.contains("guiScale:2\n"));
    }

    #[test]
    fn options_restore_keeps_interface_settings_and_strips_managed_keys() {
        let managed = vec!["renderDistance".to_string(), "cloudRange".to_string()];
        let restored = "renderDistance:16\ncloudRange:64\nlang:ru_ru\nguiScale:2\n";
        let current = "renderDistance:4\nlang:ru_ru\nguiScale:3\nchatOpacity:0.4\n";
        let merged = merge_restored_managed_options(current, restored, &managed);
        assert!(merged.contains("renderDistance:16\n"));
        assert!(merged.contains("cloudRange:64\n"));
        assert!(merged.contains("lang:ru_ru\n"));
        assert!(merged.contains("guiScale:3\n"));
        assert!(merged.contains("chatOpacity:0.4\n"));
        assert!(!merged.contains("renderDistance:4"));
        let stripped = strip_managed_options(current, &managed);
        assert!(!stripped.contains("renderDistance"));
        assert!(stripped.contains("guiScale:3\n"));
        assert!(stripped.contains("chatOpacity:0.4\n"));
    }

    #[test]
    fn apply_and_restore_works_for_arbitrary_build_configs() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let base = std::env::temp_dir().join(format!("epoch-gfx-{}-{stamp}", std::process::id()));
        let dir = base.join("game");
        let backup = base.join("backup");
        fs::create_dir_all(dir.join("config/other_mod")).unwrap();
        fs::create_dir_all(dir.join("config/visuality")).unwrap();
        fs::write(dir.join("options.txt"), "renderDistance:16\nrenderClouds:\"true\"\nlang:ru_ru\n").unwrap();
        fs::write(
            dir.join("config/other_mod/particle_core_extra.toml"),
            "reduceAllChance = 0.0\nmaxParticlesPerSheet = 16384\nunknown = 5\n",
        )
        .unwrap();
        let particular = "[general.enabledEffects]\n\tfireflies = true\n\tkeepMe = true\n";
        fs::write(dir.join("config/particular-custom.toml"), particular).unwrap();
        let iris = "enableShaders=false\nshaderPack=Example.zip\n";
        fs::write(dir.join("config/iris.properties"), iris).unwrap();
        let visuality = "[slime]\n\tenabled = true\n[other]\n\tenabled = true\n";
        fs::write(dir.join("config/visuality/config.toml"), visuality).unwrap();
        let untouched = "foo=bar\n";
        fs::write(dir.join("config/unrelated.properties"), untouched).unwrap();

        let rows = vec![
            ("renderDistance".to_string(), "6".to_string()),
            ("renderClouds".to_string(), "\"false\"".to_string()),
        ];
        let mut state = State::default();
        apply_profile_files(&dir, "low", &rows, &mut state, &backup, false).unwrap();

        let options = fs::read_to_string(dir.join("options.txt")).unwrap();
        assert!(options.contains("renderDistance:6\n"));
        assert!(options.contains("renderClouds:\"false\"\n"));
        assert!(options.contains("lang:ru_ru\n"));
        let particle = fs::read_to_string(dir.join("config/other_mod/particle_core_extra.toml")).unwrap();
        assert!(particle.contains("reduceAllChance = 0.35"));
        assert!(particle.contains("unknown = 5"));
        let particular_out = fs::read_to_string(dir.join("config/particular-custom.toml")).unwrap();
        assert!(particular_out.contains("fireflies = false"));
        assert!(particular_out.contains("keepMe = true"));
        let visuality_out = fs::read_to_string(dir.join("config/visuality/config.toml")).unwrap();
        assert!(visuality_out.contains("[slime]\n\tenabled = false"));
        assert!(visuality_out.contains("[other]\n\tenabled = true"));
        assert_eq!(fs::read_to_string(dir.join("config/unrelated.properties")).unwrap(), untouched);
        assert!(state.backups.contains_key("options.txt"));
        assert!(!state.backups.contains_key("config/unrelated.properties"));
        // Interface settings changed by the player after applying the preset
        // must survive restoring/applying it.
        let managed: Vec<String> = rows.iter().map(|(key, _)| key.clone()).collect();
        let modified = "renderDistance:6\nrenderClouds:\"false\"\nlang:ru_ru\nguiScale:2\nchatOpacity:0.4\n";
        fs::write(dir.join("options.txt"), modified).unwrap();
        restore_baseline(&dir, &mut state, &backup, false, &managed).unwrap();
        let restored = fs::read_to_string(dir.join("options.txt")).unwrap();
        assert!(restored.contains("renderDistance:16\n"));
        assert!(restored.contains("renderClouds:\"true\"\n"));
        assert!(restored.contains("lang:ru_ru\n"));
        assert!(restored.contains("guiScale:2\n"));
        assert!(restored.contains("chatOpacity:0.4\n"));
        // Apply again and verify the interface values stay untouched.
        apply_profile_files(&dir, "low", &rows, &mut state, &backup, false).unwrap();
        let applied = fs::read_to_string(dir.join("options.txt")).unwrap();
        assert!(applied.contains("renderDistance:6\n"));
        assert!(applied.contains("guiScale:2\n"));
        assert!(applied.contains("chatOpacity:0.4\n"));
        restore_baseline(&dir, &mut state, &backup, false, &managed).unwrap();
        let options = fs::read_to_string(dir.join("options.txt")).unwrap();
        assert!(options.contains("renderDistance:16\n"));
        assert!(options.contains("renderClouds:\"true\"\n"));
        assert!(options.contains("lang:ru_ru\n"));
        assert!(options.contains("guiScale:2\n"));
        assert_eq!(fs::read_to_string(dir.join("config/particular-custom.toml")).unwrap(), particular);
        assert_eq!(fs::read_to_string(dir.join("config/iris.properties")).unwrap(), iris);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn hardware_probe_does_not_panic() {
        let _ = cpu_name();
        let _ = gpu_names();
        let _ = os_version();
    }
}
