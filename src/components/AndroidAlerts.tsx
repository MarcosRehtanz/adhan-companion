import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, AlertTriangle, Bell, Check, Settings, X } from "lucide-react";

type Status = {
  enabled: boolean;
  exact: boolean;
  notifications: boolean;
  battery: boolean;
  next: number;
  next_pre: number;
  next_reminder?: number;
  error: string;
  playing?: boolean;
};

const ACCIONES: Record<string, string> = {
  notifications: "pedir el permiso de notificaciones",
  exact: "abrir el permiso de alarmas exactas",
  battery: "abrir los ajustes de batería",
  test: "emitir la prueba",
  enable: "activar los avisos",
  disable: "desactivar los avisos",
  reschedule: "reprogramar los avisos",
};

/**
 * Estados del panel (fuente de verdad: `android_alert_status` del core nativo):
 * - Consulta inicial: sin `status` ni error → «Consultando…».
 * - Error de consulta (`queryError`): sin lectura previa oculta la lista y ofrece reintentar; con
 *   lectura previa la conserva y avisa que no se pudo actualizar. Lo borra la próxima consulta exitosa.
 * - Mutación en curso (`busy`, `lock`): botones deshabilitados con «Aplicando…»/«Enviando…».
 * - Error de una acción (`actionError`): se muestra junto a la lista, que sigue visible; no lo borra
 *   el sondeo, solo el comienzo de otra acción.
 * Consultas (inicio, foco, visibilidad, cada 15 s y «Actualizar estado») no usan el lock ni `busy`
 * de las mutaciones, así los botones no parpadean ni se ignoran toques. Cada lectura lleva un número
 * de secuencia: una respuesta vieja (superada por otra consulta o por una mutación) se descarta, y
 * no se consulta mientras hay una mutación en curso.
 */
export function AndroidAlerts() {
  const [status, setStatus] = useState<Status | null>(null);
  const [queryError, setQueryError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const lock = useRef(false);
  const mounted = useRef(false);
  const seq = useRef(0);

  async function query() {
    if (lock.current) return;
    const id = ++seq.current;
    try {
      const value = await invoke<Status>("android_alert_status", { action: "status" });
      if (mounted.current && id === seq.current) { setStatus(value); setQueryError(""); }
    } catch (e) {
      if (mounted.current && id === seq.current) setQueryError(String(e));
    }
  }

  async function action(act: string) {
    if (lock.current) return;
    lock.current = true;
    ++seq.current; // descarta consultas en vuelo: pueden ser anteriores a la mutación
    setBusy(true);
    setActionError("");
    if (act === "test") {
      setFeedback("Iniciando prueba: el teléfono debe sonar, vibrar y notificar…");
    }
    try {
      const value = await invoke<Status>("android_alert_status", { action: act });
      if (mounted.current) {
        setStatus(value);
        setQueryError("");
        if (act === "test") {
          setFeedback("Prueba emitida. Comprobá el sonido y que la notificación quede fija en tu barra.");
          setTimeout(() => { if (mounted.current) setFeedback(""); }, 8000);
        }
      }
    } catch (e) {
      if (mounted.current) {
        setActionError(`No se pudo ${ACCIONES[act] ?? "aplicar el cambio"}: ${e}`);
        if (act === "test") setFeedback("");
      }
    } finally {
      ++seq.current;
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    const refresh = () => { if (!document.hidden) void query(); };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => {
      mounted.current = false;
      seq.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const permissions = !!status?.exact && !!status?.notifications;

  return (
    <section className="panel setting-panel">
      <div className="panel-heading">
        <div>
          <h2>Avisos en este teléfono</h2>
          <p>Verificá los permisos del sistema para que las alarmas suenen con la pantalla bloqueada.</p>
        </div>
      </div>

      {!status && !queryError && <p role="status">Consultando permisos y programación…</p>}

      {status && (
        <div className="android-alerts-box">
          {/* Lista de verificación de permisos */}
          <div className="android-check-list">
            <div className="android-check-item">
              <div className="android-check-info">
                <span className={`android-check-icon ${status.notifications ? "ok" : "err"}`}>
                  {status.notifications ? <Check size={14} /> : <X size={14} />}
                </span>
                <span>Notificaciones del sistema</span>
              </div>
              {status.notifications ? (
                <span className="android-badge ok">Permitido</span>
              ) : (
                <button className="secondary-button" disabled={busy} onClick={() => void action("notifications")}>
                  Permitir
                </button>
              )}
            </div>

            <div className="android-check-item">
              <div className="android-check-info">
                <span className={`android-check-icon ${status.exact ? "ok" : "warn"}`}>
                  {status.exact ? <Check size={14} /> : <AlertCircle size={14} />}
                </span>
                <span>Alarmas exactas (Android)</span>
              </div>
              {status.exact ? (
                <span className="android-badge ok">Permitido</span>
              ) : (
                <button className="secondary-button" disabled={busy} onClick={() => void action("exact")}>
                  Permitir
                </button>
              )}
            </div>

            <div className="android-check-item">
              <div className="android-check-info">
                <span className={`android-check-icon ${status.battery ? "ok" : "warn"}`}>
                  {status.battery ? <Check size={14} /> : <Settings size={14} />}
                </span>
                <span>Ahorro de batería (Xiaomi / Samsung)</span>
              </div>
              {status.battery ? (
                <span className="android-badge ok">Sin optimización</span>
              ) : (
                <button className="secondary-button" disabled={busy} onClick={() => void action("battery")}>
                  Ajustes
                </button>
              )}
            </div>
          </div>

          {/* Banner de estado */}
          {status.error ? (
            <div className="android-banner-status warn" role="alert">
              <div className="android-banner-tit"><AlertTriangle size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Requiere atención</div>
              <div className="android-banner-sub">Último inconveniente: {status.error}</div>
            </div>
          ) : !permissions ? (
            <div className="android-banner-status warn" role="alert">
              <div className="android-banner-tit"><AlertCircle size={15} style={{ verticalAlign: -2, marginRight: 6 }} />Faltan permisos del sistema</div>
              <div className="android-banner-sub">
                Concedé las notificaciones y alarmas exactas para que el teléfono despierte y suene al momento del rezo.
              </div>
            </div>
          ) : !status.enabled ? (
            <div className="android-banner-status warn" role="status">
              <div className="android-banner-tit">Avisos desactivados</div>
              <div className="android-banner-sub">
                Los permisos están listos. Tocá «Activar avisos» para programar las alarmas en este teléfono.
              </div>
            </div>
          ) : (
            <div className="android-banner-status ok" role="status">
              <div className="android-banner-tit">
                <span style={{ color: "var(--acento)" }}>●</span> Avisos activos y programados
              </div>
              <div className="android-banner-sub">
                Próximo aviso: <b>{status.next ? new Date(status.next).toLocaleString() : "Calculando próximo horario…"}</b>
              </div>
            </div>
          )}

          {/* Botón de prueba instantánea */}
          <button
            className="android-btn-test"
            disabled={busy || !status.notifications}
            onClick={() => void action("test")}
          >
            <Bell size={16} style={{ verticalAlign: -2, marginRight: 6 }} />
            {busy ? "Enviando…" : "Probar aviso y sonido ahora"}
          </button>
          {feedback && <p role="status" className="nota" style={{ fontWeight: 600, color: "var(--acento)" }}>{feedback}</p>}
          <p className="nota">
            Prueba de 5 segundos con sonido, vibración y notificación persistente en la barra. Verificala con el volumen de alarmas de tu teléfono.
          </p>

          {/* Acciones principales */}
          <div className="editor-actions" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
            {!status.enabled && (
              <button className="guardar" disabled={busy} onClick={() => void action("enable")}>
                {busy ? "Aplicando…" : "Activar avisos"}
              </button>
            )}
            {status.enabled && (
              <button className="secondary-button" disabled={busy} onClick={() => void action("disable")}>
                {busy ? "Aplicando…" : "Desactivar avisos"}
              </button>
            )}
            {status.enabled && permissions && (!status.next || !!status.error) && (
              <button className="secondary-button" disabled={busy} onClick={() => void action("reschedule")}>
                Reintentar programación
              </button>
            )}
            <button className="secondary-button" disabled={busy} onClick={() => void query()}>
              Actualizar estado
            </button>
          </div>
          {actionError && <p role="alert">{actionError}</p>}

          {!status.battery && (
            <p className="nota">
              <b>En Xiaomi / Redmi / POCO y Samsung:</b> entrá a «Ajustes» de la app y activá <b>«Inicio automático»</b> y <b>«Sin restricciones de batería»</b> para evitar que el sistema silencie los avisos con la pantalla apagada.
            </p>
          )}
          <p className="nota">
            <b>Notificación permanente:</b> al terminar de sonar, la notificación no se borra. Permanece en tu bandeja hasta que la toques o descartes, para que nunca te pierdas un rezo si no escuchaste el tono.
          </p>
        </div>
      )}

      {queryError && (
        <div role="alert" style={{ marginTop: 12 }}>
          <p>{status ? "No se pudo actualizar el estado de los avisos; se muestra la última lectura" : "No se pudo confirmar el estado de los avisos"}: {queryError}</p>
          <button className="secondary-button" disabled={busy} onClick={() => void query()}>
            Reintentar consulta
          </button>
        </div>
      )}
    </section>
  );
}
