// Copia public/ a dist/ y le pone la versión y la lista de archivos al service worker.
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('..', import.meta.url)), dist = raiz + 'dist/';
rmSync(dist, { recursive: true, force: true });
cpSync(raiz + 'public', dist, { recursive: true });
const archivos = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => (f.parentPath + '/' + f.name).replace(/\/+/g, '/').slice(dist.length)).sort();
const h = createHash('sha256');
for (const f of archivos) h.update(f).update(readFileSync(dist + f));
const version = 'bookclub-' + h.digest('hex').slice(0, 12);
const lista = ['/', ...archivos.filter((f) => !['index.html', 'sw.js', '_headers', 'fonts/OFL.txt'].includes(f)).map((f) => '/' + f)];
writeFileSync(dist + 'sw.js', readFileSync(dist + 'sw.js', 'utf8').replace('__VERSION__', version).replace("['__FILES__']", JSON.stringify(lista)));
console.log(archivos.length + ' archivos, ' + version);
