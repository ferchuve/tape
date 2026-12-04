# Tape — control de flota y rutas de recolección

[![tests](https://github.com/ferchuve/tape/actions/workflows/tests.yml/badge.svg)](https://github.com/ferchuve/tape/actions/workflows/tests.yml) [![npm](https://img.shields.io/npm/v/tape-rutas)](https://www.npmjs.com/package/tape-rutas)

**[Usalo ahora en el navegador →](https://ferchuve.github.io/tape/)**

*Tape* significa "camino" en guaraní. Es una herramienta abierta y gratuita para empresas de logística, courier y transporte de Paraguay:

- **Rutas de recolección optimizadas.** Cargás los puntos del día (tocando el mapa, con una dirección o pegando un link de Google Maps) y Tape reparte las paradas entre tus recolectores. Respeta la capacidad en kg y el máximo de paradas, y arma la vuelta más corta para cada uno. Cada ruta se abre en Google Maps o se copia para mandarla por WhatsApp.
- **Control de flota.** Vehículos, choferes, gastos (combustible, repuestos, service, viáticos…) y viajes con su ingreso.
- **Resumen.** Ingresos, gastos y resultado por camión, costo por km, rendimiento de combustible (km/l) y lo que falta cobrar.
- **Alertas.** Habilitación, seguro, DINATRAN y registro de conducir por vencer, y service por kilometraje.

Sin servidor ni cuenta: los datos se guardan **solo en tu navegador**. Desde "Datos" podés copiar un respaldo o pasar las tablas a Excel.

## Cómo optimiza las rutas

1. **Ahorros de Clarke-Wright:** une los puntos que conviene visitar juntos, sin pasar la capacidad ni el máximo de paradas.
2. **Reparto entre recolectores:** si salen más rutas que recolectores, fusiona las de menor carga. Si aun así no alcanza, te avisa cuántas vueltas hacen falta.
3. **2-opt:** en cada ruta deshace los cruces hasta que ya no mejora.

En pruebas con 8 puntos, el resultado queda en promedio a un 0,4 % de la ruta perfecta (calculada probando todas las combinaciones), y resuelve 150 puntos con 8 recolectores en milisegundos.

### Calles reales y hora pico

- **Por calles (OSRM):** las distancias y tiempos salen de [OSRM](https://project-osrm.org/) con los mapas de OpenStreetMap, respetando las calles de una sola mano. Las rutas se optimizan por **tiempo**, no por km, y se dibujan por las calles. Si OSRM no responde, o si hay más de 99 puntos, se estima: línea recta × 1,3 y 25 km/h de promedio.
- **Zonas de hora pico:** círculos con un factor de demora y sus horarios. A la hora de salida elegida, los tramos que pasan por una zona activa se encarecen, y el optimizador busca otro orden. Trae zonas sugeridas para Gran Asunción (microcentro, Mcal. López, San Lorenzo, Luque, Acceso Sur) que se pueden editar o borrar.
- **No es tráfico en vivo.** Para eso, el botón "Abrir en Google Maps" pasa la ruta a Google, que guía entre parada y parada con el tráfico del momento.

El servidor público de OSRM es de demostración y para uso liviano. Una empresa con mucho volumen puede instalar su propio OSRM (`matrizOSRM(puntos, { servidor })`).

## Usar el motor en tu código

```bash
npm install tape-rutas
```

```js
import { planificarRutas, linkGoogleMaps } from 'tape-rutas';

const plan = planificarRutas({
  deposito: { lat: -25.333, lng: -57.570 },
  puntos: [
    { nombre: 'Cliente A', lat: -25.2836, lng: -57.6352, kg: 120 },
    { nombre: 'Cliente B', lat: -25.3400, lng: -57.5090, kg: 200 },
  ],
  recolectores: 3,
  capacidadKg: 600,
});

plan.rutas[0].orden;   // paradas en orden
plan.rutas[0].km;      // km estimados
```

Con calles reales y hora pico:

```js
import { matrizOSRM, aplicarHoraPico, ZONAS_SUGERIDAS } from 'tape-rutas';

const todos = [deposito, ...puntos];
const { km, minutos } = await matrizOSRM(todos);
const pico = aplicarHoraPico(minutos, todos, ZONAS_SUGERIDAS, '18:00');
const plan = planificarRutas({ deposito, puntos, matriz: pico.minutos, matrizKm: km, minutosPorParada: 5, recolectores: 3 });
plan.rutas[0].minutos; // tiempo estimado de la vuelta
```

`src/flota.js` trae `resumenVehiculo`, `rendimientoCombustible`, `alertas` y `aCSV`. Nada de esto tiene dependencias.

## Desarrollo

```bash
npm test     # tests del motor de rutas y de flota (Node 20+)
python3 -m http.server   # y abrí http://localhost:8000
```

La app es HTML + JavaScript sin compilar. Los mapas usan [Leaflet](https://leafletjs.com/) y [OpenStreetMap](https://www.openstreetmap.org/copyright), y la búsqueda de direcciones usa Nominatim.

## Ideas para contribuir

- Tráfico en vivo opcional (Google Routes / TomTom con clave propia)
- Ventanas horarias por punto ("pasar entre 8 y 10")
- Sincronización opcional entre varios dispositivos
- Importar puntos desde Excel/CSV
- App para el recolector, con confirmación de cada parada

Mirá también [kuatia](https://github.com/ferchuve/kuatia) ([probador](https://ferchuve.github.io/kuatia/)), utilidades para la facturación electrónica de Paraguay (SIFEN).

## Licencia

[MIT](LICENSE). Mapas © colaboradores de OpenStreetMap.
