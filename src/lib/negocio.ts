// Datos del negocio: es el único lugar donde se escriben. La barbería es
// ficticia, y también lo son su número de WhatsApp y su dirección.
export const negocio = {
  nombre: 'Barbería Bahareque',
  whatsapp: '573000000000',
  whatsappVisible: '300 000 0000',
  direccion: 'Calle 00 # 00-00, barrio de ejemplo',
  ciudad: 'Neiva',
  departamento: 'Huila',
} as const;

/** Con `true`, ninguna página se indexa y el pie avisa que el negocio es ficticio. */
export const SITIO_DE_MUESTRA = true;

export interface HorarioDia {
  dia: string;
  /** Hora en HH:MM de 24 horas, o null si ese día está cerrado. */
  abre: string | null;
  cierra: string | null;
}

export const horario: readonly HorarioDia[] = [
  { dia: 'lunes', abre: null, cierra: null },
  { dia: 'martes', abre: '09:00', cierra: '19:30' },
  { dia: 'miércoles', abre: '09:00', cierra: '19:30' },
  { dia: 'jueves', abre: '09:00', cierra: '19:30' },
  { dia: 'viernes', abre: '09:00', cierra: '19:30' },
  { dia: 'sábado', abre: '09:00', cierra: '19:30' },
  { dia: 'domingo', abre: '09:00', cierra: '13:00' },
];

/** De `HH:MM` de 24 horas a `9:00 a. m.` */
export function formatoHora(hora: string): string {
  const [horas, minutos] = hora.split(':');
  const valor = Number(horas);
  return `${valor % 12 || 12}:${minutos} ${valor < 12 ? 'a. m.' : 'p. m.'}`;
}

export interface GrupoHorario {
  dias: string;
  horas: string;
}

/**
 * Horario en texto: une los días seguidos con las mismas horas. Primero los
 * abiertos, en el orden de la semana, y después los cerrados.
 */
export function horarioAgrupado(dias: readonly HorarioDia[] = horario): GrupoHorario[] {
  const grupos: Array<{ nombres: string[]; horas: string }> = [];
  for (const dia of dias) {
    const horas = horasDelDia(dia);
    const anterior = grupos.at(-1);
    if (anterior?.horas === horas) anterior.nombres.push(dia.dia);
    else grupos.push({ nombres: [dia.dia], horas });
  }
  return [
    ...grupos.filter(({ horas }) => horas !== CERRADO),
    ...grupos.filter(({ horas }) => horas === CERRADO),
  ].map(({ nombres, horas }) => ({ dias: nombrarDias(nombres), horas }));
}

const CERRADO = 'Cerrado';

/** Un día con una sola de las dos horas detiene el build: no se publica como cerrado. */
function horasDelDia({ dia, abre, cierra }: HorarioDia): string {
  if (abre === null && cierra === null) return CERRADO;
  if (abre === null || cierra === null) {
    throw new Error(`Al horario del ${dia} le falta la hora de ${abre === null ? 'abrir' : 'cerrar'}.`);
  }
  return `${formatoHora(abre)} a ${formatoHora(cierra)}`;
}

function nombrarDias(nombres: string[]): string {
  const primero = nombres[0].charAt(0).toUpperCase() + nombres[0].slice(1);
  if (nombres.length === 1) return primero;
  return `${primero} ${nombres.length === 2 ? 'y' : 'a'} ${nombres.at(-1)}`;
}

export interface Servicio {
  id: string;
  nombre: string;
  /** Precio entero en pesos colombianos. */
  precio: number;
  minutos: number;
  detalle: string | null;
}

export const servicios: readonly Servicio[] = [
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
];

export const MENSAJE_TURNO = 'Hola, quiero pedir un turno.';

export function enlaceWhatsApp(mensaje: string): string {
  return `https://wa.me/${negocio.whatsapp}?text=${encodeURIComponent(mensaje)}`;
}

/** Formato `$20.000` para un valor entero en pesos. */
export function formatoPesos(valor: number): string {
  // Intl con es-CO deja un espacio después de "$".
  return `$${String(valor).replace(/\B(?=(?:\d{3})+$)/g, '.')}`;
}
