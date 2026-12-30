import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, AlertTriangle, BellOff, Check, ChevronRight, Compass, Languages, RefreshCw, Star, X } from "lucide-react";
import type { PrayerSlot, RamadanInfo, Schedule } from "../types";
import { ARABIC_NAMES, PRAYER_NAMES, cardinal, hoursOf, remaining } from "../lib/prayers";
import { getWordOfTheDay } from "../lib/arabic";
import { enPausa } from "./PauseAlerts";
import { FilaRezo, estadoDelRezo, rezoPendiente } from "./FilaRezo";
import "../styles/diario.css";

type AlertStatus = { enabled: boolean; exact: boolean; notifications: boolean; error: string };
type Destino = "avisos" | "qibla" | "registro" | "ramadan" | "arabe" | "horarios";

/** Pedido de marca en curso. `origen` dice qué bloque lo hizo: ahí aparece su error. */
type Op = { name: string; marcar: boolean; origen: "tarjeta" | "lista" };
type Fallo = Op & { mensaje: string };
/** Aviso inferior después de desmarcar. Aparece solo cuando el core confirmó el desmarcado. */
type Deshacer = { date: string; name: string; fase: "visible" | "restaurando" | "error"; mensaje?: string };

const DESHACER_MS = 5000;

/** «jueves 31» a partir de YYYY-MM-DD (al mediodía, para no depender de la zona). */
function diaCorto(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("es", { weekday: "long" })} ${d.getDate()}`;
}

/**
 * Hoy, en el celular y en escritorio (rediseño, etapa 2). Orden fijo: una sola franja → tarjeta
 * principal → rezos de hoy → Qibla y Palabra del día. En la ventana ancha, tarjeta y rezos van en
 * dos columnas. Documentado con más detalle en `docs/rediseno/etapa-2.md`.
 *
 * Fuente de verdad: `schedule` (`get_schedule` y el evento `schedule_changed`) para horarios y
 * marcas; `pausedUntil` del config confirmado; `android_alert_status` para los permisos.
 *
 * Franja (una sola, la más grave): avisos de Android con problemas (permisos, desactivados, error de
 * programación o consulta fallida) > pausa. El error de horarios no se repite en la franja: vive en
 * la tarjeta. La pausa además queda como etiqueta dentro de la tarjeta.
 *
 * Tarjeta principal, por prioridad:
 * - error de horarios → aviso con Reintentar y acceso a «Ubicación y cálculo»;
 * - consultando (sin `schedule`) → esqueleto con «Calculando los horarios…» (nunca «sin próximos»);
 * - A, rezo en curso sin marcar → «Ahora», [Marcar X] (marcando: «Guardando…»; error en la tarjeta,
 *   el botón es el reintento), [Rezar con guía] si existe la guía, y «Después: …»;
 * - C, Ramadán con cuenta → cuenta a imsak, Fajr o iftar con la fase (Suhur, Imsak, Ayunando) y el
 *   próximo rezo en una línea secundaria;
 * - B, próximo rezo → nombre, árabe, hora y cuenta con el recorrido del sol (con «Ayuno cumplido»
 *   si es Ramadán después del iftar);
 * - sin próximos rezos → explica y ofrece revisar la ubicación.
 *
 * Marcas (fila o botón de A): idle → marcando (todas bloqueadas) → confirmado | error.
 * - Confirmado: la vista adopta lo que confirmó el core hasta que llegue el `schedule` nuevo
 *   (`confirmado`), sin mostrar nunca el cambio antes de la respuesta.
 * - Desmarcar confirmado → aviso «X desmarcado · Deshacer» por 5 s. Deshacer pide el estado
 *   contrario (`marcar: true`): restaurando (sin vencimiento, marcas bloqueadas) → cerrado | error
 *   con Reintentar y cerrar. El aviso se va al vencer, al navegar o si deja de describir el estado
 *   (el rezo volvió a marcarse desde otro lugar o cambió el día).
 * - Error: la fila queda en su estado confirmado con «No se guardó» y el aviso aparece en el bloque
 *   que hizo el pedido. Se descarta si el `schedule` nuevo ya tiene el estado pedido.
 */
export function Today({ schedule, scheduleError, onRetry, qibla, qiblaError, android, pausedUntil, racha, onOpen, onMarked, onGuia }: {
  schedule: Schedule | null; scheduleError: string; onRetry: () => Promise<void>;
  qibla: number | null; qiblaError: string; android: boolean;
  /** `follow_up.paused_until` del config confirmado: el día en que vuelven los avisos. */
  pausedUntil?: string | null;
  /** Racha actual de `get_stats`; `null` mientras no se conoce. */
  racha?: number | null;
  onOpen: (page: Destino) => void; onMarked: () => void; onGuia?: (prayer: string) => void;
}) {
  const [alerts, setAlerts] = useState<AlertStatus | null>(null);
  // Fallo de la consulta de avisos: no equivale a «todo en orden». Se muestra en la franja (con el
  // mismo enlace a «Adhan y avisos») hasta que una consulta posterior responda.
  const [alertsError, setAlertsError] = useState("");
  const [op, setOp] = useState<Op | null>(null);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [confirmado, setConfirmado] = useState<{ date: string; name: string; marcar: boolean } | null>(null);
  const [deshacer, setDeshacer] = useState<Deshacer | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // El aviso aparece solo si falta algo; la consulta se repite al volver a la app.
  useEffect(() => {
    if (!android) return;
    const query = () => { invoke<AlertStatus>("android_alert_status", { action: "status" })
      .then(v => { if (mounted.current) { setAlerts(v); setAlertsError(""); } })
      .catch(e => { if (mounted.current) { setAlerts(null); setAlertsError(String(e)); } }); };
    query();
    const onVisible = () => { if (!document.hidden) query(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [android]);

  // Llegó un schedule nuevo: deja de hacer falta lo confirmado localmente, y los avisos que ya no
  // describen el estado actual se descartan.
  useEffect(() => {
    setConfirmado(null);
    if (!schedule) return;
    setFallo(f => f && schedule.marked.includes(f.name) === f.marcar ? null : f);
    setDeshacer(d => d && d.fase !== "restaurando" && (d.date !== schedule.date || schedule.marked.includes(d.name)) ? null : d);
  }, [schedule]);

  // «Deshacer» vence a los 5 s; restaurando o con error no vence.
  useEffect(() => {
    if (deshacer?.fase !== "visible") return;
    const t = window.setTimeout(() => { if (mounted.current) setDeshacer(d => d && d.fase === "visible" ? null : d); }, DESHACER_MS);
    return () => window.clearTimeout(t);
  }, [deshacer]);

  const now = new Date();
  const fecha = schedule?.date ?? "";
  // Marcas de hoy: las del schedule y, hasta que llegue el siguiente, lo que el core ya confirmó.
  const marked = new Set(schedule?.marked ?? []);
  if (confirmado && confirmado.date === fecha) { if (confirmado.marcar) marked.add(confirmado.name); else marked.delete(confirmado.name); }
  const next = scheduleError ? undefined : schedule?.next ?? undefined;
  const nextToday = !!next && next.date === schedule?.date;
  const pendiente = schedule && !scheduleError ? rezoPendiente(schedule, marked, now) : null;
  const pausa = enPausa(pausedUntil, fecha);
  const ramadan = schedule?.ramadan?.enabled ? schedule.ramadan : null;
  const ocupado = !!op || deshacer?.fase === "restaurando";

  const notice = alertsError
    ? { titulo: "No se pudo comprobar los avisos", texto: `No sabemos si los rezos van a sonar: ${alertsError}` }
    : !alerts ? null
    : !alerts.notifications || !alerts.exact
      ? { titulo: !alerts.exact ? "Falta el permiso de alarmas" : "Falta el permiso de notificaciones", texto: "El sistema no permite que suenen los rezos. Concedé los permisos para que no se pierdan." }
    : !alerts.enabled
      ? { titulo: "Avisos desactivados", texto: "Los rezos no sonarán en este teléfono hasta que actives los avisos." }
    : alerts.error
      ? { titulo: "Problema al programar los avisos", texto: alerts.error }
    : null;

  async function marcar(name: string, quiere: boolean, origen: Op["origen"]) {
    if (lock.current || !schedule) return;
    const date = schedule.date;
    lock.current = true; setOp({ name, marcar: quiere, origen }); setFallo(null);
    if (deshacer && deshacer.fase !== "restaurando") setDeshacer(null);
    // Se pide el estado que ve el usuario: si el core ya lo tenía (vista atrasada), confirma sin invertir la marca.
    try {
      await invoke("mark_prayed", { date, prayer: name, marcar: quiere });
      if (mounted.current) {
        setConfirmado({ date, name, marcar: quiere });
        if (!quiere) setDeshacer({ date, name, fase: "visible" });
      }
      onMarked();
    } catch (e) { if (mounted.current) setFallo({ name, marcar: quiere, origen, mensaje: String(e) }); }
    finally { lock.current = false; if (mounted.current) setOp(null); }
  }

  async function restaurar() {
    if (lock.current || !deshacer) return;
    const { date, name } = deshacer;
    lock.current = true; setDeshacer({ date, name, fase: "restaurando" });
    try {
      await invoke("mark_prayed", { date, prayer: name, marcar: true });
      if (mounted.current) { setDeshacer(null); setConfirmado({ date, name, marcar: true }); }
      onMarked();
    } catch (e) { if (mounted.current) setDeshacer({ date, name, fase: "error", mensaje: String(e) }); }
    finally { lock.current = false; }
  }

  const etiquetaPausa = pausa && <span className="etiqueta"><BellOff size={14} aria-hidden="true" />En pausa</span>;
  const errorDe = (origen: Op["origen"]) => fallo && fallo.origen === origen
    ? <div className="aviso aviso--error aviso--compacto" role="alert">
        <AlertCircle size={18} aria-hidden="true" />
        <div className="aviso__cuerpo">
          <p className="aviso__titulo">{fallo.marcar ? `No se pudo marcar ${fallo.name}` : `No se pudo desmarcar ${fallo.name}`}</p>
          <p className="aviso__texto">{fallo.marcar ? "Sigue sin marcar" : "Sigue marcado"} · {fallo.mensaje}</p>
        </div>
      </div>
    : null;

  // ---------- Franja: una sola, la más grave ----------
  const franja = notice
    ? <div className="aviso aviso--atencion franja" role="alert">
        <AlertTriangle size={18} aria-hidden="true" />
        <div className="aviso__cuerpo"><p className="aviso__texto franja__texto">{notice.titulo}<span className="visually-hidden">. {notice.texto}</span></p></div>
        <button type="button" className="boton boton--texto" onClick={() => onOpen("avisos")}>Revisar</button>
      </div>
    : pausa && pausedUntil
      ? <div className="aviso aviso--neutra franja" role="status">
          <BellOff size={18} aria-hidden="true" />
          <div className="aviso__cuerpo"><p className="aviso__texto franja__texto">Sin avisos hasta el {diaCorto(pausedUntil)}</p></div>
          <button type="button" className="boton boton--texto" onClick={() => onOpen("avisos")}>Ver</button>
        </div>
      : null;

  // ---------- Tarjeta principal ----------
  let principal;
  if (scheduleError) {
    principal = <section className="tarjeta principal">
      <div className="aviso aviso--error" role="alert">
        <AlertCircle size={18} aria-hidden="true" />
        <div className="aviso__cuerpo"><p className="aviso__titulo">No se pudieron calcular los horarios</p><p className="aviso__texto">{scheduleError} · Lo que ya marcaste no se perdió.</p></div>
      </div>
      <div className="principal__acciones">
        <button type="button" className="boton boton--primario" onClick={() => void onRetry()}><RefreshCw size={18} aria-hidden="true" />Reintentar</button>
        <button type="button" className="boton boton--secundario" onClick={() => onOpen("horarios")}>Ubicación y cálculo</button>
      </div>
    </section>;
  } else if (!schedule) {
    principal = <section className="tarjeta principal" aria-busy="true">
      <span className="cargando" role="status"><span className="spinner" />Calculando los horarios…</span>
      <div className="esqueleto principal__esqueleto" aria-hidden="true"><span /><span /><span /></div>
    </section>;
  } else if (pendiente) {
    const slot = schedule.prayers.find(s => s.name === pendiente);
    const marcando = op?.name === pendiente;
    principal = <section className="tarjeta principal principal--ahora" aria-labelledby="principal-nombre">
      <div className="principal__fila"><span className="etiqueta etiqueta--acento">Ahora</span>{etiquetaPausa}</div>
      <div className="principal__nombre-fila">
        <h2 id="principal-nombre" className="principal__nombre">{pendiente}</h2>
        <span className="principal__ar" lang="ar" dir="rtl">{ARABIC_NAMES[pendiente]}</span>
      </div>
      <p className="principal__meta">desde {slot?.hhmm ?? "—"} · todavía sin marcar</p>
      {errorDe("tarjeta")}
      <div className="principal__acciones">
        <button type="button" className="boton boton--primario" disabled={ocupado} onClick={() => void marcar(pendiente, true, "tarjeta")}>
          {marcando ? <><span className="spinner spinner--sobre-acento" />Guardando…</> : <><Check size={18} aria-hidden="true" />Marcar {pendiente}</>}
        </button>
        {onGuia && <button type="button" className="boton boton--secundario" onClick={() => onGuia(pendiente)}>Rezar con guía</button>}
      </div>
      {ramadan && <LineaRamadan ramadan={ramadan} />}
      {next && <p className="principal__despues">Después: <b>{next.name} {next.hhmm}</b>{nextToday ? "" : " (mañana)"} · faltan {remaining(Math.max(0, next.timestamp - Math.floor(now.getTime() / 1000)))}</p>}
    </section>;
  } else if (ramadan && fase(ramadan, now) !== "cumplido") {
    const f = fase(ramadan, now), nowTs = Math.floor(now.getTime() / 1000);
    const hasta = f === "suhur" ? ramadan.imsak_timestamp : f === "imsak" ? ramadan.fajr_timestamp : ramadan.iftar_timestamp;
    principal = <section className="tarjeta principal principal--ramadan" aria-labelledby="principal-cuenta">
      <div className="principal__fila">
        <button type="button" className="boton boton--texto principal__ramadan" onClick={() => onOpen("ramadan")}>Ramadán<ChevronRight size={16} aria-hidden="true" /></button>
        <span className="principal__etiquetas">{etiquetaPausa}{f === "ayuno" ? <span className="etiqueta etiqueta--acento">Ayunando</span> : <span className="etiqueta">{f === "suhur" ? "Suhur" : "Imsak"}</span>}</span>
      </div>
      <p className="principal__rotulo">{ramadan.countdown_label}</p>
      <p id="principal-cuenta" className="principal__cuenta-grande">{remaining(Math.max(0, hasta - nowTs))}</p>
      <LineaRamadan ramadan={ramadan} />
      {next && <p className="principal__despues">Próximo rezo: <b>{next.name} {next.hhmm}</b>{nextToday ? "" : " (mañana)"} · faltan {remaining(Math.max(0, next.timestamp - nowTs))}</p>}
    </section>;
  } else if (next) {
    principal = <section className="tarjeta principal" aria-labelledby="principal-nombre">
      <div className="principal__fila">
        <span className="principal__rotulo">{nextToday ? "Próximo rezo" : "Próximo rezo · mañana"}</span>
        <span className="principal__etiquetas">{etiquetaPausa}{ramadan && <span className="etiqueta etiqueta--oro"><Star size={14} aria-hidden="true" />Ayuno cumplido</span>}</span>
      </div>
      <div className="principal__nombre-fila">
        <h2 id="principal-nombre" className="principal__nombre">{next.name}</h2>
        <span className="principal__ar" lang="ar" dir="rtl">{ARABIC_NAMES[next.name]}</span>
      </div>
      <div className="principal__hora-fila">
        <time className="principal__hora">{next.hhmm}</time>
        <span className="principal__cuenta">faltan {remaining(Math.max(0, next.timestamp - Math.floor(now.getTime() / 1000)))}</span>
      </div>
      {ramadan && <LineaRamadan ramadan={ramadan} />}
      {schedule.sunrise != null && schedule.sunset != null && <SunPath prayers={schedule.prayers} sunrise={schedule.sunrise} sunset={schedule.sunset} now={hoursOf(now)} next={nextToday ? next.name : null} />}
    </section>;
  } else {
    principal = <section className="tarjeta principal">
      <div className="aviso aviso--info" role="status">
        <AlertCircle size={18} aria-hidden="true" />
        <div className="aviso__cuerpo"><p className="aviso__titulo">No hay próximos rezos</p><p className="aviso__texto">Revisá la ubicación y el método de cálculo.</p></div>
      </div>
      <div className="principal__acciones"><button type="button" className="boton boton--secundario" onClick={() => onOpen("horarios")}>Ubicación y cálculo</button></div>
    </section>;
  }

  // ---------- Rezos de hoy ----------
  let rezos;
  if (scheduleError) {
    // Sin horarios no se puede marcar (el core lo rechazaría); lo que no se sabe no se muestra como vacío.
    rezos = null;
  } else if (!schedule) {
    rezos = <section className="tarjeta rezos" aria-busy="true" aria-label="Rezos de hoy">
      <div className="rezos__cab"><h2>Rezos de hoy</h2></div>
      <ul className="rezos__lista esqueleto-filas" aria-hidden="true">{PRAYER_NAMES.map(n => <li key={n} className="esq-fila"><span className="esq-fila__marca" /><span className="esq-fila__nombre" /><span className="esq-fila__hora" /></li>)}</ul>
    </section>;
  } else {
    const hechos = PRAYER_NAMES.filter(n => marked.has(n)).length, completo = hechos === 5;
    rezos = <section className="tarjeta rezos" aria-labelledby="rezos-titulo">
      <div className="rezos__cab">
        <h2 id="rezos-titulo">{completo ? <><Star size={18} className="rezos__estrella" aria-hidden="true" />Día completo</> : "Rezos de hoy"}</h2>
        <span className="rezos__cuenta">{hechos} de 5</span>
        {racha != null && racha > 0 && <button type="button" className="etiqueta etiqueta--oro etiqueta--enlace" onClick={() => onOpen("registro")}>
          <Star size={14} aria-hidden="true" />Racha {racha} {racha === 1 ? "día" : "días"}<ChevronRight size={14} aria-hidden="true" />
        </button>}
      </div>
      <div className={"barra-dia" + (completo ? " barra-dia--oro" : "")} aria-hidden="true"><span style={{ width: hechos * 20 + "%" }} /></div>
      <ul className="rezos__lista">{PRAYER_NAMES.map(name => {
        const slot = schedule.prayers.find(s => s.name === name);
        const estado = estadoDelRezo(schedule, schedule.date, schedule.date, name, marked, now);
        return <FilaRezo key={name} nombre={name} hora={slot?.hhmm ?? null} estado={estado}
          guardando={op?.name === name || (deshacer?.fase === "restaurando" && deshacer.name === name)}
          error={fallo?.name === name} bloqueada={ocupado}
          onToggle={() => void marcar(name, estado !== "rezado", "lista")} />;
      })}</ul>
      {errorDe("lista")}
      <button type="button" className="boton boton--texto rezos__pie" onClick={() => onOpen("registro")}>Corregir días anteriores<ChevronRight size={16} aria-hidden="true" /></button>
    </section>;
  }

  const wod = getWordOfTheDay(now);

  return <div className="hoy hoy--diario">
    {franja}
    <div className="hoy__cuerpo">
      {principal}
      {rezos}
    </div>
    <div className="secundarios">
      <button type="button" className="tarjeta mini" onClick={() => onOpen("qibla")}>
        <span className="mini__rotulo"><Compass size={16} aria-hidden="true" />Qibla</span>
        <span className="mini__valor">{qiblaError ? "Sin calcular" : qibla == null ? "Calculando…" : `${Math.round(qibla)}° · ${cardinal(qibla)}`}</span>
        <span className="mini__sub">{qiblaError ? "No se pudo calcular la orientación" : "Desde el norte geográfico"}</span>
      </button>
      <button type="button" className="tarjeta mini" onClick={() => onOpen("arabe")}>
        <span className="mini__rotulo"><Languages size={16} aria-hidden="true" />Palabra del día</span>
        <span className="mini__ar arabic-inline-hoy" lang="ar" dir="rtl">{wod.word.ar}</span>
        <span className="mini__sub">{wod.word.tr} · {wod.word.es}</span>
      </button>
    </div>

    {deshacer && <div className={"deshacer" + (deshacer.fase === "error" ? " deshacer--error" : "")} role={deshacer.fase === "error" ? "alert" : "status"}>
      {deshacer.fase === "restaurando" ? <><span className="spinner" /><span className="deshacer__texto">Restaurando {deshacer.name}…</span></>
        : deshacer.fase === "error" ? <>
          <span className="deshacer__texto">No se pudo restaurar {deshacer.name}. {deshacer.mensaje}</span>
          <button type="button" className="boton boton--texto" onClick={() => void restaurar()}>Reintentar</button>
          <button type="button" className="boton boton--icono" aria-label="Cerrar" onClick={() => setDeshacer(null)}><X size={18} /></button>
        </> : <>
          <span className="deshacer__texto">{deshacer.name} desmarcado</span>
          <button type="button" className="boton boton--texto" onClick={() => void restaurar()}>Deshacer</button>
        </>}
    </div>}
  </div>;
}

type Fase = "suhur" | "imsak" | "ayuno" | "cumplido";
/** Fase del día de Ramadán según los instantes que calcula el core. */
function fase(r: RamadanInfo, now: Date): Fase {
  const t = Math.floor(now.getTime() / 1000);
  return t < r.imsak_timestamp ? "suhur" : t < r.fajr_timestamp ? "imsak" : t < r.iftar_timestamp ? "ayuno" : "cumplido";
}

function LineaRamadan({ ramadan }: { ramadan: RamadanInfo }) {
  return <p className="ramadan-linea"><span>Imsak <b>{ramadan.imsak_hhmm}</b></span><span>Fajr <b>{ramadan.fajr_hhmm}</b></span><span>Iftar <b>{ramadan.iftar_hhmm}</b></span></p>;
}

/**
 * Recorrido del sol del día. El horizonte separa el día de la noche: Fajr llega antes
 * de la salida del sol, Dhuhr cerca del punto más alto, Maghrib con la puesta e Isha de noche.
 */
function SunPath({ prayers, sunrise, sunset, now, next }: { prayers: PrayerSlot[]; sunrise: number; sunset: number; now: number; next: string | null }) {
  const valid = prayers.filter(p => Number.isFinite(p.dec));
  if (valid.length < 2 || !(sunset > sunrise)) return null;
  const desde = valid[0].dec, hastaRaw = valid[valid.length - 1].dec, hasta = hastaRaw > desde ? hastaRaw : hastaRaw + 24;
  const x0 = 8, x1 = 334, horizonte = 68, alto = 56;
  // De noche el arco baja apenas del horizonte: lo que importa es el orden, no la profundidad.
  const punto = (h: number) => ({ x: x0 + (h - desde) / (hasta - desde) * (x1 - x0), y: horizonte - Math.max(-0.2, Math.sin(Math.PI * (h - sunrise) / (sunset - sunrise))) * alto });
  const trazo = (a: number, b: number) => {
    if (b <= a) return "";
    let d = "";
    for (let i = 0; i <= 60; i++) { const p = punto(a + (b - a) * i / 60); d += `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }
    return d;
  };
  const ahora = Math.min(Math.max(now, desde), hasta);
  const sol = punto(ahora);
  const resumen = valid.map(p => `${p.name} ${p.hhmm}`).join(", ");
  return <>
    <svg className="arco-sol" viewBox="0 0 342 84" role="img" aria-label={`Recorrido del sol hoy: ${resumen}.`}>
      <rect className="arco-noche" x="0" y={horizonte} width="342" height="16" />
      <line className="arco-horizonte" x1="0" y1={horizonte} x2="342" y2={horizonte} />
      <path className="arco-pendiente" d={trazo(ahora, hasta)} />
      <path className="arco-recorrido" d={trazo(desde, ahora)} />
      {valid.map(p => {
        const q = punto(p.dec > desde || p === valid[0] ? p.dec : p.dec + 24), pasado = p.dec <= now, esSiguiente = p.name === next;
        return <g key={p.name}>
          <circle className={"arco-rezo" + (pasado ? " pasado" : "") + (esSiguiente ? " siguiente" : "")} cx={q.x} cy={q.y} r={esSiguiente ? 6 : 4} />
          {esSiguiente && <text className="arco-etiqueta" x={q.x > 250 ? q.x - 10 : q.x + 10} y={q.y - 8} textAnchor={q.x > 250 ? "end" : "start"}>{p.name}</text>}
        </g>;
      })}
      {now >= desde && now <= hasta && <><circle className="sol-halo" cx={sol.x} cy={sol.y} r="11" /><circle className="sol" cx={sol.x} cy={sol.y} r="6.5" /></>}
    </svg>
    <div className="arco-extremos" aria-hidden="true"><span>{valid[0].name} {valid[0].hhmm}</span><span>{valid[valid.length - 1].name} {valid[valid.length - 1].hhmm}</span></div>
  </>;
}
