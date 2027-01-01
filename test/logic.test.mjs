import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterName, chapterShort, chapters, cleanBook, goalPct, isDone, isReference, reached, readGoal, readGroup, sameBook } from '../public/js/logic.js';
const g = (me, ...o) => { const r = readGroup(me, o.map((pct, i) => ({ id: 'abc'[i], pct }))); return [r.type, r.id, r.by].filter((x) => x !== undefined).join(' '); };
test('seguir o esperar entre varios', () => {
  assert.equal(g(10, 22), 'behind a 12'); assert.equal(g(10, 40, 22), 'behind b 12', 'hasta el que sigue, no el primero');
  assert.equal(g(26, 20, 50), 'wait a 6', 'se espera al más atrasado'); assert.equal(g(25, 20, 50), 'ahead a 5');
  assert.equal(g(20.2, 20), 'even 0'); assert.equal(g(20, null), 'alone'); assert.equal(g(null, 20), 'unknown'); assert.equal(g(99, 20), 'done'); assert.equal(g(50, 100), 'behind a 50'); assert.equal(g(20.2, 20, 30), 'behind b 10');
  assert.ok(isDone(98) && !isDone(97.9) && !isDone(null));
});
test('nombre del capítulo', () => { for (const [a, b] of [['11', 'Capítulo 11'], ['XIV.', 'Capítulo XIV'], ['Chapter 11', 'Chapter 11'], ['Prólogo', 'Prólogo'], ['La nave', 'Capítulo: La nave'], [undefined, '']]) assert.equal(chapterName(a), b); });
test('mismo libro', () => {
  for (const o of ['Project Hail Mary: A Novel', 'Andy Weir - Project Hail Mary.epub', 'PROJECT_HAIL_MARY', 'Project Hail Mary_ A Novel']) assert.ok(sameBook('Project Hail Mary', o) && sameBook(o, 'Project Hail Mary'), o);
  for (const [a, b] of [['Dune', 'Dune Messiah'], ['Saga: uno', 'Saga: dos'], ['¿?', '...']]) assert.ok(!sameBook(a, b), a);
});

test('título y autor limpios', () => {
  const t = (a, b) => Object.values(cleanBook(a, b)).join(' | ');
  const caos = 'Herbert, Frank - Dune 03 - Children of Dune -- Herbert, Frank -- Penguin Random House LLC, New York, 2008 -- Penguin Publishing Group -- 9781101157879';
  assert.equal(t(caos, 'Frank Herbert'), 'Children of Dune | Frank Herbert'); assert.equal(t(caos), 'Children of Dune | Frank Herbert'); assert.equal(t(caos, 'Unknown'), 'Children of Dune | Frank Herbert'); assert.equal(cleanBook(caos, 'Otro Autor').titulo, 'Children of Dune');
  for (const [a, b, c] of [['Andy Weir - Project Hail Mary.epub', 'Andy Weir', 'Project Hail Mary'], ['Project Hail Mary (Andy Weir) (z-lib.org)', 'Andy Weir', 'Project Hail Mary'], ['Project_Hail_Mary', '', 'Project Hail Mary'], ['Sapiens_ A Brief History', 'Yuval Noah Harari', 'Sapiens: A Brief History'], ['Good Omens by Neil Gaiman, Terry Pratchett', 'Neil Gaiman, Terry Pratchett', 'Good Omens'],
    ['1984', 'George Orwell', '1984'], ['Catch-22', 'Joseph Heller', 'Catch-22'], ['Fahrenheit 451', 'Ray Bradbury', 'Fahrenheit 451'], ['Stand by Me', 'Stephen King', 'Stand by Me'], ['Frankenstein (1818)', 'Mary Shelley', 'Frankenstein (1818)'], ['Frank Herbert', 'Frank Herbert', 'Frank Herbert'], ['Mistborn - El imperio final', 'Brandon Sanderson', 'Mistborn - El imperio final']]) assert.equal(cleanBook(a, b).titulo, c, a);
  assert.ok(sameBook(caos, 'Children of Dune')); assert.ok(sameBook('Children of Dune: A Novel', caos)); assert.ok(!sameBook(caos, 'Dune')); assert.ok(!sameBook(caos, caos.replace('03 - Children of Dune', '02 - Dune Messiah')));
});

test('diccionarios', () => {
  for (const t of ['The New Oxford American Dictionary', 'Diccionario de la lengua española', 'Duden – Das Wörterbuch', 'Le Nouveau Dictionnaire', 'Kindle User’s Guide', 'Texlang Marathi Shabdabhandar (Marathi Edition)', 'Rajpal Hindi Shabdkosh (Hindi Edition)', 'Shabdhatharavali (Malayalam Edition)', 'Xian Dai Han Yu Ci Dian (现代汉语词典) (Chinese Edition)']) assert.ok(isReference(t), t);
  for (const t of ['Children of Dune', 'Project Hail Mary', 'Guía del autoestopista galáctico', 'The Final Empire', 'World Order', 'Piranesi', 'Hamlet']) assert.ok(!isReference(t), t);
});

test('autor presentable en el selector', () => { assert.equal(cleanBook('cover', 'alguien@mail.com').autor, ''); assert.equal(cleanBook('The Hero of Ages', 'Sanderson, Brandon').autor, 'Brandon Sanderson'); assert.equal(cleanBook('Good Omens', 'Neil Gaiman, Terry Pratchett').autor, 'Neil Gaiman, Terry Pratchett'); });

test('capítulos y metas', () => {
  for (const [a, b] of [['11', 'Capítulo 11'], ['Chapter 11: The End', 'Capítulo 11'], ['12. La nave', 'Capítulo 12'], ['xiv', ''], ['XIV', 'Capítulo XIV'], ['Parte 2: La caída', 'Parte 2'], ['Part II', 'Parte II'], ['Prologue', 'Prólogo'], ['Epílogo', 'Epílogo'], ['Muere Juan', ''], ['2 años después', ''], ['1984', ''], ['', '']]) assert.equal(chapterShort(a), b, a);
  const f = { total: 1000, toc: [[0, 'Tapa'], [0, '1'], [100, '2'], [300, '3'], [500, 'La nave'], [985, 'Notas']] }, c = chapters(f);
  assert.deepEqual(c.map((x) => [x.nombre, x.hasta]), [['1', 10], ['2', 30], ['3', 50]], 'lo que termina pasado el 98% es el final'); assert.deepEqual(chapters({ total: null, toc: [] }), []);
  assert.equal(goalPct({ pct: 33, nombre: 'Chapter 2' }, f), 30, 'el mismo capítulo en otra copia'); assert.equal(goalPct({ pct: 80, nombre: '2' }, f), 80, 'muy lejos: es otro'); assert.equal(goalPct({ pct: 33, nombre: 'Otro' }, f), 33); assert.equal(goalPct({ pct: 33 }, undefined), 33);
  assert.ok(reached(44.6, 45) && !reached(44.4, 45) && reached(44.1, 45, 250000) && !reached(null, 45) && reached(98, 100) && !reached(97, 100));
  const g = (me, ...o) => { const r = readGoal({ llego: me }, o.map((pct, i) => ({ id: i, pct, llego: pct >= 45 }))); return [r.type, r.faltan?.map((x) => x.pct).join(), r.sin?.length].join(' '); };
  assert.equal(g(false, 90), 'go  '); assert.equal(g(true, 41, 30, 50), 'reached 30,41 0'); assert.equal(g(true, 50), 'all  0'); assert.equal(g(true, null), 'reached  1'); assert.equal(g(true), 'solo  0');
});
