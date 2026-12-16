                                                      
                                                                                                
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

fn vault_path() -> std::path::PathBuf {
    crate::data_dir().join("secrets.json")
}

fn lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn unhex(text: &str) -> Option<Vec<u8>> {
    if !text.len().is_multiple_of(2) {
        return None;
    }
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok())
        .collect()
}

#[cfg(windows)]
fn protect(data: &[u8]) -> Option<Vec<u8>> {
    dpapi(data, true)
}

#[cfg(windows)]
fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    dpapi(data, false)
}

#[cfg(not(windows))]
fn protect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}

#[cfg(not(windows))]
fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    Some(data.to_vec())
}

#[cfg(windows)]
fn dpapi(input: &[u8], protect_mode: bool) -> Option<Vec<u8>> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let src = CRYPT_INTEGER_BLOB {
        cbData: input.len() as u32,
        pbData: input.as_ptr() as *mut u8,
    };
    let mut out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };
                                                                
    let ok = unsafe {
        if protect_mode {
            CryptProtectData(
                &src,
                std::ptr::null(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &src,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        }
    };
    if ok == 0 || out.pbData.is_null() {
        return None;
    }
                                                                              
    let bytes = unsafe { std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec() };
    unsafe {
        LocalFree(out.pbData as *mut core::ffi::c_void);
    }
    Some(bytes)
}

fn read_items() -> HashMap<String, String> {
    let Ok(text) = std::fs::read_to_string(vault_path()) else {
        return HashMap::new();
    };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
        return HashMap::new();
    };
    let mut out = HashMap::new();
    if let Some(items) = value.get("items").and_then(|v| v.as_object()) {
        for (key, raw) in items {
            let Some(enc) = raw.as_str().and_then(unhex) else {
                continue;
            };
            if let Some(plain) = unprotect(&enc) {
                if let Ok(value) = String::from_utf8(plain) {
                    out.insert(key.clone(), value);
                }
            }
        }
    }
    out
}

fn write_items(items: &HashMap<String, String>) -> Result<(), String> {
    let mut sealed = serde_json::Map::new();
    for (key, value) in items {
        let enc = protect(value.as_bytes())
            .ok_or_else(|| "Не удалось защитить данные входа".to_string())?;
        sealed.insert(key.clone(), serde_json::Value::String(hex(&enc)));
    }
    let body = serde_json::json!({ "v": 1, "items": sealed });
    let dir = crate::data_dir();
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Не удалось создать {}: {e}", dir.display()))?;
    let path = vault_path();
    std::fs::write(
        &path,
        serde_json::to_vec_pretty(&body).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("Не удалось сохранить вход: {e}"))?;
    // Секреты не должны читаться другими пользователями машины. На Windows файл
    // дополнительно закрыт DPAPI, а на macOS/Linux остаются только права 0600.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("Не удалось закрыть доступ к входу: {e}"))?;
    }
    Ok(())
}

pub fn get(key: &str) -> Option<String> {
    let _guard = lock().lock().unwrap_or_else(|e| e.into_inner());
    read_items().remove(key).filter(|v| !v.is_empty())
}

pub fn set_many(pairs: Vec<(String, String)>) -> Result<(), String> {
    let _guard = lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut items = read_items();
    for (key, value) in pairs {
        if value.is_empty() {
            items.remove(&key);
        } else {
            items.insert(key, value);
        }
    }
    write_items(&items)
}

pub fn delete(key: &str) -> Result<(), String> {
    let _guard = lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut items = read_items();
    items.remove(key);
    write_items(&items)
}

pub fn present(keys: &[String]) -> Result<HashMap<String, bool>, String> {
    let _guard = lock().lock().unwrap_or_else(|e| e.into_inner());
    let items = read_items();
    Ok(keys
        .iter()
        .map(|k| {
            (
                k.clone(),
                items.get(k).map(|v| !v.is_empty()).unwrap_or(false),
            )
        })
        .collect())
}
