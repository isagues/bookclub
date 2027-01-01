import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterName, isDone, readGroup, sameBook } from '../public/js/logic.js';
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
