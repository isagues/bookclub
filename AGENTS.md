# Guía para agentes

Bookclub es una app de Nacho para leer libros de a varios, desde el celu. Está en uso, con datos reales de otras personas. Qué hace y cómo se publica: [README.md](README.md). Por qué es así: [docs/decisiones.md](docs/decisiones.md).

**Cada push a `main` publica.** Trabajá en una rama y llevala a `main` probada. Lo que cambia el producto se le pregunta antes a Nacho.

## Correr y probar

Hace falta Node 22.5 o más nuevo. No hay dependencias que instalar.

```sh
npm test        # reglas y servidor, con un Amazon simulado; unos segundos
npm run local   # la app completa en localhost:8810, con ese mismo Amazon y datos de ejemplo
npm run dev     # con wrangler. Ojo: ahí conectar es contra el Amazon de verdad
```

Un cambio de pantalla se mira en un navegador, a 320 y 390 px de ancho. Para ver un grupo, entrá con varias ventanas privadas: cada una que conecta recibe otra cuenta simulada.

## Mapa

| Archivo | Qué hace | Prueba |
|---|---|---|
| `public/js/logic.js` | Todas las reglas: seguir o esperar, metas, capítulos, títulos limpios. Las usan la app y el servidor | `test/logic.test.mjs` |
| `public/js/vistas.js` | Las pantallas: reciben el estado y devuelven HTML | mirarlas |
| `public/js/app.js` | Estado, rutas (`#/l/<id>`, `#/meta/<id>`…), botones (`data-act`) y formularios (`data-form`) | mirarlas |
| `public/sw.js` | Abrir sin conexión y traer la versión nueva | sin prueba |
| `worker/index.js` | Ingreso, lecturas, tablas y cron | `test/servidor.test.mjs` |
| `worker/amazon.js` | Lo único que habla con Amazon | `test/servidor.test.mjs`, en parte |
| `worker/cripto.js` | Cifrado, códigos y huellas | `test/servidor.test.mjs` |
| `test/apoyo.mjs` | El Amazon y la base simulados | |
| `scripts/armar.mjs` | Arma `dist/`, que es generado: no se edita ni se sube | se corre con `npm test` |

## Lo que no se rompe

1. **Cada acción sobre una lectura pasa por `esMiembro`.** Nadie ve lecturas ajenas ni la biblioteca de otro. Quien administra ve cuántas lecturas tiene cada uno, no cuáles.
2. **La llave de Amazon va siempre cifrada y no sale del servidor.** No se registran ni se muestran códigos, direcciones de Amazon ni llaves. Por eso los registros del Worker están apagados.
3. **A Amazon solo se le lee.** Nunca se escribe la posición, y los pedidos por llamada tienen tope: Cloudflare corta cerca de 50.
4. **Los datos guardados se siguen leyendo.** Una columna nueva se agrega en `preparar` y puede estar vacía. Un celu puede tener abierta la versión anterior.
5. **Todo texto de personas o libros pasa por `esc()`.**
6. **Una regla va en `logic.js`, con su prueba,** y una sola vez.
7. **Sin dependencias.** Sumar una es decisión de Nacho.
8. **La app es simple, con poco texto, en español rioplatense.** Nacho lo pidió así.

El repo es privado. No subas datos de personas: ni nombres de quienes la usan, ni sus libros, ni nada de la base. Para probar alcanzan los datos inventados.
