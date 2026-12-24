import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import sharp from 'sharp';

const PANTALLAS: Array<[number, number]> = [
  [320, 568],
  [360, 640],
  [390, 664],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1366, 640],
  [1440, 900],
  [1920, 1080],
];

async function abrir(page: Page, ancho: number, alto: number) {
  await page.setViewportSize({ width: ancho, height: alto });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}

function luminancia(rgb: ArrayLike<number>): number {
  const [r, g, b] = [rgb[0], rgb[1], rgb[2]].map((valor) => {
    const canal = valor / 255;
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test.describe('sin animación', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('P1. Sin bajar se ven completos el letrero, el botón y el aviso, y encima queda foto a la vista', async ({
    page,
  }) => {
    for (const [ancho, alto] of PANTALLAS) {
      await abrir(page, ancho, alto);
      const pantalla = `${ancho}x${alto}`;
      const medidas = await page.evaluate(() => {
        const caja = (selector: string) => {
          const { left, top, right, bottom } = document
            .querySelector(selector)!
            .getBoundingClientRect();
          return { left, top, right, bottom };
        };
        return {
          letrero: caja('.portada .letrero'),
          titular: caja('h1'),
          boton: caja('.portada .turno'),
          aviso: caja('.portada__aviso'),
          marca: caja('.encabezado__marca'),
          desborde: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      for (const nombre of ['letrero', 'titular', 'boton', 'aviso', 'marca'] as const) {
        const caja = medidas[nombre];
        expect(caja.left, `${nombre} en ${pantalla}`).toBeGreaterThanOrEqual(0);
        expect(caja.top, `${nombre} en ${pantalla}`).toBeGreaterThanOrEqual(0);
        expect(caja.right, `${nombre} en ${pantalla}`).toBeLessThanOrEqual(ancho);
        expect(caja.bottom, `${nombre} en ${pantalla}`).toBeLessThanOrEqual(alto + 0.5);
      }
      expect(medidas.letrero.left, pantalla).toBeGreaterThanOrEqual(20);
      expect(ancho - medidas.letrero.right, pantalla).toBeGreaterThanOrEqual(20);
      expect(medidas.letrero.top, pantalla).toBeGreaterThanOrEqual(medidas.marca.bottom);
      expect(medidas.aviso.top, pantalla).toBeGreaterThanOrEqual(medidas.letrero.bottom);
      expect(medidas.boton.bottom - medidas.boton.top, pantalla).toBeGreaterThanOrEqual(56);
      // En horizontal el letrero no tapa la silla, que empieza al 42 % del ancho.
      if (ancho > alto) expect(medidas.letrero.right / ancho, pantalla).toBeLessThan(0.42);
      else expect(medidas.letrero.top, pantalla).toBeGreaterThanOrEqual(140);
      expect(medidas.desborde, pantalla).toBeLessThanOrEqual(0);
    }
  });

  test('P2. El celular recibe la foto vertical y el computador la horizontal, dentro del peso', async ({
    browser,
    baseURL,
  }) => {
    for (const { ancho, alto, densidad, foto, tope } of [
      { ancho: 390, alto: 844, densidad: 1, foto: /silla-celular/, tope: 330_000 },
      { ancho: 390, alto: 844, densidad: 3, foto: /silla-celular/, tope: 598_000 },
      { ancho: 1440, alto: 900, densidad: 1, foto: /silla-escritorio/, tope: 560_000 },
    ]) {
      const caso = `${ancho}x${alto} a ${densidad}x`;
      // Un contexto por caso: con la caché del anterior, el peso saldría menor.
      const contexto = await browser.newContext({ baseURL, deviceScaleFactor: densidad });
      const page = await contexto.newPage();
      const pedidos: string[] = [];
      const cuerpos: Array<Promise<Buffer>> = [];
      page.on('response', (respuesta) => {
        pedidos.push(respuesta.url());
        cuerpos.push(respuesta.body());
      });
      await abrir(page, ancho, alto);
      await page.waitForLoadState('networkidle');
      const bytes = (await Promise.all(cuerpos)).reduce((suma, cuerpo) => suma + cuerpo.length, 0);

      const actual = await page
        .locator('.portada__foto')
        .evaluate((img: HTMLImageElement) => ({ url: img.currentSrc, ancho: img.naturalWidth }));
      expect(actual.url, caso).toMatch(foto);
      expect(actual.ancho, caso).toBeGreaterThan(0);
      expect(
        pedidos.filter((url) => /\/silla-[^/]*\.webp$/.test(url)),
        caso,
      ).toHaveLength(1);
      expect(bytes, caso).toBeGreaterThan(40_000);
      expect(bytes, caso).toBeLessThan(tope);
      await contexto.close();
    }
  });

  test('P3. Los textos y el foco de la portada cumplen el contraste AA', async ({ page }) => {
    for (const [ancho, alto] of [
      [360, 640],
      [390, 844],
      [1440, 900],
    ]) {
      await abrir(page, ancho, alto);
      const resultado = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(resultado.violations).toEqual([]);

      // Axe no mide texto sobre foto: se comparan los píxeles detrás de la marca.
      const marca = page.locator('.encabezado__marca');
      await expect(marca).toHaveCSS('color', 'rgb(245, 246, 241)');
      const clip = (await marca.boundingBox())!;
      await marca.evaluate((elemento) => (elemento.style.visibility = 'hidden'));
      const { data, info } = await sharp(await page.screenshot({ clip }))
        .raw()
        .toBuffer({ resolveWithObject: true });
      let masClaro = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        masClaro = Math.max(masClaro, luminancia(data.subarray(i, i + 3)));
      }
      const contraste = (luminancia([245, 246, 241]) + 0.05) / (masClaro + 0.05);
      expect(contraste, `${ancho}x${alto}`).toBeGreaterThanOrEqual(4.5);
    }

    // El menú tiene más enlaces desde 768 px, y cada ancho le pone detrás otra parte de la foto.
    for (const [ancho, alto, cantidad] of [
      [320, 568, 2],
      [360, 640, 2],
      [390, 844, 2],
      [768, 1024, 3],
      [844, 390, 3],
      [1024, 768, 3],
      [1440, 900, 3],
      [1920, 1080, 3],
    ]) {
      await abrir(page, ancho, alto);
      const menu = page.locator('.encabezado nav');
      const enlaces = menu.locator('a:visible');
      await expect(enlaces).toHaveCount(cantidad);
      await expect(enlaces.last()).toHaveCSS('color', 'rgb(245, 246, 241)');
      const clip = (await menu.boundingBox())!;
      await menu.evaluate((elemento) => (elemento.style.visibility = 'hidden'));
      const { data, info } = await sharp(await page.screenshot({ clip }))
        .raw()
        .toBuffer({ resolveWithObject: true });
      let masClaro = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        masClaro = Math.max(masClaro, luminancia(data.subarray(i, i + 3)));
      }
      const pantalla = `menú en ${ancho}x${alto}`;
      const texto = (luminancia([245, 246, 241]) + 0.05) / (masClaro + 0.05);
      expect(texto, pantalla).toBeGreaterThanOrEqual(4.5);
      // Mostaza: el texto al pasar el cursor y el aro de foco.
      const mostaza = (luminancia([224, 176, 74]) + 0.05) / (masClaro + 0.05);
      expect(mostaza, pantalla).toBeGreaterThanOrEqual(4.5);
    }

    const boton = page.locator('.portada .turno');
    await boton.focus();
    await expect(boton).toHaveCSS('outline-style', 'solid');
    await expect(boton).toHaveCSS('outline-width', '3px');
    await expect(boton).toHaveCSS('outline-color', 'rgb(23, 54, 42)');
    // El recorrido de arriba dejó la marca oculta: se abre de nuevo.
    await abrir(page, 1440, 900);
    const marca = page.locator('.encabezado__marca');
    await marca.focus();
    await expect(marca).toHaveCSS('outline-style', 'solid');
    await expect(marca).toHaveCSS('outline-color', 'rgb(224, 176, 74)');
  });

  test('P4. Con movimiento reducido no se mueven la foto ni el botón', async ({ page }) => {
    await abrir(page, 1440, 900);
    await expect(page.locator('.portada__foto')).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.portada .turno')).toHaveCSS('transition-duration', '0s');
  });
});

test('P5. La foto se acerca una sola vez al abrir', async ({ page }) => {
  await abrir(page, 1440, 900);
  const foto = page.locator('.portada__foto');
  await expect(foto).toHaveCSS('animation-name', /acercarse/);
  await expect(foto).toHaveCSS('animation-iteration-count', '1');
});

test('P6. La portada dice que el negocio es ficticio y que la imagen no es el local', async ({
  page,
}) => {
  await abrir(page, 360, 640);
  await expect(page.locator('.portada__aviso')).toHaveText(
    'Sitio de muestra: el negocio es ficticio. Imagen ilustrativa, no es el local.',
  );
  await expect(page.locator('.portada img')).toHaveAccessibleName(
    'Silla de barbero antigua, de cuero verde y esmalte blanco, en un salón con piso de baldosa',
  );
});

test('P7. Con letras más anchas la portada no se desborda en el celular', async ({ page }) => {
  // El espaciado de WCAG 1.4.12 ensancha el texto como lo hace la fuente del
  // sistema en algunos equipos, mientras llegan las del sitio.
  for (const [ancho, alto] of [
    [320, 568],
    [360, 640],
    [390, 844],
  ]) {
    await abrir(page, ancho, alto);
    await page.addStyleTag({
      content: '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }',
    });
    const fuera = await page.evaluate(() =>
      [...document.querySelectorAll('.portada .letrero, .portada h1, .portada p, .turno')]
        .filter((elemento) => {
          const caja = elemento.getBoundingClientRect();
          return caja.right > window.innerWidth || elemento.scrollWidth > elemento.clientWidth + 1;
        })
        .map((elemento) => elemento.className || elemento.tagName),
    );
    expect(fuera, `${ancho}x${alto}`).toEqual([]);
    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(desborde, `${ancho}x${alto}`).toBeLessThanOrEqual(0);
  }
});
