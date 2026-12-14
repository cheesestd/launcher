use crate::data_dir;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

pub const MUSIC_EXTS: [&str; 5] = ["mp3", "ogg", "wav", "m4a", "flac"];
const MAX_TRACK_BYTES: u64 = 100 * 1024 * 1024;

#[derive(Serialize)]
pub struct MusicTrack {
    pub path: String,
    pub file: String,
    pub title: String,
}

#[derive(Serialize)]
pub struct MusicAdded {
    pub added: u32,
    pub too_big: Vec<String>,
}

fn music_dir() -> PathBuf {
    data_dir().join("music")
}

fn is_music_name(name: &str) -> bool {
    Path::new(name)
        .extension()
        .map(|x| x.to_string_lossy().to_lowercase())
        .is_some_and(|ext| MUSIC_EXTS.contains(&ext.as_str()))
}

/// Every file name download_mc_music could have written (music of Minecraft
/// 1.17 – 26.3). They are not the player's music and stay out of the list.
const AUTO_MC_TRACKS: &[&str] = &[
    "A Familiar Room", "Aerie", "Alpha", "An Ordinary Day", "Ancestry", "Aria Math", "Axolotl",
    "Ballad Of The Cats", "Beginning 2", "Below And Above", "Biome Fest", "Blind Spots", "Boss",
    "Broken Clocks", "Bromeliad", "Calm1", "Calm2", "Calm3", "Chrysopoeia", "Clark",
    "Comforting Memories", "Concrete Halls", "Creative1", "Creative2", "Creative3", "Creative4",
    "Creative5", "Creative6", "Credits", "Crescent Dunes", "Danny", "Dead Voxel", "Deeper",
    "Dragon Fish", "Dreiton", "Dry Hands", "Ebb", "Echo In The Wind", "Eld Unknown", "End",
    "Endless", "Featherfall", "Firebugs", "Fireflies", "Floating Dream", "Floating Trees",
    "Haggstrom", "Hal1", "Hal2", "Hal3", "Hal4", "Haunt Muskie", "Home", "Infinite Amethyst", "Key",
    "Komorebi", "Labyrinthine", "Left To Bloom", "Lilypad", "Living Mice", "Memories", "Menu1",
    "Menu2", "Menu3", "Menu4", "Mice On Venus", "Minecraft", "Moog City 2", "Mutation", "Nether1",
    "Nether2", "Nether3", "Nether4", "Nightly", "Nuance1", "Nuance2", "One More Day", "Os Piano",
    "Oxygene", "Piano1", "Piano2", "Piano3", "Pokopoko", "Puzzlebox", "Rubedo", "Shores", "Shuniji",
    "So Below", "Stand Tall", "Subwoofer Lullaby", "Sweden", "Taswell", "The End", "Warmth",
    "Watcher", "Wending", "Wet Hands", "Yakusoku",
];

fn is_auto_mc_track(file: &str) -> bool {
    file.strip_suffix(".ogg").is_some_and(|stem| AUTO_MC_TRACKS.contains(&stem))
}

fn safe_file_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err(format!("{name}: пустое имя файла"));
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains(':') || trimmed.contains('\0') {
        return Err(format!("{name}: имя файла не может содержать путь"));
    }
    if trimmed.ends_with('.') || trimmed.ends_with(' ') {
        return Err(format!("{name}: недопустимое имя файла"));
    }
    let stem = trimmed.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit());
    if reserved {
        return Err(format!("{name}: недопустимое имя файла"));
    }
    Ok(trimmed.to_string())
}

fn safe_child(base: &Path, name: &str) -> Result<PathBuf, String> {
    Ok(base.join(safe_file_name(name)?))
}

fn music_tracks_in(dir: &Path) -> Vec<MusicTrack> {
    fs::create_dir_all(dir).ok();
    let mut out = vec![];
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            let file = e.file_name().to_string_lossy().to_string();
            if !is_music_name(&file) || file.starts_with('.') || is_auto_mc_track(&file) {
                continue;
            }
            let title = p.file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
            out.push(MusicTrack {
                path: p.to_string_lossy().to_string(),
                file,
                title,
            });
        }
    }
    out.sort_by_key(|t| t.title.to_lowercase());
    out
}

pub fn music_tracks() -> Vec<MusicTrack> {
    music_tracks_in(&music_dir())
}

fn free_name(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let first = safe_child(dir, name)?;
    if !first.exists() {
        return Ok(first);
    }
    let path = Path::new(name);
    let stem = path.file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
    let ext = path.extension().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
    for n in 2..1000 {
        let next = safe_child(dir, &format!("{} ({}).{}", stem, n, ext))?;
        if !next.exists() {
            return Ok(next);
        }
    }
    Err(format!("{}: слишком много файлов с таким именем, переименуй его", name))
}

fn add_music_files_in(dir: &Path, paths: Vec<PathBuf>) -> Result<MusicAdded, String> {
    fs::create_dir_all(dir).map_err(|e| format!("{}: {}", dir.display(), e))?;
    let mut res = MusicAdded {
        added: 0,
        too_big: vec![],
    };
    for src in paths {
        let raw = src
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        let name = safe_file_name(&raw)?;
        if !is_music_name(&name) {
            return Err(format!("{}: нужен файл mp3, ogg, wav, m4a или flac", name));
        }
        let meta = fs::metadata(&src).map_err(|e| format!("{}: {}", src.display(), e))?;
        if !meta.is_file() {
            return Err(format!("{}: это не файл", name));
        }
        if meta.len() > MAX_TRACK_BYTES {
            res.too_big.push(name);
            continue;
        }
        let dest = free_name(dir, &name)?;
        let part = safe_child(dir, &format!(".{}.part", name))?;
        if let Err(e) = fs::copy(&src, &part).and_then(|_| fs::rename(&part, &dest)) {
            let _ = fs::remove_file(&part);
            return Err(format!("{}: не удалось скопировать — {}", name, e));
        }
        res.added += 1;
    }
    Ok(res)
}

pub fn add_music_files(paths: Vec<PathBuf>) -> Result<MusicAdded, String> {
    add_music_files_in(&music_dir(), paths)
}

fn remove_music_track_in(dir: &Path, file: &str) -> Result<(), String> {
    let name = safe_file_name(file)?;
    if !is_music_name(&name) {
        return Err(format!("{}: это не трек", name));
    }
    let path = safe_child(dir, &name)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("{}: не удалось удалить — {}", name, e)),
    }
}

pub fn remove_music_track(file: &str) -> Result<(), String> {
    remove_music_track_in(&music_dir(), file)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("epoch-music-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn only_audio_names_count_as_tracks() {
        let cases: &[(&str, bool)] = &[
            ("song.mp3", true),
            ("Song.FLAC", true),
            ("loop.ogg", true),
            ("setup.exe", false),
            ("song.mp3.part", false),
            ("noext", false),
        ];
        for (name, want) in cases {
            assert_eq!(is_music_name(name), *want, "{name}");
        }
    }

    #[test]
    fn music_the_launcher_downloaded_itself_is_not_the_players() {
        assert!(is_auto_mc_track("Sweden.ogg"));
        assert!(is_auto_mc_track("A Familiar Room.ogg"));
        assert!(!is_auto_mc_track("Sweden.mp3"));
        assert!(!is_auto_mc_track("Sweden (2).ogg"));
        assert!(!is_auto_mc_track("my mix.ogg"));
    }

    #[test]
    fn unsafe_names_are_rejected() {
        for bad in ["", "..", "a/b.mp3", "a\\b.mp3", "C:/x.mp3", "nul.mp3", "song.mp3."] {
            assert!(safe_file_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn free_name_never_overwrites_an_existing_track() {
        let dir = temp_dir("free-name");
        assert_eq!(free_name(&dir, "a.mp3").unwrap(), dir.join("a.mp3"));
        fs::write(dir.join("a.mp3"), b"x").unwrap();
        assert_eq!(free_name(&dir, "a.mp3").unwrap(), dir.join("a (2).mp3"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn adds_lists_and_removes_own_tracks() {
        let dir = temp_dir("own");
        let src = temp_dir("src");
        let track = src.join("my song.mp3");
        fs::write(&track, b"music bytes").unwrap();
        let res = add_music_files_in(&dir, vec![track.clone()]).unwrap();
        assert_eq!(res.added, 1);
        let res = add_music_files_in(&dir, vec![track]).unwrap();
        assert_eq!(res.added, 1);
        let list = music_tracks_in(&dir);
        assert_eq!(list.len(), 2);
        assert!(list.iter().any(|t| t.file == "my song.mp3" && t.title == "my song"));
        assert!(list.iter().any(|t| t.file == "my song (2).mp3"));
        remove_music_track_in(&dir, "my song (2).mp3").unwrap();
        assert_eq!(music_tracks_in(&dir).len(), 1);
        assert!(remove_music_track_in(&dir, "missing.mp3").is_ok());
        let _ = fs::remove_dir_all(&dir);
        let _ = fs::remove_dir_all(&src);
    }

    #[test]
    fn too_big_files_are_reported_not_copied() {
        let dir = temp_dir("big");
        let src = temp_dir("big-src");
        let track = src.join("huge.mp3");
        let file = fs::File::create(&track).unwrap();
        file.set_len(MAX_TRACK_BYTES + 1).unwrap();
        let res = add_music_files_in(&dir, vec![track]).unwrap();
        assert_eq!(res.added, 0);
        assert_eq!(res.too_big, vec!["huge.mp3".to_string()]);
        assert_eq!(music_tracks_in(&dir).len(), 0);
        let _ = fs::remove_dir_all(&dir);
        let _ = fs::remove_dir_all(&src);
    }
}
