import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AlertCircle, ChevronLeft, ChevronRight, Info, Star } from "lucide-react";
import type { Schedule, MarkedDay, PrayerSlot, Stats } from "../types";
import { PRAYER_NAMES } from "../lib/prayers";
import { FilaRezo, estadoDelRezo } from "./FilaRezo";
import { HojaConfirmacion } from "./HojaConfirmacion";
import "../styles/diario.css";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DOW = ["L", "M", "X", "J", "V", "S", "D"];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const diaDe = (date: string) => new Date(`${date}T12:00:00`);
/** «domingo 27 de diciembre». */
const fechaLarga = (date: string) => { const d = diaDe(date); return `${d.toLocaleDateString("es", { weekday: "long" })} ${d.getDate()} de ${MONTHS[d.getMonth()]}`; };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** «27/12». */
const fechaCorta = (date: string) => { const d = diaDe(date); return `${d.getDate()}/${d.getMonth() + 1}`; };

type Desmarcar = { date: string; prayer: string; fase: "confirmar" | "desmarcando" | "error"; mensaje?: string };
type Semana = { estado: "consultando" } | { estado: "error" } | { estado: "listo"; dias: { date: string; n: number }[] };

/**
 * Registro (rediseño, etapa 2): racha, calendario «Corregir días anteriores» y el detalle del día con
 * la misma fila de rezo que Hoy (`FilaRezo`). Detalle en `docs/rediseno/etapa-2.md`.
 *
 * Fuentes de verdad: `get_marked(month)` para el calendario y el detalle; `get_stats` (lo consulta
 * App y llega por props) para la racha; `get_schedule_for(date)` para los horarios de otro día.
 * Todo se relee con `schedule_changed` y `sync_aplicado`.
 *
 * Calendario:
 * - consultando el mes → «Consultando el registro…» y celdas sin relleno ni conteo (estado
 *   desconocido ≠ vacío); las respuestas de otro mes se descartan (`seq`).
 * - error de lectura → aviso con Reintentar y sin grilla: un error nunca se pinta como mes vacío.
 * - listo → celdas por estado con relleno y no solo color: completo (relleno acento), parcial
 *   (acento claro + «n/5»), sin registro (contorno), futuro (tenue, deshabilitado); hoy con un
 *   punto; la selección con borde de 2 px (distinta de hoy y del foco, que usa outline). Leyenda.
 * - vacío real (el core respondió sin marcas en el mes) → aviso informativo con la siguiente acción.
 *
 * Detalle del día:
 * - marcar un rezo sin marcar es directo: guardando → confirmado (el día cambia con lo confirmado y
 *   el mes se relee sin ocultarse) | error (aviso en el detalle; la fila conserva lo confirmado).
 * - desmarcar pide confirmación (hoja en el celular, diálogo en escritorio): confirmar →
 *   desmarcando (botones deshabilitados, fila con spinner) → cerrado cuando el core confirma | error
 *   en la misma hoja con Reintentar. Cancelar, Escape o el velo cierran sin tocar el registro.
 * - hoy sin `schedule`: no se sabe qué rezos llegaron a su horario, así que marcar queda bloqueado
 *   («Consultando el horario…»); desmarcar sigue permitido porque el core no lo limita.
 * - horarios de otro día: consultando («…») | listo | error con «Reintentar horarios».
 * Durante cualquier escritura se bloquean las demás marcas, la navegación de meses y los días.
 */
export function PrayerRegister({ schedule, stats, statsLoading, statsError, onRetryStats }: {
  schedule: Schedule | null;
  stats: Stats | null; statsLoading: boolean; statsError: string; onRetryStats: () => Promise<void>;
}) {
  const today = schedule?.date ?? iso(new Date());
  const [cursor, setCursor] = useState(() => new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 1));
  const month = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
  const [selected, setSelected] = useState(today);
  const [records, setRecords] = useState<{ month: string; values: Map<string, Set<string>> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState<{ prayer: string; mensaje: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [desmarcar, setDesmarcar] = useState<Desmarcar | null>(null);
  const [hours, setHours] = useState<{ date: string; values: Record<string, string> } | null>(null);
  const [hoursError, setHoursError] = useState("");
  const [hoursRetry, setHoursRetry] = useState(0);
  const [semana, setSemana] = useState<Semana>({ estado: "consultando" });
  const seq = useRef(0);
  const semanaSeq = useRef(0);
  const lock = useRef(false);
  const mounted = useRef(false);
  const detalleRef = useRef<HTMLElement>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; seq.current++; semanaSeq.current++; }; }, []);
  // `background`: refresca sin ocultar el mes que ya se ve (después de marcar o por un aviso del core).
  const reload = useCallback(async (background = false) => {
    const id = ++seq.current;
    if (!background) { setLoading(true); setLoadError(""); }
    try {
      const days = await invoke<MarkedDay[]>("get_marked", { month });
      if (mounted.current && id === seq.current) { setRecords({ month, values: new Map(days.map(d => [d.date, new Set(d.prayers)])) }); setLoadError(""); }
    } catch (e) { if (mounted.current && id === seq.current) setLoadError(String(e)); }
    finally { if (mounted.current && id === seq.current) setLoading(false); }
  }, [month]);
  // Últimos 7 días para la tira de la racha: el mes de hoy y, si hace falta, el anterior.
  const reloadSemana = useCallback(async () => {
    const id = ++semanaSeq.current;
    const fin = diaDe(today), dias = Array.from({ length: 7 }, (_, k) => iso(new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() - 6 + k)));
    const meses = Array.from(new Set(dias.map(d => d.slice(0, 7))));
    try {
      const listas = await Promise.all(meses.map(m => invoke<MarkedDay[]>("get_marked", { month: m })));
      const n = new Map(listas.flat().map(d => [d.date, d.prayers.length]));
      if (mounted.current && id === semanaSeq.current) setSemana({ estado: "listo", dias: dias.map(date => ({ date, n: n.get(date) ?? 0 })) });
    } catch { if (mounted.current && id === semanaSeq.current) setSemana({ estado: "error" }); }
  }, [today]);
  useEffect(() => { void reload(); return () => { seq.current++; }; }, [reload]);
  useEffect(() => { void reloadSemana(); }, [reloadSemana]);
  useEffect(() => {
    let active = true;
    const refrescar = () => { if (active) { void reload(true); void reloadSemana(); } };
    const un1 = listen("schedule_changed", refrescar);
    const un2 = listen("sync_aplicado", refrescar);
    return () => {
      active = false;
      void un1.then(f => f()).catch(() => {});
      void un2.then(f => f()).catch(() => {});
    };
  }, [reload, reloadSemana]);
  useEffect(() => {
    if (selected === schedule?.date) { setHours(null); setHoursError(""); return; }
    let active = true; setHours(null); setHoursError("");
    invoke<PrayerSlot[]>("get_schedule_for", { date: selected }).then(slots => { if (active) setHours({ date: selected, values: Object.fromEntries(slots.map(s => [s.name, s.hhmm])) }); }).catch(e => { if (active) setHoursError(String(e)); });
    return () => { active = false; };
  }, [selected, schedule?.date, hoursRetry]);
  const ready = !loading && !loadError && records?.month === month;
  // Horarios del día elegido: los de hoy vienen en `schedule`; otro día se consulta aparte.
  // Consultando = sin respuesta ni error para la fecha elegida (no confundir con «—», sin horario).
  const hoursLoading = selected !== schedule?.date && hours?.date !== selected && !hoursError;
  // Hoy sin `schedule` no se sabe qué rezos llegaron a su horario: marcar queda bloqueado hasta
  // tenerlo (el core lo rechazaría); desmarcar sigue permitido porque el core no lo limita.
  const hoySinHorario = selected === today && !schedule;
  const marked = (date: string) => records?.month === month ? records.values.get(date) ?? new Set<string>() : new Set<string>();
  const ocupado = !!pending;

  /** Escribe en el core y, confirmado, adopta el cambio en el mes que se ve. */
  async function escribir(date: string, prayer: string, want: boolean) {
    await invoke("mark_prayed", { date, prayer, marcar: want });
    // El core confirmó: el día cambia ya y el mes se refresca sin ocultarse.
    if (mounted.current) setRecords(current => {
      if (!current || current.month !== date.slice(0, 7)) return current;
      const values = new Map(current.values), day = new Set(values.get(date) ?? []);
      if (want) day.add(prayer); else day.delete(prayer);
      values.set(date, day);
      return { month: current.month, values };
    });
    if (mounted.current) { void reload(true); void reloadSemana(); }
  }

  async function marcar(prayer: string) {
    if (lock.current || !ready || selected > today) return;
    lock.current = true; setPending(prayer); setSaveError(null);
    try { await escribir(selected, prayer, true); }
    catch (e) { if (mounted.current) setSaveError({ prayer, mensaje: String(e) }); }
    finally { lock.current = false; if (mounted.current) setPending(null); }
  }

  async function confirmarDesmarcar() {
    if (lock.current || !desmarcar) return;
    const { date, prayer } = desmarcar;
    lock.current = true; setPending(prayer); setSaveError(null);
    setDesmarcar({ date, prayer, fase: "desmarcando" });
    try { await escribir(date, prayer, false); if (mounted.current) setDesmarcar(null); }
    catch (e) { if (mounted.current) setDesmarcar({ date, prayer, fase: "error", mensaje: String(e) }); }
    finally { lock.current = false; if (mounted.current) setPending(null); }
  }

  function elegir(date: string) {
    setSelected(date); setSaveError(null);
    // En el celular el detalle queda debajo del calendario: se acerca a la vista.
    if (window.matchMedia("(max-width: 720px)").matches) window.requestAnimationFrame(() => detalleRef.current?.scrollIntoView({ block: "nearest" }));
  }
  function move(delta: number) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
    setCursor(next); setSelected(iso(next)); setSaveError(null);
  }
  function volverAHoy() {
    setCursor(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 1)); setSelected(today); setSaveError(null);
  }

  const blanks = (new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay() + 6) % 7;
  const days = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const atToday = selected === today && month === today.slice(0, 7);
  const mesVacio = ready && Array.from(records!.values.values()).every(s => s.size === 0);
  const selectedCount = ready ? marked(selected).size : null;
  const now = new Date();

  // ---------- Racha ----------
  const rachaCard = statsError
    ? <section className="tarjeta racha-tarjeta">
        <div className="racha"><span className="racha__cifra" aria-label="Sin datos">—</span><span className="racha__txt"><b>Racha</b><span>Sin datos hasta poder leer el registro</span></span></div>
        <div className="aviso aviso--error aviso--compacto" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div className="aviso__cuerpo"><p className="aviso__titulo">No se pudieron leer las estadísticas</p><p className="aviso__texto">{statsError}</p>
            <button type="button" className="boton boton--texto" onClick={() => void onRetryStats()}>Reintentar</button></div>
        </div>
      </section>
    : !stats
      ? <section className="tarjeta racha-tarjeta" aria-busy="true">
          <span className="cargando" role="status"><span className="spinner" />Consultando estadísticas…</span>
          <div className="esqueleto racha__esqueleto" aria-hidden="true"><span /><span /></div>
        </section>
      : <section className="tarjeta racha-tarjeta" aria-labelledby="racha-titulo">
          <div className="racha">
            <span className="racha__cifra">{stats.racha_actual}</span>
            <span className="racha__txt">
              <b id="racha-titulo">{stats.racha_actual === 0 ? "Sin racha" : stats.racha_actual === 1 ? "día seguido" : "días seguidos"}</b>
              <span>{stats.racha_actual === 0 && stats.dias_completos === 0 ? "Todavía no hay días con los 5 rezos" : `con los 5 rezos · mejor racha: ${stats.mejor_racha}`}</span>
            </span>
            {statsLoading && <span className="spinner racha__actualizando" role="status" aria-label="Actualizando estadísticas" />}
          </div>
          {semana.estado === "listo" ? <ol className="tira" aria-label="Últimos 7 días">{semana.dias.map(d => {
            const esHoy = d.date === today, dia = diaDe(d.date);
            const estado = d.n >= 5 ? "completo" : d.n > 0 ? `${d.n} de 5` : esHoy ? "sin marcar todavía" : "sin registro";
            return <li key={d.date} aria-label={`${esHoy ? "Hoy" : fechaLarga(d.date)}: ${estado}`}>
              <i className={d.n >= 5 ? "c" : d.n > 0 ? "p" : esHoy ? "h" : ""} aria-hidden="true" />
              <span aria-hidden="true">{esHoy ? "Hoy" : `${DOW[(dia.getDay() + 6) % 7]} ${dia.getDate()}`}</span>
            </li>;
          })}</ol>
            : semana.estado === "consultando" ? <div className="esqueleto tira__esqueleto" aria-hidden="true"><span /></div>
            : <p className="racha__nota">No se pudo leer la última semana.</p>}
          <p className="racha__nota">{stats.dias_completos} {stats.dias_completos === 1 ? "día completo" : "días completos"} y {stats.rezos_marcados} {stats.rezos_marcados === 1 ? "rezo marcado" : "rezos marcados"} en total.</p>
        </section>;

  // ---------- Calendario ----------
  const nombreMes = `${MONTHS[cursor.getMonth()][0].toUpperCase()}${MONTHS[cursor.getMonth()].slice(1)} ${cursor.getFullYear()}`;
  const mesAnterior = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1), mesSiguiente = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  const calendario = <section className="tarjeta calendario-civil" aria-labelledby="cal-titulo">
    <div className="cal__cab"><h2 id="cal-titulo">Corregir días anteriores</h2>
      {!atToday && <button type="button" className="boton boton--texto" disabled={ocupado} onClick={volverAHoy}>Volver a hoy</button>}
    </div>
    <div className="cal__nav">
      <button type="button" className="boton boton--icono" disabled={ocupado} onClick={() => move(-1)} aria-label={`${MONTHS[mesAnterior.getMonth()]} ${mesAnterior.getFullYear()}`}><ChevronLeft size={20} /></button>
      <span className="cal__mes" aria-live="polite">{nombreMes}</span>
      <button type="button" className="boton boton--icono" disabled={ocupado || month >= today.slice(0, 7)} onClick={() => move(1)} aria-label={`${MONTHS[mesSiguiente.getMonth()]} ${mesSiguiente.getFullYear()}`}><ChevronRight size={20} /></button>
    </div>
    {loadError ? <>
      <div className="aviso aviso--error" role="alert">
        <AlertCircle size={18} aria-hidden="true" />
        <div className="aviso__cuerpo"><p className="aviso__titulo">No se pudo leer el registro</p><p className="aviso__texto">Tus marcas no se borraron · {loadError}</p>
          <button type="button" className="boton boton--texto" disabled={ocupado} onClick={() => void reload()}>Reintentar</button></div>
      </div>
      <p className="cal__placeholder">El calendario aparece cuando se pueda leer el registro.</p>
    </> : <>
      {!ready && <span className="cargando cal__cargando" role="status"><span className="spinner" />Consultando el registro…</span>}
      <div className="cal__grilla" aria-busy={!ready}>
        {DOW.map((d, i) => <span className="cal__dsem" key={i} aria-hidden="true">{d}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`, n = ready ? marked(date).size : null, futuro = date > today;
          const tipo = !ready ? "desconocido" : futuro ? "futuro" : n === 5 ? "completo" : n ? "parcial" : "vacio";
          const desc = !ready ? "consultando" : futuro ? "todavía no" : n === 5 ? "completo" : n ? `${n} de 5` : "sin registro";
          const clase = `cal-celda cal-celda--${tipo}${date === today ? " cal-celda--hoy" : ""}${date === selected ? " cal-celda--sel" : ""}`;
          return <button type="button" key={date} className={clase} disabled={futuro || ocupado} aria-pressed={date === selected}
            aria-label={`${i + 1} de ${MONTHS[cursor.getMonth()]}, ${desc}${date === today ? ", hoy" : ""}`} onClick={() => elegir(date)}>
            {i + 1}{tipo === "parcial" && <small>{n}/5</small>}
          </button>;
        })}
      </div>
      {ready && <div className="leyenda" aria-hidden="true">
        <span><i className="c" />Completo</span><span><i className="p" />Parcial</span><span><i className="v" />Sin registro</span><span><i className="h" />Hoy</span><span><i className="s" />Elegido</span>
      </div>}
      {mesVacio && <div className="aviso aviso--info" role="status">
        <Info size={18} aria-hidden="true" />
        <div className="aviso__cuerpo"><p className="aviso__titulo">Todavía no hay rezos marcados en {MONTHS[cursor.getMonth()]}</p><p className="aviso__texto">Marcalos desde Hoy, o elegí un día para corregirlo.</p></div>
      </div>}
    </>}
  </section>;

  // ---------- Detalle del día ----------
  const esHoy = selected === today;
  const detalle = loadError ? null : <section ref={detalleRef} className="tarjeta rezos detalle" aria-labelledby="detalle-titulo">
    <div className="rezos__cab">
      <h2 id="detalle-titulo" className="detalle__titulo">{cap(fechaLarga(selected))}{esHoy ? " · hoy" : ""}</h2>
      {selectedCount === null ? null : selectedCount === 5
        ? <span className="etiqueta etiqueta--oro"><Star size={14} aria-hidden="true" />5 de 5</span>
        : <span className="rezos__cuenta">{selectedCount} de 5</span>}
    </div>
    <ul className="rezos__lista">{PRAYER_NAMES.map(name => {
      const set = marked(selected);
      const estado = !ready ? "consultando" : estadoDelRezo(schedule, today, selected, name, set, now);
      const time = selected === schedule?.date ? schedule.prayers.find(s => s.name === name)?.hhmm ?? null : hours?.date === selected ? hours.values[name] ?? null : null;
      return <FilaRezo key={name} nombre={name} hora={time} horaCargando={hoursLoading} estado={estado} nota={!ready ? "Consultando el registro…" : undefined}
        guardando={pending === name} error={saveError?.prayer === name} bloqueada={ocupado || selected > today}
        onToggle={() => { if (estado === "rezado") { setSaveError(null); setDesmarcar({ date: selected, prayer: name, fase: "confirmar" }); } else void marcar(name); }} />;
    })}</ul>
    {hoySinHorario && ready && <p className="rezos__nota" role="status">Esperando los horarios de hoy para habilitar las marcas; desmarcar sigue disponible.</p>}
    {hoursError && <div className="aviso aviso--error aviso--compacto detalle__aviso" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div className="aviso__cuerpo"><p className="aviso__titulo">No se pudieron consultar los horarios de ese día</p><p className="aviso__texto">{hoursError}</p>
        <button type="button" className="boton boton--texto" onClick={() => setHoursRetry(n => n + 1)}>Reintentar horarios</button></div>
    </div>}
    {saveError && <div className="aviso aviso--error aviso--compacto detalle__aviso" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div className="aviso__cuerpo"><p className="aviso__titulo">No se pudo marcar {saveError.prayer}</p><p className="aviso__texto">Sigue sin marcar; se muestra la última lectura confirmada · {saveError.mensaje}</p></div>
    </div>}
    <p className="rezos__nota">{esHoy ? "Hoy, cada rezo se marca desde su horario." : "Tocá un rezo para marcarlo; desmarcar pide confirmación."} No se registran fechas futuras.</p>
  </section>;

  return <div className="registro-diario">
    <div className="registro-diario__col">{rachaCard}{calendario}</div>
    <div className="registro-diario__col">{detalle}</div>
    {desmarcar && <HojaConfirmacion titulo={`¿Desmarcar ${desmarcar.prayer} del ${fechaCorta(desmarcar.date)}?`}
      seguro="Cancelar" accion="Desmarcar" textoOcupada="Desmarcando…" ocupada={desmarcar.fase === "desmarcando"}
      error={desmarcar.fase === "error" ? { titulo: "No se pudo desmarcar", texto: `${desmarcar.prayer} sigue marcado el ${fechaCorta(desmarcar.date)} · ${desmarcar.mensaje ?? ""}` } : null}
      onCancelar={() => { if (desmarcar.fase !== "desmarcando") setDesmarcar(null); }} onConfirmar={() => void confirmarDesmarcar()}>
      <p>El {fechaLarga(desmarcar.date)} queda con {Math.max(0, marked(desmarcar.date).size - 1)} de 5 y se recalcula la racha. Lo podés volver a marcar cuando quieras.</p>
    </HojaConfirmacion>}
  </div>;
}
