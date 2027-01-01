# Bookclub

Por dónde va cada uno en el libro que leen juntos en Kindle, y si conviene seguir o esperar. Es de Nacho, para amigos y cercanos. Está en uso en https://bookclub.isagues.ar.

- [AGENTS.md](AGENTS.md): por dónde empezar a tocar el código, y qué no se rompe.
- [docs/decisiones.md](docs/decisiones.md): qué se decidió, por qué y qué quedó abierto.

## Qué hace

**Lecturas.** Cada una es un libro con su grupo. Una persona puede tener varias, y ve solo aquellas en las que está.

- **El avance** es la posición que sincroniza el Kindle, dividida por el largo del texto. Terminado es 98% o más, porque al final suelen quedar notas.
- **Seguir o esperar:** se espera al más atrasado que no esté en pausa. Hasta 5 puntos de ventaja se puede seguir.
- **Metas:** cualquiera de la lectura elige hasta qué capítulo leen, una por vez, o la saca.
  - El porcentaje es donde termina el capítulo. Con meta no corren los 5 puntos: se sigue hasta ahí y se espera al resto.
  - En la copia de cada uno se busca el mismo capítulo, por número o título. Si no aparece, vale el porcentaje.
  - Si el libro no trae índice, se elige un porcentaje.
  - En la lista, los títulos de lo que todavía no se leyó no se muestran, salvo que se pidan.
- **Se actualiza solo** cada 8 horas. Actualizar consulta en el momento, con un límite de 2 minutos.

**Elegir un libro.** Primero los que se leyeron último. Ese dato se pregunta libro por libro, de a 36; Ver más pide los siguientes. El buscador mira toda la biblioteca, hasta 1000. Los diccionarios aparecen solo si se los busca.

**Título y autor.** Se guarda el nombre con el que llegó el libro al Kindle y se muestra limpio. Quien creó la lectura lo puede corregir.

**Entrar.** No hay contraseñas:

| Para | Cómo | Dura |
|---|---|---|
| Alguien nuevo | Quien administra lo agrega en **Usuarios** y le manda su link personal. Reenviarlo anula el anterior | 14 días, un uso |
| Sumar a una lectura | **Invitar**, desde la lectura. Solo quien administra invita a gente sin cuenta | 7 días |
| Otro celu | Un código, en **Mi cuenta** | 15 minutos, un uso |
| Recuperar una cuenta | Quien administra manda un link nuevo. La persona ve en Mi cuenta que se creó | 14 días, un uso |
| Quien administra | **Administro Bookclub**, con la `CLAVE` de Cloudflare | |

## La conexión con Amazon

No es una API oficial: puede dejar de andar. Bookclub se registra como un Kindle más en la cuenta de cada uno, de dos formas:

1. **Con un código** en amazon.com/code. Si el celu cierra la app mientras la persona está en Amazon, al volver sigue.
2. **Copiando una dirección,** en "No me funciona" o "Conectar de otra forma". Es la que usar si el código falla.

Se guarda solo la llave de ese dispositivo, cifrada con `CLAVE`. Permite ver libros, notas y posición. Si Amazon manda además tokens de la cuenta, se descartan. Solo se lee: nunca se escribe la posición.

Al desconectar hay que quitar el dispositivo a mano desde Amazon. Figura como **Bookclub**, o como **Lectura compartida** en las dos conexiones que vinieron de `habit`. Quitarlo corta la conexión.

## Si algo falla

| Se ve | Qué es |
|---|---|
| "no se pudo actualizar" al lado de alguien | Amazon rechazó o no contestó. Queda lo último que se supo. Si sigue, que esa persona desconecte y conecte de nuevo |
| "Sin avance sincronizado" | El Kindle no mandó la posición: abrir el libro y sincronizar por wifi |
| Una fecha de lectura rara | Opciones, **Copiar diagnóstico**: lleva las fechas que mandó Amazon, sin el título |
| "Cambió la clave de Cloudflare" | Cambió `CLAVE`: todos tienen que conectar de nuevo |
| "El servidor no está respondiendo bien" | Mirar en Cloudflare si falló la última publicación |

## Publicar

Cada push a `main` publica sola en el Worker `bookclub`, con la base D1 `bookclub-db`. Las tablas y columnas nuevas se crean solas.

Para armarla de nuevo en otra cuenta:

1. Crear la base y poner su id en `wrangler.jsonc`.
2. En Cloudflare, **Workers y Pages**, crear una aplicación desde el repo, con `npx wrangler deploy` y sin comando de compilación.
3. En el Worker, **Variables y secretos**, agregar el secreto `CLAVE`, de 20 caracteres o más. Crea la cuenta de quien administra y cifra las conexiones.
4. Abrir la app, **Administro Bookclub**, y entrar con esa clave.

La tipografía es Archivo (licencia OFL, en `public/fonts/OFL.txt`).
