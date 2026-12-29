import { useEffect, useState } from "react";
import { TarjetaPref, PrefFila } from "./TarjetaPref";
import { HIJRI_MONTHS, civilDay, civilLabel, fromCivil, hijriLabel, monthLength, toCivil } from "../lib/hijri";
export interface CalendarConfig { adjustment_days: number }
/**
 * Calendario islámico tabular: consulta (navegación local de meses, sin persistir) y el criterio
 * de ajuste (preferencia con borrador, bloque «calendario», presentada por `TarjetaPref`).
 * El ajuste en edición se ve en la grilla como vista previa; Cancelar restaura el confirmado.
 */
export function IslamicCalendar({ today, config, onChange }: {
  today: string; config: CalendarConfig; onChange: (config: CalendarConfig) => void;
}) {
  const current = fromCivil(today, config.adjustment_days);
  const [view, setView] = useState({ year: current.year, month: current.month });
  const [selected, setSelected] = useState(today);
  // Un ajuste puede mover el día actual a otro mes; volver a la consulta actual evita ambigüedades.
  useEffect(() => { const h = fromCivil(today, config.adjustment_days); setView({ year: h.year, month: h.month }); setSelected(today); }, [today, config.adjustment_days]);
  const first = toCivil({ ...view, day: 1 }, config.adjustment_days);
  const weekday = (new Date(civilDay(first) * 86_400_000).getUTCDay() + 6) % 7;
  const length = monthLength(view.year, view.month);
  function move(delta: number) {
    const index = (view.year - 1) * 12 + view.month - 1 + delta;
    if (index < 0 || index >= 3000 * 12) return;
    const next = { year: Math.floor(index / 12) + 1, month: index % 12 + 1 };
    setView(next); setSelected(toCivil({ ...next, day: 1 }, config.adjustment_days));
  }
  return <div className="page-stack">
    <section className="panel">
      <div className="panel-heading"><div><h2>Calendario islámico</h2><p>Hoy: {hijriLabel(today, config.adjustment_days)} · {civilLabel(today)}</p></div><button className="secondary-button" disabled={selected === today && view.year === current.year && view.month === current.month} onClick={() => { setView({ year: current.year, month: current.month }); setSelected(today); }}>Volver a hoy</button></div>
      <div className="hijri-navigation"><button className="secondary-button" aria-label="Mes anterior" disabled={view.year === 1 && view.month === 1} onClick={() => move(-1)}>←</button><h3 aria-live="polite">{HIJRI_MONTHS[view.month - 1]} · {view.year} H</h3><button className="secondary-button" aria-label="Mes siguiente" disabled={view.year === 3000 && view.month === 12} onClick={() => move(1)}>→</button></div>
      <div className="hijri-year-navigation"><button className="link-button" disabled={view.year === 1} onClick={() => move(-12)}>Año anterior</button><button className="link-button" disabled={view.year === 3000} onClick={() => move(12)}>Año siguiente</button></div>
      <div className="hijri-grid" aria-label="Fechas del mes islámico">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(day => <span className="hijri-weekday" key={day}>{day}</span>)}
        {Array.from({ length: weekday }, (_, i) => <span key={`empty-${i}`} />)}
        {Array.from({ length }, (_, i) => {
          const date = toCivil({ ...view, day: i + 1 }, config.adjustment_days);
          return <button key={date} className={`hijri-cell ${date === today ? "is-today" : ""} ${selected === date ? "is-selected" : ""}`} aria-label={`${hijriLabel(date, config.adjustment_days)}; ${civilLabel(date)}`} aria-pressed={selected === date} aria-current={date === today ? "date" : undefined} onClick={() => setSelected(date)}><b>{i + 1}</b><span>{date.slice(8)}/{date.slice(5, 7)}</span></button>;
        })}
      </div>
      <div className="hijri-selection" aria-live="polite"><strong>{hijriLabel(selected, config.adjustment_days)}</strong><span>{civilLabel(selected)}</span></div>
      <p className="nota">Los números grandes muestran el día islámico; debajo, día/mes civil. El borde señala hoy.</p>
    </section>
    <TarjetaPref bloque="calendario" titulo="Criterio del calendario"
      descripcion="Tabular civil, calculado en el dispositivo. La fecha cambia a medianoche local."
      lectura={<dl className="prefs"><PrefFila rotulo="Ajuste">{config.adjustment_days === 0 ? "Sin ajuste" : `${config.adjustment_days > 0 ? "+" : ""}${config.adjustment_days} ${Math.abs(config.adjustment_days) === 1 ? "día" : "días"}`}</PrefFila></dl>}
      edicion={<div className="editor-pref">
        <fieldset className="grupo-chips"><legend>Ajuste de la fecha islámica</legend><div className="chips">{[-2, -1, 0, 1, 2].map(n => <button type="button" key={n} className="chip" aria-pressed={config.adjustment_days === n} onClick={() => onChange({ adjustment_days: n })}>{n > 0 ? "+" : n < 0 ? "−" : ""}{Math.abs(n)} {Math.abs(n) === 1 ? "día" : "días"}</button>)}</div></fieldset>
        <p className="ayuda-campo">+1 adelanta un día la fecha islámica. La grilla de arriba muestra la vista previa.</p>
      </div>}
      pie={<details className="detalles"><summary>Cómo funciona</summary>
        <p>Es una correspondencia de consulta. Puede diferir de la observación lunar o del calendario de tu comunidad, y no determina sola el inicio de Ramadán ni de las festividades.</p>
        <p>El ajuste solo afecta al calendario: los horarios y el registro de rezos conservan sus fechas civiles.</p>
      </details>}
    />
  </div>;
}
