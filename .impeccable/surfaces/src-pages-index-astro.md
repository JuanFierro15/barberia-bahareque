---
version: 1
slug: "src-pages-index-astro"
primary_target: "src/pages/index.astro"
related_targets: ["src/components/portada/Portada.astro", "src/components/base/Letrero.astro"]
---

# Página de Barbería Bahareque

**Alcance:** la página única del sitio (`/`), modo Persuade, construida en código.
**Quién y qué hace:** quien quiere cortarse el pelo en Neiva, casi siempre en el celular:
mira el precio y pide el turno por WhatsApp. También la mira el dueño de otra barbería que
piensa en contratar un sitio: tiene que verse cara y servir.
**Prueba:** los precios, el horario y el mecanismo del turno. No hay reseñas ni cifras, y
ninguna foto muestra el local, el equipo ni sus cortes.

## Direction contract

THESIS: una silla de barbero antigua, verde y blanca, en un sitio donde nadie te afana. Vende
el rato, no la velocidad. Rechaza la barbería negra con dorado, el poste de colores y la
ficha blanca de las plataformas de reservas.

OWN-WORLD: el esmalte y el cuero de la silla. Verde botella (#17362A) de fondo, blanco
esmalte (#F5F6F1), piso de baldosa en las fotos, mostaza (#E0B04A) solo para el foco y al
pasar el cursor, teja (#A3431F) al pasar por el botón. Young Serif en títulos y precios;
Figtree en el texto. Fotografía cálida, de luz lateral. El rasgo propio es el letrero de
lámina esmaltada con filo verde: va sobre fotos y no pasa de tres en la página.

STORY: se imagina sentado; ve cuánto cuesta; arma su mensaje; sabe cuándo abren y dónde es.

FIRST VIEWPORT: la foto de la silla llena la pantalla. A la izquierda, el letrero con el
titular en tres renglones, una frase y el botón verde. Abajo, una franja verde con el aviso
de sitio de muestra. En el celular, la silla arriba y el letrero abajo, con margen a los
lados, y el aviso entero sin bajar desde 360x640.

FORM: La silla verde, tercera de la segunda ronda; elegida el 23-12-2026.
Interacción propia: "Arma tu turno", una frase enorme que se completa con servicio, día y
jornada, y deja el mensaje de WhatsApp escrito.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Restricciones

- Nada promete tiempos ni ausencia de fila. El turno queda apartado cuando la barbería
  confirma.
- Todo aviso sobre una foto va con fondo propio: sobre la baldosa se pierde.
- Movimiento: la foto de la portada se acerca una vez; lo demás es discreto y se apaga con
  `prefers-reduced-motion`.
- Contraste AA en todo texto y en el foco.
- Las imágenes del local son generadas e inventadas: cada una se rotula como ilustrativa.
