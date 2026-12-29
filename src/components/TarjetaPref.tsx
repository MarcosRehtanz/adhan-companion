import { createContext, useContext, useId, type ReactNode } from "react";
import { AlertCircle, Check, Info, Lock, Pencil } from "lucide-react";

/** Bloques de configuración que se editan con borrador. Solo uno puede estar abierto a la vez. */
export type BloqueEdicion = "apariencia" | "calendario" | "ubicacion" | "calculo" | "adhan" | "preaviso" | "ramadan" | "widgets";

export const NOMBRE_BLOQUE: Record<BloqueEdicion, string> = {
  apariencia: "Apariencia", calendario: "Criterio del calendario", ubicacion: "Ubicación", calculo: "Cálculo",
  adhan: "Sonido por rezo", preaviso: "Preaviso y recordatorio", ramadan: "Modo Ramadán", widgets: "Actualización de los widgets",
};

export type Mensaje = { texto: string; tipo: "ok" | "error" | "info" };

/**
 * Estado de edición compartido por todas las tarjetas de preferencia (lo provee App.tsx).
 * La lógica de guardado (saveLock, editGeneration, conBloque y el sync durante una edición) vive en App;
 * las tarjetas solo la presentan.
 */
export interface EdicionContexto {
  editando: BloqueEdicion | null;
  /** El borrador difiere de lo confirmado por el core. */
  pendiente: boolean;
  guardando: boolean;
  /** Una operación del bloque (GPS, IP) impide guardar todavía. */
  ocupado: boolean;
  /** Mensaje del bloque en edición: error del guardado o aviso del sync. Se conserva al navegar. */
  mensajeEdicion: Mensaje | null;
  /** Mensaje en modo lectura después de cerrar la edición (p. ej. guardado con una operación posterior fallida). */
  mensajeBloque: { bloque: BloqueEdicion; mensaje: Mensaje } | null;
  /** Bloque guardado hace menos de 4 s: etiqueta «Guardado». */
  guardadoReciente: BloqueEdicion | null;
  iniciar: (bloque: BloqueEdicion) => void;
  cancelar: () => void;
  guardar: () => void;
  irAEdicion: () => void;
}

export const EdicionCtx = createContext<EdicionContexto | null>(null);

export function useEdicion(): EdicionContexto {
  const ctx = useContext(EdicionCtx);
  if (!ctx) throw new Error("TarjetaPref fuera de EdicionCtx");
  return ctx;
}

/**
 * Tarjeta de preferencia con borrador (`.tarjeta-pref`).
 *
 * Estados (fuente de verdad: el config confirmado por el core y el bloque abierto en App):
 * - lectura: valores confirmados y «Editar». Si guardó hace menos de 4 s, además la etiqueta «Guardado».
 * - bloqueada: otro bloque tiene un borrador. No hay «Editar» gris: una línea dice cuál y ofrece ir a él.
 * - editando sin cambios: barra `.pref-acciones` con «Sin cambios»; Guardar deshabilitado.
 * - editando con cambios: «● Cambios sin guardar»; Guardar habilitado (salvo `ocupado`, p. ej. midiendo GPS).
 * - guardando: «Guardando…», Cancelar y Guardar deshabilitados (App además deshabilita la página y la navegación).
 * - error al guardar: el aviso de error ocupa la barra, el borrador queda intacto y Guardar pasa a «Reintentar».
 * - guardado: vuelve a lectura con la etiqueta (solo después de la respuesta OK del core).
 * La barra es `position: sticky; bottom: 0` dentro de la tarjeta: queda junto a los campos y sobre el teclado.
 */
export function TarjetaPref({ bloque, titulo, descripcion, lectura, edicion, pie, alCancelar, className }: {
  bloque: BloqueEdicion;
  titulo: string;
  descripcion?: ReactNode;
  lectura: ReactNode;
  edicion: ReactNode;
  /** Siempre visible debajo del cuerpo (p. ej. «Cómo funciona»). */
  pie?: ReactNode;
  /** Además de cancelar el borrador (p. ej. detener una prueba de sonido). */
  alCancelar?: () => void;
  className?: string;
}) {
  const e = useEdicion();
  const tituloId = useId();
  const enEdicion = e.editando === bloque;
  const otra = !!e.editando && !enEdicion;
  const mensajeLectura = !enEdicion && e.mensajeBloque?.bloque === bloque ? e.mensajeBloque.mensaje : null;
  const error = enEdicion && e.mensajeEdicion?.tipo === "error" ? e.mensajeEdicion : null;
  const aviso = enEdicion && e.mensajeEdicion && e.mensajeEdicion.tipo !== "error" ? e.mensajeEdicion : null;
  return <section className={"tarjeta-pref" + (enEdicion ? " editando" : "") + (otra ? " bloqueada" : "") + (className ? " " + className : "")} aria-labelledby={tituloId}>
    <div className="tp-cab">
      <h2 id={tituloId}>{titulo}</h2>
      {!enEdicion && e.guardadoReciente === bloque && <span className="etiqueta etiqueta--exito" role="status"><Check size={14} aria-hidden="true" />Guardado</span>}
      {!enEdicion && !otra && <button type="button" className="boton boton--texto" disabled={e.guardando} onClick={() => e.iniciar(bloque)}><Pencil size={16} aria-hidden="true" />Editar</button>}
    </div>
    {descripcion && <p className="tp-desc">{descripcion}</p>}
    <div className="tp-cuerpo">
      {enEdicion ? edicion : lectura}
      {mensajeLectura && <Aviso mensaje={mensajeLectura} />}
      {pie}
    </div>
    {otra && <div className="bloqueo"><Lock size={16} aria-hidden="true" /><span>Terminá de editar «{NOMBRE_BLOQUE[e.editando!]}» para cambiar esto.</span><button type="button" className="boton boton--texto" onClick={e.irAEdicion}>Ir a la edición</button></div>}
    {enEdicion && <div className={"pref-acciones" + (error ? " con-error" : "")}>
      {error && <Aviso mensaje={error} compacto />}
      {aviso && <Aviso mensaje={aviso} compacto />}
      <span className="pa-estado" aria-live="polite">{e.guardando ? "Guardando…" : error ? "" : e.pendiente ? <><span className="punto-oro" aria-hidden="true" />Cambios sin guardar</> : "Sin cambios"}</span>
      <span className="pa-botones">
        <button type="button" className="boton boton--secundario" disabled={e.guardando} onClick={() => { alCancelar?.(); e.cancelar(); }}>Cancelar</button>
        <button type="button" className="boton boton--primario" disabled={!e.pendiente || e.guardando || e.ocupado} onClick={e.guardar}>{e.guardando ? "Guardando…" : error ? "Reintentar" : "Guardar"}</button>
      </span>
    </div>}
  </section>;
}

/** Aviso en línea con la forma de su estado (`.aviso--exito|--error|--info`). */
export function Aviso({ mensaje, compacto = false, accion }: { mensaje: Mensaje; compacto?: boolean; accion?: ReactNode }) {
  const clase = mensaje.tipo === "ok" ? "aviso--exito" : mensaje.tipo === "error" ? "aviso--error" : "aviso--info";
  const Icono = mensaje.tipo === "ok" ? Check : mensaje.tipo === "error" ? AlertCircle : Info;
  return <div className={`aviso ${clase}${compacto ? " aviso--compacto" : ""}`} role={mensaje.tipo === "error" ? "alert" : "status"}>
    <Icono size={18} aria-hidden="true" />
    <div className="aviso__cuerpo"><p className="aviso__texto">{mensaje.texto}</p></div>
    {accion}
  </div>;
}

/** Par rótulo/valor de solo lectura. */
export function PrefFila({ rotulo, children, larga = false }: { rotulo: string; children: ReactNode; larga?: boolean }) {
  return <div className={"pref-fila" + (larga ? " larga" : "")}><dt>{rotulo}</dt><dd>{children}</dd></div>;
}
