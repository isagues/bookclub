// La app se sirve desde dist/. Acá están el ingreso, las lecturas y lo que se actualiza solo.
import * as amz from './amazon.js';
import { MINIMO, azar, cifrar, codigo, descifrar, huella, iguales, limpiarCodigo } from './cripto.js';
import { DONE, chapters, cleanBook, goalPct, isReference, reached, sameBook } from '../public/js/logic.js';

const MIN = 60000, HORA = 60 * MIN, DIA = 24 * HORA;
const SEGUIDO = 2 * MIN; // Actualizar no vuelve a consultar a Amazon antes de esto
const VIEJO = 8 * HORA;  // lo que toma el cron
const TOPE = 30;         // pedidos a Amazon por llamada; Cloudflare corta cerca de 50
const TANDA = 36;        // libros a los que se les pregunta la última lectura por llamada
const FRESCO = 10 * MIN; // mientras tanto vale lo que ya se preguntó
const MAX_MIEMBROS = 15, MAX_LECTURAS = 20;
const CAB = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const json = (d, status = 200, mas = {}) => Response.json(d, { status, headers: { ...CAB, ...mas } });
class Falla extends Error { constructor(error, estado = 400) { super(error); this.estado = estado; } }

const TABLAS = [
  'CREATE TABLE IF NOT EXISTS personas (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, creada INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sesiones (huella TEXT PRIMARY KEY, persona TEXT NOT NULL, vence INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS codigos (huella TEXT PRIMARY KEY, tipo TEXT NOT NULL, persona TEXT NOT NULL, lectura TEXT, cuentas INTEGER NOT NULL DEFAULT 0, vence INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS secretos (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS lecturas (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, autor TEXT NOT NULL DEFAULT \'\', creador TEXT NOT NULL, creada INTEGER NOT NULL, mime TEXT, imagen BLOB)',
  'CREATE TABLE IF NOT EXISTS miembros (lectura TEXT NOT NULL, persona TEXT NOT NULL, doc TEXT, avance TEXT, cuando INTEGER NOT NULL DEFAULT 0, pausa INTEGER NOT NULL DEFAULT 0, desde INTEGER NOT NULL, PRIMARY KEY (lectura, persona))',
  // Por copia: el largo y los capítulos del archivo de alguien. Se bajan una vez.
  'CREATE TABLE IF NOT EXISTS fichas (persona TEXT NOT NULL, doc TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (persona, doc))',
  // Cuándo leyó cada libro por última vez, para ordenar el selector. fecha vacía: nunca lo abrió.
  'CREATE TABLE IF NOT EXISTS leidos (persona TEXT NOT NULL, doc TEXT NOT NULL, fecha INTEGER, cuando INTEGER NOT NULL, lugar INTEGER, PRIMARY KEY (persona, doc))',
];
let lista;
// Columnas que se sumaron después. entro: primera vez; visto: última; miro: cuándo miró Usuarios; rescate: link hecho por quien administra.
async function preparar(db) {
  await db.batch(TABLAS.map((q) => db.prepare(q)));
  const hay = new Set((await db.prepare('PRAGMA table_info(personas)').all()).results.map((c) => c.name));
  if (!(await db.prepare('PRAGMA table_info(leidos)').all()).results.some((c) => c.name === 'lugar')) await db.prepare('ALTER TABLE leidos ADD COLUMN lugar INTEGER').run();
  const deLecturas = new Set((await db.prepare('PRAGMA table_info(lecturas)').all()).results.map((c) => c.name));
  if (!deLecturas.has('corregido')) await db.prepare('ALTER TABLE lecturas ADD COLUMN corregido INTEGER').run();
  if (!deLecturas.has('meta')) await db.prepare('ALTER TABLE lecturas ADD COLUMN meta TEXT').run(); // {pct, nombre, quien}: hasta dónde leen
  if (hay.has('rescate')) return;
  for (const c of ['entro', 'visto', 'miro', 'rescate']) if (!hay.has(c)) await db.prepare(`ALTER TABLE personas ADD COLUMN ${c} INTEGER`).run();
  await db.prepare('UPDATE personas SET entro = creada WHERE entro IS NULL AND id IN (SELECT persona FROM sesiones)').run();
}
const armar = (db) => (lista ??= preparar(db).catch((e) => { lista = undefined; throw e; }));

const uno = (env, q, ...a) => env.DB.prepare(q).bind(...a).first();
const todos = async (env, q, ...a) => (await env.DB.prepare(q).bind(...a).all()).results;
const hacer = (env, q, ...a) => env.DB.prepare(q).bind(...a).run();
const secreto = {
  async leer(env, k) { const f = await uno(env, 'SELECT v FROM secretos WHERE k = ?', k); return f ? descifrar(env.CLAVE, k, f.v) : null; },
  async guardar(env, k, v) { await hacer(env, 'INSERT OR REPLACE INTO secretos (k, v) VALUES (?, ?)', k, await cifrar(env.CLAVE, k, v)); },
  borrar: (env, k) => hacer(env, 'DELETE FROM secretos WHERE k = ?', k),
};
const credencial = async (env, persona, cuenta = { n: 0 }) => { const c = await secreto.leer(env, 'amazon:' + persona); return c && { ...c, cuenta }; };

// ---- ingreso ----
async function abrirSesion(env, persona) {
  const s = azar();
  await hacer(env, 'DELETE FROM sesiones WHERE vence < ?', Date.now());
  await hacer(env, 'INSERT INTO sesiones (huella, persona, vence) VALUES (?, ?, ?)', await huella(s), persona, Date.now() + 365 * DIA);
  await hacer(env, 'UPDATE personas SET entro = COALESCE(entro, ?), visto = ? WHERE id = ?', Date.now(), Date.now(), persona);
  return json({ ok: true }, 200, { 'set-cookie': `sesion=${s}; Path=/; Max-Age=${365 * 86400}; HttpOnly; Secure; SameSite=Strict` });
}
async function quien(env, pedido) {
  const s = (pedido.headers.get('cookie') ?? '').match(/(?:^|;\s*)sesion=([\w-]+)/)?.[1];
  return s ? uno(env, 'SELECT p.* FROM sesiones s JOIN personas p ON p.id = s.persona WHERE s.huella = ? AND s.vence > ?', await huella(s), Date.now()) : null;
}
const buscarCodigo = async (env, c) => uno(env, 'SELECT * FROM codigos WHERE huella = ? AND vence > ?', await huella(limpiarCodigo(c)), Date.now());
async function nuevoCodigo(env, tipo, persona, lectura, cuentas, dura) {
  const c = codigo();
  await hacer(env, 'DELETE FROM codigos WHERE vence < ?', Date.now());
  await hacer(env, 'INSERT INTO codigos (huella, tipo, persona, lectura, cuentas, vence) VALUES (?, ?, ?, ?, ?, ?)', await huella(c), tipo, persona, lectura, cuentas ? 1 : 0, Date.now() + dura);
  return c;
}
const nombreDe = (s) => { const n = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 30); if (!n) throw new Falla('nombre'); return n; };
async function crearPersona(env, nombre, admin) {
  const id = codigo(12);
  await hacer(env, 'INSERT INTO personas (id, nombre, admin, creada) VALUES (?, ?, ?, ?)', id, nombre, admin ? 1 : 0, Date.now());
  return id;
}
const publicas = {
  // Qué invitación es, para mostrarla antes de entrar.
  async codigo(env, d) {
    const c = await buscarCodigo(env, d.codigo);
    if (!c || c.tipo === 'traer') throw new Falla('codigo', 404);
    const p = await uno(env, 'SELECT nombre FROM personas WHERE id = ?', c.persona), l = c.lectura && await uno(env, 'SELECT titulo, autor, corregido FROM lecturas WHERE id = ?', c.lectura);
    return json({ tipo: c.tipo, de: p?.nombre ?? '', titulo: l ? presentar(l).titulo : '', cuentas: !!c.cuentas });
  },
  async entrar(env, d) {
    if (d.clave !== undefined) { // quien administra: la primera vez crea su cuenta, después es la forma de recuperarla
      if (!await iguales(String(d.clave), env.CLAVE)) throw new Falla('clave', 401);
      const a = await uno(env, 'SELECT id FROM personas WHERE admin = 1 ORDER BY creada LIMIT 1');
      return abrirSesion(env, a?.id ?? await crearPersona(env, nombreDe(d.nombre), true));
    }
    const c = await buscarCodigo(env, d.codigo);
    if (!c || c.tipo === 'traer') throw new Falla('codigo', 404);
    if (c.tipo === 'celu' || c.tipo === 'link') { await hacer(env, 'DELETE FROM codigos WHERE huella = ?', c.huella); return abrirSesion(env, c.persona); }
    if (!c.cuentas) throw new Falla('sin-cuenta', 403);
    const nombre = nombreDe(d.nombre), b = await hacer(env, 'DELETE FROM codigos WHERE huella = ?', c.huella);
    if (!b.meta.changes) throw new Falla('codigo', 404); // alguien la usó recién
    const id = await crearPersona(env, nombre, false);
    if (c.lectura) await sumar(env, c.lectura, id);
    return abrirSesion(env, id);
  },
  // Lo llama el servidor de habit, con un código que la persona pidió acá: trae su conexión de Amazon.
  async recibir(env, d) {
    const c = await buscarCodigo(env, d.codigo);
    if (!c || c.tipo !== 'traer') throw new Falla('codigo', 404);
    if (typeof d.adp !== 'string' || typeof d.llave !== 'string' || d.adp.length + d.llave.length > 20000) throw new Falla('pedido');
    const cred = { adp: d.adp, llave: d.llave }, yo = await uno(env, 'SELECT * FROM personas WHERE id = ?', c.persona);
    await amz.biblioteca(cred); // que ande, antes de reemplazar nada
    const b = await hacer(env, 'DELETE FROM codigos WHERE huella = ?', c.huella);
    if (!yo || !b.meta.changes) throw new Falla('codigo', 404);
    return json(await conectado(env, yo, cred));
  },
};

// ---- lecturas ----
// Se guarda el nombre con el que llegó y se muestra limpio, salvo que alguien lo haya corregido.
const presentar = (l) => (l.corregido ? { titulo: l.titulo, autor: l.autor } : cleanBook(l.titulo, l.autor));
async function sumar(env, lectura, persona) {
  if (!await uno(env, 'SELECT 1 FROM lecturas WHERE id = ?', lectura)) throw new Falla('lectura', 404);
  if ((await uno(env, 'SELECT COUNT(*) AS n FROM miembros WHERE lectura = ?', lectura)).n >= MAX_MIEMBROS) throw new Falla('llena');
  await hacer(env, 'INSERT OR IGNORE INTO miembros (lectura, persona, desde) VALUES (?, ?, ?)', lectura, persona, Date.now());
}
async function esMiembro(env, yo, lectura) {
  const m = await uno(env, 'SELECT m.*, l.creador FROM miembros m JOIN lecturas l ON l.id = m.lectura WHERE m.lectura = ? AND m.persona = ?', String(lectura ?? ''), yo.id);
  if (!m) throw new Falla('lectura', 404);
  return m;
}
// Todo lo que ve una persona: solo sus lecturas. Sale de la base, sin consultar a Amazon.
async function estado(env, yo) {
  const filas = await todos(env, `SELECT l.id, l.titulo, l.autor, l.creador, l.creada, l.mime, l.corregido, l.meta, m.persona, p.nombre, m.doc IS NOT NULL AS elegido, m.avance, m.cuando, m.pausa, s.k IS NOT NULL AS conectado
    FROM miembros yo JOIN lecturas l ON l.id = yo.lectura JOIN miembros m ON m.lectura = l.id JOIN personas p ON p.id = m.persona LEFT JOIN secretos s ON s.k = 'amazon:' || m.persona
    WHERE yo.persona = ? ORDER BY l.creada DESC, m.desde`, yo.id);
  // El largo y los capítulos de cada copia, solo donde hay una meta para ubicar.
  const fichas = new Map(filas.some((f) => f.meta) ? (await todos(env, `SELECT m.lectura, m.persona, f.v FROM miembros yo JOIN lecturas l ON l.id = yo.lectura JOIN miembros m ON m.lectura = l.id JOIN fichas f ON f.persona = m.persona AND f.doc = json_extract(m.doc, '$.id')
    WHERE yo.persona = ? AND l.meta IS NOT NULL`, yo.id)).map((f) => [f.lectura + f.persona, JSON.parse(f.v)]) : []);
  const ls = new Map();
  for (const f of filas) {
    const meta = f.meta ? JSON.parse(f.meta) : null;
    if (!ls.has(f.id)) ls.set(f.id, { id: f.id, ...presentar(f), mia: f.creador === yo.id, portada: !!f.mime, cuando: 0, meta: meta && { nombre: meta.nombre ?? '', fin: meta.pct >= 100, de: filas.find((x) => x.id === f.id && x.persona === meta.quien)?.nombre ?? '' }, miembros: [] });
    const l = ls.get(f.id), a = f.avance ? JSON.parse(f.avance) : {};
    l.cuando = Math.max(l.cuando, f.cuando);
    const ficha = fichas.get(f.id + f.persona), hasta = meta && goalPct(meta, ficha);
    l.miembros.push({ id: f.persona, nombre: f.nombre, pct: a.pct ?? null, capitulo: a.capitulo ?? '', fecha: a.fecha ?? null, falla: !!a.falla, elegido: !!f.elegido, conectado: !!f.conectado, pausa: !!f.pausa, ...(meta && { meta: hasta, llego: reached(a.pct, hasta, ficha?.total) }), ...(f.persona === yo.id && { registros: a.registros, pistas: a.pistas }) });
  }
  const nuevos = yo.admin ? (await uno(env, 'SELECT COUNT(*) AS n FROM personas WHERE id != ? AND entro > ?', yo.id, yo.miro ?? 0)).n : 0;
  return { nuevos, yo: { id: yo.id, nombre: yo.nombre, admin: !!yo.admin, rescate: yo.rescate ?? null, conectado: !!await uno(env, 'SELECT 1 FROM secretos WHERE k = ?', 'amazon:' + yo.id) }, lecturas: [...ls.values()] };
}

// El largo y los capítulos de una copia. Con `indice`, si la otra vez no salió el índice lo intenta de nuevo.
async function fichaDe(env, persona, doc, cred, indice = false) {
  const f = await uno(env, 'SELECT v FROM fichas WHERE persona = ? AND doc = ?', persona, doc.id), v = f && JSON.parse(f.v);
  if (v && (!indice || v.toc.length)) return v;
  const g = await amz.ficha(cred, doc);
  if (g.total) await hacer(env, 'INSERT OR REPLACE INTO fichas (persona, doc, v) VALUES (?, ?, ?)', persona, doc.id, JSON.stringify(g));
  return g.total || !v ? g : v;
}
// Por dónde va alguien en su copia. Si falla, queda lo último que se supo.
async function avanzar(env, m, cred) {
  const doc = JSON.parse(m.doc), antes = m.avance ? JSON.parse(m.avance) : {};
  let a;
  try {
    const p = await amz.posicion(cred, doc);
    if (!p) a = {};
    else {
      const g = await fichaDe(env, m.persona, doc, cred);
      // Si la posición cambió desde la vez pasada, leyó desde entonces, diga lo que diga la fecha de Amazon.
      const cambio = antes.lugar !== undefined && antes.lugar !== p.lugar ? Date.now() : antes.cambio ?? 0;
      a = { lugar: p.lugar, cambio, registros: p.registros, pistas: p.pistas, pct: g.total ? Math.min(100, Math.max(0, p.lugar / g.total * 100)) : null, capitulo: g.toc.findLast(([d]) => d <= p.lugar)?.[1] ?? '', fecha: Math.max(p.fecha ?? 0, cambio) || null };
    }
  } catch (e) { a = { ...antes, falla: e instanceof amz.ErrorAmazon ? e.message : e.name }; }
  await hacer(env, 'UPDATE miembros SET avance = ?, cuando = ? WHERE lectura = ? AND persona = ? AND doc = ?', JSON.stringify(a), Date.now(), m.lectura, m.persona, m.doc);
}
async function actualizarFilas(env, filas) {
  const cuenta = { n: 0 };
  for (const m of filas) {
    if (cuenta.n >= TOPE) break; // el resto sigue en la próxima
    const cred = await credencial(env, m.persona, cuenta).catch(() => null);
    if (cred) await avanzar(env, m, cred);
    else await hacer(env, 'UPDATE miembros SET cuando = ? WHERE lectura = ? AND persona = ?', Date.now(), m.lectura, m.persona);
  }
}
const resumir = (l) => ({ id: l.id, tipo: l.tipo, titulo: l.titulo });
// Título, autor y portada salen del archivo de quien la creó; si no trae portada, del siguiente que elija su copia.
async function vestir(env, lectura, cred, doc) {
  const l = await uno(env, 'SELECT titulo, autor, mime, corregido FROM lecturas WHERE id = ?', lectura);
  try {
    if (!l.autor && !l.corregido) {
      const a = await amz.datosLibro(cred, doc);
      // El título de adentro del archivo suele ser mejor. Se usa si es parte del que se ve en el Kindle, para no cambiarle el nombre al libro.
      const mejor = a.titulo.length > 1 && a.titulo.length < l.titulo.length && l.titulo.toLowerCase().includes(a.titulo.toLowerCase()) ? a.titulo : l.titulo;
      await hacer(env, 'UPDATE lecturas SET titulo = ?, autor = ? WHERE id = ?', mejor, a.autor, lectura);
    }
    if (!l.mime) { const p = await amz.portada(cred, doc); if (p) await hacer(env, 'UPDATE lecturas SET mime = ?, imagen = ? WHERE id = ?', p.mime, new Uint8Array(p.bytes), lectura); }
  } catch { /* sin portada la lectura anda igual */ }
}
async function ponerCopia(env, yo, lectura, doc, cred) {
  await hacer(env, 'UPDATE miembros SET doc = ?, avance = NULL, cuando = 0 WHERE lectura = ? AND persona = ?', JSON.stringify(resumir(doc)), lectura, yo.id);
  await avanzar(env, await uno(env, 'SELECT * FROM miembros WHERE lectura = ? AND persona = ?', lectura, yo.id), cred);
  await vestir(env, lectura, cred, doc);
}
// Encuentra sola la copia de cada lectura que todavía no la tiene, por el título. Si la mandó dos veces, la que leyó último.
async function emparejar(env, yo) {
  const faltan = await todos(env, 'SELECT l.id, l.titulo FROM miembros m JOIN lecturas l ON l.id = m.lectura WHERE m.persona = ? AND m.doc IS NULL', yo.id);
  if (!faltan.length) return;
  const cred = await credencial(env, yo.id);
  if (!cred) return;
  const libros = await amz.biblioteca(cred);
  for (const l of faltan.slice(0, 3)) {
    const copias = libros.filter((x) => sameBook(x.titulo, l.titulo)).slice(0, 2);
    if (!copias.length) continue;
    let doc = copias[0];
    if (copias.length > 1) { const [a, b] = await Promise.all(copias.map((c) => amz.posicion(cred, c).catch(() => null))); if (b && (b.fecha ?? 1) > (a ? a.fecha ?? 1 : 0)) doc = copias[1]; }
    await ponerCopia(env, yo, l.id, doc, cred);
  }
}
async function borrarLectura(env, id) {
  for (const t of ['miembros', 'codigos']) await hacer(env, `DELETE FROM ${t} WHERE lectura = ?`, id);
  await hacer(env, 'DELETE FROM lecturas WHERE id = ?', id);
}
async function salir(env, lectura, persona) {
  await hacer(env, 'DELETE FROM miembros WHERE lectura = ? AND persona = ?', lectura, persona);
  await hacer(env, "UPDATE lecturas SET meta = json_remove(meta, '$.quien') WHERE id = ? AND json_extract(meta, '$.quien') = ?", lectura, persona);
  const otro = await uno(env, 'SELECT persona FROM miembros WHERE lectura = ? ORDER BY desde LIMIT 1', lectura);
  if (!otro) return borrarLectura(env, lectura);
  await hacer(env, 'UPDATE lecturas SET creador = ? WHERE id = ? AND creador = ?', otro.persona, lectura, persona);
}
async function desconectar(env, persona) {
  for (const k of ['amazon:', 'codigo:', 'enlace:']) await secreto.borrar(env, k + persona);
  for (const t of ['fichas', 'leidos']) await hacer(env, `DELETE FROM ${t} WHERE persona = ?`, persona);
}
const pedirCredencial = async (env, yo) => { const c = await credencial(env, yo.id); if (!c) throw new Falla('conectar', 409); return c; };

const soloAdmin = (yo) => { if (!yo.admin) throw new Falla('permiso', 403); };
async function linkPersonal(env, persona) {
  await hacer(env, "DELETE FROM codigos WHERE persona = ? AND tipo = 'link'", persona);
  return nuevoCodigo(env, 'link', persona, null, false, 14 * DIA);
}

const acciones = {
  async inicio(env, yo) { if (Date.now() - (yo.visto ?? 0) > HORA) await hacer(env, 'UPDATE personas SET visto = ? WHERE id = ?', Date.now(), yo.id); },
  async unirse(env, yo, d) {
    const c = await buscarCodigo(env, d.codigo);
    if (!c || c.tipo !== 'invita' || !c.lectura) throw new Falla('codigo', 404);
    await sumar(env, c.lectura, yo.id);
    await emparejar(env, yo).catch(() => {}); // si Amazon falla, queda adentro y elige su copia después
    return { lectura: c.lectura };
  },
  async conectar(env, yo) {
    const p = await amz.pedirCodigo();
    await secreto.guardar(env, 'codigo:' + yo.id, p);
    return { codigo: p.publico, cada: p.cada, vence: p.vence };
  },
  async esperando(env, yo) {
    const k = 'codigo:' + yo.id, p = await secreto.leer(env, k);
    // Ya se conectó y la respuesta anterior no llegó al celu, por ejemplo porque pasó a otra app.
    if (!p && await secreto.leer(env, 'amazon:' + yo.id)) return { listo: true };
    if (!p || p.vence < Date.now()) throw new Falla('vencido');
    const r = await amz.preguntarCodigo(p).catch(async (e) => { await secreto.borrar(env, k); throw e; });
    if (r.ampliar) await secreto.guardar(env, k, { ...p, amplio: true });
    if (!r.cred) return { espera: true };
    return conectado(env, yo, r.cred);
  },
  async enlace(env, yo) {
    const r = amz.nuevoRegistro();
    await secreto.guardar(env, 'enlace:' + yo.id, { ...r, vence: Date.now() + HORA });
    return { direccion: amz.direccionIngreso(r) };
  },
  async terminar(env, yo, d) {
    const c = amz.codigoDe(String(d.direccion ?? '')), k = 'enlace:' + yo.id;
    if (!c) throw new Falla('direccion');
    const r = await secreto.leer(env, k);
    if (!r || r.vence < Date.now()) throw new Falla('vencido');
    await secreto.borrar(env, k); // sirve una sola vez
    return conectado(env, yo, await amz.registrar(r, c));
  },
  async traer(env, yo) { return { codigo: await nuevoCodigo(env, 'traer', yo.id, null, false, 15 * MIN) }; },
  async desconectar(env, yo) { await desconectar(env, yo.id); await hacer(env, 'UPDATE miembros SET doc = NULL, avance = NULL, cuando = 0 WHERE persona = ?', yo.id); },
  // Todos los libros, primero los que leyó último y después los últimos que sumó. La última lectura se pregunta de a tandas,
  // empezando por los más nuevos: `desde` pide la siguiente.
  async libros(env, yo, d) {
    const cred = await pedirCredencial(env, yo), todosLibros = await amz.biblioteca(cred), libros = todosLibros.filter((l) => !isReference(l.titulo));
    const desde = Math.max(0, Math.floor(Number(d.desde) || 0)), tanda = libros.slice(desde, desde + TANDA);
    const leidos = new Map((await todos(env, 'SELECT doc, fecha, cuando, lugar FROM leidos WHERE persona = ?', yo.id)).map((x) => [x.doc, x]));
    const faltan = tanda.filter((l) => Date.now() - (leidos.get(l.id)?.cuando ?? 0) > FRESCO), nuevos = [];
    for (let i = 0; i < faltan.length; i += 6) await Promise.all(faltan.slice(i, i + 6).map(async (l) => {
      try {
        // Igual que en las lecturas: si la posición se movió desde la vez pasada, leyó desde entonces.
        const p = await amz.posicion(cred, l), antes = leidos.get(l.id), movio = p && antes && antes.lugar !== p.lugar && (antes.lugar != null || antes.fecha == null);
        nuevos.push({ doc: l.id, lugar: p?.lugar ?? null, fecha: !p ? null : movio ? Date.now() : Math.max(p.fecha ?? 1, antes?.fecha ?? 0), cuando: Date.now() });
      } catch { /* queda en su lugar por fecha de alta */ }
    }));
    if (nuevos.length) await env.DB.batch(nuevos.map((x) => env.DB.prepare('INSERT OR REPLACE INTO leidos (persona, doc, fecha, cuando, lugar) VALUES (?, ?, ?, ?, ?)').bind(yo.id, x.doc, x.fecha, x.cuando, x.lugar)));
    for (const x of nuevos) leidos.set(x.doc, x);
    return {
      libros: todosLibros.map(({ id, titulo, autor, agregado }) => ({ id, titulo, autor, agregado, leido: leidos.get(id)?.fecha ?? null })).sort((a, b) => (b.leido ?? 0) - (a.leido ?? 0) || (b.agregado ?? 0) - (a.agregado ?? 0)),
      siguiente: desde + TANDA < libros.length ? desde + TANDA : null,
    };
  },
  async crear(env, yo, d) {
    if ((await uno(env, 'SELECT COUNT(*) AS n FROM miembros WHERE persona = ?', yo.id)).n >= MAX_LECTURAS) throw new Falla('muchas');
    const cred = await pedirCredencial(env, yo), doc = (await amz.biblioteca(cred)).find((l) => l.id === d.doc);
    if (!doc) throw new Falla('libro', 404);
    const id = codigo(12);
    await hacer(env, 'INSERT INTO lecturas (id, titulo, creador, creada) VALUES (?, ?, ?, ?)', id, doc.titulo.slice(0, 200), yo.id, Date.now());
    await sumar(env, id, yo.id);
    await ponerCopia(env, yo, id, doc, cred);
    return { lectura: id };
  },
  async copia(env, yo, d) {
    await esMiembro(env, yo, d.lectura);
    const cred = await pedirCredencial(env, yo), doc = (await amz.biblioteca(cred)).find((l) => l.id === d.doc);
    if (!doc) throw new Falla('libro', 404);
    await ponerCopia(env, yo, d.lectura, doc, cred);
  },
  async corregir(env, yo, d) {
    if ((await esMiembro(env, yo, d.lectura)).creador !== yo.id) throw new Falla('permiso', 403);
    const limpio = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n), titulo = limpio(d.titulo, 200);
    if (!titulo) throw new Falla('titulo');
    await hacer(env, 'UPDATE lecturas SET titulo = ?, autor = ?, corregido = 1 WHERE id = ?', titulo, limpio(d.autor, 120), d.lectura);
  },
  // Los capítulos de la copia propia, con sus porcentajes. Sin índice, lista vacía: se elige un porcentaje.
  async capitulos(env, yo, d) { return { capitulos: await misCapitulos(env, yo, d.lectura) }; },
  // La pone cualquiera de la lectura: un capítulo de su copia, un porcentaje (100 es el final) o nada para sacarla.
  async meta(env, yo, d) {
    await esMiembro(env, yo, d.lectura);
    let meta = null;
    if (Number.isInteger(d.capitulo)) {
      const c = (await misCapitulos(env, yo, d.lectura))[d.capitulo];
      if (!c) throw new Falla('capitulo', 404);
      meta = { pct: c.hasta, nombre: c.nombre, quien: yo.id };
    } else if (d.pct != null) {
      if (!(d.pct >= 1 && d.pct <= 100)) throw new Falla('pedido');
      meta = { pct: Number(d.pct), quien: yo.id };
    }
    await hacer(env, 'UPDATE lecturas SET meta = ? WHERE id = ?', meta && JSON.stringify(meta), d.lectura);
  },
  async actualizar(env, yo, d) {
    await esMiembro(env, yo, d.lectura);
    const filas = await todos(env, 'SELECT * FROM miembros WHERE lectura = ? AND doc IS NOT NULL ORDER BY cuando', d.lectura);
    const tocan = filas.filter((m) => Date.now() - m.cuando > SEGUIDO);
    await actualizarFilas(env, tocan);
    return { reciente: filas.length > 0 && !tocan.length };
  },
  // Solo quien administra puede invitar gente nueva. Los demás comparten con quienes ya tienen cuenta.
  async invitar(env, yo, d) {
    await esMiembro(env, yo, d.lectura);
    return { codigo: await nuevoCodigo(env, 'invita', yo.id, d.lectura, yo.admin, 7 * DIA) };
  },
  async celu(env, yo) { return { codigo: await nuevoCodigo(env, 'celu', yo.id, null, false, 15 * MIN) }; },
  async pausar(env, yo, d) {
    const m = await esMiembro(env, yo, d.lectura);
    if (d.persona !== yo.id && m.creador !== yo.id) throw new Falla('permiso', 403);
    await hacer(env, 'UPDATE miembros SET pausa = ? WHERE lectura = ? AND persona = ?', d.pausa ? 1 : 0, d.lectura, String(d.persona));
  },
  async salir(env, yo, d) { await esMiembro(env, yo, d.lectura); await salir(env, d.lectura, yo.id); },
  async borrar(env, yo, d) { if ((await esMiembro(env, yo, d.lectura)).creador !== yo.id) throw new Falla('permiso', 403); await borrarLectura(env, d.lectura); },
  // ---- usuarios: solo quien administra ----
  // De cada uno se ve cuántas lecturas tiene, no cuáles.
  async usuarios(env, yo) {
    soloAdmin(yo);
    const usuarios = await todos(env, `SELECT p.id, p.nombre, p.creada, p.entro, p.visto, s.k IS NOT NULL AS conectado, (SELECT COUNT(*) FROM miembros m WHERE m.persona = p.id) AS lecturas,
      (SELECT MAX(c.vence) FROM codigos c WHERE c.persona = p.id AND c.tipo = 'link' AND c.vence > ?) AS link
      FROM personas p LEFT JOIN secretos s ON s.k = 'amazon:' || p.id WHERE p.id != ? ORDER BY COALESCE(p.entro, p.creada) DESC`, Date.now(), yo.id);
    await hacer(env, 'UPDATE personas SET miro = ? WHERE id = ?', Date.now(), yo.id);
    return { usuarios: usuarios.map((u) => ({ ...u, conectado: !!u.conectado, nuevo: u.entro > (yo.miro ?? 0) })) };
  },
  async agregar(env, yo, d) {
    soloAdmin(yo);
    const nombre = nombreDe(d.nombre);
    if ((await todos(env, 'SELECT nombre FROM personas')).some((p) => p.nombre.toLowerCase() === nombre.toLowerCase())) throw new Falla('repetido');
    if (d.lectura) await esMiembro(env, yo, d.lectura);
    const id = await crearPersona(env, nombre, false);
    if (d.lectura) await sumar(env, d.lectura, id);
    return { persona: id, codigo: await linkPersonal(env, id) };
  },
  // Para reenviar: el link anterior deja de servir. Si la persona ya entró, es para recuperar su cuenta y ella lo ve en Mi cuenta.
  async link(env, yo, d) {
    soloAdmin(yo);
    const p = await uno(env, 'SELECT id, entro FROM personas WHERE id = ?', String(d.persona ?? ''));
    if (!p) throw new Falla('persona', 404);
    if (p.entro) await hacer(env, 'UPDATE personas SET rescate = ? WHERE id = ?', Date.now(), p.id);
    return { persona: p.id, codigo: await linkPersonal(env, p.id) };
  },
  // Cada uno puede borrar su cuenta, y quien administra la de cualquiera.
  async 'borrar-cuenta'(env, yo, d) {
    const id = String(d.persona ?? yo.id);
    if (id !== yo.id && !yo.admin) throw new Falla('permiso', 403);
    await desconectar(env, id);
    for (const { lectura } of await todos(env, 'SELECT lectura FROM miembros WHERE persona = ?', id)) await salir(env, lectura, id);
    for (const t of ['sesiones', 'codigos']) await hacer(env, `DELETE FROM ${t} WHERE persona = ?`, id);
    await hacer(env, 'DELETE FROM personas WHERE id = ?', id);
    return { borrada: id === yo.id };
  },
  cerrar: async (env, yo, d, pedido) => { await hacer(env, 'DELETE FROM sesiones WHERE huella = ?', await huella(pedido.headers.get('cookie').match(/sesion=([\w-]+)/)[1])); return { borrada: true }; },
};
async function misCapitulos(env, yo, lectura) {
  const m = await esMiembro(env, yo, lectura);
  if (!m.doc) throw new Falla('copia', 409);
  return chapters(await fichaDe(env, yo.id, JSON.parse(m.doc), await pedirCredencial(env, yo), true));
}
async function conectado(env, yo, cred) {
  await desconectar(env, yo.id);
  await secreto.guardar(env, 'amazon:' + yo.id, cred);
  await emparejar(env, yo).catch(() => {});
  return { listo: true };
}

async function portada(env, yo, id) {
  await esMiembro(env, yo, id);
  const l = await uno(env, 'SELECT mime, imagen FROM lecturas WHERE id = ?', id);
  if (!l?.mime) throw new Falla('portada', 404);
  return new Response(new Uint8Array(l.imagen), { headers: { ...CAB, 'content-type': l.mime, 'cache-control': 'private, max-age=31536000, immutable' } });
}

async function atender(pedido, env) {
  const u = new URL(pedido.url), ruta = u.pathname.slice(5);
  if ((env.CLAVE ?? '').length < MINIMO) throw new Falla('sin-clave', 503);
  await armar(env.DB);
  if (pedido.method === 'GET' && ruta === 'portada') { const yo = await quien(env, pedido); if (!yo) throw new Falla('entrar', 401); return portada(env, yo, u.searchParams.get('id')); }
  const origen = pedido.headers.get('origin');
  if (pedido.method !== 'POST' || (origen && origen !== u.origin) || !pedido.headers.get('content-type')?.startsWith('application/json')) throw new Falla('pedido');
  const d = (await pedido.json().catch(() => null)) ?? {};
  if (Object.hasOwn(publicas, ruta)) return publicas[ruta](env, d);
  const yo = await quien(env, pedido);
  if (!yo) throw new Falla('entrar', 401);
  if (!Object.hasOwn(acciones, ruta)) throw new Falla('pedido', 404);
  const r = (await acciones[ruta](env, yo, d, pedido)) ?? {};
  return json(r.borrada || ruta === 'libros' || ruta === 'usuarios' ? r : { ...r, estado: await estado(env, yo) });
}

export default {
  async fetch(pedido, env) {
    try { return await atender(pedido, env); } catch (e) {
      if (e instanceof Falla) return json({ error: e.message }, e.estado);
      if (e instanceof amz.ErrorAmazon) return json({ error: 'amazon', paso: e.paso, estado: e.estado, detalle: e.detalle }, 502);
      if (e.name === 'OperationError') return json({ error: 'cifrado' }, 500); // cambió CLAVE
      return json({ error: 'interno', detalle: e.name }, 500);
    }
  },
  async scheduled(evento, env) {
    if ((env.CLAVE ?? '').length < MINIMO) return;
    await armar(env.DB);
    const filas = await todos(env, 'SELECT * FROM miembros WHERE doc IS NOT NULL AND pausa = 0 AND cuando < ? AND COALESCE(json_extract(avance, \'$.pct\'), 0) < ? ORDER BY cuando LIMIT 30', Date.now() - VIEJO, DONE); // a quien terminó no se le pregunta más
    await actualizarFilas(env, filas);
  },
};
