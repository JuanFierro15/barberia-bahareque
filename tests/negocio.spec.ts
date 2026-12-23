import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { configuracionSeo } from '../src/lib/configuracion-seo.ts';
import {
  SITIO_DE_MUESTRA,
  enlaceWhatsApp,
  formatoPesos,
  horario,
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

test('N6. La portada trae el título, la descripción, el h1, el párrafo y el enlace para apartar turno', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page).toHaveTitle('Barbería en Neiva con turno por WhatsApp | Bahareque');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    'Barbería en Neiva: corte, barba, cejas y corte de niño. Escríbenos por WhatsApp, te decimos cuántos hay antes y te apartamos el turno.',
  );
  // Los tres textos son todo lo que hay en main: nada de reseñas, esperas ni mapa.
  await expect(page.locator('main > *')).toHaveText([
    'Barbería en Neiva con turno por WhatsApp',
    'Escríbenos, te decimos cuántos hay antes y te apartamos el turno.',
    'Apartar turno por WhatsApp',
  ]);
  await expect(page.locator('main h1')).toHaveText('Barbería en Neiva con turno por WhatsApp');

  const enlace = page.getByRole('link', { name: 'Apartar turno por WhatsApp', exact: true });
  await expect(enlace).toHaveAttribute(
    'href',
    'https://wa.me/573000000000?text=Hola%2C%20quiero%20apartar%20un%20turno.%20%C2%BFCu%C3%A1ntos%20hay%20antes%3F',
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

test('N8. Ninguna página publicada trae un formulario ni queda su componente', () => {
  const paginas = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((archivo) =>
    archivo.endsWith('.html'),
  );
  expect(paginas).toContain('index.html');
  for (const pagina of paginas) {
    expect(readFileSync(path.join(DIST, pagina), 'utf8'), pagina).not.toMatch(
      /<(?:form|input|select|textarea)\b/i,
    );
  }
  expect(existsSync(path.resolve('src/components/formulario'))).toBe(false);
  expect(existsSync(path.resolve('src/lib/opciones-formulario.ts'))).toBe(false);
});
