import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { configuracionSeo } from '../src/lib/configuracion-seo.ts';
import {
  SITIO_DE_MUESTRA,
  enlaceWhatsApp,
  formatoHora,
  formatoPesos,
  horario,
  horarioAgrupado,
  negocio,
  servicios,
} from '../src/lib/negocio.ts';

const DIST = path.resolve(process.cwd(), 'dist-pruebas');
const AVISO = 'Sitio de muestra de Pharos Dev, negocio ficticio';
const RUTAS_CON_PIE = [
  '/',
  '/legal/terminos/',
  '/legal/datos-personales/',
  '/legal/cookies/',
  '/legal/reembolso/',
];

test('N1. Los datos del negocio son los de la barbería y el sitio es de muestra', () => {
  expect(negocio).toEqual({
    nombre: 'Barbería Bahareque',
    whatsapp: '573000000000',
    whatsappVisible: '300 000 0000',
    direccion: 'Calle 00 # 00-00, barrio de ejemplo',
    ciudad: 'Neiva',
    departamento: 'Huila',
  });
  expect(SITIO_DE_MUESTRA).toBe(true);
  expect(configuracionSeo).toEqual({
    servicio: 'barbería',
    variantes: ['barbero', 'corte de cabello', 'corte de pelo'],
    ciudad: 'Neiva',
  });
});

test('N2. El horario trae los siete días de lunes a domingo, con el lunes cerrado', () => {
  expect(horario).toEqual([
    { dia: 'lunes', abre: null, cierra: null },
    { dia: 'martes', abre: '09:00', cierra: '19:30' },
    { dia: 'miércoles', abre: '09:00', cierra: '19:30' },
    { dia: 'jueves', abre: '09:00', cierra: '19:30' },
    { dia: 'viernes', abre: '09:00', cierra: '19:30' },
    { dia: 'sábado', abre: '09:00', cierra: '19:30' },
    { dia: 'domingo', abre: '09:00', cierra: '13:00' },
  ]);
});

test('N3. Los cinco servicios salen en su orden con precio, minutos y detalle', () => {
  expect(servicios).toEqual([
    { id: 'corte', nombre: 'Corte', precio: 20000, minutos: 40, detalle: null },
    { id: 'corte-y-barba', nombre: 'Corte y barba', precio: 32000, minutos: 60, detalle: null },
    { id: 'barba', nombre: 'Barba', precio: 15000, minutos: 25, detalle: null },
    {
      id: 'corte-de-nino',
      nombre: 'Corte de niño',
      precio: 18000,
      minutos: 40,
      detalle: 'hasta 10 años',
    },
    { id: 'cejas', nombre: 'Cejas', precio: 8000, minutos: 10, detalle: null },
  ]);
});

test('N4. enlaceWhatsApp codifica tildes, ¿, &, # y saltos de línea, y el mensaje se recupera entero', () => {
  const mensaje = '¿Mañana & tarde?\nTurno #2 más café';
  const enlace = enlaceWhatsApp(mensaje);
  expect(enlace).toBe(
    'https://wa.me/573000000000?text=%C2%BFMa%C3%B1ana%20%26%20tarde%3F%0ATurno%20%232%20m%C3%A1s%20caf%C3%A9',
  );
  const url = new URL(enlace);
  expect(url.searchParams.get('text')).toBe(mensaje);
  expect([...url.searchParams.keys()]).toEqual(['text']);
  expect(url.hash).toBe('');
  expect(enlaceWhatsApp('')).toBe('https://wa.me/573000000000?text=');
});

test('N5. formatoPesos separa los miles con punto, sin espacio ni decimales', () => {
  const casos: Array<[number, string]> = [
    [0, '$0'],
    [999, '$999'],
    [1000, '$1.000'],
    [8000, '$8.000'],
    [20000, '$20.000'],
    [1250000, '$1.250.000'],
  ];
  for (const [valor, esperado] of casos) {
    expect(formatoPesos(valor), String(valor)).toBe(esperado);
  }
});

test('N6. La portada trae el título, la descripción, el h1, el párrafo y el botón para pedir turno', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page).toHaveTitle('Barbería en Neiva con turno por WhatsApp | Bahareque');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Barbería en Neiva: corte, barba, cejas y corte de niño, con los precios a la vista. Pide tu turno por WhatsApp y te confirmamos la hora.',
  );
  await expect(page.locator('main h1')).toHaveText('La barbería de Neiva donde nadie te afana');
  await expect(page.locator('.portada__letrero p')).toHaveText(
    'Siéntate, conversa o quédate en silencio. Escríbenos y te apartamos el turno.',
  );

  const enlace = page
    .locator('.portada')
    .getByRole('link', { name: 'Pedir turno por WhatsApp', exact: true });
  await expect(enlace).toHaveAttribute(
    'href',
    'https://wa.me/573000000000?text=Hola%2C%20quiero%20pedir%20un%20turno.',
  );
  await expect(enlace).toHaveAttribute('target', '_blank');
  await expect(enlace).toHaveAttribute('rel', 'noopener');
  const caja = await enlace.boundingBox();
  expect(caja).not.toBeNull();
  expect(caja!.height).toBeGreaterThanOrEqual(44);
});

test('N7. El pie de la portada y de cada página legal muestra una vez el aviso de sitio de muestra', async ({
  page,
}) => {
  for (const ruta of RUTAS_CON_PIE) {
    const respuesta = await page.goto(ruta);
    expect(respuesta?.status(), ruta).toBe(200);
    await expect(page.getByText(AVISO), ruta).toHaveCount(1);
    const aviso = page.locator('footer.pie p').getByText(AVISO, { exact: true });
    await expect(aviso, ruta).toBeVisible();
  }
});

test('N13. Los textos legales no hablan de un formulario que el sitio no tiene', () => {
  for (const documento of ['aviso-privacidad', 'cookies', 'datos-personales', 'reembolso', 'terminos']) {
    const texto = readFileSync(path.resolve('src/content/legal', documento, 'v1.md'), 'utf8')
      .replace(/\s+/g, ' ')
      .replaceAll('Este sitio no tiene formulario', '');
    expect(texto.length, documento).toBeGreaterThan(200);
    expect(texto, documento).not.toMatch(/formulario|marcas la casilla|encargados? del tratamiento/i);
  }
});

test('N8. Ninguna página publicada trae un formulario ni queda su componente', () => {
  const paginas = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((archivo) =>
    archivo.endsWith('.html'),
  );
  expect(paginas).toContain('index.html');
  for (const pagina of paginas) {
    let html = readFileSync(path.join(DIST, pagina), 'utf8');
    if (pagina === 'index.html') {
      // Lo único permitido son los <select> de "Arma tu turno".
      const seccion = /<section\b[^>]*\bid="arma-tu-turno"[\s\S]*?<\/section>/.exec(html)![0];
      expect(seccion).not.toMatch(/<(?:form|input|textarea)\b/i);
      html = html.replace(seccion, '');
    }
    expect(html, pagina).not.toMatch(/<(?:form|input|select|textarea)\b/i);
  }
  expect(existsSync(path.resolve('src/components/formulario'))).toBe(false);
  expect(existsSync(path.resolve('src/lib/opciones-formulario.ts'))).toBe(false);
});

test('N9. formatoHora pasa de 24 horas a a. m. y p. m., con la medianoche y el mediodía en 12', () => {
  const casos: Array<[string, string]> = [
    ['00:00', '12:00 a. m.'],
    ['00:05', '12:05 a. m.'],
    ['09:00', '9:00 a. m.'],
    ['11:59', '11:59 a. m.'],
    ['12:00', '12:00 p. m.'],
    ['13:00', '1:00 p. m.'],
    ['19:30', '7:30 p. m.'],
    ['23:59', '11:59 p. m.'],
  ];
  for (const [hora, esperado] of casos) {
    expect(formatoHora(hora), hora).toBe(esperado);
  }
});

test('N10. horarioAgrupado sin argumentos da las tres filas de la barbería', () => {
  expect(horarioAgrupado()).toEqual([
    { dias: 'Martes a sábado', horas: '9:00 a. m. a 7:30 p. m.' },
    { dias: 'Domingo', horas: '9:00 a. m. a 1:00 p. m.' },
    { dias: 'Lunes', horas: 'Cerrado' },
  ]);
});

test('N11. horarioAgrupado une solo los días seguidos con las mismas horas y deja los cerrados al final', () => {
  const SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  // Una letra por día: M de 8 a 12, T de 14 a 18:30, L de 8 a 18:30 y un punto si está cerrado.
  const HORAS: Record<string, [string | null, string | null]> = {
    M: ['08:00', '12:00'],
    T: ['14:00', '18:30'],
    L: ['08:00', '18:30'],
    '.': [null, null],
  };
  const semana = (letras: string) =>
    [...letras].map((letra, i) => ({
      dia: SEMANA[i],
      abre: HORAS[letra][0],
      cierra: HORAS[letra][1],
    }));
  const manana = '8:00 a. m. a 12:00 p. m.';
  const tarde = '2:00 p. m. a 6:30 p. m.';
  const largo = '8:00 a. m. a 6:30 p. m.';

  const casos: Array<[string, Array<{ dias: string; horas: string }>]> = [
    ['M', [{ dias: 'Lunes', horas: manana }]],
    [
      '.....MM',
      [
        { dias: 'Sábado y domingo', horas: manana },
        { dias: 'Lunes a viernes', horas: 'Cerrado' },
      ],
    ],
    [
      '..TTT..',
      [
        { dias: 'Miércoles a viernes', horas: tarde },
        { dias: 'Lunes y martes', horas: 'Cerrado' },
        { dias: 'Sábado y domingo', horas: 'Cerrado' },
      ],
    ],
    [
      'MM.MMM.',
      [
        { dias: 'Lunes y martes', horas: manana },
        { dias: 'Jueves a sábado', horas: manana },
        { dias: 'Miércoles', horas: 'Cerrado' },
        { dias: 'Domingo', horas: 'Cerrado' },
      ],
    ],
    // Coincide solo la hora de abrir, o solo la de cerrar: no se unen.
    [
      'MLTLLLL',
      [
        { dias: 'Lunes', horas: manana },
        { dias: 'Martes', horas: largo },
        { dias: 'Miércoles', horas: tarde },
        { dias: 'Jueves a domingo', horas: largo },
      ],
    ],
    ['.......', [{ dias: 'Lunes a domingo', horas: 'Cerrado' }]],
    ['TTTTTTT', [{ dias: 'Lunes a domingo', horas: tarde }]],
    ['', []],
  ];
  for (const [letras, esperado] of casos) {
    expect(horarioAgrupado(semana(letras)), letras).toEqual(esperado);
  }
});

test('N12. horarioAgrupado rechaza un día con una sola hora, en vez de mostrarlo cerrado', () => {
  const lunes = { dia: 'lunes', abre: '08:00', cierra: '18:00' };
  expect(() =>
    horarioAgrupado([lunes, { dia: 'martes', abre: null, cierra: '18:00' }]),
  ).toThrow(new Error('Al horario del martes le falta la hora de abrir.'));
  expect(() =>
    horarioAgrupado([lunes, { dia: 'martes', abre: '08:00', cierra: null }]),
  ).toThrow(new Error('Al horario del martes le falta la hora de cerrar.'));
});
