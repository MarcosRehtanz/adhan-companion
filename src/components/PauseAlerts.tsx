import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { NumberInput } from "./NumberInput";

/** «jueves 29 de octubre» a partir de YYYY-MM-DD (al mediodía, para no depender de la zona). */
export function fechaVuelta(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("es", { weekday: "long" })} ${d.getDate()} de ${d.toLocaleDateString("es", { month: "long" })}`;
}

/** ¿Los avisos están en pausa hoy? `pausedUntil` es el día en que vuelven. */
export const enPausa = (pausedUntil: string | null | undefined, today: string) => !!pausedUntil && !!today && today < pausedUntil;

/**
 * Pausa de todos los avisos (Adhan, preaviso y recordatorio). Es una acción inmediata, no una
 * edición con borrador: el core guarda solo la fecha de vuelta y no pregunta ni guarda el motivo.
 *
 * Estados (fuente de verdad: `follow_up.paused_until` del config confirmado + `today` del schedule):
 * - Día de hoy desconocido (`today === ""`: schedule cargando o con error): no se puede decidir si
 *   la pausa sigue vigente. Sin fecha guardada → «Consultando…»; con fecha guardada → se muestra esa
 *   fecha y solo se ofrece «Reanudar ahora» (válido en cualquier caso). Nunca se ofrece «Pausar».
 * - En pausa (`today < paused_until`) → fecha de vuelta + «Reanudar ahora».
 * - Activos (sin fecha o ya vencida) → días + «Pausar N días».
 * - Operación en curso → «Pausando…»/«Reanudando…», controles deshabilitados (el core valida 1–60).
 * - Error: en Android `set_pause` guarda el archivo y después reprograma las alarmas; si esto último
 *   falla, el cambio ya quedó persistido. Por eso el error vuelve a leer `get_config` y, si el
 *   archivo refleja el cambio, lo adopta (`onChanged`) y explica que faltó reprogramar; si no lo
 *   refleja, informa que no se aplicó. Si la relectura también falla, lo dice sin suponer nada.
 */
export function PauseAlerts({ pausedUntil, today, disabled, onChanged }: {
  pausedUntil?: string | null; today: string; disabled: boolean; onChanged: (saved: unknown) => void;
}) {
  const [days, setDays] = useState<number | "">(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const paused = enPausa(pausedUntil, today);
  const hoyDesconocido = !today;

  async function apply(value: number | null) {
    if (busy) return;
    setBusy(true); setError("");
    try { onChanged(await invoke("set_pause", { days: value })); }
    catch (e) {
      const accion = value === null ? "reanudar" : "pausar";
      try {
        const saved = await invoke<{ follow_up?: { paused_until?: string | null } }>("get_config");
        const guardada = saved.follow_up?.paused_until ?? null;
        // ¿El archivo confirmado ya tiene el cambio pedido?
        const aplicado = value === null ? guardada === null : guardada !== null && guardada !== (pausedUntil ?? null);
        if (aplicado) {
          onChanged(saved);
          setError(value === null
            ? `Los avisos quedaron reanudados, pero no se pudieron reprogramar: ${e}`
            : `La pausa quedó guardada, pero no se pudieron reprogramar los avisos: ${e}`);
        } else {
          setError(`No se pudo ${accion} los avisos: ${e}`);
        }
      } catch (e2) {
        setError(`No se pudo ${accion} los avisos: ${e}. Tampoco se pudo confirmar el estado guardado: ${e2}`);
      }
    }
    finally { setBusy(false); }
  }

  const safeDays = typeof days === "number" ? Math.max(1, Math.min(60, days)) : 7;
  const invalid = days === "" || days < 1 || days > 60;

  return <section className="panel setting-panel">
    <div className="panel-heading"><div><h2>Pausa</h2><p>Sin Adhan, sin preaviso y sin recordatorio durante unos días. Al terminar, los avisos vuelven solos. La app no pregunta ni guarda el motivo.</p></div></div>
    {hoyDesconocido ? (pausedUntil ? <>
      <p role="status">Hay una pausa guardada hasta el <b>{fechaVuelta(pausedUntil)}</b>. Consultando el día de hoy para confirmar si sigue vigente…</p>
      <div className="editor-actions"><button className="secondary-button" disabled={disabled || busy} onClick={() => void apply(null)}>{busy ? "Reanudando…" : "Reanudar ahora"}</button></div>
    </> : <p role="status">Consultando…</p>) : paused ? <>
      <p role="status">Los avisos están en pausa. Vuelven el <b>{fechaVuelta(pausedUntil!)}</b>.</p>
      <div className="editor-actions"><button className="secondary-button" disabled={disabled || busy} onClick={() => void apply(null)}>{busy ? "Reanudando…" : "Reanudar ahora"}</button></div>
    </> : <div className="pausa-fila">
      <label>Días<NumberInput min={1} max={60} step={1} fallback={7} value={days} disabled={disabled || busy} onChange={setDays} /></label>
      <button className="secondary-button" disabled={disabled || busy || invalid} onClick={() => void apply(safeDays)}>{busy ? "Pausando…" : days === "" ? "Pausar…" : `Pausar ${safeDays === 1 ? "un día" : `${safeDays} días`}`}</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
