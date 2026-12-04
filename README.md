# Tape — control de flota y rutas de recolección

[![tests](https://github.com/ferchuve/tape/actions/workflows/tests.yml/badge.svg)](https://github.com/ferchuve/tape/actions/workflows/tests.yml)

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

En pruebas con 8 puntos, el resultado queda en promedio a un 0,4 % de la ruta perfecta (calculada probando todas las combinaciones), y resuelve 150 puntos con 8 recolectores en milisegundos. Las distancias se estiman en línea recta × 1,3 para aproximar las calles. `planificarRutas` también acepta una matriz de distancias real, por ejemplo de OSRM.

## Usar el motor en tu código

```js
import { planificarRutas, linkGoogleMaps } from './src/ruteo.js';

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

`src/flota.js` trae `resumenVehiculo`, `rendimientoCombustible`, `alertas` y `aCSV`. Ninguno de los dos tiene dependencias.

## Desarrollo

```bash
npm test     # tests del motor de rutas y de flota (Node 20+)
python3 -m http.server   # y abrí http://localhost:8000
```

La app es HTML + JavaScript sin compilar. Los mapas usan [Leaflet](https://leafletjs.com/) y [OpenStreetMap](https://www.openstreetmap.org/copyright), y la búsqueda de direcciones usa Nominatim.

## Ideas para contribuir

- Distancias reales por calle con OSRM
- Ventanas horarias por punto ("pasar entre 8 y 10")
- Sincronización opcional entre varios dispositivos
- Importar puntos desde Excel/CSV
- App para el recolector, con confirmación de cada parada

Mirá también [kuatia](https://github.com/ferchuve/kuatia), utilidades para la facturación electrónica de Paraguay (SIFEN).

## Licencia

[MIT](LICENSE). Mapas © colaboradores de OpenStreetMap.
