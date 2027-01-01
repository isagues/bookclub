import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { PEM, amazon, d1 } from './apoyo.mjs';
import { leerLista, ultimaPosicion } from '../worker/amazon.js';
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
  for (const a of ['inicio', 'libros', 'crear', 'invitar', 'usuarios', 'agregar', 'link', 'borrar-cuenta', 'celu', 'noexiste']) assert.equal((await x(a)).s, 401, a);
  assert.equal((await x('entrar', { clave: 'mala', nombre: 'X' })).s, 401); assert.equal((await x('entrar', { codigo: 'AAAAAAAAAA', nombre: 'X' })).s, 404);
  assert.equal((await x('entrar', { clave: CLAVE, nombre: ' ' })).error, 'nombre');
  assert.equal((await x('inicio', {}, { origin: 'https://otro.test' })).error, 'pedido');
  env.CLAVE = 'corta'; assert.equal((await x('entrar', { clave: 'corta' })).error, 'sin-clave');
});
test('conecta con el código: espera, pide solo la llave y guarda cifrado', async () => {
  const n = celu(); await n('entrar', { clave: CLAVE, nombre: 'Nacho' }); amazon.proxima = 'N'; amazon.confirmado = false;
  assert.equal((await n('conectar')).codigo, 'ABC12'); assert.equal((await n('esperando')).espera, true, 'un 401 es que todavía no lo confirmó');
  assert.equal((await n('esperando')).espera, true); amazon.confirmado = true; assert.equal((await n('esperando')).listo, true); assert.equal((await n('esperando')).listo, true, 'si la respuesta se perdió, preguntar de nuevo no da error');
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
  assert.equal((await x('entrar', { codigo, nombre: 'X' })).error, 'sin-cuenta'); assert.equal((await g('invitar')).s, 404); for (const a of ['usuarios', 'agregar', 'link']) assert.equal((await g(a, { nombre: 'Z', persona: 'x' })).s, 403, a); assert.equal((await g('borrar-cuenta', { persona: (await n('inicio')).estado.yo.id })).s, 403);
  const m = celu(); await m('entrar', { codigo: (await n('agregar', { nombre: 'Mati' })).codigo }); assert.equal((await m('inicio')).estado.lecturas.length, 0);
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
  await g('entrar', { codigo: (await n('agregar', { nombre: 'Guada' })).codigo }); const { codigo } = await g('traer');
  assert.equal((await celu()('entrar', { codigo, nombre: 'X' })).s, 404, 'no sirve para entrar'); assert.equal((await h('codigo', { codigo })).s, 404);
  assert.notEqual((await h('recibir', { codigo, adp: 'G', llave })).s, 200, 'una llave que no anda no se guarda'); assert.equal((await g('inicio')).estado.yo.conectado, false);
  assert.equal((await h('recibir', { codigo, adp: 'G', llave: PEM })).listo, true); assert.equal((await g('inicio')).estado.yo.conectado, true);
  assert.equal((await h('recibir', { codigo, adp: 'G', llave: PEM })).s, 404); assert.equal((await h('recibir', { codigo: 'AAAAAAAAAA', adp: 'G', llave: PEM })).s, 404);
});

test('links personales: agregar, reenviar y recuperar', async () => {
  const [n, id] = await conLectura(), a = await n('agregar', { nombre: 'Guada', lectura: id }), g = celu();
  assert.equal(a.estado.lecturas[0].miembros.length, 2); assert.equal((await n('agregar', { nombre: 'guada' })).error, 'repetido');
  let [u] = (await n('usuarios')).usuarios; assert.equal(u.entro, null); assert.ok(u.link > Date.now() + 13 * 864e5);
  const b = await n('link', { persona: a.persona }); assert.equal((await g('entrar', { codigo: a.codigo })).s, 404, 'el anterior deja de servir');
  assert.deepEqual([(await g('codigo', { codigo: b.codigo })).tipo, (await g('codigo', { codigo: b.codigo })).de], ['link', 'Guada']);
  salto = 1000; await g('entrar', { codigo: b.codigo }); assert.equal((await g('inicio')).estado.yo.nombre, 'Guada'); assert.equal((await celu()('entrar', { codigo: b.codigo })).s, 404);
  salto = 2000; assert.equal((await n('inicio')).estado.nuevos, 1); [u] = (await n('usuarios')).usuarios; assert.ok(u.nuevo && u.lecturas === 1 && !u.link); assert.equal((await n('inicio')).estado.nuevos, 0); assert.equal((await n('usuarios')).usuarios[0].nuevo, false);
  assert.equal((await g('inicio')).estado.yo.rescate, null); const c = celu(); await c('entrar', { codigo: (await n('link', { persona: u.id })).codigo }); assert.equal((await c('inicio')).estado.yo.id, u.id); assert.ok((await g('inicio')).estado.yo.rescate, 'la persona ve que se creó');
  assert.equal((await g('inicio')).estado.nuevos, 0); assert.ok(!JSON.stringify((await n('usuarios')).usuarios).includes('Project'), 'no muestra qué lee cada uno');
});
test('una base de antes se actualiza sin perder a nadie', async () => {
  env.DB.correr("CREATE TABLE personas (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, creada INTEGER NOT NULL); INSERT INTO personas VALUES ('A', 'Nacho', 1, 5); CREATE TABLE sesiones (huella TEXT PRIMARY KEY, persona TEXT NOT NULL, vence INTEGER NOT NULL); INSERT INTO sesiones VALUES ('h', 'A', 9999999999999)");
  const n = celu(); await n('entrar', { clave: CLAVE }); assert.equal((await n('inicio')).estado.yo.id, 'A'); assert.equal(env.DB.todo('personas')[0].entro, 5);
});

test('de los registros de Amazon toma el más nuevo, mirando también la modificación', () => {
  const r = (type, location, creationTime, lastModificationTime) => ({ type: 'kindle.' + type, location, creationTime, lastModificationTime }), dia = (d) => Date.UTC(2026, 11, d);
  let p = ultimaPosicion([r('most_recent_read', '10', '2026-12-02 00:00:00.0'), r('lpr', '90', '2026-12-31 00:00:00.0')]); assert.deepEqual([p.lugar, p.fecha], [90, dia(31)]);
  p = ultimaPosicion([r('lpr', '90', '2026-12-20 00:00:00.0'), r('most_recent_read', '95', '2026-12-02 00:00:00.0', '2026-12-30T00:00:00Z')]); assert.deepEqual([p.lugar, p.fecha], [95, dia(30)]);
  p = ultimaPosicion([r('lpr', '90'), r('most_recent_read', '40')]); assert.deepEqual([p.lugar, p.fecha], [40, null]); assert.equal(ultimaPosicion([r('highlight', '5')]), null);
});
test('si la posición se movió, la fecha es de ahora aunque Amazon diga otra', async () => {
  const [n, id] = await conLectura(), vieja = Date.UTC(2026, 11, 31, 20); assert.equal((await ver(n)).miembros[0].fecha, vieja);
  const g = await invitada(n, id, 'Guada', 'G'); salto = Math.max(0, vieja - real()) + 864e5; amazon.cuentas.N['Project Hail Mary'] = 95000; await n('actualizar', { lectura: id });
  const f = (await ver(n)).miembros[0].fecha; assert.ok(f > vieja); salto += 10 * 60000; await n('actualizar', { lectura: id }); assert.equal((await ver(n)).miembros[0].fecha, f, 'quieto, no cambia');
  const [a, b] = (await ver(g)).miembros; assert.equal(a.registros, undefined, 'el detalle es solo del propio'); assert.ok(b.registros);
});

test('muestra el título limpio y quien la creó lo puede corregir', async () => {
  const caos = 'Weir, Andy - Saga 03 - El libro -- Weir, Andy -- Editorial, 2008'; amazon.cuentas.N[caos] = 5000; amazon.cuentas.G['El libro'] = 9000;
  const n = await admin(), { lectura } = await n('crear', { doc: await idDe(n, caos) }); let l = await ver(n); assert.deepEqual([l.titulo, l.autor], ['El libro', 'Andy Weir']);
  const g = await invitada(n, lectura, 'Guada', 'G'); assert.equal((await ver(g)).miembros[1].elegido, true, 'encuentra su copia por el título limpio');
  assert.equal((await g('corregir', { lectura, titulo: 'X' })).s, 403); assert.equal((await n('corregir', { lectura, titulo: ' ' })).error, 'titulo');
  await n('corregir', { lectura, titulo: 'Autor - Tomo 1 - Final', autor: 'A. Weir' }); l = await ver(g); assert.deepEqual([l.titulo, l.autor], ['Autor - Tomo 1 - Final', 'A. Weir'], 'lo corregido se respeta tal cual');
});

test('los libros van del último sumado al primero', () => {
  const m = (t, tipo, compra, pub) => `<meta_data><ASIN>${t}</ASIN><title>${t}</title><cde_contenttype>${tipo}</cde_contenttype>${compra ? `<purchase_date>${compra}</purchase_date>` : ''}${pub ? `<publication_date>${pub}</publication_date>` : ''}</meta_data>`;
  const l = leerLista(m('sin fecha', 'EBOK', '', '2026-12-31T00:00:00+0000') + m('viejo', 'EBOK', '2020-01-01T00:00:00+0000', '2026-12-30T00:00:00+0000') + m('nuevo', 'PDOC', '2026-12-20T10:00:00+0000') + m('doc', 'PDOC', '', '2026-11-01T00:00:00+0000'));
  assert.deepEqual(l.map((x) => x.titulo), ['nuevo', 'doc', 'viejo', 'sin fecha']); assert.equal(l[0].agregado, Date.UTC(2026, 11, 20, 10));
});

test('el selector ordena por última lectura, de a tandas y sin repreguntar', async () => {
  amazon.cuentas.N = Object.fromEntries(Array.from({ length: 50 }, (_, i) => ['Libro ' + i, i === 20 || i === 45 ? 5000 : null])); amazon.cuentas.N['Oxford Dictionary'] = null;
  const n = await admin(); amazon.vistos = []; let r = await n('libros'); assert.equal(amazon.vistos.length, 37); assert.equal(r.libros.length, 51); assert.equal(r.libros[0].titulo, 'Libro 20'); assert.equal(r.siguiente, 36);
  r = await n('libros', { desde: 36 }); assert.deepEqual(r.libros.slice(0, 2).map((l) => l.titulo).sort(), ['Libro 20', 'Libro 45']); assert.equal(r.siguiente, null);
  amazon.vistos = []; await n('libros'); assert.equal(amazon.vistos.length, 1); salto = 11 * 60000; amazon.cuentas.N['Libro 3'] = 10; amazon.vistos = []; r = await n('libros'); assert.equal(amazon.vistos.length, 37); assert.ok(r.libros.slice(0, 3).some((l) => l.titulo === 'Libro 3'));
  salto += 11 * 60000; amazon.cuentas.N['Libro 20'] = 7000; r = await n('libros'); assert.equal(r.libros[0].titulo, 'Libro 20', 'se movió: es el último leído'); assert.ok(r.libros[0].leido > r.libros[1].leido);
  const id = (await n('inicio')).estado.yo.id; await n('desconectar'); assert.ok(!JSON.stringify(env.DB.todo('leidos')).includes(id));
});

test('metas: las pone cualquiera de la lectura, con los capítulos de su copia', async () => {
  const [n, id] = await conLectura(), g = await invitada(n, id, 'Guada', 'G'), x = await invitada(n, (await n('crear', { doc: await idDe(n, 'Dune') })).lectura, 'Tobi');
  const l = async (c) => (await c('inicio')).estado.lecturas.find((y) => y.id === id);
  assert.equal((await l(n)).meta, null); for (const a of ['capitulos', 'meta']) assert.equal((await x(a, { lectura: id, capitulo: 0, pct: 50 })).s, 404, a);
  const { capitulos } = await g('capitulos', { lectura: id }); assert.deepEqual(capitulos.map((c) => [c.nombre, Math.round(c.hasta)]), [['1', 35]]);
  amazon.vistos = []; await g('meta', { lectura: id, capitulo: 0 }); assert.equal(amazon.vistos.length, 0, 'el índice ya estaba guardado');
  let y = await l(n); assert.deepEqual(y.meta, { nombre: '1', fin: false, de: 'Guada' }); assert.ok(y.miembros.every((m) => m.llego && Math.round(m.meta) === 35));
  await n('meta', { lectura: id, pct: 50 }); y = await l(g); assert.deepEqual(y.miembros.map((m) => [m.nombre, m.meta, m.llego]), [['Nacho', 50, false], ['Guada', 50, true]]); assert.equal(y.meta.de, 'Nacho');
  assert.equal((await n('meta', { lectura: id, capitulo: 7 })).error, 'capitulo'); assert.equal((await n('meta', { lectura: id, pct: 'x' })).error, 'pedido'); assert.equal((await n('meta', { lectura: id, pct: 500 })).error, 'pedido');
  await n('meta', { lectura: id, pct: 100 }); assert.equal((await l(n)).meta.fin, true); await n('salir', { lectura: id }); assert.equal((await l(g)).meta.de, '', 'si se va, la meta queda sin su nombre');
  await g('meta', { lectura: id }); assert.equal((await l(g)).meta, null); assert.equal((await l(g)).miembros[0].llego, undefined);
});
