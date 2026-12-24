import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { borrarCopia, copiarArchivos, enlazarNodeModules } from '../scripts/probar-cliente.mjs';

const PANTALLAS: Array<[number, number]> = [
  [320, 568],
  [360, 640],
  [390, 844],
  [767, 900],
  [768, 1024],
  [768, 1366],
  [844, 390],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
];
// Separación de texto que WCAG 1.4.12 pide aguantar.
const ESPACIADO =
  '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; } p { margin-block-end: 2em !important; }';

const HONDO = [15, 38, 29];

interface Caja {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

async function abrir(page: Page, ancho: number, alto: number, ruta = '/') {
  await page.setViewportSize({ width: ancho, height: alto });
  await page.goto(ruta);
  await cargarFotos(page);
}

/** Pide ya las fotos diferidas y espera las fuentes. */
async function cargarFotos(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) => {
        img.loading = 'eager';
        return img.decode();
      }),
    );
  });
}

function luminancia(rgb: ArrayLike<number>): number {
  const [r, g, b] = [rgb[0], rgb[1], rgb[2]].map((valor) => {
    const canal = valor / 255;
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

/** El contraste más bajo de un color contra los píxeles que hay detrás del elemento. */
async function peorContraste(elemento: Locator, color: number[]): Promise<number> {
  await elemento.evaluate((nodo: HTMLElement) => (nodo.style.color = 'transparent'));
  await elemento.evaluate((nodo: HTMLElement) => (nodo.style.textDecorationColor = 'transparent'));
  const { data, info } = await sharp(await elemento.screenshot())
    .raw()
    .toBuffer({ resolveWithObject: true });
  let peor = Infinity;
  for (let i = 0; i < data.length; i += info.channels) {
    peor = Math.min(peor, contraste(color, data.subarray(i, i + 3)));
  }
  return peor;
}

/** El contraste más bajo entre el aro de foco, por fuera del enlace, y lo que tapa. */
async function contrasteDelAro(page: Page, enlace: Locator): Promise<number> {
  await enlace.scrollIntoViewIfNeeded();
  const caja = (await enlace.boundingBox())!;
  const clip = {
    x: Math.floor(caja.x) - 8,
    y: Math.floor(caja.y) - 8,
    width: Math.ceil(caja.width) + 17,
    height: Math.ceil(caja.height) + 17,
  };
  const foto = async () =>
    sharp(await page.screenshot({ clip })).raw().toBuffer({ resolveWithObject: true });
  const sinFoco = await foto();
  await enlace.evaluate((nodo: HTMLElement) => nodo.focus({ preventScroll: true }));
  const conFoco = await foto();
  const aro = (await enlace.evaluate((nodo) => getComputedStyle(nodo).outlineColor))
    .match(/\d+/g)!
    .map(Number);

  const { width, channels } = conFoco.info;
  let peor = Infinity;
  let cuantos = 0;
  for (let i = 0; i < conFoco.data.length; i += channels) {
    const x = clip.x + ((i / channels) % width);
    const y = clip.y + Math.floor(i / channels / width);
    const dentro =
      x >= caja.x - 1 && x <= caja.x + caja.width && y >= caja.y - 1 && y <= caja.y + caja.height;
    const pinta = conFoco.data.subarray(i, i + 3);
    if (dentro || !aro.every((canal, k) => Math.abs(canal - pinta[k]) <= 2)) continue;
    cuantos++;
    peor = Math.min(peor, contraste(pinta, sinFoco.data.subarray(i, i + 3)));
  }
  // Arriba y abajo, cada lado del aro deja al menos dos filas de color pleno.
  expect(cuantos).toBeGreaterThan(caja.width * 3);
  return peor;
}

function seTocan(a: Caja, b: Caja): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

async function cajas(page: Page, selectores: Record<string, string>): Promise<Record<string, Caja>> {
  return page.evaluate((lista) => {
    const salida: Record<string, Caja> = {};
    for (const [nombre, selector] of Object.entries(lista)) {
      const { left, top, right, bottom } = document.querySelector(selector)!.getBoundingClientRect();
      salida[nombre] = { left, top: top + scrollY, right, bottom: bottom + scrollY };
    }
    return salida;
  }, selectores);
}

/** Textos que se salen de la pantalla, se cortan o se montan sobre otro. */
function textosConProblemas(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const visibles = [...document.querySelectorAll<HTMLElement>('body *')].filter(
      (nodo) =>
        !nodo.closest('.solo-lectores, picture, script, style') &&
        nodo.getClientRects().length > 0 &&
        [...nodo.childNodes].some((hijo) => hijo.nodeType === 3 && hijo.textContent!.trim()),
    );
    const textos = visibles.map((nodo) => {
      const rango = document.createRange();
      rango.selectNodeContents(nodo);
      return { nodo, nombre: nodo.textContent!.trim(), caja: rango.getBoundingClientRect() };
    });
    const problemas: string[] = [];
    if (textos.length < 20 && document.querySelector('.portada')) problemas.push('faltan textos');
    for (const [i, { nodo, nombre, caja }] of textos.entries()) {
      if (caja.left < -0.5 || caja.right > window.innerWidth + 0.5) problemas.push(`fuera: ${nombre}`);
      for (let padre: HTMLElement | null = nodo; padre; padre = padre.parentElement) {
        const corta = getComputedStyle(padre).overflowX !== 'visible';
        const limite = padre.getBoundingClientRect();
        const sale =
          caja.left < limite.left - 1 ||
          caja.top < limite.top - 1 ||
          caja.right > limite.right + 1 ||
          caja.bottom > limite.bottom + 1;
        if (corta && sale) {
          problemas.push(`cortado: ${nombre}`);
        }
      }
      for (const otro of textos.slice(i + 1)) {
        if (nodo.contains(otro.nodo) || otro.nodo.contains(nodo)) continue;
        // Las cajas de letras grandes con interlineado justo se rozan sin montarse.
        const ancho = Math.min(caja.right, otro.caja.right) - Math.max(caja.left, otro.caja.left);
        const alto = Math.min(caja.bottom, otro.caja.bottom) - Math.max(caja.top, otro.caja.top);
        if (ancho > 1 && alto > 4) problemas.push(`montados: ${nombre} | ${otro.nombre}`);
      }
    }
    for (const marco of document.querySelectorAll('.letrero, .letrero__filo, .turno')) {
      if (marco.scrollWidth > marco.clientWidth + 1) problemas.push(`desborda ${marco.className}`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth) problemas.push('desborde');
    return problemas;
  });
}

test.describe('sin animación', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('S1. La página trae portada, precios, arma tu turno, horario y dónde estamos, en orden y con sus textos', async ({
    page,
  }) => {
    await abrir(page, 1440, 900);
    expect(
      await page.locator('main > section').evaluateAll((nodos) => nodos.map((n) => n.id || n.className)),
    ).toEqual([expect.stringMatching(/^portada/), 'precios', 'arma-tu-turno', 'horario', 'donde-estamos']);

    const precios = page.getByRole('region', { name: 'Precios a la vista', exact: true });
    await expect(precios.locator('h2 + p')).toHaveText(
      'Toca un servicio y se abre WhatsApp con el mensaje listo.',
    );
    await expect(precios.locator('figcaption')).toHaveText('Imagen ilustrativa, no es el local');

    const horario = page.getByRole('region', { name: 'Aparta tu rato de la semana', exact: true });
    await expect(horario.locator('.aviso-foto')).toHaveText(
      'Foto de banco: no es del equipo ni un corte hecho aquí',
    );

    const ubicacion = page.getByRole('region', { name: 'Estamos en Neiva', exact: true });
    await expect(ubicacion.locator('address > *')).toHaveText([
      'Calle 00 # 00-00',
      'barrio de ejemplo',
      'Neiva, Huila',
    ]);
    await expect(ubicacion.locator('address')).toHaveCSS('font-style', 'normal');
    await expect(ubicacion.locator('.ubicacion__texto p')).toHaveText([
      'Somos tres barberos y atendemos en el local, no a domicilio.',
      'Bahareque es la pared de caña y barro de las casas viejas de la región.',
      'WhatsApp 300 000 0000',
    ]);
    await expect(ubicacion.locator('.aviso-foto')).toHaveText('Imagen ilustrativa, no es el local');
    await expect(page.locator('footer .pie__marca')).toHaveText('Bahareque');
  });

  test('S2. Los cinco servicios salen en orden y cada fila abre WhatsApp con su mensaje', async ({
    page,
  }) => {
    await abrir(page, 390, 844);
    const filas = page.locator('#precios li a');
    await expect(filas).toHaveCount(5);
    const esperados = [
      ['Corte', '40 minutos', '$20.000', 'Hola, quiero pedir un turno para corte.'],
      ['Corte y barba', '60 minutos', '$32.000', 'Hola, quiero pedir un turno para corte y barba.'],
      ['Barba', '25 minutos', '$15.000', 'Hola, quiero pedir un turno para barba.'],
      [
        'Corte de niño',
        '40 minutos, hasta 10 años',
        '$18.000',
        'Hola, quiero pedir un turno para corte de niño.',
      ],
      ['Cejas', '10 minutos', '$8.000', 'Hola, quiero pedir un turno para cejas.'],
    ];
    for (const [i, [nombre, minutos, precio, mensaje]] of esperados.entries()) {
      const fila = filas.nth(i);
      await expect(fila.locator('.precio__nombre')).toHaveText(nombre);
      await expect(fila.locator('.precio__minutos')).toHaveText(minutos);
      await expect(fila.locator('.precio__valor')).toHaveText(precio);
      await expect(fila).toHaveAccessibleName(
        `${nombre} ${minutos} ${precio} , pedir turno por WhatsApp`,
      );
      await expect(fila.locator('.precio__puntos')).toHaveAttribute('aria-hidden', 'true');
      await expect(fila).toHaveAttribute('target', '_blank');
      await expect(fila).toHaveAttribute('rel', 'noopener');
      const url = new URL((await fila.getAttribute('href'))!);
      expect(url.origin + url.pathname).toBe('https://wa.me/573000000000');
      expect(url.searchParams.get('text')).toBe(mensaje);
    }
  });

  test('S3. El horario sale en tres filas y sus enlaces piden el turno', async ({ page }) => {
    await abrir(page, 390, 844);
    await expect(page.locator('#horario dt')).toHaveText(['Martes a sábado', 'Domingo', 'Lunes']);
    await expect(page.locator('#horario dd')).toHaveText([
      '9:00 a. m. a 7:30 p. m.',
      '9:00 a. m. a 1:00 p. m.',
      'Cerrado',
    ]);
    for (const [seccion, nombre] of [
      ['#horario', 'Pedir turno por WhatsApp'],
      ['#donde-estamos', 'Pedir turno por WhatsApp'],
    ]) {
      const enlace = page.locator(seccion).getByRole('link', { name: nombre, exact: true });
      await expect(enlace).toHaveAttribute(
        'href',
        'https://wa.me/573000000000?text=Hola%2C%20quiero%20pedir%20un%20turno.',
      );
      await expect(enlace).toHaveAttribute('target', '_blank');
      await expect(enlace).toHaveAttribute('rel', 'noopener');
    }
  });

  test('S4. El menú lleva a cada sección desde la portada y desde la 404', async ({ page }) => {
    const menu = page.getByRole('navigation', { name: 'Secciones' });
    for (const ruta of ['/', '/no-existe']) {
      for (const [ancho, enlaces] of [
        [767, ['Precios', 'Horario']],
        [768, ['Precios', 'Arma tu turno', 'Horario', 'Dónde estamos']],
      ] as const) {
        await page.setViewportSize({ width: ancho, height: 900 });
        await page.goto(ruta);
        await expect(menu.getByRole('link')).toHaveText([...enlaces]);
      }
      for (const [texto, id] of [
        ['Precios', 'precios'],
        ['Arma tu turno', 'arma-tu-turno'],
        ['Horario', 'horario'],
        ['Dónde estamos', 'donde-estamos'],
      ]) {
        await page.goto(ruta);
        await menu.getByRole('link', { name: texto, exact: true }).click();
        await expect(page).toHaveURL(`http://localhost:4321/#${id}`);
        await expect
          .poll(() =>
            page.locator(`#${id}`).evaluate((nodo) => Math.abs(nodo.getBoundingClientRect().top)),
          )
          .toBeLessThan(2);
      }
    }
  });

  test('S5. Ningún texto se corta, se monta ni se sale, tampoco con el espaciado de WCAG 1.4.12', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    for (const [ancho, alto] of PANTALLAS) {
      for (const ruta of ['/', '/no-existe']) {
        await abrir(page, ancho, alto, ruta);
        const pantalla = `${ruta} a ${ancho}x${alto}`;
        expect(await textosConProblemas(page), pantalla).toEqual([]);
        await page.addStyleTag({ content: ESPACIADO });
        expect(await textosConProblemas(page), `${pantalla} con espaciado`).toEqual([]);
      }
    }
  });

  test('S22. Con la letra del equipo al doble la página no se desborda en el celular', async ({ page }) => {
    for (const ancho of [360, 390]) {
      await abrir(page, ancho, 800);
      await page.addStyleTag({ content: 'html { font-size: 32px !important; }' });
      expect(await textosConProblemas(page), `${ancho}`).toEqual([]);
    }
  });

  test('S23. Las cifras van a la altura de las mayúsculas, cada precio dice «Pedir» y en un celular bajito se ve la silla', async ({
    page,
  }) => {
    for (const [ancho, alto] of [
      [320, 568],
      [360, 640],
    ]) {
      await abrir(page, ancho, alto);
      const letrero = (await page.locator('.portada .letrero').boundingBox())!;
      expect(letrero.y / alto, `${ancho}`).toBeGreaterThanOrEqual(0.37);
      const boton = (await page.locator('.portada .turno').boundingBox())!;
      expect(boton.y + boton.height, `${ancho}`).toBeLessThanOrEqual(alto);
      // La foto llega hasta el aviso: sin un corte recto detrás del letrero.
      const foto = (await page.locator('.portada__foto').boundingBox())!;
      const aviso = (await page.locator('.portada__aviso').boundingBox())!;
      expect(foto.y + foto.height, `${ancho}`).toBeGreaterThanOrEqual(aviso.y);
    }
    for (const selector of ['.precio__valor >> nth=0', '.precio__valor >> nth=4', '.ubicacion__calle']) {
      await expect(page.locator(selector)).toHaveCSS('font-variant-numeric', 'lining-nums');
    }
    const pedir = page.locator('.precio .precio__pedir');
    await expect(pedir).toHaveText(['Pedir', 'Pedir', 'Pedir', 'Pedir', 'Pedir']);
    for (const palabra of await pedir.all()) {
      await expect(palabra).toBeVisible();
      await expect(palabra).toHaveAttribute('aria-hidden', 'true');
    }
  });

  test('S6. La placa y los textos quedan sobre el muro, nunca sobre el zócalo', async ({ page }) => {
    test.setTimeout(90_000);
    for (const [ancho, alto] of PANTALLAS) {
      await abrir(page, ancho, alto);
      for (const espaciado of [false, true]) {
        const pantalla = `${ancho}x${alto}${espaciado ? ' con espaciado' : ''}`;
        if (espaciado) await page.addStyleTag({ content: ESPACIADO });
        const { seccion, placa, titulo, texto } = await cajas(page, {
          seccion: '#donde-estamos',
          placa: '#donde-estamos .letrero',
          titulo: '#donde-estamos h2',
          texto: '#donde-estamos .ubicacion__texto',
        });
        if (ancho >= 768) {
          expect(texto.right, pantalla).toBeLessThanOrEqual(placa.left);
          expect(placa.left, pantalla).toBeGreaterThanOrEqual(ancho / 2);
        } else {
          expect(placa.top, pantalla).toBeGreaterThan(titulo.bottom);
          expect(texto.top, pantalla).toBeGreaterThan(placa.bottom);
        }

        // El zócalo se busca en los píxeles de la foto, sin nada encima.
        const oculto = await page.addStyleTag({
          content: '.ubicacion__muro, #donde-estamos .aviso-foto { visibility: hidden; }',
        });
        const { data, info } = await sharp(await page.locator('#donde-estamos').screenshot())
          .raw()
          .toBuffer({ resolveWithObject: true });
        await oculto.evaluate((nodo: HTMLStyleElement) => nodo.remove());
        const oscura = (y: number) => {
          let suma = 0;
          for (let x = 0; x < info.width; x++) {
            suma += luminancia(data.subarray((y * info.width + x) * info.channels));
          }
          return suma / info.width < 0.12;
        };
        // Las primeras filas pueden traer el borde de la sección de arriba.
        let borde = 4;
        while (borde < info.height && !oscura(borde)) borde++;
        expect(borde, pantalla).toBeGreaterThan(info.height * 0.5);
        expect(borde, pantalla).toBeLessThan(info.height);
        for (const caja of [placa, titulo, texto]) {
          expect(caja.bottom - seccion.top, pantalla).toBeLessThan(borde - 16);
        }
      }
    }
  });

  test('S7. La cara se ve completa y ni el letrero ni el aviso la tapan', async ({ page }) => {
    for (const [ancho, alto] of PANTALLAS) {
      await abrir(page, ancho, alto);
      for (const espaciado of [false, true]) {
        const pantalla = `${ancho}x${alto}${espaciado ? ' con espaciado' : ''}`;
        if (espaciado) await page.addStyleTag({ content: ESPACIADO });
        const { foto, letrero, aviso } = await cajas(page, {
          foto: '#horario img',
          letrero: '#horario .letrero',
          aviso: '#horario .aviso-foto',
        });
        const [px, py] = await page
          .locator('#horario img')
          .evaluate((img) => getComputedStyle(img).objectPosition.split(' ').map(parseFloat));
        // Cabeza y barba en la foto original, de 2200 x 1467.
        const w = foto.right - foto.left;
        const h = foto.bottom - foto.top;
        const escala = Math.max(w / 2200, h / 1467);
        const x = foto.left + ((w - 2200 * escala) * px) / 100;
        const y = foto.top + ((h - 1467 * escala) * py) / 100;
        const cara = {
          left: x + 1195 * escala,
          top: y + 335 * escala,
          right: x + 1505 * escala,
          bottom: y + 770 * escala,
        };
        expect(cara.left, pantalla).toBeGreaterThanOrEqual(foto.left);
        expect(cara.right, pantalla).toBeLessThanOrEqual(foto.right);
        expect(cara.top, pantalla).toBeGreaterThanOrEqual(foto.top);
        expect(cara.bottom, pantalla).toBeLessThanOrEqual(foto.bottom);
        expect(seTocan(cara, letrero), `letrero en ${pantalla}`).toBe(false);
        expect(seTocan(cara, aviso), `aviso en ${pantalla}`).toBe(false);
        expect(seTocan(aviso, letrero), `aviso y letrero en ${pantalla}`).toBe(false);
        // En el celular el letrero va montado un poco sobre la foto.
        if (ancho < 768) expect(seTocan(foto, letrero), pantalla).toBe(true);
      }
    }
  });

  test('S8. En la foto de precios se ven completas las dos sillas y el aviso no las tapa', async ({
    page,
  }) => {
    for (const [ancho, alto] of PANTALLAS) {
      await abrir(page, ancho, alto);
      const pantalla = `${ancho}x${alto}`;
      const { figura, aviso, lista } = await cajas(page, {
        figura: '#precios figure',
        aviso: '#precios figcaption',
        lista: '#precios ul',
      });
      const [px, py] = await page
        .locator('#precios img')
        .evaluate((img) => getComputedStyle(img).objectPosition.split(' ').map(parseFloat));
      const w = figura.right - figura.left;
      const h = figura.bottom - figura.top;
      const escala = Math.max(w / 1200, h / 1600);
      const x = figura.left + ((w - 1200 * escala) * px) / 100;
      const y = figura.top + ((h - 1600 * escala) * py) / 100;
      // Las dos sillas en la foto original, de 1200 x 1600.
      const sillas = {
        left: x + 283 * escala,
        top: y + 805 * escala,
        right: x + 925 * escala,
        bottom: y + 1370 * escala,
      };
      expect(sillas.left, pantalla).toBeGreaterThanOrEqual(figura.left);
      expect(sillas.right, pantalla).toBeLessThanOrEqual(figura.right);
      expect(sillas.top, pantalla).toBeGreaterThanOrEqual(figura.top);
      expect(sillas.bottom, pantalla).toBeLessThanOrEqual(figura.bottom);
      expect(seTocan(sillas, aviso), pantalla).toBe(false);
      expect(figura.right, pantalla).toBeCloseTo(ancho, 0);
      if (ancho >= 768) expect(figura.left, pantalla).toBeGreaterThan(lista.right);
      else {
        expect(figura.left, pantalla).toBe(0);
        expect(figura.top, pantalla).toBeGreaterThan(lista.bottom);
      }
    }
  });

  test('S9. Los textos cumplen el contraste AA, también los que van sobre el muro', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    for (const [ancho, alto] of PANTALLAS) {
      await abrir(page, ancho, alto);
      const pantalla = `${ancho}x${alto}`;
      for (const selector of ['h2', 'p:nth-of-type(1)', 'p:nth-of-type(2)', '.ubicacion__numero']) {
        const texto = page.locator('#donde-estamos .ubicacion__muro').locator(selector);
        await expect(texto, selector).toHaveCSS('color', 'rgb(15, 38, 29)');
        expect(
          await peorContraste(texto, HONDO),
          `${selector} en ${pantalla}`,
        ).toBeGreaterThanOrEqual(selector === 'h2' ? 3 : 4.5);
      }
      const enlace = page.locator('.ubicacion__texto a');
      expect(await contrasteDelAro(page, enlace), `foco en ${pantalla}`).toBeGreaterThanOrEqual(3);
    }
    for (const ruta of ['/', '/no-existe']) {
      for (const [ancho, alto] of [
        [390, 844],
        [1440, 900],
      ]) {
        await abrir(page, ancho, alto, ruta);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(
          violations.filter(({ impact }) => impact === 'serious' || impact === 'critical'),
          `${ruta} a ${ancho}`,
        ).toEqual([]);
      }
    }
  });

  test('S10. Cada foto lleva su aviso opaco, con letra de 14 px y contraste AA', async ({ page }) => {
    for (const [ancho, alto] of [
      [320, 568],
      [1440, 900],
    ]) {
      await abrir(page, ancho, alto);
      const avisos = page.locator('.aviso-foto');
      await expect(avisos).toHaveCount(3);
      for (const [i, seccion] of ['#precios', '#horario', '#donde-estamos'].entries()) {
        const aviso = page.locator(seccion).locator('.aviso-foto');
        await expect(aviso).toHaveCount(1);
        await expect(aviso).toHaveCSS('background-color', 'rgb(23, 54, 42)');
        await expect(aviso).toHaveCSS('color', 'rgb(245, 246, 241)');
        await expect(aviso).toHaveCSS('text-shadow', 'none');
        expect(
          await aviso.evaluate((nodo) => parseFloat(getComputedStyle(nodo).fontSize)),
        ).toBeGreaterThanOrEqual(14);
        const { foto, caja } = await cajas(page, {
          foto: `${seccion} img`,
          caja: `${seccion} .aviso-foto`,
        });
        expect(caja.right, `aviso ${i}`).toBeCloseTo(foto.right, 0);
        expect(caja.top, `aviso ${i}`).toBeGreaterThanOrEqual(foto.top - 0.5);
        expect(caja.bottom, `aviso ${i}`).toBeLessThanOrEqual(foto.bottom + 0.5);
      }
    }
  });

  test('S11. Encabezados sin saltos, enlaces de 44 px y foco visible en cada sección', async ({
    page,
  }) => {
    for (const [ruta, niveles] of [
      ['/', ['H1', 'H2', 'H2', 'H2', 'H2']],
      ['/no-existe', ['H1']],
    ] as const) {
      for (const ancho of [320, 1440]) {
        await abrir(page, ancho, 900, ruta);
        expect(
          await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((n) => n.map((e) => e.tagName)),
        ).toEqual([...niveles]);
        const bajos = await page.locator('a:visible').evaluateAll((enlaces) =>
          enlaces
            .filter((enlace) => enlace.getBoundingClientRect().height < 44)
            .map((enlace) => enlace.textContent),
        );
        expect(bajos, `${ruta} a ${ancho}`).toEqual([]);
      }
    }

    await abrir(page, 1440, 900);
    const mostaza = 'rgb(224, 176, 74)';
    const verde = 'rgb(23, 54, 42)';
    for (const [selector, color] of [
      ['.encabezado nav a >> nth=0', mostaza],
      ['#precios li a >> nth=0', mostaza],
      ['#precios li a >> nth=4', mostaza],
      ['#arma-tu-turno .arma__envio .turno', verde],
      ['#horario .turno', verde],
      ['#donde-estamos .ubicacion__texto a', verde],
      ['.pie__enlace >> nth=0', mostaza],
    ]) {
      const enlace = page.locator(selector);
      await enlace.focus();
      await expect(enlace, selector).toHaveCSS('outline-style', 'solid');
      await expect(enlace, selector).toHaveCSS('outline-width', '3px');
      await expect(enlace, selector).toHaveCSS('outline-color', color);
      await enlace.blur();
      expect(await contrasteDelAro(page, enlace), selector).toBeGreaterThanOrEqual(3);
    }

    const fila = page.locator('#precios li a').nth(4);
    await page.locator('h1').click();
    await expect(fila).toHaveCSS('color', 'rgb(245, 246, 241)');
    await fila.hover();
    await expect(fila).toHaveCSS('color', mostaza);
    await expect(fila.locator('.precio__minutos')).toHaveCSS('color', mostaza);
  });

  test('S12. Las fotos nuevas son WebP diferidas, pesan poco y no mueven el contenido', async ({
    page,
  }) => {
    for (const { ancho, alto, tope } of [
      { ancho: 390, alto: 844, tope: 90_000 },
      { ancho: 1440, alto: 900, tope: 170_000 },
    ]) {
      const pesos: Record<string, number[]> = { interior: [], palma: [], muro: [] };
      const lecturas: Array<Promise<void>> = [];
      await page.goto('about:blank');
      const anotar = (respuesta: import('@playwright/test').Response) => {
        const nombre = /\/(interior|palma|muro)\.[^/]*\.webp$/.exec(respuesta.url())?.[1];
        if (!nombre) return;
        lecturas.push(respuesta.body().then((cuerpo) => void pesos[nombre].push(cuerpo.length)));
      };
      // Primero, sin fotos: el alto de la página ya es el definitivo.
      await page.route('**/*.webp', (ruta) => ruta.abort());
      await page.setViewportSize({ width: ancho, height: alto });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const medir = () =>
        page
          .locator('main > section, main img, main h2')
          .evaluateAll((n) => n.map((e) => [e.clientWidth, e.clientHeight, (e as HTMLElement).offsetTop]));
      const antes = await medir();
      await page.unroute('**/*.webp');

      page.on('response', anotar);
      await page.goto('/');
      for (const seccion of ['#precios', '#horario', '#donde-estamos']) {
        const foto = page.locator(`${seccion} img`);
        await expect(foto).toHaveAttribute('loading', 'lazy');
        await expect(foto).toHaveAttribute('width', /^\d+$/);
        await expect(foto).toHaveAttribute('height', /^\d+$/);
        await expect(foto).toHaveAttribute('alt', /\S/);
        await foto.scrollIntoViewIfNeeded();
        await expect
          .poll(() => foto.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
          .toBeGreaterThan(300);
      }
      await page.waitForLoadState('networkidle');
      page.off('response', anotar);
      await Promise.all(lecturas);
      expect(await medir()).toEqual(antes);
      for (const [nombre, bytes] of Object.entries(pesos)) {
        expect(bytes, `${nombre} a ${ancho}`).toHaveLength(1);
        expect(bytes[0], `${nombre} a ${ancho}`).toBeGreaterThan(10_000);
        expect(bytes[0], `${nombre} a ${ancho}`).toBeLessThan(tope);
      }
    }
  });

  test('S13. Con movimiento reducido no hay animaciones, transiciones ni desplazamiento suave', async ({
    page,
  }) => {
    for (const ruta of ['/', '/no-existe']) {
      await abrir(page, 1440, 900, ruta);
      await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
      const moviles = await page.evaluate(() =>
        [...document.querySelectorAll('*')]
          .filter((nodo) => {
            const { animationName, transitionDuration, transitionProperty } = getComputedStyle(nodo);
            const mueve =
              /all|transform|translate|scale|clip-path/.test(transitionProperty) &&
              /[1-9]/.test(transitionDuration);
            return animationName !== 'none' || mueve;
          })
          .map((nodo) => nodo.className),
      );
      expect(moviles, ruta).toEqual([]);
    }
    await page.goto('/');
    for (const selector of ['.precio', '.precio__minutos', '.precio__puntos', '.encabezado a']) {
      await expect(page.locator(selector).first()).toHaveCSS('transition-duration', '0s');
    }
  });

  test('S18. La dirección va en una placa verde con tornillos y los demás letreros son blancos', async ({
    page,
  }) => {
    const verde = 'rgb(23, 54, 42)';
    const esmalte = 'rgb(245, 246, 241)';
    for (const [ruta, letreros] of [
      ['/', { '.portada': false, '#horario': false, '#donde-estamos': true }],
      ['/no-existe', { main: false }],
    ] as const) {
      await abrir(page, 1440, 900, ruta);
      for (const [lugar, placa] of Object.entries(letreros)) {
        const letrero = page.locator(`${lugar} .letrero`);
        const filo = letrero.locator('.letrero__filo');
        await expect(letrero, lugar).toHaveCSS('background-color', placa ? verde : esmalte);
        await expect(letrero, lugar).toHaveCSS('color', placa ? esmalte : verde);
        await expect(filo, lugar).toHaveCSS('border-top-color', placa ? esmalte : verde);
        const tornillos = await filo.evaluate(
          (nodo) => getComputedStyle(nodo).backgroundImage.match(/radial-gradient/g)?.length ?? 0,
        );
        expect(tornillos, lugar).toBe(placa ? 4 : 0);
      }
    }
  });

  test('S19. En pantallas angostas el menú no se pega a la marca ni se come el margen', async ({
    page,
  }) => {
    for (const ancho of [320, 336, 344, 360, 390]) {
      await abrir(page, ancho, 640);
      for (const espaciado of [false, true]) {
        const pantalla = `${ancho}${espaciado ? ' con espaciado' : ''}`;
        if (espaciado) await page.addStyleTag({ content: ESPACIADO });
        const { marca, menu, letrero } = await cajas(page, {
          marca: '.encabezado__marca',
          menu: '.encabezado nav',
          letrero: '.portada .letrero',
        });
        const enOtroRenglon = menu.top >= marca.bottom - 0.5;
        expect(enOtroRenglon || menu.left - marca.right >= 12, pantalla).toBe(true);
        if (!espaciado) expect(enOtroRenglon, pantalla).toBe(false);
        expect(menu.left, pantalla).toBeGreaterThanOrEqual(20);
        expect(menu.right, pantalla).toBeLessThanOrEqual(ancho - 20 + 0.5);
        expect(menu.bottom, pantalla).toBeLessThanOrEqual(letrero.top);
      }
    }
  });

  test('S20. El muro, el horario y el botón cambian de forma según el ancho', async ({ page }) => {
    const proporcionDelMuro = () =>
      page
        .locator('#donde-estamos img')
        .evaluate((img: HTMLImageElement) => img.naturalWidth / img.naturalHeight);
    const filasPartidas = () =>
      page
        .locator('#horario dl > div')
        .evaluateAll((filas) =>
          filas.map(
            ({ children: [dia, horas] }) =>
              horas.getBoundingClientRect().top >= dia.getBoundingClientRect().bottom - 1,
          ),
        );
    const sobraJuntoAlBoton = () =>
      page.locator('#horario').evaluate((seccion) => {
        const boton = seccion.querySelector('.turno')!.getBoundingClientRect();
        return Math.round(seccion.querySelector('dl')!.getBoundingClientRect().right - boton.right);
      });

    await abrir(page, 360, 640);
    expect(await proporcionDelMuro()).toBeCloseTo(0.8, 1);
    expect(await filasPartidas()).toEqual([true, true, true]);
    await abrir(page, 390, 844);
    expect(await filasPartidas()).toEqual([false, false, false]);
    await abrir(page, 480, 900);
    expect(await proporcionDelMuro()).toBeCloseTo(0.8, 1);
    await abrir(page, 481, 900);
    expect(await proporcionDelMuro()).toBeCloseTo(1.78, 1);
    await abrir(page, 767, 900);
    expect(await sobraJuntoAlBoton()).toBe(0);
    await abrir(page, 768, 1024);
    expect(await sobraJuntoAlBoton()).toBeGreaterThan(10);
  });
});

test('S14. La línea de puntos se dibuja al bajar y la foto del interior se acerca apenas', async ({
  page,
}) => {
  await abrir(page, 1440, 900);
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth');
  const puntos = page.locator('.precio__puntos').last();
  const recorte = () =>
    puntos.evaluate((nodo) => getComputedStyle(nodo).clipPath.match(/[\d.]+(?=%)/)?.[0] ?? '0');
  const escala = () =>
    page
      .locator('#precios img')
      .evaluate((nodo) => new DOMMatrix(getComputedStyle(nodo).transform).a);
  expect(Number(await recorte())).toBe(100);
  await page.locator('#precios').evaluate((nodo) =>
    nodo.scrollIntoView({ block: 'end', behavior: 'instant' }),
  );
  await expect.poll(async () => Number(await recorte())).toBe(0);
  const cerca = await escala();
  expect(cerca).toBeGreaterThan(1);
  expect(cerca).toBeLessThanOrEqual(1.05);
  // Ningún texto arranca invisible.
  const invisibles = await page.locator('main :is(h1, h2, p, dt, dd, a, span, figcaption)').evaluateAll(
    (nodos) => nodos.filter((n) => getComputedStyle(n).opacity !== '1').map((n) => n.textContent),
  );
  expect(invisibles).toEqual([]);
});

test('S15. Sin soporte de animation-timeline las líneas se ven completas y la foto quieta', async ({
  page,
}) => {
  await abrir(page, 1440, 900);
  // Quita los bloques @supports de la línea de tiempo, como los descarta un navegador sin soporte.
  const quitados = await page.evaluate(() => {
    let cuenta = 0;
    const limpiar = (padre: CSSStyleSheet | CSSGroupingRule) => {
      for (let i = padre.cssRules.length - 1; i >= 0; i--) {
        const regla = padre.cssRules[i];
        if (regla instanceof CSSSupportsRule && regla.conditionText.includes('animation-timeline')) {
          padre.deleteRule(i);
          cuenta++;
        } else if (regla instanceof CSSGroupingRule) limpiar(regla);
      }
    };
    [...document.styleSheets].forEach(limpiar);
    return cuenta;
  });
  expect(quitados).toBeGreaterThan(0);
  for (const puntos of await page.locator('.precio__puntos').all()) {
    await expect(puntos).toHaveCSS('clip-path', 'none');
    await expect(puntos).toHaveCSS('animation-name', 'none');
  }
  await expect(page.locator('#precios img')).toHaveCSS('transform', 'none');
  await expect(page.locator('#precios img')).toHaveCSS('animation-name', 'none');
});

test('S16. La portada solo trae el JSON-LD y el script de Arma tu turno, la 404 ninguno, y no hay promesas que la barbería no puede cumplir', async ({
  page,
}) => {
  for (const ruta of ['/', '/no-existe']) {
    await page.goto(ruta);
    const scripts = page.locator('script');
    if (ruta === '/') {
      await expect(scripts).toHaveCount(2);
      await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
      const turno = page.locator('script:not([type="application/ld+json"])');
      await expect(turno).toHaveCount(1);
      await expect(turno).toHaveAttribute('src', /^\/_astro\/ArmaTuTurno\.[^/]+\.js$/);
      await expect(turno).toHaveText('');
    } else {
      await expect(scripts).toHaveCount(0);
    }
    await expect(page.locator('iframe')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toMatch(
      /abierto ahora|cerrado ahora|en espera|sin fila|sin hacer fila|reseñas|calificaci/i,
    );
  }
});

test('S17. La 404 trae el letrero con sus textos, la vuelta al inicio y el pie', async ({
  page,
}) => {
  expect((await page.goto('/no-existe'))?.status()).toBe(404);
  await expect(page.locator('main .letrero h1')).toHaveText('Página no encontrada');
  await expect(page.locator('main .letrero p')).toHaveText(
    'La página que buscas no existe o cambió de dirección.',
  );
  await expect(page.locator('footer.pie')).toBeVisible();
  const volver = page.getByRole('link', { name: 'Volver al inicio', exact: true });
  await expect(volver).not.toHaveAttribute('target');
  const pedir = page.locator('main').getByRole('link', { name: 'Pedir turno por WhatsApp', exact: true });
  await expect(pedir).toHaveAttribute(
    'href',
    'https://wa.me/573000000000?text=Hola%2C%20quiero%20pedir%20un%20turno.',
  );
  await expect(pedir).toHaveAttribute('target', '_blank');
  await expect(pedir).toHaveAttribute('rel', 'noopener');
  const aspecto = (enlace: Locator) =>
    enlace.evaluate((nodo) => {
      const { backgroundColor, color, borderRadius, fontSize, minHeight } = getComputedStyle(nodo);
      return { backgroundColor, color, borderRadius, fontSize, minHeight };
    });
  const deLaPerdida = await aspecto(volver);
  await volver.click();
  await expect(page).toHaveURL('http://localhost:4321/');
  expect(deLaPerdida).toEqual(await aspecto(page.locator('.portada .turno')));
});

test('S21. Sin coma, la placa muestra la dirección completa y ningún barrio; con dos comas, corta en la primera', () => {
  test.setTimeout(120_000);
  const base = path.join(process.cwd(), 'test-results');
  mkdirSync(base, { recursive: true });
  const temporal = mkdtempSync(path.join(base, 'direccion-'));
  // borrarCopia solo limpia una carpeta con este nombre.
  const copia = path.join(temporal, '.cliente-simulado');
  try {
    mkdirSync(copia);
    copiarArchivos(process.cwd(), copia);
    enlazarNodeModules(path.resolve('node_modules'), path.join(copia, 'node_modules'));
    const datos = path.join(copia, 'src', 'lib', 'negocio.ts');
    const original = readFileSync(datos, 'utf8');
    const linea = "direccion: 'Calle 00 # 00-00, barrio de ejemplo'";
    expect(original).toContain(linea);
    for (const [direccion, esperado] of [
      ['Carrera 5 # 10-20', ['Carrera 5 # 10-20', 'Neiva, Huila']],
      [
        'Carrera 5 # 10-20, local 3, Centro',
        ['Carrera 5 # 10-20', 'local 3, Centro', 'Neiva, Huila'],
      ],
    ] as const) {
      writeFileSync(datos, original.replace(linea, `direccion: '${direccion}'`));
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [path.join('node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--outDir', 'dist'],
        {
          cwd: copia,
          env: { ...process.env, SITIO_URL: 'https://ejemplo.com' },
          encoding: 'utf8',
          timeout: 60_000,
        },
      );
      expect(status, `${stdout}\n${stderr}`).toBe(0);
      const html = readFileSync(path.join(copia, 'dist', 'index.html'), 'utf8');
      const placa = /<address[^>]*>([\s\S]*?)<\/address>/.exec(html)![1];
      const lineas = [...placa.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map(([, texto]) => texto);
      expect(lineas, direccion).toEqual([...esperado]);
    }
  } finally {
    borrarCopia(temporal);
    rmSync(temporal, { recursive: true, force: true });
  }
});
