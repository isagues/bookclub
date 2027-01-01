# Guía para agentes

Bookclub es una app de Nacho para leer libros de a varios. Qué hace y cómo se publica está en [README.md](README.md). Cada push a `main` publica: trabajá en una rama y llevala a `main` probada.

- `npm test`: reglas y servidor, con un Amazon simulado (`test/apoyo.mjs`). Hace falta Node 22.5 o más nuevo. Sin dependencias.
- `public/js/logic.js`: reglas, las usan la app y el servidor. `vistas.js`: pantallas, devuelven HTML. `app.js`: rutas y acciones.
- `worker/index.js`: ingreso, lecturas y cron. `amazon.js`: lo único que habla con Amazon. `cripto.js`: cifrado, códigos y sesiones.
- `dist/` es generado por `scripts/armar.mjs`.

## Lo que no se rompe

1. Cada acción sobre una lectura pasa por `esMiembro`. Nadie ve lecturas ajenas ni la biblioteca de otro.
2. La llave de Amazon va siempre cifrada y no sale del servidor. No se registran códigos, direcciones de Amazon ni llaves.
3. A Amazon solo se le lee: nunca se escribe la posición. Los pedidos por llamada tienen tope.
4. Todo texto de personas o libros pasa por `esc()`.
5. La app es simple, con poco texto, en español rioplatense. Nacho lo pidió así.

El repo es privado. No subas datos de personas.
