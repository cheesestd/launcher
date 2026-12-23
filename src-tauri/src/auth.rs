                                                                                                                
                                                                                     
use crate::secrets;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const MS_CLIENT_ID: &str = match option_env!("EPOCH_MS_CLIENT_ID") {
    Some(value) => value,
    None => "499c8d36-be2a-4231-9ebd-ef291b7bb64c",
};
const GRANT_TTL: Duration = Duration::from_secs(20 * 60);
const PENDING_TTL: Duration = Duration::from_secs(20 * 60);

fn http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        crate::add_system_proxy(
            reqwest::Client::builder()
                .user_agent(concat!("Epoch Launcher/", env!("CARGO_PKG_VERSION")))
                .timeout(Duration::from_secs(25)),
        )
        .build()
        .expect("http client")
    })
}

fn net_err(e: &reqwest::Error) -> String {
    let mut cause: &(dyn std::error::Error + 'static) = e;
    while let Some(next) = cause.source() {
        cause = next;
    }
    format!("нет связи ({cause})")
}

pub fn token_key(account_id: &str) -> String {
    format!("acc:{account_id}")
}

fn refresh_key(account_id: &str) -> String {
    format!("msr:{account_id}")
}

#[cfg(windows)]
fn wam_account_key(account_id: &str) -> String {
    format!("wama:{account_id}")
}

#[cfg(windows)]
fn wam_provider_key(account_id: &str) -> String {
    format!("wamp:{account_id}")
}

#[cfg(windows)]
const WEBVIEW_LOGIN_PREFIX: &str = "webview:";

#[cfg(windows)]
fn native_browser_block() -> &'static Mutex<Option<Instant>> {
    static BLOCK: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
    BLOCK.get_or_init(|| Mutex::new(None))
}

#[cfg(windows)]
pub fn suppress_native_verification(url: &str) -> bool {
    if !matches!(
        url.trim().trim_end_matches('/'),
        "https://www.microsoft.com/link" | "https://microsoft.com/link"
    ) {
        return false;
    }
    let mut block = native_browser_block()
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if block.is_some_and(|at| at.elapsed() < Duration::from_secs(20 * 60)) {
        return true;
    }
    *block = None;
    false
}

pub fn mc_token(account_id: &str) -> Option<String> {
    secrets::get(&token_key(account_id))
}

// authlib-injector is loaded into the game's JVM as a Java agent. It redirects
// authlib to our Yggdrasil server, so the game accepts our session token and
// downloads the Epoch skin and cape from the textures property.
const AUTHLIB_VERSION: &str = "1.2.8";
const AUTHLIB_SHA256: &str = "9c7f4343e6c82034958ffb48c14a2cb0c85928be7283103ce17da00c6d5a7b10";
const AUTHLIB_URLS: &[&str] = &[
    "https://authlib-injector.yushi.moe/artifact/56/authlib-injector-1.2.8.jar",
    "https://github.com/yushijinhun/authlib-injector/releases/download/v1.2.8/authlib-injector-1.2.8.jar",
];

pub struct EpochLaunch {
    pub access_token: String,
    pub uuid: String,
    pub name: String,
    pub injector: PathBuf,
}

pub fn yggdrasil_public_url() -> String {
    if let Ok(url) = std::env::var("EPOCH_YGGDRASIL_URL") {
        let url = url.trim().trim_end_matches('/');
        if !url.is_empty() {
            return url.to_string();
        }
    }
    let base = crate::api_base();
    let base = base.trim_end_matches('/');
    let origin = base.strip_suffix("/v2").unwrap_or(base);
    format!("{origin}/yggdrasil")
}

fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

fn parse_epoch_token(value: &Value) -> Result<(String, String, String), String> {
    let access_token = value
        .get("accessToken")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let profile = value.get("selectedProfile");
    let raw_id = profile
        .and_then(|p| p.get("id"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .replace('-', "")
        .to_ascii_lowercase();
    let name = profile
        .and_then(|p| p.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if access_token.is_empty()
        || raw_id.len() != 32
        || !raw_id.bytes().all(|b| b.is_ascii_hexdigit())
        || name.is_empty()
    {
        return Err("Сервер Epoch не выдал профиль для входа в игру.".into());
    }
    Ok((access_token, raw_id, name))
}

async fn request_epoch_token() -> Result<Value, String> {
    let token = secrets::get("epoch:token")
        .ok_or_else(|| "Нет сессии Epoch — войди в аккаунт Epoch заново.".to_string())?;
    let response = crate::api_client()
        .post(crate::api_url("/auth/yggdrasil/token"))
        .bearer_auth(token)
        .json(&serde_json::json!({}))
        .send()
        .await
        .map_err(|_| {
            "Сервер Epoch сейчас недоступен — проверь интернет и попробуй ещё раз.".to_string()
        })?;
    let status = response.status();
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err("Сессия Epoch истекла — войди в аккаунт Epoch заново.".into());
    }
    if !status.is_success() {
        return Err(
            "Сервер Epoch ответил ошибкой при входе — попробуй ещё раз чуть позже.".into(),
        );
    }
    response.json().await.map_err(|_| {
        "Сервер Epoch не выдал профиль для входа в игру.".to_string()
    })
}

async fn ensure_authlib_injector() -> Result<PathBuf, String> {
    const DOWNLOAD_ERROR: &str =
        "Файл входа в игру (authlib-injector) не скачался. Проверь интернет и запусти сборку ещё раз.";
    let dir = crate::data_dir().join("authlib");
    let path = dir.join(format!("authlib-injector-{AUTHLIB_VERSION}.jar"));
    if let Ok(bytes) = std::fs::read(&path) {
        if sha256_hex(&bytes) == AUTHLIB_SHA256 {
            return Ok(path);
        }
    }
    std::fs::create_dir_all(&dir).map_err(|_| DOWNLOAD_ERROR.to_string())?;
    let mut bytes: Option<Vec<u8>> = None;
    for url in AUTHLIB_URLS {
        let response = crate::api_client()
            .get(*url)
            .timeout(Duration::from_secs(30))
            .send()
            .await;
        let Ok(response) = response else { continue };
        if !response.status().is_success() {
            continue;
        }
        let Ok(data) = response.bytes().await else {
            continue;
        };
        if sha256_hex(&data) == AUTHLIB_SHA256 {
            bytes = Some(data.to_vec());
            break;
        }
    }
    let Some(bytes) = bytes else {
        return Err(DOWNLOAD_ERROR.into());
    };
    let temp = dir.join(format!(
        ".authlib-injector-{AUTHLIB_VERSION}-{}.part",
        std::process::id()
    ));
    std::fs::write(&temp, &bytes).map_err(|_| DOWNLOAD_ERROR.to_string())?;
    if let Err(_error) = std::fs::rename(&temp, &path) {
        let _ = std::fs::remove_file(&path);
        if std::fs::rename(&temp, &path).is_err() {
            let _ = std::fs::remove_file(&temp);
            return Err(DOWNLOAD_ERROR.into());
        }
    }
    Ok(path)
}

pub async fn epoch_launch() -> Result<EpochLaunch, String> {
    let value = request_epoch_token().await?;
    let (access_token, uuid, name) = parse_epoch_token(&value)?;
    let injector = ensure_authlib_injector().await?;
    Ok(EpochLaunch {
        access_token,
        uuid,
        name,
        injector,
    })
}

pub fn forget(account_id: &str) -> Result<(), String> {
    let id = account_id.trim();
    if id.is_empty() {
        return Err("не указан аккаунт".into());
    }
    secrets::delete(&token_key(id))?;
    secrets::delete(&refresh_key(id))?;
    #[cfg(windows)]
    {
        secrets::delete(&wam_account_key(id))?;
        secrets::delete(&wam_provider_key(id))?;
    }
    Ok(())
}

fn valid_id(raw: &str) -> Result<&str, String> {
    let id = raw.trim();
    if id.is_empty() || id.contains(['\r', '\n', '\0']) {
        return Err("не указан аккаунт".into());
    }
    Ok(id)
}

#[derive(Clone)]
struct Grant {
    access: String,
    refresh: String,
    at: Instant,
}

fn grants() -> &'static tokio::sync::Mutex<HashMap<String, Grant>> {
    static G: OnceLock<tokio::sync::Mutex<HashMap<String, Grant>>> = OnceLock::new();
    G.get_or_init(Default::default)
}

struct Pending {
    token: String,
    refresh: String,
    at: Instant,
    #[cfg(windows)]
    result: Option<Value>,
}

fn pending() -> &'static Mutex<HashMap<String, Pending>> {
    static P: OnceLock<Mutex<HashMap<String, Pending>>> = OnceLock::new();
    P.get_or_init(|| Mutex::new(HashMap::new()))
}

#[cfg(not(windows))]
pub async fn ms_device_start() -> Result<Value, String> {
    let response = http()
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode")
        .form(&[
            ("client_id", MS_CLIENT_ID),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await
        .map_err(|e| net_err(&e))?;
    let value: Value = response.json().await.map_err(|e| e.to_string())?;
    if let Some(error) = value["error"].as_str() {
        return Err(value["error_description"]
            .as_str()
            .unwrap_or(error)
            .to_string());
    }
    if value["user_code"].as_str().unwrap_or("").is_empty()
        || value["device_code"].as_str().unwrap_or("").is_empty()
    {
        return Err("Microsoft не выдал код устройства".into());
    }
    Ok(value)
}

#[cfg(windows)]
async fn redeem_authorization_code(code: &str, verifier: &str) -> Result<(String, String), String> {
    let response = http()
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/token")
        .form(&[
            ("client_id", MS_CLIENT_ID),
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", "https://login.live.com/oauth20_desktop.srf"),
            ("code_verifier", verifier),
        ])
        .send()
        .await
        .map_err(|e| net_err(&e))?;
    let value: Value = response.json().await.map_err(|e| e.to_string())?;
    let Some(access) = value["access_token"].as_str().filter(|t| !t.is_empty()) else {
        return Err(refusal(&value));
    };
    let refresh = value["refresh_token"].as_str().unwrap_or_default();
    if refresh.is_empty() {
        return Err("Microsoft не выдала refresh token".into());
    }
    Ok((access.into(), refresh.into()))
}

#[cfg(windows)]
pub async fn ms_webview_login(app: tauri::AppHandle) -> Result<Value, String> {
    let grant = crate::oauth_window::authorize(app, MS_CLIENT_ID).await?;
    let (access, refresh) = redeem_authorization_code(&grant.code, &grant.verifier).await?;
    let value = xbox_chain(&access).await?;
    let token = value["token"].as_str().unwrap_or_default().to_string();
    if token.is_empty() {
        return Err("Minecraft не выдал токен".into());
    }
    let device_code = format!(
        "{WEBVIEW_LOGIN_PREFIX}{}:{}",
        std::process::id(),
        crate::now_ms()
    );
    let result = serde_json::json!({
        "status": "ok",
        "nick": value["nick"].as_str().unwrap_or_default(),
        "uuid": value["uuid"].as_str().unwrap_or_default(),
        "xuid": value["xuid"].as_str().unwrap_or_default(),
        "expires_in": value["expires_in"].as_i64().unwrap_or(86400),
    });
    let mut waiting = pending().lock().unwrap_or_else(|e| e.into_inner());
    waiting.retain(|_, p| p.at.elapsed() < PENDING_TTL);
    waiting.insert(
        device_code.clone(),
        Pending {
            token,
            refresh,
            at: Instant::now(),
            result: Some(result),
        },
    );
    drop(waiting);
    *native_browser_block()
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(Instant::now());
    Ok(serde_json::json!({
        "device_code": device_code,
        "user_code": "",
        "verification_uri": "https://www.microsoft.com/link",
        "interval": 0,
    }))
}

pub async fn ms_device_poll(device_code: String) -> Result<Value, String> {
    let mut map = grants().lock().await;
    map.retain(|_, g| g.at.elapsed() < GRANT_TTL);
    let grant = match map.get(&device_code) {
        Some(g) => g.clone(),
        None => match redeem_device_code(&device_code).await? {
            None => return Ok(serde_json::json!({ "status": "pending" })),
            Some((access, refresh)) => {
                let grant = Grant {
                    access,
                    refresh,
                    at: Instant::now(),
                };
                map.insert(device_code.clone(), grant.clone());
                grant
            }
        },
    };
    drop(map);
    let mut result = xbox_chain(&grant.access).await?;
    result["refresh_token"] = Value::String(grant.refresh);
    Ok(result)
}

async fn redeem_device_code(device_code: &str) -> Result<Option<(String, String)>, String> {
    let response = http()
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/token")
        .form(&[
            ("client_id", MS_CLIENT_ID),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ("device_code", device_code),
        ])
        .send()
        .await
        .map_err(|e| net_err(&e))?;
    let value: Value = response.json().await.map_err(|e| e.to_string())?;
    if let Some(error) = value["error"].as_str() {
        if error == "authorization_pending" || error == "slow_down" {
            return Ok(None);
        }
        return Err(value["error_description"]
            .as_str()
            .unwrap_or(error)
            .to_string());
    }
    let access = value["access_token"]
        .as_str()
        .ok_or("нет токена Microsoft")?
        .to_string();
    let refresh = value["refresh_token"].as_str().unwrap_or("").to_string();
    Ok(Some((access, refresh)))
}

pub async fn xbox_chain(ms_token: &str) -> Result<Value, String> {
    let xbl: Value = http()
        .post("https://user.auth.xboxlive.com/user/authenticate")
        .json(&serde_json::json!({
            "Properties": {
                "AuthMethod": "RPS",
                "SiteName": "user.auth.xboxlive.com",
                "RpsTicket": format!("d={ms_token}")
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT"
        }))
        .send()
        .await
        .map_err(|e| net_err(&e))?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let xbl_token = xbl["Token"]
        .as_str()
        .ok_or("Xbox Live отказал")?
        .to_string();
    let uhs = xbl["DisplayClaims"]["xui"][0]["uhs"]
        .as_str()
        .ok_or("Xbox Live не вернул uhs")?
        .to_string();

    let xsts: Value = http()
        .post("https://xsts.auth.xboxlive.com/xsts/authorize")
        .json(&serde_json::json!({
            "Properties": { "SandboxId": "RETAIL", "UserTokens": [xbl_token] },
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT"
        }))
        .send()
        .await
        .map_err(|e| net_err(&e))?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let xsts_token = match xsts["Token"].as_str() {
        Some(token) => token.to_string(),
        None => return Err(xsts_error_text(xsts["XErr"].as_u64())),
    };
    let xuid = xsts["DisplayClaims"]["xui"][0]["xid"]
        .as_str()
        .unwrap_or("")
        .to_string();

    let identity = serde_json::json!({
        "identityToken": format!("XBL3.0 x={uhs};{xsts_token}")
    });
    let mut mc = Value::Null;
    let mut mc_status = 0u16;
    for attempt in 0..3u64 {
        let response = http()
            .post("https://api.minecraftservices.com/authentication/login_with_xbox")
            .json(&identity)
            .send()
            .await
            .map_err(|e| net_err(&e))?;
        mc_status = response.status().as_u16();
        mc = response.json().await.unwrap_or(Value::Null);
        if mc["access_token"].as_str().is_some() || !(mc_status == 429 || mc_status >= 500) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(1500 * (attempt + 1))).await;
    }
    let mc_token = match mc["access_token"].as_str() {
        Some(token) => token.to_string(),
        None if mc_status == 429 => {
            return Err(
                "Minecraft временно ограничил запросы (HTTP 429) — подожди минуту и повтори".into(),
            )
        }
        None if mc_status >= 500 => {
            return Err(format!(
                "Серверы Minecraft сейчас недоступны (HTTP {mc_status}) — повтори позже"
            ))
        }
        None => return Err(format!("Minecraft отказал во входе (HTTP {mc_status})")),
    };
    let expires_in = mc["expires_in"].as_i64().unwrap_or(86400);

    let mut profile = Value::Null;
    let mut profile_status = 0u16;
    for attempt in 0..3u64 {
        let response = http()
            .get("https://api.minecraftservices.com/minecraft/profile")
            .bearer_auth(&mc_token)
            .send()
            .await
            .map_err(|e| net_err(&e))?;
        profile_status = response.status().as_u16();
        profile = response.json().await.unwrap_or(Value::Null);
        if profile["name"].as_str().is_some() || !(profile_status == 429 || profile_status >= 500) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(1500 * (attempt + 1))).await;
    }
    let nick = match profile["name"].as_str() {
        Some(nick) => nick.to_string(),
        None if profile_status == 404 => {
            return Err("Нет лицензии Minecraft Java Edition на этом аккаунте Microsoft. Если она есть (в том числе по Game Pass), войди тем же аккаунтом на minecraft.net и создай профиль игрока".into())
        }
        None if profile_status == 429 => {
            return Err("Minecraft временно ограничил запросы (HTTP 429) — подожди минуту и повтори".into())
        }
        None if profile_status >= 500 => {
            return Err(format!("Серверы Minecraft сейчас недоступны (HTTP {profile_status}) — повтори позже"))
        }
        None => return Err(format!("Профиль Minecraft не получен (HTTP {profile_status})")),
    };

    Ok(serde_json::json!({
        "status": "ok",
        "nick": nick,
        "uuid": profile["id"].as_str().unwrap_or(""),
        "xuid": xuid,
        "expires_in": expires_in,
        "token": mc_token
    }))
}

fn xsts_error_text(code: Option<u64>) -> String {
    match code {
        Some(2148916233) => "У этого аккаунта Microsoft нет профиля Xbox. Зайди на minecraft.net этим аккаунтом, создай профиль и повтори".into(),
        Some(2148916235) => "Xbox недоступен в стране этого аккаунта".into(),
        Some(2148916236) | Some(2148916237) => "Аккаунту нужна проверка возраста на xbox.com, после неё повтори вход".into(),
        Some(2148916238) => "Детский аккаунт Microsoft: взрослый должен добавить его в семью на account.microsoft.com/family и разрешить онлайн-игру".into(),
        Some(code) => format!("XSTS отказал (код {code})"),
        None => "XSTS отказал (нет Xbox-профиля?)".into(),
    }
}

pub async fn ms_validate(token: String) -> Result<Value, String> {
    let response = http()
        .get("https://api.minecraftservices.com/minecraft/profile")
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| net_err(&e))?;
    let status = response.status();
    let value: Value = response.json().await.unwrap_or(Value::Null);
    Ok(serde_json::json!({
        "ok": status.is_success() && !value["name"].as_str().unwrap_or("").is_empty(),
        "expired": status.as_u16() == 401,
        "nick": value["name"].as_str().unwrap_or(""),
        "uuid": value["id"].as_str().unwrap_or("")
    }))
}

pub async fn ms_profile(account_id: &str) -> Result<Value, String> {
    let id = valid_id(account_id)?;
    let mut status = 0u16;
    let mut value = Value::Null;
    for attempt in 0..2 {
        let token = mc_token(id).ok_or("Нет сохранённой сессии Microsoft")?;
        let response = http()
            .get("https://api.minecraftservices.com/minecraft/profile")
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| net_err(&e))?;
        status = response.status().as_u16();
        value = response.json().await.unwrap_or(Value::Null);
        if status != 401 || attempt == 1 || ms_session_refresh(id).await.is_err() {
            break;
        }
    }
    if !(200..300).contains(&status) {
        return Err(format!("Профиль Minecraft не получен (HTTP {status})"));
    }
    let https = |url: &str| url.replacen("http://", "https://", 1);
    let capes = value["capes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|cape| {
            let url = cape["url"].as_str()?;
            Some(serde_json::json!({
                "id": cape["id"].as_str().unwrap_or(""),
                "alias": cape["alias"].as_str().unwrap_or(""),
                "url": https(url),
                "active": cape["state"]
                    .as_str()
                    .is_some_and(|state| state.eq_ignore_ascii_case("ACTIVE")),
            }))
        })
        .collect::<Vec<_>>();
    let active_skin = value["skins"]
        .as_array()
        .and_then(|list| {
            list.iter()
                .find(|item| item["state"].as_str() == Some("ACTIVE"))
                .or_else(|| list.first())
        });
    let skin = active_skin.and_then(|item| item["url"].as_str()).map(https);
    let slim = active_skin
        .and_then(|item| item["variant"].as_str())
        .is_some_and(|variant| variant.eq_ignore_ascii_case("slim"));
    Ok(serde_json::json!({
        "uuid": value["id"].as_str().unwrap_or(""),
        "nick": value["name"].as_str().unwrap_or(""),
        "skin": skin,
        "slim": slim,
        "capes": capes,
    }))
}

async fn with_ms_token<F>(account_id: &str, mut build: F) -> Result<reqwest::Response, String>
where
    F: FnMut(&str) -> reqwest::RequestBuilder,
{
    let id = valid_id(account_id)?;
    let mut last = None;
    for attempt in 0..2 {
        let token = mc_token(id).ok_or("Нет сохранённой сессии Microsoft")?;
        let response = build(&token).send().await.map_err(|e| net_err(&e))?;
        if response.status().as_u16() == 401 && attempt == 0 && ms_session_refresh(id).await.is_ok() {
            continue;
        }
        last = Some(response);
        break;
    }
    last.ok_or_else(|| "Minecraft отказал (HTTP 401)".to_string())
}

fn ms_api_error(status: reqwest::StatusCode) -> String {
    match status.as_u16() {
        401 => "Сессия Microsoft истекла — войди заново".into(),
        403 => "Minecraft запретил это действие для аккаунта".into(),
        429 => "Minecraft временно ограничил запросы (HTTP 429) — подожди минуту".into(),
        code if code >= 500 => format!("Серверы Minecraft сейчас недоступны (HTTP {code})"),
        code => format!("Minecraft отказал (HTTP {code})"),
    }
}

pub async fn ms_upload_skin(
    account_id: &str,
    png_base64: &str,
    slim: bool,
) -> Result<Value, String> {
    let raw = png_base64.trim();
    let payload = raw
        .split_once(',')
        .map(|(_, rest)| rest)
        .unwrap_or(raw);
    let clean: String = payload.chars().filter(|c| !c.is_whitespace()).collect();
    let png = STANDARD
        .decode(clean)
        .map_err(|_| "Некорректный PNG-скин".to_string())?;
    const PNG_SIG: [u8; 8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if png.len() < 33 || png.len() > 2 * 1024 * 1024 || png[..8] != PNG_SIG {
        return Err("Нужен PNG-скин 64×64".into());
    }
    let variant = if slim { "slim" } else { "classic" };
    let boundary = format!("----EpochSkin{:x}", crate::now_ms());
    let mut body = Vec::new();
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"variant\"\r\n\r\n{variant}\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"skin.png\"\r\nContent-Type: image/png\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(&png);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
    let content_type = format!("multipart/form-data; boundary={boundary}");
    let response = with_ms_token(account_id, |token| {
        http()
            .post("https://api.minecraftservices.com/minecraft/profile/skins")
            .bearer_auth(token)
            .header("Content-Type", content_type.as_str())
            .body(body.clone())
    })
    .await?;
    let status = response.status();
    if !status.is_success() {
        return Err(ms_api_error(status));
    }
    let value: Value = response.json().await.unwrap_or(Value::Null);
    let skin = value["skins"]
        .as_array()
        .and_then(|list| {
            list.iter()
                .find(|item| item["state"].as_str() == Some("ACTIVE"))
                .or_else(|| list.first())
        })
        .and_then(|item| item["url"].as_str())
        .map(|url| url.replacen("http://", "https://", 1));
    Ok(serde_json::json!({ "skin": skin }))
}

pub async fn mc_textures(query: &str) -> Result<Value, String> {
    let query = query.trim();
    if query.is_empty() || query.len() > 64 {
        return Err("Профиль не найден".into());
    }
    let clean = query.replace('-', "");
    let uuid = if clean.len() == 32 && clean.chars().all(|c| c.is_ascii_hexdigit()) {
        clean.to_ascii_lowercase()
    } else {
        let response = http()
            .get(format!(
                "https://api.mojang.com/users/profiles/minecraft/{}",
                query
            ))
            .send()
            .await
            .map_err(|e| net_err(&e))?;
        if !response.status().is_success() {
            return Err("Профиль не найден".into());
        }
        let value: Value = response
            .json()
            .await
            .map_err(|_| "Профиль не найден".to_string())?;
        value["id"]
            .as_str()
            .ok_or_else(|| "Профиль не найден".to_string())?
            .to_string()
    };
    let response = http()
        .get(format!(
            "https://sessionserver.mojang.com/session/minecraft/profile/{}",
            uuid
        ))
        .send()
        .await
        .map_err(|e| net_err(&e))?;
    if !response.status().is_success() {
        return Err("Профиль не найден".into());
    }
    let profile: Value = response.json().await.map_err(|e| e.to_string())?;
    let raw = profile["properties"]
        .as_array()
        .and_then(|list| {
            list.iter()
                .find(|item| item["name"].as_str() == Some("textures"))
                .or_else(|| list.first())
        })
        .and_then(|item| item["value"].as_str())
        .ok_or_else(|| "Нет текстур в профиле".to_string())?;
    let decoded = STANDARD
        .decode(raw)
        .map_err(|_| "Битые текстуры профиля".to_string())?;
    let textures: Value = serde_json::from_slice(&decoded).map_err(|e| e.to_string())?;
    let skin = &textures["textures"]["SKIN"];
    let https = |url: Option<&str>| {
        url.map(|value| Value::String(value.replacen("http://", "https://", 1)))
            .unwrap_or(Value::Null)
    };
    Ok(serde_json::json!({
        "uuid": uuid,
        "nick": profile["name"].as_str().unwrap_or(""),
        "skin": https(skin["url"].as_str()),
        "cape": https(textures["textures"]["CAPE"]["url"].as_str()),
        "slim": skin["metadata"]["model"].as_str().unwrap_or("") == "slim",
    }))
}

pub async fn ms_reset_skin(account_id: &str) -> Result<Value, String> {
    let response = with_ms_token(account_id, |token| {
        http()
            .delete("https://api.minecraftservices.com/minecraft/profile/skins")
            .bearer_auth(token)
    })
    .await?;
    let status = response.status();
    if !status.is_success() {
        return Err(ms_api_error(status));
    }
    Ok(serde_json::json!({ "ok": true }))
}

pub async fn ms_set_cape(account_id: &str, cape_id: &str) -> Result<Value, String> {
    let cape = cape_id.trim().to_string();
    if cape.len() > 128 {
        return Err("Некорректный плащ".into());
    }
    let response = with_ms_token(account_id, |token| {
        let url = "https://api.minecraftservices.com/minecraft/profile/capes/active";
        if cape.is_empty() {
            http().delete(url).bearer_auth(token)
        } else {
            let body = serde_json::json!({ "capeId": cape });
            http().put(url).bearer_auth(token).json(&body)
        }
    })
    .await?;
    let status = response.status();
    if !status.is_success() {
        return Err(ms_api_error(status));
    }
    Ok(serde_json::json!({ "ok": true }))
}

const GRANT_GONE: [&str; 8] = [
    "aadsts70000",
    "aadsts70008",
    "aadsts700082",
    "aadsts700084",
    "aadsts50173",
    "aadsts50076",
    "aadsts50079",
    "aadsts50034",
];

fn grant_gone(text: &str) -> bool {
    let lower = text.to_lowercase();
    GRANT_GONE.iter().any(|code| {
        lower
            .match_indices(code)
            .any(|(i, m)| !lower[i + m.len()..].starts_with(|c: char| c.is_ascii_digit()))
    })
}

fn needs_relogin(error: &str) -> bool {
    let lower = error.to_lowercase();
    lower.contains("invalid_grant") || lower.contains("истекла") || grant_gone(&lower)
}

fn refusal(value: &Value) -> String {
    let code = value["error"]
        .as_str()
        .filter(|c| !c.is_empty())
        .unwrap_or("no_access_token");
    let description: String = value["error_description"]
        .as_str()
        .unwrap_or("")
        .lines()
        .next()
        .unwrap_or("")
        .chars()
        .take(200)
        .collect();
    if code == "invalid_grant" || code == "interaction_required" || grant_gone(&description) {
        "Сессия Microsoft истекла — войди заново".into()
    } else {
        format!("microsoft token refresh refused ({code}): {description}")
    }
}

async fn refresh_ms_token(refresh_token: &str) -> Result<(String, String), String> {
    let response = http()
        .post("https://login.microsoftonline.com/consumers/oauth2/v2.0/token")
        .form(&[
            ("client_id", MS_CLIENT_ID),
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_token),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await
        .map_err(|e| net_err(&e))?;
    let value: Value = response.json().await.map_err(|e| e.to_string())?;
    let Some(access) = value["access_token"].as_str() else {
        return Err(refusal(&value));
    };
    let new_refresh = value["refresh_token"]
        .as_str()
        .filter(|t| !t.is_empty())
        .unwrap_or(refresh_token)
        .to_string();
    Ok((access.to_string(), new_refresh))
}

fn stash(device_code: String, token: String, refresh: String) {
    let mut map = pending().lock().unwrap_or_else(|e| e.into_inner());
    map.retain(|_, p| p.at.elapsed() < PENDING_TTL);
    map.insert(
        device_code,
        Pending {
            token,
            refresh,
            at: Instant::now(),
            #[cfg(windows)]
            result: None,
        },
    );
}

fn take(device_code: &str) -> Option<Pending> {
    pending()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(device_code)
}

fn keep_tokens(device_code: String, mut value: Value) -> Value {
    if value["status"].as_str() != Some("ok") {
        return value;
    }
    let token = value["token"].as_str().unwrap_or_default().to_string();
    let refresh = value["refresh_token"]
        .as_str()
        .unwrap_or_default()
        .to_string();
    if let Some(object) = value.as_object_mut() {
        object.remove("token");
        object.remove("refresh_token");
    }
    stash(device_code, token, refresh);
    value
}

pub async fn ms_login_poll(device_code: String) -> Result<Value, String> {
    #[cfg(windows)]
    if device_code.starts_with(WEBVIEW_LOGIN_PREFIX) {
        let result = pending()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&device_code)
            .and_then(|p| p.result.clone())
            .ok_or("вход Microsoft не найден — начни заново")?;
        *native_browser_block()
            .lock()
            .unwrap_or_else(|e| e.into_inner()) = None;
        return Ok(result);
    }
    let value = ms_device_poll(device_code.clone()).await?;
    Ok(keep_tokens(device_code, value))
}

pub fn ms_login_commit(device_code: &str, account_id: &str) -> Result<(), String> {
    let id = valid_id(account_id)?;
    let pending = take(device_code).ok_or("вход Microsoft не найден — начни заново")?;
    let mut pairs = vec![(token_key(id), pending.token)];
    if !pending.refresh.is_empty() {
        pairs.push((refresh_key(id), pending.refresh));
    }
    #[cfg(windows)]
    {
        *native_browser_block()
            .lock()
            .unwrap_or_else(|e| e.into_inner()) = None;
    }
    secrets::set_many(pairs)
}

fn refresh_lock(account_id: &str) -> std::sync::Arc<tokio::sync::Mutex<()>> {
    static LOCKS: OnceLock<Mutex<HashMap<String, std::sync::Arc<tokio::sync::Mutex<()>>>>> =
        OnceLock::new();
    let locks = LOCKS.get_or_init(|| Mutex::new(HashMap::new()));
    let mut map = locks.lock().unwrap_or_else(|e| e.into_inner());
    map.entry(account_id.to_string()).or_default().clone()
}

pub async fn ms_session_refresh(account_id: &str) -> Result<Value, String> {
    let id = valid_id(account_id)?;
    let lock = refresh_lock(id);
    let _guard = lock.lock().await;
    let Some(refresh) = secrets::get(&refresh_key(id)).filter(|t| !t.is_empty()) else {
        return Ok(serde_json::json!({ "status": "none" }));
    };
    let (ms_token, next) = match refresh_ms_token(&refresh).await {
        Ok(pair) => pair,
        Err(error) if needs_relogin(&error) => {
            forget(id)?;
            return Ok(serde_json::json!({ "status": "relogin" }));
        }
        Err(error) => return Err(error),
    };
    if next != refresh {
        if let Err(error) = secrets::set_many(vec![(refresh_key(id), next.clone())]) {
            eprintln!("[ms] rotated refresh token was not saved: {error}");
        }
    }
    match xbox_chain(&ms_token).await {
        Ok(value) => {
            let token = value["token"].as_str().unwrap_or_default().to_string();
            if token.is_empty() {
                return Ok(serde_json::json!({ "status": "unavailable" }));
            }
            secrets::set_many(vec![(token_key(id), token), (refresh_key(id), next)])?;
            Ok(serde_json::json!({
                "status": "ok",
                "nick": value["nick"].as_str().unwrap_or_default(),
                "uuid": value["uuid"].as_str().unwrap_or_default(),
                "xuid": value["xuid"].as_str().unwrap_or_default(),
                "expires_in": value["expires_in"].as_i64().unwrap_or(86400)
            }))
        }
        Err(error) if needs_relogin(&error) => {
            forget(id)?;
            Ok(serde_json::json!({ "status": "relogin" }))
        }
        Err(error) => Err(error),
    }
}

pub async fn ms_session_validate(account_id: &str) -> Result<Value, String> {
    let id = valid_id(account_id)?;
    let Some(token) = mc_token(id) else {
        return Ok(serde_json::json!({ "status": "none" }));
    };
    let value = ms_validate(token).await?;
    if value["ok"].as_bool().unwrap_or(false) {
        return Ok(serde_json::json!({
            "status": "ok",
            "nick": value["nick"].as_str().unwrap_or_default(),
            "uuid": value["uuid"].as_str().unwrap_or_default()
        }));
    }
    if value["expired"].as_bool().unwrap_or(false) {
        secrets::delete(&token_key(id))?;
        return Ok(serde_json::json!({ "status": "expired" }));
    }
    Ok(serde_json::json!({ "status": "unavailable" }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_epoch_yggdrasil_profile() {
        let value = serde_json::json!({
            "accessToken": "token123",
            "selectedProfile": { "id": "f4e354a5aa9940508e57cc271b5372e9", "name": "siiam96" }
        });
        let (token, uuid, name) = parse_epoch_token(&value).expect("valid token response");
        assert_eq!(token, "token123");
        assert_eq!(uuid, "f4e354a5aa9940508e57cc271b5372e9");
        assert_eq!(name, "siiam96");
    }

    #[test]
    fn rejects_incomplete_epoch_yggdrasil_profile() {
        let value = serde_json::json!({ "accessToken": "token123", "selectedProfile": { "id": "bad" } });
        assert!(parse_epoch_token(&value).is_err());
    }
}
