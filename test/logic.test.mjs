import test from 'node:test';
import assert from 'node:assert/strict';
import { chapterName, cleanBook, isDone, isReference, readGroup, sameBook } from '../public/js/logic.js';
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
