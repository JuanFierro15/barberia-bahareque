// "Arma tu turno": qué se puede escoger y qué mensaje queda escrito. Lo usan el
// componente al compilar y su script en el navegador.
import {
  formatoPesos,
  horario,
  MENSAJE_TURNO,
  type HorarioDia,
  type Servicio,
} from './negocio.ts';

export type Jornada = 'mañana' | 'tarde';

export const JORNADAS: readonly Jornada[] = ['mañana', 'tarde'];

const MEDIODIA = 12 * 60;
const UNA_DE_LA_TARDE = 13 * 60;

function enMinutos(hora: string): number {
  const [horas, minutos] = hora.split(':').map(Number);
  return horas * 60 + minutos;
}

/** Hay mañana si abre antes de las 12:00 y tarde si cierra después de las 13:00. */
export function jornadasDelDia({ abre, cierra }: HorarioDia): Jornada[] {
  if (abre === null || cierra === null) return [];
  const jornadas: Jornada[] = [];
  if (enMinutos(abre) < MEDIODIA) jornadas.push('mañana');
  if (enMinutos(cierra) > UNA_DE_LA_TARDE) jornadas.push('tarde');
  return jornadas;
}

/** Los días en que se puede pedir turno, en el orden de la semana. */
export function diasConTurno(dias: readonly HorarioDia[] = horario): HorarioDia[] {
  return dias.filter((dia) => jornadasDelDia(dia).length > 0);
}

/** El aviso de un día con una sola jornada; vacío si tiene las dos. */
export function avisoDeJornada(dia: HorarioDia): string {
  const jornadas = jornadasDelDia(dia);
  return jornadas.length === 1 ? `El ${dia.dia} solo atendemos en la ${jornadas[0]}.` : '';
}

/** `$18.000, 40 minutos, hasta 10 años` */
export function resumenDelServicio({ precio, minutos, detalle }: Servicio): string {
  return [formatoPesos(precio), `${minutos} minutos`, detalle].filter(Boolean).join(', ');
}

export function mensajeDelTurno(
  { nombre, precio }: Servicio,
  { dia }: HorarioDia,
  jornada: Jornada,
): string {
  return [
    MENSAJE_TURNO,
    `${nombre} (${formatoPesos(precio)}), el ${dia} en la ${jornada}.`,
    '¿A qué hora me pueden atender?',
  ].join('\n');
}
