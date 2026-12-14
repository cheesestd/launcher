                                                                                                  
                                                                                     
                                                                                                    
#![cfg_attr(windows, windows_subsystem = "windows")]

mod install;
mod manifest;
#[cfg(unix)]
mod place;
#[cfg(unix)]
mod ui {
    pub use crate::console::*;
}
#[cfg(unix)]
mod console;
#[cfg(windows)]
mod ui;

const HELP: &str = "Проверьте подключение к интернету и антивирус, затем запустите установщик ещё раз. \
Если не помогает — скачайте полный установщик на странице github.com/cheesestd/launcher/releases.";

#[cfg(windows)]
const STUCK_COPY: &str = "Установщик Epoch Launcher уже запущен, но не отвечает.\n\n\
Закройте EpochLauncherSetup.exe в диспетчере задач (Ctrl+Shift+Esc) или перезагрузите компьютер \
и запустите установщик ещё раз.";

#[cfg(windows)]
fn main() {
                                                                                                        
                                                                                                             
    std::panic::set_hook(Box::new(|info| {
        ui::fail(&format!("Установщик Epoch Launcher остановился из-за ошибки.\n\n{}\n\n{}", info, HELP));
    }));
    let lock = single_instance();
    if matches!(lock, Instance::AlreadyRunning) {
                                                                                                         
                                            
        if !ui::raise_existing() {
            ui::fail(STUCK_COPY);
        }
        return;
    }
    install::sweep_stale();

    let outcome = ui::run(|report| {
        let workspace = install::Workspace::create()?;
        let client = install::client()?;

        report.status("Ищем последнюю версию…");
        let build = install::fetch_build(&client)?;

        let payload = workspace.file(install::PAYLOAD_NAME);
        report.status(format!("Скачиваем Epoch Launcher {} и проверяем подпись…", build.version));
        install::download_verified(&client, &build, &payload, |done, total| report.progress(done, total))?;

        report.status("Устанавливаем…");
        install::run_installer(&payload, workspace.path())
    });

    match outcome {
        Some(Ok(())) => {}
        Some(Err(reason)) => {
            ui::fail(&format!("Не удалось установить Epoch Launcher.\n\n{}\n\n{}", reason, HELP));
            std::process::exit(1);
        }
                                                                                      
        None => std::process::exit(1),
    }
}

                                                                            
                                                                            
                                                                         
#[cfg(unix)]
fn main() {
    let lock = install::single_instance();
    if matches!(lock, install::Instance::AlreadyRunning) {
        eprintln!("Установка Epoch Launcher уже идёт в другом окне.");
        std::process::exit(1);
    }
    install::sweep_stale();

    let outcome = ui::run(|report| {
        let workspace = install::Workspace::create()?;
        let client = install::client()?;

        report.status("Ищем последнюю версию…");
        let build = install::fetch_build(&client)?;

        let payload = workspace.file(install::PAYLOAD_NAME);
        report.status(format!("Скачиваем Epoch Launcher {} и проверяем подпись…", build.version));
        install::download_verified(&client, &build, &payload, |done, total| report.progress(done, total))?;

        report.status("Устанавливаем…");
        let app = place::place(&payload, workspace.path())?;

        report.status(format!("Готово: {}", app.display()));
                                                                                 
                                                    
        if let Err(reason) = place::launch(&app) {
            report.status(format!("Запустить не удалось ({}) — откройте Epoch Launcher вручную.", reason));
        }
        Ok(())
    });

    if let Some(Err(reason)) = outcome {
        ui::fail(&format!("Не удалось установить Epoch Launcher.\n\n{}\n\n{}", reason, HELP));
        std::process::exit(1);
    }
}

#[cfg(windows)]
enum Instance {
    Held(#[allow(dead_code)] InstanceLock),
    AlreadyRunning,
    Unknown,
}

#[cfg(windows)]
struct InstanceLock(windows_sys::Win32::Foundation::HANDLE);

#[cfg(windows)]
impl Drop for InstanceLock {
    fn drop(&mut self) {
                                                               
        unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0) };
    }
}

                                                                               
                                                                             
                                                                              
#[cfg(windows)]
fn single_instance() -> Instance {
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS};
    use windows_sys::Win32::System::Threading::CreateMutexW;

    let name = ui::wide("Local\\EpochLauncherSetup");
                                                                                             
    let handle = unsafe { CreateMutexW(std::ptr::null(), 1, name.as_ptr()) };
    if handle.is_null() {
        return Instance::Unknown;
    }
    if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
        unsafe { CloseHandle(handle) };
        return Instance::AlreadyRunning;
    }
    Instance::Held(InstanceLock(handle))
}
