// Configuración de SEO del sitio: la revisión del build valida con estos tres
// campos el h1 y el título de la página de inicio.
export interface ConfiguracionSeo {
  /** Servicio principal del negocio, en palabras que la gente busca. */
  servicio: string;
  /** Otras formas aceptadas del mismo servicio. */
  variantes: string[];
  /** Ciudad del negocio, o null si no es un negocio local. */
  ciudad: string | null;
}

export const configuracionSeo: ConfiguracionSeo = {
  servicio: 'barbería',
  variantes: ['barbero', 'corte de cabello', 'corte de pelo'],
  ciudad: 'Neiva',
};
