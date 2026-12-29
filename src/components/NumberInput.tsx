import React, { useState, useEffect, useId } from "react";

export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: number | "";
  onChange: (value: number | "") => void;
  min?: number;
  max?: number;
  step?: number | string;
  fallback?: number;
  /** Unidad que se muestra dentro del campo («min», «días»). Activa la presentación `.campo-numero`. */
  unidad?: string;
  /** Botones − y + de 44 px a los lados del campo. No envolver en un `<label>`: usar `id` + `htmlFor`. */
  stepper?: boolean;
  /** Muestra la ayuda «Entre {min} y {max} {unidad}.» debajo del campo. */
  mostrarRango?: boolean;
  /** Texto de ayuda adicional, después del rango. */
  ayuda?: string;
}

/**
 * Entrada numérica controlada con búfer de texto local.
 *
 * Regla de entradas numéricas (AGENTS.md):
 * - Durante la edición (onChange): permite al usuario vaciar el campo por completo ("")
 *   o escribir caracteres intermedios (signo "-", ".") sin que la interfaz fuerce de
 *   inmediato un valor por defecto (como 0 o 1) ni aplique recortes (clamping) en cada tecla.
 * - Al perder el foco (onBlur) o presionar Enter: valida y sanea el valor final, aplicando
 *   el valor por defecto (fallback) si quedó vacío o inválido, y ajustando a los límites [min, max].
 *
 * Presentación (etapa 3 del rediseño, opcional: sin `unidad`, `stepper`, `mostrarRango` ni `ayuda`
 * se renderiza solo el `<input>`, como antes):
 * - Sufijo de unidad dentro del campo y ayuda con el rango visible.
 * - Aviso de recorte: estados `sin aviso` → (blur con un valor fuera de rango o vacío) `recortado`
 *   («Se ajustó a 120, el máximo.» / «Quedó vacío: se usó 15.») → (foco o nueva escritura) `sin aviso`.
 *   El aviso nunca aparece mientras se escribe, solo después de sanear.
 * - Stepper: − y + parten del valor escrito (o del fallback si está vacío), suman `step` y ajustan
 *   a [min, max] en el acto, porque es una acción confirmada y no una pulsación intermedia. Cada
 *   botón se deshabilita en su límite.
 */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step,
  fallback,
  unidad,
  stepper = false,
  mostrarRango = false,
  ayuda,
  onBlur,
  onFocus,
  onKeyDown,
  disabled,
  id,
  ...props
}: NumberInputProps) {
  const [text, setText] = useState<string>(value === "" ? "" : String(value));
  const [isFocused, setIsFocused] = useState(false);
  const [recorte, setRecorte] = useState<string | null>(null);
  const autoId = useId();
  const inputId = id ?? autoId;
  const ayudaId = `${inputId}-ayuda`;

  useEffect(() => {
    if (!isFocused) {
      setText(value === "" ? "" : String(value));
    }
  }, [value, isFocused]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    setText(raw);
    setRecorte(null);
    if (raw === "") {
      onChange("");
      return;
    }
    const parsed = Number(raw);
    if (!Number.isNaN(parsed)) {
      onChange(parsed);
    }
  }

  function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
    setIsFocused(false);
    let n: number;
    let aviso: string | null = null;
    if (text === "" || Number.isNaN(Number(text))) {
      n = fallback !== undefined ? fallback : (min !== undefined ? min : 0);
      aviso = `Quedó vacío: se usó ${n}.`;
    } else {
      n = Number(text);
      if (step === 1 || step === "1") {
        n = Math.round(n);
      }
      if (min !== undefined && n < min) { n = min; aviso = `Se ajustó a ${min}, el mínimo.`; }
      if (max !== undefined && n > max) { n = max; aviso = `Se ajustó a ${max}, el máximo.`; }
    }
    setText(String(n));
    setRecorte(aviso);
    onChange(n);
    onBlur?.(e);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      (e.target as HTMLInputElement).blur();
    }
    onKeyDown?.(e);
  }

  const paso = typeof step === "number" ? step : step && !Number.isNaN(Number(step)) ? Number(step) : 1;
  const actual = text === "" || Number.isNaN(Number(text)) ? (fallback ?? min ?? 0) : Number(text);
  function mover(delta: number) {
    let n = actual + delta;
    if (min !== undefined && n < min) n = min;
    if (max !== undefined && n > max) n = max;
    setText(String(n));
    setRecorte(null);
    onChange(n);
  }

  const input = (
    <input
      {...props}
      id={inputId}
      type="number"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={text}
      aria-describedby={[props["aria-describedby"], (mostrarRango || ayuda || recorte) ? ayudaId : null].filter(Boolean).join(" ") || undefined}
      onFocus={(e) => {
        setIsFocused(true);
        setRecorte(null);
        onFocus?.(e);
      }}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  );

  if (!unidad && !stepper && !mostrarRango && !ayuda) return input;

  const rango = mostrarRango && min !== undefined && max !== undefined ? `Entre ${min} y ${max}${unidad ? ` ${unidad}` : ""}.` : "";
  return (
    <span className="campo-numero-bloque">
      <span className={"campo-numero" + (stepper ? " campo-numero--stepper" : "") + (recorte ? " recorte" : "")}>
        {stepper && <button type="button" className="paso" aria-label={`Restar ${paso}`} disabled={disabled || (min !== undefined && actual <= min)} onClick={() => mover(-paso)}>−</button>}
        <span className={"caja" + (unidad ? " con-unidad" : "")}>
          {input}
          {unidad && <span className="sufijo" aria-hidden="true">{unidad}</span>}
        </span>
        {stepper && <button type="button" className="paso" aria-label={`Sumar ${paso}`} disabled={disabled || (max !== undefined && actual >= max)} onClick={() => mover(paso)}>+</button>}
      </span>
      {(rango || ayuda || recorte) && <span className="campo-numero-ayuda" id={ayudaId}>
        {recorte && <span className="recorte-msj" role="status">{recorte} </span>}
        {[rango, ayuda].filter(Boolean).join(" ")}
      </span>}
    </span>
  );
}
