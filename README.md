# barberia-bahareque

Sitio estático en [Astro](https://astro.build) de Barbería Bahareque, una barbería **ficticia** de Neiva. La acción principal es apartar turno por WhatsApp; no tiene formulario. Es un sitio de muestra de Pharos Dev: nunca se indexa en buscadores, aunque se compile sin `SITIO_DEMO`.

## Requisitos

- Node 24 o superior.
- npm.

Instala las dependencias con `npm install`.

## Datos del negocio

El nombre, el WhatsApp, la dirección, el horario y los servicios con sus precios están solo en `src/lib/negocio.ts`. Ahí mismo, `SITIO_DE_MUESTRA` en `true` hace que todas las páginas lleven `noindex, nofollow`, que `robots.txt` no anuncie el sitemap y que el pie muestre el aviso de negocio ficticio, con cualquier valor de `SITIO_DEMO`.

## Variables de entorno

| Variable | Uso | Valor por defecto |
| --- | --- | --- |
| `SITIO_URL` | Variable obligatoria para compilar el sitio final: si falta o está vacía, `astro build` falla con un error. La demo (`SITIO_DEMO=1`) y las pruebas (`SITIO_PRUEBAS=1`) no la necesitan. Origen público del sitio (solo esquema y dominio); se usa en `canonical`, `og:url`, `og:image` y el sitemap. Debe ser un origen `http` o `https` sin ruta, sin `?` ni `#`; se acepta una sola barra final. Ejemplos válidos: `https://cliente.com` y `https://cliente.com/`. Ejemplos inválidos: `https://cliente.com/inicio`, `https://cliente.com?x=1`, `https://cliente.com/#arriba` y `ftp://cliente.com`. | `https://ejemplo.com`: sin aviso al compilar la demo o las pruebas; con aviso en `astro dev`, `astro check` y `astro preview` |
| `SITIO_DEMO` | Si vale exactamente `1`, el build no exige `SITIO_URL` y no puede ser el final (`npm run build:final`). No cambia la indexación: por ser un sitio de muestra, todas las páginas llevan siempre `noindex, nofollow` y `robots.txt` permite el rastreo para que el buscador lea el `noindex`. Si el valor no es vacío, `0` ni `1`, el build advierte y lo ignora. | Desactivado |
| `SITIO_PRUEBAS` | Solo para pruebas: si vale exactamente `1`, inyecta la ruta `/prueba-jsonld` y compila en `dist-pruebas/` en vez de `dist/`. Nunca lo definas en producción; sin esa variable el build no incluye esa página. | Desactivado |
| `SITIO_PRUEBA_SEO` | Solo para pruebas: si vale exactamente `1` junto con `SITIO_PRUEBAS=1`, inyecta la página `/prueba-seo`, que rompe las reglas de SEO a propósito para comprobar que el build se detiene. Sin esa variable la página no existe. | Desactivado |

## Conectar la demo a Cloudflare Pages

En Cloudflare Pages crea el proyecto conectado a este repositorio con estos ajustes:

- Comando de build: `npm run build`
- Carpeta de salida: `dist`
- Variable de entorno: `NODE_VERSION=24`
- Variable de entorno: `SITIO_DEMO=1`
- Variable de entorno: `SITIO_URL` con el origen de la demo en Cloudflare Pages (por ejemplo, `https://barberia.pages.dev`, sin ruta)

En Cloudflare Pages las variables de entorno se definen aparte para *Production* y para *Preview*: configura `SITIO_URL` y `SITIO_DEMO` en cada entorno según corresponda (por ejemplo, el dominio final en *Production* y la URL de la demo con `SITIO_DEMO=1` en *Preview*). Revisa las dos secciones antes de desplegar.

No definas `SITIO_PRUEBAS` en Cloudflare Pages: es solo para la suite de pruebas y nunca debe estar en producción.

La demo se publica sin indexación en buscadores, como cualquier otro build de este sitio. El `noindex` solo cubre las páginas HTML (no los PDF ni las imágenes de `public/`). Los encabezados de seguridad los toma Cloudflare Pages desde `public/_headers`, que se copia a `dist/_headers`.

## Permitir un mapa o un video embebido

La política `Content-Security-Policy` no permite iframes de terceros por defecto. Para incrustar un mapa o un video:

1. Agrega el dominio del proveedor a la directiva `frame-src` en `public/_headers` (por ejemplo, `frame-src https://www.google.com https://www.youtube.com;`).
2. Agrega el mismo cambio con los mismos valores en `public/.htaccess`, dentro del `Header always set Content-Security-Policy`.
3. Actualiza el valor esperado de `Content-Security-Policy` en la prueba 11 de `tests/plantilla.spec.ts` para que la prueba de encabezados siga reflejando el valor real.

La directiva `form-action 'self'` bloquea los formularios que envían a otro dominio. Para permitirlo, agrega el dominio del proveedor a `form-action` en `public/_headers` y `public/.htaccess` y actualiza la prueba 11, igual que con `frame-src`.

## Publicar el sitio final en Apache o LiteSpeed

1. Corre `npm run build:final` con `SITIO_URL` definida: el comando detiene la publicación si queda una marca o un borrador y regenera `servidor/privado/vigentes.json`.
2. Sube el contenido de `dist/` al hosting compartido (por ejemplo, HostGator). `dist/` ya incluye `.htaccess` con los encabezados de seguridad, la redirección a HTTPS y la página 404. Es un archivo oculto: si subes con el Administrador de archivos de cPanel, activa «Mostrar archivos ocultos» y confirma que quedó en `public_html`.
3. Define `SITIO_URL` con el origen del dominio final al momento de compilar (por ejemplo, `https://cliente.com`, sin ruta). No definas `SITIO_DEMO=1`, que detiene el build final, ni `SITIO_PRUEBAS`. El sitio publicado sigue sin indexarse.
4. Borra la demo de Cloudflare Pages (o quita su despliegue) cuando el sitio final esté publicado.

## Reglas de SEO

Al terminar `npm run build`, una integración de Astro revisa el HTML solo de las páginas que genera Astro (toma la lista de páginas del build), no de los archivos `.html` copiados desde `public/`, como la verificación de Google Search Console. Salta la `404` y `/prueba-jsonld`. Además salta las páginas de redirección (`<meta http-equiv="refresh">`). El `noindex` del sitio de muestra no evita la revisión: se revisan las páginas del sitemap y también las versiones fechadas de los documentos legales, que no van en el sitemap. Si alguna regla falla, el build imprime cada problema con la ruta de la página y la regla, y termina con un error. Si todo pasa, imprime `Revisión SEO: <n> páginas sin problemas`.

Las reglas son:

- **R1:** exactamente un `h1` por página.
- **R2:** el primer encabezado es el `h1` y la jerarquía no baja más de un nivel a la vez (saltar de `h1` a `h3` es un error; subir de nivel está bien).
- **R3 (solo la página de inicio, `/`):** el `h1` tiene 10 palabras o menos, contiene el servicio principal o una de sus variantes y contiene la ciudad si el negocio es local.
- **R4 (solo la página de inicio):** el `<title>` contiene el servicio principal o una variante y la ciudad si el negocio es local.
- **R5:** el `<title>` existe, no está vacío, mide 60 caracteres o menos y no se repite entre páginas revisadas.
- **R6:** la `<meta name="description">` existe y mide entre 120 y 160 caracteres.
- **R7:** toda `<img>` tiene el atributo `alt` (puede quedar vacío en una imagen decorativa).

El servicio, sus variantes y la ciudad se configuran en `src/lib/configuracion-seo.ts`, en los campos `servicio`, `variantes` y `ciudad`.

Cuando el build falla por SEO, lee las líneas que nombran cada página y su regla, corrige el texto o la etiqueta correspondiente en la página y vuelve a correr `npm run build`. La regla de redacción del `h1` es: dice el servicio principal (y la ciudad, si el negocio es local) en 10 palabras o menos, sin metáforas. Las frases de marca van debajo, como texto y no como título.

La revisión garantiza que la estructura de las páginas cumpla estas reglas; no garantiza un puesto en Google.

## Documentos legales

Las páginas legales salen de `src/content/legal/`. Se completan así:

- El nombre comercial en `negocio.nombre`, dentro de `src/lib/negocio.ts`. Se usa en el `<title>` de las páginas legales, en la barra superior, en el pie y en el aviso de copyright.
- Los textos de los documentos, reemplazando las marcas `[[PENDIENTE: …]]` y `[[EJEMPLO: …]]` de cada `v1.md`. El detalle de qué significa cada marca y cómo se versionan los documentos está en `src/content/legal/README.md`.

La demo (`SITIO_DEMO=1`) muestra las marcas resaltadas para revisarlas. `npm run build:final` no deja publicar ninguna marca ni ningún documento en borrador: si quedan, el build se detiene y nombra el archivo.

Si el negocio no vende ni cobra a distancia, borra la carpeta `src/content/legal/reembolso/` completa y la sección "Retracto y reembolso" de `src/content/legal/terminos/v1.md`. Sin esa carpeta, el sitio no publica la página de reembolso, el pie no la enlaza, el sitemap no la lista y `vigentes.json` no la incluye. Si otro documento publicado sigue enlazando `/legal/reembolso`, el build se detiene y nombra el archivo.

## Servidor

`servidor/` trae el servidor PHP y MySQL de la plantilla, con sus pruebas. Este sitio no lo usa: no subas `servidor/` ni `vigentes.json` al hosting. `npm run vigentes` y `npm run build:final` leen `src/lib/formulario.json`, así que ese archivo se queda. Su documentación está en [servidor/README.md](servidor/README.md).

## Comandos

```bash
npm run dev           # servidor de desarrollo
npm run build         # compila el sitio estático en dist/
npm run build:final   # compila el sitio final con el freno de documentos legales y regenera vigentes.json
npm run vigentes      # regenera servidor/privado/vigentes.json sin compilar
npm run preview       # sirve dist/ localmente
npm run check         # revisa tipos y errores de Astro
npm test              # ejecuta las pruebas de Playwright
npm run test:servidor # corre las pruebas PHPUnit del servidor en Docker
```

`npm test` compila en `dist-pruebas/`, que está en `.gitignore` y nunca se sube al hosting.

La suite completa (tipos, página y servidor) corre en GitHub Actions en cada push de un PR y en `main`: `.github/workflows/ci.yml`. En tu computador basta con las pruebas de lo que cambiaste, por ejemplo `npm test -- tests/seo.spec.ts`; el PR se fusiona cuando la suite de su último commit pasa.
