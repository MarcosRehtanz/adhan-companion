import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { listen as listenEvent } from "@tauri-apps/api/event";
import { Bookmark, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Info, LoaderCircle, MapPin, Maximize, Pause, Play, SlidersHorizontal, Star, Volume2, X } from "lucide-react";
import { arabicDigits, loadQuran, positionLabel, SURAS, type Corpus, type Position, type ReaderAction, type ReaderState, type Verse } from "../lib/quran";
import { findArabicWordForToken, loadArabicProgress, playArabicAudio, saveArabicProgress } from "../lib/arabic";
import { cargarLexico, cargarSura, SURAS_DICCIONARIO, type AyaAnalisis, type SuraAnalisis, type SuraLexico } from "../lib/diccionario";
import { FichaLexica, FichaPalabra } from "./Diccionario";
import { MiniPlayer, RecitationOptions, useQuranAudio, type ListenEditor } from "./QuranAudio";
import { sessionView } from "../lib/quran-audio-state";
import "../styles/quran-arabe.css";
import "../styles/diccionario.css";

type Preferences = Pick<ReaderState, "arabic_size" | "translation_size" | "show_translation">;
type Panel = "indice" | "marcadores" | "fuentes";
type Listening = "playing" | "paused" | null;
type Status = { text: string; error?: boolean };
const MAX_BOOKMARKS = 1000;
const END_OF_AYA = "۝";
const PANEL_TITLES: Record<Panel, string> = { indice: "Suras", marcadores: "Marcadores", fuentes: "Fuentes, versiones y condiciones de uso" };
// Los mismos valores que `ReaderState::default` del core.
const DEFAULT_PREFERENCES: Preferences = { arabic_size: 30, translation_size: 16, show_translation: true };
const samePreferences = (a: Preferences, b: Preferences) => a.arabic_size === b.arabic_size && a.translation_size === b.translation_size && a.show_translation === b.show_translation;
// Acciones de escucha tras las que la vista vuelve a acompañar a la aleya que suena.
const FOLLOW_ACTIONS = new Set(["play", "resume", "previous", "next", "retake", "retry"]);
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

const same = (a: Position | null | undefined, b: Position | null | undefined) => !!a && !!b && a.sura === b.sura && a.aya === b.aya;
const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ'’\-\s]/g, "");
const scrollArea = () => document.getElementById("main-content");

/** El único ornamento del lector: filetes con una estrella de ocho puntas. */
function Ornament() {
  return <div className="quran-filete" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2.5l2.6 3.2 4.1-.4-.4 4.1 3.2 2.6-3.2 2.6.4 4.1-4.1-.4L12 21.5l-2.6-3.2-4.1.4.4-4.1L2.5 12l3.2-2.6-.4-4.1 4.1.4z" /></svg></div>;
}
/** Marca de fin de aleya (۝ + número arábigo). Es presentación: el texto del corpus no cambia. */
function EndOfAya({ n }: { n: number }) {
  return <>{" "}<span className="quran-fin">{END_OF_AYA + arabicDigits(n)}</span></>;
}
function AyaState({ marked, point, listening }: { marked: boolean; point: boolean; listening: Listening }) {
  if (!marked && !point && !listening) return null;
  return <div className="quran-aleya-estado">
    {listening && <span><Volume2 size={13} />{listening === "playing" ? "Recitando" : "Recitación en pausa"}</span>}
    {point && <span><MapPin size={13} />Punto de lectura</span>}
    {marked && <span className="marcada"><Bookmark size={13} fill="currentColor" />Marcada</span>}
  </div>;
}

/**
 * Palabras tocables de la aleya seleccionada. `hit` decide por token (índice del split por espacios): «analisis» si
 * la sura tiene análisis palabra por palabra y el token es una palabra; «glosario» si coincide con el glosario de
 * Árabe coránico; null si no se puede tocar (marcas de pausa, o sin datos).
 */
interface TokenWords { hit: (aya: number, idx: number, tok: string) => "analisis" | "glosario" | null; onWord: (aya: number, idx: number, tok: string) => void }
/**
 * Texto árabe de una aleya. Con `words`, las palabras tocables quedan subrayadas: en las suras con análisis, todas
 * las palabras de todas las aleyas (un toque elige la aleya y abre la palabra); en las demás, las del glosario en la
 * aleya seleccionada. `selected` es el token abierto en la capa.
 */
function ArabicText({ text, aya, words, selected = null }: { text: string; aya: number; words?: TokenWords; selected?: number | null }) {
  if (!words) return <>{text}</>;
  return <>{text.split(/\s+/).map((tok, idx) => {
    const kind = words.hit(aya, idx, tok);
    const pick = (e: { stopPropagation(): void }) => { e.stopPropagation(); words.onWord(aya, idx, tok); };
    return <Fragment key={idx}>{idx > 0 ? " " : ""}{kind ? <span className={"quran-word-hit" + (kind === "analisis" ? " analisis" : "") + (selected === idx ? " elegida" : "")} role="button" tabIndex={0}
      aria-label={`${tok}: ${kind === "analisis" ? "ver el análisis" : "ver en el glosario"}`} onClick={pick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(e); } }}>{tok}</span> : tok}</Fragment>;
  })}</>;
}

interface AyaProps { verse: Verse; current: boolean; marked: boolean; point: boolean; listening: Listening; pending: boolean; actions: ReactNode; onSelect: (aya: number) => void; words?: TokenWords; selectedWord?: number | null }
// Memo: al cambiar la selección solo se vuelven a dibujar la aleya anterior y la nueva.
const AyaBlock = memo(function AyaBlock({ verse, current, marked, point, listening, pending, actions, onSelect, words, selectedWord }: AyaProps) {
  return <li id={`aleya-${verse.aya}`} data-aya={verse.aya} tabIndex={current ? 0 : -1} aria-current={current ? "true" : undefined}
    className={"quran-aleya" + (current ? " actual" : "") + (listening ? " escuchando" : "") + (pending ? " pendiente" : "")} onClick={() => onSelect(verse.aya)}>
    <div className="quran-aleya-cabecera"><span className="quran-aleya-ref">{verse.sura}:{verse.aya}</span><AyaState marked={marked} point={point} listening={listening} /></div>
    <p className="quran-ar" dir="rtl" lang="ar">
      <ArabicText text={verse.arabic} aya={verse.aya} words={words} selected={selectedWord} />
      <EndOfAya n={verse.aya} />
    </p>
    <p className="quran-es" dir="ltr" lang="es">{verse.translation}</p>
    {actions}
  </li>;
});
const AyaInline = memo(function AyaInline({ verse, current, marked, point, listening, pending, onSelect, words, selectedWord }: Omit<AyaProps, "actions">) {
  return <span id={`aleya-${verse.aya}`} data-aya={verse.aya} tabIndex={current ? 0 : -1} aria-current={current ? "true" : undefined}
    className={"quran-aya" + (current ? " actual" : "") + (marked ? " marcada" : "") + (point ? " punto" : "") + (listening ? " escuchando" : "") + (pending ? " pendiente" : "")}
    onClick={() => onSelect(verse.aya)}><ArabicText text={verse.arabic} aya={verse.aya} words={words} selected={selectedWord} /><EndOfAya n={verse.aya} /></span>;
});

// La muestra son dos aleyas cortas y completas (112:2 y 112:3), para no cortar el texto.
interface ReadingPanelProps { value: Preferences; sample: Verse[]; anchor: HTMLElement | null; status: Status | null; onChange: (p: Preferences, now: boolean) => void; onClose: (restoreFocus: boolean) => void }
/**
 * Panel «Lectura»: idioma y tamaño del texto. Cada cambio se ve y se guarda al momento, sin borrador:
 * lo que importa es ver el efecto y se deshace con otro toque. Globo junto al botón en escritorio,
 * hoja inferior en el celular; no oscurece el texto.
 */
function ReadingPanel({ value, sample, anchor, status, onChange, onClose }: ReadingPanelProps) {
  const root = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [place, setPlace] = useState<CSSProperties>({});
  useLayoutEffect(() => {
    const locate = () => {
      if (!anchor || anchor.closest(".mobile")) { setPlace({}); return; }
      const r = anchor.getBoundingClientRect();
      const right = Math.max(12, Math.round(window.innerWidth - r.right - 6));
      setPlace({ top: Math.round(r.bottom + 8), right, "--flecha": `${Math.round(window.innerWidth - right - r.left - r.width / 2 - 6)}px` } as CSSProperties);
    };
    locate();
    window.addEventListener("resize", locate);
    return () => window.removeEventListener("resize", locate);
  }, [anchor]);
  // Se cierra con Esc o tocando afuera (el botón que lo abre lo alterna).
  useEffect(() => {
    root.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); close.current(true); } };
    const onPointer = (event: PointerEvent) => { const target = event.target as Node; if (!root.current?.contains(target) && !anchor?.contains(target)) close.current(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [anchor]);

  const arabicOnly = !value.show_translation;
  return <section ref={root} className="quran-lectura" style={place} role="dialog" aria-labelledby="quran-lectura-titulo">
    <header className="quran-lectura-cabecera">
      <h2 id="quran-lectura-titulo">Lectura</h2>
      <span className={"quran-lectura-estado" + (status?.error ? " error" : "")} role="status">{status?.text ?? ""}</span>
      <button className="link-button" disabled={samePreferences(value, DEFAULT_PREFERENCES)} onClick={() => onChange(DEFAULT_PREFERENCES, true)}>Restablecer</button>
      <button className="quran-icon" aria-label="Cerrar" onClick={() => onClose(true)}><X size={18} /></button>
    </header>
    <div className="quran-lectura-grupo">
      <h3 id="quran-lectura-idioma">Idioma</h3>
      <div className="quran-modos" role="radiogroup" aria-labelledby="quran-lectura-idioma">
        <label className={"quran-modo" + (arabicOnly ? "" : " elegido")}>
          <span className="quran-modo-muestra" aria-hidden="true"><span className="ar" lang="ar" dir="rtl">{sample[0].arabic}</span><span className="es">{sample[0].translation}</span></span>
          <span className="quran-modo-nombre"><input type="radio" name="quran-lectura-modo" checked={value.show_translation} onChange={() => onChange({ ...value, show_translation: true }, true)} />Árabe y español</span>
        </label>
        <label className={"quran-modo" + (arabicOnly ? " elegido" : "")}>
          <span className="quran-modo-muestra corrido" aria-hidden="true">{sample.map(v => <span key={v.aya} className="ar" lang="ar" dir="rtl">{v.arabic}<EndOfAya n={v.aya} /></span>)}</span>
          <span className="quran-modo-nombre"><input type="radio" name="quran-lectura-modo" checked={arabicOnly} onChange={() => onChange({ ...value, show_translation: false }, true)} />Solo árabe</span>
        </label>
      </div>
    </div>
    <div className="quran-lectura-grupo">
      <h3>Tamaño</h3>
      <label className="quran-tam"><span>Árabe</span><span className="chica ar" aria-hidden="true">ع</span>
        <input type="range" min="22" max="48" value={value.arabic_size} aria-label="Tamaño del árabe" onChange={e => onChange({ ...value, arabic_size: Number(e.target.value) }, false)} />
        <span className="grande ar" aria-hidden="true">ع</span><output>{value.arabic_size}</output></label>
      <label className={"quran-tam" + (arabicOnly ? " inactiva" : "")}><span>Español</span><span className="chica" aria-hidden="true">A</span>
        <input type="range" min="12" max="24" value={value.translation_size} disabled={arabicOnly} aria-label="Tamaño del español" onChange={e => onChange({ ...value, translation_size: Number(e.target.value) }, false)} />
        <span className="grande" aria-hidden="true">A</span><output>{value.translation_size}</output></label>
      {arabicOnly && <p className="quran-lectura-nota">En «Solo árabe» no se muestra la traducción. Al tocar una aleya, sus acciones aparecen al pie.</p>}
    </div>
  </section>;
}

export default function QuranReader({ audioAvailable = false, initialPosition = null, onOpenDictionary }: { audioAvailable?: boolean; initialPosition?: { sura: number; aya: number; n: number } | null; onOpenDictionary?: (lema: number) => void }) {
  const [corpus, setCorpus] = useState<Corpus | null>(null);
  const [state, setState] = useState<ReaderState | null>(null);
  const [position, setPosition] = useState<Position>({ sura: 1, aya: 1 });
  /**
   * Palabra tocada en la aleya seleccionada (índice de token). La capa muestra su análisis si la sura lo tiene y ya
   * cargó; si no, su ficha del glosario. Cambiar de aleya o de sura la cierra.
   */
  const [word, setWord] = useState<{ sura: number; aya: number; idx: number; token: string } | null>(null);
  /**
   * Palabras de la sura en pantalla, en dos niveles: análisis completo (`SURAS_DICCIONARIO`) o nivel de diccionario
   * (`lexico/<n>.json`, el resto); más el análisis de 1:1 para la basmala antepuesta. `cargando` → `listo` | `error`.
   * Mientras carga o si falló, las palabras del glosario siguen tocables en la aleya elegida; el error se informa una
   * vez y se reintenta al tocar otra aleya. Una respuesta de otra sura se descarta.
   */
  const [analysis, setAnalysis] = useState<{ sura: number; estado: "cargando" | "listo" | "error"; ayas?: SuraAnalisis["ayas"]; lex?: SuraLexico; basmala?: AyaAnalisis } | null>(null);
  const [analysisAttempt, setAnalysisAttempt] = useState(0);
  const analysisFailed = useRef(false);
  const [savedArabicIds, setSavedArabicIds] = useState<string[]>(() => loadArabicProgress().savedIds);
  const audio = useQuranAudio(audioAvailable, position.sura);
  const [error, setError] = useState("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  // Preferencias que se están ajustando en el panel «Lectura» y todavía no confirmó el core.
  const [live, setLive] = useState<Preferences | null>(null);
  const [reading, setReading] = useState(false);
  const [readingStatus, setReadingStatus] = useState<Status | null>(null);
  const readingButton = useRef<HTMLButtonElement>(null);
  const pendingPreferences = useRef<{ value: Preferences; timer: number } | null>(null);
  const preferencesQueue = useRef(Promise.resolve());
  const [panel, setPanel] = useState<Panel | null>(null);
  const [filter, setFilter] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const [visible, setVisible] = useState(1);
  const [topbarSlot, setTopbarSlot] = useState<HTMLElement | null>(null);
  const [bottomSlot, setBottomSlot] = useState<HTMLElement | null>(null);
  /**
   * Capa inferior del lector: una sola barra con estados, nunca dos a la vez en el borde inferior.
   * - base: `recitación` (minirreproductor) si el core informa una sesión o un error de escucha; si no, `nada`;
   * - `aleya` (solo árabe): la abre tocar una aleya (`barOpen`); ✕, Esc o navegar a otra sura vuelven a la base.
   *   Seguir la recitación mueve la selección pero no abre la barra;
   * - `palabra`: tocar un término del glosario en la aleya seleccionada; ✕ o Esc vuelven a `aleya`.
   * Con traducción, las acciones de la aleya van dentro de su bloque y la capa solo muestra la palabra o la recitación.
   */
  const [barOpen, setBarOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuRoot = useRef<HTMLDivElement>(null);
  // Opciones de recitación: botón que las abrió (ancla del globo) y borrador del editor «Escucha», que sobrevive al cierre.
  const [optionsAnchor, setOptionsAnchor] = useState<HTMLElement | null>(null);
  const [listenEditor, setListenEditor] = useState<ListenEditor | null>(null);
  const miniOptionsButton = useRef<HTMLButtonElement>(null);
  // Pronunciación de la palabra del glosario: idle → loading → idle | error (con Reintentar en la misma ficha).
  const [wordAudio, setWordAudio] = useState<"idle" | "loading" | "error">("idle");
  // ¿El punto de lectura guardado está en pantalla? Decide la pastilla «Ir al punto». Empieza en true para no parpadear.
  const [pointVisible, setPointVisible] = useState(true);
  const lastRef = useRef<Position | null>(null);
  const suraRef = useRef(1);
  const saving = useRef(false);
  // Desplazamiento pendiente: solo la navegación y los cambios de tamaño o modo mueven la vista.
  const scrollTarget = useRef<{ aya: number; top: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const focusButton = useRef<HTMLButtonElement>(null);
  const exitFocusButton = useRef<HTMLButtonElement>(null);
  // Seguimiento de la recitación: empieza con una acción de escucha y se suspende al desplazarse a mano o navegar.
  const [follow, setFollow] = useState(false);
  const followed = useRef<number | null>(null);
  const recitedRef = useRef<number | null>(null);
  const recitedPos = audio.state?.position && ["playing", "loading"].includes(audio.state.phase) ? audio.state.position : null;
  // Solo se sigue dentro de la sura en pantalla: la recitación no cambia de sura la vista.
  const recitedAya = recitedPos?.sura === position.sura ? recitedPos.aya : null;
  /**
   * Cambio de recitación pendiente de confirmar. Con una escucha en curso (sonando, cargando o en pausa), escuchar otra
   * aleya la reemplaza: un toque solo pide confirmación y la escucha sigue. Se descarta sola a los 8 s, al elegir otra
   * aleya o cuando la escucha termina; «Cambiar» la confirma y el core decide (si falla, el error aparece en el reproductor).
   */
  const [switchTo, setSwitchTo] = useState<Position | null>(null);
  const sessionPos = audio.state?.position && ["playing", "loading", "paused"].includes(audio.state.phase) ? audio.state.position : null;
  useEffect(() => {
    if (!switchTo) return;
    if (!sessionPos || !same(switchTo, position)) { setSwitchTo(null); return; }
    const timer = window.setTimeout(() => setSwitchTo(null), 8000);
    return () => window.clearTimeout(timer);
  }, [switchTo, position, !!sessionPos]);

  useEffect(() => { setTopbarSlot(document.getElementById("quran-topbar-slot")); setBottomSlot(document.getElementById("quran-player-slot")); }, []);
  useEffect(() => {
    let active = true;
    setError("");
    Promise.all([loadQuran(), invoke<ReaderState>("get_quran_reader")]).then(([text, saved]) => {
      if (!active) return;
      const start = initialPosition ? { sura: initialPosition.sura, aya: initialPosition.aya } : (saved.last ?? { sura: 1, aya: 1 });
      scrollTarget.current = { aya: start.aya, top: start.aya === 1 };
      setCorpus(text); setState(saved); setPosition(start);
    }).catch(e => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [attempt]);

  /**
   * Sincronización con Google mientras el lector está abierto: el core emite `sync_aplicado` cuando adoptó
   * marcadores, punto de lectura o preferencias de otro equipo. Estados:
   * - sin guardado en curso → se vuelve a consultar `get_quran_reader` y se reemplaza el estado confirmado;
   *   la aleya en pantalla no se mueve (solo cambian las marcas y el punto de lectura que se ven);
   * - guardado en curso (`saving`) → la relectura queda pendiente y se hace al terminar ese guardado, para no
   *   pisar con una respuesta vieja lo que el core está por confirmar;
   * - la consulta falla → se conserva la vista anterior (sigue siendo lo último confirmado) y se avisa.
   * Una respuesta que llega con un guardado ya iniciado se descarta: la relectura posterior la reemplaza.
   * Las preferencias que se están ajustando en «Lectura» (`live`) siguen mandando en la vista hasta confirmarse.
   */
  const syncPending = useRef(false);
  const mounted = useRef(true);
  const reloadFromSync = useCallback(() => {
    if (saving.current) { syncPending.current = true; return; }
    syncPending.current = false;
    invoke<ReaderState>("get_quran_reader").then(saved => {
      if (!mounted.current) return;
      if (saving.current) { syncPending.current = true; return; }
      // Antes de la carga inicial no hay vista que actualizar: esa carga ya trae lo sincronizado.
      setState(prev => prev ? saved : prev);
    }).catch(e => { if (mounted.current) setMessage({ text: `No se pudieron leer los cambios sincronizados: ${e}`, error: true }); });
  }, []);
  useEffect(() => {
    mounted.current = true;
    const un = listenEvent("sync_aplicado", () => reloadFromSync());
    return () => { mounted.current = false; void un.then(f => f()).catch(() => {}); };
  }, [reloadFromSync]);

  useEffect(() => {
    if (initialPosition && corpus) {
      scrollTarget.current = { aya: initialPosition.aya, top: initialPosition.aya === 1 };
      setPosition({ sura: initialPosition.sura, aya: initialPosition.aya });
    }
  }, [initialPosition, corpus]);

  // Tocar una palabra de otra aleya elige esa aleya y la palabra a la vez: solo se cierra si la palabra es de otra.
  useEffect(() => { setWord(w => w && w.sura === position.sura && w.aya === position.aya ? w : null); }, [position.sura, position.aya]);
  useEffect(() => {
    const s = position.sura;
    let live = true;
    setAnalysis(a => a && a.sura === s && a.estado === "listo" ? a : { sura: s, estado: "cargando" });
    const completo = SURAS_DICCIONARIO.has(s);
    Promise.all([completo ? cargarSura(s) : null, completo ? null : cargarLexico(s), s === 1 || s === 9 ? null : cargarSura(1)]).then(([d, lex, uno]) => {
      if (!live) return;
      analysisFailed.current = false;
      setAnalysis({ sura: s, estado: "listo", ayas: d?.ayas, lex: lex ?? undefined, basmala: uno?.ayas["1"] });
    })
      .catch(e => { if (!live) return; analysisFailed.current = true; setAnalysis({ sura: s, estado: "error" }); setMessage({ text: `No se pudo cargar el análisis de las palabras (${e}). Tocá otra aleya para reintentar.`, error: true }); });
    return () => { live = false; };
  }, [position.sura, analysisAttempt]);
  useEffect(() => { setBarOpen(false); }, [position.sura]);
  useEffect(() => { setWordAudio("idle"); }, [word]);
  // La palabra abierta queda a la vista por encima de la capa (que ocupa el pie): si la tapa o está fuera, se desplaza.
  useEffect(() => {
    if (!word) return;
    const frame = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(".quran-word-hit.elegida"), area = scrollArea();
      if (!el || !area) return;
      const r = el.getBoundingClientRect(), a = area.getBoundingClientRect();
      const capa = document.querySelector<HTMLElement>(".quran-capa");
      const limit = capa ? Math.min(a.bottom, capa.getBoundingClientRect().top) : a.bottom;
      if (r.top < a.top + 8 || r.bottom > limit - 8) area.scrollBy({ top: r.top - a.top - Math.max(48, (limit - a.top) / 3), behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [word]);
  async function speakWord(text: string) {
    setWordAudio("loading");
    const ok = await playArabicAudio(text).catch(() => false);
    if (mounted.current) setWordAudio(ok ? "idle" : "error");
  }

  function toggleGlossarySave(wordId: string) {
    const prev = loadArabicProgress();
    const exists = prev.savedIds.includes(wordId);
    const nextIds = exists ? prev.savedIds.filter(id => id !== wordId) : [...prev.savedIds, wordId];
    // Solo se muestra «Guardada» si quedó persistida; si no, se avisa y la ficha conserva el estado anterior.
    if (!saveArabicProgress({ ...prev, savedIds: nextIds })) { setMessage({ text: "No se pudo guardar la palabra en tus tarjetas.", error: true }); return; }
    setSavedArabicIds(nextIds);
  }

  const preferences = live ?? state;
  // Aleya a la vista según el desplazamiento: solo informa, no guarda el punto de lectura.
  const measure = useCallback(() => {
    const area = scrollArea(), root = reader.current;
    if (!area || !root) return;
    const items = root.querySelectorAll<HTMLElement>("[data-aya]");
    if (!items.length) return;
    // Línea de lectura algo por debajo del borde: la aleya anterior que apenas asoma no cuenta.
    const top = area.getBoundingClientRect().top + Math.min(96, area.clientHeight / 4);
    let found = Number(items[items.length - 1].dataset.aya);
    for (const item of items) if (item.getBoundingClientRect().bottom > top) { found = Number(item.dataset.aya); break; }
    if (area.scrollTop + area.clientHeight >= area.scrollHeight - 4) found = Number(items[items.length - 1].dataset.aya);
    setVisible(found);
    const last = lastRef.current, box = area.getBoundingClientRect();
    const point = last && last.sura === suraRef.current ? document.getElementById(`aleya-${last.aya}`)?.getBoundingClientRect() : null;
    setPointVisible(!last || (!!point && point.bottom > box.top && point.top < box.bottom));
  }, []);
  useEffect(() => {
    const area = scrollArea();
    if (!area) return;
    let frame = 0;
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    area.addEventListener("scroll", onScroll, { passive: true });
    return () => { area.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, [measure]);
  // Los tamaños y el modo cambian la altura de todo el texto: mantener a la vista la aleya elegida (o la que suena, si se la sigue).
  useEffect(() => {
    if (corpus && state && !scrollTarget.current) scrollTarget.current = { aya: follow && recitedAya ? recitedAya : position.aya, top: false };
  }, [preferences?.arabic_size, preferences?.translation_size, preferences?.show_translation]);
  useEffect(() => {
    const target = scrollTarget.current;
    if (!corpus || !state || !target) return;
    let active = true, frame = 0;
    const run = () => {
      const area = scrollArea();
      if (target.top && area) area.scrollTop = 0;
      else document.getElementById(`aleya-${target.aya}`)?.scrollIntoView({ block: preferences?.show_translation ? "start" : "center" });
      measure();
    };
    run();
    // La fuente árabe puede cambiar la altura de todas las aleyas: volver a encuadrar al cargarla.
    void document.fonts.ready.then(() => { if (active) frame = requestAnimationFrame(() => { run(); if (scrollTarget.current === target) scrollTarget.current = null; }); });
    return () => { active = false; cancelAnimationFrame(frame); };
  }, [corpus, state, position, preferences?.arabic_size, preferences?.translation_size, preferences?.show_translation, measure]);

  // La vista acompaña a la aleya que suena: al inicio del bloque con traducción, centrada en el texto de corrido.
  useEffect(() => {
    recitedRef.current = recitedAya;
    if (!follow || !recitedAya || followed.current === recitedAya) return;
    // Primero pasa a ser la seleccionada (con traducción, sus acciones van en su bloque; en solo árabe no abre la barra); se encuadra ya dibujada.
    if (position.aya !== recitedAya) { setPosition(p => p.aya === recitedAya ? p : { sura: p.sura, aya: recitedAya }); return; }
    followed.current = recitedAya;
    const el = document.getElementById(`aleya-${recitedAya}`);
    el?.scrollIntoView({ block: el.tagName === "LI" ? "start" : "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [follow, recitedAya, position.aya]);
  // Desplazarse a mano (rueda, toque, barra de desplazamiento o teclado) deja de seguir la recitación.
  useEffect(() => {
    const area = scrollArea();
    if (!area) return;
    // Usar la barra de acciones del pie o el panel «Lectura» no desplaza el texto: no cuenta.
    const manual = (event: Event) => { if (!(event.target as Element).closest("dialog, .quran-capa, .quran-lectura, .quran-opciones, .quran-menu")) setFollow(false); };
    const onPointer = (event: PointerEvent) => { if (event.target === area) setFollow(false); };
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as Element;
      if (!SCROLL_KEYS.has(event.key) || (target !== document.body && !area.contains(target))) return;
      if (target.closest(event.key === " " ? "input, textarea, select, dialog, button, a, summary" : "input, textarea, select, dialog")) return;
      setFollow(false);
    };
    area.addEventListener("wheel", manual, { passive: true });
    area.addEventListener("touchmove", manual, { passive: true });
    area.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      area.removeEventListener("wheel", manual); area.removeEventListener("touchmove", manual);
      area.removeEventListener("pointerdown", onPointer); window.removeEventListener("keydown", onKey);
    };
  }, []);
  function followRecitation() { followed.current = null; setFollow(true); }
  /** Comandos de escucha del lector y del reproductor; escuchar, reanudar o cambiar de aleya vuelve a seguir la recitación. */
  const listen = useCallback(async (action: string, p?: Position, volume?: number) => {
    const ok = await audio.command(action, p, volume);
    if (ok && FOLLOW_ACTIONS.has(action)) followRecitation();
    return ok;
  }, [audio.command]);

  // Modo enfoque: oculta la navegación de la app y el reproductor mientras dure.
  useEffect(() => {
    if (!focusMode) return;
    const root = document.documentElement;
    root.classList.add("quran-enfoque");
    exitFocusButton.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape" && !dialog.current?.open) exitFocus(); };
    window.addEventListener("keydown", onKey);
    return () => { root.classList.remove("quran-enfoque"); window.removeEventListener("keydown", onKey); };
  }, [focusMode]);
  function exitFocus() { setFocusMode(false); requestAnimationFrame(() => (focusButton.current?.offsetParent ? focusButton.current : menuButton.current)?.focus()); }

  // Menú ⋯ de la barra superior: se cierra con Esc, tocando afuera o al elegir una opción.
  useEffect(() => {
    if (!menuOpen) return;
    menuRoot.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setMenuOpen(false); menuButton.current?.focus(); } };
    const onPointer = (event: PointerEvent) => { const target = event.target as Node; if (!menuRoot.current?.contains(target) && !menuButton.current?.contains(target)) setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [menuOpen]);
  function menuAction(run: () => void) { setMenuOpen(false); run(); }
  function openOptions(anchor: HTMLElement | null) { closeReading(); setMenuOpen(false); setOptionsAnchor(anchor); }
  function closeOptions(restoreFocus: boolean) {
    const anchor = optionsAnchor;
    setOptionsAnchor(null);
    if (restoreFocus) (anchor?.isConnected ? anchor : menuButton.current)?.focus();
  }
  // Esc en la capa inferior: la palabra vuelve a la aleya y la aleya, al estado base. Los paneles abiertos tienen prioridad.
  useEffect(() => {
    if (!word && !barOpen) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || reading || menuOpen || optionsAnchor || panel || focusMode) return;
      if (word) setWord(null); else setBarOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [word, barOpen, reading, menuOpen, optionsAnchor, panel, focusMode]);

  useEffect(() => {
    if (!message || message.error) return;
    const timer = window.setTimeout(() => setMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    if (!readingStatus || readingStatus.error) return;
    const timer = window.setTimeout(() => setReadingStatus(null), 2500);
    return () => window.clearTimeout(timer);
  }, [readingStatus]);

  // Paneles (índice, marcadores, fuentes) en un único dialog modal.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (panel && !d.open) d.showModal();
    if (!panel && d.open) d.close();
    if (panel === "indice") {
      const current = d.querySelector<HTMLElement>('[aria-current="true"]');
      current?.focus({ preventScroll: true });
      current?.scrollIntoView({ block: "center" });
    }
  }, [panel]);
  function openPanel(next: Panel) { closeReading(); setMenuOpen(false); setOptionsAnchor(null); setFilter(""); setPanel(next); }
  function onPanelClosed() { setPanel(null); }

  async function update(action: ReaderAction): Promise<boolean> {
    if (saving.current) return false;
    saving.current = true; setBusy(true); setMessage(null);
    try {
      const saved = await invoke<ReaderState>("update_quran_reader", { action });
      setState(saved);
      setMessage({ text: action.kind === "bookmark" ? "Marcadores actualizados." : "Punto de lectura guardado." });
      return true;
    } catch (e) { setMessage({ text: `No se pudo guardar: ${e}`, error: true }); return false; }
    finally { saving.current = false; setBusy(false); if (syncPending.current) reloadFromSync(); }
  }

  /** Guarda las preferencias en orden. Si falla, la vista vuelve a lo que confirmó el core. */
  function savePreferences(p: Preferences) {
    preferencesQueue.current = preferencesQueue.current.then(async () => {
      try {
        setState(await invoke<ReaderState>("update_quran_reader", { action: { kind: "preferences", ...p } }));
        // Si se siguió ajustando mientras tanto, la vista conserva el valor más nuevo.
        setLive(current => current && samePreferences(current, p) ? null : current);
        setReadingStatus({ text: "Guardado" });
      } catch (e) { setLive(null); setReadingStatus({ text: `No se pudo guardar: ${e}`, error: true }); }
    });
  }
  function flushPreferences() {
    const pending = pendingPreferences.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingPreferences.current = null;
    savePreferences(pending.value);
  }
  /** Los cambios se ven al instante; los deslizadores se guardan al dejar de moverlos. */
  function changePreferences(p: Preferences, now: boolean) {
    setLive(p);
    if (pendingPreferences.current) window.clearTimeout(pendingPreferences.current.timer);
    pendingPreferences.current = null;
    if (now) savePreferences(p);
    else pendingPreferences.current = { value: p, timer: window.setTimeout(flushPreferences, 400) };
  }
  function openReading() { setReadingStatus(null); setReading(true); }
  function closeReading(restoreFocus = false) { flushPreferences(); setReading(false); if (restoreFocus) readingButton.current?.focus(); }
  // Lo que quede pendiente al salir del lector se guarda igual.
  useEffect(() => () => flushPreferences(), []);
  /** Guarda el punto de lectura y lo muestra cuando el core lo confirma. */
  function go(p: Position, scroll = true) {
    if (saving.current) return;
    void update({ kind: "position", ...p }).then(ok => {
      if (!ok) return;
      // Navegar es explícito: la vista deja de seguir la recitación hasta pedirlo otra vez.
      if (scroll) { scrollTarget.current = { aya: p.aya, top: p.aya === 1 }; setFollow(false); setBarOpen(false); }
      setPosition({ ...p });
    });
  }
  /**
   * Selecciona una aleya para sus acciones y, en solo árabe, abre su barra al pie. No guarda nada; elegir otra que la
   * que suena deja de seguir la recitación.
   */
  const select = useCallback((aya: number) => {
    if (aya !== recitedRef.current) setFollow(false);
    if (analysisFailed.current) { analysisFailed.current = false; setAnalysisAttempt(n => n + 1); }
    setBarOpen(true);
    setPosition(p => p.aya === aya ? p : { sura: p.sura, aya });
  }, []);
  /** Encuadra la aleya del reproductor sin guardar; si es la que suena, la vista vuelve a seguirla. */
  function locate(p: Position) { scrollTarget.current = { aya: p.aya, top: false }; followed.current = p.aya; setFollow(true); setPosition({ ...p }); }
  function onKeyNavigate(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLElement;
    if (!target.dataset.aya) return;
    const count = SURAS[position.sura - 1].count;
    const next = event.key === "ArrowDown" ? position.aya + 1 : event.key === "ArrowUp" ? position.aya - 1 : event.key === "Home" ? 1 : event.key === "End" ? count : 0;
    if (next < 1 || next > count) return;
    event.preventDefault();
    select(next);
    requestAnimationFrame(() => { const el = document.getElementById(`aleya-${next}`); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "nearest" }); });
  }

  // Palabras tocables (estable mientras no cambie el análisis ni la aleya elegida, para no redibujar toda la sura).
  const analysisReady = analysis?.estado === "listo" ? analysis : null;
  const glossaryAya = position.aya, viewSura = position.sura;
  const words = useMemo<TokenWords>(() => ({
    hit: (aya, idx, tok) => analysisReady && analysisReady.sura === viewSura
      ? ((analysisReady.ayas ?? analysisReady.lex?.ayas)?.[String(aya)]?.tok[idx] != null ? "analisis" : null)
      : aya === glossaryAya && findArabicWordForToken(tok) ? "glosario" : null,
    onWord: (aya, idx, token) => { select(aya); setWord({ sura: suraRef.current, aya, idx, token }); },
  }), [analysisReady, glossaryAya, viewSura, select]);

  lastRef.current = state?.last ?? null;
  suraRef.current = position.sura;
  // El punto guardado o la sura cambian: volver a medir si el punto está en pantalla.
  useEffect(() => { const frame = requestAnimationFrame(measure); return () => cancelAnimationFrame(frame); }, [state?.last?.sura, state?.last?.aya, position.sura, corpus, measure]);

  const placeholder = topbarSlot && createPortal(<b className="quran-bar-placeholder">Qur’an</b>, topbarSlot);
  if (error) return <>{placeholder}<section className="panel quran-error" role="alert"><h2>No se pudo abrir el lector</h2><p>{error}</p><button className="secondary-button" onClick={() => setAttempt(n => n + 1)}>Reintentar</button></section></>;
  if (!corpus || !state || !preferences) return <>{placeholder}<p className="quran-loading cargando" role="status"><span className="spinner" />Abriendo los textos instalados…</p></>;

  const sura = SURAS[position.sura - 1];
  const verses = corpus.suras[position.sura - 1];
  const type = corpus.types[sura.number];
  const marks = new Set(state.bookmarks.map(p => `${p.sura}:${p.aya}`));
  const isMarked = (p: Position) => marks.has(`${p.sura}:${p.aya}`);
  const listenPos = audio.state?.position && ["playing", "paused", "loading"].includes(audio.state.phase) ? audio.state.position : null;
  const listening = (aya: number): Listening => listenPos && listenPos.sura === sura.number && listenPos.aya === aya ? (audio.state?.phase === "paused" ? "paused" : "playing") : null;
  const full = state.bookmarks.length >= MAX_BOOKMARKS;
  const next = sura.number < 114 ? SURAS[sura.number] : null;
  const arabicOnly = !preferences.show_translation;
  const session = audioAvailable ? sessionView(audio.state, audio.commandError) : { kind: "none" as const };
  const pendingAya = switchTo && switchTo.sura === sura.number ? switchTo.aya : null;
  const covered = !!analysisReady && analysisReady.sura === sura.number;
  const ayaAnalysis = covered ? analysisReady.ayas?.[String(position.aya)] : undefined;
  const ayaLex = covered ? analysisReady.lex?.ayas[String(position.aya)] : undefined;
  const ayaTok = ayaAnalysis?.tok ?? ayaLex?.tok;
  const selectedWord = (aya: number) => word && word.sura === sura.number && word.aya === aya ? word.idx : null;
  const wordN = word && ayaTok ? ayaTok[word.idx] ?? null : null;
  // Basmala antepuesta (tok negativo): análisis de 1:1. Si no, análisis completo o ficha de diccionario de esta aleya.
  const basmala = wordN != null && wordN < 0 ? analysisReady?.basmala : undefined;
  const analysed = wordN == null ? undefined : basmala ? basmala.w[-wordN - 1] : ayaAnalysis?.w.find(w => w.n === wordN);
  const analysedAya = basmala ?? ayaAnalysis;
  const lexWord = wordN != null && wordN > 0 && ayaLex && analysisReady?.lex ? ayaLex.w[wordN - 1] : undefined;
  const lexLemma = lexWord && analysisReady?.lex ? analysisReady.lex.lemas[String(lexWord[0])] : undefined;
  const glossaryWord = word && !analysed && !lexWord ? (() => { const m = findArabicWordForToken(word.token); return m ? { word: m, token: word.token } : null; })() : null;
  const glossaryMatch = word ? findArabicWordForToken(word.token) : null;
  /** Token anterior o siguiente con otra palabra del análisis (2:181 «بَعْدَ مَا» ocupa dos tokens). */
  const neighbour = (dir: 1 | -1) => {
    if (!word || !ayaTok) return null;
    for (let i = word.idx + dir; i >= 0 && i < ayaTok.length; i += dir) if (ayaTok[i] != null && ayaTok[i] !== wordN) return i;
    return null;
  };
  const tokensOf = (aya: number) => verses[aya - 1]?.arabic.split(/\s+/) ?? [];
  const goWord = (idx: number | null) => { if (idx != null) setWord({ sura: position.sura, aya: position.aya, idx, token: tokensOf(position.aya)[idx] ?? "" }); };

  /**
   * Acciones de la aleya seleccionada (en su bloque con traducción; en la barra del pie en solo árabe):
   * - Escuchar según la sesión: la aleya que suena ofrece Pausar/Reanudar; otra aleya, con una escucha en curso, pide
   *   confirmación (no corta el audio con un toque); sin sesión, empieza directo;
   * - Marcar / Marcada (alterna; con 1000 marcadores, deshabilitado con la causa; el core también lo valida);
   * - Continuar aquí, o «Es tu punto» deshabilitado si ya es el punto de lectura.
   * Marcar y Continuar aquí cambian solo con la respuesta del core; si falla, el aviso aparece arriba.
   */
  function actions(p: Position) {
    const marked = isMarked(p), point = same(state!.last, p);
    const current = same(sessionPos, p);
    if (audioAvailable && switchTo && same(switchTo, p) && sessionPos && !current) return <div className="quran-acciones quran-confirmar" role="group" aria-label="Confirmar cambio de recitación" onClick={e => e.stopPropagation()}>
      <span>¿Cambiar la recitación de {sessionPos.sura}:{sessionPos.aya} a {p.sura}:{p.aya}?</span>
      <span className="quran-confirmar-botones">
        <button className="boton boton--primario" autoFocus disabled={audio.busy} onClick={() => setSwitchTo(null)}>Seguir escuchando</button>
        <button className="boton boton--secundario" disabled={audio.busy} onClick={() => { setSwitchTo(null); void listen("play", p); }}>Cambiar</button>
      </span>
    </div>;
    const listenButton = !audioAvailable ? null
      : current ? (audio.state?.phase === "paused"
        ? <button className="quran-accion" disabled={audio.busy} title="Reanudar la recitación" onClick={() => void listen("resume")}><Play size={18} /><span>Reanudar</span></button>
        : <button className="quran-accion" aria-pressed="true" disabled={audio.busy} title="Pausar la recitación" onClick={() => void listen("pause")}><Pause size={18} /><span>Pausar</span></button>)
      : sessionPos ? <button className="quran-accion" disabled={audio.busy || !audio.state} title={`Escuchar desde ${positionLabel(p)} (pide confirmación)`} onClick={() => setSwitchTo({ ...p })}><Play size={18} /><span>Escuchar</span></button>
      : <button className="quran-accion" disabled={audio.busy || !audio.state} title="Escuchar desde esta aleya" onClick={() => void listen("play", p)}><Play size={18} /><span>Escuchar</span></button>;
    return <div className="quran-acciones" onClick={e => e.stopPropagation()}>
      {listenButton}
      <button className="quran-accion" aria-pressed={marked} disabled={busy || (!marked && full)} title={marked ? `Quitar marcador de ${p.sura}:${p.aya}` : full ? "Alcanzaste el máximo de 1000 marcadores" : `Marcar ${p.sura}:${p.aya}`} onClick={() => void update({ kind: "bookmark", ...p })}><Bookmark size={18} fill={marked ? "currentColor" : "none"} /><span>{marked ? "Marcada" : "Marcar"}</span></button>
      <button className="quran-accion" disabled={busy || point} title={point ? "Ya es tu punto de lectura" : "Guardar esta aleya como punto de lectura"} onClick={() => go(p, false)}><MapPin size={18} /><span>{point ? "Es tu punto" : "Continuar aquí"}</span></button>
    </div>;
  }

  const progress = `${(visible / sura.count) * 100}%`;
  const bar = <div className="quran-bar">
    <button className="quran-icon solo-ancho" aria-label="Sura anterior" title="Sura anterior" disabled={busy || sura.number === 1} onClick={() => go({ sura: sura.number - 1, aya: 1 })}><ChevronLeft size={19} /></button>
    <button className="quran-bar-title" aria-haspopup="dialog" title="Elegir sura o aleya" onClick={() => openPanel("indice")}>
      <span className="quran-bar-nombre"><b>{sura.number}. {sura.name}</b><ChevronDown size={15} /></span>
      <span className="quran-bar-sub"><span className="ar" lang="ar" dir="rtl">{sura.arabic_name}</span> · <span title="Aleya a la vista. Desplazarte no cambia tu punto de lectura.">Aleya {visible} de {sura.count}</span></span>
    </button>
    <button className="quran-icon solo-ancho" aria-label="Sura siguiente" title="Sura siguiente" disabled={busy || !next} onClick={() => go({ sura: sura.number + 1, aya: 1 })}><ChevronRight size={19} /></button>
    <span className="quran-pista solo-ancho" aria-hidden="true"><span style={{ width: progress }} /></span>
    <span className="quran-progreso-linea" aria-hidden="true"><i style={{ width: progress }} /></span>
    <div className="quran-bar-acciones">
      <button className="quran-icon solo-ancho" aria-label={`Marcadores (${state.bookmarks.length})`} title="Marcadores" onClick={() => openPanel("marcadores")}><Bookmark size={18} /></button>
      <button ref={readingButton} className="quran-icon quran-lectura-boton" aria-label="Lectura: idioma y tamaño del texto" title="Lectura: idioma y tamaño del texto" aria-haspopup="dialog" aria-expanded={reading} onClick={() => { setMenuOpen(false); setOptionsAnchor(null); if (reading) closeReading(); else openReading(); }}>
        <span className="quran-mono-ar" lang="ar">ع</span><span className="quran-mono-la">A</span>
      </button>
      <button ref={focusButton} className="quran-icon solo-ancho" aria-label="Modo enfoque" title="Modo enfoque" onClick={() => { closeReading(); setFocusMode(true); }}><Maximize size={17} /></button>
      <button ref={menuButton} className="quran-icon" aria-label="Más opciones del lector" title="Más opciones" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => { closeReading(); setOptionsAnchor(null); setMenuOpen(o => !o); }}><Ellipsis size={20} /></button>
      {menuOpen && <div ref={menuRoot} className="quran-menu" role="menu" aria-label="Más opciones del lector">
        <button role="menuitem" className="solo-movil" disabled={busy || sura.number === 1} onClick={() => menuAction(() => go({ sura: sura.number - 1, aya: 1 }))}><ChevronLeft size={18} />Sura anterior</button>
        <button role="menuitem" className="solo-movil" disabled={busy || !next} onClick={() => menuAction(() => go({ sura: sura.number + 1, aya: 1 }))}><ChevronRight size={18} />Sura siguiente</button>
        <button role="menuitem" className="solo-movil" onClick={() => menuAction(() => openPanel("marcadores"))}><Bookmark size={18} />Marcadores<span>{state.bookmarks.length}</span></button>
        {audioAvailable && <button role="menuitem" onClick={() => menuAction(() => openOptions(menuButton.current))}><SlidersHorizontal size={18} />Opciones de recitación{listenEditor && <i className="quran-punto-oro" aria-label="Edición sin guardar" />}</button>}
        <button role="menuitem" className="solo-movil" onClick={() => menuAction(() => setFocusMode(true))}><Maximize size={18} />Modo enfoque</button>
        <button role="menuitem" onClick={() => menuAction(() => openPanel("fuentes"))}><Info size={18} />Fuentes y condiciones</button>
      </div>}
    </div>
  </div>;

  // Capa inferior según su estado (ver `barOpen`): palabra › aleya (solo árabe) › recitación › nada.
  const glossarySaved = !!glossaryMatch && savedArabicIds.includes(glossaryMatch.id);
  const prevWord = neighbour(-1), nextWord = neighbour(1);
  const capa = (analysed && analysedAya) || (lexWord && analysisReady?.lex) ? <section className="quran-capa quran-glosario quran-analisis" role="dialog" aria-label={`Palabra: ${analysed?.tr ?? word!.token}`}>
      <div className="quran-glo-cab">
        <span className="quran-glo-ar" lang="ar" dir="rtl">{analysed?.ar ?? word!.token}</span>
        <span className="quran-glo-tr">{analysed ? analysed.tr + (basmala ? " · basmala (1:1)" : "") : lexLemma?.[5] ?? ""}</span>
        {/* En árabe la palabra siguiente está a la izquierda. */}
        <span className="quran-ana-nav">
          <button type="button" aria-label="Palabra siguiente" title="Palabra siguiente" disabled={nextWord == null} onClick={() => goWord(nextWord)}><ChevronLeft size={20} /></button>
          <button type="button" aria-label="Palabra anterior" title="Palabra anterior" disabled={prevWord == null} onClick={() => goWord(prevWord)}><ChevronRight size={20} /></button>
        </span>
        <button type="button" className="quran-capa-cerrar" aria-label={`Volver a ${position.sura}:${position.aya}`} title={`Volver a ${position.sura}:${position.aya}`} onClick={() => setWord(null)}><X size={20} /></button>
      </div>
      <div className="quran-ana-cuerpo">{analysed && analysedAya ? <FichaPalabra palabra={analysed} aya={analysedAya} compacta /> : <FichaLexica palabra={lexWord!} lex={analysisReady!.lex!} />}</div>
      {wordAudio === "error" && <p className="aviso aviso--error aviso--compacto" role="alert">No se pudo reproducir la pronunciación.</p>}
      <div className="quran-glo-acciones">
        <button type="button" className="boton boton--secundario" disabled={wordAudio === "loading"} onClick={() => void speakWord(word!.token)}>
          {wordAudio === "loading" ? <LoaderCircle size={16} className="quran-state-spinner" /> : <Volume2 size={16} />}{wordAudio === "loading" ? "Cargando…" : wordAudio === "error" ? "Reintentar" : "Pronunciación"}
        </button>
        {onOpenDictionary && (analysed || lexLemma?.[6] === 1) && <button type="button" className="boton boton--texto" onClick={() => onOpenDictionary(analysed ? analysed.lema : lexWord![0])}><BookOpen size={16} />Ver en el diccionario</button>}
        {glossaryMatch && <button type="button" className={"boton boton--texto" + (glossarySaved ? " guardada" : "")} aria-pressed={glossarySaved} onClick={() => toggleGlossarySave(glossaryMatch.id)}>
          <Star size={16} fill={glossarySaved ? "currentColor" : "none"} />{glossarySaved ? "Guardada en mis tarjetas" : "Guardar para repasar"}
        </button>}
      </div>
    </section>
    : glossaryWord ? <section className="quran-capa quran-glosario" role="dialog" aria-label={`Glosario: ${glossaryWord.word.tr}`}>
      <div className="quran-glo-cab">
        <span className="quran-glo-ar" lang="ar" dir="rtl">{glossaryWord.token}</span>
        <span className="quran-glo-tr">{glossaryWord.word.tr}</span>
        <button type="button" className="quran-capa-cerrar" aria-label={`Volver a ${position.sura}:${position.aya}`} title={`Volver a ${position.sura}:${position.aya}`} onClick={() => setWord(null)}><X size={20} /></button>
      </div>
      <p className="quran-glo-es">{glossaryWord.word.es}</p>
      <p className="quran-glo-meta">Raíz <span className="ar" lang="ar" dir="rtl">{glossaryWord.word.root}</span> · {glossaryWord.word.rootMeaning} · {glossaryWord.word.role}</p>
      {wordAudio === "error" && <p className="aviso aviso--error aviso--compacto" role="alert">No se pudo reproducir la pronunciación.</p>}
      <div className="quran-glo-acciones">
        <button type="button" className="boton boton--secundario" disabled={wordAudio === "loading"} onClick={() => void speakWord(glossaryWord.word.ar)}>
          {wordAudio === "loading" ? <LoaderCircle size={16} className="quran-state-spinner" /> : <Volume2 size={16} />}{wordAudio === "loading" ? "Cargando…" : wordAudio === "error" ? "Reintentar" : "Pronunciación"}
        </button>
        <button type="button" className={"boton boton--texto" + (glossarySaved ? " guardada" : "")} aria-pressed={glossarySaved} onClick={() => toggleGlossarySave(glossaryWord.word.id)}>
          <Star size={16} fill={glossarySaved ? "currentColor" : "none"} />{glossarySaved ? "Guardada en mis tarjetas" : "Guardar para repasar"}
        </button>
      </div>
    </section>
    : barOpen && arabicOnly ? <section className="quran-capa quran-capa-aleya" aria-label={`Aleya ${position.sura}:${position.aya}`}>
      <div className="quran-fila52">
        {!(switchTo && same(switchTo, position)) && <span className="quran-capa-ref">{position.sura}:{position.aya}</span>}
        {actions(position)}
        <button className="quran-capa-cerrar" aria-label="Cerrar las acciones de la aleya" title="Cerrar" onClick={() => setBarOpen(false)}><X size={20} /></button>
      </div>
    </section>
    : session.kind !== "none" ? <MiniPlayer audio={{ ...audio, command: listen }} onLocate={locate} optionsOpen={!!optionsAnchor} optionsRef={miniOptionsButton}
      onOptions={() => optionsAnchor ? closeOptions(false) : openOptions(miniOptionsButton.current)} onDismiss={audio.clearError} />
    : null;
  // Pastilla flotante: «Seguir la recitación» > «Ir al punto» (solo sin sesión y con el punto fuera de la vista). Nunca dos.
  const pointPill = !recitedAya && session.kind === "none" && !!state.last && !pointVisible;

  const jumpMatch = /^(\d{1,3})\s*[:.\s]\s*(\d{1,3})$/.exec(filter.trim());
  const jumpSura = jumpMatch ? SURAS[Number(jumpMatch[1]) - 1] : undefined;
  const jump = jumpMatch && jumpSura && Number(jumpMatch[2]) >= 1 && Number(jumpMatch[2]) <= jumpSura.count ? { sura: jumpSura.number, aya: Number(jumpMatch[2]) } : null;
  const query = normalize(filter);
  const suraList = jump ? [] : SURAS.filter(s => !query || String(s.number) === filter.trim() || normalize(s.name).includes(query) || s.arabic_name.includes(filter.trim()));
  const sortedMarks = [...state.bookmarks].sort((a, b) => a.sura - b.sura || a.aya - b.aya);
  function goAndClose(p: Position) { dialog.current?.close(); go(p); }

  const panelBody = panel === "indice" ? <>
    <input className="quran-filtro" type="search" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Sura o sura:aleya (ej. 2:255)" aria-label="Buscar sura o ir a una aleya" />
    {jump && <button className="quran-ir" disabled={busy} onClick={() => goAndClose(jump)}>Ir a <b>{positionLabel(jump)}</b><ChevronRight size={16} /></button>}
    {!jump && suraList.length === 0 && <p className="quran-vacio">No hay suras que coincidan.</p>}
    <ol className="quran-indice">{suraList.map(s => <li key={s.number}><button aria-current={s.number === sura.number ? "true" : undefined} disabled={busy} onClick={() => goAndClose({ sura: s.number, aya: 1 })}>
      <span className="quran-indice-num">{s.number}</span><span className="quran-indice-nombre"><b>{s.name}</b><span>{corpus.types[s.number] ? `${corpus.types[s.number]} · ` : ""}{s.count} aleyas</span></span><span className="quran-indice-ar" lang="ar" dir="rtl">{s.arabic_name}</span>
    </button></li>)}</ol>
  </> : panel === "marcadores" ? (sortedMarks.length === 0 ? <p className="quran-vacio">Todavía no tenés marcadores. Usá «Marcar» en una aleya.</p> : <>
    <ul className="quran-marcadores">{sortedMarks.map(p => <li key={`${p.sura}:${p.aya}`}>
      <span className="quran-marcador-ref">{p.sura}:{p.aya}<span>{SURAS[p.sura - 1].name}, aleya {p.aya}</span></span>
      <button className="secondary-button" disabled={busy} onClick={() => goAndClose(p)}>Ir</button>
      <button className="link-button" disabled={busy} aria-label={`Quitar marcador de ${positionLabel(p)}`} onClick={() => void update({ kind: "bookmark", ...p })}>Quitar</button>
    </li>)}</ul>
    {full && <p className="quran-vacio">Alcanzaste el máximo de 1000 marcadores. Quitá alguno para agregar otro.</p>}
  </>) : panel === "fuentes" ? <div className="quran-fuentes">
    <p>Textos instalados con la app, disponibles sin conexión.</p>
    <p>Árabe: <a href="https://tanzil.net" target="_blank" rel="noreferrer">Tanzil Project</a>, Uthmani 1.1, transmisión Hafs. Se conserva el texto original y su numeración. Las aperturas de basmala vienen dentro de las líneas del archivo: no se añaden ni duplican. La marca ۝ con el número de cada aleya es parte de la presentación, no del texto.</p>
    <p>Traducción: Raúl González Bórnez · es.bornez · actualización indicada por Tanzil: 15/07/2014. La edición impresa de origen y sus notas completas no están identificadas; esta vista muestra el archivo digital publicado por Tanzil. Uso no comercial, separado de la licencia MIT del código. <a href="https://tanzil.net/trans/" target="_blank" rel="noreferrer">Fuente y condiciones</a>.</p>
    <p>Análisis de palabras (completo en Al-Fātiḥa, Al-Baqara y Āl ʿImrān; ficha de diccionario en las demás suras) y Diccionario: raíz, lema y morfología del <a href="https://corpus.quran.com" target="_blank" rel="noreferrer">Quranic Arabic Corpus</a> 0.4 (Kais Dukes, GNU GPL). Significados, iʿrāb y notas elaborados con ayuda de IA y revisados; pueden contener errores. No modifican el texto árabe.</p>
    <p>Fuente tipográfica: <a href="https://github.com/aliftype/amiri" target="_blank" rel="noreferrer">Amiri Quran 1.003</a> · SIL OFL 1.1. Metadatos de nombres, recuentos y tipo de revelación: Tanzil, versión 1.0, © 2008–2009 Tanzil.info, aviso cc-by del archivo original.</p>
    <details><summary>Aviso del texto árabe</summary><pre>{corpus.arabicLicense}</pre></details>
    <details><summary>Condiciones de la traducción</summary><pre>{corpus.translationTerms}</pre></details>
    <details><summary>Licencia de Amiri Quran</summary><pre>{corpus.fontLicense}</pre></details>
  </div> : null;

  const sizes = { "--quran-ar-size": `${preferences.arabic_size}px`, "--quran-es-size": `${preferences.translation_size}px` } as CSSProperties;
  return <div className={"quran-reader" + (arabicOnly ? " solo-arabe" : "")} ref={reader} style={sizes}>
    {topbarSlot ? createPortal(bar, topbarSlot) : bar}
    <div className="quran-flotante">
      <p role="status" aria-live="polite" className={"quran-status" + (message?.error ? " error" : "")}>{busy ? "Guardando en el lector…" : message?.text ?? ""}</p>
    </div>

    <header className="quran-cartela">
      <Ornament />
      <h2 lang="ar" dir="rtl">{sura.arabic_name}</h2>
      <p className="quran-cartela-nombre">{sura.number} · {sura.name}</p>
      <p className="quran-cartela-datos">{type ? `${type} · ` : ""}{sura.count} aleyas</p>
      <p className="quran-cartela-pista">{covered ? <><BookOpen size={15} aria-hidden="true" />{SURAS_DICCIONARIO.has(sura.number) ? "Tocá cualquier palabra para ver su significado y su análisis" : "Tocá cualquier palabra para ver su significado"}</> : analysis?.estado === "error" ? "No se pudo cargar el significado de las palabras" : "Preparando las palabras…"}</p>
      <Ornament />
    </header>

    {preferences.show_translation
      ? <ol className="quran-aleyas" onKeyDown={onKeyNavigate}>{verses.map(v => <AyaBlock key={v.aya} verse={v} current={v.aya === position.aya} marked={isMarked(v)} point={same(state.last, v)} listening={listening(v.aya)} pending={pendingAya === v.aya} actions={v.aya === position.aya ? actions(v) : null} onSelect={select} words={covered || v.aya === position.aya ? words : undefined} selectedWord={selectedWord(v.aya)} />)}</ol>
      : <p className="quran-mushaf" dir="rtl" lang="ar" onKeyDown={onKeyNavigate}>{verses.map(v => <Fragment key={v.aya}><AyaInline verse={v} current={barOpen && v.aya === position.aya} marked={isMarked(v)} point={same(state.last, v)} listening={listening(v.aya)} pending={pendingAya === v.aya} onSelect={select} words={covered || (barOpen && v.aya === position.aya) ? words : undefined} selectedWord={selectedWord(v.aya)} />{" "}</Fragment>)}</p>}

    <section className="quran-fin-sura" aria-label="Fin de la sura">
      <Ornament />
      {next && <button className="quran-continuar" disabled={busy} onClick={() => go({ sura: next.number, aya: 1 })}><span>Continuar con</span><b>{next.number}. {next.name}</b><span className="quran-continuar-ar" lang="ar" dir="rtl">{next.arabic_name}</span><ChevronRight size={16} /></button>}
      <p className="quran-creditos">Árabe: Tanzil Uthmani 1.1. Español: Raúl González Bórnez (es.bornez de Tanzil), uso no comercial. La traducción ayuda a comprender el texto y tiene sus propias interpretaciones. <button className="link-button" onClick={() => openPanel("fuentes")}>Fuentes y condiciones</button></p>
    </section>

    <div className="quran-pastillas">
      {word ? null : recitedAya && !follow ? <button className="quran-pastilla" title="Volver a la aleya que se está recitando y acompañarla" onClick={followRecitation}><Volume2 size={15} />Seguir la recitación<span>{position.sura}:{recitedAya}</span></button>
        : pointPill ? <button className="quran-pastilla" disabled={busy} title={`Volver al punto de lectura: ${positionLabel(state.last!)}`} onClick={() => go(state.last!)}><MapPin size={15} />{state.last!.sura === sura.number ? "Ir al punto" : "Retomar"}<span>{state.last!.sura}:{state.last!.aya}</span></button>
        : null}
    </div>

    {bottomSlot ? (capa && createPortal(capa, bottomSlot)) : capa}

    {reading && <ReadingPanel value={preferences} sample={corpus.suras[111].slice(1, 3)} anchor={readingButton.current} status={readingStatus} onChange={changePreferences} onClose={closeReading} />}

    {audioAvailable && optionsAnchor && <RecitationOptions audio={{ ...audio, command: listen }} sura={position.sura} anchor={optionsAnchor} editor={listenEditor} setEditor={setListenEditor} onClose={closeOptions} />}

    {focusMode && <button ref={exitFocusButton} className="quran-salir-enfoque" onClick={exitFocus}>Salir del enfoque <kbd>Esc</kbd></button>}

    <dialog ref={dialog} className="quran-panel" aria-labelledby="quran-panel-title" onClose={onPanelClosed} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      {panel && <>
        <div className="quran-panel-cabecera"><h2 id="quran-panel-title">{PANEL_TITLES[panel]}</h2><button className="quran-icon" aria-label="Cerrar" onClick={() => dialog.current?.close()}><X size={18} /></button></div>
        <div className="quran-panel-cuerpo">{panelBody}</div>
      </>}
    </dialog>
  </div>;
}
