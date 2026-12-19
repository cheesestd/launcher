//! Discord Rich Presence over the local Discord IPC socket.
//!
//! The socket is owned by a worker thread and is never touched by the UI
//! thread: a Discord client that hangs or a stuck local pipe must not freeze
//! the launcher window. Jobs carry a deadline and a worker that stops
//! answering is replaced a bounded number of times.

use discord_rich_presence::{activity, activity::ActivityType, DiscordIpc, DiscordIpcClient};
use serde_json::json;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// Public Discord application id (not a secret). Can be overridden with
/// `EPOCH_DISCORD_APP_ID`.
const DEFAULT_APP_ID: &str = "1583892438982861063";
const SITE_URL: &str = "https://cheesestd.xyz";
const RETRY_AFTER: Duration = Duration::from_secs(30);
const WAIT: Duration = Duration::from_millis(1200);
const OP_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_RESPAWNS: u64 = 3;

fn app_id() -> String {
    std::env::var("EPOCH_DISCORD_APP_ID").unwrap_or_else(|_| DEFAULT_APP_ID.to_string())
}

#[derive(Clone, Default, Debug)]
pub struct Presence {
    pub details: String,
    pub state: String,
    pub playing: bool,
    pub large_image: String,
    pub large_text: String,
}

enum Work {
    Set(Box<Presence>),
    Reconnect,
    Clear,
}

struct Job {
    work: Work,
    done: Option<tokio::sync::oneshot::Sender<()>>,
}

#[derive(serde::Serialize)]
pub struct DiscordStatus {
    pub connected: bool,
    pub app_id: String,
    pub last_error: String,
    pub last_activity: String,
    #[serde(rename = "userId")]
    pub user_id: String,
}

static TX: Mutex<Option<Sender<Job>>> = Mutex::new(None);
static GENERATION: AtomicU64 = AtomicU64::new(0);
static RESPAWNS: AtomicU64 = AtomicU64::new(0);
static BUSY_SINCE: AtomicU64 = AtomicU64::new(0);
static CONNECTED: AtomicBool = AtomicBool::new(false);
static VISIBLE: AtomicBool = AtomicBool::new(false);
static LAST_TRY: Mutex<Option<Instant>> = Mutex::new(None);
static LAST_ERROR: Mutex<String> = Mutex::new(String::new());
static LAST_OK: Mutex<String> = Mutex::new(String::new());
static USER_ID: Mutex<String> = Mutex::new(String::new());

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn note_err(msg: String) {
    *lock(&LAST_ERROR) = msg;
}

fn started() -> Instant {
    static START: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
    *START.get_or_init(Instant::now)
}

fn now_ms() -> u64 {
    started().elapsed().as_millis() as u64 + 1
}

pub fn status() -> DiscordStatus {
    DiscordStatus {
        connected: CONNECTED.load(Ordering::SeqCst),
        app_id: app_id(),
        last_error: lock(&LAST_ERROR).clone(),
        last_activity: lock(&LAST_OK).clone(),
        user_id: if VISIBLE.load(Ordering::SeqCst) {
            lock(&USER_ID).clone()
        } else {
            String::new()
        },
    }
}

fn is_stuck(busy_since: u64, now: u64, timeout: Duration) -> bool {
    busy_since != 0 && now.saturating_sub(busy_since) >= timeout.as_millis() as u64
}

fn spawn_worker(generation: u64, rx: Receiver<Job>) {
    let _ = std::thread::Builder::new()
        .name("discord-ipc".into())
        .spawn(move || worker(generation, rx));
}

async fn submit(work: Work) {
    let (tx, rx) = tokio::sync::oneshot::channel();
    if !enqueue(Job { work, done: Some(tx) }) {
        return;
    }
    let _ = tokio::time::timeout(WAIT, rx).await;
}

fn enqueue(job: Job) -> bool {
    let mut guard = lock(&TX);
    if is_stuck(BUSY_SINCE.load(Ordering::SeqCst), now_ms(), OP_TIMEOUT) {
        if RESPAWNS.fetch_add(1, Ordering::SeqCst) >= MAX_RESPAWNS {
            note_err("Discord не отвечает: активность отключена до перезапуска лаунчера".into());
            CONNECTED.store(false, Ordering::SeqCst);
            VISIBLE.store(false, Ordering::SeqCst);
            *guard = None;
            return false;
        }
        note_err("Discord не отвечает: соединение пересоздаётся".into());
        GENERATION.fetch_add(1, Ordering::SeqCst);
        BUSY_SINCE.store(0, Ordering::SeqCst);
        CONNECTED.store(false, Ordering::SeqCst);
        VISIBLE.store(false, Ordering::SeqCst);
        *lock(&LAST_TRY) = None;
        *guard = None;
    }
    if guard.is_none() {
        if RESPAWNS.load(Ordering::SeqCst) > MAX_RESPAWNS {
            return false;
        }
        let (tx, rx) = mpsc::channel();
        spawn_worker(GENERATION.load(Ordering::SeqCst), rx);
        *guard = Some(tx);
    }
    match guard.as_ref() {
        Some(tx) => match tx.send(job) {
            Ok(()) => true,
            Err(_) => {
                *guard = None;
                false
            }
        },
        None => false,
    }
}

pub async fn set_activity(presence: Presence) {
    submit(Work::Set(Box::new(presence))).await;
}

pub async fn reconnect() {
    submit(Work::Reconnect).await;
}

pub async fn clear() {
    submit(Work::Clear).await;
}

fn worker(generation: u64, rx: Receiver<Job>) {
    let mut client: Option<DiscordIpcClient> = None;
    let mut since: Option<i64> = None;
    while let Ok(mut job) = rx.recv() {
        if GENERATION.load(Ordering::SeqCst) != generation {
            return;
        }
        BUSY_SINCE.store(now_ms(), Ordering::SeqCst);
        match job.work {
            Work::Set(presence) => apply(&mut client, &mut since, &presence),
            Work::Reconnect => {
                *lock(&LAST_TRY) = None;
                let presence = Presence {
                    details: "In launcher".into(),
                    state: "Epoch Launcher".into(),
                    ..Presence::default()
                };
                apply(&mut client, &mut since, &presence);
            }
            Work::Clear => {
                if let Some(c) = client.as_mut() {
                    let _ = c.clear_activity();
                }
                since = None;
                VISIBLE.store(false, Ordering::SeqCst);
            }
        }
        if GENERATION.load(Ordering::SeqCst) != generation {
            return;
        }
        BUSY_SINCE.store(0, Ordering::SeqCst);
        if let Some(done) = job.done.take() {
            let _ = done.send(());
        }
    }
}

fn ensure_connected(client: &mut Option<DiscordIpcClient>) -> bool {
    if client.is_some() {
        return true;
    }
    let id = app_id();
    if id.trim().is_empty() {
        return false;
    }
    {
        let mut last = lock(&LAST_TRY);
        if let Some(t) = *last {
            if t.elapsed() < RETRY_AFTER {
                return false;
            }
        }
        *last = Some(Instant::now());
    }
    match DiscordIpcClient::new(&id) {
        Ok(mut c) => match handshake(&mut c, &id) {
            Ok(user) => {
                *lock(&USER_ID) = user;
                CONNECTED.store(true, Ordering::SeqCst);
                *client = Some(c);
                true
            }
            Err(e) => {
                lock(&USER_ID).clear();
                CONNECTED.store(false, Ordering::SeqCst);
                VISIBLE.store(false, Ordering::SeqCst);
                note_err(format!("нет соединения с Discord: {}", e));
                false
            }
        },
        Err(e) => {
            note_err(format!("клиент не создан: {}", e));
            false
        }
    }
}

fn drop_client(client: &mut Option<DiscordIpcClient>) {
    if let Some(c) = client.as_mut() {
        let _ = c.close();
    }
    *client = None;
    CONNECTED.store(false, Ordering::SeqCst);
    VISIBLE.store(false, Ordering::SeqCst);
}

fn handshake(c: &mut DiscordIpcClient, id: &str) -> Result<String, Box<dyn std::error::Error>> {
    c.connect_ipc()?;
    c.send(json!({ "v": 1, "client_id": id }), 0)?;
    let (_, val) = c.recv()?;
    Ok(val["data"]["user"]["id"].as_str().unwrap_or_default().to_string())
}

fn apply(client: &mut Option<DiscordIpcClient>, since: &mut Option<i64>, p: &Presence) {
    if !ensure_connected(client) {
        return;
    }
    if p.playing {
        if since.is_none() {
            *since = Some(
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0),
            );
        }
    } else {
        *since = None;
    }

    let big = if p.large_image.starts_with("https://") {
        p.large_image.as_str()
    } else {
        "logo"
    };
    let big_text = if p.large_text.is_empty() {
        "Epoch Launcher"
    } else {
        p.large_text.as_str()
    };
    let mut act = activity::Activity::new()
        .activity_type(ActivityType::Playing)
        .details(&p.details)
        .assets(
            activity::Assets::new()
                .large_image(big)
                .large_text(big_text),
        )
        .buttons(vec![activity::Button::new("Download launcher", SITE_URL)]);
    if !p.state.is_empty() {
        act = act.state(&p.state);
    }
    if let Some(ts) = *since {
        act = act.timestamps(activity::Timestamps::new().start(ts));
    }

    if let Err(e) = client.as_mut().map(|c| c.set_activity(act)).unwrap_or(Ok(())) {
        note_err(format!("активность не поставилась: {}", e));
        drop_client(client);
        return;
    }
    match client.as_mut().map(|c| c.recv()) {
        Some(Ok((_, val))) => {
            if val["evt"].as_str() == Some("ERROR") {
                VISIBLE.store(false, Ordering::SeqCst);
                note_err(format!(
                    "Discord отклонил активность: {}",
                    val["data"]["message"].as_str().unwrap_or("?")
                ));
                return;
            }
        }
        Some(Err(e)) => {
            note_err(format!("нет ответа от Discord: {}", e));
            return;
        }
        None => return,
    }
    VISIBLE.store(true, Ordering::SeqCst);
    *lock(&LAST_OK) = if p.state.is_empty() {
        p.details.clone()
    } else {
        format!("{} · {}", p.details, p.state)
    };
    lock(&LAST_ERROR).clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn callers_stop_waiting_before_the_frontend_does() {
        const FRONTEND_WAIT: Duration = Duration::from_millis(2000);
        assert!(WAIT < FRONTEND_WAIT);
        assert!(WAIT < OP_TIMEOUT);
    }

    #[test]
    fn a_worker_is_given_up_on_only_after_the_deadline() {
        let cases: [(u64, u64, bool); 4] = [
            (0, 60_000, false),
            (1_000, 1_500, false),
            (1_000, 11_000, true),
            (1_000, 1_000 + OP_TIMEOUT.as_millis() as u64, true),
        ];
        for (busy_since, now, want) in cases {
            assert_eq!(is_stuck(busy_since, now, OP_TIMEOUT), want);
        }
    }

    #[test]
    fn default_application_id_is_set() {
        assert!(DEFAULT_APP_ID.chars().all(|c| c.is_ascii_digit()));
        assert!(DEFAULT_APP_ID.len() >= 17);
    }
}
