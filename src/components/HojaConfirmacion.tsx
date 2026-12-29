import { useEffect, useRef, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";

/**
 * Confirmación de una acción destructiva: hoja inferior con velo en el celular y diálogo centrado
 * en la ventana ancha (la forma la decide el CSS de `diario.css`).
 *
 * Estados (los maneja quien la abre; la hoja solo los muestra):
 * - abierta: el foco inicial va a la acción segura (`seguro`). Cancelar, Escape o tocar el velo
 *   cierran sin tocar nada.
 * - en curso (`ocupada`): el pedido ya salió y cancelarlo no lo frena, así que los dos botones se
 *   deshabilitan y Escape/velo no cierran. La hoja se cierra recién cuando el core confirma.
 * - error: el mensaje aparece dentro de la hoja; la acción pasa a «Reintentar» y el foco vuelve a
 *   la acción segura. No se cierra sola: el usuario decide.
 *
 * `escape={false}` deja Escape a un contenedor que ya lo maneja (el `<dialog>` del acompañamiento).
 */
export function HojaConfirmacion({ titulo, children, seguro, accion, peligro = true, ocupada = false, textoOcupada, error, escape = true, onCancelar, onConfirmar }: {
  titulo: string; children?: ReactNode; seguro: string; accion: string; peligro?: boolean;
  ocupada?: boolean; textoOcupada?: string; error?: { titulo: string; texto: string } | null; escape?: boolean;
  onCancelar: () => void; onConfirmar: () => void;
}) {
  const seguroRef = useRef<HTMLButtonElement>(null);
  const previo = useRef<Element | null>(null);
  const cancelar = useRef(onCancelar);
  cancelar.current = onCancelar;
  const ocupadaRef = useRef(ocupada);
  ocupadaRef.current = ocupada;

  // Foco inicial en la acción segura; al cerrar, vuelve a donde estaba.
  useEffect(() => {
    previo.current = document.activeElement;
    seguroRef.current?.focus();
    return () => { const p = previo.current as HTMLElement | null; if (p && typeof p.focus === "function" && document.contains(p)) p.focus(); };
  }, []);
  // Tras un error, el foco vuelve a la acción segura.
  useEffect(() => { if (error && !ocupada) seguroRef.current?.focus(); }, [error, ocupada]);
  useEffect(() => {
    if (!escape) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape" && !ocupadaRef.current) { e.preventDefault(); cancelar.current(); } };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [escape]);

  return <div className="confirmacion" onClick={e => e.stopPropagation()}>
    <div className="confirmacion__velo" onClick={() => { if (!ocupada) onCancelar(); }} />
    <div className="confirmacion__hoja" role="dialog" aria-modal="true" aria-labelledby="confirmacion-titulo" aria-busy={ocupada}>
      <div className="confirmacion__asa" aria-hidden="true" />
      <h2 id="confirmacion-titulo">{titulo}</h2>
      {children}
      {error && !ocupada && <div className="aviso aviso--error aviso--compacto" role="alert">
        <AlertCircle size={18} />
        <div className="aviso__cuerpo"><p className="aviso__titulo">{error.titulo}</p><p className="aviso__texto">{error.texto}</p></div>
      </div>}
      <div className="confirmacion__acciones">
        <button ref={seguroRef} type="button" className="boton boton--secundario" disabled={ocupada} onClick={onCancelar}>{seguro}</button>
        <button type="button" className={"boton " + (peligro ? "boton--peligro" : "boton--primario")} disabled={ocupada} onClick={onConfirmar}>
          {ocupada ? <><span className="spinner" />{textoOcupada ?? accion}</> : error ? "Reintentar" : accion}
        </button>
      </div>
    </div>
  </div>;
}
