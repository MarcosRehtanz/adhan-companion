import { useEffect } from "react";
import { Check } from "lucide-react";
import { TarjetaPref, PrefFila } from "./TarjetaPref";
export type Appearance = { theme: "light" | "dark" | "system"; accent: "teal" | "blue" | "violet" | "rose" | "amber" };
export const DEFAULT_APPEARANCE: Appearance = { theme: "light", accent: "teal" };
export const themes = { light: "Claro", dark: "Oscuro", system: "Seguir al sistema" };
/* Cada paleta: `solid` (acento en claro y relleno de controles), `bright` (acento en oscuro),
   `wash`/`darkWash` (fondo suave), `deep`/`darkDeep` (titulares grandes, --acento-profundo),
   `on`/`darkOn` (texto sobre el acento, --sobre-acento) y `sidebar`. */
export const palettes = {
  teal: { name: "Verde", solid: "#0e6f63", bright: "#4fbfae", wash: "#e3f0eb", darkWash: "#173a35", deep: "#0b4f47", darkDeep: "#cfede6", on: "#ffffff", darkOn: "#062521", sidebar: "#0f4a43" },
  blue: { name: "Azul", solid: "#245cac", bright: "#90bcff", wash: "#edf3fc", darkWash: "#21334e", deep: "#194078", darkDeep: "#ceddf3", on: "#ffffff", darkOn: "#071427", sidebar: "#203c65" },
  violet: { name: "Violeta", solid: "#7043a5", bright: "#ccb0ff", wash: "#f3edfa", darkWash: "#362b48", deep: "#4e2f73", darkDeep: "#dbcef3", on: "#ffffff", darkOn: "#120727", sidebar: "#493263" },
  rose: { name: "Rosa", solid: "#a53660", bright: "#ffa5c4", wash: "#fceef3", darkWash: "#492c38", deep: "#6e2140", darkDeep: "#ffd9e6", on: "#ffffff", darkOn: "#3d0f22", sidebar: "#622a42" },
  amber: { name: "Ámbar", solid: "#805600", bright: "#f1cb75", wash: "#fbf3df", darkWash: "#403823", deep: "#5a3c00", darkDeep: "#f3e8ce", on: "#ffffff", darkOn: "#271d07", sidebar: "#53401b" },
};
export function useAppearance(appearance: Appearance) {
  const { theme, accent } = appearance;
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && media.matches);
      const p = palettes[accent];
      const root = document.documentElement;
      root.dataset.theme = dark ? "dark" : "light";
      root.style.colorScheme = dark ? "dark" : "light";
      for (const [key, value] of Object.entries({ "--acento": dark ? p.bright : p.solid, "--acento-solido": p.solid, "--acento-claro": dark ? p.darkWash : p.wash, "--acento-profundo": dark ? p.darkDeep : p.deep, "--sobre-acento": dark ? p.darkOn : p.on, "--sidebar": p.sidebar })) root.style.setProperty(key, value);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme, accent]);
}
/**
 * Apariencia (preferencia con borrador, bloque «apariencia»). Estados: lectura (tema y acento confirmados)
 * → editando (vista previa en toda la ventana; Cancelar restaura la confirmada) → guardando → guardado | error.
 * La tarjeta, la barra Cancelar/Guardar y el bloqueo los presenta `TarjetaPref`.
 */
export function AppearanceSettings({ value, onChange }: { value: Appearance; onChange: (value: Appearance) => void }) {
  return <TarjetaPref bloque="apariencia" titulo="Tema y acento"
    lectura={<dl className="prefs"><PrefFila rotulo="Tema">{themes[value.theme]}</PrefFila><PrefFila rotulo="Acento"><span className="appearance-summary"><span className="color-swatch" style={{ background: palettes[value.accent].solid }} />{palettes[value.accent].name}</span></PrefFila></dl>}
    edicion={<div className="editor-pref">
      <fieldset className="grupo-chips"><legend>Tema</legend><div className="chips">{(Object.keys(themes) as Appearance["theme"][]).map(key => <button key={key} type="button" className="chip" aria-pressed={value.theme === key} onClick={() => onChange({ ...value, theme: key })}>{value.theme === key && <Check size={16} aria-hidden="true" />}{themes[key]}</button>)}</div></fieldset>
      <fieldset className="appearance-colors"><legend>Color de acento</legend>{Object.entries(palettes).map(([key, p]) => <button key={key} type="button" aria-pressed={value.accent === key} onClick={() => onChange({ ...value, accent: key as Appearance["accent"] })}><span className="color-swatch" style={{ background: p.solid }} />{p.name}{value.accent === key && <Check size={12} className="icono-check" />}</button>)}</fieldset>
      <p className="ayuda-campo">La ventana muestra la vista previa. Cancelar vuelve a la apariencia guardada.</p>
      {(value.theme !== DEFAULT_APPEARANCE.theme || value.accent !== DEFAULT_APPEARANCE.accent) && <button type="button" className="boton boton--texto" onClick={() => onChange(DEFAULT_APPEARANCE)}>Restablecer predeterminados</button>}
    </div>}
  />;
}
