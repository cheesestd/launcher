use aes_gcm::{
    aead::{Aead, Payload},
    Aes256Gcm, KeyInit, Nonce,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use hkdf::Hkdf;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Duration;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Envelope {
    url: String,
    sha256: String,
    mime: String,
    wrap_nonce: String,
    wrapped_key: String,
    wrap_info: String,
    wrap_salt: String,
    #[serde(default)]
    alg: String,
    #[serde(default)]
    wrap: String,
}

fn valid_asset_id(value: &str) -> bool {
    value.len() == 32 && value.chars().all(|ch| ch.is_ascii_hexdigit())
}

fn decrypt_gcm(key: &[u8], nonce: &[u8], ciphertext: &[u8], aad: &[u8]) -> Result<Vec<u8>, String> {
    if key.len() != 32 || nonce.len() != 12 || ciphertext.len() < 16 {
        return Err("повреждён зашифрованный ассет".into());
    }
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|_| "неверный ключ ассета")?;
    let nonce = Nonce::try_from(nonce).map_err(|_| "неверный nonce ассета")?;
    cipher
        .decrypt(
            &nonce,
            Payload {
                msg: ciphertext,
                aad,
            },
        )
        .map_err(|_| "не удалось расшифровать ассет".to_string())
}

#[tauri::command]
pub async fn cosmetics_asset(asset_id: String) -> Result<Value, String> {
    let id = asset_id.trim().to_lowercase();
    if !valid_asset_id(&id) {
        return Err("неверный id ассета".into());
    }
    let token = crate::secrets::get("epoch:token").ok_or_else(|| "unauthorized".to_string())?;

    let response = crate::api_client()
        .get(crate::api_url(&format!("/cosmetics/assets/{id}/envelope")))
        .bearer_auth(&token)
        .header("Accept", "application/json")
        .timeout(Duration::from_secs(25))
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
    let envelope: Envelope = response
        .json()
        .await
        .map_err(|e| format!("сервер вернул неверный envelope ({e})"))?;
    if envelope.alg != "AES-256-GCM" || envelope.wrap != "HKDF-SHA256" {
        return Err("неизвестный формат ключа ассета".into());
    }

    let hk = Hkdf::<Sha256>::new(Some(envelope.wrap_salt.as_bytes()), token.as_bytes());
    let mut session_key = [0u8; 32];
    hk.expand(envelope.wrap_info.as_bytes(), &mut session_key)
        .map_err(|_| "не удалось вывести сессионный ключ".to_string())?;

    let wrap_nonce = hex::decode(&envelope.wrap_nonce).map_err(|_| "неверный nonce ключа")?;
    let wrapped = STANDARD
        .decode(&envelope.wrapped_key)
        .map_err(|_| "неверный wrappedKey")?;
    if wrapped.len() < 17 {
        return Err("повреждён wrappedKey".into());
    }
    let wrap_tag = &wrapped[wrapped.len() - 16..];
    let wrap_ct = &wrapped[..wrapped.len() - 16];
    let mut wrap_msg = wrap_ct.to_vec();
    wrap_msg.extend_from_slice(wrap_tag);
    let data_key = decrypt_gcm(&session_key, &wrap_nonce, &wrap_msg, id.as_bytes())?;
    if data_key.len() != 32 {
        return Err("повреждён data key".into());
    }

    let container_response = crate::api_client()
        .get(&envelope.url)
        .timeout(Duration::from_secs(40))
        .send()
        .await
        .map_err(|e| format!("нет связи с CDN ({e})"))?;
    if !container_response.status().is_success() {
        return Err(format!("CDN http {}", container_response.status().as_u16()));
    }
    let container = container_response
        .bytes()
        .await
        .map_err(|e| format!("не удалось прочитать ассет ({e})"))?;
    if container.len() < 36 || &container[..4] != b"EPCA" || container[4] != 1 {
        return Err("неизвестный контейнер ассета".into());
    }

    let header = &container[..8];
    let nonce = &container[8..20];
    let rest = &container[20..];
    let tag = &rest[rest.len() - 16..];
    let ciphertext = &rest[..rest.len() - 16];
    let mut message = ciphertext.to_vec();
    message.extend_from_slice(tag);
    let plain = decrypt_gcm(&data_key, nonce, &message, header)?;

    let digest = hex::encode(Sha256::digest(&plain));
    if !digest.eq_ignore_ascii_case(&envelope.sha256) {
        return Err("контрольная сумма ассета не совпала".into());
    }

    Ok(json!({
        "mime": envelope.mime,
        "base64": STANDARD.encode(&plain),
    }))
}

fn scoped_token_path() -> std::path::PathBuf {
    crate::data_dir().join("epoch-cosmetics.json")
}

#[tauri::command]
pub fn cosmetics_store_token(token: String, expires_at: Option<String>) -> Result<(), String> {
    let token = token.trim();
    if token.len() < 32 || token.len() > 256 || !token.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return Err("неверный токен косметики".into());
    }
    let path = scoped_token_path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("не удалось создать {}: {e}", dir.display()))?;
    }
    let payload = json!({
        "version": 1,
        "apiRoot": crate::api_base(),
        "token": token,
        "expiresAt": expires_at,
        "updatedAt": crate::now_ms(),
    });
    std::fs::write(
        &path,
        serde_json::to_vec_pretty(&payload).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("не удалось сохранить {}: {e}", path.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

#[tauri::command]
pub fn cosmetics_clear_token() -> Result<(), String> {
    let path = scoped_token_path();
    match std::fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("не удалось удалить {}: {error}", path.display())),
    }
}

fn valid_scoped_token(token: &str) -> bool {
    let len = token.len();
    (32..=256).contains(&len) && token.chars().all(|ch| ch.is_ascii_hexdigit())
}

/// Scoped token from epoch-cosmetics.json, if it is valid for the current API root and not expiring.
pub fn stored_game_token() -> Option<String> {
    let text = std::fs::read_to_string(scoped_token_path()).ok()?;
    let value: Value = serde_json::from_str(&text).ok()?;
    let token = value.get("token")?.as_str()?.trim().to_string();
    if !valid_scoped_token(&token) {
        return None;
    }
    if let Some(root) = value.get("apiRoot").and_then(|v| v.as_str()) {
        if root.trim_end_matches('/') != crate::api_base().trim_end_matches('/') {
            return None;
        }
    }
    if let Some(expires) = value.get("expiresAt").and_then(|v| v.as_str()) {
        if let Ok(at) = chrono::DateTime::parse_from_rfc3339(expires.trim()) {
            if at.with_timezone(&chrono::Utc) <= chrono::Utc::now() + chrono::Duration::hours(1) {
                return None;
            }
        }
    }
    Some(token)
}

/// Token handed to the game process through EPOCH_COSMETICS_TOKEN. Never passed on the command line.
/// Refreshes the scoped token with the account session when it is missing or about to expire.
pub async fn game_token() -> Option<String> {
    if let Some(token) = stored_game_token() {
        return Some(token);
    }
    let session = crate::secrets::get("epoch:token")?;
    let response = crate::api_client()
        .post(crate::api_url("/cosmetics/token"))
        .bearer_auth(&session)
        .header("Accept", "application/json")
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let body: Value = response.json().await.ok()?;
    let token = body.get("token")?.as_str()?.trim().to_string();
    if !valid_scoped_token(&token) {
        return None;
    }
    let expires = body.get("expiresAt").and_then(|v| v.as_str()).map(str::to_string);
    let _ = cosmetics_store_token(token.clone(), expires);
    Some(token)
}
