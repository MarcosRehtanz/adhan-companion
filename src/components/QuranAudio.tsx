import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, CheckCircle2, Download, LoaderCircle, Pause, Play, RotateCw, SkipForward, SlidersHorizontal, Square, Volume2, X } from "lucide-react";
import { positionLabel, SURAS, type Position } from "../lib/quran";
import { downloadView, listenSummary, sessionView, type AudioState, type PendingAudioAction } from "../lib/quran-audio-state";

/** Resultado de un comando de escucha: el error se devuelve para que quien llama lo muestre donde corresponde. */
export interface AudioResult { ok: boolean; error?: string }

export function useQuranAudio(enabled: boolean, sura: number) {
  const [state, setState] = useState<AudioState | null>(null);
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelRequested, setCancelRequested] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAudioAction | null>(null);
  const active = useRef(false);
  const requested = useRef(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    try {
      const value = await invoke<AudioState>("quran_audio_status", { sura });
      if (active.current && id === sequence.current) { setState(value); setStatusError(""); if (value.download.phase !== "downloading") setCancelRequested(false); }
    } catch (e) { if (active.current && id === sequence.current) setStatusError(String(e)); }
  }, [sura]);
  useEffect(() => {
    if (!enabled) return;
    active.current = true;
    let pending = false;
    const poll = async () => { if (pending) return; pending = true; try { await refresh(); } finally { pending = false; } };
    void poll();
    const timer = window.setInterval(() => { if (!document.hidden) void poll(); }, 1000);
    return () => { active.current = false; sequence.current++; window.clearInterval(timer); };
  }, [enabled, refresh]);
  /**
   * Ejecuta un comando del core. Uno a la vez: si hay otro en vuelo devuelve el error sin enviarlo (el core también
   * valida). `quiet` no deja el error en el reproductor: lo muestra quien llamó (opciones, descargas).
   */
  const exec = useCallback(async (action: string, options: { position?: Position; volume?: number; speed?: number; quiet?: boolean } = {}): Promise<AudioResult> => {
    if (requested.current) return { ok: false, error: "Hay otra acción de la recitación en curso. Probá de nuevo en un momento." };
    const { position, volume, speed, quiet } = options;
    requested.current = true; setBusy(true); setPendingAction({ action, sura: position?.sura ?? sura });
    if (!quiet) setError("");
    if (action === "cancel") setCancelRequested(true);
    try {
      if (action === "speed" && speed !== undefined) {
        await invoke("quran_audio_set_speed", { speed });
      } else {
        const payload: Record<string, unknown> = { action, sura: position?.sura ?? sura };
        if (position?.aya !== undefined) payload.aya = position.aya;
        if (volume !== undefined) payload.volume = volume;
        if (speed !== undefined) payload.speed = speed;
        await invoke("quran_audio_control", payload);
      }
      await refresh();
      return { ok: true };
    } catch (e) {
      if (active.current) { if (!quiet) setError(String(e)); if (action === "cancel") setCancelRequested(false); }
      return { ok: false, error: String(e) };
    } finally { requested.current = false; if (active.current) { setBusy(false); setPendingAction(null); } }
  }, [refresh, sura]);
  const command = useCallback(async (action: string, position?: Position, volume?: number, speed?: number) => (await exec(action, { position, volume, speed })).ok, [exec]);
  const clearError = useCallback(() => setError(""), []);
  return { state, error: error || statusError, commandError: error, statusError, pendingAction: cancelRequested ? { action: "cancel", sura } : pendingAction, busy, command, exec, refresh, clearError };
}
export type QuranAudioController = ReturnType<typeof useQuranAudio>;

const mib = (n: number) => `${(n / 1048576).toFixed(1)} MiB`;
const speedLabel = (n: number) => `${Number(n.toFixed(2)).toLocaleString("es")}x`;

/**
 * Minirreproductor: la capa inferior del lector en estado «recitación». Una fila con la aleya que suena, su estado y
 * tres acciones que dependen de la fase que informa el core (ver `sessionView`):
 * - sonando: Pausar · Siguiente · Opciones; cargando: las mismas, deshabilitadas salvo Opciones;
 * - en pausa (también la pausa por un aviso de rezo, que nunca se reanuda sola): Reanudar · Detener · Opciones;
 * - error: Reintentar (repite la misma aleya) · Cerrar (termina la sesión) · Opciones.
 * No hay ▶ para empezar: la escucha empieza siempre desde una aleya. Tocar la referencia lleva a la aleya que suena.
 */
export function MiniPlayer({ audio, onLocate, onOptions, optionsOpen, optionsRef, onDismiss }: { audio: QuranAudioController; onLocate: (p: Position) => void; onOptions: () => void; optionsOpen: boolean; optionsRef: React.Ref<HTMLButtonElement>; onDismiss: () => void }) {
  const { state, busy, command, commandError } = audio;
  const view = sessionView(state, commandError);
  if (view.kind === "none") return null;
  const pos = view.position;
  const downloading = state?.download.phase === "downloading";
  const icon = view.kind === "loading" || (busy && view.kind !== "error") ? <LoaderCircle size={20} className="quran-state-spinner" />
    : view.kind === "error" ? <AlertCircle size={20} /> : view.kind === "paused" ? <Pause size={20} /> : <Volume2 size={20} />;
  const speed = state && state.speed && Math.abs(state.speed - 1) > 0.001 ? ` · ${speedLabel(state.speed)}` : "";
  const detail = view.kind === "error" ? view.error
    : commandError ? commandError
    : view.kind === "loading" ? "Cargando la aleya…"
    : view.kind === "paused" ? (view.interrupted ? "Pausada por un aviso de rezo" : "En pausa")
    : `Recitando · Parhizgar${speed}`;
  const alert = view.kind === "error" || !!commandError;
  const atEnd = !!pos && pos.aya >= SURAS[pos.sura - 1].count;
  return <div className={"quran-capa quran-mini" + (view.kind === "error" ? " error" : "")} role="region" aria-label="Recitación">
    {state?.notifications === false && <div className="quran-mini-aviso" role="alert"><span>Para escuchar, permití las notificaciones de la app: desde ahí podés pausar o detener la recitación.</span><button className="link-button" disabled={busy} onClick={() => void invoke("android_alert_status", { action: "notifications" }).then(audio.refresh, audio.refresh)}>Permitir</button></div>}
    <div className="quran-fila52">
      <span className={"quran-mini-ico " + view.kind} aria-hidden="true">{icon}</span>
      {pos ? <button className="quran-mini-ref" title="Ir a la aleya de la recitación" onClick={() => onLocate(pos)}>
        <b>{pos.sura}:{pos.aya} · {SURAS[pos.sura - 1].name}</b>
        <span role={alert ? "alert" : "status"} className={alert ? "error" : undefined}>{detail}</span>
      </button> : <p className="quran-mini-ref" role="alert"><b>Recitación</b><span className="error">{detail}</span></p>}
      <div className="quran-mini-acciones" role="group" aria-label="Controles de recitación">
        {view.kind === "playing" || view.kind === "loading" ? <>
          <button className="quran-accion" disabled={busy || view.kind === "loading"} onClick={() => void command("pause")}><Pause size={20} /><span>Pausar</span></button>
          <button className="quran-accion" disabled={busy || view.kind === "loading" || atEnd} title={atEnd ? "Es la última aleya de la sura" : "Aleya siguiente"} onClick={() => void command("next")}><SkipForward size={20} /><span>Siguiente</span></button>
        </> : view.kind === "paused" ? <>
          <button className="quran-accion" disabled={busy} onClick={() => void command("resume")}><Play size={20} /><span>Reanudar</span></button>
          <button className="quran-accion" disabled={busy} title="Terminar la recitación" onClick={() => void command("stop")}><Square size={18} /><span>Detener</span></button>
        </> : <>
          {view.kind === "error" && view.retry && <button className="quran-accion" disabled={busy} onClick={() => void command("retry")}><RotateCw size={19} /><span>Reintentar</span></button>}
          <button className="quran-accion" disabled={busy} title="Cerrar la recitación" onClick={() => { if (view.kind === "error" && view.session) void command("stop"); onDismiss(); }}><X size={20} /><span>Cerrar</span></button>
        </>}
        <button ref={optionsRef} className="quran-accion" aria-haspopup="dialog" aria-expanded={optionsOpen} title="Opciones de recitación" onClick={onOptions}>
          <SlidersHorizontal size={19} /><span>Opciones</span>{downloading && <i className="quran-download-dot" aria-label="Descarga en curso" />}
        </button>
      </div>
    </div>
  </div>;
}

/** Borrador único del editor «Escucha»: volumen, velocidad y alcance se guardan juntos. */
export interface ListenDraft { volume: number; speed: number; continuous: boolean }
export interface ListenEditor { draft: ListenDraft; error: string }
const SPEED_PRESETS = [0.75, 0.85, 1, 1.25, 1.5];

/**
 * Opciones de recitación: globo junto a su botón en escritorio y hoja inferior en el celular, sobre la superficie de
 * lectura y sin velo. Tres secciones:
 *
 * **Escucha** (regla general de preferencias: lectura → Editar → borrador → Guardar/Cancelar). Estados:
 * - consultando: sin estado del core todavía, no se puede editar;
 * - lectura: resumen «Volumen 80 % · 1x · Toda la sura» y Editar;
 * - edición: borrador propio (`editor`, vive en el lector, así que cerrar el panel no lo pierde); «Sin cambios» o
 *   «Cambios sin guardar»; Guardar se habilita solo con cambios;
 * - guardando: todo deshabilitado; se envía en secuencia solo lo que cambió (volumen → velocidad → «Al escuchar»);
 * - error: el borrador se conserva, la barra dice qué quedó confirmado y qué falló, y Guardar pasa a «Reintentar»
 *   (vuelve a comparar contra lo que informa el core, así que no repite lo ya guardado);
 * - guardado: etiqueta «Guardado» 4 s y vuelve a lectura.
 * Con una escucha en curso se aclara que «Al escuchar» se aplica al terminar la aleya que suena.
 *
 * **Sin conexión**: estado de la descarga de la sura en pantalla según `downloadView` (cada estado solo con sus
 * acciones). **Fuentes**: condiciones del proveedor.
 */
export function RecitationOptions({ audio, sura, anchor, editor, setEditor, onClose }: { audio: QuranAudioController; sura: number; anchor: HTMLElement | null; editor: ListenEditor | null; setEditor: (e: ListenEditor | null) => void; onClose: (restoreFocus: boolean) => void }) {
  const { state, busy, exec, pendingAction, statusError, refresh } = audio;
  const root = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [place, setPlace] = useState<CSSProperties>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  useLayoutEffect(() => {
    const locate = () => {
      if (!anchor || anchor.closest(".mobile")) { setPlace({}); return; }
      const r = anchor.getBoundingClientRect();
      const right = Math.max(12, Math.round(window.innerWidth - r.right - 6));
      const arrow = `${Math.round(window.innerWidth - right - r.left - r.width / 2 - 6)}px`;
      // Desde la barra superior se abre hacia abajo; desde el reproductor, hacia arriba.
      if (r.top < window.innerHeight / 2) setPlace({ top: Math.round(r.bottom + 8), right, maxHeight: Math.round(window.innerHeight - r.bottom - 24), "--flecha": arrow } as CSSProperties);
      else setPlace({ bottom: Math.round(window.innerHeight - r.top + 8), right, maxHeight: Math.round(r.top - 24), "--flecha": arrow } as CSSProperties);
    };
    locate();
    window.addEventListener("resize", locate);
    return () => window.removeEventListener("resize", locate);
  }, [anchor]);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>(".quran-opciones-cabecera button")?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); close.current(true); } };
    const onPointer = (event: PointerEvent) => { const target = event.target as Node; if (!root.current?.contains(target) && !anchor?.contains(target)) close.current(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [anchor]);
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 4000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  const confirmed: ListenDraft | null = state ? { volume: state.volume, speed: state.speed ?? 1, continuous: state.continuous !== false } : null;
  const draft = editor?.draft ?? null;
  const pendingSteps = (d: ListenDraft, c: ListenDraft) => [
    ...(d.volume !== c.volume ? [{ label: "el volumen", run: () => exec("volume", { volume: d.volume, quiet: true }) }] : []),
    ...(Math.abs(d.speed - c.speed) > 0.001 ? [{ label: "la velocidad", run: () => exec("speed", { speed: d.speed, quiet: true }) }] : []),
    ...(d.continuous !== c.continuous ? [{ label: "«Al escuchar»", run: () => exec(d.continuous ? "mode_sura" : "mode_aya", { quiet: true }) }] : []),
  ];
  const changed = !!draft && !!confirmed && pendingSteps(draft, confirmed).length > 0;
  const edit = (patch: Partial<ListenDraft>) => draft && setEditor({ draft: { ...draft, ...patch }, error: editor!.error });
  async function save() {
    if (!draft || !confirmed || saving) return;
    setSaving(true);
    const done: string[] = [];
    for (const step of pendingSteps(draft, confirmed)) {
      const result = await step.run();
      if (!result.ok) {
        const kept = done.length ? `Se guardó ${done.join(" y ")}. ` : "";
        setEditor({ draft, error: `${kept}No se pudo guardar ${step.label}: ${result.error}` });
        setSaving(false);
        return;
      }
      done.push(step.label);
    }
    setSaving(false);
    setEditor(null);
    setSaved(true);
  }

  const download = downloadView(state, sura, pendingAction, statusError);
  const offline = state?.offline.sura === sura ? state.offline : null;
  const downloading = state?.download.phase === "downloading";
  const cancelling = pendingAction?.action === "cancel";
  const session = sessionView(state, "");
  const sessionPos = session.kind === "playing" || session.kind === "loading" || session.kind === "paused" ? session.position : null;
  async function run(action: string) {
    setDownloadError("");
    const result = await exec(action, { quiet: true });
    if (!result.ok) setDownloadError(result.error ?? "");
  }
  const heroIcon = download.kind === "complete" ? <CheckCircle2 size={28} />
    : ["loading", "downloading", "cancelling", "deleting"].includes(download.kind) ? <LoaderCircle size={28} className="quran-state-spinner" />
    : ["error", "damaged", "unavailable"].includes(download.kind) ? <AlertCircle size={28} /> : <Download size={28} />;
  const heroTone = download.kind === "complete" ? "ok" : ["error", "damaged", "unavailable"].includes(download.kind) ? "error" : ["partial", "cancelled"].includes(download.kind) ? "atencion" : ["downloading", "cancelling", "deleting"].includes(download.kind) ? "curso" : "";
  const heroDetail = download.kind === "damaged" ? state?.storage_error
    : download.kind === "error" ? state?.download.error
    : download.kind === "unavailable" ? statusError
    : offline && !["loading"].includes(download.kind) && offline.total > 0 ? `${offline.completed} de ${offline.total} aleyas · ${mib(offline.bytes)}` : "";

  return <section ref={root} className="quran-opciones" style={place} role="dialog" aria-labelledby="quran-opciones-titulo" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(true); } }}>
    <header className="quran-opciones-cabecera">
      <h2 id="quran-opciones-titulo">Opciones de recitación</h2>
      <button className="quran-icon" aria-label="Cerrar opciones de recitación" onClick={() => onClose(true)}><X size={18} /></button>
    </header>
    <div className="quran-opciones-cuerpo">
      <section className={"quran-op-seccion" + (draft ? " editando" : "")} aria-labelledby="quran-op-escucha">
        <div className="quran-op-cab">
          <h3 id="quran-op-escucha">Escucha</h3>
          {!draft && (saved ? <span className="etiqueta etiqueta--exito" role="status"><CheckCircle2 size={13} />Guardado</span>
            : <button className="link-button" disabled={!confirmed} onClick={() => { setSaved(false); confirmed && setEditor({ draft: confirmed, error: "" }); }}>Editar</button>)}
        </div>
        <p className="quran-op-nota">Shahriar Parhizgar · recitación en árabe</p>
        {!confirmed ? <p className="cargando"><span className="spinner" />Consultando la escucha…</p>
          : !draft ? <p className="quran-op-resumen">{listenSummary(confirmed)}</p>
          : <fieldset className="quran-op-editor" disabled={saving}>
            <label className="quran-op-campo"><span>Volumen <b>{draft.volume} %</b></span>
              <input type="range" min="0" max="100" value={draft.volume} onChange={e => edit({ volume: Number(e.target.value) })} /></label>
            <div className="quran-op-campo"><label htmlFor="quran-op-velocidad">Velocidad <b>{speedLabel(draft.speed)}</b></label>
              <input id="quran-op-velocidad" type="range" min="0.5" max="2" step="0.05" value={draft.speed} onChange={e => edit({ speed: Math.round(Number(e.target.value) * 100) / 100 })} />
              <div className="quran-op-chips" role="group" aria-label="Velocidades frecuentes">{SPEED_PRESETS.map(p => <button key={p} type="button" className="chip" aria-pressed={Math.abs(draft.speed - p) < 0.001} onClick={() => edit({ speed: p })}>{speedLabel(p)}</button>)}</div>
            </div>
            <fieldset className="quran-op-campo quran-op-alcance"><legend>Al escuchar</legend>
              <label className="quran-op-radio"><input type="radio" name="quran-op-alcance" checked={draft.continuous} onChange={() => edit({ continuous: true })} /><span><b>Toda la sura</b><small>Sigue con la aleya siguiente hasta el final de la sura.</small></span></label>
              <label className="quran-op-radio"><input type="radio" name="quran-op-alcance" checked={!draft.continuous} onChange={() => edit({ continuous: false })} /><span><b>Solo la aleya</b><small>Se detiene al terminar la aleya elegida.</small></span></label>
            </fieldset>
            {sessionPos && <p className="aviso aviso--info aviso--compacto" role="status">Hay una escucha en curso ({positionLabel(sessionPos)}): «Al escuchar» se aplica al terminar esa aleya; el volumen y la velocidad, enseguida.</p>}
            <div className="quran-pref-acciones">
              {editor!.error ? <p className="aviso aviso--error aviso--compacto" role="alert">{editor!.error}</p>
                : <span className="quran-pa-estado" role="status">{saving ? <><span className="spinner" />Guardando…</> : changed ? <><i className="quran-punto-oro" aria-hidden="true" />Cambios sin guardar</> : "Sin cambios"}</span>}
              <div className="quran-pa-botones">
                <button className="boton boton--secundario" disabled={saving} onClick={() => setEditor(null)}>Cancelar</button>
                <button className="boton boton--primario" disabled={saving || busy || !changed} onClick={() => void save()}>{editor!.error ? "Reintentar" : "Guardar"}</button>
              </div>
            </div>
          </fieldset>}
      </section>

      <section className="quran-op-seccion" aria-labelledby="quran-op-offline">
        <h3 id="quran-op-offline">Sin conexión · {sura}. {SURAS[sura - 1].name}</h3>
        <div className={"quran-hero " + heroTone} role="status" aria-live="polite">
          <span className="quran-hero-ico" aria-hidden="true">{heroIcon}</span>
          <p className="quran-hero-t">{download.label}</p>
          {heroDetail && <p className="quran-hero-d">{heroDetail}</p>}
          {downloading && state?.download.sura === sura && <><progress value={state.download.completed} max={state.download.total} aria-label="Progreso de descarga por aleyas" /><p className="quran-hero-d">{state.download.completed} de {state.download.total} aleyas · {mib(state.download.bytes)}</p></>}
        </div>
        {download.blockedByOther && state?.download.sura && <p className="quran-op-nota">Se está descargando {SURAS[state.download.sura - 1].name} ({state.download.completed}/{state.download.total}). Esperá a que termine para modificar esta sura.</p>}
        {downloadError && <p className="aviso aviso--error aviso--compacto" role="alert">{downloadError}</p>}
        <div className="quran-hero-acciones">
          {download.primary && <button className="boton boton--secundario" disabled={busy} onClick={() => void run("download")}><Download size={16} />{download.primary}</button>}
          {downloading && (state?.download.sura === sura || download.blockedByOther) && <button className="boton boton--texto" disabled={busy || cancelling} onClick={() => void run("cancel")}>{cancelling ? "Cancelando…" : "Cancelar descarga"}</button>}
          {download.removable && <button className="boton boton--peligro" disabled={busy} onClick={() => void run("delete")}>{download.kind === "damaged" ? "Eliminar audio dañado" : "Eliminar audio"}</button>}
          {download.kind === "unavailable" && <button className="boton boton--texto" disabled={busy} onClick={() => void refresh()}>Volver a consultar</button>}
        </div>
      </section>

      {state?.last && !sessionPos && <section className="quran-op-seccion quran-op-fila">
        <span><b>Última escucha</b><small>{positionLabel(state.last)}</small></span>
        <button className="boton boton--texto" disabled={busy} onClick={() => { onClose(false); void audio.command("retake"); }}>Retomar escucha</button>
      </section>}

      <details className="quran-op-fuentes"><summary>Acerca de la recitación y sus fuentes</summary>
        <p>Según «Al escuchar», el audio sigue hasta el final de la sura o se detiene al terminar la aleya elegida, también con la ventana cerrada o la pantalla apagada. Puede haber pausas entre aleyas. Los avisos de rezo tienen prioridad; después debés reanudar la escucha manualmente. Escuchar o ver la aleya no cambia tu punto de lectura.</p>
        <p>Las descargas se guardan por sura. Cancelar conserva las aleyas verificadas; eliminar audio conserva marcadores y lectura. Espacio máximo: 300 MiB por sura y 1 GiB en total.</p>
        <p>Recitador: Shahriar Parhizgar. Edición <code>ar.parhizgar</code> de Al Quran Cloud / Islamic Network. Grabaciones originales, sin agregar basmalas ni voces sintéticas. Calidad publicada: 48 kbps; la tasa real puede variar.</p>
        <p>El proveedor publica permisos para redistribución gratuita no comercial y reproducción y descarga personal o educativa. Los derechos permanecen con los recitadores o sus herederos, que pueden solicitar su retirada. Condiciones independientes de MIT, del texto y de la traducción.</p>
        <p><a href="https://alquran.cloud/terms-and-conditions" target="_blank" rel="noreferrer">Condiciones del proveedor</a> · <a href="https://alquran.cloud/cdn" target="_blank" rel="noreferrer">Procedencia</a> · consultadas el 19/10/2026.</p>
      </details>
    </div>
  </section>;
}
