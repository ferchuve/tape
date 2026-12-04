/**
 * Cálculos de flota: rendimiento, costos, rentabilidad y vencimientos.
 * Funciones puras sobre listas de registros, sin dependencias.
 *
 * Registros:
 *   vehiculo: { id, chapa, modelo, kmActual, vencimientos: [{tipo, fecha}], serviceCadaKm, ultimoServiceKm }
 *   gasto:    { id, vehiculoId, fecha, categoria, monto, litros?, km? }
 *   viaje:    { id, vehiculoId, fecha, cliente, origen, destino, km, ingreso, cobro: 'contado'|'credito', cobrado?: true|'si'|false|'no' }
 */

export const CATEGORIAS_GASTO = ['combustible', 'repuestos', 'aceite', 'neumaticos', 'service', 'chofer', 'peaje', 'seguro', 'otros'];

const enRango = (fecha, desde, hasta) => (!desde || fecha >= desde) && (!hasta || fecha <= hasta);

/** Días entre dos fechas AAAA-MM-DD (b - a). */
export function diasEntre(a, b) {
  const t = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

/** Fecha local de hoy en AAAA-MM-DD. */
export function hoyISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Rendimiento de combustible (km/l) a partir de cargas con odómetro.
 * Usa el método de tanque lleno: km entre la primera y la última carga dividido
 * por los litros cargados después de la primera.
 */
export function rendimientoCombustible(gastos, vehiculoId) {
  const cargas = gastos
    .filter((g) => g.vehiculoId === vehiculoId && g.categoria === 'combustible' && g.litros > 0 && g.km > 0)
    .sort((a, b) => a.km - b.km);
  if (cargas.length < 2) return null;
  const km = cargas[cargas.length - 1].km - cargas[0].km;
  const litros = cargas.slice(1).reduce((s, g) => s + g.litros, 0);
  if (km <= 0 || litros <= 0) return null;
  return { kmPorLitro: km / litros, litrosCada100: (litros / km) * 100, km, litros };
}

/** Resumen económico por vehículo en un período. */
export function resumenVehiculo({ vehiculo, gastos, viajes, desde, hasta }) {
  const g = gastos.filter((x) => x.vehiculoId === vehiculo.id && enRango(x.fecha, desde, hasta));
  const v = viajes.filter((x) => x.vehiculoId === vehiculo.id && enRango(x.fecha, desde, hasta));
  const gastoTotal = g.reduce((s, x) => s + (Number(x.monto) || 0), 0);
  const ingresoTotal = v.reduce((s, x) => s + (Number(x.ingreso) || 0), 0);
  const kmViajes = v.reduce((s, x) => s + (Number(x.km) || 0), 0);
  const porCategoria = Object.fromEntries(CATEGORIAS_GASTO.map((c) => [c, 0]));
  for (const x of g) porCategoria[CATEGORIAS_GASTO.includes(x.categoria) ? x.categoria : 'otros'] += Number(x.monto) || 0;
  const cobrado = (x) => x.cobrado === true || x.cobrado === 'si';
  const porCobrar = v.filter((x) => x.cobro === 'credito' && !cobrado(x)).reduce((s, x) => s + (Number(x.ingreso) || 0), 0);
  return {
    vehiculoId: vehiculo.id,
    chapa: vehiculo.chapa,
    viajes: v.length,
    ingresoTotal,
    gastoTotal,
    resultado: ingresoTotal - gastoTotal,
    margen: ingresoTotal > 0 ? (ingresoTotal - gastoTotal) / ingresoTotal : null,
    kmViajes,
    costoPorKm: kmViajes > 0 ? gastoTotal / kmViajes : null,
    ingresoPorKm: kmViajes > 0 ? ingresoTotal / kmViajes : null,
    porCategoria,
    porCobrar,
    rendimiento: rendimientoCombustible(gastos, vehiculo.id),
  };
}

/**
 * Alertas: documentos por vencer o vencidos y service por kilometraje.
 * @returns {{nivel:'vencido'|'pronto'|'aviso', vehiculoId, chapa, mensaje, dias?:number}[]}
 */
export function alertas(vehiculos, { hoy = hoyISO(), diasAviso = 30, kmAviso = 1000 } = {}) {
  const lista = [];
  for (const v of vehiculos) {
    for (const venc of v.vencimientos ?? []) {
      if (!venc.fecha) continue;
      const dias = diasEntre(hoy, venc.fecha);
      if (dias < 0) lista.push({ nivel: 'vencido', vehiculoId: v.id, chapa: v.chapa, dias, mensaje: `${venc.tipo} vencido hace ${-dias} día${dias === -1 ? '' : 's'}` });
      else if (dias <= diasAviso) lista.push({ nivel: 'pronto', vehiculoId: v.id, chapa: v.chapa, dias, mensaje: dias === 0 ? `${venc.tipo} vence hoy` : `${venc.tipo} vence en ${dias} día${dias === 1 ? '' : 's'}` });
    }
    if (v.serviceCadaKm > 0 && Number.isFinite(v.kmActual) && Number.isFinite(v.ultimoServiceKm)) {
      const faltan = v.ultimoServiceKm + v.serviceCadaKm - v.kmActual;
      if (faltan <= 0) lista.push({ nivel: 'vencido', vehiculoId: v.id, chapa: v.chapa, mensaje: `Service atrasado ${Math.round(-faltan).toLocaleString('es-PY')} km` });
      else if (faltan <= kmAviso) lista.push({ nivel: 'pronto', vehiculoId: v.id, chapa: v.chapa, mensaje: `Service en ${Math.round(faltan).toLocaleString('es-PY')} km` });
    }
  }
  const orden = { vencido: 0, pronto: 1, aviso: 2 };
  return lista.sort((a, b) => orden[a.nivel] - orden[b.nivel] || (a.dias ?? 0) - (b.dias ?? 0));
}

/** Pasa una lista de objetos a CSV (separador ;, como abre Excel en español). */
export function aCSV(filas, columnas) {
  const esc = (v) => {
    const t = v == null ? '' : String(v);
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const cols = columnas ?? [...new Set(filas.flatMap((f) => Object.keys(f)))];
  return [cols.join(';'), ...filas.map((f) => cols.map((c) => esc(f[c])).join(';'))].join('\r\n');
}
