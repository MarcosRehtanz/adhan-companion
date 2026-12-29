import { Check } from "lucide-react";
import type { Schedule } from "../types";
import { PRAYER_NAMES, hoursOf, prayerReached } from "../lib/prayers";

/**
 * Fila de rezo común a Hoy y Registro (rediseño, etapa 2).
 *
 * Estado base de la fila (`EstadoRezo`), calculado con `estadoDelRezo` a partir de lo que confirmó
 * el core (`schedule.marked` o `get_marked`) y de la misma regla de horario que valida
 * `scheduler::check_mark_time` (`prayerReached`):
 * - `rezado`: marcado en el registro. Tocar desmarca (Hoy: con Deshacer; Registro: con confirmación).
 * - `curso`: el rezo de hoy cuyo tiempo está corriendo y sigue sin marcar («Ahora · tocá para marcar»).
 * - `pasado`: ya llegó su horario (o es un día anterior) y no está marcado («Sin marcar»).
 * - `siguiente`: el próximo rezo de hoy; todavía no se puede marcar (sin círculo, hora en negrita).
 * - `no`: todavía no es la hora; deshabilitado.
 * - `consultando`: hoy sin horarios conocidos; no se puede decidir si llegó, así que no se marca.
 *
 * Encima del estado base, dos estados de operación que decide quien usa la fila:
 * - `guardando`: el pedido salió y el core no respondió. Spinner en la marca; nunca se muestra el
 *   estado nuevo antes de la confirmación.
 * - `error`: el último pedido sobre este rezo falló; la fila conserva el estado confirmado, lo dice
 *   y tocar es el reintento. El detalle va en un aviso del bloque que hizo el pedido.
 * `bloqueada` deshabilita la fila mientras otra marca está en curso (evita dobles pedidos).
 */
export type EstadoRezo = "rezado" | "curso" | "pasado" | "siguiente" | "no" | "consultando";

/** El rezo cuyo tiempo está en curso y que todavía no se marcó (Fajr, solo hasta la salida del sol). */
export function rezoPendiente(schedule: Schedule, marked: Set<string>, now: Date): string | null {
  const llegados = PRAYER_NAMES.filter(n => schedule.prayers.some(s => s.name === n && Number.isFinite(s.dec)) && prayerReached(schedule, schedule.date, n, now));
  const actual = llegados[llegados.length - 1];
  if (!actual || marked.has(actual)) return null;
  if (actual === "Fajr" && schedule.sunrise != null && hoursOf(now) >= schedule.sunrise) return null;
  return actual;
}

/** Estado base de un rezo en `date`, con las marcas confirmadas de ese día (`marked`).
 *  `schedule` es el de hoy y puede faltar mientras se consulta. */
export function estadoDelRezo(schedule: Schedule | null, today: string, date: string, name: string, marked: Set<string>, now: Date): EstadoRezo {
  if (marked.has(name)) return "rezado";
  if (date !== today) return "pasado";
  if (!schedule || schedule.date !== date) return "consultando";
  if (!prayerReached(schedule, date, name, now)) {
    const next = schedule.next;
    return next && next.date === schedule.date && next.name === name ? "siguiente" : "no";
  }
  return rezoPendiente(schedule, marked, now) === name ? "curso" : "pasado";
}

const SUB: Record<EstadoRezo, string> = {
  rezado: "Rezado",
  curso: "Ahora · tocá para marcar",
  pasado: "Sin marcar",
  siguiente: "",
  no: "Todavía no es la hora",
  consultando: "Consultando el horario…",
};

export function FilaRezo({ nombre, hora, horaCargando = false, estado, nota, guardando = false, error = false, bloqueada = false, onToggle }: {
  nombre: string; hora: string | null; horaCargando?: boolean; estado: EstadoRezo;
  /** Reemplaza el texto del estado base (p. ej. «Consultando el registro…» cuando lo que falta es el registro). */
  nota?: string;
  guardando?: boolean; error?: boolean; bloqueada?: boolean; onToggle: () => void;
}) {
  const sinAccion = estado === "siguiente" || estado === "no" || estado === "consultando";
  const disabled = sinAccion || guardando || bloqueada;
  const sub = guardando ? (estado === "rezado" ? "Desmarcando…" : "Guardando…")
    : error ? (estado === "rezado" ? "No se pudo desmarcar · tocá para reintentar" : "No se guardó · tocá para reintentar")
    : nota ?? SUB[estado];
  const horaTexto = hora ?? (horaCargando ? "…" : "—");
  const clase = "rezo rezo--" + estado + (guardando ? " rezo--guardando" : "") + (error && !guardando ? " rezo--error" : "");
  const accion = estado === "rezado" ? "Desmarcar" : "Marcar";
  return <li>
    <button type="button" className={clase} disabled={disabled} aria-pressed={sinAccion ? undefined : estado === "rezado"}
      aria-label={`${nombre}, ${hora ?? "sin horario"}: ${sub || "siguiente"}${disabled ? "" : `. ${accion}`}`} onClick={onToggle}>
      <span className="marca" aria-hidden="true">
        <span className="marca__circulo">{guardando ? <span className="spinner" /> : estado === "rezado" ? <Check size={16} strokeWidth={3} /> : null}</span>
      </span>
      <span className="rezo__cuerpo">
        <span className="rezo__nombre">{nombre}</span>
        {sub && <span className="rezo__estado">{sub}</span>}
      </span>
      {estado === "siguiente" && <span className="etiqueta etiqueta--acento">Siguiente</span>}
      <time className="rezo__hora">{horaTexto}</time>
    </button>
  </li>;
}
