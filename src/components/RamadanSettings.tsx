import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { NumberInput } from "./NumberInput";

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

export function RamadanSettings({
  value,
  android,
  disabled = false,
  editing,
  onEdit,
  onCancel,
  onChange,
}: {
  value?: RamadanConfig;
  /** Plataforma, si el contenedor ya la conoce; si no, el componente la consulta. */
  android?: boolean;
  disabled?: boolean;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onChange: (value: RamadanConfig) => void;
}) {
  const current = value ?? DEFAULT_RAMADAN;
  const plataforma = usePlataforma(android);
  const esAndroid = plataforma === "android";
  // Avisos de Imsak/Iftar editables solo con escritorio confirmado.
  const avisosDisponibles = plataforma === "escritorio";

  return (
    <section className="panel setting-panel">
      <div className="panel-heading">
        <div>
          <h2>Modo Ramadán</h2>
          <p>Horarios y avisos de ayuno: fin del suhur (imsak) y ruptura del ayuno (iftar).</p>
        </div>
        {!editing && (
          <button className="edit-button" disabled={disabled} onClick={onEdit}>
            Editar Ramadán
          </button>
        )}
      </div>

      {editing ? (
        <div className="editor">
          <label className="fila-check">
            <input
              type="checkbox"
              checked={current.enabled}
              onChange={(e) => onChange({ ...current, enabled: e.target.checked })}
            />
            Activar modo Ramadán
          </label>

          {current.enabled && (
            <>
              <div className="campo-imsak" style={{ marginTop: 12 }}>
                <label>
                  Adelanto de Imsak (fin del suhur)
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
                    <NumberInput
                      min={5}
                      max={60}
                      step={1}
                      fallback={10}
                      value={current.imsak_minutes}
                      onChange={(val) => {
                        onChange({ ...current, imsak_minutes: val === "" ? 10 : val });
                      }}
                      style={{ width: 80 }}
                    />
                    <span className="min">minutos antes de Fajr</span>
                  </div>
                </label>
                <p className="nota" style={{ marginTop: 4 }}>
                  El adelanto es una precaución prudencial para concluir la comida previa (suhur). El ayuno formal comienza al despuntar el alba (Fajr, Corán 2:187).
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                <label className="fila-check">
                  <input
                    type="checkbox"
                    checked={current.imsak_alert}
                    disabled={!avisosDisponibles}
                    onChange={(e) => onChange({ ...current, imsak_alert: e.target.checked })}
                  />
                  Avisar con notificación en el horario de Imsak
                </label>

                <label className="fila-check">
                  <input
                    type="checkbox"
                    checked={current.iftar_alert}
                    disabled={!avisosDisponibles}
                    onChange={(e) => onChange({ ...current, iftar_alert: e.target.checked })}
                  />
                  Mencionar el Iftar en la notificación de Maghrib
                </label>
                {esAndroid && <p className="nota">{SOLO_ESCRITORIO} En este teléfono el modo Ramadán muestra los horarios del ayuno, sin avisos de Imsak ni de Iftar.</p>}
                {plataforma === "consultando" && <p className="nota" role="status">Consultando si este dispositivo admite los avisos de Ramadán…</p>}
                {plataforma === "desconocida" && <p className="nota" role="alert">No se pudo confirmar la plataforma; los avisos de Imsak e Iftar quedan sin cambios.</p>}
              </div>
            </>
          )}

          <div className="editor-actions" style={{ marginTop: 16 }}>
            <button className="secondary-button" onClick={onCancel}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="read-grid read-grid-four">
          <div>
            <span>Estado</span>
            <b>{current.enabled ? "Activo" : "Desactivado"}</b>
          </div>
          <div>
            <span>Adelanto de Imsak</span>
            <b>{current.enabled ? `${current.imsak_minutes} min antes de Fajr` : "—"}</b>
          </div>
          <div>
            <span>Aviso de Imsak</span>
            <b>{!current.enabled ? "—" : esAndroid ? "Solo en la computadora" : current.imsak_alert ? "Activado" : "Silenciado"}</b>
          </div>
          <div>
            <span>Aviso de Iftar</span>
            <b>{!current.enabled ? "—" : esAndroid ? "Solo en la computadora" : current.iftar_alert ? "Al Maghrib" : "Silenciado"}</b>
          </div>
        </div>
      )}

      <div className="ramadan-referencia" style={{ marginTop: 16, padding: "12px 14px", borderRadius: 10, background: "var(--acento-claro)", fontSize: 13, color: "var(--texto)" }}>
        <p style={{ margin: "0 0 6px 0", fontWeight: 600 }}>
          Sobre los horarios del ayuno:
        </p>
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5, color: "var(--texto-suave)" }}>
          <li><b>Inicio del ayuno:</b> Corresponde exactamente a la oración de Fajr calculada según tu método.</li>
          <li><b>Imsak:</b> Recordatorio previo opcional para concluir el suhur con tranquilidad. No es una sexta oración ni modifica la hora de Fajr.</li>
          <li><b>Iftar (ruptura):</b> Coincide con la oración de Maghrib calculada para tu método activo.</li>
        </ul>
      </div>
    </section>
  );
}
