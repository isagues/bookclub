// Arranque, rutas y acciones. Muestra al instante lo último que vio este celu y trae lo nuevo por detrás.
import * as V from './vistas.js';

const app = document.getElementById('app'), GUARDADO = 'bookclub.estado';
const leer = () => { try { return JSON.parse(localStorage.getItem(GUARDADO)); } catch { return null; } };
const LIMPIO = { aviso: '', opciones: false, corrige: false, confirma: '', invitacion: null, celu: '', conexion: null, filtro: '', cuantos: 40, siguiente: null, caps: null, meta: '', titulos: false };
const st = { ...LIMPIO, datos: leer(), sesion: true, ocupado: false, sinRed: false, duenio: false, nombre: '', direccion: '', invita: null, codigo: '', libros: null, usuarios: null, sinTapa: new Set() };

const AVISOS = {
  'sin-clave': 'Falta cargar el secreto CLAVE en Cloudflare, de 20 caracteres o más.', clave: 'Esa clave no es correcta.', codigo: 'Ese código no existe, ya se usó o venció.', nombre: 'Escribí tu nombre.',
  'sin-cuenta': 'Esa invitación es para quienes ya tienen cuenta.', vencido: 'Ese ingreso venció. Empezá de nuevo.', direccion: 'Esa dirección no trae el código de Amazon. Copiala completa.',
  cifrado: 'Cambió la clave de Cloudflare. Volvé a conectar tu Kindle.', libro: 'Ese libro ya no está en tu Kindle.', llena: 'Esa lectura ya está completa.', muchas: 'Tenés demasiadas lecturas. Salí de alguna.', lectura: 'Esa lectura ya no está.', permiso: 'No podés hacer eso.', titulo: 'Escribí el título.', repetido: 'Ya hay alguien con ese nombre. Reenviale su link o usá otro nombre.', persona: 'Esa persona ya no está.', copia: 'Primero elegí tu copia del libro.', capitulo: 'Ese capítulo ya no está. Elegí de nuevo.', red: 'No hay conexión. Probá de nuevo.', servidor: 'El servidor no está respondiendo bien. Puede ser la publicación en Cloudflare.',
};
const falla = (e) => AVISOS[e.error] || (e.error === 'amazon' ? `Amazon no respondió bien (${[e.paso, e.estado, e.detalle].filter(Boolean).join(', ')}).` : `Algo falló (${e.detalle || e.error || 'sin detalle'}).`);

async function pedir(accion, datos = {}) {
  let r, j;
  try { r = await fetch('/api/' + accion, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(datos) }); } catch { st.sinRed = true; throw { error: 'red' }; }
  st.sinRed = false;
  try { j = await r.json(); } catch { throw { error: 'servidor', detalle: r.status }; } // contestó, pero no es nuestro servidor
  if (!r.ok) throw j;
  if (j.estado) { st.datos = j.estado; st.sesion = true; try { localStorage.setItem(GUARDADO, JSON.stringify(j.estado)); } catch { /* la próxima tarda un poco más */ } }
  return j;
}
function olvidar() { anotar(); Object.assign(st, LIMPIO, { datos: null, sesion: false, libros: null, usuarios: null }); try { localStorage.removeItem(GUARDADO); } catch { /* nada */ } }
async function hacer(f) {
  if (st.ocupado) return;
  Object.assign(st, { ocupado: true, aviso: '' }); dibujar();
  try { await f(); } catch (e) { if (e.error === 'entrar') olvidar(); else if (e.error === 'conectar') ir('conectar'); else { st.aviso = e.error ? falla(e) : `Algo falló (${e.message}).`; if (e.error === 'cifrado') ir('conectar'); } }
  st.ocupado = false; dibujar();
}

// ---- rutas ----
const ruta = () => location.hash.replace(/^#\/?/, '').split('/');
const ir = (r) => { if (ruta().join('/') !== r) location.hash = '#/' + r; };
function html() {
  const [r, id] = ruta();
  if (!st.sesion || (!st.datos && st.invita)) return V.entrar(st);
  if (!st.datos) return '<p class="loading">Abriendo Bookclub…</p>';
  if (r === 'conectar') return V.conectar(st);
  if (r === 'l') return V.lectura(st, id);
  if (r === 'nueva' || r === 'copia') return V.elegir(st, id);
  if (r === 'meta') return V.meta(st, id);
  if (r === 'usuarios' && st.datos.yo.admin) return V.usuarios(st);
  return r === 'cuenta' ? V.cuenta(st) : V.lecturas(st);
}
let ultimo = '';
function dibujar() {
  const h = html();
  if (h === ultimo) return;
  const f = document.activeElement?.id, v = Object.fromEntries([...app.querySelectorAll('input,textarea,select')].map((x) => [x.id, x.value]));
  app.innerHTML = ultimo = h;
  for (const [k, x] of Object.entries(v)) { const e = document.getElementById(k); if (e) e.value = x; } // lo que estaba a medio escribir
  if (f) document.getElementById(f)?.focus({ preventScroll: true });
}
function cambioRuta() {
  const [r, id] = ruta();
  if (r.startsWith('i=')) { // invitación: el código va después del #, así no llega a ningún registro
    st.codigo = r.slice(2); history.replaceState(null, '', '#/'); abrirInvitacion(); return;
  }
  Object.assign(st, LIMPIO);
  if (r === 'conectar' && st.datos && (st.conexion = pendiente())) esperar();
  dibujar(); scrollTo(0, 0);
  if (!st.datos) return;
  if (r === 'nueva' || r === 'copia') { st.libros = null; dibujar(); hacer(() => traerLibros(0)); }
  if (r === 'meta') hacer(() => traerCapitulos(id));
  if (r === 'usuarios' && st.datos.yo.admin) traerUsuarios().then(dibujar, (e) => { st.aviso = falla(e); dibujar(); });
}
async function traerCapitulos(id) {
  const { capitulos } = await pedir('capitulos', { lectura: id }), l = st.datos.lecturas.find((x) => x.id === id);
  if (ruta()[1] !== id || !l) return;
  Object.assign(st, { caps: capitulos, meta: V.metaInicial(l, st.datos.yo.id, capitulos) }); dibujar();
  document.querySelector('.chap[aria-pressed=true]')?.scrollIntoView({ block: 'center' });
}
const ponerMeta = (d) => hacer(async () => { const l = aca(); await pedir('meta', { lectura: l, ...d }); location.replace('#/l/' + l); });
async function traerLibros(desde) { const r = await pedir('libros', { desde }); Object.assign(st, { libros: r.libros, siguiente: r.siguiente }); }
// Los marca como vistos, así que el número de la pestaña se va.
async function traerUsuarios() { st.usuarios = (await pedir('usuarios')).usuarios; if (st.datos) st.datos.nuevos = 0; }
async function abrirInvitacion() {
  await hacer(async () => {
    const i = await pedir('codigo', { codigo: st.codigo });
    await pedir('inicio').catch((e) => { if (e.error !== 'entrar') throw e; olvidar(); });
    if (st.datos && i.tipo === 'invita' && i.titulo) { const { lectura } = await pedir('unirse', { codigo: st.codigo }); ir('l/' + lectura); } else if (!st.datos) st.invita = i;
  });
}
async function entro() { Object.assign(st, { invita: null, codigo: '', duenio: false }); await pedir('inicio'); if (!st.datos.yo.conectado) ir('conectar'); }

// ---- conectar con un código ----
// Mientras la persona está en Amazon, el celu puede cerrar esta pestaña: el código queda guardado y al volver sigue.
const PENDIENTE = 'bookclub.codigo';
const anotar = (c) => { try { if (c) localStorage.setItem(PENDIENTE, JSON.stringify(c)); else localStorage.removeItem(PENDIENTE); } catch { /* solo anda sin recargar */ } };
const pendiente = () => { try { const c = JSON.parse(localStorage.getItem(PENDIENTE)); return c?.vence > Date.now() ? c : null; } catch { return null; } };
let espera = 0;
function esperar() {
  clearTimeout(espera);
  const c = st.conexion;
  if (!c?.codigo || c.preguntando) return;
  espera = setTimeout(async () => {
    if (st.conexion !== c) return;
    if (Date.now() > c.vence) { anotar(); Object.assign(st, { conexion: null, aviso: 'El código venció. Pedí otro.' }); return dibujar(); }
    c.preguntando = true;
    try { if (!document.hidden && (await pedir('esperando')).listo) { if (st.conexion === c) { listo(); dibujar(); } return; } } catch (e) { if (e.error !== 'red') { if (e.error !== 'servidor') anotar(); if (st.conexion === c) { Object.assign(st, { conexion: null, aviso: falla(e) }); dibujar(); } return; } } finally { c.preguntando = false; }
    esperar();
  }, c.cada * 1000);
}
function esperarPase() {
  clearTimeout(espera);
  const c = st.conexion;
  espera = setTimeout(async () => {
    if (!c?.traer || st.conexion !== c) return;
    try { if (!document.hidden && (await pedir('inicio')).estado.yo.conectado) { listo(); return dibujar(); } } catch { /* sigue probando */ }
    esperarPase();
  }, 4000);
}
function listo() { anotar(); st.conexion = null; const ls = st.datos.lecturas; ir(ls.length === 1 ? 'l/' + ls[0].id : ''); }

async function linkDe(r) { await traerUsuarios(); const u = st.usuarios.find((x) => x.id === r.persona); st.invitacion = { para: r.persona, url: url(r.codigo), texto: `${u?.nombre}, este es tu link para entrar a Bookclub` }; }
// Firefox en Android necesita el link adentro del texto: con `url` no avisa que terminó y no deja compartir de nuevo. Visto en Dividimos.
const paraCompartir = (t) => (/Firefox\//.test(navigator.userAgent) && !/Windows|Macintosh/.test(navigator.userAgent) ? { title: t.title, text: `${t.text}\n${t.url}` } : t);
const aca = () => ruta()[1];
const url = (c) => `${location.origin}/#i=${c}`;
const ACCIONES = {
  duenio: () => { st.duenio = !st.duenio; st.aviso = ''; dibujar(); },
  olvidar: () => { Object.assign(st, { invita: null, codigo: '' }); dibujar(); },
  codigo: () => hacer(async () => { st.conexion = null; const c = await pedir('conectar'); st.conexion = { codigo: c.codigo, cada: c.cada, vence: c.vence }; anotar(st.conexion); esperar(); }),
  traer: () => hacer(async () => { anotar(); st.conexion = { traer: (await pedir('traer')).codigo }; esperarPase(); }),
  volver: () => { st.conexion = null; dibujar(); },
  manual: () => hacer(async () => { anotar(); st.conexion = { manual: true, direccion: (await pedir('enlace')).direccion }; }),
  desconectar: () => hacer(async () => { await pedir('desconectar'); st.confirma = ''; }),
  actualizar: () => hacer(async () => { if ((await pedir('actualizar', { lectura: aca() })).reciente) st.aviso = 'Se actualizó recién. Probá en 2 minutos.'; }),
  invitar: () => hacer(async () => { const l = aca(), titulo = st.datos.lecturas.find((x) => x.id === l)?.titulo; st.invitacion = { para: l, url: url((await pedir('invitar', { lectura: l })).codigo), texto: `Sumate a leer “${titulo}” en Bookclub` }; }),
  link: (d) => hacer(async () => { await linkDe(await pedir('link', { persona: d.id })); }),
  compartir: async () => { const t = { title: 'Bookclub', text: st.invitacion.texto, url: st.invitacion.url }; try { if (navigator.share) await navigator.share(paraCompartir(t)); else { await navigator.clipboard.writeText(t.url); st.aviso = 'Link copiado.'; } } catch (e) { if (e.name !== 'AbortError') st.aviso = 'No pude compartirlo. Copiá el link a mano.'; } dibujar(); },
  // Lo que mandó Amazon sobre mi avance, sin el título.
  diagnostico: async () => { const m = st.datos.lecturas.find((l) => l.id === aca()).miembros.find((x) => x.id === st.datos.yo.id), t = JSON.stringify({ pct: m.pct, fecha: m.fecha, registros: m.registros, pistas: m.pistas }); try { await navigator.clipboard.writeText(t); st.aviso = 'Diagnóstico copiado.'; } catch { st.aviso = t; } dibujar(); scrollTo(0, 0); },
  mas: () => { st.cuantos += 40; if (st.siguiente == null || st.filtro.trim()) return dibujar(); return hacer(() => traerLibros(st.siguiente)); },
  marcar: (d) => { st.meta = d.id; dibujar(); app.querySelector(`[data-id="${d.id}"]`)?.focus({ preventScroll: true }); },
  titulos: () => { st.titulos = true; dibujar(); },
  ponermeta: () => ponerMeta(st.meta[0] === 'c' ? { capitulo: Number(st.meta.slice(1)) } : { pct: Number(st.meta.slice(1)) }),
  sinmeta: () => ponerMeta({}),
  corregir: () => { st.corrige = true; dibujar(); },
  opciones: () => { st.opciones = !st.opciones; st.corrige = false; st.confirma = ''; dibujar(); },
  preguntar: (d) => { st.confirma = d.v; dibujar(); },
  pausar: (d) => hacer(() => pedir('pausar', { lectura: aca(), persona: d.id, pausa: !!d.v })),
  salir: () => hacer(async () => { await pedir('salir', { lectura: aca() }); ir(''); }),
  borrar: () => hacer(async () => { await pedir('borrar', { lectura: aca() }); ir(''); }),
  elegir: (d) => hacer(async () => { const l = aca(), r = await pedir(l ? 'copia' : 'crear', { lectura: l, doc: d.id }); location.replace('#/l/' + (l ?? r.lectura)); }),
  celu: () => hacer(async () => { st.celu = (await pedir('celu')).codigo; }),
  quitar: (d) => hacer(async () => { await pedir('borrar-cuenta', { persona: d.id }); st.confirma = ''; await pedir('inicio'); await traerUsuarios(); }),
  cerrar: () => hacer(async () => { await pedir('cerrar'); olvidar(); ir(''); }),
  borrarme: () => hacer(async () => { await pedir('borrar-cuenta'); olvidar(); ir(''); }),
};
const valor = (id) => document.getElementById(id)?.value.trim() ?? '';
const FORMS = {
  duenio: () => { st.nombre = valor('nombre'); const clave = document.getElementById('clave').value; return hacer(async () => { await pedir('entrar', { clave, nombre: st.nombre }); await entro(); }); },
  buscar: () => { st.codigo = valor('codigo'); return hacer(async () => { st.invita = await pedir('codigo', { codigo: st.codigo }); }); },
  codigo: () => { st.nombre = valor('nombre'); return hacer(async () => { await pedir('entrar', { codigo: st.codigo, nombre: st.nombre }); await entro(); }); },
  agregar: () => { const nombre = valor('nuevo'), lectura = document.getElementById('sumar')?.value || undefined; return hacer(async () => { const r = await pedir('agregar', { nombre, lectura }); document.getElementById('nuevo').value = ''; await linkDe(r); }); },
  corregir: () => { const d = { lectura: aca(), titulo: valor('titulo'), autor: valor('autor') }; return hacer(async () => { await pedir('corregir', d); Object.assign(st, { corrige: false, opciones: false }); scrollTo(0, 0); }); },
  direccion: () => { st.direccion = valor('direccion'); return hacer(async () => { await pedir('terminar', { direccion: st.direccion }); st.direccion = ''; listo(); }); },
};
app.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACCIONES[b.dataset.act](b.dataset); });
app.addEventListener('submit', (e) => { e.preventDefault(); FORMS[e.target.dataset.form](); });
app.addEventListener('input', (e) => { if (e.target.id !== 'filtro') return; st.filtro = e.target.value; document.getElementById('lista').innerHTML = V.filas(st); });
document.addEventListener('error', (e) => { const l = e.target.dataset?.lectura; if (l) { st.sinTapa.add(l); dibujar(); } }, true);

// Trae lo del servidor sin frenar lo que se ve.
let mirado = 0;
const mirar = () => { if (Date.now() - mirado < 30000 || st.ocupado) return; mirado = Date.now(); pedir('inicio').catch((e) => { if (e.error === 'entrar') olvidar(); else if (!st.datos) st.aviso = falla(e); }).then(() => { if (!st.ocupado) { if (!st.datos && st.sesion) { olvidarSesion(); } dibujar(); } }); };
const olvidarSesion = () => { st.sesion = false; };
addEventListener('hashchange', cambioRuta);
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (st.conexion?.codigo) esperar(); else if (st.conexion?.traer) esperarPase(); else if (st.datos) mirar(); navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {}); });
addEventListener('online', () => { mirado = 0; mirar(); });

const invitado = location.hash.startsWith('#i=');
if (!invitado && st.datos && pendiente()) ir('conectar');
cambioRuta();
if (!invitado) mirar();
// Al llegar una versión nueva recarga, salvo que esté escribiendo o conectando.
if (navigator.serviceWorker) {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !st.ocupado && !st.conexion && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) location.reload(); });
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
}
