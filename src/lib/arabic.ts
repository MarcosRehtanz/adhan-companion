import { invoke } from "@tauri-apps/api/core";
import { ARABIC_WORDS, type ArabicWord } from "../data/quran-arabic";

export interface ArabicProgress {
  savedIds: string[];
  masteredIds: string[];
  alphabetDone: string[];
  streak: number;
  lastActiveDate: string | null;
}

const STORAGE_KEY = "arabe.progreso.v1";

export const DEFAULT_ARABIC_PROGRESS: ArabicProgress = {
  savedIds: [],
  masteredIds: [],
  alphabetDone: [],
  streak: 0,
  lastActiveDate: null,
};

export function todayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function loadArabicProgress(): ArabicProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ARABIC_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<ArabicProgress>;
    return {
      savedIds: Array.isArray(parsed.savedIds) ? parsed.savedIds : [],
      masteredIds: Array.isArray(parsed.masteredIds) ? parsed.masteredIds : [],
      alphabetDone: Array.isArray(parsed.alphabetDone) ? parsed.alphabetDone : [],
      streak: typeof parsed.streak === "number" ? parsed.streak : 0,
      lastActiveDate: typeof parsed.lastActiveDate === "string" ? parsed.lastActiveDate : null,
    };
  } catch {
    return { ...DEFAULT_ARABIC_PROGRESS };
  }
}

/**
 * Persiste el progreso en `localStorage`. Devuelve `true` solo si la escritura
 * se confirmó; `false` si el almacenamiento no está disponible o está lleno
 * (cuota, modo privado). No lanza: los llamadores que no miran el resultado
 * siguen funcionando, y los que muestran «Guardada»/«Aprendida» deben avisar
 * cuando devuelve `false`, porque el cambio queda solo en memoria.
 */
export function saveArabicProgress(progress: ArabicProgress): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

/** Actualiza la racha diaria cuando el usuario interactúa con una lección o repaso. */
export function recordArabicActivity(prev: ArabicProgress, now = new Date()): ArabicProgress {
  const today = todayIsoDate(now);
  if (prev.lastActiveDate === today) return prev;
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = todayIsoDate(yesterdayDate);
  const nextStreak = prev.lastActiveDate === yesterday ? Math.max(1, prev.streak + 1) : 1;
  return { ...prev, streak: nextStreak, lastActiveDate: today };
}

/** Selección determinista diaria sobre las palabras principales del banco. */
export function getWordOfTheDay(now = new Date()): { word: ArabicWord; index: number; total: number } {
  const pool = ARABIC_WORDS.filter((w) => w.category !== "gramatica");
  const dayNumber = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  const index = ((dayNumber % pool.length) + pool.length) % pool.length;
  return { word: pool[index], index: index + 1, total: pool.length };
}

/** Normaliza texto árabe quitando vocales (harakat) y unificando alef para búsqueda en el lector. */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[^\u0621-\u064A]/g, "")
    .trim();
}

export function findArabicWordForToken(token: string): ArabicWord | null {
  const norm = normalizeArabic(token);
  if (!norm || norm.length < 2) return null;
  for (const w of ARABIC_WORDS) {
    if (normalizeArabic(w.ar) === norm) return w;
    if (w.matchForms?.some((f) => normalizeArabic(f) === norm)) return w;
  }
  // Intenta quitar prefijo 'و' (y) o 'ف' (entonces) o 'ب' (con) común en el texto coránico.
  if (norm.length > 3 && (norm.startsWith("و") || norm.startsWith("ف") || norm.startsWith("ب") || norm.startsWith("ل"))) {
    const withoutPrefix = norm.slice(1);
    for (const w of ARABIC_WORDS) {
      if (normalizeArabic(w.ar) === withoutPrefix) return w;
      if (w.matchForms?.some((f) => normalizeArabic(f) === withoutPrefix)) return w;
    }
  }
  return null;
}

export function canSpeakArabic(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speakArabic(text: string): boolean {
  if (!canSpeakArabic()) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "ar-SA";
    utter.rate = 0.85;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

let activeAudio: HTMLAudioElement | null = null;

export async function playArabicAudio(text: string): Promise<boolean> {
  const clean = text.trim();
  if (!clean) return false;

  // 1. En escritorio, reproducir directamente con el motor nativo Rust (rodio + caché local)
  try {
    await invoke("play_arabic_word", { text: clean });
    return true;
  } catch (err) {
    if (String(err) !== "use_web") {
      return false;
    }
  }

  // Detener cualquier audio web en curso
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // Ignorar errores de corte
    }
    activeAudio = null;
  }

  // 2. En Android / WebView, intentar reproducción vía HTML5 Audio o SpeechSynthesis
  try {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=ar&client=tw-ob&q=${encodeURIComponent(clean)}`;
    const audio = new Audio(url);
    activeAudio = audio;

    return await new Promise<boolean>((resolve) => {
      let resolved = false;
      const cleanup = () => {
        audio.removeEventListener("ended", onEnd);
        audio.removeEventListener("error", onError);
      };
      const onEnd = () => {
        if (!resolved) {
          resolved = true;
          cleanup();
          resolve(true);
        }
      };
      const onError = () => {
        if (!resolved) {
          resolved = true;
          cleanup();
          // Fallback a SpeechSynthesis si la red falla o está sin conexión
          const ok = speakArabic(clean);
          resolve(ok);
        }
      };

      audio.addEventListener("ended", onEnd);
      audio.addEventListener("error", onError);

      audio.play().catch(() => {
        if (!resolved) {
          resolved = true;
          cleanup();
          const ok = speakArabic(clean);
          resolve(ok);
        }
      });
    });
  } catch {
    return speakArabic(clean);
  }
}
