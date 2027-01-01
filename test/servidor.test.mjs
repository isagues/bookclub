import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { PEM, amazon, d1 } from './apoyo.mjs';
const CLAVE = 'una-clave-bien-larga-de-prueba';
let env, w;
const real = Date.now; let salto = 0; Date.now = () => real() + salto;
beforeEach(async () => { w = (await import('../worker/index.js?' + Math.random())).default; env = { CLAVE, DB: d1() }; salto = 0; Object.assign(amazon, { cuentas: { N: { 'Project Hail Mary': 90000, Dune: null }, G: { 'Hail': 5, 'Project Hail Mary: A Novel': 120000 }, M: { 'Proyecto Hail Mary': 20000 } }, vistos: [], confirmado: true, soloLlave: true, rechaza: new Set() }); });
const celu = () => { let c = ''; return async (accion, d = {}, h = {}) => {
  const r = await w.fetch(new Request('https://b.test/api/' + accion, { method: 'POST', headers: { 'content-type': 'application/json', ...(c && { cookie: c }), ...h }, body: JSON.stringify(d) }), env);
  if (r.headers.get('set-cookie')) c = r.headers.get('set-cookie').split(';')[0];
  const j = await r.json(); j.s = r.status; j.cookie = c; return j;
}; };
async function admin() { const n = celu(); await n('entrar', { clave: CLAVE, nombre: 'Nacho' }); await conecta(n, 'N'); return n; }
async function conecta(c, cuenta) { amazon.proxima = cuenta; await c('conectar'); return c('esperando'); }
const idDe = async (c, t) => (await c('libros')).libros.find((l) => l.titulo === t).id;
async function conLectura() { const n = await admin(), r = await n('crear', { doc: await idDe(n, 'Project Hail Mary') }); return [n, r.lectura, r.estado]; }
async function invitada(n, lectura, nombre, cuenta) { const c = celu(), { codigo } = await n('invitar', { lectura }); await c('entrar', { codigo, nombre }); if (cuenta) await conecta(c, cuenta); return c; }
const ver = async (c) => (await c('inicio')).estado.lecturas[0];

test('sin cuenta no se ve nada', async () => {
  const x = celu();
  for (const a of ['inicio', 'libros', 'crear', 'invitar', 'personas', 'borrar-cuenta', 'celu', 'noexiste']) assert.equal((await x(a)).s, 401, a);
  assert.equal((await x('entrar', { clave: 'mala', nombre: 'X' })).s, 401); assert.equal((await x('entrar', { codigo: 'AAAAAAAAAA', nombre: 'X' })).s, 404);
  assert.equal((await x('entrar', { clave: CLAVE, nombre: ' ' })).error, 'nombre');
  assert.equal((await x('inicio', {}, { origin: 'https://otro.test' })).error, 'pedido');
  env.CLAVE = 'corta'; assert.equal((await x('entrar', { clave: 'corta' })).error, 'sin-clave');
});
test('conecta con el código: espera, pide solo la llave y guarda cifrado', async () => {
  const n = celu(); await n('entrar', { clave: CLAVE, nombre: 'Nacho' }); amazon.proxima = 'N'; amazon.confirmado = false;
  assert.equal((await n('conectar')).codigo, 'ABC12'); assert.equal((await n('esperando')).espera, true, 'un 401 es que todavía no lo confirmó');
  assert.equal((await n('esperando')).espera, true); amazon.confirmado = true; assert.equal((await n('esperando')).listo, true);
  assert.equal((await n('inicio')).estado.yo.conectado, true);
  const t = JSON.stringify(env.DB.todo('secretos')); for (const x of ['PRIVA', 'REFRESCO', 'ABC12']) assert.ok(!t.includes(x), x);
});
test('si Amazon no da solo la llave, pide lo mínimo que acepta', async () => { amazon.soloLlave = false; const n = celu(); await n('entrar', { clave: CLAVE, nombre: 'N' }); amazon.proxima = 'N'; await n('conectar'); assert.equal((await n('esperando')).espera, true); assert.equal((await n('esperando')).listo, true); });
test('conecta copiando la dirección', async () => {
  const n = celu(); await n('entrar', { clave: CLAVE, nombre: 'N' }); amazon.proxima = 'N'; await n('enlace');
  const d = 'https://www.amazon.com/ap/maplanding?openid.oa2.authorization_code=X'; assert.equal((await n('terminar', { direccion: d.replace('.com', '.com.malo.net') })).error, 'direccion');
  assert.equal((await n('terminar', { direccion: d })).listo, true); assert.equal((await n('terminar', { direccion: d })).error, 'vencido');
});
test('crea una lectura con título, autor, portada y capítulo', async () => {
  const [n, id, e] = await conLectura(), [l] = e.lecturas;
  assert.equal(l.titulo, 'Project Hail Mary'); assert.equal(l.autor, 'Andy Weir'); assert.equal(l.portada, true); assert.equal(l.miembros[0].pct, 45); assert.equal(l.miembros[0].capitulo, '2');
  const foto = (c) => w.fetch(new Request('https://b.test/api/portada?id=' + id, { headers: { cookie: c } }), env);
  const r = await foto((await n('inicio')).cookie); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.equal((await r.arrayBuffer()).byteLength, 79000); assert.equal((await foto('')).status, 401);
});
test('invita: la cuenta nueva entra, conecta y encuentra sola su copia', async () => {
  const [n, id] = await conLectura(), { codigo } = await n('invitar', { lectura: id }), g = celu();
  const i = await g('codigo', { codigo: codigo.toLowerCase() }); assert.equal(i.de, 'Nacho'); assert.equal(i.titulo, 'Project Hail Mary');
  await g('entrar', { codigo, nombre: 'Guada' }); assert.equal((await ver(n)).miembros[1].conectado, false); await conecta(g, 'G');
  const m = (await ver(n)).miembros[1]; assert.equal(m.nombre, 'Guada'); assert.equal(m.pct, 60);
  assert.equal((await celu()('entrar', { codigo, nombre: 'Otro' })).error, 'codigo', 'crea una sola cuenta');
});
test('si el título no coincide, elige su copia; y cada uno ve solo sus lecturas', async () => {
  const [n, id] = await conLectura(), m = await invitada(n, id, 'Mati', 'M');
  assert.equal((await ver(m)).miembros[1].elegido, false); await m('copia', { lectura: id, doc: 'M0' }); assert.equal((await ver(m)).miembros[1].pct, 10);
  assert.equal((await m('copia', { lectura: id, doc: 'N0' })).error, 'libro', 'solo de los suyos');
  const otra = (await n('crear', { doc: await idDe(n, 'Dune') })).lectura;
  assert.equal((await n('inicio')).estado.lecturas.length, 2); assert.equal((await m('inicio')).estado.lecturas.length, 1);
  for (const a of ['actualizar', 'invitar', 'copia', 'salir', 'borrar', 'pausar']) assert.equal((await m(a, { lectura: otra, doc: 'M0' })).s, 404, a);
});
test('quien no administra invita solo a gente con cuenta', async () => {
  const [n, id] = await conLectura(), g = await invitada(n, id, 'Guada', 'G'), x = celu(), { codigo } = await g('invitar', { lectura: id });
  assert.equal((await x('entrar', { codigo, nombre: 'X' })).error, 'sin-cuenta'); assert.equal((await g('invitar')).s, 403); assert.equal((await g('personas')).s, 403); assert.equal((await g('borrar-cuenta', { persona: (await n('inicio')).estado.yo.id })).s, 403);
  const m = celu(); await m('entrar', { codigo: (await n('invitar')).codigo, nombre: 'Mati' }); assert.equal((await m('inicio')).estado.lecturas.length, 0);
  assert.equal((await m('unirse', { codigo })).lectura, id); assert.equal((await ver(n)).miembros.length, 3);
});
test('actualiza a pedido con límite, y solo cada 8 horas a quien no terminó', async () => {
  const [n, id] = await conLectura(), g = await invitada(n, id, 'Guada', 'G'); amazon.cuentas.N['Project Hail Mary'] = 100000;
  amazon.vistos = []; assert.equal((await n('actualizar', { lectura: id })).reciente, true); assert.equal(amazon.vistos.length, 0);
  salto = 3 * 60000; const r = await g('actualizar', { lectura: id }); assert.equal(r.reciente, false); assert.equal(amazon.vistos.length, 2); assert.equal(r.estado.lecturas[0].miembros[0].pct, 50);
  amazon.vistos = []; await w.scheduled({}, env); assert.equal(amazon.vistos.length, 0);
  amazon.cuentas.G['Project Hail Mary: A Novel'] = 199000; salto += 9 * 3600000; await w.scheduled({}, env); assert.equal(amazon.vistos.length, 2);
  amazon.vistos = []; salto += 9 * 3600000; await w.scheduled({}, env); assert.equal(amazon.vistos.length, 1, 'Guada terminó');
  amazon.rechaza.add('N'); salto += 9 * 3600000; await w.scheduled({}, env); const m = (await ver(n)).miembros[0]; assert.equal(m.pct, 50); assert.equal(m.falla, true, 'si falla queda lo último');
});
test('pausar, salir, borrar y borrar la cuenta', async () => {
  const [n, id] = await conLectura(), g = await invitada(n, id, 'Guada', 'G'), yoN = (await n('inicio')).estado.yo.id, yoG = (await g('inicio')).estado.yo.id;
  assert.equal((await g('pausar', { lectura: id, persona: yoN, pausa: true })).s, 403); await n('pausar', { lectura: id, persona: yoG, pausa: true }); assert.equal((await ver(g)).miembros[1].pausa, true);
  assert.equal((await g('borrar', { lectura: id })).s, 403); await n('salir', { lectura: id }); assert.equal((await ver(g)).mia, true, 'queda a cargo quien sigue');
  await n('borrar-cuenta', { persona: yoG }); assert.equal((await g('inicio')).s, 401);
  for (const t of ['lecturas', 'miembros']) assert.equal(env.DB.todo(t).length, 0, t);
  for (const t of ['personas', 'fichas', 'secretos', 'sesiones', 'codigos']) assert.ok(!JSON.stringify(env.DB.todo(t)).includes(yoG), t);
});
test('entra en otro celu con un código de una vez, y cierra sesión', async () => {
  const n = await admin(), { codigo } = await n('celu'), o = celu(); await o('entrar', { codigo }); assert.equal((await o('inicio')).estado.yo.nombre, 'Nacho');
  assert.equal((await celu()('entrar', { codigo })).s, 404); await o('cerrar'); assert.equal((await o('inicio')).s, 401); assert.equal((await n('inicio')).s, 200);
  const v = (await n('celu')).codigo; salto = 16 * 60000; assert.equal((await celu()('entrar', { codigo: v })).s, 404, 'vence');
  const r = celu(); await r('entrar', { clave: CLAVE }); assert.equal((await r('inicio')).estado.yo.nombre, 'Nacho', 'la clave recupera la misma cuenta');
});

test('trae la conexión de habit con un código de una vez', async () => {
  const n = await admin(), g = celu(), h = celu(), llave = (await import('node:crypto')).generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
  await g('entrar', { codigo: (await n('invitar')).codigo, nombre: 'Guada' }); const { codigo } = await g('traer');
  assert.equal((await celu()('entrar', { codigo, nombre: 'X' })).s, 404, 'no sirve para entrar'); assert.equal((await h('codigo', { codigo })).s, 404);
  assert.notEqual((await h('recibir', { codigo, adp: 'G', llave })).s, 200, 'una llave que no anda no se guarda'); assert.equal((await g('inicio')).estado.yo.conectado, false);
  assert.equal((await h('recibir', { codigo, adp: 'G', llave: PEM })).listo, true); assert.equal((await g('inicio')).estado.yo.conectado, true);
  assert.equal((await h('recibir', { codigo, adp: 'G', llave: PEM })).s, 404); assert.equal((await h('recibir', { codigo: 'AAAAAAAAAA', adp: 'G', llave: PEM })).s, 404);
});
