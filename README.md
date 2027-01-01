# Bookclub

Por dónde va cada uno en el libro que leen juntos en Kindle, y si conviene seguir o esperar. Es de Nacho, para amigos y cercanos. Nació como la pestaña Lectura de `habit`.

## Cómo funciona

- **Lecturas:** cada una es un libro con su grupo. Una persona puede tener varias. Cada uno ve solo las lecturas en las que está.
- **Título y autor:** se guarda el nombre con el que llegó el libro al Kindle y se muestra limpio (`cleanBook` en `logic.js`). Quien creó la lectura lo puede corregir.
- **Elegir un libro:** primero los que leyó último. Ese dato se pregunta libro por libro, de a 36 desde los más nuevos; Ver más pide los siguientes. El buscador mira toda la biblioteca, hasta 1000.
- **El avance** es la posición que sincroniza el Kindle, dividida por el largo del texto. El capítulo, el autor y la portada salen del mismo archivo en Amazon.
- **Seguir o esperar:** se espera al más atrasado que no esté en pausa. Hasta 5 puntos de ventaja se puede seguir. Terminado es 98% o más. Las reglas están en `public/js/logic.js`.
- **Metas:** cualquiera de la lectura elige hasta qué capítulo leen, una por vez. El porcentaje es donde termina el capítulo. Con meta no corre el margen de 5 puntos: se sigue hasta ahí y se espera al resto. En la copia de cada uno se busca el mismo capítulo; si no aparece, vale el porcentaje. Si el libro no trae índice, se elige un porcentaje. Los títulos que uno todavía no leyó no se muestran en la lista, salvo que los pida.
- **Se actualiza solo:** un cron por hora toma los avances de más de 8 horas, de a pocos. Actualizar consulta en el momento, con un límite de 2 minutos.
- **Ingreso,** igual que en Dividimos: quien administra agrega a la persona en **Usuarios** y le manda su link personal, de un solo uso y por 14 días. Se puede reenviar: el anterior deja de servir. Si la persona ya entró, es un link de recuperación y ella lo ve en Mi cuenta. También se invita desde una lectura, con un link de una semana. Para otro celu, un código de una vez.

## La conexión con Amazon

No es una API oficial: puede dejar de andar. Bookclub se registra como un Kindle más, con un código en amazon.com/code, o copiando una dirección si eso falla. Se guarda solo la llave de ese dispositivo, cifrada con el secreto `CLAVE`. Permite ver libros, notas y posición. Si Amazon manda además tokens de la cuenta, se descartan. Al desconectar, hay que quitar el dispositivo a mano desde Amazon. Todo lo que habla con Amazon está en `worker/amazon.js` y solo lee.

## Publicar

1. Cloudflare, **Workers y Pages**, crear una aplicación desde este repo, con `npx wrangler deploy` y sin comando de compilación. La base es `bookclub-db`: en otra cuenta hay que crearla y cambiar su id en `wrangler.jsonc`.
2. En el Worker, **Variables y secretos**, agregar el secreto `CLAVE`, de 20 caracteres o más. Crea la cuenta de quien administra y cifra las conexiones. Si cambia, todos tienen que volver a conectar su Kindle.
3. Abrir la app, **Administro Bookclub**, y entrar con esa clave.

Cada push a `main` publica.
