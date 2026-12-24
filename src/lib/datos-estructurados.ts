// JSON-LD de la portada: los datos del negocio que leen los buscadores.
import {
  formatoPesos,
  horario,
  negocio,
  servicios,
  SITIO_DE_MUESTRA,
  type HorarioDia,
} from './negocio.ts';

const MONEDA = 'COP';

const DIAS_EN_INGLES: Record<string, string> = {
  lunes: 'Monday',
  martes: 'Tuesday',
  miércoles: 'Wednesday',
  jueves: 'Thursday',
  viernes: 'Friday',
  sábado: 'Saturday',
  domingo: 'Sunday',
};

function diaEnIngles(dia: string): string {
  const nombre = DIAS_EN_INGLES[dia];
  if (nombre === undefined) throw new Error(`El horario trae un día que no existe: "${dia}".`);
  return nombre;
}

/** Una entrada por cada par de horas distinto. Los días cerrados no aparecen. */
export function horarioEstructurado(dias: readonly HorarioDia[] = horario) {
  const grupos = new Map<string, { opens: string; closes: string; dayOfWeek: string[] }>();
  for (const { dia, abre, cierra } of dias) {
    const nombre = diaEnIngles(dia);
    // Un día con una sola hora no llega aquí: horarioAgrupado() detiene el build.
    if (abre === null || cierra === null) continue;
    const clave = `${abre}-${cierra}`;
    const grupo = grupos.get(clave) ?? { opens: abre, closes: cierra, dayOfWeek: [] };
    grupo.dayOfWeek.push(nombre);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].map((grupo) => ({ '@type': 'OpeningHoursSpecification', ...grupo }));
}

/** `imagen` es la ruta de la imagen para redes; sale absoluta contra `sitio`. */
export function datosEstructurados(sitio: URL | undefined, imagen: string): Record<string, unknown> {
  const precios = servicios.map(({ precio }) => precio);
  const descripcion = `Barbería en ${negocio.ciudad} con turno por WhatsApp.`;
  return {
    '@context': 'https://schema.org',
    '@type': 'BarberShop',
    name: negocio.nombre,
    description: SITIO_DE_MUESTRA
      ? `${descripcion} Sitio de muestra: el negocio es ficticio.`
      : descripcion,
    url: new URL('/', sitio).href,
    image: new URL(imagen, sitio).href,
    telephone: `+${negocio.whatsapp}`,
    priceRange: `${formatoPesos(Math.min(...precios))} a ${formatoPesos(Math.max(...precios))}`,
    currenciesAccepted: MONEDA,
    address: {
      '@type': 'PostalAddress',
      streetAddress: negocio.direccion,
      addressLocality: negocio.ciudad,
      addressRegion: negocio.departamento,
      addressCountry: 'CO',
    },
    openingHoursSpecification: horarioEstructurado(),
    makesOffer: servicios.map(({ nombre, precio }) => ({
      '@type': 'Offer',
      price: precio,
      priceCurrency: MONEDA,
      itemOffered: { '@type': 'Service', name: nombre },
    })),
  };
}
