// Guía del rezo: cada rezo obligatorio paso a paso, según la escuela. Muestra lo obligatorio y, en
// el modo completo, lo recomendado. Ja'fari sigue a Sistani, con estatus y fuentes. El perfil «Mi
// práctica» quedó oculto por decisión del usuario (23/10): su código sigue en guia.ts, como las
// escuelas sunnis. Las fórmulas aparecen a medida que se transcriben y revisan
// (public/rezo/formulas.json); mientras tanto, cada una muestra su lugar y su referencia.
//
// Estados de los recursos que la guía lee al abrir (las fórmulas y el texto del lector):
//   cargando → listo | error. «Guía en preparación» se muestra solo si las fórmulas se leyeron
//   (listo) y no hay ninguna revisada; un fallo de lectura no se confunde con eso: muestra el
//   error con «Reintentar», que vuelve a pedir solo lo que falló. Mientras el texto del lector
//   falta, los bloques de Al-Fatiha y la sura siguen en «Abriendo el texto del lector…» y el
//   aviso de error explica por qué. Las respuestas que llegan después de desmontar se descartan.
import { useEffect, useMemo, useState } from "react";
import { loadQuran, type Corpus } from "../lib/quran";
import {
  armarRezo, cargarFormulas, COMBINAR, ESCUELAS, ESCUELAS_VISIBLES, MENSTRUACION, MUJER, notaMujer, REZOS, VIAJE, visible,
  type Avance, type Escuela, type Paso, type Perfil, type Postura, type Rezo, type RezoArmado, type TextoFormula,
} from "../lib/guia";
import type { Schedule } from "../types";
import { AcompanarRezo, PrepararHoja, type Debajo } from "./AcompanarRezo";
import { Aviso, ClaveTransliteracion, CorpusBloque, Estado, FormulaBloque, guardado, NOMBRES_POSTURA, NotaOculta, PosturaIcono } from "./GuiaBloques";

function PasoBloque({ p, escuela, rezo, completo, mujer, textos, corpus, debajo }: { p: Paso; escuela: Escuela; rezo: Rezo; completo: boolean; mujer: boolean; textos: Record<string, TextoFormula>; corpus: Corpus | null; debajo: Debajo }) {
  const antes = p.formulas.filter(f => f.antes && visible(f.estatus, completo));
  const principales = p.formulas.filter(f => !f.antes && visible(f.estatus, completo));
  const despues = (p.formulasDespues ?? []).filter(f => visible(f.estatus, completo));
  const ocultas = [...p.formulas, ...(p.formulasDespues ?? [])].filter(f => !visible(f.estatus, completo)).length;
  const nota = mujer ? notaMujer(escuela, p, rezo) : null;
  return <article className="guia-paso">
    <PosturaIcono postura={p.postura} />
    <div className="guia-paso-cuerpo">
      <div className="guia-paso-cabecera"><b>{p.nombre}</b><Estado estatus={p.estatus} />{p.voz && <span className="guia-voz">en voz {p.voz}</span>}</div>
      <p className="guia-detalle">{p.detalle}</p>
      {antes.map((f, i) => <FormulaBloque key={"a" + i} f={f} textos={textos} tr={debajo.tr} es={debajo.es} />)}
      {p.corpus?.map(id => <CorpusBloque key={id} id={id} corpus={corpus} textos={textos} tr={debajo.tr} es={debajo.es} />)}
      {principales.map((f, i) => <FormulaBloque key={"p" + i} f={f} textos={textos} tr={debajo.tr} es={debajo.es} />)}
      {despues.map((f, i) => <FormulaBloque key={"d" + i} f={f} textos={textos} tr={debajo.tr} es={debajo.es} />)}
      {ocultas > 0 && <p className="guia-solo-completo">{ocultas === 1 ? "Hay una recitación recomendada" : `Hay ${ocultas} recitaciones recomendadas`} en el modo completo.</p>}
      {p.difiere && <p className="guia-difiere">{p.difiere}</p>}
      {p.notaOculta && <NotaOculta nota={p.notaOculta} textos={textos} tr={debajo.tr} es={debajo.es} />}
      {nota && <p className="guia-difiere guia-mujer"><b>Mujer (recomendado):</b> {nota.texto}</p>}
    </div>
  </article>;
}

const pasosDe = (a: RezoArmado) => [...a.antes, ...a.rakats.flatMap(k => k.pasos), ...a.despues];
const unicos = <T,>(lista: T[], clave: (x: T) => string) => [...new Map(lista.map(x => [clave(x), x])).values()];

/** Las fuentes, aparte de los pasos (decisión del usuario del 23/10/2026): de dónde sale cada paso, cada
 *  texto y cada caso especial, y quién revisó cada fórmula. Cerrado hasta que se abre. */
function FuentesGuia({ armado, completo, textos, casos }: { armado: RezoArmado; completo: boolean; textos: Record<string, TextoFormula>; casos: { titulo: string; fuente: { etiqueta: string; url: string } }[] }) {
  const pasos = pasosDe(armado).filter(p => visible(p.estatus, completo));
  const deLosPasos = unicos(pasos.filter(p => p.fuente).map(p => ({ nombre: p.nombre, fuente: p.fuente! })), x => x.nombre + x.fuente.etiqueta);
  const ids = unicos(pasos.flatMap(p => [...p.formulas, ...(p.formulasDespues ?? []), ...(p.notaOculta?.formulas ?? [])])
    .filter(f => visible(f.estatus, completo) && f.id && textos[f.id]).map(f => f.id!), x => x);
  const lector = pasos.some(p => p.corpus?.length);
  return <details className="guia-fuentes">
    <summary>Fuentes y revisión</summary>
    {deLosPasos.length > 0 && <><h3>Pasos</h3><ul>{deLosPasos.map(x => <li key={x.nombre + x.fuente.etiqueta}>{x.nombre}: <a href={x.fuente.url} target="_blank" rel="noreferrer">{x.fuente.etiqueta}</a></li>)}</ul></>}
    {ids.length > 0 && <><h3>Textos</h3><ul>{ids.map(id => <li key={id}><i>{textos[id].tr || id}</i>: {textos[id].fuente} · revisó {textos[id].reviso}</li>)}</ul></>}
    {casos.length > 0 && <><h3>Casos</h3><ul>{unicos(casos, c => c.titulo).map(c => <li key={c.titulo}>{c.titulo}: <a href={c.fuente.url} target="_blank" rel="noreferrer">{c.fuente.etiqueta}</a></li>)}</ul></>}
    {lector && <p>Al-Fatiha, Al-Ikhlas y Rabbanā ātinā (2:201): texto Tanzil Uthmani 1.1 y traducción de Raúl González Bórnez, los del lector del Qur’an. La escritura árabe de las fórmulas sigue el mismo texto.</p>}
  </details>;
}

/** `rezoInicial` (desde la tarjeta de Hoy): abre con ese rezo y directo en «Antes de empezar». */
export function GuiaRezo({ escuelaInicial, rezoInicial, schedule, scheduleError, android, onMarked }: { escuelaInicial: Escuela; rezoInicial?: Rezo; schedule: Schedule | null; scheduleError: string; android: boolean; onMarked: () => void }) {
  const [rezo, setRezo] = useState<Rezo>(() => rezoInicial ?? guardado("guia.rezo", Object.keys(REZOS) as Rezo[], "dhuhr"));
  const [escuela, setEscuela] = useState<Escuela>(() => guardado("guia.escuela", ESCUELAS_VISIBLES, ESCUELAS_VISIBLES.includes(escuelaInicial) ? escuelaInicial : ESCUELAS_VISIBLES[0]));
  const [completo, setCompleto] = useState(() => localStorage.getItem("guia.completo") === "1");
  const [viajero, setViajero] = useState(false);
  const [mujer, setMujer] = useState(() => localStorage.getItem("guia.mujer") === "1");
  const perfil: Perfil = "sistani";
  // Unido al rezo anterior: lo pone «Seguir con…» al final del acompañamiento; elegir otro rezo lo quita.
  const [combinado, setCombinado] = useState(false);
  const [textos, setTextos] = useState<Record<string, TextoFormula>>({});
  const [corpus, setCorpus] = useState<Corpus | null>(null);
  const [formulasEstado, setFormulasEstado] = useState<"cargando" | "listo" | "error">("cargando");
  const [formulasError, setFormulasError] = useState("");
  const [corpusError, setCorpusError] = useState("");
  // «Reintentar» incrementa el intento; cada efecto vuelve a pedir solo si su recurso falta.
  const [intento, setIntento] = useState(0);
  const [etapa, setEtapa] = useState<"guia" | "preparar" | "acompanar">(rezoInicial ? "preparar" : "guia");
  const [avanceGuardado, setAvance] = useState<Avance>(() => guardado("guia.avance", ["tocar", "contador", "sensor"], "tocar"));
  // El sensor solo existe en Android: en escritorio un valor guardado así se toma como «tocar».
  const avance: Avance = !android && avanceGuardado === "sensor" ? "tocar" : avanceGuardado;
  const [debajo, setDebajo] = useState<Debajo>(() => ({ tr: localStorage.getItem("guia.tr") !== "0", es: localStorage.getItem("guia.es") !== "0" }));
  useEffect(() => {
    if (formulasEstado === "listo") return;
    let activo = true;
    setFormulasEstado("cargando"); setFormulasError("");
    cargarFormulas()
      .then(t => { if (activo) { setTextos(t); setFormulasEstado("listo"); } })
      .catch(e => { if (activo) { setFormulasError(e instanceof Error ? e.message : String(e)); setFormulasEstado("error"); } });
    return () => { activo = false; };
  }, [intento]);
  useEffect(() => {
    if (corpus) return;
    let activo = true;
    setCorpusError("");
    loadQuran()
      .then(c => { if (activo) setCorpus(c); })
      .catch(e => { if (activo) setCorpusError(e instanceof Error ? e.message : String(e)); });
    return () => { activo = false; };
  }, [intento]);
  useEffect(() => { localStorage.setItem("guia.rezo", rezo); localStorage.setItem("guia.escuela", escuela); localStorage.setItem("guia.completo", completo ? "1" : "0"); localStorage.setItem("guia.mujer", mujer ? "1" : "0"); }, [rezo, escuela, completo, mujer]);
  useEffect(() => { localStorage.setItem("guia.avance", avanceGuardado); localStorage.setItem("guia.tr", debajo.tr ? "1" : "0"); localStorage.setItem("guia.es", debajo.es ? "1" : "0"); }, [avanceGuardado, debajo]);
  const armado = useMemo(() => armarRezo(escuela, rezo, { completo, viajero, mujer, combinado, perfil }), [escuela, rezo, completo, viajero, mujer, combinado, perfil]);
  const elegirRezo = (k: Rezo) => { setRezo(k); setCombinado(false); };
  const seccion = (clave: string, titulo: string, pasos: Paso[]) => {
    if (!pasos.length) return null;
    const vis = pasos.filter(p => visible(p.estatus, completo));
    return <section key={clave} aria-labelledby={`guia-${clave}`}>
      <h2 className="guia-rakat" id={`guia-${clave}`}>{titulo}</h2>
      {vis.length ? vis.map((p, i) => <PasoBloque key={i} p={p} escuela={escuela} rezo={rezo} completo={completo} mujer={mujer} textos={textos} corpus={corpus} debajo={debajo} />)
        : <p className="guia-solo-completo">{pasos.length === 1 ? "Hay un paso recomendado" : `Hay ${pasos.length} pasos recomendados`} en el modo completo.</p>}
    </section>;
  };
  const revisadas = Object.keys(textos).length;
  const combinar = rezo === "dhuhr" || rezo === "maghrib";
  const m = MENSTRUACION[escuela];

  return <div className="guia">
    <div className="guia-selector" role="group" aria-label="Rezo">{(Object.keys(REZOS) as Rezo[]).map(k => <button key={k} className="guia-chip" aria-pressed={rezo === k} onClick={() => elegirRezo(k)}>{REZOS[k].nombre}<small>{viajero && REZOS[k].rakats === 4 ? 2 : REZOS[k].rakats}</small></button>)}</div>
    {ESCUELAS_VISIBLES.length > 1 && <div className="guia-selector" role="group" aria-label="Escuela">{ESCUELAS_VISIBLES.map(k => <button key={k} className="guia-chip" aria-pressed={escuela === k} onClick={() => setEscuela(k)}>{ESCUELAS[k].nombre}{k === "jafari" && <small>Sistani</small>}</button>)}</div>}
    <div className="guia-opciones">
      {!armado.practica && <label><input type="checkbox" checked={completo} onChange={e => setCompleto(e.target.checked)} />Completo (con lo recomendado)</label>}
      <label><input type="checkbox" checked={viajero} onChange={e => setViajero(e.target.checked)} />De viaje</label>
      <label><input type="checkbox" checked={mujer} onChange={e => setMujer(e.target.checked)} />Mujer</label>
      <label><input type="checkbox" checked={debajo.tr} onChange={e => setDebajo({ ...debajo, tr: e.target.checked })} />Transliteración</label>
      <label><input type="checkbox" checked={debajo.es} onChange={e => setDebajo({ ...debajo, es: e.target.checked })} />Traducción</label>
    </div>
    {debajo.tr && <ClaveTransliteracion />}
    <button className="guia-boton guia-empezar" onClick={() => setEtapa("preparar")}>Rezar {REZOS[rezo].nombre} con guía</button>
    {(formulasEstado === "error" || corpusError) && <div className="guia-aviso-preparacion" role="alert">
      {formulasEstado === "error" && <p>No se pudieron leer las fórmulas de la guía: {formulasError}</p>}
      {corpusError && <p>No se pudo abrir el texto del lector (Al-Fatiha y la sura): {corpusError}</p>}
      <button className="secondary-button" onClick={() => setIntento(n => n + 1)}>Reintentar</button>
    </div>}
    {formulasEstado === "listo" && revisadas === 0 && <p className="guia-aviso-preparacion">Guía en preparación: las fórmulas aparecen a medida que se transcriben y revisan. Al-Fatiha y la sura vienen del lector.</p>}
    {viajero && <Aviso titulo="De viaje" caso={VIAJE[escuela]} />}
    {mujer && <>
      <Aviso titulo="Para la mujer" caso={MUJER[escuela]} />
      <Aviso titulo="Durante la menstruación y el posparto">
        <p>No se reza, y esos rezos no se recuperan (en todas las escuelas). Si empieza o termina dentro del tiempo de un rezo, ese rezo puede quedar pendiente.</p>
        <p>Duración máxima según {ESCUELAS[escuela].nombre}: menstruación, {m.hayd}; posparto, {m.nifas}. Para los casos de hábito, conviene consultar.</p>
        {m.extra && <p>{m.extra}</p>}
        <p>Los avisos se pueden pausar desde «Adhan y avisos»; la app no guarda el motivo.</p>
      </Aviso>
    </>}
    {combinar && <Aviso titulo={`Combinar con ${rezo === "dhuhr" ? "Asr" : "Isha"}`} caso={COMBINAR[escuela]} />}

    <div className="guia-ritmo" aria-label="Ritmo del rezo: las posturas de cada rakʿa">
      {armado.rakats.map(k => {
        const tira: Postura[] = [];
        k.pasos.filter(p => visible(p.estatus, completo)).forEach(p => { if (p.postura !== tira[tira.length - 1] || p.postura === "postrado") tira.push(p.postura); });
        return <div className="guia-ritmo-fila" key={k.rakat}><span className="guia-ritmo-num">{k.rakat}</span>{tira.map((t, i) => <span key={i} title={NOMBRES_POSTURA[t]}><PosturaIcono postura={t} /></span>)}</div>;
      })}
      <p className="guia-ritmo-leyenda">El ritmo del rezo: cada fila es una rakʿa.</p>
    </div>

    {seccion("antes", combinado ? "Antes del rezo · unido al anterior" : "Antes del rezo", armado.antes)}
    {armado.rakats.map(k => seccion(`rakat-${k.rakat}`, `Rakʿa ${k.rakat} de ${armado.total}`, k.pasos))}
    {seccion("despues", "Después del rezo · taʿqībāt", armado.despues)}
    <FuentesGuia armado={armado} completo={completo} textos={textos} casos={[
      ...(viajero ? [{ titulo: "De viaje", fuente: VIAJE[escuela].fuente }] : []),
      ...(mujer ? [{ titulo: "Para la mujer", fuente: MUJER[escuela].fuente }, { titulo: "Menstruación y posparto", fuente: m.fuente },
        ...pasosDe(armado).flatMap(p => { const n = notaMujer(escuela, p, rezo); return n ? [{ titulo: `Mujer: ${p.nombre}`, fuente: n.fuente }] : []; })] : []),
      ...(combinar ? [{ titulo: `Combinar con ${rezo === "dhuhr" ? "Asr" : "Isha"}`, fuente: COMBINAR[escuela].fuente }] : []),
    ]} />

    {etapa === "preparar" && <PrepararHoja armado={armado} escuela={escuela} completo={completo} combinado={combinado} android={android} avance={avance} debajo={debajo}
      onAvance={setAvance} onDebajo={setDebajo} onCancelar={() => setEtapa("guia")} onEmpezar={() => setEtapa("acompanar")} />}
    {etapa === "acompanar" && <AcompanarRezo armado={armado} escuela={escuela} completo={completo} combinado={combinado} viajero={viajero} android={android} avance={avance} debajo={debajo}
      textos={textos} corpus={corpus} schedule={schedule} scheduleError={scheduleError} onMarked={onMarked} onSalir={() => setEtapa("guia")}
      onCombinar={siguiente => { setRezo(siguiente); setCombinado(true); setEtapa("preparar"); }} />}
  </div>;
}
