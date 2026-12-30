import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, LoaderCircle, Search, X } from "lucide-react";
import { SURAS } from "../lib/quran";
import { buscar, cargarIndice, cargarSura, FUENTE_CORPUS, type AyaAnalisis, type IndiceDiccionario, type Lema, type PalabraAnalisis, type PalabraLexico, type SuraLexico } from "../lib/diccionario";
import "../styles/diccionario.css";

/**
 * Qur’an › Diccionario. Estados y transiciones:
 * - Índice (`indice.json`, instalado con la app): `cargando` → `listo` | `error` con Reintentar. Sin índice no hay
 *   búsqueda ni fichas; el error no se confunde con «sin resultados».
 * - Vista (pila interna, `pila`): `inicio` (búsqueda + lista de Palabras o Raíces) → `lema` → `raiz` → … «Volver»
 *   saca una ficha; un pedido externo (`pedido`, desde el lector) abre esa ficha sobre el inicio. No se persiste:
 *   al volver a la sección se empieza por el inicio, salvo pedido.
 * - Búsqueda: local y en vivo sobre el índice. Consulta vacía → todo, por frecuencia; sin coincidencias → estado vacío
 *   explícito con la consulta. Las listas largas se muestran de a `PAGINA` con «Mostrar más».
 * - Aparición desplegada en una ficha de lema: carga el análisis de su sura bajo demanda (`cargando` → `listo` |
 *   `error` con Reintentar). Una respuesta tardía de otra aparición se descarta (`pedidoSura`).
 * Solo lectura: no hay ediciones ni guardado.
 */

const PAGINA = 60;
/** «Al-Fātiḥa, Al-Baqara y Āl ʿImrān». */
const listaSuras = (nums: number[]) => { const n = nums.map(x => SURAS[x - 1].name); return n.length > 1 ? `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}` : n[0] ?? ""; };
type Vista = { tipo: "lema"; id: number } | { tipo: "raiz"; raiz: string };
type Carga<T> = { estado: "cargando" } | { estado: "error"; error: string } | { estado: "listo"; datos: T };

export interface DiccionarioProps {
  /** Ficha pedida desde fuera (el lector). `n` distingue dos pedidos iguales seguidos. */
  pedido?: { lema: number; n: number } | null;
  onOpenAyah: (sura: number, aya: number) => void;
}

export default function Diccionario({ pedido, onOpenAyah }: DiccionarioProps) {
  const [indice, setIndice] = useState<Carga<IndiceDiccionario>>({ estado: "cargando" });
  const [intento, setIntento] = useState(0);
  const [pila, setPila] = useState<Vista[]>([]);
  const [consulta, setConsulta] = useState("");
  const [modo, setModo] = useState<"palabras" | "raices">("palabras");
  const [mostrar, setMostrar] = useState(PAGINA);
  const arriba = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    setIndice({ estado: "cargando" });
    cargarIndice().then(datos => { if (vivo) setIndice({ estado: "listo", datos }); }).catch(e => { if (vivo) setIndice({ estado: "error", error: String(e) }); });
    return () => { vivo = false; };
  }, [intento]);
  useEffect(() => { if (pedido) setPila([{ tipo: "lema", id: pedido.lema }]); }, [pedido]);
  useEffect(() => { setMostrar(PAGINA); }, [consulta, modo]);
  useEffect(() => { arriba.current?.closest("main")?.scrollTo({ top: 0 }); }, [pila.length, pila[pila.length - 1]]);

  const datos = indice.estado === "listo" ? indice.datos : null;
  const porId = useMemo(() => new Map((datos?.lemas ?? []).map(l => [l.id, l])), [datos]);
  const resultados = useMemo(() => datos ? buscar(datos.lemas, consulta) : [], [datos, consulta]);
  const raices = useMemo(() => {
    if (!datos) return [];
    const veces = (r: string) => datos.raices[r].lemas.reduce((n, id) => n + (porId.get(id)?.n ?? 0), 0);
    const ids = new Set(resultados.map(l => l.id));
    return Object.keys(datos.raices).filter(r => !consulta.trim() || datos.raices[r].lemas.some(id => ids.has(id)))
      .map(r => ({ raiz: r, veces: veces(r) })).sort((a, b) => b.veces - a.veces);
  }, [datos, resultados, consulta, porId]);

  if (indice.estado === "cargando") return <p className="cargando" role="status"><span className="spinner" aria-hidden="true" />Abriendo el diccionario…</p>;
  if (indice.estado === "error") return <div className="aviso aviso--error" role="alert"><div className="aviso__cuerpo"><p className="aviso__texto">No se pudo abrir el diccionario: {indice.error}</p></div><button type="button" className="boton boton--texto" onClick={() => setIntento(n => n + 1)}>Reintentar</button></div>;
  const d = indice.datos;
  const abrir = (v: Vista) => setPila(p => [...p, v]);
  const volver = () => setPila(p => p.slice(0, -1));
  const actual = pila[pila.length - 1];

  if (actual) {
    const anterior = pila[pila.length - 2];
    const rotuloVolver = !anterior ? "Diccionario" : anterior.tipo === "raiz" ? `Raíz ${anterior.raiz}` : porId.get(anterior.id)?.ar ?? "Volver";
    return <div className="dicc" ref={arriba}>
      <button type="button" className="boton boton--texto dicc-volver" onClick={volver}><ChevronLeft size={18} aria-hidden="true" />{rotuloVolver}</button>
      {actual.tipo === "lema"
        ? (porId.get(actual.id) ? <FichaLema key={actual.id} lema={porId.get(actual.id)!} indice={d} onRaiz={r => abrir({ tipo: "raiz", raiz: r })} onOpenAyah={onOpenAyah} />
          : <p className="dicc-vacio">Esta entrada ya no está en el diccionario.</p>)
        : <FichaRaiz raiz={actual.raiz} indice={d} porId={porId} onLema={id => abrir({ tipo: "lema", id })} />}
    </div>;
  }

  const total = modo === "palabras" ? resultados.length : raices.length;
  return <div className="dicc" ref={arriba}>
    <div className="dicc-busqueda">
      <Search size={18} aria-hidden="true" />
      <input type="search" value={consulta} onChange={e => setConsulta(e.target.value)} placeholder="Buscar en árabe, transliteración o español" aria-label="Buscar en el diccionario" />
      {consulta && <button type="button" className="boton boton--icono" aria-label="Borrar la búsqueda" onClick={() => setConsulta("")}><X size={18} /></button>}
    </div>
    <div className="segmentado dicc-modo" role="tablist" aria-label="Ver">
      <button type="button" role="tab" aria-selected={modo === "palabras"} onClick={() => setModo("palabras")}>Palabras</button>
      <button type="button" role="tab" aria-selected={modo === "raices"} onClick={() => setModo("raices")}>Raíces</button>
    </div>
    <p className="dicc-cobertura">{consulta.trim() ? `${total} ${modo === "palabras" ? (total === 1 ? "palabra" : "palabras") : (total === 1 ? "raíz" : "raíces")}` : `${d.lemas.length} palabras y ${Object.keys(d.raices).length} raíces`} · {listaSuras(d.suras)}</p>
    {total === 0 ? <p className="dicc-vacio">No hay {modo === "palabras" ? "palabras" : "raíces"} que coincidan con «{consulta.trim()}».</p>
      : <ul className="lista dicc-lista">
        {modo === "palabras" ? resultados.slice(0, mostrar).map(l => <li key={l.id}><button type="button" className="fila dicc-fila" onClick={() => abrir({ tipo: "lema", id: l.id })}>
          <span className="dicc-fila-ar" lang="ar" dir="rtl">{l.ar}</span>
          <span className="fila__cuerpo"><span className="fila__rotulo">{l.es}</span><span className="fila__nota"><i>{l.tr}</i> · {l.cat[0]}{l.raiz ? <> · <span lang="ar" dir="rtl">{l.raiz}</span></> : null}</span></span>
          <span className="dicc-veces">{l.n}</span><ChevronRight size={18} aria-hidden="true" />
        </button></li>)
        : raices.slice(0, mostrar).map(r => <li key={r.raiz}><button type="button" className="fila dicc-fila" onClick={() => abrir({ tipo: "raiz", raiz: r.raiz })}>
          <span className="dicc-fila-ar" lang="ar" dir="rtl">{r.raiz}</span>
          <span className="fila__cuerpo"><span className="fila__rotulo">{d.raices[r.raiz].sentido || "—"}</span><span className="fila__nota">{d.raices[r.raiz].lemas.length} {d.raices[r.raiz].lemas.length === 1 ? "palabra" : "palabras"}</span></span>
          <span className="dicc-veces">{r.veces}</span><ChevronRight size={18} aria-hidden="true" />
        </button></li>)}
      </ul>}
    {total > mostrar && <button type="button" className="boton boton--secundario boton--bloque dicc-mas" onClick={() => setMostrar(m => m + PAGINA)}>Mostrar más ({total - mostrar})</button>}
    <Creditos indice={d} />
  </div>;
}

function Creditos({ indice }: { indice: IndiceDiccionario }) {
  return <p className="dicc-creditos">Raíz, lema y morfología: <a href={FUENTE_CORPUS} target="_blank" rel="noreferrer">Quranic Arabic Corpus</a> 0.4 (Kais Dukes, GNU GPL). Significados, iʿrāb y notas elaborados con ayuda de IA y revisados; pueden contener errores y no reemplazan un diccionario ni un tafsir.{indice.tafsir ? " Las referencias de tafsir sin cotejar se indican en cada aleya." : ""}</p>;
}

function FichaRaiz({ raiz, indice, porId, onLema }: { raiz: string; indice: IndiceDiccionario; porId: Map<number, Lema>; onLema: (id: number) => void }) {
  const r = indice.raices[raiz];
  if (!r) return <p className="dicc-vacio">Esta raíz no está en el diccionario.</p>;
  const lemas = r.lemas.map(id => porId.get(id)).filter((l): l is Lema => !!l).sort((a, b) => b.n - a.n);
  const veces = lemas.reduce((n, l) => n + l.n, 0);
  return <article className="dicc-ficha">
    <header className="dicc-cab">
      <h2 className="dicc-cab-ar" lang="ar" dir="rtl">{raiz}</h2>
      <p className="dicc-cab-es">{r.sentido || "Raíz"}</p>
      <p className="dicc-cab-meta">Raíz · {lemas.length} {lemas.length === 1 ? "palabra" : "palabras"} · {veces} {veces === 1 ? "aparición" : "apariciones"}</p>
    </header>
    <ul className="lista dicc-lista">{lemas.map(l => <li key={l.id}><button type="button" className="fila dicc-fila" onClick={() => onLema(l.id)}>
      <span className="dicc-fila-ar" lang="ar" dir="rtl">{l.ar}</span>
      <span className="fila__cuerpo"><span className="fila__rotulo">{l.es}</span><span className="fila__nota"><i>{l.tr}</i> · {l.cat[0]}</span></span>
      <span className="dicc-veces">{l.n}</span><ChevronRight size={18} aria-hidden="true" />
    </button></li>)}</ul>
  </article>;
}

function FichaLema({ lema, indice, onRaiz, onOpenAyah }: { lema: Lema; indice: IndiceDiccionario; onRaiz: (r: string) => void; onOpenAyah: (sura: number, aya: number) => void }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const [sura, setSura] = useState<{ sura: number; carga: Carga<Record<string, AyaAnalisis>> } | null>(null);
  const [mostrar, setMostrar] = useState(PAGINA);
  const pedidoSura = useRef(0);
  const porSura = useMemo(() => {
    const m = new Map<number, typeof lema.oc>();
    for (const o of lema.oc) m.set(o[0], [...(m.get(o[0]) ?? []), o]);
    return [...m.entries()];
  }, [lema]);

  function cargar(s: number) {
    const n = ++pedidoSura.current;
    setSura({ sura: s, carga: { estado: "cargando" } });
    cargarSura(s).then(d => { if (pedidoSura.current === n) setSura({ sura: s, carga: { estado: "listo", datos: d.ayas } }); })
      .catch(e => { if (pedidoSura.current === n) setSura({ sura: s, carga: { estado: "error", error: String(e) } }); });
  }
  function alternar(clave: string, s: number) {
    if (abierta === clave) { setAbierta(null); return; }
    setAbierta(clave);
    if (!sura || sura.sura !== s || sura.carga.estado === "error") cargar(s);
  }

  let quedan = mostrar;
  const raiz = lema.raiz ? indice.raices[lema.raiz] : null;
  return <article className="dicc-ficha">
    <header className="dicc-cab">
      <h2 className="dicc-cab-ar" lang="ar" dir="rtl">{lema.ar}</h2>
      <p className="dicc-cab-tr"><i>{lema.tr}</i></p>
      <p className="dicc-cab-es">{lema.es}</p>
      {lema.sentidos.length > 0 && <p className="dicc-cab-sentidos">También: {lema.sentidos.join(" · ")}</p>}
      <p className="dicc-cab-meta">{lema.cat.join(" · ")} · {lema.n} {lema.n === 1 ? "aparición" : "apariciones"} en {listaSuras(indice.suras)}{lema.nq > lema.n ? ` · ${lema.nq} en todo el Qur’an` : ""}</p>
    </header>
    {lema.raiz && <button type="button" className="fila dicc-raiz" onClick={() => onRaiz(lema.raiz!)}>
      <span className="dicc-fila-ar" lang="ar" dir="rtl">{lema.raiz}</span>
      <span className="fila__cuerpo"><span className="fila__rotulo">Raíz</span><span className="fila__nota">{raiz?.sentido}{raiz && raiz.lemas.length > 1 ? ` · ${raiz.lemas.length} palabras de esta raíz` : ""}</span></span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>}
    <h3 className="dicc-sub">Dónde aparece</h3>
    {porSura.map(([s, ocs]) => {
      if (quedan <= 0) return null;
      const vis = ocs.slice(0, quedan); quedan -= vis.length;
      return <section key={s} className="dicc-sura" aria-label={SURAS[s - 1].name}>
        <h4>{s}. {SURAS[s - 1].name} <span>{ocs.length}</span></h4>
        <ul className="lista dicc-lista">{vis.map(([os, a, n, ar, lit]) => {
          const clave = `${os}:${a}:${n}`, open = abierta === clave;
          const carga = sura && sura.sura === os ? sura.carga : null;
          const aya = carga?.estado === "listo" ? carga.datos[String(a)] : undefined;
          const w = aya?.w.find(x => x.n === n);
          return <li key={clave} className={"dicc-oc" + (open ? " abierta" : "")}>
            <button type="button" className="fila dicc-fila" aria-expanded={open} onClick={() => alternar(clave, os)}>
              <span className="dicc-ref">{os}:{a}</span>
              <span className="fila__cuerpo"><span className="fila__rotulo dicc-oc-ar" lang="ar" dir="rtl">{ar}</span><span className="fila__nota">{lit}</span></span>
              <ChevronRight size={18} aria-hidden="true" className="dicc-chevron" />
            </button>
            {open && <div className="dicc-oc-cuerpo">
              {!carga || carga.estado === "cargando" ? <p className="cargando" role="status"><LoaderCircle size={16} className="quran-state-spinner" />Cargando el análisis…</p>
                : carga.estado === "error" ? <div className="aviso aviso--error aviso--compacto" role="alert"><div className="aviso__cuerpo"><p className="aviso__texto">No se pudo cargar el análisis: {carga.error}</p></div><button type="button" className="boton boton--texto" onClick={() => cargar(os)}>Reintentar</button></div>
                : w && aya ? <FichaPalabra palabra={w} aya={aya} />
                : <p className="dicc-vacio">No se encontró esta palabra en el análisis de {os}:{a}.</p>}
              <button type="button" className="boton boton--secundario" onClick={() => onOpenAyah(os, a)}><BookOpen size={16} />Abrir {os}:{a} en el lector</button>
            </div>}
          </li>;
        })}</ul>
      </section>;
    })}
    {lema.oc.length > mostrar && <button type="button" className="boton boton--secundario boton--bloque dicc-mas" onClick={() => setMostrar(m => m + PAGINA)}>Mostrar más ({lema.oc.length - mostrar})</button>}
    <Creditos indice={indice} />
  </article>;
}

/**
 * Análisis de una palabra en su aleya (el diccionario y la capa del lector). Sin estado propio salvo los
 * desplegables: lo literal, el sentido en la aleya y la ficha gramatical a la vista; iʿrāb, sintaxis y tafsir plegados.
 */
export function FichaPalabra({ palabra: w, aya, compacta = false }: { palabra: PalabraAnalisis; aya: AyaAnalisis; compacta?: boolean }) {
  return <div className={"dicc-palabra" + (compacta ? " compacta" : "")}>
    {!compacta && <p className="dicc-pal-cab"><span lang="ar" dir="rtl">{w.ar}</span> <i>{w.tr}</i></p>}
    <p className="dicc-pal-lit">{w.lit}</p>
    {w.ctx && w.ctx !== w.lit && <p className="dicc-pal-ctx">En esta aleya: {w.ctx}</p>}
    <dl className="dicc-datos">
      {w.raiz && <><dt>Raíz</dt><dd><span lang="ar" dir="rtl">{w.raiz}</span>{w.rs ? ` · ${w.rs}` : ""}</dd></>}
      <dt>Categoría</dt><dd>{w.cat}</dd>
      <dt>Morfología</dt><dd>{w.morf}</dd>
      {w.seg.length > 1 && <><dt>Partes</dt><dd><ul className="dicc-seg">{w.seg.map(([ar, f], i) => <li key={i}><span lang="ar" dir="rtl">{ar}</span> {f}</li>)}</ul></dd></>}
    </dl>
    <details className="dicc-det" open={!compacta}>
      <summary>Iʿrāb (función gramatical)</summary>
      <p className="dicc-irab-ar" lang="ar" dir="rtl">{w.irab[0]}</p>
      <p>{w.irab[1]}</p>
    </details>
    {w.nota && <details className="dicc-det" open={!compacta}><summary>Nota</summary><p>{w.nota}</p></details>}
    <details className="dicc-det"><summary>Sintaxis de la aleya</summary><p>{aya.sint}</p></details>
    {aya.tafsir && aya.tafsir.length > 0 && <details className="dicc-det"><summary>Tafsir de la aleya</summary>
      {aya.tafsir.map((t, i) => <div key={i} className="dicc-tafsir">
        <p className="dicc-tafsir-tema">{t.tema}</p>
        <p><b>Lectura sunní:</b> {t.sunni}</p>
        <p><b>Lectura chií:</b> {t.chii}</p>
        {t.verificacion !== "cotejado" && <p className="dicc-sin-cotejar">Referencias sin cotejar.</p>}
      </div>)}
    </details>}
  </div>;
}

/**
 * Ficha de nivel de diccionario (suras sin análisis completo): significado del lema si ya está en el Diccionario,
 * si no el sentido de su raíz; raíz, categoría, morfología y partes según el Quranic Arabic Corpus. Sin iʿrāb.
 */
export function FichaLexica({ palabra: [lid, mf, partes], lex }: { palabra: PalabraLexico; lex: SuraLexico }) {
  const [ar, raiz, rs, cat, es, tr] = lex.lemas[String(lid)] ?? ["", null, "", "", null, null];
  return <div className="dicc-palabra compacta">
    <p className="dicc-pal-lit">{es ?? (rs ? `De la raíz de «${rs}»` : "Significado todavía no preparado")}</p>
    <dl className="dicc-datos">
      <dt>Diccionario</dt><dd><span lang="ar" dir="rtl">{ar}</span>{tr ? <> · <i>{tr}</i></> : null}</dd>
      {raiz && <><dt>Raíz</dt><dd><span lang="ar" dir="rtl">{raiz}</span>{rs ? ` · ${rs}` : ""}</dd></>}
      <dt>Categoría</dt><dd>{cat}</dd>
      <dt>Morfología</dt><dd>{lex.et[mf]}</dd>
      {partes.length > 1 && <><dt>Partes</dt><dd><ul className="dicc-seg">{partes.map(([f, e], i) => <li key={i}><span lang="ar" dir="rtl">{f}</span> {lex.et[e]}</li>)}</ul></dd></>}
    </dl>
    <p className="dicc-lexica-nota">Ficha de diccionario. El análisis completo de esta sura (sentido en la aleya e iʿrāb) todavía no está preparado.</p>
  </div>;
}
