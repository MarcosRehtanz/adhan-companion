/**
 * Datos del Diccionario (Qur’an › Diccionario y análisis de palabras del lector).
 *
 * Fuente: `public/quran/diccionario/`, generado por `scripts/prepare-diccionario.py` desde
 * `data/quran-analisis/` (morfología del Quranic Arabic Corpus; iʿrāb, traducciones y notas elaborados con
 * ayuda de IA y revisados). Son archivos estáticos instalados con la app: no hay red ni persistencia.
 *
 * Estados de carga (los mantiene quien consume; acá solo hay promesas en caché):
 * - índice: `cargando` → `listo` | `error` (Reintentar vuelve a pedirlo: un fallo no queda en caché);
 * - sura: igual, por sura y bajo demanda. Solo las suras de `SURAS_DICCIONARIO` tienen análisis.
 */

/** Suras con análisis palabra por palabra. Debe coincidir con `indice.suras` (lo comprueba `cargarIndice`). */
export const SURAS_DICCIONARIO = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);

/** [sura, aya, n, forma árabe, significado literal] */
export type Aparicion = [number, number, number, string, string];
export interface Lema {
  id: number;
  ar: string;
  raiz: string | null;
  cat: string[];
  es: string;
  sentidos: string[];
  tr: string;
  n: number;
  /** Apariciones en todo el Corán (según el Quranic Arabic Corpus). */
  nq: number;
  oc: Aparicion[];
  buscar: string;
}
export interface Raiz { sentido: string; lemas: number[] }
export interface IndiceDiccionario {
  version: number;
  suras: number[];
  tafsir: boolean;
  fuente: { morfologia: string; texto: string; analisis: string };
  lemas: Lema[];
  raices: Record<string, Raiz>;
}
export interface PalabraAnalisis {
  n: number;
  ar: string;
  tr: string;
  lit: string;
  ctx: string;
  lema: number;
  raiz: string | null;
  rs: string | null;
  cat: string;
  morf: string;
  seg: [string, string][];
  irab: [string, string];
  nota: string | null;
}
export interface Tafsir { tema: string; sunni: string; chii: string; fuentes: string[]; verificacion: string }
export interface AyaAnalisis {
  /** Para cada token del texto del lector (separado por espacios), el `n` de su palabra o null (marcas de pausa). */
  tok: (number | null)[];
  sint: string;
  w: PalabraAnalisis[];
  tafsir?: Tafsir[];
}
export interface SuraAnalisis { sura: number; ayas: Record<string, AyaAnalisis> }

/**
 * Nivel de diccionario (suras sin análisis completo), generado sin IA desde el Quranic Arabic Corpus.
 * `lemas[id]` = [forma, raíz, sentido de la raíz, categoría, significado | null, transliteración | null, en el Diccionario (1/0)].
 * Cada palabra es [id del lema, índice de su morfología en `et`, partes [forma, índice en `et`]].
 * En `tok`, -1…-4 son las palabras de la basmala antepuesta (se muestran con el análisis de 1:1).
 */
export type LemaLexico = [string, string | null, string, string, string | null, string | null, 0 | 1];
export type PalabraLexico = [number, number, [string, number][]];
export interface SuraLexico { sura: number; lemas: Record<string, LemaLexico>; et: string[]; ayas: Record<string, { tok: (number | null)[]; w: PalabraLexico[] }> }

async function pedir<T>(ruta: string): Promise<T> {
  const r = await fetch(`/quran/diccionario/${ruta}`);
  if (!r.ok) throw new Error(`No se pudo leer ${ruta} (${r.status})`);
  return r.json() as Promise<T>;
}

let indice: Promise<IndiceDiccionario> | null = null;
const suras = new Map<number, Promise<SuraAnalisis>>();

export function cargarIndice(): Promise<IndiceDiccionario> {
  if (!indice) {
    indice = pedir<IndiceDiccionario>("indice.json").then(d => {
      if (d.suras.length !== SURAS_DICCIONARIO.size || !d.suras.every(s => SURAS_DICCIONARIO.has(s))) throw new Error("El índice del diccionario no coincide con las suras declaradas.");
      return d;
    });
    indice.catch(() => { indice = null; });
  }
  return indice;
}

export function cargarSura(sura: number): Promise<SuraAnalisis> {
  if (!SURAS_DICCIONARIO.has(sura)) return Promise.reject(new Error(`La sura ${sura} todavía no tiene análisis.`));
  let p = suras.get(sura);
  if (!p) {
    p = pedir<SuraAnalisis>(`sura-${sura}.json`);
    suras.set(sura, p);
    p.catch(() => suras.delete(sura));
  }
  return p;
}

const lexicos = new Map<number, Promise<SuraLexico>>();
/** Nivel de diccionario de una sura sin análisis completo (bajo demanda; un fallo no queda en caché). */
export function cargarLexico(sura: number): Promise<SuraLexico> {
  let p = lexicos.get(sura);
  if (!p) {
    p = pedir<SuraLexico>(`lexico/${sura}.json`);
    lexicos.set(sura, p);
    p.catch(() => lexicos.delete(sura));
  }
  return p;
}

const ARABE = /[؀-ۿ]/;
/** Igual que `norm_ar` de prepare-diccionario.py: sin vocales ni tatwīl, alif unificado (la alif daga cuenta). */
export function normalizarArabe(t: string): string {
  return t.replace(/ٰ/g, "ا").normalize("NFC").replace(/[ً-ٟؐ-ؚۖ-ۭـ]/g, "")
    .replace(/[ٱأإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ء/g, "").replace(/\s+/g, "");
}
/** Igual que `norm_la`: minúsculas, sin tildes ni signos, sin ʿ/ʾ ni guiones. */
export function normalizarLatino(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[ʿʾ'’\-\s.,;:«»()]/g, "");
}

/** Lemas que coinciden con la búsqueda, de mejor a peor: palabra exacta, comienzo, contenido; a igualdad, más frecuente. */
export function buscar(lemas: Lema[], consulta: string): Lema[] {
  const q = ARABE.test(consulta) ? normalizarArabe(consulta) : normalizarLatino(consulta);
  if (!q) return lemas;
  const puntos = (l: Lema) => {
    const claves = l.buscar.split(" ");
    if (claves.includes(q)) return 0;
    if (claves.some(k => k.startsWith(q))) return 1;
    return l.buscar.includes(q) ? 2 : -1;
  };
  return lemas.map(l => [l, puntos(l)] as const).filter(([, p]) => p >= 0).sort((a, b) => a[1] - b[1] || b[0].n - a[0].n).map(([l]) => l);
}

export const FUENTE_CORPUS = "https://corpus.quran.com";
