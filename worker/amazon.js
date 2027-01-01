// Protocolo no oficial de Kindle. Todo lo que habla con Amazon está acá. Solo lee: nunca escribe la posición.
// Nació en la app habit.
// Referencias: github.com/natedwhite/OpenWhisper, github.com/joaopcm/reading-api, github.com/mkb79/kindle, github.com/mkb79/audible-rs
import { flipName } from '../public/js/logic.js';
import { createHash, createPrivateKey, createSign, randomBytes } from 'node:crypto';

const TIPO = 'AGZZ1ST63LKBW';
const CDE = 'https://cde-ta-g7g.amazon.com/FionaCDEServiceEngine/';
const LISTA = 'https://todo-ta-g7g.amazon.com/FionaTodoListProxy/syncMetaData?item_count=1000';
const ESPERA = 20000;
const NOMBRE = 'Bookclub'; // así figura en los dispositivos de la cuenta
const AGENTE = 'bookclub/0.1';

export class ErrorAmazon extends Error {
  constructor(paso, estado, detalle = '') { super(`${paso}: HTTP ${estado}`); this.paso = paso; this.estado = estado; this.detalle = detalle; }
}

export function nuevoRegistro() {
  const serie = randomBytes(16).toString('hex').toUpperCase();
  return { serie, verificador: randomBytes(32).toString('base64url'), cliente: Buffer.from(`${serie}#${TIPO}`).toString('hex') };
}

export function direccionIngreso(r) {
  const esp = 'http://specs.openid.net/auth/2.0';
  return 'https://www.amazon.com/ap/signin?' + new URLSearchParams({
    'openid.return_to': 'https://www.amazon.com/ap/maplanding',
    'openid.assoc_handle': 'amzn_kindle_for_ios_us',
    'openid.identity': `${esp}/identifier_select`,
    pageId: 'amzn_kindle_for_ios_branded',
    accountStatusPolicy: 'P1',
    'openid.claimed_id': `${esp}/identifier_select`,
    'openid.mode': 'checkid_setup',
    'openid.ns.oa2': 'http://www.amazon.com/ap/ext/oauth/2',
    'openid.oa2.client_id': `device:${r.cliente}`,
    'openid.ns.pape': 'http://specs.openid.net/extensions/pape/1.0',
    'openid.oa2.response_type': 'code',
    'openid.oa2.code_challenge': createHash('sha256').update(r.verificador).digest('base64url'),
    'openid.oa2.code_challenge_method': 'S256',
    'openid.ns': esp,
    'openid.pape.max_auth_age': '0',
    'openid.oa2.scope': 'device_auth_access',
  });
}

export function codigoDe(direccion) {
  try {
    const u = new URL(direccion.trim());
    if (u.protocol !== 'https:' || u.hostname !== 'www.amazon.com') return null;
    return u.searchParams.get('openid.oa2.authorization_code');
  } catch { return null; }
}

const sinRespuesta = () => { throw new ErrorAmazon('sin respuesta', 0); };
const api = (ruta, cuerpo) => fetch('https://api.amazon.com' + ruta, {
  method: 'POST', signal: AbortSignal.timeout(ESPERA),
  headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': AGENTE, 'x-amzn-identity-auth-domain': 'api.amazon.com' }, body: JSON.stringify(cuerpo),
}).catch(sinRespuesta);
const pedidoRegistro = (r, tokens, auth) => ({
  requested_token_type: tokens, cookies: { website_cookies: [], domain: '.amazon.com' },
  registration_data: {
    domain: 'Device', app_version: '6.38.0.100', device_serial: r.serie, device_type: TIPO, device_name: NOMBRE,
    os_version: '14.4', software_version: '1184366692', device_model: 'iPhone', app_name: 'Kindle for iOS',
  },
  auth_data: auth, requested_extensions: ['device_info', 'customer_info'],
});
// De lo que responde Amazon se guarda solo la llave del dispositivo. Si manda tokens de la cuenta, se descartan.
async function llaveDe(resp) {
  const c = await resp.json().catch(() => null), m = c?.response?.success?.tokens?.mac_dms;
  if (resp.ok && m?.adp_token && m?.device_private_key) return { cred: { adp: m.adp_token, llave: m.device_private_key } };
  return { error: String(c?.response?.error?.code ?? c?.error?.code ?? c?.error ?? '').slice(0, 60), estado: resp.status };
}

// ---- conectar con un código, como una tele ----
export async function pedirCodigo() {
  const r = nuevoRegistro();
  const resp = await api('/auth/create/codepair', { code_data: { device_serial: r.serie, device_type: TIPO, domain: 'Device' }, code_properties: { code_duration: '600', code_length: '5' } });
  const c = await resp.json().catch(() => null);
  if (!resp.ok || !c?.public_code || !c?.private_code) throw new ErrorAmazon('codigo', resp.status, String(c?.response?.error?.code ?? c?.error?.code ?? '').slice(0, 60));
  return { ...r, publico: c.public_code, privado: c.private_code, vence: Date.now() + (Number(c.expires_in) || 600) * 1000, cada: Math.min(30, Math.max(3, Number(c.polling_interval_in_seconds) || 5)), amplio: false };
}
// Pregunta una vez. Devuelve { cred }, { espera: true } o { ampliar: true }: Amazon no acepta dar solo la llave.
export async function preguntarCodigo(p) {
  const resp = await api('/auth/register', pedidoRegistro(p, p.amplio ? ['bearer', 'mac_dms'] : ['mac_dms'], { code_pair: { public_code: p.publico, private_code: p.privado }, use_global_authentication: 'true' }));
  if (resp.status === 429 || resp.status >= 500) { await resp.body?.cancel(); return { espera: true }; }
  const r = await llaveDe(resp);
  if (r.cred) return r;
  if (r.estado === 401 && (!r.error || r.error === 'Unauthorized')) return { espera: true };
  if (!p.amplio) return { ampliar: true };
  throw new ErrorAmazon('registro', r.estado, r.error);
}
// ---- conectar copiando la dirección, por si el código no anda ----
export async function registrar(r, codigo) {
  const x = await llaveDe(await api('/auth/register', pedidoRegistro(r, ['bearer', 'mac_dms', 'website_cookies', 'store_authentication_cookie'],
    { client_id: r.cliente, authorization_code: codigo, code_verifier: r.verificador, code_algorithm: 'SHA-256', client_domain: 'DeviceLegacy' })));
  if (!x.cred) throw new ErrorAmazon('registro', x.estado, x.error);
  return x.cred;
}

export function firmar(cred, metodo, ruta, ahora = new Date()) {
  const fecha = ahora.toISOString().replace('Z', '') + '000+00:00Z';
  const llave = createPrivateKey(cred.llave.includes('BEGIN') ? cred.llave : { key: Buffer.from(cred.llave, 'base64'), format: 'der', type: 'pkcs8' });
  const firma = createSign('RSA-SHA256').update(`${metodo}\n${ruta}\n${fecha}\n\n${cred.adp}`).sign(llave, 'base64');
  return { 'x-adp-token': cred.adp, 'x-adp-alg': 'SHA256withRSA:1.0', 'x-adp-signature': `${firma}:${fecha}` };
}

const deAmazon = (h) => h === 'amazon.com' || h.endsWith('.amazon.com');
const deArchivos = (h) => /\.(amazonaws\.com|cloudfront\.net|media-amazon\.com)$/.test(h);

// Firma solo hacia amazon.com. Si redirige a un depósito de archivos, va sin credenciales.
async function pedir(cred, direccion, mas = {}) {
  const extra = { 'User-Agent': AGENTE, ...mas };
  let u = new URL(direccion);
  for (let salto = 0; salto < 4; salto++) {
    if (u.protocol !== 'https:' || !(deAmazon(u.hostname) || deArchivos(u.hostname))) throw new ErrorAmazon('destino inesperado', 0);
    const h = deAmazon(u.hostname) ? { ...extra, ...firmar(cred, 'GET', u.pathname + u.search) } : extra;
    if (cred.cuenta) cred.cuenta.n++; // Cloudflare limita los pedidos por llamada
    const r = await fetch(u.href, { headers: h, redirect: 'manual', signal: AbortSignal.timeout(ESPERA) }).catch(sinRespuesta);
    const destino = r.status >= 300 && r.status < 400 && r.headers.get('location');
    if (!destino) return r;
    await r.body?.cancel();
    u = new URL(destino, u);
  }
  throw new ErrorAmazon('demasiadas redirecciones', 0);
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const limpiar = (s) => s.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1').replace(/&(#x?[0-9a-f]+|\w+);/gi, (t, e) =>
  e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? t).trim();

export function leerLista(xml) {
  const libros = [];
  for (const [, m] of xml.matchAll(/<meta_data\b[^>]*>([\s\S]*?)<\/meta_data>/g)) {
    const campo = (n) => { const x = m.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`)); return x ? limpiar(x[1]) : ''; };
    const tipo = campo('cde_contenttype'), id = campo('ASIN'), titulo = campo('title');
    if ((tipo === 'PDOC' || tipo === 'EBOK') && id && titulo) libros.push({ id, tipo, titulo, autor: campo('author'), // La de publicación es de cuando salió el libro: solo orienta en los documentos propios.
      agregado: fechaDe(campo('purchase_date')) ?? (tipo === 'PDOC' ? fechaDe(campo('publication_date')) : null) });
  }
  return libros.sort((a, b) => (b.agregado ?? 0) - (a.agregado ?? 0));
}

export async function biblioteca(cred) {
  const r = await pedir(cred, LISTA);
  if (!r.ok) throw new ErrorAmazon('lista', r.status);
  return leerLista(await r.text());
}

const q = (l) => new URLSearchParams({ type: l.tipo, key: l.id });

export async function posicion(cred, l) {
  const r = await pedir(cred, `${CDE}sidecar?${q(l)}`);
  if (r.status === 404) return null; // nunca abierto, o sin sincronizar
  if (!r.ok) throw new ErrorAmazon('posicion', r.status);
  const c = await r.json(), p = ultimaPosicion(c?.payload?.records ?? []);
  return p && { ...p, pistas: pistas(c, r.headers) };
}
// Para entender qué fechas manda Amazon: nombres de campos y valores que son fechas. Nada que identifique el libro.
function pistas(c, h) {
  const fechas = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => /time|date|modif/i.test(k) && ['string', 'number'].includes(typeof v)).map(([k, v]) => [k, String(v).slice(0, 40)]));
  const regs = (c?.payload?.records ?? []).filter((x) => /most_recent_read|lpr/.test(x.type));
  return { modificado: h.get('last-modified'), campos: [...new Set([c, c?.payload, ...regs].flatMap((o) => Object.keys(o ?? {})))].slice(0, 40), fechas: [fechas(c), fechas(c?.payload), ...regs.map((x) => ({ tipo: x.type, ...fechas(x) }))] };
}
const fechaDe = (x) => { const f = String(x ?? '').trim().replace(' ', 'T'); return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(f) ? f : f + 'Z') || null; };
// Amazon guarda la última posición (most_recent_read) y la más lejana (lpr). Vale la más nueva; a igual fecha, la última.
// creationTime puede ser de cuando se creó el registro: si hay una modificación posterior, es la que cuenta.
export function ultimaPosicion(registros) {
  const ps = registros.filter((x) => ['kindle.most_recent_read', 'kindle.lpr'].includes(x.type) && x.location != null && Number.isFinite(Number(x.location)))
    .map((x) => ({ lugar: Number(x.location), clase: x.type.slice(7), creado: fechaDe(x.creationTime), cambiado: fechaDe(x.lastModificationTime) }))
    .map((x) => ({ ...x, fecha: Math.max(x.creado ?? 0, x.cambiado ?? 0) || null }))
    .sort((a, b) => (b.fecha ?? 0) - (a.fecha ?? 0) || (a.clase === 'most_recent_read' ? -1 : 1));
  return ps.length ? { lugar: ps[0].lugar, fecha: ps[0].fecha, registros: ps } : null;
}

async function tramo(cred, l, desde, cuanto) {
  const r = await pedir(cred, `${CDE}FSDownloadContent?${q(l)}`, { Range: `bytes=${desde}-${desde + cuanto - 1}` });
  if (r.status !== 200 && r.status !== 206) { await r.body?.cancel(); throw new ErrorAmazon('largo', r.status); }
  let saltar = r.status === 200 ? desde : 0, falta = cuanto; // 200: ignoró el rango y manda todo
  const partes = [], lector = r.body.getReader();
  while (falta > 0) {
    const { done, value } = await lector.read();
    if (done) break;
    if (saltar >= value.length) { saltar -= value.length; continue; }
    const p = value.subarray(saltar, saltar + falta); saltar = 0; falta -= p.length; partes.push(p);
  }
  await lector.cancel().catch(() => {});
  return Buffer.concat(partes);
}

// Lo que hace falta del archivo para ubicar una posición: el largo del texto y el índice de capítulos.
// La posición cuenta bytes del texto convertido. Se baja el encabezado (64 KB) y el índice, nunca el libro.
// Los archivos dobles (MOBI6+KF8) apuntan al segundo con el registro EXTH 121: ahí está el que se lee.
// El formato de los registros sale de KindleUnpack (github.com/kevinhendricks/KindleUnpack).
async function abrir(cred, l) {
  const d = await tramo(cred, l, 0, 65536);
  if (d.subarray(60, 68).toString('latin1') !== 'BOOKMOBI') return { formato: d.subarray(0, 4).toString('latin1').replace(/[^\x20-\x7e]/g, '.') };
  const n = d.readUInt16BE(76), lugar = (i) => (i < n && 82 + i * 8 <= d.length ? d.readUInt32BE(78 + i * 8) : null), cab = d.subarray(lugar(0));
  return cab.length < 264 ? { formato: 'MOBI?' } : { cab, lugar, formato: 'MOBI' };
}
export async function ficha(cred, l) {
  const a = await abrir(cred, l), { lugar } = a;
  if (!a.cab) return { total: null, toc: [], formato: a.formato };
  let base = 0, { cab, formato } = a;
  const k = extra(cab, 121);
  if (k && lugar(k) !== null) {
    const c = await tramo(cred, l, lugar(k), 264);
    if (c.length >= 8 && c.readUInt32BE(4) > 0) { base = k; cab = c; formato = 'MOBI+KF8'; }
  }
  let toc = [];
  try { toc = await indice(cred, l, lugar, base, cab); } catch (e) { formato += ' sin índice: ' + (e.paso ? e.message : e.name); }
  return { total: cab.readUInt32BE(4) || null, toc, formato };
}

// Los datos de un tipo en la lista EXTH de la cabecera: 100 autor, 121 segundo libro, 201 portada, 202 portada chica.
function datos(c, tipo) {
  if (c.subarray(16, 20).toString('latin1') !== 'MOBI' || !(c.readUInt32BE(128) & 0x40)) return [];
  let p = 16 + c.readUInt32BE(20);
  if (p + 12 > c.length || c.subarray(p, p + 4).toString('latin1') !== 'EXTH') return [];
  const cant = c.readUInt32BE(p + 8), res = []; p += 12;
  for (let i = 0; i < cant && p + 8 <= c.length; i++) {
    const largo = c.readUInt32BE(p + 4);
    if (c.readUInt32BE(p) === tipo) res.push(c.subarray(p + 8, p + largo));
    p += Math.max(8, largo);
  }
  return res;
}
function extra(c, tipo) {
  const [b] = datos(c, tipo), v = b?.length >= 4 ? b.readUInt32BE(0) : 0xffffffff;
  return v === 0xffffffff ? null : v;
}

// Título y autor según el archivo: el título actualizado (EXTH 503) o el nombre completo de la cabecera.
export async function datosLibro(cred, l) {
  const { cab } = await abrir(cred, l);
  if (!cab) return { titulo: '', autor: '' };
  const limpio = (b) => b.toString('utf8').replace(/\p{Cc}/gu, '').trim(), ini = cab.readUInt32BE(84), n = cab.readUInt32BE(88);
  const titulo = limpio(datos(cab, 503)[0] ?? (n < 1000 && ini + n <= cab.length ? cab.subarray(ini, ini + n) : Buffer.alloc(0)));
  return { titulo: titulo.slice(0, 200), autor: autorDe(cab) };
}
function autorDe(cab) {
  return [...new Set(datos(cab, 100).flatMap((b) => b.toString('utf8').replace(/\p{Cc}/gu, '').split(/[;&]/)).map((s) => s.trim()).filter(Boolean).map(flipName))].slice(0, 3).join(', ').slice(0, 120);
}

// La portada que trae el archivo, o null si no tiene. La base guarda hasta 2 MB por dato, por eso el tope.
const MAX_PORTADA = 1e6; // cifrada ocupa 1,8 veces más
export async function portada(cred, l) {
  const { cab, lugar } = await abrir(cred, l);
  if (!cab) return null;
  const primera = cab.readUInt32BE(108); // desde acá van las imágenes
  for (const tipo of [201, 202]) {
    const n = extra(cab, tipo), ini = n === null ? null : lugar(primera + n), fin = n === null ? null : lugar(primera + n + 1);
    if (ini === null || fin === null || fin - ini > MAX_PORTADA || fin <= ini) continue;
    const b = await tramo(cred, l, ini, fin - ini), m = b.subarray(0, 4).toString('hex');
    const mime = m.startsWith('ffd8ff') ? 'image/jpeg' : m === '89504e47' ? 'image/png' : m === '47494638' ? 'image/gif' : '';
    if (mime) return { mime, bytes: b };
  }
  return null;
}

// Índice: un registro de cabecera, los de datos y los de textos, uno detrás del otro. Devuelve [[posición, título], ...].
async function indice(cred, l, lugar, base, cab) {
  if (cab.length < 248) return [];
  const ncx = cab.readUInt32BE(244);
  if (ncx === 0xffffffff) return [];
  const r = base + ncx, ini = lugar(r);
  if (ini === null) return [];
  let b = await tramo(cred, l, ini, 65536);
  if (b.subarray(0, 4).toString('latin1') !== 'INDX') return [];
  const datos = b.readUInt32BE(24), textos = b.readUInt32BE(52), fin = lugar(r + 1 + datos + textos);
  if (fin === null || fin - ini > 2e6) return [];
  if (fin - ini > b.length) b = await tramo(cred, l, ini, fin - ini);
  const reg = (i) => b.subarray(lugar(r + i) - ini, lugar(r + i + 1) - ini);

  const x = reg(0), t = x.readUInt32BE(4);
  if (x.subarray(t, t + 4).toString('latin1') !== 'TAGX') return [];
  const control = x.readUInt32BE(t + 8), campos = [];
  for (let p = t + 12; p < t + x.readUInt32BE(t + 4); p += 4) campos.push([x[p], x[p + 1], x[p + 2], x[p + 3]]);

  const toc = [];
  for (let i = 1; i <= datos; i++) {
    const d = reg(i), idxt = d.readUInt32BE(20), cant = d.readUInt32BE(24);
    for (let e = 0; e < cant; e++) {
      const p = d.readUInt16BE(idxt + 4 + e * 2), v = valores(d, p + 1 + d[p], control, campos);
      if (v[1] === undefined || v[3] === undefined) continue;
      const c = reg(1 + datos + Math.floor(v[3] / 65536)), [largo, q] = numero(c, v[3] % 65536);
      const titulo = c.subarray(q, q + largo).toString('utf8').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (titulo) toc.push([v[1], titulo]);
    }
  }
  return toc.sort((a, b) => a[0] - b[0]);
}
function numero(b, p) { // de a 7 bits; el último byte tiene el bit alto
  let v = 0;
  for (let i = 0; i < 5 && p < b.length; i++) { const x = b[p++]; v = v * 128 + (x & 127); if (x & 128) break; }
  return [v, p];
}
// El primer valor de cada campo de una entrada.
function valores(b, p, control, campos) {
  const orden = [], v = {};
  let c = 0, q = p + control;
  for (const [campo, por, mascara, cierra] of campos) {
    if (cierra === 1) { c++; continue; }
    let x = b[p + c] & mascara, m = mascara;
    if (!x) continue;
    const varios = (m & (m - 1)) !== 0;
    if (x === m && varios) { const [bytes, s] = numero(b, q); q = s; orden.push([campo, null, bytes]); continue; }
    while (!(m & 1)) { m >>= 1; x >>= 1; }
    orden.push([campo, x * por, null]);
  }
  for (const [campo, veces, bytes] of orden) {
    const fin = bytes === null ? 0 : q + bytes;
    for (let i = 0; bytes === null ? i < veces : q < fin; i++) { const [n, s] = numero(b, q); q = s; v[campo] ??= n; }
  }
  return v;
}
