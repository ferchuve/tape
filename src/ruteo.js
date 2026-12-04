/**
 * Motor de rutas de recolección.
 *
 * Problema: desde un depósito salen N recolectores (cada uno con capacidad en kg
 * y un máximo de paradas). Hay que visitar todos los puntos del día recorriendo
 * la menor distancia posible.
 *
 * Método:
 *  1. Ahorros de Clarke-Wright: arma las rutas uniendo puntos que conviene
 *     visitar juntos, respetando capacidad y paradas.
 *  2. Si sobran rutas (más rutas que recolectores), se fusionan las de menor carga.
 *  3. 2-opt sobre cada ruta: deshace cruces hasta que no haya mejora.
 *
 * Las distancias son en línea recta (haversine) multiplicadas por un factor de
 * calle (1,3 por defecto), o una matriz propia (por ejemplo de OSRM).
 */

const R_TIERRA_KM = 6371.0088;

/** Distancia en km entre dos puntos {lat, lng}. */
export function haversine(a, b) {
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_TIERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Matriz de distancias (km). El índice 0 es el depósito. */
export function matrizDistancias(puntos, { factorCalle = 1.3 } = {}) {
  const n = puntos.length;
  const m = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = haversine(puntos[i], puntos[j]) * factorCalle;
      m[i][j] = d;
      m[j][i] = d;
    }
  }
  return m;
}

/** Largo de una ruta [0, a, b, ..., 0] según la matriz. */
export function largoRuta(ruta, m) {
  let total = 0;
  for (let i = 0; i < ruta.length - 1; i++) total += m[ruta[i]][ruta[i + 1]];
  return total;
}

/** ¿La matriz es simétrica (ida = vuelta)? Las matrices por calle no lo son. */
function esSimetrica(m) {
  for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) if (Math.abs(m[i][j] - m[j][i]) > 1e-9) return false;
  return true;
}

/**
 * Mejora una ruta cerrada (empieza y termina en 0) con 2-opt.
 * Con matrices asimétricas (calles de una mano) recalcula el tramo invertido completo.
 */
export function dosOpt(ruta, m) {
  const r = ruta.slice();
  const simetrica = esSimetrica(m);
  const tramo = (a, b) => { let t = 0; for (let x = a; x < b; x++) t += m[r[x]][r[x + 1]]; return t; };
  const tramoInvertido = (a, b) => { let t = 0; for (let x = b; x > a; x--) t += m[r[x]][r[x - 1]]; return t; };
  let mejoro = true;
  while (mejoro) {
    mejoro = false;
    for (let i = 1; i < r.length - 2; i++) {
      for (let k = i + 1; k < r.length - 1; k++) {
        let antes = m[r[i - 1]][r[i]] + m[r[k]][r[k + 1]];
        let despues = m[r[i - 1]][r[k]] + m[r[i]][r[k + 1]];
        if (!simetrica) { antes += tramo(i, k); despues += tramoInvertido(i, k); }
        if (despues + 1e-9 < antes) {
          const inv = r.slice(i, k + 1).reverse();
          r.splice(i, inv.length, ...inv);
          mejoro = true;
        }
      }
    }
  }
  return r;
}

function ahorrosClarkeWright(n, m, demanda, capacidad, maxParadas) {
  // Cada cliente arranca en su propia ruta.
  const rutaDe = new Array(n);
  const rutas = new Map();
  for (let i = 1; i < n; i++) {
    rutas.set(i, { paradas: [i], carga: demanda[i] });
    rutaDe[i] = i;
  }
  const ahorros = [];
  for (let i = 1; i < n; i++) {
    for (let j = i + 1; j < n; j++) ahorros.push([m[0][i] + m[0][j] - m[i][j], i, j]);
  }
  ahorros.sort((x, y) => y[0] - x[0]);

  for (const [ahorro, i, j] of ahorros) {
    if (ahorro <= 0) break;
    const ri = rutaDe[i];
    const rj = rutaDe[j];
    if (ri === rj) continue;
    const A = rutas.get(ri);
    const B = rutas.get(rj);
    if (A.carga + B.carga > capacidad || A.paradas.length + B.paradas.length > maxParadas) continue;
    // Solo se unen extremos de ruta: i al final de A / inicio de A, j al inicio/final de B.
    const iFin = A.paradas[A.paradas.length - 1] === i;
    const iIni = A.paradas[0] === i;
    const jIni = B.paradas[0] === j;
    const jFin = B.paradas[B.paradas.length - 1] === j;
    let unida = null;
    if (iFin && jIni) unida = [...A.paradas, ...B.paradas];
    else if (iIni && jFin) unida = [...B.paradas, ...A.paradas];
    else if (iFin && jFin) unida = [...A.paradas, ...B.paradas.slice().reverse()];
    else if (iIni && jIni) unida = [...A.paradas.slice().reverse(), ...B.paradas];
    if (!unida) continue;
    rutas.set(ri, { paradas: unida, carga: A.carga + B.carga });
    rutas.delete(rj);
    for (const p of unida) rutaDe[p] = ri;
  }
  return [...rutas.values()];
}

/**
 * Arma las rutas de recolección del día.
 *
 * @param {object} opciones
 * @param {{lat:number,lng:number,nombre?:string}} opciones.deposito
 * @param {{lat:number,lng:number,nombre?:string,kg?:number}[]} opciones.puntos
 * @param {number} [opciones.recolectores=1]  vehículos disponibles
 * @param {number} [opciones.capacidadKg=Infinity]
 * @param {number} [opciones.maxParadas=Infinity]  paradas máximas por ruta
 * @param {number} [opciones.factorCalle=1.3]
 * @param {number[][]} [opciones.matriz]  matriz propia (incluye el depósito en 0)
 * @param {number[][]} [opciones.matrizKm]  si `matriz` está en minutos, la matriz de km para informar
 * @param {number} [opciones.minutosPorParada=0]  tiempo de atención en cada parada
 * @param {boolean} [opciones.repartir=true]  sin límites de carga ni paradas, reparte las
 *   paradas en forma pareja entre los recolectores en vez de mandar todo a uno solo
 * @returns {{rutas: {paradas:number[], orden:object[], km:number, kg:number}[], kmTotal:number, sinAsignar:object[], advertencias:string[]}}
 */
export function planificarRutas({
  deposito, puntos, recolectores = 1, capacidadKg = Infinity, maxParadas = Infinity,
  factorCalle = 1.3, matriz, matrizKm, minutosPorParada = 0, repartir = true,
}) {
  if (!deposito || !Number.isFinite(deposito.lat) || !Number.isFinite(deposito.lng)) throw new Error('Falta el depósito con lat/lng');
  if (!Array.isArray(puntos)) throw new Error('puntos debe ser una lista');
  if (!(recolectores >= 1)) throw new Error('Tiene que haber al menos un recolector');
  const advertencias = [];
  const todos = [deposito, ...puntos];
  const m = matriz ?? matrizDistancias(todos, { factorCalle });
  const n = todos.length;
  if (n === 1) return { rutas: [], kmTotal: 0, sinAsignar: [], advertencias };

  const demanda = todos.map((p, i) => (i === 0 ? 0 : Number(p.kg) || 0));
  const sinAsignar = [];
  for (let i = 1; i < n; i++) {
    if (demanda[i] > capacidadKg) {
      sinAsignar.push(puntos[i - 1]);
      advertencias.push(`"${puntos[i - 1].nombre ?? `Punto ${i}`}" pesa ${demanda[i]} kg y supera la capacidad (${capacidadKg} kg).`);
    }
  }
  const excluidos = new Set(sinAsignar.map((p) => puntos.indexOf(p) + 1));
  // Se trabaja sobre los índices válidos, re-mapeando a una submatriz.
  const indices = [0, ...Array.from({ length: n - 1 }, (_, k) => k + 1).filter((i) => !excluidos.has(i))];
  const grande = 1e9; // tramos imposibles (sin camino) cuentan como muy caros
  const sub = indices.map((i) => indices.map((j) => (Number.isFinite(m[i][j]) ? m[i][j] : grande)));
  const subKm = matrizKm ? indices.map((i) => indices.map((j) => matrizKm[i][j])) : null;
  const subDemanda = indices.map((i) => demanda[i]);

  let topeParadas = maxParadas;
  if (repartir && recolectores > 1 && !Number.isFinite(capacidadKg) && !Number.isFinite(maxParadas)) {
    topeParadas = Math.ceil((indices.length - 1) / recolectores);
  }
  let rutas = ahorrosClarkeWright(indices.length, sub, subDemanda, capacidadKg, topeParadas);

  // Si hay más rutas que recolectores, se fusionan las de menor carga mientras se pueda.
  rutas.sort((a, b) => a.carga - b.carga);
  while (rutas.length > recolectores) {
    let hecho = false;
    for (let a = 0; a < rutas.length && !hecho; a++) {
      for (let b = a + 1; b < rutas.length && !hecho; b++) {
        const A = rutas[a];
        const B = rutas[b];
        if (A.carga + B.carga <= capacidadKg && A.paradas.length + B.paradas.length <= maxParadas) {
          rutas[b] = { paradas: [...B.paradas, ...A.paradas], carga: A.carga + B.carga };
          rutas.splice(a, 1);
          hecho = true;
        }
      }
    }
    if (!hecho) {
      advertencias.push(`Con ${recolectores} recolector(es) no alcanza la capacidad: hacen falta ${rutas.length} viajes. Cada recolector puede hacer más de una vuelta.`);
      break;
    }
    rutas.sort((a, b) => a.carga - b.carga);
  }

  const resultado = rutas.map((r) => {
    const mejorada = dosOpt([0, ...r.paradas, 0], sub);
    const paradas = mejorada.slice(1, -1).map((k) => indices[k] - 1); // índices en `puntos`
    const costo = largoRuta(mejorada, sub);
    return {
      paradas,
      orden: paradas.map((k) => puntos[k]),
      km: subKm ? largoRuta(mejorada, subKm) : costo,
      minutos: subKm ? costo + paradas.length * minutosPorParada : null,
      kg: r.carga,
    };
  });
  resultado.sort((a, b) => (b.minutos ?? b.km) - (a.minutos ?? a.km));
  return {
    rutas: resultado,
    kmTotal: resultado.reduce((s, r) => s + r.km, 0),
    minutosTotal: subKm ? resultado.reduce((s, r) => s + r.minutos, 0) : null,
    sinAsignar,
    advertencias,
  };
}

/** Link de Google Maps con la ruta (máx. ~10 paradas intermedias por limitación de Google). */
export function linkGoogleMaps(deposito, orden) {
  const c = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const paradas = orden.slice(0, 9).map(c).join('|');
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('origin', c(deposito));
  url.searchParams.set('destination', c(deposito));
  if (paradas) url.searchParams.set('waypoints', paradas);
  url.searchParams.set('travelmode', 'driving');
  return url.toString();
}

/**
 * Interpreta coordenadas pegadas por el usuario: "-25.37, -57.59",
 * o un link de Google Maps con "@-25.37,-57.59" o "q=-25.37,-57.59".
 */
export function leerCoordenadas(texto) {
  const t = String(texto ?? '');
  const patrones = [/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /[?&](?:q|query|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/];
  for (const p of patrones) {
    const m = p.exec(t);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}
