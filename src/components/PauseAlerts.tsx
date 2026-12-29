import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { NumberInput } from "./NumberInput";
import { AlertCircle, BellOff } from "lucide-react";

/** «jueves 29 de octubre» a partir de YYYY-MM-DD (al mediodía, para no depender de la zona). */
export function fechaVuelta(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("es", { weekday: "long" })} ${d.getDate()} de ${d.toLocaleDateString("es", { month: "long" })}`;
}

/** ¿Los avisos están en pausa hoy? `pausedUntil` es el día en que vuelven. */
export const enPausa = (pausedUntil: string | null | undefined, today: string) => !!pausedUntil && !!today && today < pausedUntil;

/** Días que faltan desde `today` (YYYY-MM-DD) hasta `iso`. */
function diasHasta(iso: string, today: string): number {
  return Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
}

const RAPIDOS = [1, 3, 7];

/**
 * Pausa de todos los avisos (Adhan, preaviso y recordatorio). Es una acción inmediata, no una
 * edición con borrador: el core guarda solo la fecha de vuelta y no pregunta ni guarda el motivo.
 *
 * Estados (fuente de verdad: `follow_up.paused_until` del config confirmado + `today` del schedule):
 * - Día de hoy desconocido (`today === ""`: schedule cargando o con error): no se puede decidir si
 *   la pausa sigue vigente. Sin fecha guardada → «Consultando…»; con fecha guardada → se muestra esa
 *   fecha y solo se ofrece «Reanudar ahora» (válido en cualquier caso). Nunca se ofrece «Pausar».
 * - Activos (sin fecha o ya vencida) → botones rápidos 1, 3 y 7 días y «Otro…».
 *   «Otro…» abre un mini formulario local (no un borrador de configuración): días 1–60 con
 *   NumberInput; «Pausar» se deshabilita con el campo vacío o fuera de rango; «Cancelar» lo cierra.
 * - Pausando (`busy` con `pidiendo = N`) → «Pausando los avisos por N días…», el botón elegido marcado
 *   y todos deshabilitados (el core además valida 1–60 y serializa con el guardado).
 * - En pausa (`today < paused_until`) → «Vuelven el jueves 31 (faltan 2 días)» + «Reanudar ahora».
 * - Reanudando → «Reanudando los avisos…».
 * - La interfaz no muestra «en pausa» hasta que el core responde. Al vencer la fecha, la pantalla se
 *   reconstruye como «activos» al volver (la condición depende de `today`).
 * - Error: en Android `set_pause` guarda el archivo y después reprograma las alarmas; si esto último
 *   falla, el cambio ya quedó persistido. Por eso el error vuelve a leer `get_config` y, si el
 *   archivo refleja el cambio, lo adopta (`onChanged`) y explica que faltó reprogramar; si no lo
 *   refleja, informa que no se aplicó («Nada cambió»). Si la relectura también falla, lo dice sin suponer nada.
 * - `disabled`: hay un guardado de configuración en curso.
 */
export function PauseAlerts({ pausedUntil, today, disabled, onChanged }: {
  pausedUntil?: string | null; today: string; disabled: boolean; onChanged: (saved: unknown) => void;
}) {
  const [days, setDays] = useState<number | "">(14);
  const [otro, setOtro] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pidiendo, setPidiendo] = useState<number | null>(null);
  const [error, setError] = useState("");
  const paused = enPausa(pausedUntil, today);
  const hoyDesconocido = !today;

  async function apply(value: number | null) {
    if (busy) return;
    setBusy(true); setError(""); setPidiendo(value);
    try { onChanged(await invoke("set_pause", { days: value })); setOtro(false); }
    catch (e) {
      const accion = value === null ? "reanudar" : "pausar";
      try {
        const saved = await invoke<{ follow_up?: { paused_until?: string | null } }>("get_config");
        const guardada = saved.follow_up?.paused_until ?? null;
        // ¿El archivo confirmado ya tiene el cambio pedido?
        const aplicado = value === null ? guardada === null : guardada !== null && guardada !== (pausedUntil ?? null);
        if (aplicado) {
          onChanged(saved);
          setOtro(false);
          setError(value === null
            ? `Los avisos quedaron reanudados, pero no se pudieron reprogramar: ${e}`
            : `La pausa quedó guardada, pero no se pudieron reprogramar los avisos: ${e}`);
        } else {
          setError(`No se pudo ${accion}: ${e}. Nada cambió.`);
        }
      } catch (e2) {
        setError(`No se pudo ${accion} los avisos: ${e}. Tampoco se pudo confirmar el estado guardado: ${e2}`);
      }
    }
    finally { setBusy(false); setPidiendo(null); }
  }

  const invalid = days === "" || days < 1 || days > 60;
  const nDias = (n: number) => n === 1 ? "1 día" : `${n} días`;
  const faltan = paused && pausedUntil ? diasHasta(pausedUntil, today) : 0;

  return <section className="tarjeta-pref tarjeta-pausa" aria-labelledby="pausa-titulo">
    <div className="tp-cab"><h2 id="pausa-titulo">Pausa de avisos</h2></div>
    <div className="tp-cuerpo">
      {hoyDesconocido ? (pausedUntil ? <>
        <p className="estado-frase" role="status">Hay una pausa guardada hasta el <b>{fechaVuelta(pausedUntil)}</b>. Consultando el día de hoy para confirmar si sigue vigente…</p>
        <div className="botonera"><button type="button" className="boton boton--secundario" disabled={disabled || busy} onClick={() => void apply(null)}>{busy ? "Reanudando…" : "Reanudar ahora"}</button></div>
      </> : <p className="cargando" role="status"><span className="spinner" aria-hidden="true" />Consultando…</p>)
      : paused ? <>
        <p className="estado-frase" role="status"><BellOff size={18} aria-hidden="true" />{busy ? "Reanudando los avisos…" : <>Vuelven el <b>{fechaVuelta(pausedUntil!)}</b>{faltan > 0 ? ` (${faltan === 1 ? "falta 1 día" : `faltan ${faltan} días`})` : ""}</>}</p>
        <p className="ayuda-campo">Sin Adhan, preaviso ni recordatorio hasta entonces. Podés seguir marcando tus rezos.</p>
        <div className="botonera"><button type="button" className="boton boton--secundario" disabled={disabled || busy} onClick={() => void apply(null)}>{busy ? "Reanudando…" : "Reanudar ahora"}</button></div>
      </> : <>
        <p className="estado-frase" role="status">{busy && pidiendo ? `Pausando los avisos por ${nDias(pidiendo)}…` : "Los avisos están activos."}</p>
        <p className="ayuda-campo">Pausar calla el Adhan, el preaviso y el recordatorio. Los rezos de esos días no se cuentan como perdidos.</p>
        <div className="chips" role="group" aria-label="Pausar durante">
          {RAPIDOS.map(n => <button type="button" key={n} className="chip" aria-pressed={pidiendo === n} disabled={disabled || busy} onClick={() => { setOtro(false); void apply(n); }}>{nDias(n)}</button>)}
          <button type="button" className="chip" aria-pressed={otro} aria-expanded={otro} disabled={disabled || busy} onClick={() => setOtro(o => !o)}>Otro…</button>
        </div>
        {otro && <div className="pausa-otro">
          <label className="rot" htmlFor="pausa-dias">Pausar durante</label>
          <NumberInput id="pausa-dias" min={1} max={60} step={1} fallback={14} unidad="días" stepper mostrarRango value={days} disabled={disabled || busy} onChange={setDays} />
          <div className="botonera">
            <button type="button" className="boton boton--secundario" disabled={busy} onClick={() => setOtro(false)}>Cancelar</button>
            <button type="button" className="boton boton--primario" disabled={disabled || busy || invalid} onClick={() => typeof days === "number" && void apply(days)}>{busy && pidiendo === days ? "Pausando…" : "Pausar"}</button>
          </div>
        </div>}
        <p className="accion-inmediata__nota">Se aplica al instante.</p>
      </>}
      {error && <div className="aviso aviso--error aviso--compacto" role="alert"><AlertCircle size={18} aria-hidden="true" /><div className="aviso__cuerpo"><p className="aviso__texto">{error}</p></div></div>}
    </div>
  </section>;
}
