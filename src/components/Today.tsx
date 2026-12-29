import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, Check, ChevronRight, Compass, Languages, Moon } from "lucide-react";
import type { PrayerSlot, RamadanInfo, Schedule } from "../types";
import { ARABIC_NAMES, PRAYER_NAMES, cardinal, hoursOf, prayerReached, remaining } from "../lib/prayers";
import { getWordOfTheDay } from "../lib/arabic";

type AlertStatus = { enabled: boolean; exact: boolean; notifications: boolean; error: string };

/** El rezo cuyo tiempo está en curso y que todavía no se marcó (Fajr, solo hasta la salida del sol). */
function rezoPendiente(schedule: Schedule, now: Date): string | null {
  const llegados = PRAYER_NAMES.filter(n => schedule.prayers.some(s => s.name === n && Number.isFinite(s.dec)) && prayerReached(schedule, schedule.date, n, now));
  const actual = llegados[llegados.length - 1];
  if (!actual || schedule.marked.includes(actual)) return null;
  if (actual === "Fajr" && schedule.sunrise != null && hoursOf(now) >= schedule.sunrise) return null;
  return actual;
}

/** Hoy, en el celular y en escritorio: el próximo rezo, el recorrido del sol y los rezos del día para marcar.
 *  Con `onGuia` (la guía del rezo, en desarrollo), una tarjeta ofrece rezar con guía el rezo en curso sin marcar. */
export function Today({ schedule, scheduleError, onRetry, qibla, qiblaError, android, onOpen, onMarked, onGuia }: {
  schedule: Schedule | null; scheduleError: string; onRetry: () => Promise<void>;
  qibla: number | null; qiblaError: string; android: boolean;
  onOpen: (page: "avisos" | "qibla" | "registro" | "ramadan" | "arabe") => void; onMarked: () => void; onGuia?: (prayer: string) => void;
}) {
  const [alerts, setAlerts] = useState<AlertStatus | null>(null);
  // Fallo de la consulta de avisos: no equivale a «todo en orden». Se muestra un aviso
  // propio (con el mismo enlace a «Adhan y avisos») hasta que una consulta posterior responda.
  const [alertsError, setAlertsError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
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

  const now = new Date();
  const next = scheduleError ? undefined : schedule?.next ?? undefined;
  const nextToday = !!next && next.date === schedule?.date;
  const marked = new Set(schedule?.marked ?? []);
  const pendiente = onGuia && schedule && !scheduleError ? rezoPendiente(schedule, now) : null;
  const notice = alertsError
    ? { title: "No se pudo comprobar los avisos", text: `No sabemos si los rezos van a sonar: ${alertsError}`, btn: "Revisar avisos" }
    : !alerts ? null
    : !alerts.notifications || !alerts.exact
      ? { title: "Faltan permisos para los avisos", text: "El sistema no permite que suenen los rezos. Concedé los permisos para que no se pierdan.", btn: "Conceder permisos" }
    : !alerts.enabled
      ? { title: "Avisos desactivados en este teléfono", text: "Los rezos no sonarán hasta que actives los avisos.", btn: "Activar avisos" }
    : alerts.error
      ? { title: "Atención en los avisos", text: `Hubo un inconveniente al programar: ${alerts.error}`, btn: "Revisar avisos" }
    : null;

  async function toggle(name: string) {
    if (lock.current || !schedule) return;
    lock.current = true; setPending(name); setError("");
    // Se pide el estado que ve el usuario: si el core ya lo tenía (vista atrasada), confirma sin invertir la marca.
    try { await invoke("mark_prayed", { date: schedule.date, prayer: name, marcar: !schedule.marked.includes(name) }); onMarked(); }
    catch (e) { if (mounted.current) setError(`No se pudo guardar: ${e}`); }
    finally { lock.current = false; if (mounted.current) setPending(null); }
  }

  return <div className="hoy">
    {notice && (
      <div className="aviso-permisos-destacado" role="alert">
        <div>
          <b><AlertTriangle size={15} style={{ verticalAlign: -2, marginRight: 5 }} />{notice.title}</b>
          <p>{notice.text}</p>
        </div>
        <button onClick={() => onOpen("avisos")}>
          {notice.btn}
        </button>
      </div>
    )}

    <section className="proximo" aria-labelledby="proximo-nombre">
      {scheduleError ? <div role="alert"><p>No se pudieron calcular los horarios: {scheduleError}</p><button className="secondary-button" onClick={() => void onRetry()}>Reintentar</button></div>
        : !schedule ? <p role="status">Calculando los horarios…</p>
        : !next ? <p>No hay próximos rezos. Revisá la ubicación y el método de cálculo.</p>
        : <>
          <p className="proximo-rotulo">{nextToday ? "Próximo rezo" : "Próximo rezo, mañana"}</p>
          <div className="proximo-linea">
            <h2 id="proximo-nombre">{next.name} <span lang="ar" dir="rtl">{ARABIC_NAMES[next.name]}</span></h2>
            <p className="proximo-hora">{next.hhmm}</p>
          </div>
          <p className="proximo-falta">Faltan <b>{remaining(Math.max(0, next.timestamp - Math.floor(now.getTime() / 1000)))}</b></p>
          {schedule.sunrise != null && schedule.sunset != null && <SunPath prayers={schedule.prayers} sunrise={schedule.sunrise} sunset={schedule.sunset} now={hoursOf(now)} next={nextToday ? next.name : null} />}
        </>}
    </section>

    {schedule?.ramadan?.enabled && (
      <RamadanCard ramadan={schedule.ramadan} now={now} onOpen={onOpen} />
    )}

    {pendiente && onGuia && <section className="rezo-ahora" aria-label={`Rezar ${pendiente} con guía`}>
      <p>Ya es la hora de <b>{pendiente}</b> ({schedule?.prayers.find(s => s.name === pendiente)?.hhmm}) y todavía no lo marcaste.</p>
      <button className="guia-boton" onClick={() => onGuia(pendiente)}>Rezar {pendiente} con guía</button>
    </section>}

    {schedule && !scheduleError && <section className="rezos-hoy" aria-labelledby="rezos-titulo">
      <div className="seccion-cabecera"><h2 id="rezos-titulo">Rezos de hoy</h2><span>{marked.size} de 5</span></div>
      <div className="progreso" aria-hidden="true"><span style={{ width: Math.min(marked.size, 5) * 20 + "%" }} /></div>
      <ul className="lista-rezos">{PRAYER_NAMES.map(name => {
        const slot = schedule.prayers.find(s => s.name === name);
        const done = marked.has(name), reached = prayerReached(schedule, schedule.date, name, now), isNext = nextToday && next?.name === name;
        const detail = pending === name ? "Guardando…" : done ? "Rezado" : isNext ? "Siguiente" : !reached ? "Todavía no" : "Sin marcar";
        return <li key={name}><button className={(isNext ? "siguiente" : "") + (!reached && !done ? " futuro" : "")} aria-pressed={done} disabled={!!pending || (!reached && !done)}
          aria-label={`${name}, ${slot?.hhmm ?? "sin horario"}: ${detail}`} onClick={() => void toggle(name)}>
          <span className="marca" aria-hidden="true"><Check size={16} strokeWidth={3} /></span>
          <span className="rezo-nombre"><b>{name}</b><small>{detail}</small></span>
          <span className="rezo-hora">{slot?.hhmm ?? "—"}</span>
        </button></li>;
      })}</ul>
      {error && <p role="alert" className="nota-lista">{error}</p>}
      <p className="nota-lista">Marcá cada rezo cuando lo hayas rezado; se habilita desde su horario. Los días anteriores se corrigen en <button className="link-button en-linea" onClick={() => onOpen("registro")}>Registro</button>.</p>
    </section>}

    <button className="fila-enlace" onClick={() => onOpen("qibla")}>
      <Compass size={28} className="icono-fila" />
      <span className="fila-texto"><b>Qibla</b><span>{qiblaError ? "No se pudo calcular la orientación." : qibla == null ? "Calculando…" : `${Math.round(qibla)}° desde el norte, hacia el ${cardinal(qibla)}`}</span></span>
      <ChevronRight size={20} className="chevron" />
    </button>

    {(() => {
      const wod = getWordOfTheDay(now);
      return (
        <button className="fila-enlace" onClick={() => onOpen("arabe")}>
          <Languages size={26} className="icono-fila" />
          <span className="fila-texto">
            <b>Palabra del día · <span lang="ar" dir="rtl" className="arabic-inline-hoy">{wod.word.ar}</span> ({wod.word.tr})</b>
            <span>{wod.word.es} · Raíz {wod.word.root}</span>
          </span>
          <ChevronRight size={20} className="chevron" />
        </button>
      );
    })()}
  </div>;
}

/**
 * Recorrido del sol del día. El horizonte separa el día de la noche: Fajr llega antes
 * de la salida del sol, Dhuhr cerca del punto más alto, Maghrib con la puesta e Isha de noche.
 */
function SunPath({ prayers, sunrise, sunset, now, next }: { prayers: PrayerSlot[]; sunrise: number; sunset: number; now: number; next: string | null }) {
  const valid = prayers.filter(p => Number.isFinite(p.dec));
  if (valid.length < 2 || !(sunset > sunrise)) return null;
  const desde = valid[0].dec, hastaRaw = valid[valid.length - 1].dec, hasta = hastaRaw > desde ? hastaRaw : hastaRaw + 24;
  const x0 = 8, x1 = 334, horizonte = 74, alto = 58;
  const punto = (h: number) => ({ x: x0 + (h - desde) / (hasta - desde) * (x1 - x0), y: horizonte - Math.sin(Math.PI * (h - sunrise) / (sunset - sunrise)) * alto });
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
    <svg className="arco-sol" viewBox="0 0 342 100" role="img" aria-label={`Recorrido del sol hoy: ${resumen}.`}>
      <rect className="arco-noche" x="0" y={horizonte} width="342" height="40" />
      <line className="arco-horizonte" x1="0" y1={horizonte} x2="342" y2={horizonte} />
      <path className="arco-pendiente" d={trazo(ahora, hasta)} />
      <path className="arco-recorrido" d={trazo(desde, ahora)} />
      {valid.map(p => {
        const q = punto(p.dec > desde || p === valid[0] ? p.dec : p.dec + 24), pasado = p.dec <= now, esSiguiente = p.name === next;
        return <g key={p.name}>
          <circle className={"arco-rezo" + (pasado ? " pasado" : "") + (esSiguiente ? " siguiente" : "")} cx={q.x} cy={q.y} r={esSiguiente ? 6 : 4} />
          {esSiguiente && <text className="arco-etiqueta" x={q.x + 10} y={q.y - 8}>{p.name}</text>}
        </g>;
      })}
      {now >= desde && now <= hasta && <><circle className="sol-halo" cx={sol.x} cy={sol.y} r="11" /><circle className="sol" cx={sol.x} cy={sol.y} r="6.5" /></>}
    </svg>
    <div className="arco-extremos" aria-hidden="true"><span>{valid[0].name} {valid[0].hhmm}</span><span>{valid[valid.length - 1].name} {valid[valid.length - 1].hhmm}</span></div>
  </>;
}

function RamadanCard({
  ramadan,
  now,
  onOpen,
}: {
  ramadan: RamadanInfo;
  now: Date;
  onOpen: (page: "avisos" | "qibla" | "registro" | "ramadan") => void;
}) {
  const nowTs = Math.floor(now.getTime() / 1000);
  const isFasting = ramadan.is_fasting_now;

  let tiempoFalta = "";
  if (nowTs < ramadan.imsak_timestamp) {
    tiempoFalta = remaining(Math.max(0, ramadan.imsak_timestamp - nowTs));
  } else if (nowTs < ramadan.fajr_timestamp) {
    tiempoFalta = remaining(Math.max(0, ramadan.fajr_timestamp - nowTs));
  } else if (nowTs < ramadan.iftar_timestamp) {
    tiempoFalta = remaining(Math.max(0, ramadan.iftar_timestamp - nowTs));
  }

  return (
    <section className="tarjeta-ramadan" aria-label="Horarios de Ramadán">
      <div className="ramadan-cabecera">
        <div className="ramadan-tit-linea">
          <Moon size={18} className="ramadan-luna" />
          <h2 className="ramadan-titulo">Ramadán</h2>
          <span className={`ramadan-badge ${isFasting ? "ayunando" : "pausa"}`}>
            {isFasting ? "Ayunando" : nowTs >= ramadan.iftar_timestamp ? "Ayuno completado" : "Noche / Suhur"}
          </span>
        </div>
        <button className="link-button" onClick={() => onOpen("ramadan")}>
          Ajustes
        </button>
      </div>

      <div className="ramadan-cuenta">
        <p className="ramadan-cuenta-rotulo">{ramadan.countdown_label}</p>
        {tiempoFalta && (
          <p className="ramadan-cuenta-valor">
            Faltan <b>{tiempoFalta}</b>
          </p>
        )}
      </div>

      <div className="ramadan-horarios-grid">
        <div className="ramadan-hito">
          <span className="hito-nombre">Imsak</span>
          <b className="hito-hora">{ramadan.imsak_hhmm}</b>
          <small className="hito-desc">Fin suhur</small>
        </div>
        <div className="ramadan-hito">
          <span className="hito-nombre">Fajr</span>
          <b className="hito-hora">{ramadan.fajr_hhmm}</b>
          <small className="hito-desc">Inicio ayuno</small>
        </div>
        <div className="ramadan-hito iftar">
          <span className="hito-nombre">Iftar</span>
          <b className="hito-hora">{ramadan.iftar_hhmm}</b>
          <small className="hito-desc">Maghrib</small>
        </div>
      </div>
    </section>
  );
}
