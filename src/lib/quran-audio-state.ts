/** Las acciones de descarga se derivan de los archivos actuales y de la operación activa. */
export interface AudioState {
  phase: string; position: { sura: number; aya: number } | null;
  last: { sura: number; aya: number } | null; volume: number; speed: number;
  /** Modo de escucha del lector: toda la sura (`true`) o solo la aleya pedida. Ausente en cores anteriores: toda la sura. */
  continuous?: boolean;
  error: string; interrupted: boolean; storage_error: string;
  /** Solo Android: la escucha requiere notificaciones para pausar o detener desde ahí. */
  notifications?: boolean;
  offline: { sura: number; completed: number; total: number; bytes: number };
  download: { sura: number | null; phase: string; completed: number; total: number; bytes: number; error: string };
}
export interface PendingAudioAction { action: string; sura: number }
export type DownloadKind = "loading" | "unavailable" | "missing" | "partial" | "downloading" | "cancelling" | "cancelled" | "error" | "damaged" | "complete" | "deleting";
export interface DownloadView {
  kind: DownloadKind;
  label: string;
  primary: string | null;
  removable: boolean;
  blockedByOther: boolean;
}
export function downloadView(state: AudioState | null, sura: number, pending: PendingAudioAction | null, statusError: string): DownloadView {
  const view = (kind: DownloadKind, label: string, primary: string | null = null, removable = false, blockedByOther = false): DownloadView => ({ kind, label, primary, removable, blockedByOther });
  if (statusError) return view("unavailable", "No se pudo consultar la descarga");
  if (!state || state.offline.sura !== sura) return view("loading", "Consultando archivos…");
  const { offline, download } = state;
  const other = download.phase === "downloading" && download.sura !== sura;
  if (pending?.action === "delete" && pending.sura === sura) return view("deleting", "Eliminando audio…");
  if (download.phase === "downloading" && download.sura === sura) {
    return pending?.action === "cancel" ? view("cancelling", "Cancelando descarga…") : view("downloading", "Descargando…");
  }
  // Los archivos actuales prevalecen sobre un resultado histórico de descarga.
  if (state.storage_error) return view("damaged", "Audio dañado o incompleto", null, !other, other);
  if (offline.total > 0 && offline.completed === offline.total) return view("complete", "Disponible sin conexión", null, !other, other);
  if (pending?.action === "download" && pending.sura === sura) return view("downloading", "Iniciando descarga…");
  if (download.sura === sura && download.phase === "error") return view("error", "La descarga no se completó", other ? null : "Reintentar descarga", offline.completed > 0 && !other, other);
  if (download.sura === sura && download.phase === "cancelled") return view("cancelled", "Descarga cancelada", other ? null : offline.completed > 0 ? "Completar descarga" : "Descargar sura", offline.completed > 0 && !other, other);
  if (offline.completed > 0) return view("partial", "Descarga incompleta", other ? null : "Completar descarga", !other, other);
  return view("missing", "Sin descargar", other ? null : "Descargar sura", false, other);
}

/**
 * Estado de la sesión de escucha que muestra la capa inferior del lector. Fuente de verdad: la fase del core
 * (`quran_audio_status`), nunca el botón tocado.
 * - `none`: sin sesión (detenida, sura terminada o sin consultar todavía) y sin error pendiente → la capa queda libre;
 * - `loading` / `playing` / `paused` (con `interrupted` si la pausó un aviso de rezo; nunca se reanuda sola);
 * - `error`: la fase `error` del core (con aleya, se puede reintentar) o un comando que falló sin sesión activa.
 * Un comando que falla con la sesión activa no cambia el estado: el error se muestra en la misma fila.
 */
type AudioPosition = { sura: number; aya: number };
export type SessionView =
  | { kind: "none" }
  | { kind: "loading" | "playing" | "paused"; position: AudioPosition; interrupted: boolean }
  | { kind: "error"; position: AudioPosition | null; error: string; retry: boolean; session: boolean };
export function sessionView(state: AudioState | null, commandError: string): SessionView {
  const p = state?.position ?? null;
  if (state && p && (state.phase === "loading" || state.phase === "playing" || state.phase === "paused")) {
    return { kind: state.phase, position: p, interrupted: state.interrupted };
  }
  if (state?.phase === "error") return { kind: "error", position: p, error: state.error || "No se pudo reproducir la aleya.", retry: !!p, session: true };
  if (commandError) return { kind: "error", position: null, error: commandError, retry: false, session: false };
  return { kind: "none" };
}

/** Resumen de una línea del editor «Escucha»: «Volumen 80 % · 1x · Toda la sura». */
export function listenSummary(v: { volume: number; speed: number; continuous: boolean }): string {
  return `Volumen ${v.volume} % · ${Number(v.speed.toFixed(2)).toLocaleString("es")}x · ${v.continuous ? "Toda la sura" : "Solo la aleya"}`;
}
