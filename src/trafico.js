/**
 * Hora pico: zonas donde el tránsito se pone lento en ciertos horarios.
 *
 * No es tráfico en vivo. Cada zona es un círculo (centro + radio) con un
 * factor de demora y sus horarios. Si un tramo empieza, termina o pasa por
 * el medio de una zona activa a la hora de salida, su tiempo se multiplica
 * por el factor. Así el optimizador evita meterse al centro a las 18:00 cuando
 * hay otra opción.
 */
import { haversine } from './ruteo.js';

/**
 * Zonas sugeridas para Gran Asunción. Son una aproximación para arrancar:
 * conviene ajustarlas con la experiencia de los choferes.
 */
export const ZONAS_SUGERIDAS = [
  { id: 'z-centro', nombre: 'Microcentro de Asunción', lat: -25.2840, lng: -57.6370, radioKm: 1.6, factor: 1.8, horarios: [['06:30', '08:30'], ['11:30', '13:30'], ['17:00', '19:30']], activa: true },
  { id: 'z-mcal', nombre: 'Mcal. López / Villa Morra', lat: -25.2950, lng: -57.5880, radioKm: 1.8, factor: 1.6, horarios: [['06:30', '08:30'], ['17:00', '19:30']], activa: true },
  { id: 'z-sanlo', nombre: 'Centro de San Lorenzo', lat: -25.3400, lng: -57.5090, radioKm: 1.3, factor: 1.6, horarios: [['06:30', '08:30'], ['17:00', '19:30']], activa: true },
  { id: 'z-luque', nombre: 'Centro de Luque', lat: -25.2670, lng: -57.4870, radioKm: 1.0, factor: 1.5, horarios: [['06:30', '08:30'], ['17:00', '19:00']], activa: true },
  { id: 'z-accsur', nombre: 'Acceso Sur (Ñemby / San Antonio)', lat: -25.3950, lng: -57.5450, radioKm: 1.5, factor: 1.5, horarios: [['06:00', '08:00'], ['17:00', '19:30']], activa: true },
];

const aMinutos = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** ¿La hora (HH:MM) cae dentro de alguno de los horarios [[desde, hasta], ...]? */
export function enHorario(hora, horarios) {
  const h = aMinutos(hora);
  if (h == null) return false;
  return (horarios ?? []).some(([d, a]) => {
    const desde = aMinutos(d);
    const hasta = aMinutos(a);
    if (desde == null || hasta == null) return false;
    return desde <= hasta ? h >= desde && h < hasta : h >= desde || h < hasta; // cruza medianoche
  });
}

/** Zonas activas a esa hora. */
export function zonasActivas(zonas, hora) {
  return (zonas ?? []).filter((z) => z.activa !== false && z.factor > 1 && enHorario(hora, z.horarios));
}

/** Factor de demora de un tramo a→b (el mayor entre las zonas que toca). */
export function factorTramo(a, b, zonas) {
  if (!zonas.length) return 1;
  const medio = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  let f = 1;
  for (const z of zonas) {
    const toca = [a, b, medio].some((p) => haversine(p, z) <= z.radioKm);
    if (toca && z.factor > f) f = z.factor;
  }
  return f;
}

/** Devuelve una nueva matriz de minutos con la demora de hora pico aplicada. */
export function aplicarHoraPico(minutos, puntos, zonas, hora) {
  const activas = zonasActivas(zonas, hora);
  const n = puntos.length;
  const m = minutos.map((fila) => Array.from(fila));
  if (!activas.length) return { minutos: m, activas };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j) m[i][j] *= factorTramo(puntos[i], puntos[j], activas);
    }
  }
  return { minutos: m, activas };
}

/** Minutos estimados a partir de km, con una velocidad media urbana. */
export function minutosDesdeKm(km, velocidadKmh = 25) {
  return km.map((fila) => Array.from(fila, (d) => (d / velocidadKmh) * 60));
}
