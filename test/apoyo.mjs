// Un D1 sobre SQLite en memoria y un Amazon de mentira con varias cuentas.
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
export function d1() {
  const db = new DatabaseSync(':memory:');
  const s = (q, a = []) => ({ bind: (...b) => s(q, b), run: async () => ({ meta: { changes: Number(db.prepare(q).run(...a).changes) } }), first: async () => db.prepare(q).get(...a) ?? null, all: async () => ({ results: db.prepare(q).all(...a) }) });
  return { prepare: (q) => s(q), batch: async (l) => { for (const x of l) await x.run(); }, todo: (t) => db.prepare('SELECT * FROM ' + t).all(), correr: (q) => db.exec(q) };
}
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
export const PEM = privateKey.export({ type: 'pkcs1', format: 'pem' });
// Un libro de 200.000 bytes con portada, autor y dos capítulos: "1" desde 50 y "2" desde 69888.
export function libro() {
  const b = Buffer.alloc(90000), x = 448, u = (v, p) => b.writeUInt32BE(v, p);
  b.write('BOOKMOBI', 60); b.writeUInt16BE(7, 76); [200, 1000, 80000, 81000, 81300, 81500, 81600].forEach((o, i) => u(o, 78 + i * 8));
  u(5000, 204); u(1, 308); b.write('MOBI', 216); u(232, 220); u(0x40, 328);
  b.write('EXTH', x); u(3, x + 8); u(201, x + 12); u(12, x + 16); u(0, x + 20); u(121, x + 24); u(12, x + 28); u(2, x + 32); u(100, x + 36); u(18, x + 40); b.write('Weir, Andy', x + 44);
  Buffer.from('ffd8ffe0', 'hex').copy(b, 1000); u(200000, 80004); u(1, 80244);
  b.write('INDX', 81000); u(192, 81004); u(1, 81024); u(1, 81052); const t = 81192; b.write('TAGX', t); u(24, t + 4); u(1, t + 8); b.set([1, 1, 1, 0, 3, 1, 2, 0, 0, 0, 0, 1], t + 12);
  const d = 81300; b.write('INDX', d); u(100, d + 20); u(2, d + 24); b.set([1, 48, 3, 0xb2, 0x80], d + 40); b.set([1, 49, 3, 4, 0x22, 0x80, 0x82], d + 50); b.writeUInt16BE(40, d + 104); b.writeUInt16BE(50, d + 106);
  b.set([0x81], 81500); b.write('1', 81501); b.set([0x81], 81502); b.write('2', 81503);
  return b;
}
// cuentas: { nombre: { 'Título': posición | null } }. `amazon.proxima` es la que se conecta.
export const amazon = { cuentas: {}, proxima: '', vistos: [], confirmado: true, soloLlave: true, rechaza: new Set(), archivo: libro() };
globalThis.fetchReal ??= globalThis.fetch;
globalThis.fetch = async (dir, o = {}) => {
  const u = new URL(dir), ruta = u.pathname; amazon.vistos.push(u.hostname + ruta);
  const ok = () => Response.json({ response: { success: { tokens: { mac_dms: { adp_token: amazon.proxima, device_private_key: PEM }, bearer: { refresh_token: 'REFRESCO' } } } } });
  if (ruta === '/auth/create/codepair') return Response.json({ public_code: 'ABC12', private_code: 'PRIVADO', expires_in: 600, polling_interval_in_seconds: '5' });
  if (ruta === '/auth/register') {
    const c = JSON.parse(o.body);
    if (c.auth_data.authorization_code) return ok();
    if (!amazon.soloLlave && !c.requested_token_type.includes('bearer')) return Response.json({ response: { error: { code: 'InvalidValue' } } }, { status: 400 });
    return amazon.confirmado ? ok() : Response.json({ response: { error: { code: 'Unauthorized' } } }, { status: 401 });
  }
  const quien = o.headers['x-adp-token'], f = o.headers['x-adp-signature'], i = f.indexOf(':');
  if (!createVerify('RSA-SHA256').update(`GET\n${ruta + u.search}\n${f.slice(i + 1)}\n\n${quien}`).verify(publicKey, f.slice(0, i), 'base64')) throw new Error('firma');
  if (amazon.rechaza.has(quien)) return new Response('', { status: 403 });
  const libros = Object.entries(amazon.cuentas[quien] ?? {}), id = u.searchParams.get('key');
  if (ruta.endsWith('syncMetaData')) return new Response(libros.map(([t], n) => `<meta_data><ASIN>${quien}${n}</ASIN><title>${t}</title><cde_contenttype>PDOC</cde_contenttype><purchase_date>${new Date(Date.UTC(2026, 11, 20 - n)).toISOString()}</purchase_date></meta_data>`).join(''));
  const pos = libros[Number(id.slice(quien.length))]?.[1];
  if (ruta.endsWith('sidecar')) return pos == null ? new Response('', { status: 404 }) : Response.json({ payload: { records: [{ type: 'kindle.lpr', location: String(pos), creationTime: '2026-12-31 20:00:00.0' }] } });
  const [a, z] = o.headers.Range.slice(6).split('-').map(Number); return new Response(amazon.archivo.subarray(a, z + 1), { status: 206 });
};
