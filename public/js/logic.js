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

// ---- mismo libro ----
const sinExt = (s) => s.trim().replace(/\.(epub|pdf|docx?|mobi|azw3?)$/i, '');
const igualar = (s) => sinExt(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Vale si a uno le sobra el subtítulo o el autor: "Dune" y "Dune: A Novel" o "Frank Herbert - Dune".
// Si los dos traen algo distinto no se unen, para no mezclar tomos de una misma serie.
const partes = (s) => sinExt(s).split(/[:([\])]|_ | [-–—] /).map(igualar).filter((x) => x.length > 3);
export const sameBook = (a, b) => { const x = igualar(a), y = igualar(b); return !!x && !!y && (x === y || partes(b).includes(x) || partes(a).includes(y)); };
