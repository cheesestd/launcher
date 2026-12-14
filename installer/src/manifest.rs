                                                                                  
                                                                                              
                                                                   
use url::{Host, Url};

                                                                                 
                                                                         
                                                                                                                     
pub const PUBKEY: &str = "ZFc1MGNuVnpkR1ZrSUdOdmJXMWxiblE2SUcxcGJtbHphV2R1SUhCMVlteHBZeUJyWlhrNklEQkNNVGMxUlVWRVJEVTVOakk0TmpJS1VsZFNhVXRLWWxZM1ZqUllRemRZSzJOUVltYzRUQzk2ZWpobkt6TlBNa1JaYVRSQ1owMUdOa051U1RObFEzRm1hV1JOVlc1dmNHa0sK";

                                                                          
                                                                           
   
                                                                             
                                                                               
                                                               
                                                                                              
const ALLOWED: &[(&str, &str)] = &[
    ("cdn.cheesestd.xyz", "/launcher/"),
    ("github.com", "/cheesestd/launcher/releases/download/"),
    ("github.com", "/cheesestd/launcher/releases/latest/download/"),
    ("release-assets.githubusercontent.com", "/github-production-release-asset"),
    ("objects.githubusercontent.com", "/github-production-release-asset"),
];

                                                                            
                                                                          
                                                                            
                                                                               
                                                        
                                                                             
                                                                             
            
   
                                                                               
                                                                               
                                                                            
   
                                                                             
                                                                         
                                                                               
                                                                              
                                                                          
pub const GITHUB_MANIFEST_URL: &str = "https://github.com/cheesestd/launcher/releases/latest/download/latest.json";

pub const MANIFEST_URLS: &[&str] = &[
    "https://cdn.cheesestd.xyz/launcher/latest.json?from=setup",
    GITHUB_MANIFEST_URL,
];

                                                                                
                                                                      
#[cfg(all(windows, target_arch = "x86_64"))]
pub const PLATFORM_KEY: &str = "windows-x86_64";
#[cfg(all(target_os = "linux", target_arch = "x86_64"))]
pub const PLATFORM_KEY: &str = "linux-x86_64";
#[cfg(all(target_os = "linux", target_arch = "aarch64"))]
pub const PLATFORM_KEY: &str = "linux-aarch64";
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
pub const PLATFORM_KEY: &str = "darwin-aarch64";
#[cfg(all(target_os = "macos", target_arch = "x86_64"))]
pub const PLATFORM_KEY: &str = "darwin-x86_64";

#[cfg(not(any(
    all(windows, target_arch = "x86_64"),
    all(target_os = "linux", any(target_arch = "x86_64", target_arch = "aarch64")),
    all(target_os = "macos", any(target_arch = "aarch64", target_arch = "x86_64"))
)))]
compile_error!("для этой платформы лаунчер не собирается — стаб ставить нечего");

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Build {
    pub version: String,
    pub url: String,
    pub signature: String,
                                                                   
    pub mirror: Option<String>,
}

pub fn check_url(raw: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw.trim()).map_err(|_| format!("непонятный адрес: {}", raw))?;
    if parsed.scheme() != "https" {
        return Err(format!("адрес не по https: {}", raw));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(format!("в адресе есть логин или пароль: {}", raw));
    }
    if parsed.port().is_some() {
        return Err(format!("адрес с нестандартным портом: {}", raw));
    }
    let Some(Host::Domain(host)) = parsed.host() else {
        return Err(format!("адрес не с наших серверов: {}", raw));
    };
    let host = host.to_ascii_lowercase();
    let allowed = ALLOWED
        .iter()
        .any(|(name, prefix)| *name == host && parsed.path().starts_with(prefix));
    if !allowed {
        return Err(format!("адрес не с наших серверов: {}", raw));
    }
    Ok(parsed)
}

pub fn parse(doc: &str) -> Result<Build, String> {
    let value: serde_json::Value =
        serde_json::from_str(doc).map_err(|e| format!("список сборок не разобран: {}", e))?;
    let version = value["version"].as_str().unwrap_or("").trim().trim_start_matches('v').to_string();
    if version.is_empty() {
        return Err("в списке сборок нет версии".into());
    }
    if version.contains('-') {
        return Err("в списке dev/бета-сборка — установщик ставит только стабильные".into());
    }
    let entry = &value["platforms"][PLATFORM_KEY];
    let url = entry["url"].as_str().unwrap_or("").trim().to_string();
    let signature = entry["signature"].as_str().unwrap_or("").trim().to_string();
    if url.is_empty() || signature.is_empty() {
        return Err(format!("в списке сборок нет сборки под {}", PLATFORM_KEY));
    }
    check_url(&url)?;
    let mirror = entry["mirror"].as_str().map(str::trim).filter(|m| check_url(m).is_ok()).map(str::to_string);
    Ok(Build { version, url, signature, mirror })
}

#[cfg(test)]
mod tests {
    use super::*;

                                                                           
                                                       
    #[test]
    fn parse_ignores_other_platforms() {
        let other = if PLATFORM_KEY == "linux-x86_64" { "windows-x86_64" } else { "linux-x86_64" };
        let doc = format!(
            r#"{{"version":"1.0.9","platforms":{{"{}":{{"url":"https://cdn.cheesestd.xyz/launcher/a","signature":"c2ln"}}}}}}"#,
            other
        );
        assert!(
            parse(&doc).is_err(),
            "сборка под чужую платформу обязана отклоняться, иначе стаб скачает неисполняемый файл"
        );
    }

                                                                              
                                                                              
    #[test]
    fn manifests_come_from_the_stable_channel() {
        for url in MANIFEST_URLS {
            assert!(
                *url == GITHUB_MANIFEST_URL || url.starts_with("https://cdn.cheesestd.xyz/launcher/"),
                "источник {} не из стабильного канала Cheese Studio",
                url
            );
        }
    }

    #[test]
    fn parse_rejects_dev_version() {
        let doc = doc("https://cdn.cheesestd.xyz/launcher/a").replace("1.0.9", "1.0.9-dev.1");
        assert!(
            parse(&doc).is_err(),
            "dev-сборка обязана отклоняться: установщик ставит только стабильные версии"
        );
    }

                                                                    
                                                                                 
    #[test]
    fn pubkey_matches_launcher_config() {
        let config = include_str!("../../src-tauri/tauri.conf.json");
        let value: serde_json::Value = serde_json::from_str(config).expect("tauri.conf.json должен читаться");
        let launcher = value["plugins"]["updater"]["pubkey"].as_str().expect("в конфиге лаунчера нет ключа");
        assert_eq!(
            launcher, PUBKEY,
            "ключ стаба разошёлся с ключом автообновления — стаб перестанет ставить лаунчер"
        );
    }

    fn doc(url: &str) -> String {
        format!(
            r#"{{"version":"1.0.9","platforms":{{"{}":{{"url":"{}","signature":"c2ln"}}}}}}"#,
            PLATFORM_KEY, url
        )
    }

    #[test]
    fn url_verdicts() {
        let cases: &[(&str, bool)] = &[
            ("https://cdn.cheesestd.xyz/launcher/1.0.9/x/a-setup.exe", true),
            ("https://cdn.cheesestd.xyz/launcher/a-setup.exe", true),
            ("https://cdn.cheesestd.xyz/uploads/a-setup.exe", false),
            ("https://cdn.cheesestd.xyz:8443/launcher/a.exe", false),
            ("https://CDN.CHEESESTD.XYZ/launcher/a.exe", true),
            ("http://cdn.cheesestd.xyz/launcher/a.exe", false),
            ("https://evil.example/a.exe", false),
            ("https://cdn.cheesestd.xyz.evil.example/launcher/a.exe", false),
            ("https://user:pass@cdn.cheesestd.xyz/launcher/a.exe", false),
            ("https://127.0.0.1/a.exe", false),
            ("https://[::1]/a.exe", false),
            ("https://github.com/cheesestd/launcher/releases/download/v2.0.203/a-setup.exe", true),
            ("https://github.com/cheesestd/launcher/releases/latest/download/latest.json", true),
            ("https://github.com/someone/launcher/releases/latest/download/latest.json", false),
            ("https://github.com/someone/launcher/releases/download/v1/a-setup.exe", false),
            ("https://github.com/cheesestd/launcher/raw/main/a.exe", false),
            ("https://release-assets.githubusercontent.com/github-production-release-asset/1/x?sig=1", true),
            ("https://objects.githubusercontent.com/github-production-release-asset-2e65be/1/x", true),
            ("https://objects.githubusercontent.com/other/x.exe", false),
            ("https://raw.githubusercontent.com/cheesestd/launcher/main/a.exe", false),
            ("https://launcher-storage.epoch.net/a.exe", false),
            ("https://epoch.net/launcher/a.exe", false),
            ("file:///C:/a.exe", false),
            ("не адрес", false),
        ];
        for (raw, expected) in cases {
            assert_eq!(
                check_url(raw).is_ok(),
                *expected,
                "адрес {} должен был быть {}, иначе установщик запустит файл не с наших серверов",
                raw,
                if *expected { "принят" } else { "отклонён" }
            );
        }
    }

    #[test]
    fn parse_takes_own_platform_build() {
        let b = parse(&doc("https://cdn.cheesestd.xyz/launcher/1.0.9/x/a-setup.exe"))
            .expect("манифест должен разбираться");
        assert_eq!(b.version, "1.0.9", "версия берётся из манифеста");
        assert_eq!(b.signature, "c2ln", "подпись берётся из манифеста");
    }

    #[test]
    fn parse_keeps_cdn_mirror_of_github_build() {
        let doc = format!(
            r#"{{"version":"2.0.203","platforms":{{"{}":{{"url":"https://github.com/cheesestd/launcher/releases/download/v2.0.203/a-setup.exe","mirror":"https://cdn.cheesestd.xyz/launcher/2.0.203/x/a-setup.exe","signature":"c2ln"}}}}}}"#,
            PLATFORM_KEY
        );
        let b = parse(&doc).expect("манифест с GitHub должен разбираться");
        assert_eq!(b.mirror.as_deref(), Some("https://cdn.cheesestd.xyz/launcher/2.0.203/x/a-setup.exe"));
        let evil = doc.replace("https://cdn.cheesestd.xyz/launcher/2.0.203/x/a-setup.exe", "https://evil.example/a.exe");
        assert_eq!(parse(&evil).expect("чужое зеркало не ломает основной адрес").mirror, None, "зеркало с чужого хоста отбрасывается");
    }

    #[test]
    fn parse_rejects_foreign_host() {
        assert!(
            parse(&doc("https://evil.example/a.exe")).is_err(),
            "манифест с чужим адресом обязан отклоняться целиком, а не только на скачивании"
        );
    }

    #[test]
    fn parse_rejects_missing_pieces() {
        let cases = [
            format!(r#"{{"platforms":{{"{}":{{"url":"https://cdn.cheesestd.xyz/launcher/a","signature":"c2ln"}}}}}}"#, PLATFORM_KEY),
            r#"{"version":"1.0.9","platforms":{"solaris-sparc":{"url":"https://cdn.cheesestd.xyz/launcher/a","signature":"c2ln"}}}"#.to_string(),
            format!(r#"{{"version":"1.0.9","platforms":{{"{}":{{"url":"https://cdn.cheesestd.xyz/launcher/a"}}}}}}"#, PLATFORM_KEY),
            "не json".to_string(),
        ];
        for case in cases {
            assert!(parse(&case).is_err(), "неполный манифест обязан отклоняться: {}", case);
        }
    }
}
