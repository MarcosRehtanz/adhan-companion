import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Play, Volume2 } from "lucide-react";
import { PrefFila } from "./TarjetaPref";

export type PrayerAlert = { mode: "adhan" | "tone" | "notification"; tone: "soft" | "double" | "bell"; duration_secs: number };
export type AudioConfig = { volume: number; enabled: Record<string, boolean>; alerts: Record<string, PrayerAlert> };
const prayers = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const modes = { adhan: "Adhan", tone: "Tono discreto", notification: "Solo notificación" };
const tones = { soft: "Suave", double: "Doble pulso", bell: "Campana" };
function alertFor(audio: AudioConfig, key: string): PrayerAlert {
  return audio.alerts[key] ?? { mode: audio.enabled[key] === false ? "notification" : "adhan", tone: "soft", duration_secs: 3 };
}
/**
 * Sonido por rezo (contenido del bloque «adhan»; la tarjeta y Guardar/Cancelar los pone `TarjetaPref`).
 * Estados del sonido (fuente: `alert_playback_status`, consultado cada segundo con la pantalla visible):
 * consultando → sin sonido (no se muestra nada) | sonando (barra con Detener → «Deteniendo…» → oculta)
 * | desconocido (la compilación no lo confirma: en edición se ofrece Detener igual) | error de consulta (aviso con Reintentar).
 * «Probar» existe solo en edición: usa el borrador sin guardarlo y abre la barra en reproducción.
 */
export function PrayerAlertsSettings({ audio, editing, onChange, previewAvailable = true }: { previewAvailable?: boolean; audio: AudioConfig; editing: boolean; onChange: (patch: Partial<AudioConfig>) => void }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState<boolean | null>(null);
  const [queryError, setQueryError] = useState("");
  const [queried, setQueried] = useState(false);
  const lock = useRef(false);
  const active = useRef(false);
  const sequence = useRef(0);
  async function refresh() {
    const id = ++sequence.current;
    try { const value = await invoke<boolean | null>("alert_playback_status"); if (active.current && id === sequence.current) { setPlaying(value); setQueryError(""); setQueried(true); } }
    catch (e) { if (active.current && id === sequence.current) { setPlaying(null); setQueried(true); setQueryError(String(e)); } }
  }
  useEffect(() => {
    active.current = true;
    if (!previewAvailable) return () => { active.current = false; };
    let pending = false;
    const poll = async () => { if (pending || document.hidden) return; pending = true; try { await refresh(); } finally { pending = false; } };
    void poll(); const timer = window.setInterval(() => void poll(), 1000);
    return () => { active.current = false; sequence.current++; window.clearInterval(timer); };
  }, [previewAvailable]);
  function change(key: string, patch: Partial<PrayerAlert>) {
    const alert = { ...alertFor(audio, key), ...patch };
    onChange({ alerts: { ...audio.alerts, [key]: alert }, enabled: { ...audio.enabled, [key]: alert.mode !== "notification" } });
  }
  async function preview(key: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage("");
    try {
      await invoke("preview_alert", { audio, prayer: key });
      await refresh();
      setMessage(alertFor(audio, key).mode === "notification" ? "Notificación de prueba enviada." : "Prueba de sonido iniciada.");
    } catch (error) { setMessage(`No se pudo probar el aviso: ${error}`); }
    finally { lock.current = false; if (active.current) setBusy(false); }
  }
  async function detener() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage("");
    try { await invoke("stop_alert"); await refresh(); }
    catch (e) { setMessage(`No se pudo detener el sonido: ${e}`); }
    finally { lock.current = false; if (active.current) setBusy(false); }
  }
  // Barra «en reproducción»: solo mientras el core confirma que suena (o, en edición, si no puede confirmarlo).
  const barra = previewAvailable && queried && (playing === true || (editing && playing === null && !queryError));
  return <div className="prayer-alerts">
    {barra && <div className="sonando" role="status">
      <Volume2 size={18} aria-hidden="true" />
      <span>{playing === true ? "Aviso sonoro en reproducción" : "No se puede confirmar si hay un aviso sonando"}</span>
      <button type="button" disabled={busy} onClick={() => void detener()}>{busy ? "Deteniendo…" : "Detener"}</button>
    </div>}
    {editing ? <label className="campo">
      <span className="rot">Volumen de los avisos · {audio.volume}%</span>
      <input type="range" min="0" max="100" value={audio.volume} onChange={e => onChange({ volume: +e.target.value })} />
    </label> : null}
    {editing ? <div className="alert-list">{prayers.map(prayer => {
      const key = prayer.toLowerCase(), alert = alertFor(audio, key);
      return <div className="alert-card" key={key}>
        <div className="alert-card-heading"><strong>{prayer}</strong>{previewAvailable && <button type="button" className="boton boton--texto" disabled={busy} onClick={() => preview(key)}><Play size={16} aria-hidden="true" />Probar</button>}</div>
        <div className="alert-fields">
          <label>Aviso<select value={alert.mode} onChange={e => change(key, { mode: e.target.value as PrayerAlert["mode"] })}>{Object.entries(modes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          {alert.mode === "tone" && <><label>Tono<select value={alert.tone} onChange={e => change(key, { tone: e.target.value as PrayerAlert["tone"] })}>{Object.entries(tones).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>Duración<select value={alert.duration_secs} onChange={e => change(key, { duration_secs: +e.target.value })}>{Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option value={n} key={n}>{n} s</option>)}</select></label></>}
        </div>
      </div>;
    })}</div> : <dl className="prefs">
      {prayers.map(prayer => { const alert = alertFor(audio, prayer.toLowerCase()); return <PrefFila key={prayer} rotulo={prayer}>{modes[alert.mode]}{alert.mode === "tone" ? ` · ${tones[alert.tone]} · ${alert.duration_secs} s` : ""}</PrefFila>; })}
      <PrefFila rotulo="Volumen">{audio.volume}%</PrefFila>
    </dl>}
    {queryError && <div className="aviso aviso--error aviso--compacto" role="alert"><div className="aviso__cuerpo"><p className="aviso__texto">No se pudo consultar el sonido: {queryError}</p></div><button type="button" className="link-button" disabled={busy} onClick={() => void refresh()}>Reintentar</button></div>}
    {editing && !previewAvailable && <p className="ayuda-campo">Las pruebas de sonido no están disponibles en esta plataforma.</p>}
    {message && <p className="ayuda-campo" role="status" aria-live="polite">{message}</p>}
    {editing && <p className="ayuda-campo">Probar usa los valores elegidos, sin guardarlos ni marcar el rezo. El volumen es el mismo para el Adhan y los tonos; «Solo notificación» usa el sonido del sistema.</p>}
  </div>;
}
