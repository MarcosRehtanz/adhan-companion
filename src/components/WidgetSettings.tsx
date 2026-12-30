import { Check } from "lucide-react";
import { TarjetaPref, PrefFila } from "./TarjetaPref";

export type WidgetConfig = {
  interval_minutes: number;
  show_clock?: boolean;
};

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  interval_minutes: 1,
  show_clock: true,
};

export const WIDGET_INTERVAL_OPTIONS: { value: number; label: string; desc: string }[] = [
  { value: 1, label: "Cada 1 minuto", desc: "Tiempo real (recomendado) — la cuenta regresiva baja minuto a minuto." },
  { value: 5, label: "Cada 5 minutos", desc: "Balanceado — actualización frecuente con menor actividad." },
  { value: 15, label: "Cada 15 minutos", desc: "Ahorro de batería — refresco espaciado." },
  { value: 0, label: "Inteligente", desc: "Adaptativo — cada 15 min de lejos, cada 5 min a menos de 1h, y cada 1 min cerca del rezo." },
];

export function widgetIntervalLabel(minutes: number): string {
  const opt = WIDGET_INTERVAL_OPTIONS.find(o => o.value === minutes);
  return opt ? opt.label : `Cada ${minutes} min`;
}

/**
 * Actualización de los widgets (solo Android; preferencia con borrador, bloque «widgets»).
 * Estados: lectura (frecuencia y reloj confirmados) → editando → guardando → guardado | error, por `TarjetaPref`.
 * No existe en escritorio: App no ofrece ni la fila ni la ruta fuera de Android.
 */
export function WidgetSettings({ value, onChange }: { value: WidgetConfig; onChange: (value: WidgetConfig) => void }) {
  const currentInterval = value.interval_minutes ?? 1;
  const showClock = value.show_clock ?? true;
  const currentOption = WIDGET_INTERVAL_OPTIONS.find(o => o.value === currentInterval) ?? WIDGET_INTERVAL_OPTIONS[0];
  const esPredeterminado = currentInterval === DEFAULT_WIDGET_CONFIG.interval_minutes && showClock === DEFAULT_WIDGET_CONFIG.show_clock;

  return (
    <TarjetaPref
      bloque="widgets"
      titulo="Actualización"
      descripcion="Cada cuánto se refrescan los widgets de la pantalla de inicio."
      lectura={<dl className="prefs">
        <PrefFila rotulo="Cada cuánto">{currentOption.label}</PrefFila>
        <PrefFila rotulo="Reloj del teléfono">{showClock ? "Visible" : "Oculto"}</PrefFila>
      </dl>}
      edicion={<div className="editor-pref">
        <fieldset className="grupo-radios">
          <legend>Cada cuánto</legend>
          {WIDGET_INTERVAL_OPTIONS.map(opt => (
            <label key={opt.value} className={"radio-fila" + (opt.value === currentInterval ? " elegido" : "")}>
              <input type="radio" name="widget-intervalo" checked={opt.value === currentInterval} onChange={() => onChange({ ...value, interval_minutes: opt.value })} />
              <span className="fila__cuerpo"><span className="fila__rotulo">{opt.label}</span><span className="fila__nota">{opt.desc}</span></span>
            </label>
          ))}
        </fieldset>
        <label className="fila-switch">
          <span className="fila__cuerpo"><span className="fila__rotulo">Mostrar la hora del teléfono</span><span className="fila__nota">En la cabecera del widget (ej. Cali • 09:04).</span></span>
          <input type="checkbox" className="switch" checked={showClock} onChange={e => onChange({ ...value, show_clock: e.target.checked })} />
        </label>
        {!esPredeterminado && <button type="button" className="boton boton--texto" onClick={() => onChange(DEFAULT_WIDGET_CONFIG)}><Check size={16} aria-hidden="true" />Restablecer predeterminado</button>}
      </div>}
      pie={<details className="detalles">
        <summary>Cómo se actualizan</summary>
        <p>El reloj usa el del sistema y se actualiza solo, sin gastar batería. En reposo profundo con la pantalla apagada, Android suspende los refrescos y los retoma al desbloquear.</p>
      </details>}
    />
  );
}
