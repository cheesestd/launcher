!include LogicLib.nsh

!ifdef MAINBINARYNAME
  !define EPOCH_MAIN_EXE "${MAINBINARYNAME}.exe"
!else
  !define EPOCH_MAIN_EXE "epoch-launcher.exe"
!endif

!define EPOCH_ASIDE ".epoch-old"
!define EPOCH_STAGED ".epoch-setup"

Var EpochAttempt
Var EpochProbe
Var EpochAside
Var EpochExitCode
Var EpochGameRoot
Var EpochIndex
Var EpochName
Var EpochPrefix
Var EpochLen
Var EpochWipe
Var EpochFind
Var EpochEntry
Var EpochWv2
Var EpochWv2Find
Var EpochWv2Entry

; NSIS aborts the install with "Error opening file for writing" whenever the
; target is still held: the app running from the tray, an elevated instance the
; per-user installer may not terminate, a virus scanner reading the previous
; build, or a read-only attribute left by one of them. Retrying opens the same
; handle and fails again, so the file is freed here instead: attributes cleared,
; the app asked to quit, then forced, and as a last resort the locked file is
; renamed aside — Windows allows renaming a running image — and removed on the
; next reboot. The installer writes a fresh binary either way.
!macro EpochFreeFile _file
  ${If} ${FileExists} "${_file}"
    SetFileAttributes "${_file}" NORMAL
    StrCpy $EpochAttempt 0
    ${Do}
      ClearErrors
      FileOpen $EpochProbe "${_file}" a
      ${IfNot} ${Errors}
        FileClose $EpochProbe
        ${Break}
      ${EndIf}
      ${If} $EpochAttempt == 0
        nsExec::Exec 'taskkill /IM "${EPOCH_MAIN_EXE}"'
        Pop $EpochExitCode
      ${ElseIf} $EpochAttempt == 2
        nsExec::Exec 'taskkill /F /IM "${EPOCH_MAIN_EXE}"'
        Pop $EpochExitCode
      ${ElseIf} $EpochAttempt == 4
        StrCpy $EpochAside "${_file}${EPOCH_ASIDE}"
        Delete "$EpochAside"
        ClearErrors
        Rename "${_file}" "$EpochAside"
        ${IfNot} ${Errors}
          Delete /REBOOTOK "$EpochAside"
          ${Break}
        ${EndIf}
      ${ElseIf} $EpochAttempt == 5
        StrCpy $EpochAside "${_file}${EPOCH_ASIDE}2"
        Delete "$EpochAside"
        ClearErrors
        Rename "${_file}" "$EpochAside"
        ${IfNot} ${Errors}
          Delete /REBOOTOK "$EpochAside"
        ${EndIf}
        ${Break}
      ${EndIf}
      Sleep 600
      IntOp $EpochAttempt $EpochAttempt + 1
    ${Loop}
  ${EndIf}
!macroend

!macro EpochFreeInstallDir
  !insertmacro EpochFreeFile "$INSTDIR\${EPOCH_MAIN_EXE}"
  !insertmacro EpochFreeFile "$INSTDIR\WebView2Loader.dll"
  !insertmacro EpochFreeFile "$INSTDIR\uninstall.exe"
!macroend

; WebView2 Runtime. Tauri's own section (webviewInstallMode) looked at one registry
; value only and aborted the WHOLE install when it could not download or run
; Microsoft's installer: players with a working runtime whose registration was
; trimmed (Edge removal scripts, «lite» Windows builds, cleaners) got «Failed to
; install WebView2» and no launcher at all. It is off (tauri.conf.json: skip) and
; done here: any registration naming a real version counts, files on disk save a
; failed repair from a false alarm, and a failure never stops the install. A
; launcher that then cannot open its window says so itself (engine/core/crash.rs).
!define EPOCH_WV2_GUID "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define EPOCH_WV2_CLIENT "Microsoft\EdgeUpdate\Clients\${EPOCH_WV2_GUID}"
!define EPOCH_WV2_URL "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
!define EPOCH_WV2_PAGE "https://developer.microsoft.com/microsoft-edge/webview2/"

; A version in the registration; «0.0.0.0» is what Microsoft writes for «not installed».
!macro EpochWv2Version _root _key
  ${If} $EpochWv2 == ""
  ${OrIf} $EpochWv2 == "0.0.0.0"
    ReadRegStr $EpochWv2 ${_root} "${_key}" "pv"
  ${EndIf}
!macroend

; $EpochWv2Entry = "1" when msedgewebview2.exe is in a version folder under _dir.
!macro EpochWv2Files _dir
  ${If} $EpochWv2Entry != "1"
    ClearErrors
    FindFirst $EpochWv2Find $EpochWv2 "${_dir}\*"
    ${DoUntil} ${Errors}
      ${If} $EpochWv2 != "."
      ${AndIf} $EpochWv2 != ".."
      ${AndIf} ${FileExists} "${_dir}\$EpochWv2\msedgewebview2.exe"
        StrCpy $EpochWv2Entry "1"
        ${Break}
      ${EndIf}
      ClearErrors
      FindNext $EpochWv2Find $EpochWv2
    ${Loop}
    FindClose $EpochWv2Find
  ${EndIf}
!macroend

!macro EpochEnsureWebView2
  ${If} $UpdateMode <> 1
    StrCpy $EpochWv2 ""
    !insertmacro EpochWv2Version HKLM "SOFTWARE\WOW6432Node\${EPOCH_WV2_CLIENT}"
    !insertmacro EpochWv2Version HKLM "SOFTWARE\${EPOCH_WV2_CLIENT}"
    !insertmacro EpochWv2Version HKCU "SOFTWARE\${EPOCH_WV2_CLIENT}"
    ${If} $EpochWv2 == ""
    ${OrIf} $EpochWv2 == "0.0.0.0"
      DetailPrint "WebView2 Runtime is not registered, installing it"
      InitPluginsDir
      Delete "$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe"
      ; urlmon speaks HTTPS and follows the system proxy; NSISdl is the fallback.
      System::Call 'urlmon::URLDownloadToFileW(p 0, w "${EPOCH_WV2_URL}", w "$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe", i 0, p 0) i .s'
      Pop $EpochExitCode
      ${IfNot} ${FileExists} "$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe"
        NSISdl::download "${EPOCH_WV2_URL}" "$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe"
        Pop $EpochExitCode
      ${EndIf}
      StrCpy $EpochExitCode "1"
      ${If} ${FileExists} "$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe"
        ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" /silent /install' $EpochExitCode
      ${EndIf}
      ${If} $EpochExitCode = 0
        DetailPrint "WebView2 Runtime installed"
      ${Else}
        DetailPrint "WebView2 Runtime was not installed (code $EpochExitCode), the launcher install goes on"
        StrCpy $EpochWv2Entry ""
        !insertmacro EpochWv2Files "$PROGRAMFILES32\Microsoft\EdgeWebView\Application"
        !insertmacro EpochWv2Files "$PROGRAMFILES64\Microsoft\EdgeWebView\Application"
        !insertmacro EpochWv2Files "$LOCALAPPDATA\Microsoft\EdgeWebView\Application"
        ; The runtime is on disk: the repair failed, the launcher will most likely open anyway.
        ${If} $EpochWv2Entry != "1"
        ${AndIfNot} ${Silent}
        ${AndIf} $PassiveMode <> 1
          ${If} $LANGUAGE = 1049
            MessageBox MB_YESNO|MB_ICONEXCLAMATION "Не удалось установить компонент Microsoft WebView2 — без него окно лаунчера не откроется. Установка лаунчера продолжится.$\n$\nОткрыть страницу WebView2, чтобы поставить его вручную?" IDNO epoch_wv2_done
          ${Else}
            MessageBox MB_YESNO|MB_ICONEXCLAMATION "Microsoft WebView2 could not be installed, and the launcher window will not open without it. The launcher install goes on.$\n$\nOpen the WebView2 page to install it by hand?" IDNO epoch_wv2_done
          ${EndIf}
          ExecShell "open" "${EPOCH_WV2_PAGE}"
          epoch_wv2_done:
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; Tauri's own File instruction opens the installed exe for writing first and fills it
; only after the whole archive is unpacked: for 6 seconds on a fast machine, much longer
; on an HDD, the launcher on disk is a 0-byte file. Updates go in when the player quits,
; often right before the PC is turned off, and an installer killed in that window leaves
; an exe Windows refuses to start («Невозможно запустить это приложение на вашем ПК»,
; reports of 10.10-24.11.2026). So the new exe is written under another name while the
; old one stays whole, is flushed to disk, and takes the name in one rename. The same
; source named twice costs no size: NSIS stores equal data once.
!macro EpochStageMainExe
  !ifdef MAINBINARYSRCPATH
    SetOverwrite try
    ClearErrors
    File "/oname=${EPOCH_MAIN_EXE}${EPOCH_STAGED}" "${MAINBINARYSRCPATH}"
    ${If} ${Errors}
      ; Another installer holds the file. The installed launcher works: an update leaves it alone.
      ${If} $UpdateMode = 1
      ${AndIf} ${FileExists} "$INSTDIR\${EPOCH_MAIN_EXE}"
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${Else}
      System::Call 'kernel32::CreateFileW(w "$INSTDIR\${EPOCH_MAIN_EXE}${EPOCH_STAGED}", i 0x40000000, i 7, p 0, i 3, i 0x80, p 0) p .s'
      Pop $EpochProbe
      ${If} $EpochProbe <> -1
        System::Call 'kernel32::FlushFileBuffers(p $EpochProbe)'
        System::Call 'kernel32::CloseHandle(p $EpochProbe)'
      ${EndIf}
    ${EndIf}
  !endif
!macroend

; 9 = MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH. A scanner may still be reading
; the fresh file, hence the retries. The file keeps the time stamp of the packed exe, so
; «ifdiff» makes Tauri's own File skip it; if the rename never worked, the stamps differ
; and File writes the exe the old way.
!macro EpochPlaceMainExe
  !ifdef MAINBINARYSRCPATH
    ${If} ${FileExists} "$INSTDIR\${EPOCH_MAIN_EXE}${EPOCH_STAGED}"
      StrCpy $EpochAttempt 0
      ${Do}
        System::Call 'kernel32::MoveFileExW(w "$INSTDIR\${EPOCH_MAIN_EXE}${EPOCH_STAGED}", w "$INSTDIR\${EPOCH_MAIN_EXE}", i 9) i .s'
        Pop $EpochExitCode
        ${If} $EpochExitCode <> 0
          ${Break}
        ${EndIf}
        IntOp $EpochAttempt $EpochAttempt + 1
        ${If} $EpochAttempt >= 10
          ${Break}
        ${EndIf}
        Sleep 500
      ${Loop}
    ${EndIf}
    SetOverwrite ifdiff
  !endif
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro EpochStageMainExe
  !insertmacro EpochFreeInstallDir
  !insertmacro EpochPlaceMainExe
  !insertmacro EpochEnsureWebView2
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Delete /REBOOTOK "$INSTDIR\*${EPOCH_ASIDE}*"
  Delete "$INSTDIR\${EPOCH_MAIN_EXE}${EPOCH_STAGED}"
!macroend

; The game folder the player picked lives in game-root.txt inside the app data,
; read before the uninstall removes anything.
!macro EpochReadGameRoot
  SetShellVarContext current
  StrCpy $EpochGameRoot ""
  ClearErrors
  FileOpen $EpochProbe "$APPDATA\net.epoch.launcher\game-root.txt" r
  ${IfNot} ${Errors}
    FileRead $EpochProbe $EpochGameRoot
    FileClose $EpochProbe
  ${EndIf}
  ; Trim the line break.
  ${Do}
    StrCpy $EpochName $EpochGameRoot 1 -1
    ${If} $EpochName == "$\r"
    ${OrIf} $EpochName == "$\n"
      StrCpy $EpochGameRoot $EpochGameRoot -1
    ${Else}
      ${Break}
    ${EndIf}
  ${Loop}
!macroend

; Graphics card choices the launcher wrote for its own java (engine/game/gpu.rs) are
; values named by the java path under UserGpuPreferences: remove the ones under
; _prefix only. Deleting shifts the index, so it only moves on a kept value.
!macro EpochDropGpuPrefs _prefix
  StrCpy $EpochPrefix "${_prefix}"
  StrLen $EpochLen $EpochPrefix
  ${If} $EpochLen > 3
    StrCpy $EpochIndex 0
    ${Do}
      ClearErrors
      EnumRegValue $EpochName HKCU "Software\Microsoft\DirectX\UserGpuPreferences" $EpochIndex
      ${If} ${Errors}
      ${OrIf} $EpochName == ""
        ${Break}
      ${EndIf}
      StrCpy $EpochProbe $EpochName $EpochLen
      ${If} $EpochProbe == $EpochPrefix
        DeleteRegValue HKCU "Software\Microsoft\DirectX\UserGpuPreferences" $EpochName
      ${Else}
        IntOp $EpochIndex $EpochIndex + 1
      ${EndIf}
    ${Loop}
  ${EndIf}
!macroend

; Empties _dir except the entries named _keep1/_keep2/_keep3 («-» keeps nothing more).
!macro EpochWipeDirExcept _dir _keep1 _keep2 _keep3
  ClearErrors
  FindFirst $EpochFind $EpochEntry "${_dir}\*"
  ${DoUntil} ${Errors}
    ${If} $EpochEntry != "."
    ${AndIf} $EpochEntry != ".."
    ${AndIf} $EpochEntry != "${_keep1}"
    ${AndIf} $EpochEntry != "${_keep2}"
    ${AndIf} $EpochEntry != "${_keep3}"
      ${If} ${FileExists} "${_dir}\$EpochEntry\*"
        RmDir /r "${_dir}\$EpochEntry"
      ${Else}
        Delete "${_dir}\$EpochEntry"
      ${EndIf}
    ${EndIf}
    ClearErrors
    FindNext $EpochFind $EpochEntry
  ${Loop}
  FindClose $EpochFind
!macroend

; The «delete app data» box stands for accounts, settings and caches, but Tauri's own
; handling removes the whole app data folder, and with it the default game folder:
; a player reinstalling the launcher lost builds and worlds played for weeks. The
; box is taken over before Tauri acts on it and the same folders are emptied here,
; keeping the builds (minecraft\profiles), their list and the pointer to a game
; folder picked by hand. The launcher adopts kept build folders on the next start.
!macro EpochWipeKeepingBuilds _roaming _local
  RmDir /r "${_local}"
  !insertmacro EpochWipeDirExcept "${_roaming}" "minecraft" "profiles.json" "game-root.txt"
  !insertmacro EpochWipeDirExcept "${_roaming}\minecraft" "profiles" "-" "-"
  RmDir "${_roaming}\minecraft"
  RmDir "${_roaming}"
!macroend

; What the uninstaller always removes, «delete app data» box or not: the WebView2
; caches (never the page's own storage), the autostart entries, the epoch:// link
; if it still points here and the GPU choices for our java. Accounts and settings
; stay unless the player ticks the box; builds and worlds stay always. The page keeps the
; account list, the statistics opt-out and its other settings in WebView2's Local
; Storage and IndexedDB, so those folders are left alone here. A game folder picked
; by hand is never removed — it may be shared with another launcher. Updates
; (/UPDATE) keep everything.
!macro EpochCleanTraces
  ${If} $UpdateMode <> 1
    SetShellVarContext current
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\Default\Cache"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\Default\Code Cache"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\Default\GPUCache"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\Default\DawnGraphiteCache"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\Default\DawnWebGPUCache"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\Default\Service Worker\CacheStorage"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\GrShaderCache"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\GraphiteDawnCache"
    RmDir /r "$LOCALAPPDATA\net.epoch.launcher\EBWebView\ShaderCache"
    RmDir /r "$APPDATA\net.epoch.launcher\tmp"
    ; The notification id the launcher registers for toasts when there is no Start menu shortcut.
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\net.epoch.launcher"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Epoch Launcher"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Epoch Launcher"
    ReadRegStr $EpochName HKCU "Software\Classes\epoch\shell\open\command" ""
    StrCpy $EpochPrefix "$\"$INSTDIR\${EPOCH_MAIN_EXE}$\""
    StrLen $EpochLen $EpochPrefix
    StrCpy $EpochProbe $EpochName $EpochLen
    ${If} $EpochProbe == $EpochPrefix
      DeleteRegKey HKCU "Software\Classes\epoch"
    ${EndIf}
    !insertmacro EpochDropGpuPrefs "$APPDATA\net.epoch.launcher\"
    ${If} $EpochGameRoot != ""
      ; Only the launcher's own java folder: a shared root such as D:\Games\ holds
      ; other launchers' java too, and their graphics choices are not ours to drop.
      !insertmacro EpochDropGpuPrefs "$EpochGameRoot\runtime\"
    ${EndIf}
  ${EndIf}
!macroend

; The report runs after the running launcher is closed: a heartbeat sent later
; would mark the install alive again on the server. The timeout keeps a hung
; network from holding the uninstall.
!macro NSIS_HOOK_PREUNINSTALL
  StrCpy $EpochWipe 0
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    StrCpy $DeleteAppDataCheckboxState 0
    StrCpy $EpochWipe 1
  ${EndIf}
  !insertmacro EpochReadGameRoot
  !insertmacro EpochFreeInstallDir
  ${If} ${FileExists} "$INSTDIR\${EPOCH_MAIN_EXE}"
    nsExec::Exec /TIMEOUT=10000 '"$INSTDIR\${EPOCH_MAIN_EXE}" --report-uninstall'
    Pop $EpochExitCode
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete /REBOOTOK "$INSTDIR\*${EPOCH_ASIDE}*"
  Delete "$INSTDIR\${EPOCH_MAIN_EXE}${EPOCH_STAGED}"
  !insertmacro EpochCleanTraces
  ${If} $EpochWipe = 1
    SetShellVarContext current
    !insertmacro EpochWipeKeepingBuilds "$APPDATA\net.epoch.launcher" "$LOCALAPPDATA\net.epoch.launcher"
  ${EndIf}
!macroend
