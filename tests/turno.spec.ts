import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { borrarCopia, copiarArchivos, enlazarNodeModules } from '../scripts/probar-cliente.mjs';
import { horario, servicios } from '../src/lib/negocio.ts';
import {
  avisoDeJornada,
  diasConTurno,
  jornadasDelDia,
  mensajeDelTurno,
  resumenDelServicio,
} from '../src/lib/turno.ts';

const AVISO_DOMINGO = 'El domingo solo atendemos en la mañana.';
const ALTERNO = 'Escríbenos con el servicio, el día y la jornada que quieres.';
const DIAS = ['martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
// Lo que se ve en la frase, el nombre y el precio del mensaje, y el renglón de abajo.
const SERVICIOS = [
  ['corte', 'Corte ($20.000)', '$20.000, 40 minutos'],
  ['corte y barba', 'Corte y barba ($32.000)', '$32.000, 60 minutos'],
  ['barba', 'Barba ($15.000)', '$15.000, 25 minutos'],
  ['corte de niño', 'Corte de niño ($18.000)', '$18.000, 40 minutos, hasta 10 años'],
  ['cejas', 'Cejas ($8.000)', '$8.000, 10 minutos'],
];
const ESPACIADO =
  '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; } p { margin-block-end: 2em !important; }';

function partes(page: Page) {
  const seccion = page.locator('#arma-tu-turno');
  return {
    seccion,
    servicio: seccion.getByRole('combobox', { name: 'Servicio', exact: true }),
    dia: seccion.getByRole('combobox', { name: 'Día', exact: true }),
    jornada: seccion.getByRole('combobox', { name: 'Jornada', exact: true }),
    resumen: seccion.locator('.arma__resumen'),
    aviso: seccion.locator('[aria-live="polite"]'),
    enviar: seccion.getByRole('link', { name: 'Enviar por WhatsApp', exact: true }),
  };
}

const escogida = (lista: Locator) =>
  lista.evaluate((nodo: HTMLSelectElement) => nodo.selectedOptions[0].text);

async function mensajeDelEnlace(enlace: Locator): Promise<string | null> {
  const url = new URL((await enlace.getAttribute('href'))!);
  expect(url.origin + url.pathname).toBe('https://wa.me/573000000000');
  expect([...url.searchParams.keys()]).toEqual(['text']);
  return url.searchParams.get('text');
}

/** Lo que se ve, el precio, el aviso y el enlace dicen todos este turno. */
async function esperarTurno(page: Page, servicio: string, dia: string, jornada: string) {
  const turno = partes(page);
  const caso = `${servicio}, ${dia}, ${jornada}`;
  const [, enMensaje, resumen] = SERVICIOS.find(([nombre]) => nombre === servicio)!;
  expect(
    [await escogida(turno.servicio), await escogida(turno.dia), await escogida(turno.jornada)],
    caso,
  ).toEqual([servicio, dia, jornada]);
  await expect(turno.resumen, caso).toHaveText(resumen);
  expect(await mensajeDelEnlace(turno.enviar), caso).toBe(
    `Hola, quiero pedir un turno.\n${enMensaje}, el ${dia} en la ${jornada}.\n¿A qué hora me pueden atender?`,
  );
  const tarde = turno.jornada.locator('option', { hasText: 'tarde' });
  if (dia === 'domingo') {
    await expect(turno.aviso, caso).toBeVisible();
    await expect(turno.aviso, caso).toHaveText(AVISO_DOMINGO);
    await expect(tarde, caso).toBeDisabled();
  } else {
    await expect(turno.aviso, caso).toHaveText('');
    await expect(tarde, caso).toBeEnabled();
  }
  await expect(turno.jornada.locator('option', { hasText: 'mañana' }), caso).toBeEnabled();
}

test('T1. Las jornadas de un día cambian justo a las 12:00 y a la 13:00', () => {
  const casos: Array<[string | null, string | null, string[]]> = [
    ['11:59', '19:30', ['mañana', 'tarde']],
    ['12:00', '19:30', ['tarde']],
    ['09:00', '13:00', ['mañana']],
    ['09:00', '13:01', ['mañana', 'tarde']],
    ['11:59', '13:00', ['mañana']],
    ['12:00', '13:01', ['tarde']],
    ['12:00', '13:00', []],
    [null, null, []],
    [null, '13:00', []],
    [null, '19:30', []],
    ['09:00', null, []],
  ];
  for (const [abre, cierra, esperado] of casos) {
    expect(jornadasDelDia({ dia: 'lunes', abre, cierra }), `${abre} a ${cierra}`).toEqual(esperado);
  }
});

test('T2. Los días salen del horario y el aviso nombra la única jornada', () => {
  expect(diasConTurno().map(({ dia }) => dia)).toEqual(DIAS);
  const lunes = { dia: 'lunes', abre: '14:00', cierra: '18:00' };
  const martes = { dia: 'martes', abre: null, cierra: null };
  const jueves = { dia: 'jueves', abre: '08:00', cierra: '18:00' };
  expect(diasConTurno([lunes, martes, jueves])).toEqual([lunes, jueves]);
  expect(avisoDeJornada(lunes)).toBe('El lunes solo atendemos en la tarde.');
  expect(avisoDeJornada(horario[6])).toBe(AVISO_DOMINGO);
  expect(avisoDeJornada(jueves)).toBe('');
  expect(avisoDeJornada(martes)).toBe('');
});

test('T3. El mensaje va en tres renglones y el resumen trae el detalle solo si lo hay', () => {
  expect(mensajeDelTurno(servicios[3], horario[5], 'tarde')).toBe(
    'Hola, quiero pedir un turno.\nCorte de niño ($18.000), el sábado en la tarde.\n¿A qué hora me pueden atender?',
  );
  expect(resumenDelServicio(servicios[3])).toBe('$18.000, 40 minutos, hasta 10 años');
  expect(resumenDelServicio(servicios[4])).toBe('$8.000, 10 minutos');
});

test('T4. La sección abre con sus textos, sus opciones en orden y la frase bien separada', async ({
  page,
}) => {
  await page.goto('/');
  const turno = partes(page);
  await expect(page.getByRole('region', { name: 'Arma tu turno', exact: true })).toHaveId(
    'arma-tu-turno',
  );
  await expect(turno.seccion.getByRole('combobox')).toHaveCount(3);
  await expect(turno.servicio.locator('option')).toHaveText(SERVICIOS.map(([nombre]) => nombre));
  await expect(turno.dia.locator('option')).toHaveText(DIAS);
  await expect(turno.jornada.locator('option')).toHaveText(['mañana', 'tarde']);
  await esperarTurno(page, 'corte', 'martes', 'mañana');
  const frase = await turno.seccion.locator('.arma__frase').evaluate((nodo) => {
    const copia = nodo.cloneNode(true) as HTMLElement;
    const originales = nodo.querySelectorAll('select');
    copia
      .querySelectorAll('select')
      .forEach((lista, i) => lista.replaceWith(originales[i].selectedOptions[0].text));
    return copia.textContent!.trim();
  });
  expect(frase).toBe('Quiero corte el martes en la mañana.');
  await expect(turno.seccion.locator('.arma__nota')).toHaveText(
    'El turno queda apartado cuando la barbería te confirma la hora, no al enviar el mensaje.',
  );
  await expect(turno.enviar).toHaveAttribute('target', '_blank');
  await expect(turno.enviar).toHaveAttribute('rel', 'noopener');
  await expect(turno.seccion).toHaveCSS('background-color', 'rgb(245, 246, 241)');
  await expect(turno.seccion).toHaveCSS('color', 'rgb(23, 54, 42)');
});

test('T5. No se puede armar un turno para el domingo en la tarde, tampoco yendo y viniendo', async ({
  page,
}) => {
  await page.goto('/');
  const { dia, jornada } = partes(page);
  for (const antes of ['martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'martes']) {
    await dia.selectOption(antes);
    await jornada.selectOption('tarde');
    await esperarTurno(page, 'corte', antes, 'tarde');
    await dia.selectOption('domingo');
    await esperarTurno(page, 'corte', 'domingo', 'mañana');
    await dia.selectOption('sábado');
    await esperarTurno(page, 'corte', 'sábado', 'mañana');
    await jornada.selectOption('tarde');
    await esperarTurno(page, 'corte', 'sábado', 'tarde');
  }
});

test('T6. Con todas las combinaciones, la frase, el precio y el enlace dicen lo mismo', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const turno = partes(page);
  for (const [servicio] of SERVICIOS) {
    await turno.servicio.selectOption({ label: servicio });
    for (const dia of DIAS) {
      await turno.dia.selectOption(dia);
      for (const jornada of dia === 'domingo' ? ['mañana'] : ['tarde', 'mañana']) {
        await turno.jornada.selectOption(jornada);
        await esperarTurno(page, servicio, dia, jornada);
      }
    }
  }
});

test('T7. El enlace codifica la ñ, las tildes, el $, el ¿ y los saltos de línea', async ({ page }) => {
  await page.goto('/');
  const turno = partes(page);
  for (const [servicio, dia, jornada, renglon] of [
    ['corte', 'martes', 'mañana', 'Corte%20(%2420.000)%2C%20el%20martes%20en%20la%20ma%C3%B1ana.'],
    [
      'corte de niño',
      'sábado',
      'tarde',
      'Corte%20de%20ni%C3%B1o%20(%2418.000)%2C%20el%20s%C3%A1bado%20en%20la%20tarde.',
    ],
    ['cejas', 'miércoles', 'tarde', 'Cejas%20(%248.000)%2C%20el%20mi%C3%A9rcoles%20en%20la%20tarde.'],
    [
      'corte y barba',
      'domingo',
      'mañana',
      'Corte%20y%20barba%20(%2432.000)%2C%20el%20domingo%20en%20la%20ma%C3%B1ana.',
    ],
  ]) {
    await turno.servicio.selectOption({ label: servicio });
    await turno.dia.selectOption(dia);
    await turno.jornada.selectOption(jornada);
    await expect(turno.enviar).toHaveAttribute(
      'href',
      `https://wa.me/573000000000?text=Hola%2C%20quiero%20pedir%20un%20turno.%0A${renglon}%0A%C2%BFA%20qu%C3%A9%20hora%20me%20pueden%20atender%3F`,
    );
  }
});

test('T8. Al recargar, al volver atrás y si el navegador restaura la frase, todo coincide', async ({
  page,
}) => {
  await page.goto('/');
  const turno = partes(page);
  const comprobar = async () =>
    esperarTurno(
      page,
      await escogida(turno.servicio),
      await escogida(turno.dia),
      await escogida(turno.jornada),
    );
  for (const [servicio, dia, jornada] of [
    ['cejas', 'domingo', 'mañana'],
    ['corte de niño', 'sábado', 'tarde'],
  ]) {
    await turno.servicio.selectOption({ label: servicio });
    await turno.dia.selectOption(dia);
    await turno.jornada.selectOption(jornada);
    await page.reload();
    await comprobar();

    await turno.servicio.selectOption({ label: servicio });
    await turno.dia.selectOption(dia);
    await turno.jornada.selectOption(jornada);
    await page.goto('/legal/terminos/');
    await page.goBack();
    await expect(page).toHaveURL('http://localhost:4321/');
    // Chrome devuelve lo escogido: si no lo hiciera, este caso no probaría nada.
    await expect.poll(() => escogida(turno.servicio)).toBe(servicio);
    await esperarTurno(page, servicio, dia, jornada);
  }

  // Un navegador que restaura después de cargar no lanza "change", solo "pageshow".
  await page.evaluate(() => {
    const [servicio, dia, jornada] = document.querySelectorAll('select');
    servicio.value = 'barba';
    dia.value = 'domingo';
    jornada.value = 'tarde';
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await esperarTurno(page, 'barba', 'domingo', 'mañana');
});

test('T9. Con solo el teclado se llega a las tres palabras y al botón, con foco visible', async ({
  page,
}) => {
  await page.goto('/');
  const turno = partes(page);
  // La región del aviso ya existe, vacía, antes del primer cambio.
  await expect(turno.aviso).toHaveCount(1);
  await turno.aviso.evaluate((nodo) => nodo.setAttribute('data-original', ''));
  await page.locator('#precios li a').last().focus();
  const enfocado = async (elemento: Locator) => {
    await page.keyboard.press('Tab');
    await expect(elemento).toBeFocused();
    await expect(elemento).toHaveCSS('outline-style', 'solid');
    await expect(elemento).toHaveCSS('outline-width', '3px');
    await expect(elemento).toHaveCSS('outline-color', 'rgb(23, 54, 42)');
  };
  await enfocado(turno.servicio);
  await page.keyboard.press('ArrowDown');
  await esperarTurno(page, 'corte y barba', 'martes', 'mañana');
  await enfocado(turno.dia);
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await esperarTurno(page, 'corte y barba', 'domingo', 'mañana');
  await expect(turno.aviso).toHaveAttribute('data-original', '');
  await enfocado(turno.jornada);
  // El domingo la tarde está desactivada: la flecha no la escoge.
  await page.keyboard.press('ArrowDown');
  await esperarTurno(page, 'corte y barba', 'domingo', 'mañana');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowUp');
  await enfocado(turno.jornada);
  await page.keyboard.press('ArrowDown');
  await esperarTurno(page, 'corte y barba', 'sábado', 'tarde');
  await enfocado(turno.enviar);
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('T10. Se ve el texto alterno con el botón normal, y ningún control que no haría nada', async ({
    page,
  }) => {
    await page.goto('/');
    const { seccion } = partes(page);
    await expect(seccion.getByText(ALTERNO, { exact: true })).toBeVisible();
    const enlace = seccion.getByRole('link');
    await expect(enlace).toHaveCount(1);
    await expect(enlace).toHaveText('Pedir turno por WhatsApp');
    await expect(enlace).toHaveAttribute(
      'href',
      'https://wa.me/573000000000?text=Hola%2C%20quiero%20pedir%20un%20turno.',
    );
    await expect(seccion.locator('select')).toHaveCount(3);
    for (const lista of await seccion.locator('select').all()) await expect(lista).toBeHidden();
    // La frase tampoco deja su hueco.
    expect(await seccion.locator('.arma__turno').boundingBox()).toBeNull();
    await expect(seccion.getByText('Enviar por WhatsApp')).toBeHidden();
  });
});

test('T11. Si el script no llega queda el texto alterno, y cuando llega nada se mueve', async ({
  page,
}) => {
  for (const ancho of [360, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    const medir = () =>
      page
        .locator('main > section, #arma-tu-turno h2')
        .evaluateAll((nodos) =>
          nodos.map((n) => [(n as HTMLElement).offsetTop, (n as HTMLElement).offsetHeight]),
        );
    await page.route('**/*.js', (ruta) => ruta.abort());
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const { seccion, servicio, enviar } = partes(page);
    await expect(seccion.getByText(ALTERNO, { exact: true })).toBeVisible();
    await expect(seccion.locator('select').first()).toBeHidden();
    const sinScript = await medir();
    await page.unroute('**/*.js');

    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await expect(servicio).toBeVisible();
    await expect(enviar).toBeVisible();
    await expect(seccion.getByText(ALTERNO, { exact: true })).toBeHidden();
    await expect(seccion.getByRole('link')).toHaveCount(1);
    expect(await medir(), `a ${ancho}`).toEqual(sinScript);
  }
});

test('T12. Cambiar la frase no guarda nada ni hace peticiones', async ({ page, context }) => {
  await page.addInitScript(() => {
    const usos: string[] = [];
    Object.assign(window, { usos });
    const anotar = (objeto: object, nombre: string) => {
      Object.defineProperty(objeto, nombre, { value: () => void usos.push(nombre) });
    };
    anotar(window, 'fetch');
    anotar(Navigator.prototype, 'sendBeacon');
    anotar(XMLHttpRequest.prototype, 'open');
    anotar(Storage.prototype, 'setItem');
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  const peticiones: string[] = [];
  page.on('request', (peticion) => peticiones.push(peticion.url()));
  const turno = partes(page);
  await turno.servicio.selectOption('cejas');
  await turno.dia.selectOption('domingo');
  await turno.dia.selectOption('viernes');
  await turno.jornada.selectOption('tarde');
  await esperarTurno(page, 'cejas', 'viernes', 'tarde');
  await page.waitForLoadState('networkidle');
  // Las fotos diferidas de más abajo pueden cargar solas al acercarse.
  expect(peticiones.filter((url) => !url.endsWith('.webp'))).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { usos: string[] }).usos)).toEqual([]);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie]),
  ).toEqual([0, 0, '']);
  expect(await context.cookies()).toEqual([]);
  await expect(page.locator('form')).toHaveCount(0);
});

test('T13. Funciona con la CSP publicada, sin scripts en línea ni atributos on*', async ({ page }) => {
  const csp = /Content-Security-Policy: (.+)/.exec(
    readFileSync(path.resolve('public/_headers'), 'utf8'),
  )![1];
  expect(csp).toContain("script-src 'self'");
  await page.route('http://localhost:4321/', async (ruta) => {
    const respuesta = await ruta.fetch();
    await ruta.fulfill({
      response: respuesta,
      headers: { ...respuesta.headers(), 'content-security-policy': csp.trim() },
    });
  });
  await page.addInitScript(() => {
    const faltas: string[] = [];
    Object.assign(window, { faltas });
    document.addEventListener('securitypolicyviolation', (e) => faltas.push(e.violatedDirective));
  });
  const respuesta = await page.goto('/');
  expect(respuesta!.headers()['content-security-policy']).toBe(csp.trim());
  await partes(page).dia.selectOption('domingo');
  await esperarTurno(page, 'corte', 'domingo', 'mañana');
  expect(await page.evaluate(() => (window as unknown as { faltas: string[] }).faltas)).toEqual([]);

  const html = await respuesta!.text();
  // El JSON-LD va en línea, pero son datos: el navegador no lo ejecuta.
  expect(html.match(/<script\b[^>]*>[^<]*/g)).toEqual([
    expect.stringMatching(/^<script type="application\/ld\+json">\{[^<]*\}$/),
    expect.stringMatching(/^<script type="module" src="\/_astro\/[^"/]+\.js">$/),
  ]);
  expect(html).not.toMatch(/<[^>]*\son[a-z]+\s*=/i);
});

test.describe('en cada ancho', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  for (const ancho of [320, 360, 390, 768, 1024, 1440, 1920]) {
    test(`T14. A ${ancho} px la frase cabe, sin cortes ni palabras pegadas`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 900 });
      for (const variante of ['normal', 'espaciado', 'sin field-sizing', 'espaciado sin field-sizing']) {
        await page.goto('/');
        await page.evaluate(() => document.fonts.ready);
        if (variante.includes('sin')) {
          await page.addStyleTag({ content: 'select { field-sizing: fixed !important; }' });
        }
        if (variante.includes('espaciado')) await page.addStyleTag({ content: ESPACIADO });
        const turno = partes(page);
        for (const [servicio, dia, jornada] of [
          ['cejas', 'martes', 'tarde'],
          ['corte de niño', 'miércoles', 'mañana'],
          ['corte y barba', 'domingo', 'mañana'],
        ]) {
          await turno.servicio.selectOption({ label: servicio });
          await turno.dia.selectOption(dia);
          await turno.jornada.selectOption(jornada);
          const caso = `${servicio} a ${ancho}, ${variante}`;
          const problemas = await turno.seccion.evaluate((seccion) => {
            const lista: string[] = [];
            if (document.documentElement.scrollWidth > innerWidth) lista.push('desborde');
            const { paddingLeft, paddingRight } = getComputedStyle(seccion);
            const izquierda = parseFloat(paddingLeft) - 1;
            const derecha = document.documentElement.clientWidth - parseFloat(paddingRight) + 1;
            for (const nodo of seccion.querySelectorAll('h2, p, a, select, .palabra')) {
              if (!nodo.checkVisibility({ visibilityProperty: true })) continue;
              const caja = nodo.getBoundingClientRect();
              if (caja.left < izquierda || caja.right > derecha) lista.push(`sale: ${nodo.className}`);
            }
            const palabras = [...seccion.querySelectorAll('select')];
            for (const palabra of palabras) {
              const estilo = getComputedStyle(palabra);
              const regla = document.createElement('span');
              regla.textContent = palabra.selectedOptions[0].text;
              regla.style.cssText = 'position: absolute; white-space: nowrap;';
              regla.style.font = estilo.font;
              regla.style.letterSpacing = estilo.letterSpacing;
              document.body.append(regla);
              const util =
                palabra.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
              if (regla.getBoundingClientRect().width > util + 1.5) lista.push(`cortada: ${palabra.id}`);
              regla.remove();
              if (palabra.getBoundingClientRect().height < 44) lista.push(`baja: ${palabra.id}`);
            }
            // Cada texto suelto de la frase, contra las palabras de su mismo renglón.
            const frase = seccion.querySelector('.arma__frase')!;
            const textos = document.createTreeWalker(frase, NodeFilter.SHOW_TEXT);
            let punto: DOMRect | null = null;
            while (textos.nextNode()) {
              const nodo = textos.currentNode as Text;
              const limpio = nodo.data.trim();
              if (!limpio || nodo.parentElement!.closest('select')) continue;
              const rango = document.createRange();
              const inicio = nodo.data.indexOf(limpio);
              rango.setStart(nodo, inicio);
              rango.setEnd(nodo, inicio + limpio.length);
              const caja = rango.getBoundingClientRect();
              if (limpio === '.') {
                punto = caja;
                continue;
              }
              for (const palabra of palabras) {
                const otra = palabra.getBoundingClientRect();
                if (caja.bottom <= otra.top + 4 || caja.top >= otra.bottom - 4) continue;
                const hueco = Math.max(otra.left - caja.right, caja.left - otra.right);
                if (hueco < 4) lista.push(`pegados: ${limpio} y ${palabra.id}`);
              }
            }
            const ultima = palabras[2].getBoundingClientRect();
            if (!punto || punto.top >= ultima.bottom || punto.bottom <= ultima.top) {
              lista.push('punto solo');
            }
            return lista;
          });
          expect(problemas, caso).toEqual([]);
          // El texto del botón va en un solo renglón.
          if (variante === 'normal') {
            expect((await turno.enviar.boundingBox())!.height, caso).toBe(56);
          }
        }
      }
    });
  }

  test('T15. Textos, subrayado, flecha y foco cumplen el contraste, con y sin el aviso', async ({
    page,
  }) => {
    for (const ancho of [390, 1440]) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto('/');
      const turno = partes(page);
      for (const dia of ['martes', 'domingo']) {
        await turno.dia.selectOption(dia);
        await expect(turno.aviso).toHaveText(dia === 'domingo' ? AVISO_DOMINGO : '');
        const { violations } = await new AxeBuilder({ page }).include('#arma-tu-turno').analyze();
        expect(
          violations.filter(({ impact }) => impact === 'serious' || impact === 'critical'),
          `${dia} a ${ancho}`,
        ).toEqual([]);
      }
    }
    // Teja sobre el fondo da 5,7 a 1 y el verde del foco 12 a 1: alcanza con que sean esos.
    const teja = 'rgb(163, 67, 31)';
    const { seccion, servicio } = partes(page);
    for (const lista of await seccion.locator('select').all()) {
      await expect(lista).toHaveCSS(
        'background-image',
        `linear-gradient(${teja}, ${teja})`,
      );
      await expect(lista).toHaveCSS('color', 'rgb(23, 54, 42)');
    }
    const flecha = await seccion
      .locator('.palabra')
      .evaluateAll((nodos) => nodos.map((n) => getComputedStyle(n, '::after').backgroundColor));
    expect(flecha).toEqual([teja, teja, teja]);
    await servicio.hover();
    await expect(servicio).toHaveCSS('color', teja);
    const enfocables = await seccion.locator('select, .arma__envio a').all();
    expect(enfocables).toHaveLength(4);
    for (const elemento of enfocables) {
      await elemento.focus();
      await expect(elemento).toHaveCSS('outline-style', 'solid');
      await expect(elemento).toHaveCSS('outline-width', '3px');
      await expect(elemento).toHaveCSS('outline-color', 'rgb(23, 54, 42)');
    }
  });
});

test('T16. Al cambiar una palabra se redibuja su subrayado, y nada con movimiento reducido', async ({
  page,
}) => {
  // Devuelve cuántas veces se redibuja el subrayado de cada palabra, de 0 a 100 % del ancho.
  const animaciones = (id: string, valor: string) =>
    page.evaluate(
      ([elegida, nuevo]) => {
        const listas = [...document.querySelectorAll('select')];
        for (const animacion of document.getAnimations()) animacion.cancel();
        const lista = listas.find((nodo) => nodo.id === elegida)!;
        lista.value = nuevo;
        lista.dispatchEvent(new Event('change', { bubbles: true }));
        return listas.map((nodo) => {
          const cuadros = nodo
            .getAnimations()
            .map((animacion) => (animacion.effect as KeyframeEffect).getKeyframes());
          const anchos = cuadros.map((lista) =>
            lista.map(({ backgroundSize }) => String(backgroundSize).split(' ')[0]).join(' a '),
          );
          return anchos.every((ancho) => ancho === '0% a 100%') ? anchos.length : anchos.join();
        });
      },
      [id, valor],
    );
  for (const [movimiento, propia, conJornada] of [
    ['no-preference', 1, [0, 1, 1]],
    ['reduce', 0, [0, 0, 0]],
  ] as const) {
    await page.emulateMedia({ reducedMotion: movimiento });
    await page.goto('/');
    await expect(partes(page).servicio).toBeVisible();
    expect(await animaciones('turno-servicio', 'cejas')).toEqual([propia, 0, 0]);
    expect(await animaciones('turno-jornada', 'tarde')).toEqual([0, 0, propia]);
    // El domingo cambia también la jornada: se redibujan las dos.
    expect(await animaciones('turno-dia', 'domingo')).toEqual([...conJornada]);
    await expect(partes(page).servicio).toHaveCSS(
      'transition-duration',
      movimiento === 'reduce' ? '0s' : '0.2s',
    );
  }
});

test('T20. Dos cambios seguidos de la misma palabra redibujan el subrayado desde cero', async ({
  page,
}) => {
  await page.goto('/');
  await expect(partes(page).dia).toBeVisible();
  const anchos = await page.evaluate(() => {
    const lista = document.querySelector<HTMLSelectElement>('#turno-dia')!;
    const cambiar = (valor: string) => {
      lista.value = valor;
      lista.dispatchEvent(new Event('change', { bubbles: true }));
    };
    cambiar('miércoles');
    // A mitad de camino, el ancho que se lee ya no es 100 %.
    for (const animacion of lista.getAnimations()) animacion.currentTime = 60;
    cambiar('jueves');
    return lista
      .getAnimations()
      .map((animacion) =>
        (animacion.effect as KeyframeEffect)
          .getKeyframes()
          .map(({ backgroundSize }) => String(backgroundSize).split(' ')[0]),
      );
  });
  expect(anchos).toEqual([['0%', '100%']]);
});

test('T17. Si cambia el horario en negocio.ts, cambian los días, las jornadas y el aviso', () => {
  test.setTimeout(120_000);
  const base = path.join(process.cwd(), 'test-results');
  mkdirSync(base, { recursive: true });
  const temporal = mkdtempSync(path.join(base, 'horario-'));
  // borrarCopia solo limpia una carpeta con este nombre.
  const copia = path.join(temporal, '.cliente-simulado');
  try {
    mkdirSync(copia);
    copiarArchivos(process.cwd(), copia);
    enlazarNodeModules(path.resolve('node_modules'), path.join(copia, 'node_modules'));
    const datos = path.join(copia, 'src', 'lib', 'negocio.ts');
    let codigo = readFileSync(datos, 'utf8');
    for (const [antes, despues] of [
      ["{ dia: 'lunes', abre: null, cierra: null }", "{ dia: 'lunes', abre: '14:00', cierra: '18:00' }"],
      ["{ dia: 'domingo', abre: '09:00', cierra: '13:00' }", "{ dia: 'domingo', abre: null, cierra: null }"],
    ]) {
      expect(codigo).toContain(antes);
      codigo = codigo.replace(antes, despues);
    }
    writeFileSync(datos, codigo);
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
    const seccion = /<section\b[^>]*\bid="arma-tu-turno"[\s\S]*?<\/section>/.exec(html)![0];
    const [, dias, jornadas] = [...seccion.matchAll(/<select[\s\S]*?<\/select>/g)].map(([lista]) => lista);
    expect([...dias.matchAll(/<option[^>]*>\s*([^<]*?)\s*<\/option>/g)].map(([, dia]) => dia)).toEqual([
      'lunes',
      'martes',
      'miércoles',
      'jueves',
      'viernes',
      'sábado',
    ]);
    expect(jornadas).toMatch(/<option value="mañana"[^>]* disabled/);
    expect(jornadas).toMatch(/<option value="tarde"[^>]* selected/);
    expect(jornadas).not.toMatch(/<option value="tarde"[^>]* disabled/);
    expect(seccion).toContain('El lunes solo atendemos en la tarde.');
    const enlace = /href="([^"]+)"[^>]*>\s*Enviar por WhatsApp/.exec(seccion)![1];
    expect(new URL(enlace).searchParams.get('text')).toBe(
      'Hola, quiero pedir un turno.\nCorte ($20.000), el lunes en la tarde.\n¿A qué hora me pueden atender?',
    );
  } finally {
    borrarCopia(temporal);
    rmSync(temporal, { recursive: true, force: true });
  }
});

test('T18. Con el aviso a la vista, cambiar el servicio no lo reescribe ni se vuelve a anunciar', async ({
  page,
}) => {
  await page.goto('/');
  const turno = partes(page);
  await turno.dia.selectOption('domingo');
  await expect(turno.aviso).toHaveText(AVISO_DOMINGO);
  await turno.aviso.evaluate((nodo) => {
    const vigia = new MutationObserver(() => {});
    vigia.observe(nodo, { childList: true, characterData: true, subtree: true });
    Object.assign(window, { vigia });
  });
  for (const servicio of ['cejas', 'corte y barba', 'corte']) {
    // El cambio y la lectura van juntos: después, el navegador vacía los registros.
    const reescrito = await turno.servicio.evaluate((nodo: HTMLSelectElement, nombre) => {
      nodo.value = [...nodo.options].find(({ text }) => text === nombre)!.value;
      nodo.dispatchEvent(new Event('change', { bubbles: true }));
      return (window as unknown as { vigia: MutationObserver }).vigia.takeRecords().length;
    }, servicio);
    expect(reescrito, servicio).toBe(0);
    await esperarTurno(page, servicio, 'domingo', 'mañana');
  }
  // El vigía sí ve un cambio de verdad.
  const alSalir = await turno.dia.evaluate((nodo: HTMLSelectElement) => {
    nodo.value = 'sábado';
    nodo.dispatchEvent(new Event('change', { bubbles: true }));
    return (window as unknown as { vigia: MutationObserver }).vigia.takeRecords().length;
  });
  expect(alSalir).toBeGreaterThan(0);
});

test('T19. El velo del menú va sobre la foto de la portada y no mancha el fondo liso de la 404', async ({
  page,
}) => {
  const velo = () =>
    page
      .locator('.encabezado')
      .evaluate((nodo) => getComputedStyle(nodo, '::before').backgroundImage);
  for (const ancho of [768, 1440, 1920]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.goto('/');
    expect(await velo(), `portada a ${ancho}`).toContain('linear-gradient');
    await page.goto('/no-existe');
    await page.addStyleTag({ content: '.encabezado a { visibility: hidden; }' });
    const { data, info } = await sharp(
      await page.screenshot({ clip: { x: 0, y: 0, width: ancho, height: 128 } }),
    )
      .raw()
      .toBuffer({ resolveWithObject: true });
    const colores = new Set<string>();
    for (let i = 0; i < data.length; i += info.channels) {
      colores.add([...data.subarray(i, i + 3)].join());
    }
    expect([...colores], `404 a ${ancho}`).toEqual(['23,54,42']);
  }
});
