import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, AlertTriangle, Bell, Settings } from "lucide-react";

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
 * Presentación por estado (etapa 3): los permisos aparecen solo si falta alguno (un aviso de atención con
 * «Permitir» por cada uno); el error de programación, como aviso con «Reintentar»; luego el interruptor de
 * los avisos (acción inmediata: activos/desactivados/«Aplicando…») con el próximo horario confirmado; la
 * batería solo si está optimizada; la prueba y «Actualizar estado» quedan plegados en «Comprobar el aviso».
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
  const proximo = status?.next ? new Date(status.next).toLocaleString("es", { weekday: "long", hour: "2-digit", minute: "2-digit" }) : "";

  // Orden por gravedad: primero lo que impide que suene (permisos, error de programación), después el
  // estado de los avisos con su interruptor, y al final la batería y el diagnóstico (plegado).
  return (
    <section className="tarjeta-pref tarjeta-avisos-android" aria-labelledby="avisos-android-titulo">
      <div className="tp-cab"><h2 id="avisos-android-titulo">Avisos en este teléfono</h2></div>
      <div className="tp-cuerpo">
        {!status && !queryError && <p className="cargando" role="status"><span className="spinner" aria-hidden="true" />Consultando permisos y programación…</p>}

        {status && !permissions && (
          <div className="aviso aviso--atencion" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <div className="aviso__cuerpo">
              <p className="aviso__titulo">Faltan permisos del sistema</p>
              <p className="aviso__texto">Sin ellos el teléfono no despierta ni suena a la hora del rezo.</p>
              <ul className="permisos-faltantes">
                {!status.notifications && <li><span>Notificaciones</span><button type="button" className="boton boton--secundario" disabled={busy} onClick={() => void action("notifications")}>Permitir</button></li>}
                {!status.exact && <li><span>Alarmas exactas</span><button type="button" className="boton boton--secundario" disabled={busy} onClick={() => void action("exact")}>Permitir</button></li>}
              </ul>
            </div>
          </div>
        )}

        {status && status.error && (
          <div className="aviso aviso--atencion" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <div className="aviso__cuerpo"><p className="aviso__titulo">No se pudieron programar los avisos</p><p className="aviso__texto">{status.error}</p></div>
            {status.enabled && permissions && <button type="button" className="boton boton--texto" disabled={busy} onClick={() => void action("reschedule")}>Reintentar</button>}
          </div>
        )}

        {status && (
          <label className="fila-switch accion-inmediata">
            <span className="fila__cuerpo">
              <span className="fila__rotulo">{status.enabled ? "Avisos activos" : "Avisos desactivados"}</span>
              <span className="fila__nota">{busy ? "Aplicando…" : status.enabled ? (proximo ? `Próximo: ${proximo}` : permissions && !status.error ? "Calculando el próximo horario…" : "Sin programar") : "Activalos para programar las alarmas en este teléfono."}</span>
              <span className="accion-inmediata__nota">Se aplica al instante</span>
            </span>
            <input type="checkbox" className="switch" checked={status.enabled} disabled={busy} onChange={() => void action(status.enabled ? "disable" : "enable")} />
          </label>
        )}
        {status && status.enabled && permissions && !status.next && !status.error && (
          <button type="button" className="boton boton--texto" disabled={busy} onClick={() => void action("reschedule")}>Reintentar programación</button>
        )}
        {actionError && <div className="aviso aviso--error aviso--compacto" role="alert"><AlertCircle size={18} aria-hidden="true" /><div className="aviso__cuerpo"><p className="aviso__texto">{actionError}</p></div></div>}

        {status && !status.battery && (
          <div className="fila-bateria">
            <div className="fila-bateria-cab">
              <Settings size={20} className="fila__icono" aria-hidden="true" />
              <span className="fila__rotulo">Ahorro de batería</span>
              <button type="button" className="boton boton--secundario" disabled={busy} onClick={() => void action("battery")}>Ajustes</button>
            </div>
            <p className="ayuda-campo">En Xiaomi, Redmi, POCO y Samsung puede silenciar los avisos con la pantalla apagada. Activá «Inicio automático» y «Sin restricciones».</p>
          </div>
        )}

        {status && (
          <details className="detalles">
            <summary>Comprobar el aviso</summary>
            <p>Una prueba de 5 segundos con sonido, vibración y notificación. Usa el volumen de alarmas del teléfono.</p>
            <div className="botonera">
              <button type="button" className="boton boton--secundario" disabled={busy || !status.notifications} onClick={() => void action("test")}><Bell size={16} aria-hidden="true" />{busy ? "Enviando…" : "Probar ahora"}</button>
              <button type="button" className="boton boton--texto" disabled={busy} onClick={() => void query()}>Actualizar estado</button>
            </div>
            {feedback && <p role="status" className="ayuda-campo">{feedback}</p>}
            <p>Al terminar de sonar, la notificación queda en la bandeja hasta que la toques o la descartes, para que no se pierda un rezo si no escuchaste el tono.</p>
          </details>
        )}

        {queryError && (
          <div className="aviso aviso--error aviso--compacto" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <div className="aviso__cuerpo"><p className="aviso__texto">{status ? "No se pudo actualizar el estado de los avisos; se muestra la última lectura" : "No se pudo confirmar el estado de los avisos"}: {queryError}</p></div>
            <button type="button" className="boton boton--texto" disabled={busy} onClick={() => void query()}>Reintentar</button>
          </div>
        )}
      </div>
    </section>
  );
}
