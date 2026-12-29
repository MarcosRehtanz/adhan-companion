import { useEffect, useMemo, useRef, useState } from "react";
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
  getWordOfTheDay,
  loadArabicProgress,
  playArabicAudio,
  recordArabicActivity,
  saveArabicProgress,
  type ArabicProgress,
} from "../lib/arabic";
import type { AudioState } from "../lib/quran-audio-state";

/**
 * Estados y transiciones del módulo «Árabe coránico»:
 * - Fuente de verdad del corpus: `src/data/quran-arabic.ts` (offline, estático).
 * - Persistencia del usuario: `localStorage` (`arabe.progreso.v1`), cargada al montar y guardada en cada cambio.
 * - Vistas principales (`tab`):
 *   1. `"hoy"` (Palabra de hoy): muestra métricas reales, la palabra determinista del día, aleya de ejemplo y acciones de guardar/escuchar/abrir en el Corán.
 *   2. `"ruta"` (Ruta de estudio): niveles progresivos (Nivel 0 Alfabeto/Harakat, Nivel 1 Salat, Nivel 2 Frecuentes, Nivel 3 Gramática). Cada nivel despliega su contenido y permite marcar dominio o guardar para repasar.
 *   3. `"repaso"` (Flashcards): mazo filtrable (todas, salat, frecuentes, guardadas). Maneja estado vacío explícito si «Guardadas» no tiene tarjetas; tarjeta frente/dorso; autoevaluación («Aún no» reencola al final de la sesión, «Con ayuda» avanza sin marcar dominio, «¡Sí, la sé!» registra dominio y racha); y estado de sesión completada.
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

  return (
    <div className="arabic-page">
      <div className="arabic-tabs" role="tablist" aria-label="Modos de aprendizaje de árabe">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "hoy"}
          className={`arabic-tab ${tab === "hoy" ? "active" : ""}`}
          onClick={() => setTab("hoy")}
        >
          Palabra de hoy
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "ruta"}
          className={`arabic-tab ${tab === "ruta" ? "active" : ""}`}
          onClick={() => setTab("ruta")}
        >
          Ruta estudio
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "repaso"}
          className={`arabic-tab ${tab === "repaso" ? "active" : ""}`}
          onClick={() => setTab("repaso")}
        >
          Repaso
        </button>
      </div>

      {saveError && (
        <div className="aviso-inline" role="alert">
          <span>{saveError}</span>
          <button type="button" className="link-button" onClick={retrySave}>Reintentar</button>
        </div>
      )}

      {speechNotice && (
        <div className="aviso-inline" role="status">
          <span>{speechNotice}</span>
          <button type="button" className="link-button" onClick={() => setSpeechNotice("")}>Cerrar</button>
        </div>
      )}

      {tab === "hoy" && (
        <div className="arabic-stack">
          <div className="arabic-stats-strip">
            <div className="arabic-stat-box">
              <strong className="is-green">{progress.masteredIds.length}</strong>
              <span>Dominadas</span>
            </div>
            <div className="arabic-stat-box">
              <strong className="is-gold">
                <CalendarCheck size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                {progress.streak} d
              </strong>
              <span>Racha</span>
            </div>
            <div className="arabic-stat-box">
              <strong className="is-accent">{toReviewCount}</strong>
              <span>Por repasar</span>
            </div>
          </div>

          <section className="panel arabic-wod-card" aria-label="Palabra del día">
            <div className="arabic-wod-top">
              <span className="arabic-badge gold">Palabra #{wod.index} de {wod.total}</span>
              {wod.word.freq && <span className="nota">Aparece {wod.word.freq}× en el Corán</span>}
            </div>

            <div className="arabic-word-big" lang="ar" dir="rtl">{wod.word.ar}</div>
            <div className="arabic-phonetic">{wod.word.tr}</div>
            <div className="arabic-meaning">{wod.word.es}</div>

            <div className="arabic-root-pill">
              <span>Raíz:</span>
              <b lang="ar" dir="rtl">{wod.word.root}</b>
              <span className="nota">({wod.word.rootMeaning})</span>
            </div>

            {wod.word.ayah && (
              <div className="arabic-ayah-box">
                <p className="arabic-ayah-ar" lang="ar" dir="rtl">{wod.word.ayah.ar}</p>
                <p className="arabic-ayah-es">
                  «{wod.word.ayah.es}» ({wod.word.ayah.sura}:{wod.word.ayah.aya})
                </p>
                {ayahAudio.kind === "confirm" && (
                  <div className="aviso-inline" role="group" aria-label="Confirmar cambio de recitación">
                    <span>
                      ¿Detener la recitación de {ayahAudio.current.sura}:{ayahAudio.current.aya} y escuchar esta aleya?
                    </span>
                    <button type="button" className="link-button" autoFocus onClick={() => setAyahAudio({ kind: "idle" })}>
                      Seguir escuchando
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => void playAyah(wod.word.ayah!.sura, wod.word.ayah!.aya)}
                    >
                      Escuchar esta aleya
                    </button>
                  </div>
                )}
                {ayahAudioError && (
                  <div className="aviso-inline" role="alert">
                    <span>{ayahAudioError}</span>
                    <button type="button" className="link-button" onClick={() => setAyahAudioError("")}>Cerrar</button>
                  </div>
                )}
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "8px" }}>
                  {quranAudio && (
                    <button
                      type="button"
                      className="link-button arabic-open-ayah"
                      disabled={ayahAudio.kind !== "idle"}
                      onClick={() => void requestAyah(wod.word.ayah!.sura, wod.word.ayah!.aya)}
                    >
                      {ayahAudio.kind === "loading" || ayahAudio.kind === "checking"
                        ? <LoaderCircle size={13} className="quran-state-spinner" />
                        : <Volume2 size={13} />}
                      {ayahAudio.kind === "loading" ? " Cargando…" : ayahAudio.kind === "checking" ? " Consultando…" : " Escuchar aleya"}
                    </button>
                  )}
                  {onOpenAyah && (
                    <button
                      type="button"
                      className="link-button arabic-open-ayah"
                      onClick={() => onOpenAyah(wod.word.ayah!.sura, wod.word.ayah!.aya)}
                    >
                      <BookOpen size={13} /> Abrir en el Qur’an
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="arabic-btn-row">
              <button
                type="button"
                className="secondary-button"
                disabled={playingAudio === wod.word.ar}
                onClick={() => void handleSpeak(wod.word.ar)}
              >
                {playingAudio === wod.word.ar ? <LoaderCircle size={15} className="quran-state-spinner" /> : <Volume2 size={15} />}
                {playingAudio === wod.word.ar ? "Reproduciendo…" : "Pronunciación"}
              </button>
              <button
                type="button"
                className={`secondary-button ${wodSaved ? "is-saved" : ""}`}
                onClick={() => toggleSaved(wod.word.id)}
              >
                <Star size={15} fill={wodSaved ? "currentColor" : "none"} />
                {wodSaved ? "Guardada" : "Guardar"}
              </button>
              <button
                type="button"
                className={`secondary-button ${wodMastered ? "is-mastered" : ""}`}
                onClick={() => toggleMastered(wod.word.id)}
              >
                <Check size={15} />
                {wodMastered ? "Aprendida" : "Ya la sé"}
              </button>
            </div>
          </section>

          <button
            type="button"
            className="primary-button arabic-cta-review"
            onClick={() => startReview(progress.savedIds.length > 0 ? "saved" : "all")}
          >
            <RotateCw size={16} />
            Comenzar repaso diario ({progress.savedIds.length > 0 ? `${progress.savedIds.length} guardadas` : "mazo general"})
          </button>
        </div>
      )}

      {tab === "ruta" && (
        <div className="arabic-stack">
          {/* Nivel 0: Alfabeto y Fonética */}
          <section className="panel arabic-level-card">
            <button
              type="button"
              className="arabic-level-head"
              aria-expanded={openLevel === "alphabet"}
              onClick={() => setOpenLevel(openLevel === "alphabet" ? null : "alphabet")}
            >
              <div>
                <div className="arabic-level-title">
                  <span className="arabic-badge green">Nivel 0</span>
                  <strong>Alfabeto y Fonética</strong>
                </div>
                <p className="nota">28 letras en sus 4 posiciones y vocales cortas (harakat).</p>
              </div>
              <div className="arabic-level-meta">
                <span>{alphaPct}%</span>
                {openLevel === "alphabet" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>
            </button>
            <div className="arabic-progress-bg"><div className="arabic-progress-fill" style={{ width: `${alphaPct}%` }} /></div>

            {openLevel === "alphabet" && (
              <div className="arabic-level-body">
                <div className="arabic-subtabs">
                  <button
                    type="button"
                    className={`arabic-subtab ${alphabetSubtab === "letters" ? "active" : ""}`}
                    onClick={() => setAlphabetSubtab("letters")}
                  >
                    Las 28 letras
                  </button>
                  <button
                    type="button"
                    className={`arabic-subtab ${alphabetSubtab === "harakat" ? "active" : ""}`}
                    onClick={() => setAlphabetSubtab("harakat")}
                  >
                    Vocales (Harakat)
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
                            onClick={() => setSelectedLetter(letter)}
                            title={letter.name}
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
                          <span className="arabic-badge accent" style={{ marginLeft: 8 }}>{selectedLetter.translit}</span>
                        </div>
                        <div className="arabic-letter-actions">
                          <button type="button" className="icon-btn-mini" onClick={() => handleSpeak(selectedLetter.isolated)} aria-label="Escuchar letra">
                            <Volume2 size={14} />
                          </button>
                          <button
                            type="button"
                            className={`link-button ${progress.alphabetDone.includes(selectedLetter.id) ? "is-mastered" : ""}`}
                            onClick={() => toggleLetterDone(selectedLetter.id)}
                          >
                            {progress.alphabetDone.includes(selectedLetter.id) ? (
                              <><Check size={13} style={{ verticalAlign: -1, marginRight: 4 }} /> Aprendida</>
                            ) : (
                              "Marcar aprendida"
                            )}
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
                      <p className="nota">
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
                          <p className="nota">{h.description}</p>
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
              { id: "salat", badge: "Nivel 1", color: "green", title: CATEGORY_LABELS.salat, desc: "Entendé cada fórmula del rezo diario: Takbīr, Fātiḥah, Rukūʿ, Sujūd y Salām.", count: salatMastered, words: byCategory.salat },
              { id: "frecuente", badge: "Nivel 2", color: "gold", title: CATEGORY_LABELS.frecuente, desc: "Las palabras y raíces de mayor presencia en todo el Corán.", count: freqMastered, words: byCategory.frecuente },
              { id: "gramatica", badge: "Nivel 3", color: "accent", title: CATEGORY_LABELS.gramatica, desc: "Preposiciones inseparables y pronombres sufijos para descifrar frases.", count: gramMastered, words: byCategory.gramatica },
            ] as const
          ).map((lvl) => {
            const pct = Math.round((lvl.count / lvl.words.length) * 100);
            const isOpen = openLevel === lvl.id;
            return (
              <section key={lvl.id} className="panel arabic-level-card">
                <button
                  type="button"
                  className="arabic-level-head"
                  aria-expanded={isOpen}
                  onClick={() => setOpenLevel(isOpen ? null : lvl.id)}
                >
                  <div>
                    <div className="arabic-level-title">
                      <span className={`arabic-badge ${lvl.color}`}>{lvl.badge}</span>
                      <strong>{lvl.title}</strong>
                    </div>
                    <p className="nota">{lvl.desc}</p>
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
                      <span className="nota">{lvl.words.length} elementos en este bloque</span>
                      <button type="button" className="link-button" onClick={() => startReview(lvl.id as DeckFilter)}>
                        Practicar este nivel <ChevronRight size={13} />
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
                                <div className="nota">
                                  Raíz: <span lang="ar">{word.root}</span> · {word.role}
                                </div>
                              </div>
                            </div>
                            <div className="arabic-word-row-actions">
                              <button type="button" className="icon-btn-mini" onClick={() => handleSpeak(word.ar)} aria-label={`Escuchar ${word.tr}`}>
                                <Volume2 size={14} />
                              </button>
                              <button
                                type="button"
                                className={`icon-btn-mini ${saved ? "is-saved" : ""}`}
                                onClick={() => toggleSaved(word.id)}
                                aria-label={`Guardar ${word.tr}`}
                                title="Guardar para repasar"
                              >
                                <Star size={14} fill={saved ? "currentColor" : "none"} />
                              </button>
                              <button
                                type="button"
                                className={`icon-btn-mini ${mastered ? "is-mastered" : ""}`}
                                onClick={() => toggleMastered(word.id)}
                                aria-label={`Marcar ${word.tr} como aprendida`}
                                title="Marcar como aprendida"
                              >
                                <Check size={14} />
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
          <div className="arabic-filter-row" role="group" aria-label="Filtrar mazo de repaso">
            {(
              [
                { id: "all", label: "Todo el banco" },
                { id: "salat", label: "Salat" },
                { id: "frecuente", label: "Frecuentes" },
                { id: "saved", label: `Guardadas (${progress.savedIds.length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`arabic-filter-chip ${deckFilter === f.id ? "active" : ""}`}
                onClick={() => startReview(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {currentCard ? (
            <div className="arabic-review-area">
              <div className="arabic-review-status">
                <span>Tarjeta {sessionDone + 1} de {sessionDone + sessionQueue.length}</span>
                <span className="arabic-badge accent">{CATEGORY_LABELS[currentCard.category]}</span>
              </div>
              <div className="arabic-progress-bg">
                <div
                  className="arabic-progress-fill"
                  style={{ width: `${Math.round((sessionDone / (sessionDone + sessionQueue.length)) * 100)}%` }}
                />
              </div>

              <div
                className={`arabic-flashcard ${flipped ? "is-flipped" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => setFlipped((f) => !f)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setFlipped((f) => !f);
                  }
                }}
              >
                <button
                  type="button"
                  className="arabic-card-speaker"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSpeak(currentCard.ar);
                  }}
                  aria-label="Escuchar pronunciación"
                >
                  <Volume2 size={16} />
                </button>

                <span className="arabic-badge green" style={{ marginBottom: 10 }}>{currentCard.role}</span>
                <div className="arabic-word-big" lang="ar" dir="rtl">{currentCard.ar}</div>

                {flipped ? (
                  <div className="arabic-card-back">
                    <div className="arabic-phonetic">{currentCard.tr}</div>
                    <div className="arabic-meaning">{currentCard.es}</div>
                    <div className="arabic-root-pill">
                      <span>Raíz:</span>
                      <b lang="ar" dir="rtl">{currentCard.root}</b>
                      <span className="nota">({currentCard.rootMeaning})</span>
                    </div>
                    {currentCard.ayah && (
                      <div className="arabic-ayah-box">
                        <p className="arabic-ayah-ar" lang="ar" dir="rtl">{currentCard.ayah.ar}</p>
                        <p className="arabic-ayah-es">
                          «{currentCard.ayah.es}» ({currentCard.ayah.sura}:{currentCard.ayah.aya})
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="arabic-flip-hint">
                    <RotateCw size={14} /> Tocá la tarjeta para revelar el significado
                  </div>
                )}
              </div>

              <div className="arabic-review-actions">
                <button type="button" className="arabic-btn-eval again" onClick={() => answerCard("again")}>
                  A repasar
                </button>
                <button type="button" className="arabic-btn-eval good" onClick={() => answerCard("good")}>
                  Dudosa
                </button>
                <button type="button" className="arabic-btn-eval master" onClick={() => answerCard("mastered")}>
                  Dominada
                </button>
              </div>
            </div>
          ) : (
            <section className="panel arabic-empty-review">
              {deckFilter === "saved" && progress.savedIds.length === 0 ? (
                <>
                  <h3>Todavía no guardaste palabras</h3>
                  <p className="nota">
                    Podés guardar palabras con la estrella desde «Palabra de hoy», desde la «Ruta de estudio» o tocando palabras dentro del lector del Qur’an.
                  </p>
                  <button type="button" className="secondary-button" onClick={() => startReview("all")}>
                    Repasar mazo general
                  </button>
                </>
              ) : (
                <>
                  <h3>¡Sesión completada!</h3>
                  <p className="nota">Repasaste {sessionDone} palabras. Seguí así cada día para afianzar el vocabulario del Corán.</p>
                  <button type="button" className="primary-button" onClick={() => startReview(deckFilter)}>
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
