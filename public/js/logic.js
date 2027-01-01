// Las reglas. Sin pantalla ni guardado: las usan la app y el servidor.
export const DONE = 98; // al final suelen quedar notas o créditos
export const isDone = (pct) => pct != null && pct >= DONE;

// El nombre de un capítulo como se dice. Muchos índices traen solo el número.
export function chapterName(s) {
  const t = (s || '').trim(), n = t.match(/^(\d{1,3}|[IVXLC]+)\.?$/);
  if (!t || /^(cap[ií]tulo|chapter|parte?\b|pr[oó]logo|prologue|ep[ií]logo|epilogue|introducci[oó]n|introduction)/i.test(t)) return t;
  return n ? `Capítulo ${n[1]}` : `Capítulo: ${t}`;
}

// Seguir o esperar. `others`: los que cuentan, con su porcentaje. Se espera al más atrasado.
// Hasta `margin` puntos de ventaja se puede seguir.
export function readGroup(me, others, margin = 5) {
  if (isDone(me)) return { type: 'done' };
  if (me == null) return { type: 'unknown' };
  const con = others.filter((o) => o.pct != null).sort((a, b) => a.pct - b.pct);
  if (!con.length) return { type: 'alone' };
  const by = (o) => Math.round(Math.abs(o.pct - me)), last = con[0];
  if (last.pct < me && by(last) > 0) return { type: by(last) > margin ? 'wait' : 'ahead', id: last.id, by: by(last) };
  const next = con.find((o) => o.pct > me && by(o) > 0);
  return next ? { type: 'behind', id: next.id, by: by(next) } : { type: 'even', by: 0 };
}

// ---- metas: hasta dónde leen ----
// Lo que se puede decir de un capítulo sin contar nada: su número, o si es el prólogo. Vacío si solo tiene un título.
const SUELTOS = [[/^pr[oó]log(o|ue)\b/i, 'Prólogo'], [/^ep[ií]log(o|ue)\b/i, 'Epílogo'], [/^introducci?[oó]n\b/i, 'Introducción']];
export function chapterShort(s) {
  const t = (s || '').trim(), n = t.match(/^(?:cap[ií]tulo|chapter)\s+(\d{1,3}|[IVXLC]+)\b/i) ?? t.match(/^(\d{1,3}|[IVXLC]+)\s*(?:[.:)–—-]|$)/), p = t.match(/^part[e]?\s+(\d{1,3}|[IVXLC]+)\b/i);
  return n ? `Capítulo ${n[1].toUpperCase()}` : p ? `Parte ${p[1].toUpperCase()}` : SUELTOS.find(([r]) => r.test(t))?.[1] ?? '';
}
// Los capítulos de una copia, con el porcentaje donde empieza y donde termina cada uno.
// Los que terminan pasado el 98% no están: eso es "hasta el final".
export function chapters({ total, toc } = {}) {
  if (!total || !toc) return [];
  return toc.map(([d, nombre], i) => ({ nombre, desde: d / total * 100, hasta: Math.min(100, (toc[i + 1]?.[0] ?? total) / total * 100) })).filter((c) => c.hasta > c.desde && c.hasta < DONE);
}
// El mismo capítulo en otra copia: por número o título, el más cercano. Si queda lejos, es otro.
const clave = (s) => chapterShort(s) || igualar(s || '');
export function findChapter(caps, nombre, hasta) {
  const k = clave(nombre), c = k && caps.filter((x) => clave(x.nombre) === k).sort((a, b) => Math.abs(a.hasta - hasta) - Math.abs(b.hasta - hasta))[0];
  return c && Math.abs(c.hasta - hasta) <= 15 ? c : null;
}
// Dónde cae la meta en la copia de cada uno.
export const goalPct = (meta, ficha) => (meta.nombre && findChapter(chapters(ficha), meta.nombre, meta.pct)?.hasta) || meta.pct;
// El Kindle guarda dónde empieza la página: en la última del capítulo falta un poco para el que sigue.
export const reached = (pct, meta, total) => pct != null && (isDone(pct) || pct >= meta - Math.min(1.5, Math.max(0.5, total ? 2500 / total * 100 : 0)));
// Con meta no corre el margen: se sigue hasta la meta y ahí se espera al resto.
export function readGoal(me, others) {
  if (!me.llego) return { type: 'go' };
  const faltan = others.filter((o) => !o.llego);
  return { type: !others.length ? 'solo' : faltan.length ? 'reached' : 'all', faltan: faltan.filter((o) => o.pct != null).sort((a, b) => a.pct - b.pct), sin: faltan.filter((o) => o.pct == null) };
}

// Diccionarios y manuales que vienen con el Kindle, en los idiomas en que los manda.
const REFERENCIA = [
  /\b(diccionario|dictionary|dictionnaire|dizionario|dicion[aá]rio|woordenboek|thesaurus|duden|zingarelli|priberam|lexicon)\b|w[oö]rterbuch/i,
  /shabd|\bci ?dian\b|\bzi ?dian\b|\bnigha?ntu\b|\bakara?dh?i\b|[词詞辞字][典書书]|大辞[泉林]|英和|和英|словар|قاموس|मराठी|शब्द/i,
  /kindle.*(user.?s guide|gu[ií]a del usuario)|(user.?s guide|gu[ií]a del usuario).*kindle/i,
];
export const isReference = (titulo) => REFERENCIA.some((r) => r.test(titulo));

// ---- mismo libro ----
const sinExt = (s) => s.trim().replace(/\.(epub|pdf|docx?|mobi|azw3?)$/i, '');
const igualar = (s) => sinExt(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Vale si a uno le sobra el subtítulo o el autor: "Dune" y "Dune: A Novel" o "Frank Herbert - Dune".
// Si los dos traen algo distinto no se unen, para no mezclar tomos de una misma serie.
const partes = (s) => sinExt(s).split(/[:([\])]|_ | (?:--?|–|—) /).map(igualar).filter((x) => x.length > 3);
// ---- título y autor presentables ----
// "Weir, Andy" queda "Andy Weir". Si los dos lados son nombres completos, son dos autores y no se toca.
const nombresEn = (s) => s.split(/\s+/).filter((w) => !/^.\.?$/.test(w)).length;
export const flipName = (s) => { const x = s.split(',').map((y) => y.trim()); return x.length === 2 && x[0] && x[1] && !(nombresEn(x[0]) > 1 && nombresEn(x[1]) > 1) ? `${x[1]} ${x[0]}` : s.trim(); };
const palabras = (s) => igualar(s).split(' ').sort().join(' ');
// Muchos libros llegan con el nombre del archivo: "Autor - Saga 03 - Título -- Autor -- Editorial, 2008 -- ...".
// Saca lo que se reconoce como autor, saga o fuente. Si no queda nada, deja el original.
export function cleanBook(titulo, autor = '') {
  const original = (titulo || '').trim(), tramos = sinExt(original).split(/\s+--\s+/);
  // El autor de adentro del archivo puede faltar o estar mal: para limpiar vale también el que figura en el nombre.
  // En lo que se mandó por mail, el "autor" es la dirección de quien lo mandó.
  const dentro = /^(unknown|desconocido|an[oó]nimo|calibre)$|^\S+@\S+$/i.test((autor || '').trim()) ? '' : flipName(autor || ''), fuera = tramos.length > 2 ? flipName(tramos[1]) : '', quien = dentro || fuera;
  const nombres = [dentro, fuera].flatMap((q) => [q, ...q.split(/,\s|[;&]/)]).map(palabras).filter(Boolean);
  const esAutor = (s) => !!palabras(s) && nombres.includes(palabras(s));
  let t = tramos[0].replace(/_ /g, ': ').replace(/_/g, ' ').replace(/^\[[^\]]*\]\s*/, '');
  t = t.replace(/\s*\(([^()]*)\)/g, (x, d) => (esAutor(d) || /z-?lib|libgen|anna.?s archive/i.test(d) ? '' : x)).replace(/\s+by\s+(.+)$/i, (x, d) => (esAutor(d) ? '' : x));
  let ps = t.split(/\s+[-–—]\s+/).map((x) => x.trim()).filter(Boolean);
  if (ps.length > 1) ps = ps.filter((x) => !esAutor(x));
  if (ps.length > 1) ps = ps.filter((x, i) => i === ps.length - 1 || !/^.*[^\d\s]\s*#?\d{1,3}$/.test(x)); // "Dune 03"
  return { titulo: ps.join(' - ').replace(/\s+/g, ' ').trim() || original, autor: quien };
}

export const sameBook = (a, b) => igual(a, b) || igual(cleanBook(a).titulo, cleanBook(b).titulo) || igual(cleanBook(a).titulo, b) || igual(a, cleanBook(b).titulo);
const igual = (a, b) => { const x = igualar(a), y = igualar(b); return !!x && !!y && (x === y || partes(b).includes(x) || partes(a).includes(y)); };
