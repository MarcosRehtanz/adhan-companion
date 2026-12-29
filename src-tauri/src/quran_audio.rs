//! Recitación. Red acotada fuera del scheduler y datos separados del lector.
//! Descargas, verificación y punto de escucha son comunes; reproduce rodio en
//! escritorio y un servicio nativo en Android (`QuranPlayer.kt`).
use crate::quran::Position;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
#[cfg(desktop)]
use std::{
    io::Cursor,
    process::{Command, Stdio},
};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
    time::Duration,
};

const EDITION: &str = "ar.parhizgar";
const MAX_FILE: u64 = 12 * 1024 * 1024;
const MAX_SURA: u64 = 300 * 1024 * 1024;
const MAX_LIBRARY: u64 = 1024 * 1024 * 1024;
static STORAGE: Mutex<()> = Mutex::new(());
static TEMP_ID: AtomicU64 = AtomicU64::new(0);

#[derive(Deserialize)]
struct Metadata {
    suras: Vec<Sura>,
}
#[derive(Deserialize)]
struct Sura {
    count: u16,
    // Título de la notificación de Android.
    #[cfg_attr(not(target_os = "android"), allow(dead_code))]
    name: String,
}
fn counts() -> &'static [Sura] {
    static META: OnceLock<Metadata> = OnceLock::new();
    &META
        .get_or_init(|| {
            serde_json::from_str(include_str!("../../public/quran/suras.json"))
                .expect("metadatos incluidos")
        })
        .suras
}
fn count(sura: u16) -> Result<u16, String> {
    sura.checked_sub(1)
        .and_then(|s| counts().get(s as usize))
        .map(|s| s.count)
        .ok_or_else(|| "Sura inválida.".into())
}
fn number(p: Position) -> Result<u16, String> {
    if p.aya == 0 || p.aya > count(p.sura)? {
        return Err("Aleya inválida.".into());
    }
    Ok(counts()[..p.sura as usize - 1]
        .iter()
        .map(|s| s.count)
        .sum::<u16>()
        + p.aya)
}
fn root() -> PathBuf {
    crate::config::config_dir()
        .join("quran-audio")
        .join(EDITION)
}
fn state_path() -> PathBuf {
    crate::config::config_dir().join("quran-audio.json")
}
fn folder(sura: u16) -> PathBuf {
    root().join(format!("sura-{sura}"))
}
fn file(p: Position) -> PathBuf {
    folder(p.sura).join(format!("{}.mp3", p.aya))
}
fn receipt(p: Position) -> PathBuf {
    folder(p.sura).join(format!("{}.json", p.aya))
}
fn url(p: Position) -> Result<String, String> {
    Ok(format!(
        "https://cdn.islamic.network/quran/audio/48/{EDITION}/{}.mp3",
        number(p)?
    ))
}
fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or("Ruta de audio inválida.")?;
    fs::create_dir_all(parent).map_err(|e| format!("No se pudo crear la carpeta de audio: {e}"))?;
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| format!("No se pudo guardar el audio: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("No se pudo reemplazar el archivo de audio: {e}")
    })
}
fn default_speed() -> f32 {
    1.0
}
fn default_continuous() -> bool {
    true
}
#[derive(Clone, Serialize, Deserialize)]
struct Saved {
    edition: String,
    last: Option<Position>,
    volume: u8,
    #[serde(default = "default_speed")]
    speed: f32,
    /// Modo de escucha del lector: `true` sigue hasta el final de la sura; `false` reproduce solo la aleya pedida.
    #[serde(default = "default_continuous")]
    continuous: bool,
}
#[derive(Clone, Serialize, Deserialize)]
struct Receipt {
    edition: String,
    sura: u16,
    aya: u16,
    bytes: u64,
    sha256: String,
    source: String,
}
#[derive(Clone, Default, Serialize)]
struct Download {
    sura: Option<u16>,
    phase: String,
    completed: u16,
    total: u16,
    bytes: u64,
    error: String,
}
struct Inner {
    saved: Saved,
    // En Android la sesión de reproducción vive en el servicio nativo.
    #[cfg(desktop)]
    phase: String,
    #[cfg(desktop)]
    position: Option<Position>,
    #[cfg(desktop)]
    error: String,
    #[cfg(desktop)]
    interrupted: bool,
    #[cfg(desktop)]
    session: u64,
    /// La sesión termina al final de la aleya actual (modo «solo la aleya» o pronunciación de Árabe).
    #[cfg(desktop)]
    single: bool,
    /// La sesión actualiza el punto de escucha (`false` solo para «Escuchar aleya» de Árabe coránico).
    #[cfg(desktop)]
    record: bool,
    #[cfg(desktop)]
    player: Option<Arc<rodio::Player>>,
    download: Download,
}
struct Engine {
    inner: Mutex<Inner>,
    cancel: AtomicBool,
}
fn engine() -> Result<&'static Arc<Engine>, String> {
    static ENGINE: OnceLock<Result<Arc<Engine>, String>> = OnceLock::new();
    ENGINE.get_or_init(|| {
        // Solo hay una instancia (escritorio) o un proceso (Android); una transferencia de un
        // proceso anterior no es una descarga utilizable y no debe acumularse entre reinicios.
        if let Ok(entries) = fs::read_dir(root()) {
            for entry in entries.flatten() {
                let name = entry.file_name();
                if name.to_string_lossy().starts_with("transfer-") && name.to_string_lossy().ends_with(".part") {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
        let saved: Saved = match fs::read(state_path()) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| format!("El estado de escucha no es válido; se conservó el archivo: {e}"))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Saved { edition: EDITION.into(), last: None, volume: 70, speed: 1.0, continuous: true },
            Err(e) => return Err(format!("No se pudo leer el punto de escucha: {e}")),
        };
        if saved.edition != EDITION || saved.volume > 100 || !(0.5..=2.0).contains(&saved.speed) { return Err("El estado de escucha tiene una edición, volumen o velocidad inválidos; se conservó el archivo.".into()); }
        if let Some(p) = saved.last { number(p)?; }
        Ok(Arc::new(Engine {
            inner: Mutex::new(Inner {
                saved,
                #[cfg(desktop)]
                phase: "stopped".into(),
                #[cfg(desktop)]
                position: None,
                #[cfg(desktop)]
                error: String::new(),
                #[cfg(desktop)]
                interrupted: false,
                #[cfg(desktop)]
                session: 0,
                #[cfg(desktop)]
                single: false,
                #[cfg(desktop)]
                record: true,
                #[cfg(desktop)]
                player: None,
                download: Download::default(),
            }),
            cancel: AtomicBool::new(false),
        }))
    }).as_ref().map_err(Clone::clone)
}
fn save(saved: &Saved) -> Result<(), String> {
    atomic_write(
        &state_path(),
        &serde_json::to_vec_pretty(saved).map_err(|e| e.to_string())?,
    )
}
#[cfg(desktop)]
fn decode(bytes: Vec<u8>) -> Result<rodio::Decoder<Cursor<Vec<u8>>>, String> {
    rodio::Decoder::new(Cursor::new(bytes))
        .map_err(|e| format!("No se pudo decodificar la recitación MP3: {e}"))
}
fn read_receipt(p: Position) -> Result<Option<Receipt>, String> {
    let path = receipt(p);
    match fs::read(&path) {
        Ok(bytes) => {
            if bytes.len() > 4096 {
                return Err(
                    "El manifiesto del audio no es válido; eliminá y descargá esa sura nuevamente."
                        .into(),
                );
            }
            let r: Receipt = serde_json::from_slice(&bytes).map_err(|_| {
                "Manifiesto de audio ilegible; eliminá y descargá esa sura nuevamente."
            })?;
            if r.edition != EDITION
                || r.sura != p.sura
                || r.aya != p.aya
                || r.bytes == 0
                || r.bytes > MAX_FILE
                || r.source != url(p)?
            {
                return Err(
                    "Manifiesto de audio inconsistente; eliminá y descargá esa sura nuevamente."
                        .into(),
                );
            }
            Ok(Some(r))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("No se pudo leer el manifiesto del audio: {e}")),
    }
}
fn cached(p: Position) -> Result<Option<Vec<u8>>, String> {
    let _storage = STORAGE
        .lock()
        .map_err(|_| "Almacenamiento de audio ocupado.")?;
    let Some(r) = read_receipt(p)? else {
        return Ok(None);
    };
    let metadata = fs::metadata(file(p))
        .map_err(|_| "Falta un archivo descargado; eliminá y descargá esa sura nuevamente.")?;
    if metadata.len() != r.bytes {
        return Err("El audio descargado cambió de tamaño; descargá nuevamente la sura.".into());
    }
    let bytes = fs::read(file(p)).map_err(|e| e.to_string())?;
    if format!("{:x}", Sha256::digest(&bytes)) != r.sha256 {
        return Err(
            "El audio descargado no coincide con su SHA-256; descargá nuevamente la sura.".into(),
        );
    }
    Ok(Some(bytes))
}
/// Una ruta temporal diferente por operación: reproducción y descarga no pisan archivos.
fn transfer_path() -> Result<PathBuf, String> {
    fs::create_dir_all(root()).map_err(|e| e.to_string())?;
    Ok(root().join(format!(
        "transfer-{}-{}.part",
        std::process::id(),
        TEMP_ID.fetch_add(1, Ordering::Relaxed)
    )))
}
#[cfg(desktop)]
fn fetch(p: Position, cancelled: impl Fn() -> bool) -> Result<Vec<u8>, String> {
    if cancelled() {
        return Err("Operación cancelada.".into());
    }
    let temp = transfer_path()?;
    let mut command = Command::new("curl");
    command
        .args([
            "--disable",
            "--fail",
            "--silent",
            "--show-error",
            "--proto",
            "=https",
            "--connect-timeout",
            "10",
            "--max-time",
            "45",
            "--max-filesize",
            &MAX_FILE.to_string(),
            "--output",
        ])
        .arg(&temp)
        .arg(url(p)?)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let result = (|| {
        let mut child = command
            .spawn()
            .map_err(|e| format!("No se pudo iniciar la descarga (curl): {e}"))?;
        loop {
            if cancelled() || fs::metadata(&temp).is_ok_and(|m| m.len() > MAX_FILE) {
                let _ = child.kill();
                let _ = child.wait();
                return Err("Descarga cancelada o archivo demasiado grande.".into());
            }
            match child.try_wait() {
                Ok(Some(exit)) => {
                    if !exit.success() {
                        return Err(
                            "No se pudo descargar la recitación. Revisá la conexión y reintentá."
                                .into(),
                        );
                    }
                    break;
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(80)),
                Err(e) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!("Error de descarga: {e}"));
                }
            }
        }
        let size = fs::metadata(&temp).map_err(|e| e.to_string())?.len();
        if size == 0 || size > MAX_FILE {
            return Err("Tamaño de audio inválido.".into());
        }
        let bytes = fs::read(&temp).map_err(|e| e.to_string())?;
        // No publicar HTML, errores del servidor ni un contenedor que rodio no reconoce.
        let mut decoder = decode(bytes.clone())?;
        if decoder.next().is_none() {
            return Err("La grabación no contiene audio decodificable.".into());
        }
        Ok(bytes)
    })();
    let _ = fs::remove_file(temp);
    result
}
/// Android no ejecuta curl: la red la hace Kotlin (`QuranFetch.kt`) con los mismos límites
/// y Rust valida el resultado antes de guardarlo con su manifiesto.
#[cfg(target_os = "android")]
fn fetch(p: Position, cancelled: impl Fn() -> bool) -> Result<Vec<u8>, String> {
    if cancelled() {
        return Err("Operación cancelada.".into());
    }
    let temp = transfer_path()?;
    let result = (|| {
        native(
            "fetch",
            serde_json::json!({ "url": url(p)?, "path": temp.to_string_lossy(), "max": MAX_FILE }),
        )?;
        if cancelled() {
            return Err("Descarga cancelada.".into());
        }
        let bytes = fs::read(&temp).map_err(|e| e.to_string())?;
        if bytes.is_empty() || bytes.len() as u64 > MAX_FILE {
            return Err("Tamaño de audio inválido.".into());
        }
        // Sin decodificador en Android: al menos no publicar HTML ni errores del servidor.
        let mpeg = bytes.starts_with(b"ID3") || (bytes[0] == 0xFF && bytes.get(1).is_some_and(|b| b & 0xE0 == 0xE0));
        if !mpeg {
            return Err("La descarga no es un archivo MP3 de recitación.".into());
        }
        Ok(bytes)
    })();
    let _ = fs::remove_file(temp);
    result
}
fn storage_size() -> u64 {
    (1..=114)
        .filter_map(|s| fs::read_dir(folder(s)).ok())
        .flatten()
        .filter_map(Result::ok)
        .filter_map(|entry| entry.metadata().ok())
        .filter(|m| m.is_file())
        .map(|m| m.len())
        .sum()
}
fn store(p: Position, bytes: &[u8]) -> Result<(), String> {
    let _storage = STORAGE
        .lock()
        .map_err(|_| "Almacenamiento de audio ocupado.")?;
    if storage_size().saturating_sub(fs::metadata(file(p)).map_or(0, |m| m.len()))
        + bytes.len() as u64
        > MAX_LIBRARY
    {
        return Err(
            "Se alcanzó el límite de 1 GiB de audio. Eliminá alguna sura para continuar.".into(),
        );
    }
    let r = Receipt {
        edition: EDITION.into(),
        sura: p.sura,
        aya: p.aya,
        bytes: bytes.len() as u64,
        sha256: format!("{:x}", Sha256::digest(bytes)),
        source: url(p)?,
    };
    atomic_write(&file(p), bytes)?;
    atomic_write(
        &receipt(p),
        &serde_json::to_vec_pretty(&r).map_err(|e| e.to_string())?,
    )?;
    atomic_write(
        &root().join("provenance.json"),
        include_bytes!("../../public/quran/audio-provenance.json"),
    )
}
#[cfg(desktop)]
fn fail(e: &Engine, session: u64, error: String) {
    if let Ok(mut i) = e.inner.lock() {
        if i.session == session {
            i.phase = "error".into();
            i.error = error;
            if let Some(p) = i.player.take() {
                p.stop();
            }
        }
    }
}
#[cfg(desktop)]
fn playback(e: Arc<Engine>, session: u64, mut p: Position, record: bool) {
    let result = (|| -> Result<(), String> {
        let mut device = rodio::DeviceSinkBuilder::open_default_sink()
            .map_err(|e| format!("Dispositivo de audio: {e}"))?;
        device.log_on_drop(false);
        loop {
            {
                let mut i = e
                    .inner
                    .lock()
                    .map_err(|_| "No se pudo acceder a la escucha.")?;
                if i.session != session {
                    return Ok(());
                }
                i.position = Some(p);
                if i.phase != "paused" {
                    i.phase = "loading".into();
                }
            }
            let bytes = match cached(p)? {
                Some(bytes) => bytes,
                None => fetch(p, || e.inner.lock().map_or(true, |i| i.session != session))?,
            };
            let raw_source = decode(bytes)?;
            let player = Arc::new(rodio::Player::connect_new(device.mixer()));
            {
                let _coordinate = crate::audio::COORDINATION
                    .lock()
                    .map_err(|_| "No se pudo coordinar el audio.")?;
                let mut i = e
                    .inner
                    .lock()
                    .map_err(|_| "No se pudo acceder a la escucha.")?;
                if i.session != session {
                    return Ok(());
                }
                if record {
                    let mut saved = i.saved.clone();
                    saved.last = Some(p);
                    save(&saved)?;
                    i.saved = saved;
                }
                if crate::audio::is_playing() {
                    i.phase = "paused".into();
                    i.interrupted = true;
                }
                if i.phase == "paused" {
                    player.pause();
                } else {
                    i.phase = "playing".into();
                }
                use rodio::Source;
                let speed = i.saved.speed;
                crate::log!("quran_audio playback {}:{} speed={speed}", p.sura, p.aya);
                player.set_volume(i.saved.volume as f32 / 100.0);
                // Aplicar la velocidad directamente sobre el Source antes de append()
                // para que SampleRateConverter de rodio 0.23 reciba el sample_rate ajustado.
                player.append(raw_source.speed(speed));
                i.player = Some(player.clone());
            }
            loop {
                std::thread::sleep(Duration::from_millis(100));
                let mut i = e
                    .inner
                    .lock()
                    .map_err(|_| "No se pudo acceder a la escucha.")?;
                if i.session != session {
                    player.stop();
                    return Ok(());
                }
                // No avanzar mientras una pausa coincide con el final de un archivo.
                if i.phase != "paused" && player.empty() {
                    i.player = None;
                    // Se lee en cada aleya: cambiar el modo durante la escucha aplica al terminar la actual.
                    let single = i.single;
                    if single || p.aya == count(p.sura)? {
                        i.phase = if single { "stopped" } else { "finished" }.into();
                        if single {
                            i.position = None;
                        }
                        return Ok(());
                    }
                    p.aya += 1;
                    break;
                }
            }
        }
    })();
    if let Err(error) = result {
        fail(&e, session, error);
    }
}
#[cfg(desktop)]
fn start(p: Position, preserve_pause: bool, single: bool, record: bool) -> Result<(), String> {
    number(p)?;
    let e = engine()?.clone();
    let session = {
        let _coordinate = crate::audio::COORDINATION
            .lock()
            .map_err(|_| "No se pudo coordinar el audio.")?;
        if crate::audio::is_playing() {
            return Err("Hay un aviso de rezo activo. Esperá o detenelo antes de escuchar.".into());
        }
        let mut i = e
            .inner
            .lock()
            .map_err(|_| "No se pudo acceder a la escucha.")?;
        if let Some(player) = i.player.take() {
            player.stop();
        }
        let paused = preserve_pause && i.phase == "paused";
        i.session += 1;
        i.single = single;
        i.record = record;
        i.position = Some(p);
        i.phase = if paused { "paused" } else { "loading" }.into();
        i.error.clear();
        if !paused {
            i.interrupted = false;
        }
        i.session
    };
    std::thread::spawn(move || playback(e, session, p, record));
    Ok(())
}
#[cfg(desktop)]
/// Se invoca bajo el coordinador común antes de comenzar Adhan o tonos.
pub(crate) fn interrupt() {
    if let Ok(e) = engine() {
        if let Ok(mut i) = e.inner.lock() {
            if matches!(i.phase.as_str(), "playing" | "loading" | "paused") {
                if let Some(p) = &i.player {
                    p.pause();
                }
                i.phase = "paused".into();
                i.interrupted = true;
            }
        }
    }
}
#[cfg(desktop)]
pub fn stop() {
    if let Ok(e) = engine() {
        if let Ok(mut i) = e.inner.lock() {
            i.session += 1;
            if let Some(p) = i.player.take() {
                p.stop();
            }
            i.phase = "stopped".into();
            i.interrupted = false;
        }
    }
}
fn download(sura: u16) -> Result<(), String> {
    let total = count(sura)?;
    let e = engine()?.clone();
    {
        let mut i = e
            .inner
            .lock()
            .map_err(|_| "No se pudo acceder a las descargas.")?;
        if i.download.phase == "downloading" {
            return Err("Ya hay una descarga en curso.".into());
        }
        if offline(sura)?.completed == total {
            return Err("Esta sura ya está disponible sin conexión.".into());
        }
        e.cancel.store(false, Ordering::Relaxed);
        i.download = Download {
            sura: Some(sura),
            phase: "downloading".into(),
            total,
            ..Default::default()
        };
    }
    std::thread::spawn(move || {
        let result = (|| -> Result<(), String> {
            let mut size = 0;
            for aya in 1..=total {
                if e.cancel.load(Ordering::Relaxed) {
                    return Err("Descarga cancelada; se conservaron las aleyas verificadas.".into());
                }
                let p = Position { sura, aya };
                let bytes = match cached(p)? {
                    Some(b) => b,
                    None => fetch(p, || e.cancel.load(Ordering::Relaxed))?,
                };
                size += bytes.len() as u64;
                if size > MAX_SURA {
                    return Err("La sura supera el límite de 300 MiB.".into());
                }
                if e.cancel.load(Ordering::Relaxed) {
                    return Err("Descarga cancelada; se conservaron las aleyas verificadas.".into());
                }
                store(p, &bytes)?;
                if let Ok(mut i) = e.inner.lock() {
                    i.download.completed = aya;
                    i.download.bytes = size;
                }
                // Peticiones secuenciales y moderadas al proveedor.
                std::thread::sleep(Duration::from_millis(150));
            }
            Ok(())
        })();
        if let Ok(mut i) = e.inner.lock() {
            i.download.phase = if result.is_ok() {
                "complete"
            } else if e.cancel.load(Ordering::Relaxed) {
                "cancelled"
            } else {
                "error"
            }
            .into();
            i.download.error = result.err().unwrap_or_default();
        }
    });
    Ok(())
}
#[derive(Serialize)]
struct Offline {
    sura: u16,
    completed: u16,
    total: u16,
    bytes: u64,
}
fn offline(sura: u16) -> Result<Offline, String> {
    let _storage = STORAGE
        .lock()
        .map_err(|_| "Almacenamiento de audio ocupado.")?;
    let mut state = Offline {
        sura,
        completed: 0,
        total: count(sura)?,
        bytes: 0,
    };
    for aya in 1..=state.total {
        let p = Position { sura, aya };
        if let Some(r) = read_receipt(p)? {
            if fs::metadata(file(p)).is_ok_and(|m| m.is_file() && m.len() == r.bytes) {
                state.completed += 1;
                state.bytes += r.bytes;
            }
        }
    }
    Ok(state)
}
pub fn status(sura: u16) -> Result<serde_json::Value, String> {
    let e = engine()?;
    count(sura)?;
    let (offline, storage_error) = match offline(sura) {
        Ok(value) => (value, String::new()),
        Err(error) => (
            Offline {
                sura,
                completed: 0,
                total: count(sura)?,
                bytes: 0,
            },
            error,
        ),
    };
    let i = e
        .inner
        .lock()
        .map_err(|_| "No se pudo acceder a la escucha.")?;
    #[cfg(desktop)]
    let value = serde_json::json!({ "phase": i.phase, "position": i.position, "last": i.saved.last, "volume": i.saved.volume, "speed": i.saved.speed, "continuous": i.saved.continuous, "error": i.error, "interrupted": i.interrupted, "download": i.download, "offline": offline, "storage_error": storage_error });
    #[cfg(target_os = "android")]
    let value = {
        let mut value = serde_json::json!({ "last": i.saved.last, "volume": i.saved.volume, "speed": i.saved.speed, "continuous": i.saved.continuous, "download": i.download, "offline": offline, "storage_error": storage_error });
        // El servicio nativo informa la sesión; nunca se consulta con el estado bloqueado.
        drop(i);
        let session = native("state", serde_json::json!({}))?;
        for key in ["phase", "position", "error", "interrupted", "notifications"] {
            value[key] = session[key].clone();
        }
        value
    };
    Ok(value)
}
/// Aleya de destino de anterior, siguiente, reintentar y retomar escucha.
fn target(action: &str, current: Option<Position>, last: Option<Position>) -> Result<Position, String> {
    let mut p = if action == "retake" { last } else { current.or(last) }
        .ok_or("Todavía no hay un punto de escucha.")?;
    if action == "previous" {
        p.aya = p.aya.saturating_sub(1).max(1);
    }
    if action == "next" {
        if p.aya >= count(p.sura)? {
            return Err("Llegaste al final de la sura.".into());
        }
        p.aya += 1;
    }
    Ok(p)
}
pub fn control(
    action: &str,
    sura: Option<u16>,
    aya: Option<u16>,
    volume: Option<u8>,
    speed: Option<f32>,
) -> Result<(), String> {
    let e = engine()?;
    match action {
        "volume" => {
            let volume = volume
                .filter(|v| *v <= 100)
                .ok_or("Volumen fuera de rango.")?;
            {
                let mut i = e
                    .inner
                    .lock()
                    .map_err(|_| "No se pudo acceder a la escucha.")?;
                let mut saved = i.saved.clone();
                saved.volume = volume;
                save(&saved)?;
                i.saved = saved;
                #[cfg(desktop)]
                if let Some(p) = &i.player {
                    p.set_volume(volume as f32 / 100.0);
                }
            }
            #[cfg(target_os = "android")]
            native("volume", serde_json::json!({ "volume": volume }))?;
            Ok(())
        }
        "speed" => {
            crate::log!("quran_audio control speed={speed:?}");
            let speed = speed
                .filter(|s| (0.5..=2.0).contains(s))
                .ok_or("Velocidad fuera de rango (0.5x - 2.0x).")?;
            #[cfg(desktop)]
            let restart = {
                let mut i = e
                    .inner
                    .lock()
                    .map_err(|_| "No se pudo acceder a la escucha.")?;
                let mut saved = i.saved.clone();
                saved.speed = speed;
                save(&saved)?;
                i.saved = saved;
                if i.phase == "playing" {
                    i.position.map(|p| (p, i.single, i.record))
                } else {
                    None
                }
            };
            #[cfg(desktop)]
            if let Some((pos, single, record)) = restart {
                start(pos, false, single, record)?;
            }
            #[cfg(target_os = "android")]
            {
                let mut i = e
                    .inner
                    .lock()
                    .map_err(|_| "No se pudo acceder a la escucha.")?;
                let mut saved = i.saved.clone();
                saved.speed = speed;
                save(&saved)?;
                i.saved = saved;
                drop(i);
                native("speed", serde_json::json!({ "speed": speed }))?;
            }
            Ok(())
        }
        // Modo de escucha del lector. Se guarda y, si hay una escucha del lector en curso, decide al terminar la aleya actual.
        "mode_sura" | "mode_aya" => {
            let continuous = action == "mode_sura";
            let mut i = e
                .inner
                .lock()
                .map_err(|_| "No se pudo acceder a la escucha.")?;
            let mut saved = i.saved.clone();
            saved.continuous = continuous;
            save(&saved)?;
            i.saved = saved;
            #[cfg(desktop)]
            if i.record && matches!(i.phase.as_str(), "playing" | "loading" | "paused") {
                i.single = !continuous;
            }
            #[cfg(target_os = "android")]
            {
                drop(i);
                let session = native("state", serde_json::json!({}))?;
                let position: Option<Position> = serde_json::from_value(session["position"].clone()).unwrap_or(None);
                if let (Some(p), Some("playing" | "loading" | "paused")) = (position, session["phase"].as_str()) {
                    let end = if continuous { count(p.sura)? } else { p.aya };
                    native("limit", serde_json::json!({ "count": end }))?;
                }
            }
            Ok(())
        }
        "download" => download(sura.ok_or("Falta la sura.")?),
        "cancel" => {
            e.cancel.store(true, Ordering::Relaxed);
            // Corta también la transferencia nativa en curso.
            #[cfg(target_os = "android")]
            native("cancelFetch", serde_json::json!({}))?;
            Ok(())
        }
        "delete" => {
            let sura = sura.ok_or("Falta la sura.")?;
            count(sura)?;
            let mut i = e
                .inner
                .lock()
                .map_err(|_| "No se pudo acceder a la escucha.")?;
            if i.download.phase == "downloading" {
                return Err("Esperá o cancelá la descarga antes de eliminar audio.".into());
            }
            let _storage = STORAGE
                .lock()
                .map_err(|_| "Almacenamiento de audio ocupado.")?;
            match fs::remove_dir_all(folder(sura)) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(format!("No se pudo eliminar el audio: {e}")),
            }
            if i.download.sura == Some(sura) {
                i.download = Download::default();
            }
            Ok(())
        }
        _ => playback_control(e, action, sura, aya),
    }
}
#[cfg(desktop)]
fn playback_control(e: &Engine, action: &str, sura: Option<u16>, aya: Option<u16>) -> Result<(), String> {
    // Escuchar desde el lector respeta el modo guardado; `play_single` es la pronunciación de Árabe coránico.
    let single = !e
        .inner
        .lock()
        .map_err(|_| "No se pudo acceder a la escucha.")?
        .saved
        .continuous;
    match action {
        "play" => start(
            Position {
                sura: sura.ok_or("Falta la sura.")?,
                aya: aya.ok_or("Falta la aleya.")?,
            },
            false,
            single,
            true,
        ),
        "play_single" => start(
            Position {
                sura: sura.ok_or("Falta la sura.")?,
                aya: aya.ok_or("Falta la aleya.")?,
            },
            false,
            true,
            false,
        ),
        "stop" => {
            stop();
            Ok(())
        }
        "pause" => {
            let mut i = e
                .inner
                .lock()
                .map_err(|_| "No se pudo acceder a la escucha.")?;
            if matches!(i.phase.as_str(), "playing" | "loading") {
                if let Some(p) = &i.player {
                    p.pause();
                }
                i.phase = "paused".into();
            }
            Ok(())
        }
        "resume" => {
            let _coordinate = crate::audio::COORDINATION
                .lock()
                .map_err(|_| "No se pudo coordinar el audio.")?;
            if crate::audio::is_playing() {
                return Err("El aviso de rezo todavía está sonando.".into());
            }
            let mut i = e
                .inner
                .lock()
                .map_err(|_| "No se pudo acceder a la escucha.")?;
            if i.phase == "paused" {
                if let Some(p) = &i.player {
                    p.play();
                    i.phase = "playing".into();
                } else {
                    i.phase = "loading".into();
                }
                i.interrupted = false;
            }
            Ok(())
        }
        "previous" | "next" | "retry" | "retake" => {
            let (current, last) = {
                let i = e
                    .inner
                    .lock()
                    .map_err(|_| "No se pudo acceder a la escucha.")?;
                (i.position, i.saved.last)
            };
            start(target(action, current, last)?, matches!(action, "previous" | "next"), single, true)
        }
        _ => Err("Acción de recitación desconocida.".into()),
    }
}

/// Android: el servicio `QuranPlayer` reproduce, pide el foco de audio y cede ante el Adhan.
#[cfg(target_os = "android")]
fn native(action: &str, mut args: serde_json::Value) -> Result<serde_json::Value, String> {
    args["action"] = action.into();
    crate::android_alerts::call("quran", args)
}
#[cfg(target_os = "android")]
fn playback_control(e: &Engine, action: &str, sura: Option<u16>, aya: Option<u16>) -> Result<(), String> {
    let continuous = e
        .inner
        .lock()
        .map_err(|_| "No se pudo acceder a la escucha.")?
        .saved
        .continuous;
    let start = |p: Position, keep_pause: bool, single: bool| -> Result<(), String> {
        number(p)?;
        let (volume, speed) = {
            let i = e
                .inner
                .lock()
                .map_err(|_| "No se pudo acceder a la escucha.")?;
            (i.saved.volume, i.saved.speed)
        };
        let end_aya = if single { p.aya } else { count(p.sura)? };
        native(
            "play",
            serde_json::json!({ "sura": p.sura, "aya": p.aya, "count": end_aya, "volume": volume, "speed": speed, "keep": keep_pause }),
        )
        .map(|_| ())
    };
    match action {
        "play" => start(
            Position {
                sura: sura.ok_or("Falta la sura.")?,
                aya: aya.ok_or("Falta la aleya.")?,
            },
            false,
            !continuous,
        ),
        "play_single" => start(
            Position {
                sura: sura.ok_or("Falta la sura.")?,
                aya: aya.ok_or("Falta la aleya.")?,
            },
            false,
            true,
        ),
        "stop" | "pause" | "resume" => native(action, serde_json::json!({})).map(|_| ()),
        "previous" | "next" | "retry" | "retake" => {
            let current: Option<Position> =
                serde_json::from_value(native("state", serde_json::json!({}))?["position"].clone())
                    .unwrap_or(None);
            let last = e
                .inner
                .lock()
                .map_err(|_| "No se pudo acceder a la escucha.")?
                .saved
                .last;
            start(target(action, current, last)?, matches!(action, "previous" | "next"), !continuous)
        }
        _ => Err("Acción de recitación desconocida.".into()),
    }
}
#[cfg(target_os = "android")]
fn jni_position(sura: jni::sys::jint, aya: jni::sys::jint) -> Result<Position, String> {
    let p = Position {
        sura: u16::try_from(sura).map_err(|_| "Sura inválida.")?,
        aya: u16::try_from(aya).map_err(|_| "Aleya inválida.")?,
    };
    number(p)?;
    Ok(p)
}
/// El servicio pide cada aleya: la ruta del archivo descargado y verificado, o la URL del proveedor.
#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_io_github_marcosrehtanz_adhancompanion_experimental_QuranNative_resolve(
    mut env: jni::JNIEnv,
    _class: jni::objects::JClass,
    sura: jni::sys::jint,
    aya: jni::sys::jint,
) -> jni::sys::jstring {
    let result = std::panic::catch_unwind(|| -> Result<String, String> {
        let p = jni_position(sura, aya)?;
        engine()?;
        let mut source = match cached(p)? {
            Some(_) => serde_json::json!({ "path": file(p).to_string_lossy() }),
            None => serde_json::json!({ "url": url(p)? }),
        };
        source["name"] = counts()[p.sura as usize - 1].name.clone().into();
        Ok(source.to_string())
    });
    match result {
        Ok(Ok(json)) => env
            .new_string(json)
            .map(|s| s.into_raw())
            .unwrap_or(std::ptr::null_mut()),
        Ok(Err(error)) => {
            let _ = env.throw_new("java/lang/IllegalStateException", error);
            std::ptr::null_mut()
        }
        Err(_) => {
            let _ = env.throw_new("java/lang/IllegalStateException", "No se pudo preparar la aleya.");
            std::ptr::null_mut()
        }
    }
}
/// Guarda la última aleya escuchada (Retomar escucha), igual que en escritorio.
#[cfg(target_os = "android")]
#[unsafe(no_mangle)]
pub extern "system" fn Java_io_github_marcosrehtanz_adhancompanion_experimental_QuranNative_listened(
    mut env: jni::JNIEnv,
    _class: jni::objects::JClass,
    sura: jni::sys::jint,
    aya: jni::sys::jint,
) {
    let result = std::panic::catch_unwind(|| -> Result<(), String> {
        let p = jni_position(sura, aya)?;
        let mut i = engine()?
            .inner
            .lock()
            .map_err(|_| "No se pudo acceder a la escucha.")?;
        if i.saved.last != Some(p) {
            let mut saved = i.saved.clone();
            saved.last = Some(p);
            save(&saved)?;
            i.saved = saved;
        }
        Ok(())
    });
    if !matches!(result, Ok(Ok(()))) {
        let _ = env.throw_new("java/lang/IllegalStateException", "No se pudo guardar el punto de escucha.");
    }
}

#[cfg(desktop)]
static WORD_SESSION: AtomicU64 = AtomicU64::new(0);

/// Descarga (con caché local) y reproduce la pronunciación de una palabra o letra árabe en escritorio.
#[cfg(desktop)]
pub fn play_arabic_word(text: &str) -> Result<(), String> {
    let clean = text.trim();
    if clean.is_empty() {
        return Err("Texto vacío.".into());
    }
    // Solo palabras o frases cortas: limita lo que se envía al servicio de voz y el tamaño de la caché.
    if clean.chars().count() > 80 {
        return Err("El texto es demasiado largo para la pronunciación.".into());
    }
    let session = WORD_SESSION.fetch_add(1, Ordering::SeqCst) + 1;
    let hash = format!("{:x}", Sha256::digest(clean.as_bytes()));
    let dir = crate::config::config_dir().join("arabic-audio");
    fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear la carpeta de audio: {e}"))?;
    let cached_file = dir.join(format!("{hash}.mp3"));

    let bytes = if let Ok(data) = fs::read(&cached_file) {
        data
    } else {
        use std::fmt::Write;
        let mut encoded = String::with_capacity(clean.len() * 3);
        for b in clean.as_bytes() {
            let _ = write!(encoded, "%{b:02X}");
        }
        let tts_url = format!(
            "https://translate.google.com/translate_tts?ie=UTF-8&tl=ar&client=tw-ob&q={encoded}"
        );
        let temp = transfer_path()?;
        let out = Command::new("curl")
            .args([
                "--disable",
                "--fail",
                "--silent",
                "--show-error",
                "--proto",
                "=https",
                "--connect-timeout",
                "8",
                "--max-time",
                "15",
                "--max-filesize",
                "1048576",
                "-A",
                "Mozilla/5.0",
                "-o",
            ])
            .arg(&temp)
            .arg(&tts_url)
            .output()
            .map_err(|e| format!("No se pudo ejecutar curl: {e}"))?;
        if !out.status.success() {
            let _ = fs::remove_file(&temp);
            let msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if msg.is_empty() {
                "No se pudo descargar la pronunciación (verificá la conexión).".into()
            } else {
                format!("No se pudo descargar la pronunciación: {msg}")
            });
        }
        let data = fs::read(&temp).map_err(|e| {
            let _ = fs::remove_file(&temp);
            format!("No se pudo leer el audio descargado: {e}")
        })?;
        let _ = fs::remove_file(&temp);
        let mut dec = decode(data.clone())?;
        if dec.next().is_none() {
            return Err("El audio de pronunciación no es válido.".into());
        }
        let _ = atomic_write(&cached_file, &data);
        data
    };

    if WORD_SESSION.load(Ordering::SeqCst) != session {
        return Ok(());
    }

    let source = decode(bytes)?;
    // Los avisos de rezo tienen prioridad: no empieza mientras suena uno y se corta si empieza.
    {
        let _coordinate = crate::audio::COORDINATION
            .lock()
            .map_err(|_| "No se pudo coordinar el audio.")?;
        if crate::audio::is_playing() {
            return Err("Hay un aviso de rezo sonando.".into());
        }
    }
    let mut device = rodio::DeviceSinkBuilder::open_default_sink()
        .map_err(|e| format!("Dispositivo de audio: {e}"))?;
    device.log_on_drop(false);
    let player = rodio::Player::connect_new(device.mixer());
    let vol = engine()
        .ok()
        .and_then(|e| e.inner.lock().ok().map(|i| i.saved.volume))
        .unwrap_or(70);
    player.set_volume(vol as f32 / 100.0);
    player.append(source);
    while !player.empty() {
        if WORD_SESSION.load(Ordering::SeqCst) != session || crate::audio::is_playing() {
            player.stop();
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    Ok(())
}
