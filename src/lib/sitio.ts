const valorDemo = process.env.SITIO_DEMO ?? '';

if (valorDemo !== '' && valorDemo !== '0' && valorDemo !== '1') {
  console.warn(
    `Aviso: SITIO_DEMO="${valorDemo}" no es un valor reconocido; se ignora.`,
  );
}

export const esDemo: boolean = valorDemo === '1';
