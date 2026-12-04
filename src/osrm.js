/**
 * Distancias y tiempos reales por calle con OSRM (Open Source Routing Machine),
 * usando los mapas abiertos de OpenStreetMap. No incluye tráfico en vivo.
 *
 * Por defecto usa el servidor de demostración público de OSRM, pensado para
 * uso liviano. Una empresa con mucho volumen puede instalar su propio OSRM y
 * pasar su dirección en `servidor`.
 */

export const SERVIDOR_OSRM = 'https://router.project-osrm.org';
export const MAX_PUNTOS_OSRM = 100;

const coords = (puntos) => puntos.map((p) => `${Number(p.lng).toFixed(6)},${Number(p.lat).toFixed(6)}`).join(';');

async function pedir(url, { fetchFn = globalThis.fetch, timeoutMs = 15000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`OSRM respondió ${r.status}`);
    const d = await r.json();
    if (d.code !== 'Ok') throw new Error(`OSRM: ${d.message || d.code}`);
    return d;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Matriz de km y minutos por calle entre todos los puntos (índice 0 = depósito).
 * Lanza un error si OSRM no responde o hay demasiados puntos.
 */
export async function matrizOSRM(puntos, { servidor = SERVIDOR_OSRM, fetchFn, timeoutMs } = {}) {
  if (puntos.length > MAX_PUNTOS_OSRM) throw new Error(`OSRM admite hasta ${MAX_PUNTOS_OSRM} puntos por consulta`);
  const url = `${servidor.replace(/\/$/, '')}/table/v1/driving/${coords(puntos)}?annotations=duration,distance`;
  const d = await pedir(url, { fetchFn, timeoutMs });
  const n = puntos.length;
  const km = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => {
    const v = d.distances?.[i]?.[j];
    return v == null ? Infinity : v / 1000;
  }));
  const minutos = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => {
    const v = d.durations?.[i]?.[j];
    return v == null ? Infinity : v / 60;
  }));
  return { km, minutos };
}

/** Trazado por calles de una ruta (lista de [lat, lng]) para dibujarla en el mapa. */
export async function trazadoOSRM(puntos, { servidor = SERVIDOR_OSRM, fetchFn, timeoutMs } = {}) {
  const url = `${servidor.replace(/\/$/, '')}/route/v1/driving/${coords(puntos)}?overview=full&geometries=geojson`;
  const d = await pedir(url, { fetchFn, timeoutMs });
  return d.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
}
