use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use sha2::{Digest, Sha256};
use std::sync::Mutex;
use tauri::WebviewWindowBuilder;
use tauri::{AppHandle, Manager, Url, WebviewUrl};

const LOGIN_LABEL: &str = "microsoft-login";
const AUTHORIZE_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize";
const REDIRECT_URI: &str = "https://login.live.com/oauth20_desktop.srf";

pub struct Authorization {
    pub code: String,
    pub verifier: String,
}

fn random_text(bytes: usize) -> Result<String, String> {
    let mut data = vec![0u8; bytes];
    getrandom::fill(&mut data).map_err(|e| format!("Не удалось создать защищённый вход: {e}"))?;
    Ok(URL_SAFE_NO_PAD.encode(data))
}

fn authorize_url(client_id: &str, state: &str, verifier: &str) -> Result<Url, String> {
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let mut url = Url::parse(AUTHORIZE_URL).map_err(|e| e.to_string())?;
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("response_type", "code")
        .append_pair("redirect_uri", REDIRECT_URI)
        .append_pair("scope", "XboxLive.signin offline_access")
        .append_pair("response_mode", "query")
        .append_pair("prompt", "select_account")
        .append_pair("state", state)
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256");
    Ok(url)
}

fn is_redirect(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str() == Some("login.live.com")
        && url.port_or_known_default() == Some(443)
        && url.path() == "/oauth20_desktop.srf"
}

fn redirect_result(
    url: &Url,
    expected_state: &str,
    verifier: &str,
) -> Result<Authorization, String> {
    let params = url
        .query_pairs()
        .collect::<std::collections::HashMap<_, _>>();
    if let Some(error) = params.get("error") {
        let description = params
            .get("error_description")
            .map(|s| s.as_ref())
            .unwrap_or(error.as_ref());
        return Err(format!("Microsoft: {description}"));
    }
    if params.get("state").map(|s| s.as_ref()) != Some(expected_state) {
        return Err("Microsoft вернула ответ с неизвестным состоянием входа".into());
    }
    let code = params
        .get("code")
        .filter(|code| !code.is_empty())
        .ok_or("Microsoft не вернула код входа")?
        .to_string();
    Ok(Authorization {
        code,
        verifier: verifier.into(),
    })
}

pub async fn authorize(app: AppHandle, client_id: &str) -> Result<Authorization, String> {
    if let Some(previous) = app.get_webview_window(LOGIN_LABEL) {
        previous.close().map_err(|e| e.to_string())?;
    }
    let state = random_text(32)?;
    let verifier = random_text(64)?;
    let url = authorize_url(client_id, &state, &verifier)?;
    let (sender, receiver) = tokio::sync::oneshot::channel();
    let sender = Mutex::new(Some(sender));
    let expected_state = state.clone();

    let mut builder = WebviewWindowBuilder::new(&app, LOGIN_LABEL, WebviewUrl::External(url))
        .title("Вход Microsoft")
        .inner_size(480.0, 720.0)
        .center()
        .focused(true)
        .on_navigation(move |url| {
            if !is_redirect(url) {
                return true;
            }
            let result = redirect_result(url, &expected_state, &verifier);
            if let Some(sender) = sender.lock().unwrap_or_else(|e| e.into_inner()).take() {
                let _ = sender.send(result);
            }
            false
        });
    if let Some(parent) = app.get_webview_window("main") {
        builder = builder.parent(&parent).map_err(|e| e.to_string())?;
    }
    let window = builder.build().map_err(|e| e.to_string())?;
    let result = receiver
        .await
        .map_err(|_| "Вход Microsoft отменён".to_string())?;
    window.close().map_err(|e| e.to_string())?;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_the_registered_desktop_redirect() {
        assert!(is_redirect(&Url::parse(REDIRECT_URI).unwrap()));
        assert!(!is_redirect(
            &Url::parse("https://login.live.com/other?code=x").unwrap()
        ));
        assert!(!is_redirect(
            &Url::parse("https://evil.example/oauth20_desktop.srf?code=x").unwrap()
        ));
    }

    #[test]
    fn checks_state_and_reads_the_authorization_code() {
        let url = Url::parse("https://login.live.com/oauth20_desktop.srf?code=abc&state=expected")
            .unwrap();
        let result = redirect_result(&url, "expected", "verifier").unwrap();
        assert_eq!(result.code, "abc");
        assert_eq!(result.verifier, "verifier");
        assert!(redirect_result(&url, "other", "verifier").is_err());
    }
}
