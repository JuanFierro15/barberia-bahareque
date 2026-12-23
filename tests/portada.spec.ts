import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PANTALLAS: Array<[number, number]> = [
  [320, 568],
  [360, 640],
  [390, 664],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];

async function abrir(page: Page, ancho: number, alto: number) {
  await page.setViewportSize({ width: ancho, height: alto });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}

test.describe('sin animación', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('P1. Sin bajar se ven el titular, el botón, tres sillas ocupadas, la tuya y los precios', async ({
    page,
  }) => {
    for (const [ancho, alto] of PANTALLAS) {
      await abrir(page, ancho, alto);
      const pantalla = `${ancho}x${alto}`;
      const medidas = await page.evaluate(() => {
        const caja = (elemento: Element) => {
          const { left, top, right, bottom } = elemento.getBoundingClientRect();
          return { left, top, right, bottom };
        };
        const sillas = [...document.querySelectorAll('.fila .silla')];
        return {
          titular: caja(document.querySelector('h1')!),
          boton: caja(document.querySelector('.portada .turno')!),
          // Lo que cada quien dejó en su silla: gorra, morral y periódico.
          objetos: sillas.slice(0, 3).map((silla) => caja(silla.lastElementChild!)),
          letrero: caja(document.querySelector('.letrero rect')!),
          fila: caja(sillas[3]),
          precios: [...document.querySelectorAll('.precios li')]
            .filter((precio) => precio.getClientRects().length > 0)
            .map(caja),
          desborde: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(medidas.objetos, pantalla).toHaveLength(3);
      const visibles = [
        medidas.titular,
        medidas.boton,
        ...medidas.objetos,
        medidas.letrero,
        ...medidas.precios,
      ];
      for (const caja of visibles) {
        expect(caja.left, pantalla).toBeGreaterThanOrEqual(0);
        expect(caja.top, pantalla).toBeGreaterThanOrEqual(0);
        expect(caja.right, pantalla).toBeLessThanOrEqual(ancho);
        expect(caja.bottom, pantalla).toBeLessThanOrEqual(alto);
      }
      expect(medidas.boton.bottom - medidas.boton.top, pantalla).toBeGreaterThanOrEqual(56);
      // La fila no pisa el botón ni los precios.
      expect(medidas.fila.top, pantalla).toBeGreaterThanOrEqual(medidas.boton.bottom);
      expect(medidas.precios[0].top, pantalla).toBeGreaterThanOrEqual(medidas.fila.bottom - 1);
      expect(medidas.desborde, pantalla).toBeLessThanOrEqual(0);
    }
  });

  test('P2. El celular muestra dos precios y el computador los cinco', async ({ page }) => {
    const precios = page.locator('.precios li:visible');
    await abrir(page, 360, 640);
    await expect(precios).toHaveText(['Corte $20.000', 'Barba $15.000']);
    await abrir(page, 1440, 900);
    await expect(precios).toHaveText([
      'Corte $20.000',
      'Corte y barba $32.000',
      'Barba $15.000',
      'Corte de niño $18.000',
      'Cejas $8.000',
    ]);
  });

  test('P3. Los textos y el foco de la portada cumplen el contraste AA', async ({ page }) => {
    await abrir(page, 1440, 900);
    const resultado = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(resultado.violations).toEqual([]);

    // Lo que axe no puede medir, con los pares ya calculados: vino sobre rosado
    // da 7,80; vino sobre amarillo, 10,42; y blanco sobre el piso, 9,16.
    const boton = page.getByRole('link', { name: 'Apartar turno por WhatsApp', exact: true });
    await boton.focus();
    await expect(boton).toHaveCSS('outline-color', 'rgb(59, 10, 28)');
    await expect(boton).toHaveCSS('outline-style', 'solid');
    await expect(boton).toHaveCSS('outline-width', '3px');
    await expect(page.locator('.portada')).toHaveCSS('background-color', 'rgb(247, 146, 180)');
    await expect(page.locator('h1')).toHaveCSS('color', 'rgb(59, 10, 28)');
    await expect(page.locator('.precios')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page.locator('.precios')).toHaveCSS('background-color', 'rgb(142, 18, 56)');
    await expect(page.locator('.letrero text')).toHaveCSS('fill', 'rgb(59, 10, 28)');
    await expect(page.locator('.letrero rect')).toHaveCSS('fill', 'rgb(255, 194, 31)');
  });

  test('P4. Con movimiento reducido el letrero no se mece', async ({ page }) => {
    await abrir(page, 1440, 900);
    const letrero = page.locator('.letrero');
    await expect(letrero).toHaveCSS('animation-name', 'none');
    await page.locator('.portada .turno').hover();
    await expect(letrero).toHaveCSS('animation-name', 'none');
  });
});

test('P5. El letrero se mece una vez al abrir y otra al llegar al botón con el ratón o el teclado', async ({
  page,
}) => {
  await abrir(page, 1440, 900);
  const letrero = page.locator('.letrero');
  await expect(letrero).toHaveCSS('animation-iteration-count', '1');
  await expect(letrero).toHaveCSS('animation-name', /mecer$/);
  await page.locator('.portada .turno').hover();
  await expect(letrero).toHaveCSS('animation-name', /mecer-otra-vez$/);
  await page.mouse.move(5, 5);
  await expect(letrero).toHaveCSS('animation-name', /mecer$/);
  await page.keyboard.press('Tab');
  await expect(page.locator('.encabezado__marca')).toBeFocused();
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('Tab');
  await expect(page.locator('.portada .turno')).toBeFocused();
  await expect(letrero).toHaveCSS('animation-name', /mecer-otra-vez$/);
});

test('P6. La fila se anuncia como ilustración, no como la fila de ahora', async ({ page }) => {
  await abrir(page, 360, 640);
  await expect(page.getByRole('img')).toHaveCount(1);
  await expect(page.getByRole('img')).toHaveAccessibleName(
    'Ilustración: tres sillas plásticas ocupadas con una gorra, un morral y un periódico, y una cuarta libre con un letrero que dice Tu turno.',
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
      [...document.querySelectorAll('.portada, .portada h1, .portada p, .turno, .precios li')]
        .filter((elemento) => elemento.getBoundingClientRect().right > window.innerWidth)
        .map((elemento) => elemento.className || elemento.tagName),
    );
    expect(fuera, `${ancho}x${alto}`).toEqual([]);
    const desborde = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(desborde, `${ancho}x${alto}`).toBeLessThanOrEqual(0);
  }
});
