// Lo que se cifra (las llaves de Amazon) y los códigos y sesiones, que se guardan como huella. Todo depende del secreto CLAVE.
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (b) => Buffer.from(b).toString('base64url');
export const MINIMO = 20;
async function llave(clave) {
  const base = await crypto.subtle.importKey('raw', enc.encode(clave), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('bookclub-v1'), info: enc.encode('datos') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function cifrar(clave, nombre, valor) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(nombre) }, await llave(clave), enc.encode(JSON.stringify(valor))));
}
export async function descifrar(clave, nombre, texto) {
  const [iv, d] = texto.split('.').map((x) => Buffer.from(x, 'base64url'));
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(nombre) }, await llave(clave), d)));
}
export const huella = async (s) => b64(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export async function iguales(a, b) { // sin cortar antes, para no dar pistas por el tiempo
  const [x, y] = await Promise.all([huella(a), huella(b)]);
  let r = 0;
  for (let i = 0; i < x.length; i++) r |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return r === 0;
}
export const azar = (n = 32) => b64(crypto.getRandomValues(new Uint8Array(n)));
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin las que se confunden
export function codigo(n = 10) {
  let s = '';
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 248 && s.length < n) s += LETRAS[b % 31];
  return s;
}
export const limpiarCodigo = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
