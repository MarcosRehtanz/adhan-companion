import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/**
 * Valor de una fila de «Más» / Configuración. Cuatro estados, nunca un valor por defecto que parezca cierto:
 * - consultando: el core no respondió todavía («Consultando…» con spinner);
 * - valor: dato confirmado (`destacado` pinta el punto dorado: hay algo nuevo, p. ej. una versión);
 * - error: la consulta falló o el estado es de error («No se pudo…» en color de error). Un error de
 *   lectura nunca se muestra como «Sin…».
 */
export type ValorFila =
  | { estado: "consultando" }
  | { estado: "valor"; texto: string; destacado?: boolean }
  | { estado: "error"; texto: string };

export const consultando: ValorFila = { estado: "consultando" };
export const valor = (texto: string, destacado = false): ValorFila => ({ estado: "valor", texto, destacado });
export const errorFila = (texto: string): ValorFila => ({ estado: "error", texto });

type SyncEstado = { sesion: "sin_sesion" | "conectando" | "activa"; conflicto: unknown | null; restaurar: unknown | null; ultimo_error: string | null; ultima_sync: string | null };
type DesktopUpdate = { phase: string; error: string; candidate: { version: string } | null };
type AndroidUpdate = { phase: string; error: string; candidate: { version_name: string } | null; installed_version: string };

/** «hace 5 min», «hoy 16:07», «27 de diciembre». */
function cuando(iso: string): string {
  const fecha = new Date(iso);
  const minutos = Math.round((Date.now() - fecha.getTime()) / 60000);
  if (minutos < 1) return "recién";
  if (minutos < 60) return `hace ${minutos} min`;
  const hoy = new Date();
  if (fecha.toDateString() === hoy.toDateString()) return `hoy ${fecha.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}`;
  return fecha.toLocaleDateString("es", { day: "numeric", month: "long" });
}

/**
 * Estados que no viven en el config: inicio automático (escritorio), respaldo (si hay credencial de
 * Google) y actualizaciones. Se consultan al abrir «Más»/Configuración (`activo` pasa a true) y una vez
 * al arrancar para el punto de la barra lateral. Cada consulta lleva un número de secuencia: una
 * respuesta vieja (de una visita anterior) se descarta. No hay sondeo: la pantalla propia de cada
 * apartado sigue siendo la fuente detallada.
 */
export function useEstadoMas({ activo, android, plataformaConocida, googleSync }: { activo: boolean; android: boolean; plataformaConocida: boolean; googleSync: boolean }) {
  const [inicio, setInicio] = useState<ValorFila>(consultando);
  const [respaldo, setRespaldo] = useState<ValorFila>(consultando);
  const [actualizacion, setActualizacion] = useState<ValorFila>(consultando);
  const seq = useRef(0);
  const [visita, setVisita] = useState(0);
  useEffect(() => { if (activo) setVisita(v => v + 1); }, [activo]);

  useEffect(() => {
    if (!plataformaConocida) return;
    const id = ++seq.current;
    const vigente = () => id === seq.current;
    if (!android) {
      invoke<boolean>("get_autostart")
        .then(v => { if (vigente()) setInicio(valor(v ? "Activado" : "Desactivado")); })
        .catch(() => { if (vigente()) setInicio(errorFila("No se pudo consultar")); });
      invoke<DesktopUpdate>("desktop_update_status")
        .then(s => {
          if (!vigente()) return;
          if ((s.phase === "available" || (s.phase === "error" && s.candidate)) && s.candidate) setActualizacion(valor(`Hay una versión nueva: v${s.candidate.version}`, true));
          else if (s.phase === "current") setActualizacion(valor("Al día"));
          else if (s.phase === "checking" || s.phase === "loading") setActualizacion(consultando);
          else if (s.phase === "installing") setActualizacion(valor("Instalando…"));
          else if (s.phase === "error") setActualizacion(errorFila("No se pudo consultar · Revisar"));
          else setActualizacion(valor("Sin buscar todavía"));
        })
        .catch(() => { if (vigente()) setActualizacion(errorFila("No se pudo consultar")); });
    } else {
      invoke<AndroidUpdate>("android_update", { action: "status" })
        .then(s => {
          if (!vigente()) return;
          if ((s.phase === "available" || s.phase === "ready") && s.candidate) setActualizacion(valor(s.phase === "ready" ? `v${s.candidate.version_name} lista para instalar` : `Hay una versión nueva: v${s.candidate.version_name}`, true));
          else if (s.phase === "up_to_date") setActualizacion(valor("Al día"));
          else if (s.phase === "downloading" || s.phase === "verifying") setActualizacion(valor("Descargando…"));
          else if (s.phase === "checking") setActualizacion(consultando);
          else if (s.phase === "error") setActualizacion(errorFila("No se pudo completar · Revisar"));
          else setActualizacion(valor("Sin buscar todavía"));
        })
        .catch(() => { if (vigente()) setActualizacion(errorFila("No se pudo consultar")); });
    }
    if (googleSync) {
      invoke<SyncEstado>("sync_estado")
        .then(s => {
          if (!vigente()) return;
          if (s.sesion === "sin_sesion") setRespaldo(valor("Sin vincular"));
          else if (s.sesion === "conectando") setRespaldo(valor("Esperando la autorización"));
          else if (s.ultimo_error) setRespaldo(errorFila("No se pudo respaldar · Revisar"));
          else if (s.conflicto) setRespaldo(errorFila("Hay que elegir qué versión conservar"));
          else if (s.restaurar) setRespaldo(valor("Hay un respaldo para restaurar", true));
          else setRespaldo(valor(s.ultima_sync ? `Sincronizado ${cuando(s.ultima_sync)}` : "Conectado"));
        })
        .catch(() => { if (vigente()) setRespaldo(errorFila("No se pudo consultar")); });
    }
  }, [visita, android, plataformaConocida, googleSync]);

  return { inicio, respaldo, actualizacion };
}
