import { PrayerRegister } from "./components/PrayerRegister";
import { DesktopUpdates } from "./components/DesktopUpdates";
import { AutostartSettings } from "./components/AutostartSettings";
import { AndroidUpdates } from "./components/AndroidUpdates";
import { AndroidAlerts } from "./components/AndroidAlerts";
// Ventana de configuración + dashboard del día (Adhan Companion)
// Contratos IPC: get_config/set_config (Config), get_schedule (Schedule),
// schedule_changed (evento), test_adhan, test_notification, set_autostart, mark_prayed.

import { useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Settings, BookOpen, Sun, Ellipsis, ChevronLeft, ChevronRight, LocateFixed, Navigation, ListChecks, Languages,
  Compass, CalendarDays, MapPin, Bell, BellOff, Moon, Palette, LayoutGrid, Power, Cloud, Download, Info, PersonStanding,
  Keyboard, Map as MapIcon, AlertTriangle, X, type LucideIcon,
} from "lucide-react";
import type { Schedule, Stats } from "./types";
import { NumberInput } from "./components/NumberInput";
import { GoogleMapsLocationPicker } from "./components/GoogleMapsLocationPicker";
import { PrayerAlertsSettings, type AudioConfig } from "./components/PrayerAlertsSettings";
import { IslamicCalendar, type CalendarConfig } from "./components/IslamicCalendar";
import { Today } from "./components/Today";
import { PauseAlerts, enPausa, fechaVuelta } from "./components/PauseAlerts";
import { GuiaRezo } from "./components/GuiaRezo";
import type { Rezo } from "./lib/guia";
import { GoogleSync } from "./components/GoogleSync";
import { hijriLabel } from "./lib/hijri";
import { cardinal } from "./lib/prayers";
import { loadArabicProgress } from "./lib/arabic";
import { AppearanceSettings, useAppearance, DEFAULT_APPEARANCE, themes, palettes, type Appearance } from "./components/AppearanceSettings";
import { RamadanSettings, DEFAULT_RAMADAN, type RamadanConfig } from "./components/RamadanSettings";
import { WidgetSettings, DEFAULT_WIDGET_CONFIG, widgetIntervalLabel, type WidgetConfig } from "./components/WidgetSettings";
import { TarjetaPref, PrefFila, Aviso, EdicionCtx, NOMBRE_BLOQUE, type BloqueEdicion, type EdicionContexto, type Mensaje } from "./components/TarjetaPref";
import { useEstadoMas, consultando, valor, errorFila, type ValorFila } from "./components/estadoMas";
import QuranReader from "./components/QuranReader";
import { ArabicLearning } from "./components/ArabicLearning";
import Diccionario from "./components/Diccionario";
import logo from "./assets/logo.png";
import "./App.css";
import "./styles/navegacion-config.css";

const METHOD_OPTIONS = ["MWL", "ISNA", "Egypt", "Makkah", "Karachi", "Tehran", "Jafari", "Custom"];
const MADHAB_OPTIONS = ["Shafi", "Hanafi"];
const HIGH_LAT_OPTIONS = ["None", "MiddleOfNight", "AngleBased", "AqrabAlAyyam", "AqrabAlBilad", "OneSeventh", "FixedAngle"];
const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
// Nombres legibles: el config guarda el código del método (contrato con el core y el nodo).
const METODO_NOMBRE: Record<string, string> = {
  MWL: "Liga Musulmana Mundial", ISNA: "ISNA (Norteamérica)", Egypt: "Autoridad Egipcia", Makkah: "Umm al-Qura (La Meca)",
  Karachi: "Universidad de Karachi", Tehran: "Instituto de Geofísica de Teherán", Jafari: "Ja‘fari (Instituto Leva, Qom)", Custom: "Personalizado",
};
const MADHAB_NOMBRE: Record<string, string> = { Shafi: "Shafi’i (sombra × 1)", Hanafi: "Hanafí (sombra × 2)" };
const LATITUD_NOMBRE: Record<string, string> = {
  None: "Sin regla", MiddleOfNight: "Mitad de la noche", AngleBased: "Según el ángulo", AqrabAlAyyam: "Día más cercano (Aqrab al-Ayyam)",
  AqrabAlBilad: "Ciudad más cercana (Aqrab al-Bilad)", OneSeventh: "Un séptimo de la noche", FixedAngle: "Ángulo fijo",
};

// Las mismas páginas en el celular y en escritorio; cambia el marco de navegación (docs/rediseno/etapa-3.md).
// Celular (Android y ventanas de hasta 720 px): barra inferior con 4 pestañas, Hoy, Registro, Qur’an y Más.
// Escritorio: barra lateral con Hoy, Registro y Qur’an; el grupo «Práctica» (Guía del rezo, Qibla,
// Calendario islámico); y Configuración abajo. Árabe coránico vive dentro de Qur’an (Leer | Aprender).
type Page = "hoy" | "registro" | "quran" | "mas" | "calendario" | "qibla" | "horarios" | "avisos" | "pausa" | "apariencia" | "widgets" | "inicio" | "respaldo" | "actualizaciones" | "acerca" | "guia" | "ramadan";
/** Destinos que se pueden pedir desde el contenido (Hoy, Más, avisos). «arabe» es Qur’an › Aprender. */
type Destino = Page | "arabe";
type QuranModo = "leer" | "aprender" | "diccionario";
const QURAN_MODOS: Record<QuranModo, string> = { leer: "Leer", aprender: "Aprender", diccionario: "Diccionario" };
type EditBlock = BloqueEdicion | null;
type ItemNav = { id: Page; label: string; Icon: LucideIcon };
const TABS: ItemNav[] = [
  { id: "hoy", label: "Hoy", Icon: Sun },
  { id: "registro", label: "Registro", Icon: ListChecks },
  { id: "quran", label: "Qur’an", Icon: BookOpen },
  { id: "mas", label: "Más", Icon: Ellipsis },
];
const SIDEBAR: ItemNav[] = [
  { id: "hoy", label: "Hoy", Icon: Sun },
  { id: "registro", label: "Registro", Icon: ListChecks },
  { id: "quran", label: "Qur’an", Icon: BookOpen },
];
const SIDEBAR_PRACTICA: ItemNav[] = [
  { id: "guia", label: "Guía del rezo", Icon: PersonStanding },
  { id: "qibla", label: "Qibla", Icon: Compass },
  { id: "calendario", label: "Calendario islámico", Icon: CalendarDays },
];
const RAIZ_MOVIL = new Set<Page>(["hoy", "registro", "quran", "mas"]);
const RAIZ_ESCRITORIO = new Set<Page>(["hoy", "registro", "quran", "mas", "guia", "qibla", "calendario"]);
const TITULOS: Record<Page, string> = {
  hoy: "Hoy", registro: "Registro", quran: "Qur’an", mas: "Más", calendario: "Calendario islámico", qibla: "Qibla", horarios: "Ubicación y cálculo",
  avisos: "Adhan y avisos", pausa: "Pausa de avisos", ramadan: "Modo Ramadán", apariencia: "Apariencia", widgets: "Widgets de inicio", inicio: "Inicio automático",
  respaldo: "Respaldo y sincronización", guia: "Guía del rezo", actualizaciones: "Actualizaciones", acerca: "Acerca de",
};
/** Página donde vive cada bloque de edición («Volver a la edición»). */
const PAGINA_BLOQUE: Record<BloqueEdicion, Page> = {
  ubicacion: "horarios", calculo: "horarios", calendario: "calendario", adhan: "avisos", preaviso: "avisos", ramadan: "ramadan", widgets: "widgets", apariencia: "apariencia",
};

interface RuntimeInfo { platform: string; config_path: string; background_alerts: boolean; audio_preview: boolean; quran_audio: boolean; google_sync: boolean }

interface Config {
  version: number;
  city: string;
  lat: number;
  lon: number;
  tz: string;
  method: string;
  madhab: string;
  highLatRule: string;
  offsets: { fajr: number; dhuhr: number; asr: number; maghrib: number; isha: number };
  audio: AudioConfig;
  calendar: CalendarConfig;
  appearance: Appearance;
  notice: { minutes_before: number };
  agent: { mqtt: boolean; broker: string };
  follow_up: { reminder: boolean; minutes: number; paused_until?: string | null };
  ramadan: RamadanConfig;
  widget?: WidgetConfig;
}

const NARROW = "(max-width: 720px)";

/** `base` con los campos del bloque de edición tomados de `src`. Lo usan Cancelar (restaurar el bloque desde la
 *  instantánea) y la llegada de un sync durante una edición (conservar el borrador del bloque sobre la config nueva).
 *  La pausa no es parte de ningún borrador: siempre se conserva la de `base`.
 *  Desde la etapa 3, «Adhan y avisos» son dos bloques: «adhan» (sonido por rezo y volumen) y «preaviso»
 *  (preaviso y recordatorio). */
function conBloque(block: BloqueEdicion, src: Config, base: Config): Config {
  if (block === "apariencia") return { ...base, appearance: src.appearance ?? DEFAULT_APPEARANCE };
  if (block === "widgets") return { ...base, widget: src.widget ?? DEFAULT_WIDGET_CONFIG };
  if (block === "ramadan") return { ...base, ramadan: src.ramadan ?? DEFAULT_RAMADAN };
  if (block === "ubicacion") return { ...base, city: src.city, lat: src.lat, lon: src.lon, tz: src.tz };
  if (block === "calendario") return { ...base, calendar: src.calendar };
  if (block === "calculo") return { ...base, method: src.method, madhab: src.madhab, highLatRule: src.highLatRule, offsets: src.offsets };
  if (block === "adhan") return { ...base, audio: src.audio };
  return { ...base, notice: src.notice, follow_up: { ...base.follow_up, reminder: src.follow_up.reminder, minutes: src.follow_up.minutes } };
}
// La guía del rezo va en todas las compilaciones desde v0.1.16 (antes, solo en desarrollo).
const GUIA_REZO = true;
/** Zona horaria del sistema (la que usa el cálculo). */
const TZ_SISTEMA = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })();
/** ¿La zona guardada tiene hoy otra hora que la del sistema? Se comparan desplazamientos, no nombres
 *  (America/Argentina/Cordoba y America/Buenos_Aires coinciden). Una zona inválida no genera aviso. */
function zonaDistinta(tz: string): boolean {
  if (!tz || !TZ_SISTEMA || tz === TZ_SISTEMA) return false;
  try {
    const ahora = new Date();
    const en = (zona: string) => new Date(ahora.toLocaleString("en-US", { timeZone: zona })).getTime();
    return Math.abs(en(tz) - en(TZ_SISTEMA)) >= 60_000;
  } catch { return false; }
}

/// Ventana principal: dashboard diario y preferencias en modo lectura por defecto.
/// El estado vive en Rust (core) y se actualiza por IPC/eventos.
export default function App() {
  const [runtime, setRuntime] = useState<RuntimeInfo | null>(null);
  const isAndroid = runtime?.platform === "android";
  // En Android y en ventanas angostas, la interfaz de celular: barra inferior en lugar de barra lateral.
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const change = () => setNarrow(query.matches);
    query.addListener(change); // addEventListener("change") no existe en el WebView del J7.
    return () => query.removeListener(change);
  }, []);
  const mobile = isAndroid || narrow;

  /* ── Navegación ────────────────────────────────────────────────────────────
   * Fuente de verdad: `pila`, la raíz (pestaña o ítem de la barra lateral) seguida de las subpantallas
   * abiertas desde ella. La raíz es la sección resaltada; el penúltimo elemento es el origen de «Volver».
   * - Tocar una pestaña o un ítem de la barra → `pila = [raíz]`.
   * - Abrir desde el contenido (Hoy, Más, avisos) → se apila sobre la página actual; la raíz no cambia,
   *   así «Qibla» abierta desde Hoy resalta Hoy y vuelve a Hoy («Volver a Hoy»), y desde Más vuelve a Más.
   * - En el celular cada subpantalla entra al historial (`history.state.adhaniDepth`): el atrás de Android
   *   y la flecha vuelven al origen. `histDepth` cuenta las entradas propias para no salir de la app.
   * - Mientras se guarda (`saveLock`) no se navega: un atrás de Android se revierte.
   * - Al navegar se limpian los mensajes globales (`status`, `mensajeBloque`); el borrador abierto y su
   *   mensaje se conservan (chip «Edición sin guardar · Volver»).
   * - Reiniciar la app vuelve a Hoy: la pila no se persiste. */
  const [pila, setPila] = useState<Page[]>(["hoy"]);
  const [quranModo, setQuranModo] = useState<QuranModo>("leer");
  const mobileRef = useRef(mobile);
  mobileRef.current = mobile;
  const histDepth = useRef(0);
  /** En el celular, una raíz de escritorio (Guía, Qibla, Calendario) se presenta como subpantalla de Más. */
  const normalizar = (p: Page[], movil: boolean): Page[] => movil && !RAIZ_MOVIL.has(p[0]) ? ["mas", ...p] : p;
  const pilaEf = normalizar(pila, mobile);
  const page = pilaEf[pilaEf.length - 1];
  const seccion = pilaEf[0];
  const origen = pilaEf.length > 1 ? pilaEf[pilaEf.length - 2] : null;

  // Pedido de la tarjeta de Hoy: abrir la guía con ese rezo. Se descarta al salir de la guía.
  const [guiaPedido, setGuiaPedido] = useState<{ rezo: Rezo; n: number } | null>(null);
  useEffect(() => { if (page !== "guia") setGuiaPedido(null); }, [page]);
  // Pedido de Aprender («Abrir en el Qur’an»): pasar a Leer en esa aleya. Se descarta al salir del lector
  // (otra página o Aprender), para que volver abra el punto de lectura y no otra vez esa aleya.
  const [quranPedido, setQuranPedido] = useState<{ sura: number; aya: number; n: number } | null>(null);
  useEffect(() => { if (page !== "quran" || quranModo !== "leer") setQuranPedido(null); }, [page, quranModo]);
  // Pedido del lector («Ver en el diccionario»): abrir esa ficha. Se descarta al salir del diccionario.
  const [diccPedido, setDiccPedido] = useState<{ lema: number; n: number } | null>(null);
  useEffect(() => { if (page !== "quran" || quranModo !== "diccionario") setDiccPedido(null); }, [page, quranModo]);

  const [editando, setEditando] = useState<EditBlock>(null);
  const [snapshotEdicion, setSnapshotEdicion] = useState<Config | null>(null);
  // Copias para callbacks estables (evento del sync): qué bloque se edita y desde qué instantánea.
  const editandoRef = useRef<EditBlock>(null);
  editandoRef.current = editando;
  const snapshotRef = useRef<Config | null>(null);
  snapshotRef.current = snapshotEdicion;
  const [configError, setConfigError] = useState<string | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [guardada, setGuardada] = useState<Config | null>(null);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const editGeneration = useRef(0);
  const ipController = useRef<AbortController | null>(null);
  const resourceSequence = useRef({ schedule: 0, qibla: 0, stats: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const [scheduleError, setScheduleError] = useState("");
  const [qiblaError, setQiblaError] = useState("");
  const [statsError, setStatsError] = useState("");
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [, setTick] = useState(0);
  // Mensaje global (no pertenece a una tarjeta): se muestra arriba de la página y se limpia al navegar.
  const [status, setStatus] = useState<{ text: string; kind: "ok" | "error" } | null>(null);
  // Mensaje del bloque en edición (error del guardado o aviso del sync): vive en su `.pref-acciones` y se
  // conserva al navegar, igual que el borrador.
  const [mensajeEdicion, setMensajeEdicion] = useState<Mensaje | null>(null);
  // Mensaje en lectura después de cerrar una edición (guardado con una operación posterior fallida).
  const [mensajeBloque, setMensajeBloque] = useState<{ bloque: BloqueEdicion; mensaje: Mensaje } | null>(null);
  const [guardadoReciente, setGuardadoReciente] = useState<BloqueEdicion | null>(null);
  useEffect(() => {
    if (!guardadoReciente) return;
    const t = window.setTimeout(() => setGuardadoReciente(null), 4000);
    return () => window.clearTimeout(t);
  }, [guardadoReciente]);
  // qibla del config actual (grados desde el norte — referencia)
  const [qibla, setQibla] = useState<number | null>(null);
  // rachas y stats del registro (v1.2 — refetch en cada movimiento del calendario)
  const [stats, setStats] = useState<Stats | null>(null);
  // Versión instalada según el core: "" mientras se consulta; si la consulta falla no se muestra un número fijo
  // como si fuera confirmado («Versión desconocida»).
  const [verActual, setVerActual] = useState<string>("");
  const [verError, setVerError] = useState(false);

  useAppearance(cfg?.appearance ?? DEFAULT_APPEARANCE);

  const navegar = useCallback((nueva: Page[]) => {
    if (saveLock.current) return;
    setStatus(null); setMensajeBloque(null);
    const objetivo = mobileRef.current ? nueva.length - 1 : 0;
    const delta = objetivo - histDepth.current;
    if (delta > 0) for (let d = histDepth.current + 1; d <= objetivo; d++) window.history.pushState({ adhaniDepth: d }, "");
    else if (delta < 0) window.history.go(delta);
    histDepth.current = objetivo;
    setPila(nueva);
  }, []);
  useEffect(() => {
    const onPop = () => {
      const d = (window.history.state && window.history.state.adhaniDepth) || 0;
      if (saveLock.current && d < histDepth.current) { window.history.pushState({ adhaniDepth: histDepth.current }, ""); return; }
      histDepth.current = d;
      setStatus(null); setMensajeBloque(null);
      setPila(p => { const n = normalizar(p, mobileRef.current); return n.length - 1 > d ? n.slice(0, d + 1) : n; });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  /** Pestaña o ítem de la barra lateral. */
  const irA = (raiz: Page) => navegar([raiz]);
  /** Abrir desde el contenido: se apila sobre la página actual (la vuelta respeta el origen). */
  const abrir = (destino: Destino) => {
    if (destino === "arabe") { setQuranModo("aprender"); irA("quran"); return; }
    if (destino === "hoy" || destino === "registro" || destino === "quran" || destino === "mas") { irA(destino); return; }
    const i = pilaEf.indexOf(destino);
    navegar(i >= 0 ? pilaEf.slice(0, i + 1) : [...pilaEf, destino]);
  };
  const volver = () => navegar(pilaEf.slice(0, -1));

  const loadSchedule = useCallback(async () => {
    setScheduleError("");
    const id = ++resourceSequence.current.schedule;
    try { const value = await invoke<Schedule>("get_schedule"); if (id === resourceSequence.current.schedule) setSchedule(value); } catch (e) { if (id === resourceSequence.current.schedule) setScheduleError(String(e)); }
  }, []);
  const loadQibla = useCallback(async () => {
    setQiblaError(""); setQibla(null);
    const id = ++resourceSequence.current.qibla;
    try { const value = await invoke<number>("get_qibla"); if (id === resourceSequence.current.qibla) setQibla(value); } catch (e) { if (id === resourceSequence.current.qibla) setQiblaError(String(e)); }
  }, []);
  const loadStats = useCallback(async () => {
    setStatsError(""); setStatsLoading(true);
    const id = ++resourceSequence.current.stats;
    try { const value = await invoke<Stats>("get_stats"); if (id === resourceSequence.current.stats) setStats(value); } catch (e) { if (id === resourceSequence.current.stats) setStatsError(String(e)); }
    finally { if (id === resourceSequence.current.stats) setStatsLoading(false); }
  }, []);

  useEffect(() => {
    invoke<RuntimeInfo>("runtime_info").then(async info => {
      setRuntime(info);
      const c = await invoke<Config>("get_config");
      setCfg(c); setGuardada(c);
    }).catch(error => setConfigError(String(error)));
    void loadSchedule();
    void loadQibla();
    void loadStats();
    invoke<string>("version_actual").then(v => { setVerActual(v); setVerError(false); }).catch(() => setVerError(true));
    const un = listen<Schedule>("schedule_changed", (ev) => {
      resourceSequence.current.schedule++; setSchedule(ev.payload); setScheduleError("");
      void loadStats();
    });
    return () => { void un.then((f) => f()).catch(() => {}); };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const pendiente = useMemo(
    () => !!cfg && !!guardada && JSON.stringify(cfg) !== JSON.stringify(guardada),
    [cfg, guardada],
  );

  // Guardar el bloque en edición. Estados: guardando (saveLock: página y navegación deshabilitadas) →
  // guardado (respuesta OK: lectura + etiqueta «Guardado» 4 s) | error (el borrador se conserva y el error se
  // muestra en la barra de la tarjeta) | guardado con una operación posterior fallida (lectura + aviso en la tarjeta).
  const save = useCallback(async () => {
    if (!cfg || saveLock.current || !pendiente) return;
    const bloque = editandoRef.current;
    saveLock.current = true; setSaving(true); setStatus(null); setMensajeEdicion(null);
    const submitted = cfg;
    try {
      const saved = await invoke<Config>("set_config", { cfg: submitted });
      setCfg(saved); setGuardada(saved); setEditando(null); setSnapshotEdicion(null);
      editGeneration.current++;
      void loadQibla(); void loadSchedule();
      if (bloque) setGuardadoReciente(bloque);
    } catch (e) {
      // Android puede persistir la configuración y fallar luego al sincronizar alarmas.
      // Volver a consultar evita fingir que el disco todavía tiene la versión anterior.
      try {
        const actual = await invoke<Config>("get_config");
        setGuardada(actual);
        if (JSON.stringify(actual) === JSON.stringify(submitted)) {
          setCfg(actual); setEditando(null); setSnapshotEdicion(null);
          const mensaje: Mensaje = { texto: `Se guardó, pero una operación posterior falló: ${e}. Revisá el estado de los avisos.`, tipo: "error" };
          if (bloque) setMensajeBloque({ bloque, mensaje }); else setStatus({ text: mensaje.texto, kind: "error" });
        } else setMensajeEdicion({ texto: `No se pudo guardar: ${e}. Tus cambios siguen acá.`, tipo: "error" });
      } catch { setMensajeEdicion({ texto: `No se pudo confirmar el guardado: ${e}. Tus cambios siguen acá; reintentá para consultar el estado.`, tipo: "error" }); }
    } finally { saveLock.current = false; setSaving(false); }
  }, [cfg, pendiente, loadQibla, loadSchedule]);

  // Tras una operación del sync (merge de rezos / adopción de config remota):
  // releer config, horarios, qibla y stats — una sola fuente: el core.
  // Estados de la preferencia al llegar la config nueva:
  // - sin edición → la vista pasa a la config confirmada (borrador = guardada = core);
  // - con una edición abierta → `guardada` y la instantánea pasan a la config nueva (Cancelar restaura lo
  //   confirmado ahora), los demás bloques se actualizan y el borrador del bloque en edición se conserva.
  //   Si el otro dispositivo cambió ese mismo bloque, se avisa en la tarjeta que Guardar lo reemplaza con la edición.
  // - la lectura falla → se conserva todo como estaba (no se inventa un estado) y se avisa arriba de la página.
  const recargadoDeSync = useCallback(() => {
    invoke<Config>("get_config").then((c) => {
      const block = editandoRef.current, snapshot = snapshotRef.current;
      setGuardada(c);
      if (!block || !snapshot) { setCfg(c); return; }
      setSnapshotEdicion(c);
      setCfg(actual => actual ? conBloque(block, actual, c) : c);
      const cambioElBloque = JSON.stringify(conBloque(block, snapshot, c)) !== JSON.stringify(c);
      setMensajeEdicion({ texto: cambioElBloque
        ? "Llegaron cambios de otro dispositivo en esta sección; al guardar se reemplazan por tu edición."
        : "Llegaron cambios de otro dispositivo; tu edición se conserva.", tipo: "info" });
    }).catch((e) => setStatus({ text: `No se pudo leer la configuración sincronizada: ${e}`, kind: "error" }));
    void loadSchedule(); void loadQibla(); void loadStats();
  }, [loadSchedule, loadQibla, loadStats]);
  // El sync (también el del arranque) cambió config, lectura o registro: releer.
  useEffect(() => {
    if (!runtime?.google_sync) return;
    const un = listen("sync_aplicado", () => recargadoDeSync());
    return () => { void un.then((f) => f()).catch(() => {}); };
  }, [runtime?.google_sync, recargadoDeSync]);

  // Consulta automática en segundo plano: al enfocar o volver a la app (con throttle en core),
  // y subida inmediata al pasar a segundo plano si había cambios pendientes.
  useEffect(() => {
    if (!runtime?.google_sync) return;
    const alCambiarVisibilidad = () => {
      if (document.hidden) {
        void invoke("sync_flush").catch(() => {});
      } else {
        void invoke("sync_fondo").catch(() => {});
      }
    };
    const alEnfocar = () => {
      if (!document.hidden) {
        void invoke("sync_fondo").catch(() => {});
      }
    };
    void invoke("sync_fondo").catch(() => {});
    window.addEventListener("focus", alEnfocar);
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => {
      window.removeEventListener("focus", alEnfocar);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
    };
  }, [runtime?.google_sync]);

  // Estados de Más que no viven en el config (inicio automático, respaldo, actualizaciones).
  const estadoMas = useEstadoMas({ activo: page === "mas", android: isAndroid, plataformaConocida: !!runtime, googleSync: !!runtime?.google_sync });

  /* ── Ubicación como flujo ──────────────────────────────────────────────────
   * Estados de la edición de «Ubicación»: elegir método (ninguno desplegado) → un método elegido
   * (solo ese se despliega) con sus subestados: GPS midiendo/medido/error; Maps leyendo/punto/error
   * (dentro de GoogleMapsLocationPicker); coordenadas escritas a mano (NumberInput). La sugerencia por la
   * conexión (IP) es un enlace secundario con «Consultando…»/error. El resultado (ciudad, coordenadas y
   * precisión) se ve antes de guardar; la zona horaria es de solo lectura, con aviso solo si no coincide
   * con la del sistema. Mientras GPS o IP están en curso, Guardar queda deshabilitado (`ocupado`).
   * Las respuestas viejas se descartan con `editGeneration` (cancelar o empezar otra edición). */
  type MetodoUbic = "gps" | "maps" | "manual";
  const [metodoUbic, setMetodoUbic] = useState<MetodoUbic | null>(null);
  const [fuenteUbic, setFuenteUbic] = useState<{ fuente: "gps" | "ip" | "maps" | "manual"; detalle?: string } | null>(null);
  const [ubicMsg, setUbicMsg] = useState<Mensaje | null>(null);

  // Sugerencia de ubicación por IP (única pieza de red del spec)
  // Cadena de proveedores: si uno falla o no trae ciudad, se prueba el próximo.
  // Nota de precisión: la geolocalización de IP es a nivel subnet del ISP —
  // a veces devuelve el hub/nodo del proveedor (ej. Buenos Aires) en vez del
  // pueblo/ciudad. Es una *sugerencia*: la revisión manual es parte del diseño.
  const [detectando, setDetectando] = useState(false);
  const detectarPorIP = async () => {
    if (detectando || saveLock.current) return;
    const generation = editGeneration.current;
    setDetectando(true); setUbicMsg(null);
    try {
      type Rta = { city: string; lat: number; lon: number; tz: string; pais: string };
      const proveedores: { url: string; parse: (j: any) => Rta | null }[] = [
        { // ipwho.is — success explícito, lat/lon numéricos
          url: "https://ipwho.is/",
          parse: (j) =>
            j.success !== false && j.city
              ? { city: String(j.city), lat: Number(j.latitude), lon: Number(j.longitude), tz: String(j.timezone.id), pais: String(j.country) }
              : null,
        },
        { // geojs — json plano sin rate limit duro
          url: "https://get.geojs.io/v1/ip/geo.json",
          parse: (j) =>
            j.city
              ? { city: String(j.city), lat: Number(j.latitude), lon: Number(j.longitude), tz: String(j.timezone), pais: String(j.country) }
              : null,
        },
        { // ipapi.co — el original; a veces rate-limita (HTTP 429)
          url: "https://ipapi.co/json/",
          parse: (j) =>
            j.city && !j.error
              ? { city: String(j.city), lat: Number(j.latitude), lon: Number(j.longitude), tz: String(j.timezone), pais: String(j.country_name) }
              : null,
        },
      ];
      let rta: Rta | null = null;
      let ultimoError: unknown = null;
      for (const p of proveedores) {
        try {
          if (generation !== editGeneration.current) return;
          const controller = new AbortController(); ipController.current = controller;
          const timer = window.setTimeout(() => controller.abort(), 10000);
          try {
            const res = await fetch(p.url, { signal: controller.signal });
            if (!res.ok) throw new Error("HTTP " + res.status);
            const parsed = p.parse(await res.json());
            if (parsed && Number.isFinite(parsed.lat) && Math.abs(parsed.lat) <= 90 && Number.isFinite(parsed.lon) && Math.abs(parsed.lon) <= 180 && parsed.tz && parsed.tz !== "undefined") {
              new Intl.DateTimeFormat("es", { timeZone: parsed.tz }).format();
              rta = parsed; break;
            }
          } finally { window.clearTimeout(timer); }
        } catch (e) { ultimoError = e; }
      }
      if (generation !== editGeneration.current) return;
      if (!rta) throw (ultimoError ?? new Error("ningún proveedor devolvió ciudad"));
      if (!cfg) throw new Error("config aún sin cargar");
      // Las coordenadas dejan de ser las del GPS: se retira el distintivo de precisión.
      setGpsAccuracy(null);
      upd({
        city: rta.city,
        lat: Number.isFinite(rta.lat) ? rta.lat : cfg.lat,
        lon: Number.isFinite(rta.lon) ? rta.lon : cfg.lon,
        tz: rta.tz || cfg.tz,
      });
      setFuenteUbic({ fuente: "ip", detalle: rta.pais });
    } catch (e) {
      if (generation !== editGeneration.current) return;
      setUbicMsg({ texto: `No se pudo sugerir por la conexión: ${e}. Probá con el GPS, un punto de Google Maps o las coordenadas.`, tipo: "error" });
    } finally {
      if (generation === editGeneration.current) setDetectando(false);
    }
  };

  const [localizando, setLocalizando] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);

  const obtenerUbicacionGPS = async () => {
    if (localizando || detectando || saveLock.current) return;
    const generation = editGeneration.current;
    setLocalizando(true); setUbicMsg(null);
    setGpsAccuracy(null);
    try {
      if (isAndroid) {
        const res = await invoke<{ lat: number; lon: number; accuracy: number; city: string }>("get_device_location");
        if (generation !== editGeneration.current) return;
        const lat = +res.lat.toFixed(6);
        const lon = +res.lon.toFixed(6);
        const acc = Math.round(res.accuracy);
        setGpsAccuracy(acc);
        upd({
          lat,
          lon,
          ...(res.city ? { city: res.city } : {}),
        });
        setFuenteUbic({ fuente: "gps" });
      } else {
        if (!navigator.geolocation) {
          throw new Error("Geolocalización no disponible en este dispositivo");
        }
        await new Promise<void>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              if (generation !== editGeneration.current) return resolve();
              const lat = +pos.coords.latitude.toFixed(6);
              const lon = +pos.coords.longitude.toFixed(6);
              const acc = Math.round(pos.coords.accuracy);
              setGpsAccuracy(acc);
              upd({ lat, lon });
              setFuenteUbic({ fuente: "gps" });
              resolve();
            },
            (err) => reject(new Error(err.message || "No se pudo obtener la posición")),
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
          );
        });
      }
    } catch (e: any) {
      if (generation !== editGeneration.current) return;
      const msg = typeof e === "string" ? e : e?.message || String(e);
      setUbicMsg({ texto: `No se pudo medir con el GPS: ${msg}`, tipo: "error" });
    } finally {
      if (generation === editGeneration.current) setLocalizando(false);
    }
  };

  if (!cfg) return <div className="carga-inicial">{configError ? <div role="alert"><p>No se pudo cargar la configuración.</p><pre className="pre-ajustado">{configError}</pre><button className="secondary-button" onClick={() => window.location.reload()}>Reintentar</button></div> : <span className="cargando" role="status"><span className="spinner" aria-hidden="true" />Cargando configuración…</span>}</div>;

  const upd = (patch: Partial<Config>) => { if (!saveLock.current) setCfg(current => current ? { ...current, ...patch } : current); };
  const updAudio = (patch: Partial<Config["audio"]>) => { if (!saveLock.current) setCfg(current => current ? { ...current, audio: { ...current.audio, ...patch } } : current); };

  const limpiarEdicion = () => {
    setStatus(null); setMensajeEdicion(null); setMensajeBloque(null); setUbicMsg(null);
    setGpsAccuracy(null); setLocalizando(false); setMetodoUbic(null); setFuenteUbic(null);
  };
  const iniciarEdicion = (block: BloqueEdicion) => {
    if (editando || saveLock.current) return;
    editGeneration.current++;
    limpiarEdicion(); setGuardadoReciente(null);
    setSnapshotEdicion(cfg); setEditando(block);
  };
  const cancelarEdicion = () => {
    if (saveLock.current) return;
    editGeneration.current++; ipController.current?.abort(); setDetectando(false);
    limpiarEdicion();
    if (snapshotEdicion && editando) {
      // La pausa no es parte del borrador: se conserva la vigente.
      setCfg((actual) => actual ? conBloque(editando, snapshotEdicion, actual) : actual);
    }
    setEditando(null);
    setSnapshotEdicion(null);
  };

  const paginaEdicion: Page | null = editando ? PAGINA_BLOQUE[editando] : null;
  const irAEdicion = () => {
    if (!paginaEdicion) return;
    const i = pilaEf.indexOf(paginaEdicion);
    const raiz = mobile ? RAIZ_MOVIL : RAIZ_ESCRITORIO;
    navegar(i >= 0 ? pilaEf.slice(0, i + 1) : raiz.has(paginaEdicion) ? [paginaEdicion] : ["mas", paginaEdicion]);
  };
  const edicionCtx: EdicionContexto = {
    editando, pendiente, guardando: saving, ocupado: detectando || localizando, mensajeEdicion, mensajeBloque, guardadoReciente,
    iniciar: iniciarEdicion, cancelar: cancelarEdicion, guardar: () => void save(), irAEdicion,
  };

  const calendar = cfg.calendar ?? { adjustment_days: 0 };
  const hoy = schedule?.date ?? "";
  const appearance = cfg.appearance ?? DEFAULT_APPEARANCE;
  const masLabel = mobile ? "Más" : "Configuración";
  const titulo = (p: Page) => p === "mas" ? masLabel : TITULOS[p];
  const pageTitle = titulo(page);
  const pausaActiva = enPausa(cfg.follow_up.paused_until, hoy);
  // Pausa: consultando mientras no se sabe el día de hoy (no se decide si sigue vigente).
  const valorPausa: ValorFila = !hoy ? (scheduleError ? errorFila("No se pudo confirmar el día de hoy") : consultando)
    : pausaActiva ? valor(`Hasta el ${fechaVuelta(cfg.follow_up.paused_until!)}`) : valor("No");

  // Contenido de cada página, igual en el celular y en escritorio.
  const coordsCambiaron = !!snapshotEdicion && (snapshotEdicion.lat !== cfg.lat || snapshotEdicion.lon !== cfg.lon);
  const ubicOcupada = detectando || localizando;
  const METODOS: { id: MetodoUbic; titulo: string; desc: string; Icon: LucideIcon; recomendado?: boolean }[] = [
    { id: "gps", titulo: isAndroid ? "Usar el GPS del teléfono" : "Usar la ubicación del dispositivo", desc: isAndroid ? "La más precisa. Se pide permiso una vez." : "Si el sistema la ofrece; si no, elegí otro método.", Icon: Navigation, recomendado: isAndroid },
    { id: "maps", titulo: "Pegar un punto de Google Maps", desc: "Un enlace de Compartir o las coordenadas copiadas.", Icon: MapIcon },
    { id: "manual", titulo: "Escribir las coordenadas", desc: "Latitud y longitud en grados decimales.", Icon: Keyboard },
  ];
  const ajustes = PRAYERS.filter((p) => (cfg.offsets[p.toLowerCase() as keyof Config["offsets"]] ?? 0) !== 0);
  const signo = (n: number) => n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
  const avisoZona = zonaDistinta(cfg.tz)
    ? <div className="aviso aviso--atencion aviso--compacto" role="alert"><AlertTriangle size={18} aria-hidden="true" /><div className="aviso__cuerpo"><p className="aviso__titulo">La zona horaria no coincide</p><p className="aviso__texto">Los horarios se calculan para {cfg.city || "esta ubicación"} ({cfg.tz}), pero se muestran en la hora de este equipo ({TZ_SISTEMA}). Si viajaste, cambiá la zona del sistema.</p></div></div>
    : null;

  const ubicacionYCalculo = <>
    <TarjetaPref bloque="ubicacion" titulo="Ubicación"
      lectura={<><dl className="prefs">
        <PrefFila rotulo="Ciudad">{cfg.city || "Sin configurar"}</PrefFila>
        <PrefFila rotulo="Coordenadas">{cfg.lat.toFixed(4)}, {cfg.lon.toFixed(4)}</PrefFila>
        <PrefFila rotulo="Zona horaria">{cfg.tz}</PrefFila>
      </dl>{avisoZona}</>}
      edicion={<div className="editor-pref">
        <fieldset className="metodos" disabled={ubicOcupada}>
          <legend>¿Cómo querés fijar la ubicación?</legend>
          {METODOS.map(m => <div key={m.id} className={"metodo" + (metodoUbic === m.id ? " elegido" : "")}>
            <label className="metodo-cab">
              <input type="radio" name="metodo-ubicacion" checked={metodoUbic === m.id} onChange={() => { setMetodoUbic(m.id); setUbicMsg(null); }} />
              <m.Icon size={20} className="fila__icono" aria-hidden="true" />
              <span className="fila__cuerpo"><span className="fila__rotulo">{m.titulo}{m.recomendado && <span className="etiqueta etiqueta--oro">Recomendado</span>}</span><span className="fila__nota">{m.desc}</span></span>
            </label>
            {metodoUbic === m.id && <div className="metodo-detalle">
              {m.id === "gps" && <button type="button" className="boton boton--secundario" disabled={ubicOcupada} onClick={obtenerUbicacionGPS}>{localizando ? <><span className="spinner" aria-hidden="true" />Midiendo…</> : <><LocateFixed size={16} aria-hidden="true" />{fuenteUbic?.fuente === "gps" ? "Volver a medir" : "Medir ahora"}</>}</button>}
              {m.id === "maps" && <GoogleMapsLocationPicker current={{ lat: cfg.lat, lon: cfg.lon }} disabled={ubicOcupada} onUse={(point) => { setGpsAccuracy(null); upd(point); setFuenteUbic({ fuente: "maps" }); }} />}
              {m.id === "manual" && <div className="fila-campos">
                <div className="campo"><label className="rot" htmlFor="ubic-lat">Latitud</label><NumberInput id="ubic-lat" disabled={ubicOcupada} min={-90} max={90} step="0.000001" fallback={0} unidad="°" mostrarRango value={cfg.lat} onChange={(lat) => { setGpsAccuracy(null); upd({ lat: lat === "" ? 0 : lat }); setFuenteUbic({ fuente: "manual" }); }} /></div>
                <div className="campo"><label className="rot" htmlFor="ubic-lon">Longitud</label><NumberInput id="ubic-lon" disabled={ubicOcupada} min={-180} max={180} step="0.000001" fallback={0} unidad="°" mostrarRango value={cfg.lon} onChange={(lon) => { setGpsAccuracy(null); upd({ lon: lon === "" ? 0 : lon }); setFuenteUbic({ fuente: "manual" }); }} /></div>
              </div>}
            </div>}
          </div>)}
        </fieldset>
        <button type="button" className="boton boton--texto" disabled={ubicOcupada} onClick={detectarPorIP}>{detectando ? <><span className="spinner" aria-hidden="true" />Consultando la conexión…</> : <><LocateFixed size={16} aria-hidden="true" />O sugerir por la conexión</>}</button>
        {ubicMsg && <Aviso mensaje={ubicMsg} compacto />}
        {coordsCambiaron && <div className="aviso aviso--exito resultado-ubicacion" role="status">
          <MapPin size={18} aria-hidden="true" />
          <div className="aviso__cuerpo">
            <p className="aviso__titulo">{cfg.city || "Sin nombre"}{fuenteUbic?.detalle ? `, ${fuenteUbic.detalle}` : ""}</p>
            <p className="aviso__texto">{cfg.lat.toFixed(4)}, {cfg.lon.toFixed(4)}{gpsAccuracy != null ? ` · precisión ±${gpsAccuracy} m` : ""}{fuenteUbic?.fuente === "ip" ? " · sugerencia por la conexión: revisá que sea tu ciudad" : ""}</p>
          </div>
        </div>}
        <div className="campo"><label className="rot" htmlFor="ubic-ciudad">Nombre que se muestra</label><input id="ubic-ciudad" disabled={ubicOcupada} value={cfg.city} onChange={(e) => upd({ city: e.target.value })} /></div>
        <dl className="prefs"><PrefFila rotulo="Zona horaria">{cfg.tz}</PrefFila></dl>
        {avisoZona ?? <p className="ayuda-campo">La zona horaria se toma de la sugerencia por la conexión; el cálculo usa la hora del sistema.</p>}
      </div>}
    />
    <TarjetaPref bloque="calculo" titulo="Cálculo"
      lectura={<dl className="prefs">
        <PrefFila rotulo="Método">{METODO_NOMBRE[cfg.method] ?? cfg.method}</PrefFila>
        <PrefFila rotulo="Asr">{MADHAB_NOMBRE[cfg.madhab] ?? cfg.madhab}</PrefFila>
        <PrefFila rotulo="Ajustes">{ajustes.length ? ajustes.map(p => `${p} ${signo(cfg.offsets[p.toLowerCase() as keyof Config["offsets"]])}`).join(" · ") : "Ninguno"}</PrefFila>
        <PrefFila rotulo="Latitud alta">{LATITUD_NOMBRE[cfg.highLatRule] ?? cfg.highLatRule}</PrefFila>
      </dl>}
      edicion={<div className="editor-pref">
        <div className="campo"><label className="rot" htmlFor="calc-metodo">Método</label><select id="calc-metodo" value={cfg.method} onChange={(e) => upd({ method: e.target.value })}>{METHOD_OPTIONS.map((m) => <option key={m} value={m}>{METODO_NOMBRE[m] ?? m}</option>)}</select></div>
        <fieldset className="grupo-chips"><legend>Asr</legend><div className="chips">{MADHAB_OPTIONS.map((m) => <button type="button" key={m} className="chip" aria-pressed={cfg.madhab === m} onClick={() => upd({ madhab: m })}>{MADHAB_NOMBRE[m]}</button>)}</div></fieldset>
        <div className="campo"><label className="rot" htmlFor="calc-latitud">Regla de latitud alta</label><select id="calc-latitud" value={cfg.highLatRule} onChange={(e) => upd({ highLatRule: e.target.value })}>{HIGH_LAT_OPTIONS.map((m) => <option key={m} value={m}>{LATITUD_NOMBRE[m] ?? m}</option>)}</select></div>
        <fieldset className="grupo-ajustes"><legend>Ajuste por rezo</legend>
          <div className="grilla-5">{PRAYERS.map((p) => { const key = p.toLowerCase() as keyof Config["offsets"]; return <div className="campo" key={p}><label className="rot" htmlFor={`ajuste-${key}`}>{p}</label><NumberInput id={`ajuste-${key}`} step="1" min={-60} max={60} fallback={0} unidad="min" value={cfg.offsets[key] ?? 0} onChange={(val) => upd({ offsets: { ...cfg.offsets, [key]: val === "" ? 0 : val } })} /></div>; })}</div>
          <p className="ayuda-campo">Minutos, entre −60 y +60. Para igualar el horario de tu mezquita.</p>
        </fieldset>
      </div>}
    />
  </>;

  const preavisoTexto = cfg.notice.minutes_before === 0 ? "Desactivado" : `${cfg.notice.minutes_before} min antes`;
  const avisos = <>
    {isAndroid && <AndroidAlerts />}
    <ul className="lista lista-mas">
      <FilaNav Icon={BellOff} label="Pausa de avisos" valor={valorPausa} onClick={() => abrir("pausa")} />
    </ul>
    <TarjetaPref bloque="adhan" titulo="Sonido por rezo" alCancelar={() => { invoke("stop_alert").catch(() => {}); }}
      descripcion={isAndroid ? "Los avisos se programan en Android al guardar." : "Los avisos funcionan con la ventana cerrada."}
      lectura={<PrayerAlertsSettings previewAvailable={runtime?.audio_preview ?? false} audio={cfg.audio} editing={editando === "adhan"} onChange={updAudio} />}
      edicion={<PrayerAlertsSettings previewAvailable={runtime?.audio_preview ?? false} audio={cfg.audio} editing={editando === "adhan"} onChange={updAudio} />}
    />
    <TarjetaPref bloque="preaviso" titulo="Preaviso y recordatorio"
      lectura={<dl className="prefs">
        <PrefFila rotulo="Preaviso">{preavisoTexto}</PrefFila>
        <PrefFila rotulo="«¿Ya rezaste?»">{cfg.follow_up.reminder ? `${cfg.follow_up.minutes} min después` : "Desactivado"}</PrefFila>
      </dl>}
      edicion={<div className="editor-pref">
        <div className="campo"><label className="rot" htmlFor="preaviso-min">Preaviso antes del horario</label><NumberInput id="preaviso-min" min={0} max={120} step={1} fallback={0} unidad="min" stepper mostrarRango ayuda="0 lo desactiva." value={cfg.notice.minutes_before} onChange={(val) => upd({ notice: { minutes_before: val === "" ? 0 : val } })} /></div>
        <label className="fila-switch">
          <span className="fila__cuerpo"><span className="fila__rotulo">Preguntar «¿Ya rezaste?»</span><span className="fila__nota">Si el rezo sigue sin marcar.</span></span>
          <input type="checkbox" className="switch" checked={cfg.follow_up.reminder} onChange={(e) => upd({ follow_up: { ...cfg.follow_up, reminder: e.target.checked } })} />
        </label>
        {cfg.follow_up.reminder && <div className="campo"><label className="rot" htmlFor="recordatorio-min">Cuánto después del horario</label><NumberInput id="recordatorio-min" min={5} max={120} step={1} fallback={15} unidad="min" stepper mostrarRango value={cfg.follow_up.minutes} onChange={(val) => upd({ follow_up: { ...cfg.follow_up, minutes: val === "" ? 15 : val } })} /></div>}
      </div>}
      pie={<details className="detalles"><summary>Cómo funcionan</summary>
        <p>El preaviso es una notificación aparte, antes del horario.</p>
        <p>El recordatorio es un aviso suave, sin Adhan, si el rezo sigue sin marcar. Se omite si ya lo marcaste, si pasaron más de 10 minutos de su hora o si empezó el rezo siguiente.</p>
      </details>}
    />
  </>;
  const calendario = scheduleError ? <ResourceError message={scheduleError} onRetry={loadSchedule} /> : hoy ? <IslamicCalendar today={hoy} config={calendar} onChange={(calendar) => upd({ calendar })} /> : <p className="cargando" role="status"><span className="spinner" aria-hidden="true" />Consultando la fecha local…</p>;
  // Versión: confirmada por el core, consultando o desconocida (nunca un número fijo presentado como real).
  const versionCorta = verActual ? `v${verActual}` : verError ? "Versión desconocida" : "";

  /* ── Más / Configuración: grupos como datos ───────────────────────────────
   * Cada fila muestra su estado real (ValorFila: consultando / valor / error), no texto fijo.
   * Visibilidad por plataforma en los datos: «Práctica» solo en el celular (en escritorio está en la barra
   * lateral); Widgets solo en Android; Inicio automático solo en escritorio; Respaldo solo con credencial. */
  const progresoArabe = loadArabicProgress();
  const valorArabe = progresoArabe.savedIds.length || progresoArabe.masteredIds.length
    ? valor([progresoArabe.savedIds.length ? `${progresoArabe.savedIds.length} para repasar` : "", progresoArabe.masteredIds.length ? `${progresoArabe.masteredIds.length} aprendidas` : ""].filter(Boolean).join(" · "))
    : valor("Sin palabras guardadas");
  const versionFila: ValorFila = verActual ? valor(`Adhani ${verActual}`) : verError ? errorFila("Versión desconocida") : consultando;
  const grupos: { titulo: string; filas: { id: Destino; label: string; Icon: LucideIcon; valor: ValorFila }[] }[] = [
    ...(mobile ? [{ titulo: "Práctica", filas: [
      ...(GUIA_REZO ? [{ id: "guia" as Destino, label: "Guía del rezo", Icon: PersonStanding, valor: scheduleError ? errorFila("Sin horarios") : !schedule ? consultando : valor(schedule.next ? `Siguiente: ${schedule.next.name}` : "Paso a paso, por rezo") }] : []),
      { id: "qibla" as Destino, label: "Qibla", Icon: Compass, valor: qiblaError ? errorFila("No se pudo calcular") : qibla == null ? consultando : valor(`${Math.round(qibla)}° desde el norte`) },
      { id: "calendario" as Destino, label: "Calendario islámico", Icon: CalendarDays, valor: scheduleError ? errorFila("No se pudo consultar la fecha") : hoy ? valor(hijriLabel(hoy, calendar.adjustment_days)) : consultando },
      { id: "arabe" as Destino, label: "Árabe coránico", Icon: Languages, valor: valorArabe },
    ] }] : []),
    { titulo: "Rezos y avisos", filas: [
      { id: "horarios", label: "Ubicación y cálculo", Icon: MapPin, valor: editando === "ubicacion" || editando === "calculo" ? valor("Edición sin guardar", true) : valor(`${cfg.city || "Sin ubicación"} · ${METODO_NOMBRE[cfg.method] ?? cfg.method} · Asr ${cfg.madhab === "Hanafi" ? "Hanafí" : "Shafi’i"}`) },
      { id: "avisos", label: "Adhan y avisos", Icon: Bell, valor: editando === "adhan" || editando === "preaviso" ? valor("Edición sin guardar", true) : valor(pausaActiva ? "En pausa" : cfg.notice.minutes_before === 0 ? "Sonido por rezo · sin preaviso" : `Sonido por rezo · preaviso ${cfg.notice.minutes_before} min`) },
      { id: "pausa", label: "Pausa de avisos", Icon: BellOff, valor: valorPausa },
      { id: "ramadan", label: "Modo Ramadán", Icon: Moon, valor: editando === "ramadan" ? valor("Edición sin guardar", true) : valor(cfg.ramadan?.enabled ? `Activo · imsak ${cfg.ramadan.imsak_minutes} min antes` : "Desactivado") },
    ] },
    { titulo: "Aplicación", filas: [
      { id: "apariencia", label: "Apariencia", Icon: Palette, valor: editando === "apariencia" ? valor("Edición sin guardar", true) : valor(`${themes[appearance.theme]} · acento ${palettes[appearance.accent].name}`) },
      ...(isAndroid ? [{ id: "widgets" as Destino, label: "Widgets de inicio", Icon: LayoutGrid, valor: valor(`${widgetIntervalLabel(cfg.widget?.interval_minutes ?? 1)}${cfg.widget?.show_clock !== false ? " · con reloj" : ""}`) }] : []),
      ...(runtime && !isAndroid ? [{ id: "inicio" as Destino, label: "Inicio automático", Icon: Power, valor: estadoMas.inicio }] : []),
      ...(runtime?.google_sync ? [{ id: "respaldo" as Destino, label: "Respaldo y sincronización", Icon: Cloud, valor: estadoMas.respaldo }] : []),
      { id: "actualizaciones", label: "Actualizaciones", Icon: Download, valor: estadoMas.actualizacion },
      { id: "acerca", label: "Acerca de", Icon: Info, valor: versionFila },
    ] },
  ];
  const actualizacionNueva = estadoMas.actualizacion.estado === "valor" && !!estadoMas.actualizacion.destacado;

  const segmentoQuran = <div className="segmentado modo-quran" role="tablist" aria-label="Qur’an">
    {(Object.keys(QURAN_MODOS) as QuranModo[]).map(m => <button key={m} type="button" role="tab" aria-selected={quranModo === m} disabled={saving} onClick={() => setQuranModo(m)}>{QURAN_MODOS[m]}</button>)}
  </div>;

  const content = <>
    {status && <div className={`aviso ${status.kind === "ok" ? "aviso--exito" : "aviso--error"} aviso-global`} role={status.kind === "ok" ? "status" : "alert"}>
      <div className="aviso__cuerpo"><p className="aviso__texto">{status.text}</p></div>
      <button type="button" className="boton boton--icono boton--texto" aria-label="Cerrar mensaje" onClick={() => setStatus(null)}><X size={18} /></button>
    </div>}
    {page === "quran" && quranModo === "leer" && <QuranReader audioAvailable={runtime?.quran_audio ?? false} initialPosition={quranPedido} onOpenDictionary={lema => { setDiccPedido({ lema, n: Date.now() }); setQuranModo("diccionario"); }} />}
    {page === "quran" && quranModo === "diccionario" && <div className="page-stack"><Diccionario pedido={diccPedido} onOpenAyah={(sura, aya) => { setQuranPedido({ sura, aya, n: Date.now() }); setQuranModo("leer"); }} /></div>}
    {page === "quran" && quranModo === "aprender" && <div className="page-stack"><ArabicLearning audioAvailable={runtime ? runtime.quran_audio : undefined} onOpenAyah={(sura, aya) => { setQuranPedido({ sura, aya, n: Date.now() }); setQuranModo("leer"); }} /></div>}
    {/* La franja de pausa vive dentro de Hoy (prioridad: avisos de Android > pausa). */}
    {page === "hoy" && <Today schedule={schedule} scheduleError={scheduleError} onRetry={loadSchedule} qibla={qibla} qiblaError={qiblaError} android={isAndroid} pausedUntil={cfg.follow_up.paused_until} racha={stats?.racha_actual ?? null} onOpen={abrir} onMarked={() => { void loadSchedule(); void loadStats(); }}
      onGuia={GUIA_REZO ? prayer => { setGuiaPedido({ rezo: prayer.toLowerCase() as Rezo, n: Date.now() }); abrir("guia"); } : undefined} />}
    {page === "registro" && <div className="page-stack registro"><PrayerRegister schedule={schedule} stats={stats} statsLoading={statsLoading} statsError={statsError} onRetryStats={loadStats} /></div>}
    {page === "mas" && <div className="opciones">
      {mobile && <div className="marca-mas">
        <img src={logo} className="logo-mas" alt="" />
        <div className="marca-mas-texto">
          <h2>Adhani</h2>
          <span className="version-mas">{versionCorta}</span>
        </div>
      </div>}
      {grupos.map(grupo => <section key={grupo.titulo} className="grupo-mas" aria-labelledby={`grupo-${grupo.titulo}`}>
        <h2 className="grupo-opciones" id={`grupo-${grupo.titulo}`}>{grupo.titulo}</h2>
        <ul className="lista lista-mas">{grupo.filas.map(f => <FilaNav key={f.id} Icon={f.Icon} label={f.label} valor={f.valor} onClick={() => abrir(f.id)} />)}</ul>
      </section>)}
    </div>}
    {page === "calendario" && <div className="page-stack">{calendario}</div>}
    {page === "qibla" && <section className="qibla-detalle">
      {qiblaError ? <div role="alert"><p>No se pudo calcular la orientación: {qiblaError}</p><button className="secondary-button" onClick={() => void loadQibla()}>Reintentar</button></div>
        : qibla == null ? <p className="cargando" role="status"><span className="spinner" aria-hidden="true" />Calculando…</p>
        : <><svg className="qibla-rosa" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" /><text x="50" y="20" textAnchor="middle">N</text><path transform={`rotate(${qibla} 50 50)`} d="M50 16 L58 54 L50 47 L42 54 Z" /></svg><p className="qibla-grados">{Math.round(qibla)}°</p><p>Desde el norte geográfico, hacia el {cardinal(qibla)}.</p><p className="nota">Con una brújula, girá hasta ese rumbo. Desde {cfg.city || "tu ubicación"}.</p></>}
    </section>}
    {page === "horarios" && <div className="page-stack">{ubicacionYCalculo}</div>}
    {page === "avisos" && <div className="page-stack">{avisos}</div>}
    {page === "pausa" && <div className="page-stack"><PauseAlerts pausedUntil={cfg.follow_up.paused_until} today={hoy} disabled={saving} onChanged={(saved) => {
      // La pausa no es parte de ningún borrador: se adopta lo confirmado sin pisar una edición abierta.
      const c = saved as Config;
      setGuardada(c);
      setCfg(actual => actual && editandoRef.current ? { ...actual, follow_up: { ...actual.follow_up, paused_until: c.follow_up.paused_until } } : c);
      if (snapshotRef.current) setSnapshotEdicion({ ...snapshotRef.current, follow_up: { ...snapshotRef.current.follow_up, paused_until: c.follow_up.paused_until } });
      void loadSchedule();
    }} /></div>}
    {page === "ramadan" && <div className="page-stack"><RamadanSettings android={isAndroid} value={cfg.ramadan ?? DEFAULT_RAMADAN} onChange={(ramadan) => upd({ ramadan })} /></div>}
    {page === "apariencia" && <div className="page-stack"><AppearanceSettings value={appearance} onChange={(appearance) => upd({ appearance })} /></div>}
    {page === "widgets" && isAndroid && <div className="page-stack"><WidgetSettings value={cfg.widget ?? DEFAULT_WIDGET_CONFIG} onChange={(widget) => upd({ widget })} /></div>}
    {page === "inicio" && !isAndroid && <div className="page-stack"><section className="panel setting-panel"><div className="panel-heading"><div><h2>Inicio automático</h2><p>Abrir Adhani en la bandeja al iniciar sesión.</p></div></div><AutostartSettings /></section></div>}
    {page === "guia" && GUIA_REZO && <div className="page-stack"><GuiaRezo key={guiaPedido?.n ?? 0} rezoInicial={guiaPedido?.rezo} escuelaInicial={cfg?.method === "Jafari" || cfg?.method === "Tehran" ? "jafari" : cfg?.madhab === "Hanafi" ? "hanafi" : "shafii"} schedule={schedule} scheduleError={scheduleError} android={isAndroid} onMarked={() => { void loadSchedule(); void loadStats(); }} /></div>}
    {page === "respaldo" && runtime?.google_sync && <div className="page-stack"><GoogleSync recargado={recargadoDeSync} /></div>}
    {page === "actualizaciones" && <div className="page-stack">{isAndroid ? <AndroidUpdates /> : <DesktopUpdates />}</div>}
    {page === "acerca" && <div className="page-stack">
      <div className="acerca-branding">
        <img src={logo} className="logo-acerca" alt="Adhani" />
        <h2>Adhani</h2>
        <span className="version-acerca">{versionCorta}{verActual && isAndroid ? " para Android" : ""}</span>
      </div>
      <section className="tarjeta-pref"><div className="tp-cab"><h2>Archivo de configuración</h2></div><div className="tp-cuerpo"><dl className="prefs"><PrefFila rotulo="Ubicación" larga><code>{runtime?.config_path ?? "Consultando ubicación…"}</code></PrefFila><PrefFila rotulo="Compatibilidad">Formato del nodo</PrefFila></dl></div></section>
      <p className="nota">Cálculo local con PrayTimes; textos del Qur’an de Tanzil y traducción de Raúl González Bórnez.</p>
    </div>}
  </>;

  const volverLabel = origen === "mas" ? masLabel : origen ? `Volver a ${titulo(origen)}` : "";
  const header = page === "quran"
    ? <header className={quranModo === "leer" ? "topbar topbar-quran" : "topbar barra-app barra-aprender"}>
      <h1 className="visually-hidden">{pageTitle} · {QURAN_MODOS[quranModo]}</h1>
      {segmentoQuran}
      {/* En Leer, la barra del lector ocupa el resto (portal desde QuranReader). */}
      {quranModo === "leer" && <div id="quran-topbar-slot" className="quran-topbar-slot" />}
    </header>
    : <header className={"topbar barra-app" + (origen ? " barra-sub" : "") + (page === "hoy" ? " barra-hoy" : "")}>
      {page === "hoy" ? <>
          <div className="marca-hoy">
            {mobile && <img src={logo} className="logo-topbar" alt="" />}
            <div className="encabezado-hoy">
              <h1 className="fecha-civil">{hoy ? fechaLarga(hoy) : "Hoy"}</h1>
              {hoy && <p className="fecha-hijri">{hijriLabel(hoy, calendar.adjustment_days)}</p>}
            </div>
          </div>
          <span className="ciudad">{cfg.city}</span>
        </>
      : origen ? <><button type="button" className="boton-volver" disabled={saving} onClick={volver}><ChevronLeft size={22} aria-hidden="true" /><span>{volverLabel}</span></button><h1>{pageTitle}</h1></>
      : <h1>{pageTitle}</h1>}
    </header>;

  // Único pie global: el borrador abierto en otra página. Guardar y Cancelar viven en la tarjeta.
  const chipEdicion = editando && paginaEdicion !== page && <div className="chip-pendiente-pie">
    <div className="chip-pendiente" role="status">
      <span className="punto-oro" aria-hidden="true" />
      <span className="chip-pendiente-texto">Edición sin guardar · {NOMBRE_BLOQUE[editando]}</span>
      <button type="button" disabled={saving} onClick={irAEdicion}>Volver</button>
    </div>
  </div>;

  const main = <main className={"page-content" + (page === "quran" && quranModo === "leer" ? " page-quran" : "") + (page === "mas" ? " page-lista" : "")} id="main-content"><fieldset className="page-fields" disabled={saving}>{content}</fieldset></main>;
  const editandoAqui = !!editando && paginaEdicion === page;

  return (
    <EdicionCtx.Provider value={edicionCtx}>
    <div className={"App-root" + (mobile ? " mobile" : "") + (isAndroid ? " platform-android" : "") + (editandoAqui ? " editando" : "")}>
      {!mobile && <aside className="sidebar">
        <div className="brand"><img src={logo} className="logo" alt="" /><span>Adhani</span></div>
        <nav className="nav-main" aria-label="Navegación principal">
          {SIDEBAR.map(item => <NavItem key={item.id} item={item} activo={seccion === item.id} disabled={saving} onClick={() => irA(item.id)} />)}
          <span className="nav-grupo" id="nav-practica">Práctica</span>
          <div role="group" aria-labelledby="nav-practica" className="nav-main">
            {SIDEBAR_PRACTICA.map(item => <NavItem key={item.id} item={item} activo={seccion === item.id} disabled={saving} onClick={() => irA(item.id)} />)}
          </div>
        </nav>
        <div className="nav-bottom">
          <NavItem item={{ id: "mas", label: "Configuración", Icon: Settings }} activo={seccion === "mas"} disabled={saving} onClick={() => irA("mas")}
            extra={actualizacionNueva ? <span className="punto-oro nav-punto" aria-label="Hay una versión nueva" /> : null} />
          <span className="sidebar-version">{versionCorta}</span>
        </div>
      </aside>}
      <div className="workspace">
        {header}
        {main}
        <div id="quran-player-slot" />
        {chipEdicion}
        {mobile && <nav className="barra-inferior" aria-label="Secciones">
          {TABS.map(({ id, label, Icon }) => <button key={id} aria-current={seccion === id ? "page" : undefined} disabled={saving} onClick={() => irA(id)}><span className="icono-tab"><Icon size={22} strokeWidth={1.9} /></span><span>{label}</span></button>)}
        </nav>}
      </div>
    </div>
    </EdicionCtx.Provider>
  );
}

function NavItem({ item: { label, Icon }, activo, disabled, onClick, extra }: { item: ItemNav; activo: boolean; disabled: boolean; onClick: () => void; extra?: ReactNode }) {
  return <button className={"nav-item" + (activo ? " activa" : "")} aria-current={activo ? "page" : undefined} disabled={disabled} onClick={onClick}>
    <Icon size={17} strokeWidth={2} aria-hidden="true" /><span>{label}</span>{extra}
  </button>;
}

/** Fila de Más con su estado: consultando (spinner), valor (con punto dorado si hay algo nuevo) o error. */
function FilaNav({ Icon, label, valor, onClick }: { Icon: LucideIcon; label: string; valor: ValorFila; onClick: () => void }) {
  return <li><button type="button" className="fila fila-mas" onClick={onClick}>
    <Icon size={22} className="fila__icono" aria-hidden="true" />
    <span className="fila__cuerpo">
      <span className="fila__rotulo">{label}</span>
      {valor.estado === "consultando" ? <span className="fila__valor consultando"><span className="spinner" aria-hidden="true" />Consultando…</span>
        : valor.estado === "error" ? <span className="fila__valor error">{valor.texto}</span>
        : <span className="fila__valor">{valor.destacado && <span className="punto-oro" aria-hidden="true" />}{valor.texto}</span>}
    </span>
    <ChevronRight size={20} className="fila__chevron" aria-hidden="true" />
  </button></li>;
}

/// "YYYY-MM-DD" → "Miércoles 21 de octubre" para el encabezado del celular
function fechaLarga(iso: string): string {
  const texto = new Date(`${iso}T12:00:00`).toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function ResourceError({ message, onRetry }: { message: string; onRetry: () => Promise<void> }) {
  return <section className="panel" role="alert"><p>No se pudo consultar la información: {message}</p><button className="secondary-button" onClick={() => void onRetry()}>Reintentar</button></section>;
}
