---
name: Barbería Bahareque
description: La silla verde. Una barbería de Neiva donde nadie te afana.
colors:
  verde: "#17362a"
  hondo: "#0f261d"
  esmalte: "#f5f6f1"
  teja: "#a3431f"
  mostaza: "#e0b04a"
  texto-secundario: "#48655a"
  esmalte-tenue: "#c3d2c8"
  puntos: "#6d9682"
  borde: "#8ba596"
typography:
  seccion:
    fontFamily: "'Young Serif', Georgia, serif"
    fontSize: "clamp(2.25rem, 1.35rem + 3.7vw, 4.75rem)"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.015em"
  letrero:
    fontFamily: "'Young Serif', Georgia, serif"
    fontSize: "clamp(1.875rem, 1.35rem + 1.8vw, 3.125rem)"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  texto:
    fontFamily: "'Figtree Variable', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  sm: "0.25rem"
  lg: "1rem"
  letrero: "1.1875rem"
  boton: "999px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
  "7": "3rem"
  "8": "4rem"
components:
  boton-turno:
    backgroundColor: "{colors.verde}"
    textColor: "{colors.esmalte}"
    rounded: "{rounded.boton}"
    padding: "0.75rem 1.75rem"
    height: "3.5rem"
  boton-turno-hover:
    backgroundColor: "{colors.teja}"
  letrero:
    backgroundColor: "{colors.esmalte}"
    textColor: "{colors.verde}"
    rounded: "{rounded.letrero}"
    padding: "0.5625rem"
  letrero-placa:
    backgroundColor: "{colors.verde}"
    textColor: "{colors.esmalte}"
  aviso-foto:
    backgroundColor: "{colors.verde}"
    textColor: "{colors.esmalte}"
    padding: "0.375rem 1rem"
---

# Design System: Barbería Bahareque

## Overview

**La silla verde.** Todo sale de una silla de barbero antigua: el verde de su cuero, el blanco
de su esmalte y el piso de baldosa donde está puesta. El sitio vende el rato, no la velocidad:
fotos grandes y cálidas, pocas palabras y mucho aire.

No es la barbería negra con dorado, ni el poste de colores, ni la ficha blanca de las
plataformas de reservas.

La fuente de los valores es `src/styles/tokens.css`. Si este archivo y los tokens no coinciden,
mandan los tokens.

## Colors

- **Verde** (`verde`): fondo de las secciones oscuras, títulos y texto sobre claro, y botones.
- **Esmalte** (`esmalte`): fondo claro, letreros y texto sobre verde.
- **Hondo** (`hondo`): el pie y el texto sobre el muro, donde el verde no alcanza el contraste.
- **Teja** (`teja`): el botón al pasar el cursor, y el subrayado y las flechas de "Arma tu turno".
- **Mostaza** (`mostaza`): solo el foco y el cursor sobre fondo verde. Nunca como adorno.
- **Tenues** (`esmalte-tenue`, `texto-secundario`, `puntos`, `borde`): textos de apoyo y líneas.

Las secciones alternan verde y claro. Un fondo oscuro cambia `--color-foco` a mostaza.

## Typography

- **Young Serif** en títulos, precios, la frase de "Arma tu turno" y la dirección de la placa.
  Un solo peso.
- **Figtree** en todo lo demás.
- Las cifras van siempre con `lining-nums`: las de Young Serif son bajas por defecto y el cero
  se confunde con una o.
- Los títulos y los párrafos cortos usan `text-wrap: balance`. "de Neiva" no se separa.

## Layout

- Margen lateral común: `--lado`, con un ancho máximo de 108rem.
- Un solo corte principal, en 48rem. La portada cambia a la foto horizontal solo si además la
  pantalla está acostada.
- En el celular, la foto va arriba y el letrero se monta sobre ella. En pantallas anchas, el
  letrero va a la izquierda y la foto llena la sección.
- En celulares de menos de 43.75rem de alto el letrero de la portada se aprieta, para que la
  silla se vea.
- Orden: portada, precios, arma tu turno, horario, dónde estamos, pie.

## Elevation & Depth

La profundidad es física, no decorativa: solo el letrero tiene sombra, porque es una lámina
colgada delante de la foto. Lleva brillo arriba, sombra interior abajo y una sombra larga. Las
tarjetas planas y las sombras suaves repartidas por la página no existen aquí.

## Shapes

- Letrero: lámina redondeada con un filo de 3px por dentro.
- Placa: el mismo letrero en verde, con un tornillo en cada esquina.
- Botones: cápsula completa.
- Avisos de las fotos: pestaña pegada a una esquina, redondeada solo hacia adentro.

## Components

- **`Letrero`**: es el rasgo propio. Va sobre fotos y no pasa de tres en la página.
- **`Boton` y `BotonTurno`**: una sola forma de botón. El de turno abre WhatsApp con el mensaje
  escrito. En el celular ocupa todo el ancho.
- **Fila de precio**: nombre, línea de puntos, precio y "Pedir" subrayado. Toda la fila se toca.
- **`ArmaTuTurno`**: la frase se completa con listas nativas subrayadas en teja. El subrayado se
  redibuja al cambiar.
- **Aviso de foto** (`.aviso-foto`): toda imagen generada o de banco lleva el suyo, con fondo
  propio.
- **Foco**: contorno de 3px separado 3px, verde sobre claro y mostaza sobre verde.
- **Movimiento**: la foto de la portada se acerca una vez; las líneas de los precios se dibujan
  al bajar. Todo se apaga con `prefers-reduced-motion`.

## Do's and Don'ts

- **Sí:** fotografía cálida, con luz lateral y piso de baldosa.
- **Sí:** decir que una imagen es ilustrativa o de banco, sobre la imagen misma.
- **Sí:** que cada sección tenga un camino a WhatsApp.
- **No:** ilustración plana, íconos de tijeras o bigotes, negro con dorado.
- **No:** texto directo sobre una foto sin letrero, velo o fondo propio.
- **No:** prometer tiempos, falta de fila o un turno confirmado antes de que responda la
  barbería.
- **No:** reseñas, cifras o caras que parezcan ser del negocio.
