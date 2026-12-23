import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { borrarCopia, copiarArchivos, enlazarNodeModules } from '../scripts/probar-cliente.mjs';

const RAIZ = process.cwd();
const TEST_RESULTS = path.join(RAIZ, 'test-results');
const NOINDEX = '<meta name="robots" content="noindex, nofollow">';
const DOCUMENTOS = ['terminos', 'datos-personales', 'cookies', 'reembolso'];

// Compila sin SITIO_PRUEBAS, como el sitio que se publica.
function compilar(
  raiz: string,
  salida: string,
  demo?: string,
): { estado: number | null; salida: string } {
  const env: Record<string, string | undefined> = {
    ...process.env,
    SITIO_URL: 'https://ejemplo.com',
  };
  for (const clave of [
    'SITIO_DEMO',
    'SITIO_PRUEBAS',
    'SITIO_PRUEBA_SEO',
    'SITIO_FINAL',
    'LEGAL_ORIGEN_PRUEBAS',
  ]) {
    delete env[clave];
  }
  if (demo !== undefined) env.SITIO_DEMO = demo;
  const resultado = spawnSync(
    process.execPath,
    [path.join('node_modules', 'astro', 'bin', 'astro.mjs'), 'build', '--outDir', salida],
    { cwd: raiz, env, encoding: 'utf8', timeout: 120_000 },
  );
  return {
    estado: resultado.status,
    salida: `${resultado.stdout ?? ''}\n${resultado.stderr ?? ''}`,
  };
}

function listarHtml(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((archivo) => archivo.split(path.sep).join('/'))
    .filter((archivo) => archivo.endsWith('.html'));
}

test('M1. Con cualquier SITIO_DEMO todas las páginas llevan noindex, robots.txt no anuncia el sitemap y se conserva el canonical', () => {
  test.setTimeout(300_000);
  const salida = path.join(TEST_RESULTS, 'muestra-indexacion');
  try {
    for (const demo of [undefined, '0', '1', 'true']) {
      const etiqueta = `SITIO_DEMO=${demo ?? 'sin definir'}`;
      rmSync(salida, { recursive: true, force: true });
      const resultado = compilar(RAIZ, 'test-results/muestra-indexacion', demo);
      expect(resultado.estado, `${etiqueta}\n${resultado.salida}`).toBe(0);

      const paginas = listarHtml(salida);
      const vigentes = DOCUMENTOS.map((documento) => `legal/${documento}/index.html`);
      expect(paginas, etiqueta).toEqual(
        expect.arrayContaining(['index.html', '404.html', ...vigentes]),
      );
      for (const pagina of paginas) {
        const html = readFileSync(path.join(salida, pagina), 'utf8');
        expect(html, `${pagina} con ${etiqueta}`).toContain(NOINDEX);
      }
      for (const pagina of ['index.html', ...vigentes]) {
        const html = readFileSync(path.join(salida, pagina), 'utf8');
        const url = `https://ejemplo.com/${pagina.replace('index.html', '')}`;
        expect(html, `${pagina} con ${etiqueta}`).toContain(`<link rel="canonical" href="${url}">`);
        expect(html, `${pagina} con ${etiqueta}`).toContain(
          `<meta property="og:url" content="${url}">`,
        );
      }
      expect(readFileSync(path.join(salida, 'robots.txt'), 'utf8'), etiqueta).toBe(
        'User-agent: *\nAllow: /\n',
      );
    }
  } finally {
    rmSync(salida, { recursive: true, force: true });
  }
});

test('M2. Sin SITIO_DEMO ni SITIO_PRUEBAS, un error de SEO detiene el build y nombra la página y la regla', () => {
  test.setTimeout(300_000);
  mkdirSync(TEST_RESULTS, { recursive: true });
  const base = mkdtempSync(path.join(TEST_RESULTS, 'muestra-seo-'));
  // borrarCopia solo limpia una carpeta con este nombre, y quita los enlaces a
  // node_modules antes de borrar.
  const copia = path.join(base, '.cliente-simulado');
  try {
    mkdirSync(copia);
    copiarArchivos(RAIZ, copia);
    enlazarNodeModules(path.join(RAIZ, 'node_modules'), path.join(copia, 'node_modules'));

    const sano = compilar(copia, 'dist');
    expect(sano.estado, sano.salida).toBe(0);
    const revisadas = /Revisión SEO: (\d+) páginas sin problemas/.exec(sano.salida);
    expect(revisadas, sano.salida).not.toBeNull();
    // Se revisan todas las páginas publicadas menos la 404.
    const publicadas = listarHtml(path.join(copia, 'dist')).filter((p) => p !== '404.html');
    expect(publicadas).toContain('index.html');
    expect(Number(revisadas![1])).toBe(publicadas.length);

    const portada = path.join(copia, 'src', 'components', 'portada', 'Portada.astro');
    const original = readFileSync(portada, 'utf8');
    const h1 = '<h1>En esta barbería de Neiva sabes cuántos hay antes</h1>';
    expect(original).toContain(h1);
    writeFileSync(portada, original.replace(h1, '<h1>En esta barbería sabes cuántos hay antes</h1>'));
    const sinCiudad = compilar(copia, 'dist');
    expect(sinCiudad.estado, sinCiudad.salida).not.toBe(0);
    expect(sinCiudad.salida).toMatch(/^\/: R3 \(.*la ciudad "Neiva"/m);
    expect(sinCiudad.salida).toContain('Revisión SEO: 1 problema(s)');
    writeFileSync(portada, original);

    writeFileSync(
      path.join(copia, 'src', 'pages', 'dos-titulos.astro'),
      [
        '---',
        "import Base from '../layouts/Base.astro';",
        '---',
        `<Base titulo="Página con dos títulos" descripcion="${'d'.repeat(120)}">`,
        '  <main><h1>Primero</h1><h1>Segundo</h1></main>',
        '</Base>',
        '',
      ].join('\n'),
    );
    const dosTitulos = compilar(copia, 'dist');
    expect(dosTitulos.estado, dosTitulos.salida).not.toBe(0);
    expect(dosTitulos.salida).toMatch(/^\/dos-titulos\/?: R1 \(/m);
    expect(dosTitulos.salida).toContain('Revisión SEO: 1 problema(s)');
  } finally {
    borrarCopia(base);
    rmSync(base, { recursive: true, force: true });
  }
});
