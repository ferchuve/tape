// Datos de ejemplo inventados, para probar Tape sin cargar nada.
// Las fechas se calculan desde hoy para que el resumen siempre muestre algo.

const p2 = (n) => String(n).padStart(2, '0');
const fecha = (diasAtras) => {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
const enDias = (dias) => fecha(-dias);

export function ejemplo() {
  const vehiculos = [
    { id: 'v1', chapa: 'EJM 001', modelo: 'Camión 6x2', capacidadKg: 16000, kmActual: 412300, ultimoServiceKm: 398000, serviceCadaKm: 15000, vHabilitacion: enDias(12), vSeguro: enDias(140), vDinatran: enDias(200) },
    { id: 'v2', chapa: 'EJM 002', modelo: 'Camión 4x2', capacidadKg: 10000, kmActual: 288900, ultimoServiceKm: 281000, serviceCadaKm: 15000, vHabilitacion: enDias(90), vSeguro: enDias(-5), vDinatran: enDias(60) },
    { id: 'v3', chapa: 'EJM 003', modelo: 'Furgón', capacidadKg: 3500, kmActual: 154200, ultimoServiceKm: 140500, serviceCadaKm: 10000, vHabilitacion: enDias(45), vSeguro: enDias(220), vDinatran: '' },
  ].map((v) => ({
    ...v,
    vencimientos: [['Habilitación', v.vHabilitacion], ['Seguro', v.vSeguro], ['DINATRAN', v.vDinatran]].filter(([, f]) => f).map(([tipo, fechaV]) => ({ tipo, fecha: fechaV })),
  }));

  const choferes = [
    { id: 'c1', nombre: 'Chofer Uno', telefono: '0900 000 001', vehiculoId: 'v1', vencRegistro: enDias(300) },
    { id: 'c2', nombre: 'Chofer Dos', telefono: '0900 000 002', vehiculoId: 'v2', vencRegistro: enDias(20) },
    { id: 'c3', nombre: 'Chofer Tres', telefono: '0900 000 003', vehiculoId: 'v3', vencRegistro: enDias(500) },
  ];

  const gastos = [];
  const viajes = [];
  let n = 0;
  const id = () => `e${++n}`;
  const rutas = [
    ['v1', 'Asunción', 'Encarnación', 370, 4200000], ['v1', 'Asunción', 'Ciudad del Este', 330, 3900000],
    ['v2', 'Asunción', 'Coronel Oviedo', 135, 1800000], ['v2', 'Asunción', 'Pedro Juan Caballero', 470, 4800000],
    ['v3', 'Asunción', 'San Lorenzo', 25, 450000], ['v3', 'Asunción', 'Luque', 20, 400000],
  ];
  const kmV = { v1: 405000, v2: 283500, v3: 149800 };
  for (let dia = 58; dia >= 1; dia -= 3) {
    const [vid, origen, destino, km, ingreso] = rutas[(dia / 3) % rutas.length | 0];
    const credito = dia % 4 === 0;
    viajes.push({ id: id(), fecha: fecha(dia), vehiculoId: vid, cliente: `Cliente ${String.fromCharCode(65 + (dia % 7))}`, origen, destino, km: km * 2, ingreso, cobro: credito ? 'credito' : 'contado', cobrado: credito && dia < 20 ? 'no' : 'si' });
    const rend = vid === 'v3' ? 8 : vid === 'v2' ? 3.4 : 2.6;
    kmV[vid] += km * 2;
    const litros = Math.round(((km * 2) / rend) * 10) / 10;
    gastos.push({ id: id(), fecha: fecha(dia), vehiculoId: vid, categoria: 'combustible', monto: Math.round(litros * 7600), litros, km: kmV[vid], detalle: 'Tanque lleno' });
    if (dia % 9 === 0) gastos.push({ id: id(), fecha: fecha(dia), vehiculoId: vid, categoria: 'chofer', monto: 150000, detalle: 'Viático' });
    if (dia % 7 === 0) gastos.push({ id: id(), fecha: fecha(dia), vehiculoId: vid, categoria: 'peaje', monto: 60000 });
  }
  gastos.push({ id: id(), fecha: fecha(25), vehiculoId: 'v1', categoria: 'neumaticos', monto: 4800000, detalle: '2 cubiertas' });
  gastos.push({ id: id(), fecha: fecha(16), vehiculoId: 'v2', categoria: 'repuestos', monto: 1350000, detalle: 'Pastillas de freno' });
  gastos.push({ id: id(), fecha: fecha(8), vehiculoId: 'v3', categoria: 'aceite', monto: 620000, detalle: 'Cambio de aceite' });

  // Puntos de recolección inventados en Gran Asunción.
  const puntos = [
    ['Cliente centro', -25.2836, -57.6352, 120], ['Cliente Sajonia', -25.2937, -57.6542, 80], ['Cliente Villa Morra', -25.2925, -57.5776, 60],
    ['Cliente Lambaré', -25.3420, -57.6280, 150], ['Cliente Fernando de la Mora', -25.3200, -57.5550, 90], ['Cliente San Lorenzo', -25.3400, -57.5090, 200],
    ['Cliente Luque', -25.2700, -57.4870, 110], ['Cliente Ñemby', -25.3940, -57.5370, 70], ['Cliente Villa Elisa', -25.3680, -57.5900, 140],
    ['Cliente Capiatá', -25.3550, -57.4450, 95], ['Cliente Mariano R. Alonso', -25.2230, -57.5320, 60], ['Cliente San Antonio', -25.4180, -57.5470, 130],
  ].map(([nombre, lat, lng, kg], i) => ({ id: `p${i + 1}`, nombre, lat, lng, kg }));

  return { deposito: { lat: -25.3330, lng: -57.5700, nombre: 'Depósito' }, vehiculos, choferes, gastos, viajes, puntos, esEjemplo: true };
}
