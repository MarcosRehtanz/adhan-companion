import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  BookOpen,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  LoaderCircle,
  RotateCw,
  Star,
  Volume2,
} from "lucide-react";
import {
  ARABIC_ALPHABET,
  ARABIC_HARAKAT,
  ARABIC_WORDS,
  CATEGORY_LABELS,
  type ArabicLetter,
  type ArabicWord,
  type WordCategory,
} from "../data/quran-arabic";
import {
  findArabicWordForToken,
  getWordOfTheDay,
  loadArabicProgress,
  playArabicAudio,
  recordArabicActivity,
  saveArabicProgress,
  type ArabicProgress,
} from "../lib/arabic";
import type { AudioState } from "../lib/quran-audio-state";
import "../styles/quran-arabe.css";

/**
 * Estados y transiciones del módulo «Árabe coránico»:
 * - Fuente de verdad del corpus: `src/data/quran-arabic.ts` (offline, estático).
 * - Persistencia del usuario: `localStorage` (`arabe.progreso.v1`), cargada al montar y guardada en cada cambio.
 * - Vistas principales (`tab`, control `.segmentado`):
 *   1. `"hoy"` (portada): la palabra determinista del día con jerarquía (palabra, transliteración, significado,
 *      raíz y aleya de ejemplo con la palabra resaltada), una línea de métricas con colores de marca (dominadas en
 *      acento, racha en dorado, «a repasar» neutro) y [Repasar] dentro de la primera pantalla. La Ruta es una fila.
 *   2. `"ruta"` (Ruta de estudio): niveles progresivos (Nivel 0 Alfabeto/Harakat, Nivel 1 Salat, Nivel 2 Frecuentes, Nivel 3 Gramática). Cada nivel despliega su contenido y permite marcar dominio o guardar para repasar.
 *   3. `"repaso"` (Flashcards): mazo filtrable (todas, salat, frecuentes, guardadas). Estado vacío explícito si
 *      «Guardadas» no tiene tarjetas y estado de sesión completada. La tarjeta tiene dos estados:
 *      - `frente` (`flipped = false`): palabra, altavoz y [Mostrar significado]. **No hay calificaciones**: no se
 *        puede calificar sin dar vuelta la tarjeta;
 *      - `dorso`: significado, raíz, aleya y las tres calificaciones, con el foco inicial en «Dudosa» (la central y
 *        la menos costosa si se toca por error). «A repasar» reencola al final de la sesión, «Dudosa» avanza sin
 *        marcar dominio y «Dominada» registra dominio y racha. Calificar pasa a la siguiente tarjeta por el frente.
 * - Guardado del progreso: si `saveArabicProgress` no confirma la escritura, el cambio queda en
 *   memoria (los botones siguen diciendo «Guardada»/«Aprendida») y se muestra un aviso con
 *   «Reintentar»; el aviso se retira cuando una escritura posterior se confirma.
 * - «Escuchar aleya» de la palabra del día (`ayahAudio`), solo si el core declara `quran_audio`
 *   (`runtime_info`, o la prop `audioAvailable` si el padre ya lo sabe):
 *   `idle` → `checking` (consulta `quran_audio_status`) → `confirm` si hay una recitación del
 *   lector sonando, en pausa o cargando en otra aleya (no se corta sin confirmar) → `loading`
 *   mientras el core arranca `play_single` y la fase sea `loading` → `idle`.
 *   Un fallo de consulta, de arranque o una fase `error` del core vuelve a `idle` con el mensaje.
 *   Mientras la plataforma es desconocida o no tiene audio, el botón no se muestra.
 */

type TabId = "hoy" | "ruta" | "repaso";
type DeckFilter = "all" | "salat" | "frecuente" | "saved";
type LevelId = "alphabet" | WordCategory;

type AyahAudio =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "confirm"; current: { sura: number; aya: number } }
  | { kind: "loading" };

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export interface ArabicLearningProps {
  initialTab?: TabId;
  /** Si el padre ya sabe si hay audio del Qur'an; si falta, se consulta `runtime_info`. */
  audioAvailable?: boolean;
  onOpenAyah?: (sura: number, aya: number) => void;
}

export function ArabicLearning({ initialTab = "hoy", onOpenAyah, audioAvailable }: ArabicLearningProps) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [progress, setProgress] = useState<ArabicProgress>(() => loadArabicProgress());
  const [speechNotice, setSpeechNotice] = useState("");
  const [playingAudio, setPlayingAudio] = useState<string | null>(null);

  // Ruta de estudio
  const [openLevel, setOpenLevel] = useState<LevelId | null>("salat");
  const [alphabetSubtab, setAlphabetSubtab] = useState<"letters" | "harakat">("letters");
  const [selectedLetter, setSelectedLetter] = useState<ArabicLetter>(ARABIC_ALPHABET[5]); // Ḥāʾ por defecto

  // Repaso (Flashcards)
  const [deckFilter, setDeckFilter] = useState<DeckFilter>("all");
  const [sessionQueue, setSessionQueue] = useState<string[]>([]);
  const [sessionDone, setSessionDone] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // Foco: al dar vuelta, en «Dudosa»; al pasar a la tarjeta siguiente, en «Mostrar significado» (si venía del teclado).
  const doubtfulButton = useRef<HTMLButtonElement>(null);
  const revealButton = useRef<HTMLButtonElement>(null);
  const gradedByKeyboard = useRef(false);
  useEffect(() => {
    if (flipped) doubtfulButton.current?.focus();
    else if (gradedByKeyboard.current) { gradedByKeyboard.current = false; revealButton.current?.focus(); }
  }, [flipped]);

  // null = sin fallos; texto = el último guardado no se confirmó
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    setSaveError(saveArabicProgress(progress)
      ? null
      : "No se pudo guardar tu progreso en este dispositivo. Los cambios se ven acá, pero se perderán al cerrar la app.");
  }, [progress]);
  function retrySave() {
    setSaveError(saveArabicProgress(progress) ? null : "Sigue sin poder guardarse el progreso en este dispositivo.");
  }

  // Disponibilidad del audio del Qur'an: null = consultando (el botón no se muestra)
  const [quranAudio, setQuranAudio] = useState<boolean | null>(audioAvailable ?? null);
  useEffect(() => {
    if (audioAvailable !== undefined) { setQuranAudio(audioAvailable); return; }
    let active = true;
    invoke<{ quran_audio?: boolean }>("runtime_info")
      .then((info) => { if (active) setQuranAudio(info.quran_audio === true); })
      .catch(() => { if (active) setQuranAudio(false); });
    return () => { active = false; };
  }, [audioAvailable]);
  const [ayahAudio, setAyahAudio] = useState<AyahAudio>({ kind: "idle" });
  const [ayahAudioError, setAyahAudioError] = useState("");
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const wod = useMemo(() => getWordOfTheDay(), []);

  const toReviewCount = useMemo(() => {
    const masteredSet = new Set(progress.masteredIds);
    const savedPending = progress.savedIds.filter((id) => !masteredSet.has(id)).length;
    return savedPending > 0
      ? savedPending
      : ARABIC_WORDS.filter((w) => !masteredSet.has(w.id)).length;
  }, [progress.masteredIds, progress.savedIds]);

  const byCategory = useMemo(() => {
    return {
      salat: ARABIC_WORDS.filter((w) => w.category === "salat"),
      frecuente: ARABIC_WORDS.filter((w) => w.category === "frecuente"),
      gramatica: ARABIC_WORDS.filter((w) => w.category === "gramatica"),
    };
  }, []);

  function updateProgress(updater: (prev: ArabicProgress) => ArabicProgress, countActivity = false) {
    setProgress((prev) => {
      const next = updater(prev);
      return countActivity ? recordArabicActivity(next) : next;
    });
  }

  function toggleSaved(wordId: string) {
    updateProgress((prev) => {
      const exists = prev.savedIds.includes(wordId);
      return {
        ...prev,
        savedIds: exists ? prev.savedIds.filter((id) => id !== wordId) : [...prev.savedIds, wordId],
      };
    });
  }

  function toggleMastered(wordId: string) {
    updateProgress((prev) => {
      const exists = prev.masteredIds.includes(wordId);
      return {
        ...prev,
        masteredIds: exists ? prev.masteredIds.filter((id) => id !== wordId) : [...prev.masteredIds, wordId],
      };
    }, true);
  }

  function toggleLetterDone(letterId: string) {
    updateProgress((prev) => {
      const exists = prev.alphabetDone.includes(letterId);
      return {
        ...prev,
        alphabetDone: exists
          ? prev.alphabetDone.filter((id) => id !== letterId)
          : [...prev.alphabetDone, letterId],
      };
    }, true);
  }

  async function handleSpeak(text: string) {
    setSpeechNotice("");
    setPlayingAudio(text);
    try {
      const ok = await playArabicAudio(text);
      if (!ok) {
        setSpeechNotice("No se pudo reproducir la pronunciación; verificá la conexión de audio.");
      }
    } catch {
      setSpeechNotice("Error al reproducir el audio.");
    } finally {
      setPlayingAudio(null);
    }
  }

  /** Pide escuchar la aleya de ejemplo; si una recitación del lector está activa, pide confirmación. */
  async function requestAyah(sura: number, aya: number) {
    if (ayahAudio.kind !== "idle") return;
    setAyahAudioError("");
    setAyahAudio({ kind: "checking" });
    try {
      const st = await invoke<AudioState>("quran_audio_status", { sura });
      if (!mounted.current) return;
      const busy = st.position && ["playing", "paused", "loading"].includes(st.phase);
      if (busy && st.position && !(st.position.sura === sura && st.position.aya === aya)) {
        setAyahAudio({ kind: "confirm", current: st.position });
        return;
      }
    } catch (e) {
      if (!mounted.current) return;
      setAyahAudio({ kind: "idle" });
      setAyahAudioError(`No se pudo consultar el audio del Qur’an: ${String(e)}`);
      return;
    }
    await playAyah(sura, aya);
  }

  /** Arranca `play_single` y mantiene «Cargando…» hasta que el core deja la fase `loading`. */
  async function playAyah(sura: number, aya: number) {
    setAyahAudioError("");
    setAyahAudio({ kind: "loading" });
    try {
      await invoke("quran_audio_control", { action: "play_single", sura, aya });
      for (let i = 0; i < 30 && mounted.current; i++) {
        const st = await invoke<AudioState>("quran_audio_status", { sura });
        const ours = st.position?.sura === sura && st.position?.aya === aya;
        if (st.phase === "error") throw new Error(st.error || "No se pudo reproducir la aleya.");
        if (!ours || st.phase !== "loading") break;
        await sleep(500);
      }
    } catch (e) {
      if (mounted.current) setAyahAudioError(`No se pudo reproducir la aleya: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (mounted.current) setAyahAudio({ kind: "idle" });
    }
  }

  function buildQueue(filter: DeckFilter): string[] {
    let words: ArabicWord[];
    if (filter === "saved") {
      words = ARABIC_WORDS.filter((w) => progress.savedIds.includes(w.id));
    } else if (filter === "salat" || filter === "frecuente") {
      words = ARABIC_WORDS.filter((w) => w.category === filter);
    } else {
      words = ARABIC_WORDS;
    }
    const masteredSet = new Set(progress.masteredIds);
    const pending = words.filter((w) => !masteredSet.has(w.id));
    const pool = pending.length > 0 ? pending : words;
    return pool.slice(0, 12).map((w) => w.id);
  }

  function startReview(filter: DeckFilter = deckFilter) {
    setDeckFilter(filter);
    setSessionQueue(buildQueue(filter));
    setSessionDone(0);
    setFlipped(false);
    setTab("repaso");
  }

  useEffect(() => {
    if (tab === "repaso" && sessionQueue.length === 0 && sessionDone === 0) {
      setSessionQueue(buildQueue(deckFilter));
    }
  }, [tab]);

  const currentCard: ArabicWord | null = useMemo(() => {
    if (sessionQueue.length === 0) return null;
    return ARABIC_WORDS.find((w) => w.id === sessionQueue[0]) ?? null;
  }, [sessionQueue]);

  function answerCard(outcome: "again" | "good" | "mastered") {
    if (!currentCard) return;
    const id = currentCard.id;
    gradedByKeyboard.current = true;
    setFlipped(false);
    if (outcome === "again") {
      // Reencola al final de la sesión actual si hay más tarjetas.
      setSessionQueue((q) => (q.length > 1 ? [...q.slice(1), id] : q));
      updateProgress((p) => p, true);
      return;
    }
    if (outcome === "mastered") {
      updateProgress((prev) => ({
        ...prev,
        masteredIds: prev.masteredIds.includes(id) ? prev.masteredIds : [...prev.masteredIds, id],
      }), true);
    } else {
      updateProgress((p) => p, true);
    }
    setSessionDone((n) => n + 1);
    setSessionQueue((q) => q.slice(1));
  }

  const wodSaved = progress.savedIds.includes(wod.word.id);
  const wodMastered = progress.masteredIds.includes(wod.word.id);
  const alphaPct = Math.round((progress.alphabetDone.length / ARABIC_ALPHABET.length) * 100);
  const salatMastered = byCategory.salat.filter((w) => progress.masteredIds.includes(w.id)).length;
  const freqMastered = byCategory.frecuente.filter((w) => progress.masteredIds.includes(w.id)).length;
  const gramMastered = byCategory.gramatica.filter((w) => progress.masteredIds.includes(w.id)).length;

  const savedPending = progress.savedIds.filter((id) => !progress.masteredIds.includes(id)).length;
  const wordsMastered = ARABIC_WORDS.filter((w) => progress.masteredIds.includes(w.id)).length;
  const reviewLabel = savedPending > 0 ? `Repasar ${savedPending} ${savedPending === 1 ? "guardada" : "guardadas"}` : "Repasar el mazo general";
  const TABS: { id: TabId; label: string }[] = [
    { id: "hoy", label: "Palabra" },
    { id: "ruta", label: "Ruta" },
    { id: "repaso", label: "Repaso" },
  ];

  /** Aleya de ejemplo con la palabra resaltada en dorado (presentación: el texto no cambia). */
  function ayahText(word: ArabicWord) {
    if (!word.ayah) return null;
    return word.ayah.ar.split(/\s+/).map((tok, idx) => (
      <Fragment key={idx}>{idx > 0 ? " " : ""}{findArabicWordForToken(tok)?.id === word.id ? <mark>{tok}</mark> : tok}</Fragment>
    ));
  }

  return (
    <div className="arabic-page">
      <div className="segmentado arabic-segmentado" role="tablist" aria-label="Árabe coránico">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {saveError && (
        <div className="aviso aviso--error aviso--compacto" role="alert">
          <span className="aviso__cuerpo">{saveError}</span>
          <button type="button" className="link-button" onClick={retrySave}>Reintentar</button>
        </div>
      )}

      {speechNotice && (
        <div className="aviso aviso--atencion aviso--compacto" role="alert">
          <span className="aviso__cuerpo">{speechNotice}</span>
          <button type="button" className="link-button" onClick={() => setSpeechNotice("")}>Cerrar</button>
        </div>
      )}

      {tab === "hoy" && (
        <div className="arabic-stack">
          <section className="arabic-tarjeta arabic-portada" aria-labelledby="arabic-portada-titulo">
            <div className="arabic-portada-cab">
              <span className="etiqueta etiqueta--oro" id="arabic-portada-titulo">Palabra de hoy · {wod.index} de {wod.total}</span>
              <span className="arabic-iconos">
                <button
                  type="button"
                  className="boton boton--icono"
                  aria-label={playingAudio === wod.word.ar ? "Reproduciendo la pronunciación" : "Escuchar la pronunciación"}
                  title="Pronunciación"
                  disabled={playingAudio === wod.word.ar}
                  onClick={() => void handleSpeak(wod.word.ar)}
                >
                  {playingAudio === wod.word.ar ? <LoaderCircle size={19} className="quran-state-spinner" /> : <Volume2 size={19} />}
                </button>
                <button
                  type="button"
                  className={"boton boton--icono arabic-estrella" + (wodSaved ? " on" : "")}
                  aria-pressed={wodSaved}
                  aria-label="Guardar para repasar"
                  title={wodSaved ? "Guardada en tus tarjetas" : "Guardar para repasar"}
                  onClick={() => toggleSaved(wod.word.id)}
                >
                  <Star size={19} fill={wodSaved ? "currentColor" : "none"} />
                </button>
                <button
                  type="button"
                  className={"boton boton--icono arabic-sabida" + (wodMastered ? " on" : "")}
                  aria-pressed={wodMastered}
                  aria-label="Ya la sé"
                  title={wodMastered ? "Aprendida" : "Marcar como aprendida"}
                  onClick={() => toggleMastered(wod.word.id)}
                >
                  <Check size={19} />
                </button>
              </span>
            </div>

            <p className="arabic-portada-palabra" lang="ar" dir="rtl">{wod.word.ar}</p>
            <p className="arabic-portada-tr">{wod.word.tr}</p>
            <p className="arabic-portada-es">{wod.word.es}</p>
            <p className="arabic-portada-raiz">
              Raíz <span lang="ar" dir="rtl" className="ar">{wod.word.root}</span> · {wod.word.rootMeaning}
              {wod.word.freq ? ` · ${wod.word.freq} veces en el Qur’an` : ""}
            </p>

            {wod.word.ayah && (
              <div className="arabic-aya">
                <p className="arabic-aya-ar" lang="ar" dir="rtl">{ayahText(wod.word)}</p>
                <p className="arabic-aya-es">«{wod.word.ayah.es}» ({wod.word.ayah.sura}:{wod.word.ayah.aya})</p>
                {ayahAudio.kind === "confirm" && (
                  <div className="arabic-confirmar" role="group" aria-label="Confirmar cambio de recitación">
                    <p>¿Detener la recitación de {ayahAudio.current.sura}:{ayahAudio.current.aya} y escuchar esta aleya?</p>
                    <div>
                      <button type="button" className="boton boton--primario" autoFocus onClick={() => setAyahAudio({ kind: "idle" })}>
                        Seguir escuchando
                      </button>
                      <button type="button" className="boton boton--secundario" onClick={() => void playAyah(wod.word.ayah!.sura, wod.word.ayah!.aya)}>
                        Escuchar esta aleya
                      </button>
                    </div>
                  </div>
                )}
                {ayahAudioError && (
                  <div className="aviso aviso--error aviso--compacto" role="alert">
                    <span className="aviso__cuerpo">{ayahAudioError}</span>
                    <button type="button" className="link-button" onClick={() => setAyahAudioError("")}>Cerrar</button>
                  </div>
                )}
                <div className="arabic-aya-acciones">
                  {quranAudio && (
                    <button
                      type="button"
                      className="boton boton--texto"
                      disabled={ayahAudio.kind !== "idle"}
                      onClick={() => void requestAyah(wod.word.ayah!.sura, wod.word.ayah!.aya)}
                    >
                      {ayahAudio.kind === "loading" || ayahAudio.kind === "checking"
                        ? <LoaderCircle size={16} className="quran-state-spinner" />
                        : <Volume2 size={16} />}
                      {ayahAudio.kind === "loading" ? "Cargando…" : ayahAudio.kind === "checking" ? "Consultando…" : "Escuchar aleya"}
                    </button>
                  )}
                  {onOpenAyah && (
                    <button type="button" className="boton boton--texto" onClick={() => onOpenAyah(wod.word.ayah!.sura, wod.word.ayah!.aya)}>
                      <BookOpen size={16} /> Ver {wod.word.ayah.sura}:{wod.word.ayah.aya} en el Qur’an
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          <p className="arabic-metricas">
            <span className="arabic-m-acento"><b>{wordsMastered}</b> {wordsMastered === 1 ? "dominada" : "dominadas"}</span>
            <span className="arabic-m-sep" aria-hidden="true">·</span>
            <span className="arabic-m-oro"><CalendarCheck size={15} aria-hidden="true" /> Racha <b>{progress.streak} {progress.streak === 1 ? "día" : "días"}</b></span>
            <span className="arabic-m-sep" aria-hidden="true">·</span>
            <span className="arabic-m-neutro"><b>{toReviewCount}</b> a repasar</span>
          </p>

          <button
            type="button"
            className="boton boton--primario boton--bloque arabic-cta"
            onClick={() => startReview(savedPending > 0 ? "saved" : "all")}
          >
            <RotateCw size={18} />
            {reviewLabel}
          </button>

          <ul className="lista arabic-lista">
            <li>
              <button type="button" className="fila" onClick={() => setTab("ruta")}>
                <span className="fila__cuerpo">
                  <span className="fila__rotulo">Ruta de estudio</span>
                  <span className="fila__nota">Alfabeto {alphaPct} % · {wordsMastered} de {ARABIC_WORDS.length} palabras dominadas</span>
                </span>
                <ChevronRight size={18} className="fila__chevron" />
              </button>
            </li>
          </ul>
        </div>
      )}

      {tab === "ruta" && (
        <div className="arabic-stack">
          {/* Nivel 0: Alfabeto y Fonética */}
          <section className="arabic-tarjeta arabic-level-card">
            <button
              type="button"
              className="arabic-level-head"
              aria-expanded={openLevel === "alphabet"}
              onClick={() => setOpenLevel(openLevel === "alphabet" ? null : "alphabet")}
            >
              <div>
                <div className="arabic-level-title">
                  <span className="etiqueta">Nivel 0</span>
                  <strong>Alfabeto y fonética</strong>
                </div>
                <p className="arabic-nota">28 letras en sus 4 posiciones y vocales cortas (harakat).</p>
              </div>
              <div className="arabic-level-meta">
                <span>{alphaPct} %</span>
                {openLevel === "alphabet" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>
            </button>
            <div className="arabic-progress-bg"><div className="arabic-progress-fill" style={{ width: `${alphaPct}%` }} /></div>

            {openLevel === "alphabet" && (
              <div className="arabic-level-body">
                <div className="segmentado" role="tablist" aria-label="Alfabeto">
                  <button type="button" role="tab" aria-selected={alphabetSubtab === "letters"} onClick={() => setAlphabetSubtab("letters")}>
                    Las 28 letras
                  </button>
                  <button type="button" role="tab" aria-selected={alphabetSubtab === "harakat"} onClick={() => setAlphabetSubtab("harakat")}>
                    Vocales (harakat)
                  </button>
                </div>

                {alphabetSubtab === "letters" ? (
                  <>
                    <div className="arabic-alphabet-grid" dir="rtl">
                      {ARABIC_ALPHABET.map((letter) => {
                        const done = progress.alphabetDone.includes(letter.id);
                        const active = selectedLetter.id === letter.id;
                        return (
                          <button
                            key={letter.id}
                            type="button"
                            className={`arabic-letter-chip ${active ? "active" : ""} ${done ? "done" : ""}`}
                            aria-pressed={active}
                            onClick={() => setSelectedLetter(letter)}
                            title={done ? `${letter.name} · aprendida` : letter.name}
                          >
                            {letter.isolated}
                          </button>
                        );
                      })}
                    </div>

                    <div className="arabic-letter-detail">
                      <div className="arabic-letter-detail-head">
                        <div>
                          <strong>{selectedLetter.name}</strong>
                          <span className="etiqueta etiqueta--acento">{selectedLetter.translit}</span>
                        </div>
                        <div className="arabic-letter-actions">
                          <button type="button" className="boton boton--icono" onClick={() => handleSpeak(selectedLetter.isolated)} aria-label="Escuchar la letra">
                            <Volume2 size={18} />
                          </button>
                          <button
                            type="button"
                            className={`boton boton--texto ${progress.alphabetDone.includes(selectedLetter.id) ? "is-mastered" : ""}`}
                            aria-pressed={progress.alphabetDone.includes(selectedLetter.id)}
                            onClick={() => toggleLetterDone(selectedLetter.id)}
                          >
                            {progress.alphabetDone.includes(selectedLetter.id) ? <><Check size={16} /> Aprendida</> : "Marcar aprendida"}
                          </button>
                        </div>
                      </div>

                      <div className="arabic-positions-grid" dir="rtl">
                        <div><span>Aislada</span><b lang="ar">{selectedLetter.isolated}</b></div>
                        <div><span>Inicial</span><b lang="ar">{selectedLetter.initial}</b></div>
                        <div><span>Medial</span><b lang="ar">{selectedLetter.medial}</b></div>
                        <div><span>Final</span><b lang="ar">{selectedLetter.final}</b></div>
                      </div>

                      <p className="arabic-tip">{selectedLetter.soundTip}</p>
                      <p className="arabic-nota">
                        Ejemplo: <b lang="ar" dir="rtl" className="arabic-inline-ar">{selectedLetter.exampleAr}</b> ({selectedLetter.exampleTr}) — {selectedLetter.exampleEs}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="arabic-harakat-list">
                    {ARABIC_HARAKAT.map((h) => (
                      <div key={h.id} className="arabic-harakat-item">
                        <div className="arabic-harakat-sample" lang="ar" dir="rtl">{h.sample}</div>
                        <div>
                          <strong>{h.name} · <span>{h.sound}</span></strong>
                          <p className="arabic-nota">{h.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Niveles 1, 2 y 3 (Salat, Frecuentes, Gramática) */}
          {(
            [
              { id: "salat", badge: "Nivel 1", title: CATEGORY_LABELS.salat, desc: "Entendé cada fórmula del rezo diario: Takbīr, Fātiḥah, Rukūʿ, Sujūd y Salām.", count: salatMastered, words: byCategory.salat },
              { id: "frecuente", badge: "Nivel 2", title: CATEGORY_LABELS.frecuente, desc: "Las palabras y raíces de mayor presencia en todo el Corán.", count: freqMastered, words: byCategory.frecuente },
              { id: "gramatica", badge: "Nivel 3", title: CATEGORY_LABELS.gramatica, desc: "Preposiciones inseparables y pronombres sufijos para descifrar frases.", count: gramMastered, words: byCategory.gramatica },
            ] as const
          ).map((lvl) => {
            const pct = Math.round((lvl.count / lvl.words.length) * 100);
            const isOpen = openLevel === lvl.id;
            return (
              <section key={lvl.id} className="arabic-tarjeta arabic-level-card">
                <button
                  type="button"
                  className="arabic-level-head"
                  aria-expanded={isOpen}
                  onClick={() => setOpenLevel(isOpen ? null : lvl.id)}
                >
                  <div>
                    <div className="arabic-level-title">
                      <span className="etiqueta">{lvl.badge}</span>
                      <strong>{lvl.title}</strong>
                    </div>
                    <p className="arabic-nota">{lvl.desc}</p>
                  </div>
                  <div className="arabic-level-meta">
                    <span>{lvl.count} / {lvl.words.length}</span>
                    {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </div>
                </button>
                <div className="arabic-progress-bg"><div className="arabic-progress-fill" style={{ width: `${pct}%` }} /></div>

                {isOpen && (
                  <div className="arabic-level-body">
                    <div className="arabic-level-toolbar">
                      <span className="arabic-nota">{lvl.words.length} elementos en este bloque</span>
                      <button type="button" className="boton boton--texto" onClick={() => startReview(lvl.id as DeckFilter)}>
                        Practicar este nivel <ChevronRight size={16} />
                      </button>
                    </div>
                    <ul className="arabic-word-list">
                      {lvl.words.map((word) => {
                        const saved = progress.savedIds.includes(word.id);
                        const mastered = progress.masteredIds.includes(word.id);
                        return (
                          <li key={word.id} className="arabic-word-row">
                            <div className="arabic-word-row-main">
                              <span className="arabic-word-row-ar" lang="ar" dir="rtl">{word.ar}</span>
                              <div>
                                <strong>{word.tr}</strong> — {word.es}
                                <div className="arabic-nota">
                                  Raíz: <span lang="ar">{word.root}</span> · {word.role}
                                </div>
                              </div>
                            </div>
                            <div className="arabic-word-row-actions">
                              <button type="button" className="boton boton--icono" onClick={() => handleSpeak(word.ar)} aria-label={`Escuchar ${word.tr}`}>
                                <Volume2 size={17} />
                              </button>
                              <button
                                type="button"
                                className={`boton boton--icono arabic-estrella ${saved ? "on" : ""}`}
                                aria-pressed={saved}
                                onClick={() => toggleSaved(word.id)}
                                aria-label={`Guardar ${word.tr} para repasar`}
                                title="Guardar para repasar"
                              >
                                <Star size={17} fill={saved ? "currentColor" : "none"} />
                              </button>
                              <button
                                type="button"
                                className={`boton boton--icono arabic-sabida ${mastered ? "on" : ""}`}
                                aria-pressed={mastered}
                                onClick={() => toggleMastered(word.id)}
                                aria-label={`Marcar ${word.tr} como aprendida`}
                                title="Marcar como aprendida"
                              >
                                <Check size={17} />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {tab === "repaso" && (
        <div className="arabic-stack">
          <div className="arabic-filtros" role="group" aria-label="Mazo de repaso">
            {(
              [
                { id: "all", label: "Todo el banco" },
                { id: "salat", label: "Salat" },
                { id: "frecuente", label: "Frecuentes" },
                { id: "saved", label: `Guardadas (${progress.savedIds.length})` },
              ] as const
            ).map((f) => (
              <button key={f.id} type="button" className="chip" aria-pressed={deckFilter === f.id} onClick={() => startReview(f.id)}>
                {f.label}
              </button>
            ))}
          </div>

          {currentCard ? (
            <div className="arabic-review-area">
              <div className="arabic-progress-bg" aria-hidden="true">
                <div
                  className="arabic-progress-fill"
                  style={{ width: `${Math.round((sessionDone / (sessionDone + sessionQueue.length)) * 100)}%` }}
                />
              </div>

              <section
                className={"arabic-tarjeta arabic-flashcard" + (flipped ? " dorso" : " frente")}
                aria-label={flipped ? "Dorso de la tarjeta" : "Frente de la tarjeta"}
                onClick={() => { if (!flipped) setFlipped(true); }}
              >
                <div className="arabic-fc-cab">
                  <span className="etiqueta">Tarjeta {sessionDone + 1} de {sessionDone + sessionQueue.length}</span>
                  <span className="etiqueta etiqueta--acento arabic-fc-cat">{CATEGORY_LABELS[currentCard.category]}</span>
                  <button
                    type="button"
                    className="boton boton--icono"
                    disabled={playingAudio === currentCard.ar}
                    onClick={(e) => { e.stopPropagation(); void handleSpeak(currentCard.ar); }}
                    aria-label="Escuchar la pronunciación"
                  >
                    {playingAudio === currentCard.ar ? <LoaderCircle size={19} className="quran-state-spinner" /> : <Volume2 size={19} />}
                  </button>
                </div>

                <p className={"arabic-fc-palabra" + (flipped ? " chica" : "")} lang="ar" dir="rtl">{currentCard.ar}</p>

                {flipped ? (
                  <>
                    <p className="arabic-portada-tr">{currentCard.tr}</p>
                    <p className="arabic-portada-es">{currentCard.es}</p>
                    <p className="arabic-portada-raiz">
                      Raíz <span lang="ar" dir="rtl" className="ar">{currentCard.root}</span> · {currentCard.rootMeaning} · {currentCard.role}
                    </p>
                    {currentCard.ayah && (
                      <div className="arabic-aya">
                        <p className="arabic-aya-ar" lang="ar" dir="rtl">{ayahText(currentCard)}</p>
                        <p className="arabic-aya-es">«{currentCard.ayah.es}» ({currentCard.ayah.sura}:{currentCard.ayah.aya})</p>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="arabic-fc-ayuda">¿Qué significa?</p>
                )}
              </section>

              {flipped ? (
                <div className="arabic-calificar" role="group" aria-labelledby="arabic-calificar-titulo">
                  <p id="arabic-calificar-titulo" className="arabic-fc-pregunta">¿Cómo te fue?</p>
                  <div className="arabic-calif">
                    <button type="button" className="boton arabic-calif-neutra" onClick={() => answerCard("again")}>A repasar</button>
                    <button ref={doubtfulButton} type="button" className="boton boton--primario" onClick={() => answerCard("good")}>Dudosa</button>
                    <button type="button" className="boton boton--secundario" onClick={() => answerCard("mastered")}>Dominada</button>
                  </div>
                </div>
              ) : (
                <button ref={revealButton} type="button" className="boton boton--primario boton--bloque" onClick={() => setFlipped(true)}>
                  Mostrar significado
                </button>
              )}
            </div>
          ) : (
            <section className="arabic-tarjeta arabic-empty-review">
              {deckFilter === "saved" && progress.savedIds.length === 0 ? (
                <>
                  <h3>Todavía no guardaste palabras</h3>
                  <p className="arabic-nota">
                    Podés guardar palabras con la estrella desde «Palabra de hoy», desde la «Ruta» o tocando palabras dentro del lector del Qur’an.
                  </p>
                  <button type="button" className="boton boton--secundario" onClick={() => startReview("all")}>
                    Repasar el mazo general
                  </button>
                </>
              ) : (
                <>
                  <CalendarCheck size={28} className="arabic-empty-ico" aria-hidden="true" />
                  <h3>Sesión completada</h3>
                  <p className="arabic-nota">Repasaste {sessionDone} {sessionDone === 1 ? "palabra" : "palabras"}. Seguí así cada día para afianzar el vocabulario del Qur’an.</p>
                  <button type="button" className="boton boton--primario" onClick={() => startReview(deckFilter)}>
                    Hacer otra ronda
                  </button>
                </>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
