// La app completa en http://localhost:8810, sin Cloudflare ni Amazon: base en memoria y el Amazon simulado de las pruebas.
// Para ver pantallas. Empieza de cero cada vez. Se entra por "Administro Bookclub" con la clave de abajo.
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import './armar.mjs';
import { amazon, d1 } from '../test/apoyo.mjs';
import worker from '../worker/index.js';

const DIST = fileURLToPath(new URL('../dist', import.meta.url)), PUERTO = 8810, CLAVE = 'clave-local-solo-para-probar';
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const env = { CLAVE, DB: d1() };
// Cada cuenta que se conecta recibe la siguiente de esta lista. El archivo tiene 200.000 de largo: 66000 es 33%.
amazon.cuentas = { A: { 'Un libro de prueba': 66000, 'Otro libro': 20000, 'Sin empezar': null }, B: { 'Un libro de prueba': 82000 }, C: { 'Un libro de prueba': 104500 } };
const turnos = Object.keys(amazon.cuentas);
amazon.proxima = turnos[0];

http.createServer(async (q, r) => {
  const u = new URL(q.url, `http://localhost:${PUERTO}`);
  if (u.pathname.startsWith('/api/')) {
    const partes = []; for await (const x of q) partes.push(x);
    const p = await worker.fetch(new Request(u, { method: q.method, headers: q.headers, body: q.method === 'POST' ? Buffer.concat(partes) : undefined }), env), cuerpo = Buffer.from(await p.arrayBuffer());
    if (u.pathname === '/api/esperando' && cuerpo.includes('"listo":true')) amazon.proxima = turnos[(turnos.indexOf(amazon.proxima) + 1) % turnos.length];
    // El libro simulado trae dos capítulos: para ver la lista de metas se le ponen veintiséis.
    env.DB.correr(`UPDATE fichas SET v = '${JSON.stringify({ total: 200000, toc: Array.from({ length: 26 }, (_, i) => [i * 7300 + 2000, i % 5 === 3 ? `Un título que cuenta de más ${i + 1}` : String(i + 1)]) })}'`);
    const cab = Object.fromEntries(p.headers);
    if (cab['set-cookie']) cab['set-cookie'] = cab['set-cookie'].replace(' Secure;', ''); // acá no hay https
    r.writeHead(p.status, cab); return r.end(cuerpo);
  }
  let f = DIST + (u.pathname === '/' ? '/index.html' : u.pathname);
  if (u.pathname.includes('..') || !existsSync(f)) f = DIST + '/index.html';
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] ?? 'text/plain' }); r.end(readFileSync(f));
}).listen(PUERTO, '127.0.0.1', () => console.log(`http://localhost:${PUERTO}  ·  clave: ${CLAVE}`));
