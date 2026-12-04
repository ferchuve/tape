import assert from 'node:assert/strict';
import { test } from 'node:test';

import { alertas, aCSV, diasEntre, rendimientoCombustible, resumenVehiculo } from '../src/flota.js';
import { dosOpt, haversine, largoRuta, leerCoordenadas, linkGoogleMaps, matrizDistancias, planificarRutas } from '../src/ruteo.js';

const DEPOSITO = { lat: -25.3721, lng: -57.5926, nombre: 'Depósito (ejemplo)' };

// Puntos ficticios alrededor de Asunción y Gran Asunción.
const PUNTOS = [
  { nombre: 'A', lat: -25.2867, lng: -57.6470, kg: 120 },
  { nombre: 'B', lat: -25.2970, lng: -57.6000, kg: 80 },
  { nombre: 'C', lat: -25.3400, lng: -57.5200, kg: 200 },
  { nombre: 'D', lat: -25.3900, lng: -57.5500, kg: 60 },
  { nombre: 'E', lat: -25.4200, lng: -57.6200, kg: 150 },
  { nombre: 'F', lat: -25.3300, lng: -57.6300, kg: 90 },
  { nombre: 'G', lat: -25.4500, lng: -57.5300, kg: 110 },
  { nombre: 'H', lat: -25.3100, lng: -57.5700, kg: 70 },
];

test('haversine: Asunción–Encarnación ≈ 280 km en línea recta', () => {
  const d = haversine({ lat: -25.2637, lng: -57.5759 }, { lat: -27.3306, lng: -55.8667 });
  assert.ok(d > 270 && d < 290, `distancia ${d}`);
});

test('2-opt elimina un cruce', () => {
  // Cuadrado: el orden 0-2-1-3 se cruza; 2-opt debe recorrer el perímetro.
  const p = [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 1, lng: 1 }, { lat: 1, lng: 0 }];
  const m = matrizDistancias(p, { factorCalle: 1 });
  const cruzada = [0, 2, 1, 3, 0];
  const mejor = dosOpt(cruzada, m);
  assert.ok(largoRuta(mejor, m) < largoRuta(cruzada, m));
  assert.equal(mejor[0], 0);
  assert.equal(mejor.at(-1), 0);
});

test('un recolector visita todos los puntos una sola vez', () => {
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS });
  assert.equal(plan.rutas.length, 1);
  const visitados = plan.rutas[0].paradas.slice().sort((a, b) => a - b);
  assert.deepEqual(visitados, PUNTOS.map((_, i) => i));
  assert.ok(plan.kmTotal > 0);
});

test('la ruta optimizada es mejor que visitar en el orden cargado', () => {
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS });
  const m = matrizDistancias([DEPOSITO, ...PUNTOS]);
  const ingenua = largoRuta([0, ...PUNTOS.map((_, i) => i + 1), 0], m);
  assert.ok(plan.kmTotal < ingenua, `${plan.kmTotal} vs ${ingenua}`);
});

test('capacidad y varios recolectores', () => {
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS, recolectores: 3, capacidadKg: 400 });
  assert.ok(plan.rutas.length <= 3);
  for (const r of plan.rutas) assert.ok(r.kg <= 400, `ruta con ${r.kg} kg`);
  const todos = plan.rutas.flatMap((r) => r.paradas).sort((a, b) => a - b);
  assert.deepEqual(todos, PUNTOS.map((_, i) => i));
});

test('avisa si no alcanzan los recolectores', () => {
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS, recolectores: 1, capacidadKg: 300 });
  assert.ok(plan.rutas.length > 1);
  assert.ok(plan.advertencias.some((a) => a.includes('no alcanza')));
});

test('máximo de paradas por ruta', () => {
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS, recolectores: 4, maxParadas: 2 });
  for (const r of plan.rutas) assert.ok(r.paradas.length <= 2);
});

test('un punto más pesado que la capacidad queda sin asignar', () => {
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: [...PUNTOS, { nombre: 'Pesado', lat: -25.35, lng: -57.6, kg: 5000 }], capacidadKg: 1000 });
  assert.equal(plan.sinAsignar.length, 1);
  assert.equal(plan.sinAsignar[0].nombre, 'Pesado');
  assert.ok(plan.advertencias[0].includes('Pesado'));
});

test('casos borde', () => {
  assert.deepEqual(planificarRutas({ deposito: DEPOSITO, puntos: [] }).rutas, []);
  assert.equal(planificarRutas({ deposito: DEPOSITO, puntos: [PUNTOS[0]] }).rutas[0].paradas.length, 1);
  assert.throws(() => planificarRutas({ deposito: {}, puntos: PUNTOS }));
});

test('leer coordenadas y link de Google Maps', () => {
  assert.deepEqual(leerCoordenadas('-25.3721, -57.5926'), { lat: -25.3721, lng: -57.5926 });
  assert.deepEqual(leerCoordenadas('https://www.google.com/maps/place/x/@-25.30123,-57.61234,17z'), { lat: -25.30123, lng: -57.61234 });
  assert.equal(leerCoordenadas('hola'), null);
  const url = linkGoogleMaps(DEPOSITO, PUNTOS.slice(0, 2));
  assert.ok(url.startsWith('https://www.google.com/maps/dir/?api=1'));
  assert.ok(new URL(url).searchParams.get('waypoints').includes('|'));
});

const VEHICULO = {
  id: 'v1', chapa: 'AAA 000', kmActual: 250_000, serviceCadaKm: 15_000, ultimoServiceKm: 236_000,
  vencimientos: [{ tipo: 'Habilitación', fecha: '2026-12-20' }, { tipo: 'Seguro', fecha: '2026-11-30' }],
};
const GASTOS = [
  { vehiculoId: 'v1', fecha: '2026-11-01', categoria: 'combustible', monto: 1_000_000, litros: 150, km: 240_000 },
  { vehiculoId: 'v1', fecha: '2026-11-10', categoria: 'combustible', monto: 1_200_000, litros: 180, km: 240_600 },
  { vehiculoId: 'v1', fecha: '2026-11-20', categoria: 'combustible', monto: 1_100_000, litros: 160, km: 241_200 },
  { vehiculoId: 'v1', fecha: '2026-11-15', categoria: 'repuestos', monto: 500_000 },
];
const VIAJES = [
  { vehiculoId: 'v1', fecha: '2026-11-05', km: 700, ingreso: 4_000_000, cobro: 'contado' },
  { vehiculoId: 'v1', fecha: '2026-11-18', km: 500, ingreso: 3_000_000, cobro: 'credito', cobrado: false },
  { vehiculoId: 'v1', fecha: '2026-11-19', km: 0, ingreso: 1_000_000, cobro: 'credito', cobrado: 'no' },
  { vehiculoId: 'v1', fecha: '2026-11-19', km: 0, ingreso: 500_000, cobro: 'credito', cobrado: 'si' },
];

test('rendimiento de combustible (tanque lleno)', () => {
  const r = rendimientoCombustible(GASTOS, 'v1');
  assert.equal(r.km, 1200);
  assert.equal(r.litros, 340);
  assert.ok(Math.abs(r.kmPorLitro - 1200 / 340) < 1e-9);
  assert.equal(rendimientoCombustible(GASTOS.slice(0, 1), 'v1'), null);
});

test('resumen económico por vehículo', () => {
  const r = resumenVehiculo({ vehiculo: VEHICULO, gastos: GASTOS, viajes: VIAJES, desde: '2026-11-01', hasta: '2026-11-30' });
  assert.equal(r.ingresoTotal, 8_500_000);
  assert.equal(r.gastoTotal, 3_800_000);
  assert.equal(r.resultado, 4_700_000);
  assert.equal(r.kmViajes, 1200);
  assert.ok(Math.abs(r.costoPorKm - 3_800_000 / 1200) < 1e-9);
  assert.equal(r.porCategoria.combustible, 3_300_000);
  assert.equal(r.porCobrar, 4_000_000);
  const soloOctubre = resumenVehiculo({ vehiculo: VEHICULO, gastos: GASTOS, viajes: VIAJES, desde: '2026-10-01', hasta: '2026-10-31' });
  assert.equal(soloOctubre.viajes, 0);
  assert.equal(soloOctubre.costoPorKm, null);
});

test('alertas de vencimientos y service', () => {
  const a = alertas([VEHICULO], { hoy: '2026-12-04' });
  assert.equal(a[0].nivel, 'vencido');
  assert.match(a.find((x) => x.mensaje.startsWith('Seguro')).mensaje, /vencido hace 4 días/);
  assert.match(a.find((x) => x.mensaje.startsWith('Habilitación')).mensaje, /vence en 16 días/);
  assert.match(a.find((x) => x.mensaje.startsWith('Service')).mensaje, /Service en 1.000 km/);
  assert.equal(diasEntre('2026-12-04', '2026-12-04'), 0);
});

test('CSV con separador ; y comillas', () => {
  const csv = aCSV([{ a: 'x;y', b: 'dice "hola"' }], ['a', 'b']);
  assert.equal(csv, 'a;b\r\n"x;y";"dice ""hola"""');
});

test('sin límites, reparte las paradas entre los recolectores', () => {
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS, recolectores: 3 });
  assert.ok(plan.rutas.length >= 2 && plan.rutas.length <= 3, `${plan.rutas.length} rutas`);
  for (const r of plan.rutas) assert.ok(r.paradas.length <= Math.ceil(PUNTOS.length / 3));
  const solo = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS, recolectores: 3, repartir: false });
  assert.equal(solo.rutas.length, 1);
});

import { aplicarHoraPico, enHorario, factorTramo, minutosDesdeKm, zonasActivas } from '../src/trafico.js';
import { matrizOSRM, trazadoOSRM } from '../src/osrm.js';

test('horarios de hora pico', () => {
  assert.ok(enHorario('07:15', [['06:30', '08:30']]));
  assert.ok(!enHorario('08:30', [['06:30', '08:30']]));
  assert.ok(enHorario('23:30', [['22:00', '02:00']]));
  assert.ok(!enHorario('basura', [['06:30', '08:30']]));
});

test('la hora pico encarece solo los tramos que tocan la zona', () => {
  const zona = { id: 'z', lat: -25.2867, lng: -57.6470, radioKm: 1, factor: 2, horarios: [['17:00', '19:00']] };
  const pts = [DEPOSITO, PUNTOS[0], PUNTOS[6]]; // PUNTOS[0] está dentro de la zona
  const km = matrizDistancias(pts);
  const min = minutosDesdeKm(km);
  assert.equal(zonasActivas([zona], '10:00').length, 0);
  const { minutos, activas } = aplicarHoraPico(min, pts, [zona], '18:00');
  assert.equal(activas.length, 1);
  assert.ok(Math.abs(minutos[0][1] - min[0][1] * 2) < 1e-9);
  assert.ok(Math.abs(minutos[0][2] - min[0][2]) < 1e-9);
  assert.equal(factorTramo(DEPOSITO, PUNTOS[6], [zona]), 1);
});

test('en hora pico la ruta esquiva la zona si hay alternativa', () => {
  // Dos caminos hacia un punto lejano: por la zona (corto) o por afuera (largo).
  const dep = { lat: 0, lng: 0 };
  const dentro = { nombre: 'Dentro', lat: 0, lng: 0.05 };
  const fuera = { nombre: 'Fuera', lat: 0.04, lng: 0.03 };
  const pts = [dep, dentro, fuera];
  const km = matrizDistancias(pts, { factorCalle: 1 });
  const min = minutosDesdeKm(km);
  const zona = { lat: 0, lng: 0.05, radioKm: 1, factor: 10, horarios: [['00:00', '23:59']] };
  const normal = planificarRutas({ deposito: dep, puntos: pts.slice(1), matriz: min, matrizKm: km });
  const pico = planificarRutas({ deposito: dep, puntos: pts.slice(1), matriz: aplicarHoraPico(min, pts, [zona], '12:00').minutos, matrizKm: km });
  assert.ok(pico.minutosTotal > normal.minutosTotal);
  assert.ok(Math.abs(pico.kmTotal - normal.kmTotal) < 1e-6 || pico.kmTotal >= normal.kmTotal);
});

test('minutos y km por separado, con tiempo por parada', () => {
  const km = matrizDistancias([DEPOSITO, ...PUNTOS]);
  const min = minutosDesdeKm(km, 30);
  const plan = planificarRutas({ deposito: DEPOSITO, puntos: PUNTOS, matriz: min, matrizKm: km, minutosPorParada: 5 });
  const r = plan.rutas[0];
  assert.ok(Math.abs(r.minutos - ((r.km / 30) * 60 + PUNTOS.length * 5)) < 1e-6);
  assert.ok(plan.minutosTotal > 0);
});

test('2-opt con matriz asimétrica no empeora la ruta', () => {
  const m = [[0, 1, 9, 9], [9, 0, 1, 9], [9, 9, 0, 1], [1, 9, 9, 0]];
  const ruta = [0, 1, 2, 3, 0];
  assert.deepEqual(dosOpt(ruta, m), ruta);
});

test('OSRM: arma la URL y convierte metros/segundos', async () => {
  let pedido = '';
  const fetchFn = async (url) => {
    pedido = url;
    return { ok: true, json: async () => ({ code: 'Ok', distances: [[0, 2500], [2700, 0]], durations: [[0, 300], [330, null]], routes: [{ geometry: { coordinates: [[-57.5, -25.3], [-57.6, -25.4]] } }] }) };
  };
  const pts = [{ lat: -25.3, lng: -57.5 }, { lat: -25.4, lng: -57.6 }];
  const { km, minutos } = await matrizOSRM(pts, { fetchFn });
  assert.match(pedido, /\/table\/v1\/driving\/-57\.500000,-25\.300000;-57\.600000,-25\.400000\?annotations=duration,distance$/);
  assert.equal(km[0][1], 2.5);
  assert.equal(km[1][0], 2.7);
  assert.equal(minutos[0][1], 5);
  assert.equal(minutos[1][1], Infinity);
  assert.deepEqual(await trazadoOSRM(pts, { fetchFn }), [[-25.3, -57.5], [-25.4, -57.6]]);
});

test('OSRM: errores', async () => {
  await assert.rejects(matrizOSRM([{ lat: 0, lng: 0 }], { fetchFn: async () => ({ ok: false, status: 429 }) }), /429/);
  await assert.rejects(matrizOSRM([{ lat: 0, lng: 0 }], { fetchFn: async () => ({ ok: true, json: async () => ({ code: 'InvalidQuery' }) }) }), /InvalidQuery/);
  await assert.rejects(matrizOSRM(Array.from({ length: 101 }, () => ({ lat: 0, lng: 0 }))), /hasta 100/);
});
