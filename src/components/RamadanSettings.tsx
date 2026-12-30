import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { NumberInput } from "./NumberInput";
import { TarjetaPref, PrefFila } from "./TarjetaPref";

export interface RamadanConfig {
  enabled: boolean;
  imsak_minutes: number;
  imsak_alert: boolean;
  iftar_alert: boolean;
}

export const DEFAULT_RAMADAN: RamadanConfig = {
  enabled: false,
  imsak_minutes: 10,
  imsak_alert: true,
  iftar_alert: true,
};

/**
 * Los avisos de Imsak y la mención del Iftar solo existen en el scheduler de escritorio
 * (`scheduler.rs`, `#[cfg(desktop)]`); Android no los programa. Estados de la plataforma:
 * - `android` llega por props → se usa tal cual.
 * - Sin prop → se consulta `runtime_info` una vez: mientras se consulta («consultando») o si la
 *   consulta falla («desconocida»), los checkboxes se muestran deshabilitados (no ofrecer algo que
 *   quizá no funcione);
 *   confirmado escritorio → editables; confirmado Android → deshabilitados con la nota.
 * Los valores guardados de `imsak_alert`/`iftar_alert` no se tocan: viajan por el sync y siguen
 * valiendo en la computadora.
 */
type Plataforma = "consultando" | "android" | "escritorio" | "desconocida";

function usePlataforma(android?: boolean): Plataforma {
  const [consultada, setConsultada] = useState<Plataforma>("consultando");
  useEffect(() => {
    if (android !== undefined) return;
    let active = true;
    invoke<{ platform: string }>("runtime_info")
      .then(info => { if (active) setConsultada(info.platform === "android" ? "android" : "escritorio"); })
      .catch(() => { if (active) setConsultada("desconocida"); });
    return () => { active = false; };
  }, [android]);
  return android === undefined ? consultada : android ? "android" : "escritorio";
}

const SOLO_ESCRITORIO = "Disponible solo en la computadora por ahora.";

/**
 * Modo Ramadán (preferencia con borrador, bloque «ramadan»). Estados: lectura (activo / desactivado) →
 * editando → guardando → guardado | error, presentados por `TarjetaPref`.
 * El switch de la edición es parte del borrador (no se aplica al instante). Con el switch apagado se
 * ocultan imsak y avisos, y la lectura muestra solo «Desactivado». Los avisos dependen además de la
 * plataforma (ver `usePlataforma`).
 */
export function RamadanSettings({
  value,
  android,
  onChange,
}: {
  value?: RamadanConfig;
  /** Plataforma, si el contenedor ya la conoce; si no, el componente la consulta. */
  android?: boolean;
  onChange: (value: RamadanConfig) => void;
}) {
  const current = value ?? DEFAULT_RAMADAN;
  const plataforma = usePlataforma(android);
  const esAndroid = plataforma === "android";
  // Avisos de Imsak/Iftar editables solo con escritorio confirmado.
  const avisosDisponibles = plataforma === "escritorio";
  const avisoTexto = (on: boolean, encendido: string) => esAndroid ? "Solo en la computadora" : plataforma !== "escritorio" ? "Consultando…" : on ? encendido : "Silenciado";

  return (
    <TarjetaPref
      bloque="ramadan"
      titulo="Modo Ramadán"
      lectura={<dl className="prefs">
        <PrefFila rotulo="Estado">{current.enabled ? "Activo" : "Desactivado"}</PrefFila>
        {current.enabled && <>
          <PrefFila rotulo="Imsak">{current.imsak_minutes} min antes de Fajr</PrefFila>
          <PrefFila rotulo="Aviso de imsak">{avisoTexto(current.imsak_alert, "Con notificación")}</PrefFila>
          <PrefFila rotulo="Iftar">{avisoTexto(current.iftar_alert, "Mencionado al Maghrib")}</PrefFila>
        </>}
      </dl>}
      edicion={<div className="editor-pref">
        <label className="fila-switch">
          <span className="fila__cuerpo"><span className="fila__rotulo">Activar el modo Ramadán</span><span className="fila__nota">Cuenta hacia el iftar y el imsak en Hoy.</span></span>
          <input type="checkbox" className="switch" checked={current.enabled} onChange={(e) => onChange({ ...current, enabled: e.target.checked })} />
        </label>
        {current.enabled && <>
          <div className="campo">
            <label className="rot" htmlFor="ramadan-imsak">Imsak, antes de Fajr</label>
            <NumberInput id="ramadan-imsak" min={5} max={60} step={1} fallback={10} unidad="min" stepper mostrarRango
              value={current.imsak_minutes} onChange={(val) => onChange({ ...current, imsak_minutes: val === "" ? 10 : val })} />
          </div>
          <label className="fila-switch">
            <span className="fila__cuerpo"><span className="fila__rotulo">Notificación en el imsak</span></span>
            <input type="checkbox" className="switch" checked={current.imsak_alert} disabled={!avisosDisponibles} onChange={(e) => onChange({ ...current, imsak_alert: e.target.checked })} />
          </label>
          <label className="fila-switch">
            <span className="fila__cuerpo"><span className="fila__rotulo">Mencionar el iftar al Maghrib</span></span>
            <input type="checkbox" className="switch" checked={current.iftar_alert} disabled={!avisosDisponibles} onChange={(e) => onChange({ ...current, iftar_alert: e.target.checked })} />
          </label>
          {esAndroid && <p className="ayuda-campo">{SOLO_ESCRITORIO} En este teléfono se muestran los horarios del ayuno, sin avisos de imsak ni de iftar.</p>}
          {plataforma === "consultando" && <p className="cargando" role="status"><span className="spinner" aria-hidden="true" />Consultando si este dispositivo admite los avisos…</p>}
          {plataforma === "desconocida" && <p className="aviso aviso--atencion aviso--compacto" role="alert">No se pudo confirmar la plataforma; los avisos de imsak e iftar quedan sin cambios.</p>}
        </>}
      </div>}
      pie={<details className="detalles">
        <summary>Sobre los horarios del ayuno</summary>
        <p><b>Inicio del ayuno:</b> es la hora de Fajr calculada según tu método.</p>
        <p><b>Imsak:</b> margen de precaución opcional para terminar el suhur con tranquilidad. No es una sexta oración ni cambia la hora de Fajr (Corán 2:187). Muchas comunidades usan 10 minutos; seguí el criterio de tu mezquita.</p>
        <p><b>Iftar:</b> coincide con el Maghrib calculado para tu método.</p>
      </details>}
    />
  );
}
