use serde_json::json;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

static SESSION_SEQ: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn new_session_id(pid: u32) -> String {
    let seq = SESSION_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("pt-{}-{}-{}", now_ms(), pid, seq)
}

#[cfg(windows)]
fn active_window_is(pid: u32) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_null() {
        return false;
    }
    let mut owner = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, &mut owner) };
    owner == pid
}

#[cfg(target_os = "macos")]
fn active_window_is(pid: u32) -> bool {
    use objc2_app_kit::NSWorkspace;
    let workspace = NSWorkspace::sharedWorkspace();
    workspace
        .frontmostApplication()
        .map(|app| app.processIdentifier() as u32 == pid)
        .unwrap_or(false)
}

#[cfg(target_os = "linux")]
fn active_window_is(pid: u32) -> bool {
    fn command_output(program: &str, args: &[&str]) -> Option<String> {
        let out = crate::hidden_command(program).args(args).output().ok()?;
        if !out.status.success() {
            return None;
        }
        Some(String::from_utf8_lossy(&out.stdout).to_string())
    }
    let root = match command_output("xprop", &["-root", "_NET_ACTIVE_WINDOW"]) {
        Some(value) => value,
        None => return true,
    };
    let window = match root.split_whitespace().last() {
        Some(value) if value.starts_with("0x") => value.to_string(),
        _ => return true,
    };
    let owner = command_output("xprop", &["-id", &window, "_NET_WM_PID"])
        .and_then(|value| {
            value
                .split_whitespace()
                .last()
                .and_then(|part| part.parse::<u32>().ok())
        });
    match owner {
        Some(owner) => owner == pid,
        None => true,
    }
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
fn active_window_is(_pid: u32) -> bool {
    true
}

pub fn game_window_active(pid: u32) -> bool {
    active_window_is(pid)
}

pub struct SessionReporter {
    session_id: String,
    build: String,
    mc: String,
    account_kind: String,
    account_uuid: String,
    account_nick: String,
    active_seconds: u64,
    fraction: f64,
    sent_seconds: u64,
    last_sent_at: Instant,
}

impl SessionReporter {
    pub fn new(
        pid: u32,
        build: String,
        mc: String,
        account_kind: String,
        account_uuid: String,
        account_nick: String,
    ) -> Self {
        Self {
            session_id: new_session_id(pid),
            build,
            mc,
            account_kind,
            account_uuid,
            account_nick,
            active_seconds: 0,
            fraction: 0.0,
            sent_seconds: 0,
            last_sent_at: Instant::now(),
        }
    }

    pub fn add_seconds(&mut self, seconds: f64) {
        if seconds.is_finite() && seconds > 0.0 {
            self.fraction += seconds;
            let whole = self.fraction.floor();
            if whole >= 1.0 {
                self.active_seconds = self.active_seconds.saturating_add(whole as u64);
                self.fraction -= whole;
            }
        }
    }

    fn spawn_send(&mut self, final_flush: bool) {
        let Some(token) = crate::secrets::get("epoch:token") else {
            return;
        };
        let payload = json!({
            "sessionId": self.session_id,
            "activeSeconds": self.active_seconds,
            "build": self.build,
            "mc": self.mc,
            "final": final_flush,
            "account": {
                "kind": self.account_kind,
                "uuid": self.account_uuid,
                "nick": self.account_nick,
            }
        });
        self.sent_seconds = self.active_seconds;
        self.last_sent_at = Instant::now();
        tauri::async_runtime::spawn(async move {
            let _ = crate::api_client()
                .post(crate::api_url("/launcher/playtime"))
                .bearer_auth(token)
                .timeout(Duration::from_secs(15))
                .json(&payload)
                .send()
                .await;
        });
    }

    pub fn flush_if_due(&mut self, force: bool) {
        if self.active_seconds.saturating_sub(self.sent_seconds) == 0 {
            return;
        }
        let due = force
            || self.active_seconds.saturating_sub(self.sent_seconds) >= 15
            || self.last_sent_at.elapsed() >= Duration::from_secs(30);
        if due {
            self.spawn_send(force);
        }
    }
}
