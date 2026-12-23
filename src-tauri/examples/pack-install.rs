// Headless-проверка установки и запуска: качает Java 21, ваниль 1.21.1,
// NeoForge и пак. С флагом --launch ещё и запускает игру.
// Запуск: cargo run --example pack-install [--launch]
use std::path::PathBuf;

fn main() {
    let launch = std::env::args().any(|a| a == "--launch");
    let root = std::env::var("EPOCH_GAME_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("..").join("build").join("selftest"));
    println!("папка игры: {}", root.display());

    let target = root.clone();
    let result = tauri::async_runtime::block_on(async move {
        epoch_launcher_lib::install::ensure(None, &target).await?;
        let version = epoch_launcher_lib::pack::sync(None, &target).await?;
        Ok::<String, String>(version)
    });
    let version = match result {
        Ok(version) => version,
        Err(e) => {
            eprintln!("ошибка: {e}");
            std::process::exit(1);
        }
    };
    let dir = epoch_launcher_lib::pack::game_dir(&root);
    println!("готово: сборка {version} в {}", dir.display());
    if !launch {
        return;
    }
    let nick = std::env::var("EPOCH_NICK").unwrap_or_else(|_| "EpochTest".to_string());
    println!("запускаем игру под ником {nick}");
    let auth = serde_json::json!({ "kind": "offline" });
    let started = tauri::async_runtime::block_on(epoch_launcher_lib::launch_version(
        None,
        epoch_launcher_lib::install::NEOFORGE_ID,
        &nick,
        6144,
        &auth,
        Some(&dir),
        None,
        None,
        None,
    ));
    match started {
        Ok(state) => println!("процесс: {state}"),
        Err(e) => {
            eprintln!("не запустилось: {e}");
            std::process::exit(1);
        }
    }
    // ждём, пока игра напишет лог, и оставляем её работать
    for _ in 0..180 {
        std::thread::sleep(std::time::Duration::from_secs(2));
        let log = dir.join("logs").join("latest.log");
        if let Ok(text) = std::fs::read_to_string(&log) {
            if text.contains("Sound engine started") || text.contains("Backend library") {
                println!("игра дошла до звука/рендера — запуск рабочий");
                return;
            }
        }
    }
    println!("лог не подтвердил запуск, проверь {}", dir.join("logs").join("latest.log").display());
}
