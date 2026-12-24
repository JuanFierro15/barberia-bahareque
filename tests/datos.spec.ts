import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { borrarCopia, copiarArchivos, enlazarNodeModules } from '../scripts/probar-cliente.mjs';
import { horarioEstructurado } from '../src/lib/datos-estructurados.ts';

const DIST = path.resolve('dist-pruebas');
const JSON_LD = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
const ALT = 'Silla de barbero verde junto a un letrero que dice Barbería Bahareque';

const oferta = (name: string, price: number) => ({
  '@type': 'Offer',
  price,
  priceCurrency: 'COP',
  itemOffered: { '@type': 'Service', name },
});

const FICHA = {
  '@context': 'https://schema.org',
  '@type': 'BarberShop',
  name: 'Barbería Bahareque',
  description:
    'Barbería en Neiva con turno por WhatsApp. Sitio de muestra: el negocio es ficticio.',
  url: 'https://ejemplo.com/',
  image: 'https://ejemplo.com/redes.jpg',
  telephone: '+573000000000',
  priceRange: '$8.000 a $32.000',
  currenciesAccepted: 'COP',
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Calle 00 # 00-00, barrio de ejemplo',
    addressLocality: 'Neiva',
    addressRegion: 'Huila',
    addressCountry: 'CO',
  },
  openingHoursSpecification: [
    {
      '@type': 'OpeningHoursSpecification',
      opens: '09:00',
      closes: '19:30',
      dayOfWeek: ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    },
    {
      '@type': 'OpeningHoursSpecification',
      opens: '09:00',
      closes: '13:00',
      dayOfWeek: ['Sunday'],
    },
  ],
  makesOffer: [
    oferta('Corte', 20000),
    oferta('Corte y barba', 32000),
    oferta('Barba', 15000),
    oferta('Corte de niño', 18000),
    oferta('Cejas', 8000),
  ],
};

function paginasPublicadas(): string[] {
  const paginas = readdirSync(DIST, { recursive: true, encoding: 'utf8' })
    .map((archivo) => archivo.split(path.sep).join('/'))
    .filter((archivo) => archivo.endsWith('.html'));
  expect(paginas).toEqual(
    expect.arrayContaining([
      'index.html',
      '404.html',
      'legal/terminos/index.html',
      'legal/datos-personales/index.html',
      'legal/cookies/index.html',
      'legal/reembolso/index.html',
    ]),
  );
  return paginas;
}

const leer = (pagina: string) => readFileSync(path.join(DIST, pagina), 'utf8');

function jsonLd(html: string): Record<string, unknown> {
  const bloques = [...html.matchAll(JSON_LD)];
  expect(bloques).toHaveLength(1);
  return JSON.parse(bloques[0][1]) as Record<string, unknown>;
}

test('D1. La portada trae un solo JSON-LD, con los datos del negocio y ninguno de más', () => {
  // toEqual compara el objeto entero: una calificación, una reseña, unas
  // coordenadas o el lunes harían fallar la prueba.
  expect(jsonLd(leer('index.html'))).toEqual(FICHA);
});

test('D2. Ninguna otra página del sitio trae JSON-LD', () => {
  // /prueba-jsonld solo existe en las pruebas y trae el suyo a propósito.
  const otras = paginasPublicadas().filter(
    (pagina) => pagina !== 'index.html' && pagina !== 'prueba-jsonld/index.html',
  );
  for (const pagina of otras) {
    expect(leer(pagina), pagina).not.toContain('application/ld+json');
  }
});

test('D3. horarioEstructurado une los días de iguales horas aunque no sean seguidos y omite los cerrados y los que tienen una sola hora', () => {
  const entrada = (opens: string, closes: string, dayOfWeek: string[]) => ({
    '@type': 'OpeningHoursSpecification',
    opens,
    closes,
    dayOfWeek,
  });
  expect(
    horarioEstructurado([
      { dia: 'lunes', abre: '08:00', cierra: '12:00' },
      { dia: 'martes', abre: '08:00', cierra: '18:00' },
      { dia: 'miércoles', abre: null, cierra: null },
      { dia: 'jueves', abre: '14:00', cierra: '18:00' },
      { dia: 'viernes', abre: '08:00', cierra: '12:00' },
      { dia: 'sábado', abre: null, cierra: null },
      { dia: 'domingo', abre: '08:00', cierra: '12:00' },
    ]),
  ).toEqual([
    entrada('08:00', '12:00', ['Monday', 'Friday', 'Sunday']),
    entrada('08:00', '18:00', ['Tuesday']),
    entrada('14:00', '18:00', ['Thursday']),
  ]);
  expect(horarioEstructurado([{ dia: 'lunes', abre: null, cierra: null }])).toEqual([]);
  // Un día con una sola de las dos horas tampoco sale: no se publica una hora en null.
  expect(
    horarioEstructurado([
      { dia: 'lunes', abre: '09:00', cierra: null },
      { dia: 'martes', abre: '09:00', cierra: '12:00' },
      { dia: 'miércoles', abre: null, cierra: '12:00' },
    ]),
  ).toEqual([entrada('09:00', '12:00', ['Tuesday'])]);
});

test('D4. horarioEstructurado rechaza un día mal escrito en vez de publicarlo sin nombre', () => {
  expect(() =>
    horarioEstructurado([
      { dia: 'martes', abre: '09:00', cierra: '19:30' },
      { dia: 'miercoles', abre: '09:00', cierra: '19:30' },
    ]),
  ).toThrow(new Error('El horario trae un día que no existe: "miercoles".'));
  // También un día cerrado: si no, el error quedaría escondido.
  expect(() => horarioEstructurado([{ dia: 'luness', abre: null, cierra: null }])).toThrow(
    new Error('El horario trae un día que no existe: "luness".'),
  );
});

test('D5. Todas las páginas enlazan los dos íconos, con su tipo y su medida real, y el color del tema', async ({
  page,
  request,
}) => {
  for (const pagina of paginasPublicadas()) {
    const html = leer(pagina);
    for (const etiqueta of [
      '<link rel="icon" type="image/png" sizes="96x96" href="/icono.png">',
      '<link rel="apple-touch-icon" sizes="180x180" href="/icono-apple.png">',
      '<meta name="theme-color" content="#17362a">',
    ]) {
      expect(html.split(etiqueta), `${pagina}: ${etiqueta}`).toHaveLength(2);
    }
  }

  for (const [ruta, lado] of [
    ['/icono.png', 96],
    ['/icono-apple.png', 180],
  ] as const) {
    const respuesta = await request.get(ruta);
    expect(respuesta.status(), ruta).toBe(200);
    expect(respuesta.headers()['content-type'], ruta).toBe('image/png');
    const { format, width, height } = await sharp(await respuesta.body()).metadata();
    expect({ format, width, height }, ruta).toEqual({ format: 'png', width: lado, height: lado });
  }

  // El color está escrito a mano en la etiqueta: debe seguir siendo el del sitio.
  await page.goto('/');
  const primario = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-primario').trim(),
  );
  expect(primario).toBe('#17362a');
});

test('D6. La portada trae la imagen para redes con sus medidas reales, su alt y el nombre del sitio', async ({
  page,
  request,
}) => {
  await page.goto('/');
  for (const [selector, contenido] of [
    ['meta[property="og:image"]', 'https://ejemplo.com/redes.jpg'],
    ['meta[property="og:image:width"]', '1200'],
    ['meta[property="og:image:height"]', '630'],
    ['meta[property="og:image:alt"]', ALT],
    ['meta[property="og:site_name"]', 'Barbería Bahareque'],
    ['meta[name="twitter:card"]', 'summary_large_image'],
  ]) {
    await expect(page.locator(selector), selector).toHaveCount(1);
    await expect(page.locator(selector), selector).toHaveAttribute('content', contenido);
  }

  const respuesta = await request.get('/redes.jpg');
  expect(respuesta.status()).toBe(200);
  expect(respuesta.headers()['content-type']).toBe('image/jpeg');
  const { format, width, height } = await sharp(await respuesta.body()).metadata();
  expect({ format, width, height }).toEqual({ format: 'jpeg', width: 1200, height: 630 });
});

test('D7. Las páginas sin imagen no traen ninguna etiqueta de imagen, pero sí el nombre del sitio', () => {
  const sinImagen = paginasPublicadas().filter(
    (pagina) => pagina !== 'index.html' && pagina !== 'prueba-jsonld/index.html',
  );
  for (const pagina of sinImagen) {
    const html = leer(pagina);
    expect(html, pagina).not.toContain('og:image');
    expect(html, pagina).toContain('<meta name="twitter:card" content="summary">');
    expect(html, pagina).toContain('<meta property="og:site_name" content="Barbería Bahareque">');
  }
});

test('D8. Con la CSP de _headers la portada carga sin errores ni recursos bloqueados', async ({
  page,
}) => {
  const csp = /Content-Security-Policy: (.+)/.exec(readFileSync('public/_headers', 'utf8'))![1];
  const errores: string[] = [];
  page.on('console', (mensaje) => {
    if (mensaje.type() === 'error') errores.push(mensaje.text());
  });
  page.on('pageerror', (error) => errores.push(error.message));
  await page.route('http://localhost:4321/', async (ruta) => {
    const respuesta = await ruta.fetch();
    await ruta.fulfill({
      response: respuesta,
      headers: { ...respuesta.headers(), 'content-security-policy': csp.trim() },
    });
  });
  for (const [width, height] of [
    [360, 640],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const respuesta = await page.goto('/', { waitUntil: 'networkidle' });
    expect(respuesta!.headers()['content-security-policy']).toContain("script-src 'self'");
    expect(errores, `${width}x${height}`).toEqual([]);
  }
});

test('D9. Cambiar los datos en negocio.ts cambia el JSON-LD, y un < en ellos no abre una etiqueta', () => {
  test.setTimeout(180_000);
  const base = path.resolve('test-results');
  mkdirSync(base, { recursive: true });
  const temporal = mkdtempSync(path.join(base, 'datos-'));
  // borrarCopia solo limpia una carpeta con este nombre.
  const copia = path.join(temporal, '.cliente-simulado');
  try {
    mkdirSync(copia);
    copiarArchivos(process.cwd(), copia);
    enlazarNodeModules(path.resolve('node_modules'), path.join(copia, 'node_modules'));
    const datos = path.join(copia, 'src', 'lib', 'negocio.ts');
    const original = readFileSync(datos, 'utf8');

    const compilarCon = (cambios: Array<[string, string]>) => {
      let texto = original;
      for (const [antes, despues] of cambios) {
        expect(texto.split(antes), antes).toHaveLength(2);
        texto = texto.replace(antes, () => despues);
      }
      writeFileSync(datos, texto);
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [path.join('node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--outDir', 'dist'],
        {
          cwd: copia,
          env: { ...process.env, SITIO_URL: 'https://otro.co' },
          encoding: 'utf8',
          timeout: 60_000,
        },
      );
      expect(status, `${stdout}\n${stderr}`).toBe(0);
      return readFileSync(path.join(copia, 'dist', 'index.html'), 'utf8');
    };

    const cambiada = jsonLd(
      compilarCon([
        ['precio: 8000,', 'precio: 9500,'],
        ['precio: 18000,', 'precio: 17000,'],
        ['precio: 32000,', 'precio: 105000,'],
        [
          "{ dia: 'sábado', abre: '09:00', cierra: '19:30' }",
          "{ dia: 'sábado', abre: '08:00', cierra: '17:00' }",
        ],
        ["direccion: 'Calle 00 # 00-00, barrio de ejemplo'", "direccion: 'Carrera 5 # 10-20'"],
        ['SITIO_DE_MUESTRA = true', 'SITIO_DE_MUESTRA = false'],
      ]),
    );
    expect(cambiada).toEqual({
      ...FICHA,
      description: 'Barbería en Neiva con turno por WhatsApp.',
      url: 'https://otro.co/',
      image: 'https://otro.co/redes.jpg',
      priceRange: '$9.500 a $105.000',
      address: { ...FICHA.address, streetAddress: 'Carrera 5 # 10-20' },
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          opens: '09:00',
          closes: '19:30',
          dayOfWeek: ['Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        },
        {
          '@type': 'OpeningHoursSpecification',
          opens: '08:00',
          closes: '17:00',
          dayOfWeek: ['Saturday'],
        },
        FICHA.openingHoursSpecification[1],
      ],
      makesOffer: [
        oferta('Corte', 20000),
        oferta('Corte y barba', 105000),
        oferta('Barba', 15000),
        oferta('Corte de niño', 17000),
        oferta('Cejas', 9500),
      ],
    });

    const ataque = '</script><script>alert(1)</script><!--';
    const html = compilarCon([['Calle 00 # 00-00, barrio de ejemplo', ataque]]);
    expect(html).not.toContain('<script>alert(1)');
    expect(jsonLd(html)).toEqual({
      ...FICHA,
      url: 'https://otro.co/',
      image: 'https://otro.co/redes.jpg',
      address: { ...FICHA.address, streetAddress: ataque },
    });
  } finally {
    borrarCopia(temporal);
    rmSync(temporal, { recursive: true, force: true });
  }
});
