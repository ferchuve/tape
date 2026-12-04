import { alertas, aCSV, CATEGORIAS_GASTO, hoyISO, resumenVehiculo } from './src/flota.js?v=0.2.0';
import { leerCoordenadas, linkGoogleMaps, matrizDistancias, planificarRutas } from './src/ruteo.js?v=0.2.0';
import { ejemplo } from './src/ejemplo.js?v=0.2.0';
import { matrizOSRM, trazadoOSRM, MAX_PUNTOS_OSRM } from './src/osrm.js?v=0.2.0';
import { aplicarHoraPico, minutosDesdeKm, ZONAS_SUGERIDAS, zonasActivas } from './src/trafico.js?v=0.2.0';

// ───────────── Estado (solo en este navegador) ─────────────
const CLAVE = 'tape-v1';
const vacio = () => ({ deposito: null, vehiculos: [], choferes: [], gastos: [], viajes: [], puntos: [], zonas: ZONAS_SUGERIDAS.map((z) => ({ ...z, horarios: z.horarios.map((h) => [...h]) })), esEjemplo: false });
let db = vacio();
let memoria = null; // respaldo en memoria si localStorage no está disponible
function cargar() {
  try {
    const t = localStorage.getItem(CLAVE);
    if (t) return { ...vacio(), ...JSON.parse(t) };
  } catch { /* sin almacenamiento */ }
  return memoria ?? { ...vacio(), ...ejemplo(), esEjemplo: true };
}
function guardar() {
  memoria = db;
  try { localStorage.setItem(CLAVE, JSON.stringify(db)); } catch { /* sin almacenamiento */ }
}
db = cargar();
const copiaZonas = () => ZONAS_SUGERIDAS.map((z) => ({ ...z, horarios: z.horarios.map((h) => [...h]) }));
if (!Array.isArray(db.zonas)) db.zonas = copiaZonas();

const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gs = (n) => (n == null || Number.isNaN(n) ? '—' : `Gs. ${Math.round(n).toLocaleString('es-PY').replace(/,/g, '.')}`);
const num = (n, d = 0) => (n == null ? '—' : Number(n).toLocaleString('es-PY', { maximumFractionDigits: d, minimumFractionDigits: d }));
const nuevoId = () => Math.random().toString(36).slice(2, 10);
const chapa = (id) => db.vehiculos.find((v) => v.id === id)?.chapa ?? '—';

// ───────────── Navegación por hash ─────────────
const SECCIONES = ['resumen', 'rutas', 'viajes', 'gastos', 'vehiculos', 'choferes', 'datos'];
function mostrar() {
  const s = SECCIONES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'resumen';
  for (const id of SECCIONES) $(`#s-${id}`).classList.toggle('on', id === s);
  document.querySelectorAll('nav.secs a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === `#${s}`));
  if (a11yPage(s)) a11yPage(s).setAttribute('aria-current', 'page');
  render(s);
}
const a11yPage = (s) => $(`nav.secs a[href="#${s}"]`);
window.addEventListener('hashchange', mostrar);

function render(s) {
  $('#banner').hidden = !db.esEjemplo;
  if (s === 'resumen') renderResumen();
  else if (s === 'rutas') renderRutas();
  else if (CRUD[s]) renderCrud(s);
}

// ───────────── Resumen ─────────────
const hoy = hoyISO();
{ const d = new Date(); d.setDate(d.getDate() - 30); $('#rDesde').value = hoyISO(d); }
$('#rHasta').value = hoy;
$('#rDesde').addEventListener('change', renderResumen);
$('#rHasta').addEventListener('change', renderResumen);

function renderResumen() {
  const desde = $('#rDesde').value;
  const hasta = $('#rHasta').value;
  const res = db.vehiculos.map((vehiculo) => resumenVehiculo({ vehiculo, gastos: db.gastos, viajes: db.viajes, desde, hasta }));
  const tot = res.reduce((a, r) => ({ i: a.i + r.ingresoTotal, g: a.g + r.gastoTotal, c: a.c + r.porCobrar, v: a.v + r.viajes, km: a.km + r.kmViajes }), { i: 0, g: 0, c: 0, v: 0, km: 0 });
  const k = (l, v, extra = '') => `<div class="card kpi"><div class="l">${esc(l)}</div><div class="v num" style="text-align:left">${v}</div>${extra}</div>`;
  $('#kpis').innerHTML =
    k('Ingresos', gs(tot.i), `<div class="hint">${tot.v} viajes · ${num(tot.km)} km</div>`) +
    k('Gastos', gs(tot.g)) +
    k('Resultado', `<span style="color:${tot.i - tot.g >= 0 ? 'var(--ok)' : 'var(--red)'}">${gs(tot.i - tot.g)}</span>`) +
    k('Por cobrar', gs(tot.c), '<div class="hint">Viajes a crédito sin cobrar</div>');

  const al = alertas(db.vehiculos, { hoy });
  for (const c of db.choferes) {
    if (!c.vencRegistro) continue;
    const d = Math.round((Date.parse(c.vencRegistro) - Date.parse(hoy)) / 86400000);
    if (d < 0) al.unshift({ nivel: 'vencido', chapa: c.nombre, mensaje: `Registro vencido hace ${-d} días` });
    else if (d <= 30) al.push({ nivel: 'pronto', chapa: c.nombre, mensaje: `Registro vence en ${d} días` });
  }
  $('#alertas').innerHTML = al.length
    ? `<table class="stack"><tbody>${al.map((a) => `<tr><td data-l="Estado"><span class="tag ${a.nivel}">${a.nivel === 'vencido' ? 'Vencido' : 'Pronto'}</span></td><td data-l="Quién"><b>${esc(a.chapa)}</b></td><td data-l="Detalle">${esc(a.mensaje)}</td></tr>`).join('')}</tbody></table>`
    : '<p class="empty">Sin alertas. Todo al día.</p>';

  const cats = CATEGORIAS_GASTO.map((c) => [c, res.reduce((s, r) => s + r.porCategoria[c], 0)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...cats.map(([, v]) => v));
  $('#barras').innerHTML = cats.length
    ? cats.map(([c, v]) => `<div class="row"><span>${esc(c[0].toUpperCase() + c.slice(1))}</span><span class="bar"><i style="width:${(v / max) * 100}%"></i></span><span class="num">${gs(v)}</span></div>`).join('')
    : '<p class="empty">Sin gastos en el período.</p>';

  $('#porVehiculo').innerHTML = res.length
    ? `<table class="stack"><thead><tr><th>Vehículo</th><th class="num">Viajes</th><th class="num">Ingresos</th><th class="num">Gastos</th><th class="num">Resultado</th><th class="num">Costo/km</th><th class="num">km/l</th></tr></thead><tbody>${res
        .map((r) => `<tr><td data-l="Vehículo"><b>${esc(r.chapa)}</b></td><td data-l="Viajes" class="num">${r.viajes}</td><td data-l="Ingresos" class="num">${gs(r.ingresoTotal)}</td><td data-l="Gastos" class="num">${gs(r.gastoTotal)}</td><td data-l="Resultado" class="num" style="color:${r.resultado >= 0 ? 'var(--ok)' : 'var(--red)'}">${gs(r.resultado)}</td><td data-l="Costo/km" class="num">${r.costoPorKm == null ? '—' : gs(r.costoPorKm)}</td><td data-l="km/l" class="num">${r.rendimiento ? num(r.rendimiento.kmPorLitro, 2) : '—'}</td></tr>`)
        .join('')}</tbody></table>`
    : '<p class="empty">Cargá tus vehículos en la sección Vehículos.</p>';
}

// ───────────── Tablas con formulario (viajes, gastos, vehículos, choferes) ─────────────
const opcVehiculos = () => db.vehiculos.map((v) => [v.id, v.chapa]);
const CRUD = {
  viajes: {
    titulo: 'viaje', orden: (a, b) => (b.fecha || '').localeCompare(a.fecha || ''),
    campos: [
      { k: 'fecha', l: 'Fecha', t: 'date', req: true, def: () => hoy },
      { k: 'vehiculoId', l: 'Vehículo', t: 'select', opc: opcVehiculos, req: true, ver: chapa },
      { k: 'cliente', l: 'Cliente' },
      { k: 'origen', l: 'Origen' },
      { k: 'destino', l: 'Destino' },
      { k: 'km', l: 'Km', t: 'number', ver: (v) => num(v) },
      { k: 'ingreso', l: 'Ingreso (Gs.)', t: 'number', ver: gs },
      { k: 'cobro', l: 'Cobro', t: 'select', opc: () => [['contado', 'Contado'], ['credito', 'Crédito']], def: () => 'contado' },
      { k: 'cobrado', l: '¿Cobrado?', t: 'select', opc: () => [['si', 'Sí'], ['no', 'No']], def: () => 'si', ver: (v) => (v === 'no' ? '<span class="tag pronto">Pendiente</span>' : 'Sí'), html: true },
    ],
    normalizar: (r) => ({ ...r, cobrado: r.cobro === 'contado' ? 'si' : r.cobrado }),
  },
  gastos: {
    titulo: 'gasto', orden: (a, b) => (b.fecha || '').localeCompare(a.fecha || ''),
    campos: [
      { k: 'fecha', l: 'Fecha', t: 'date', req: true, def: () => hoy },
      { k: 'vehiculoId', l: 'Vehículo', t: 'select', opc: opcVehiculos, req: true, ver: chapa },
      { k: 'categoria', l: 'Categoría', t: 'select', opc: () => CATEGORIAS_GASTO.map((c) => [c, c[0].toUpperCase() + c.slice(1)]), def: () => 'combustible' },
      { k: 'monto', l: 'Monto (Gs.)', t: 'number', req: true, ver: gs },
      { k: 'litros', l: 'Litros', t: 'number', paso: '0.01', ver: (v) => (v ? num(v, 1) : '') },
      { k: 'km', l: 'Odómetro (km)', t: 'number', ver: (v) => (v ? num(v) : '') },
      { k: 'detalle', l: 'Detalle' },
    ],
  },
  vehiculos: {
    titulo: 'vehículo', orden: (a, b) => (a.chapa || '').localeCompare(b.chapa || ''),
    campos: [
      { k: 'chapa', l: 'Chapa', req: true },
      { k: 'modelo', l: 'Modelo' },
      { k: 'capacidadKg', l: 'Capacidad (kg)', t: 'number', ver: (v) => (v ? num(v) : '') },
      { k: 'kmActual', l: 'Km actual', t: 'number', ver: (v) => (v ? num(v) : '') },
      { k: 'ultimoServiceKm', l: 'Último service (km)', t: 'number', ver: (v) => (v ? num(v) : '') },
      { k: 'serviceCadaKm', l: 'Service cada (km)', t: 'number', ver: (v) => (v ? num(v) : '') },
      { k: 'vHabilitacion', l: 'Vence habilitación', t: 'date' },
      { k: 'vSeguro', l: 'Vence seguro', t: 'date' },
      { k: 'vDinatran', l: 'Vence DINATRAN', t: 'date' },
    ],
    normalizar: (r) => ({ ...r, vencimientos: [['Habilitación', r.vHabilitacion], ['Seguro', r.vSeguro], ['DINATRAN', r.vDinatran]].filter(([, f]) => f).map(([tipo, fecha]) => ({ tipo, fecha })) }),
  },
  choferes: {
    titulo: 'chofer', orden: (a, b) => (a.nombre || '').localeCompare(b.nombre || ''),
    campos: [
      { k: 'nombre', l: 'Nombre', req: true },
      { k: 'telefono', l: 'Teléfono' },
      { k: 'vehiculoId', l: 'Vehículo asignado', t: 'select', opc: () => [['', '—'], ...opcVehiculos()], ver: chapa },
      { k: 'vencRegistro', l: 'Vence registro', t: 'date' },
    ],
  },
};
const editando = {};

function renderCrud(nombre) {
  const cfg = CRUD[nombre];
  const cont = $(`#crud-${nombre}`);
  const filas = db[nombre].slice().sort(cfg.orden);
  const actual = editando[nombre] ? db[nombre].find((x) => x.id === editando[nombre]) : null;
  const campo = (c) => {
    const val = actual ? actual[c.k] ?? '' : c.def ? c.def() : '';
    const id = `f-${nombre}-${c.k}`;
    if (c.t === 'select') {
      const opcs = c.opc();
      return `<div><label for="${id}">${esc(c.l)}</label><select id="${id}" name="${c.k}" ${c.req ? 'required' : ''}>${opcs.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
    }
    return `<div><label for="${id}">${esc(c.l)}</label><input id="${id}" name="${c.k}" type="${c.t ?? 'text'}" ${c.t === 'number' ? `step="${c.paso ?? '1'}" min="0" inputmode="decimal"` : ''} value="${esc(val)}" ${c.req ? 'required' : ''}></div>`;
  };
  const faltaVehiculo = (nombre === 'viajes' || nombre === 'gastos') && db.vehiculos.length === 0;
  cont.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      ${faltaVehiculo ? '<p class="empty">Primero cargá un vehículo en la sección <a href="#vehiculos">Vehículos</a>.</p>' : `
      <form class="f" data-crud="${nombre}" novalidate>
        ${cfg.campos.map(campo).join('')}
        <div class="acc"><button class="btn" type="submit">${actual ? 'Guardar cambios' : `Agregar ${cfg.titulo}`}</button>${actual ? '<button class="btn sec2" type="button" data-cancelar>Cancelar</button>' : ''}</div>
      </form><p class="hint" data-msg style="margin-top:8px"></p>`}
    </div>
    <div class="card scroll">${filas.length ? `<table class="stack"><thead><tr>${cfg.campos.map((c) => `<th class="${c.t === 'number' ? 'num' : ''}">${esc(c.l)}</th>`).join('')}<th></th></tr></thead><tbody>${filas
      .map((f) => `<tr>${cfg.campos.map((c) => {
        const v = f[c.k];
        const txt = c.ver ? c.ver(v) : v;
        const shown = c.html ? txt : esc(txt ?? '');
        return `<td data-l="${esc(c.l)}" class="${c.t === 'number' ? 'num' : ''}">${c.t === 'select' && !c.ver ? esc(c.opc().find(([k]) => k === v)?.[1] ?? v ?? '') : shown}</td>`;
      }).join('')}<td class="acc"><button type="button" data-editar="${esc(f.id)}">Editar</button><button type="button" data-borrar="${esc(f.id)}">Borrar</button></td></tr>`)
      .join('')}</tbody></table>` : `<p class="empty">Todavía no hay ${esc(nombre)}.</p>`}</div>`;
}

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-crud]');
  if (!form) return;
  e.preventDefault();
  const nombre = form.dataset.crud;
  const cfg = CRUD[nombre];
  const datos = {};
  for (const c of cfg.campos) {
    const raw = form.elements[c.k].value.trim();
    if (c.req && !raw) {
      form.parentElement.querySelector('[data-msg]').textContent = `Falta completar: ${c.l}.`;
      form.elements[c.k].focus();
      return;
    }
    datos[c.k] = c.t === 'number' ? (raw === '' ? null : Number(raw)) : raw;
  }
  let reg = { ...datos, id: editando[nombre] ?? nuevoId() };
  if (cfg.normalizar) reg = cfg.normalizar(reg);
  if (editando[nombre]) db[nombre] = db[nombre].map((x) => (x.id === reg.id ? reg : x));
  else db[nombre].push(reg);
  editando[nombre] = null;
  guardar();
  renderCrud(nombre);
  $(`#crud-${nombre} [data-msg]`).textContent = 'Guardado.';
});

document.addEventListener('click', (e) => {
  const sec = e.target.closest('.sec')?.id?.slice(2);
  const ed = e.target.closest('[data-editar]');
  const bo = e.target.closest('[data-borrar]');
  if (ed && CRUD[sec]) { editando[sec] = ed.dataset.editar; renderCrud(sec); $(`#crud-${sec} form`)?.scrollIntoView({ block: 'center' }); }
  if (bo && CRUD[sec]) {
    if (bo.dataset.confirmar !== '1') { bo.dataset.confirmar = '1'; bo.textContent = '¿Seguro?'; setTimeout(() => { bo.dataset.confirmar = ''; bo.textContent = 'Borrar'; }, 3000); return; }
    db[sec] = db[sec].filter((x) => x.id !== bo.dataset.borrar);
    guardar(); renderCrud(sec);
  }
  if (e.target.closest('[data-cancelar]') && CRUD[sec]) { editando[sec] = null; renderCrud(sec); }
});

// ───────────── Rutas con mapa ─────────────
const COLORES = ['#c8371e', '#1f5fbf', '#1d8a4a', '#8a3fbf', '#c27c0e', '#0e8a8a', '#bf3f8a', '#4a4a4a', '#6b8e23'];
let mapa = null;
let capas = null;
let modoDeposito = false;
let modoZona = false;
let trazados = []; // líneas por calle de cada ruta
let ultimoPlan = null;
let encuadrado = false;

function iniciarMapa() {
  if (mapa || !window.L) return;
  mapa = L.map('mapa', { zoomControl: true }).setView(db.deposito ? [db.deposito.lat, db.deposito.lng] : [-25.33, -57.57], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  capas = L.layerGroup().addTo(mapa);
  encuadrar();
  mapa.on('click', (ev) => {
    const p = { lat: +ev.latlng.lat.toFixed(6), lng: +ev.latlng.lng.toFixed(6) };
    if (modoZona) {
      db.zonas.push({ id: nuevoId(), nombre: `Zona ${db.zonas.length + 1}`, ...p, radioKm: 1, factor: 1.6, horarios: [['06:30', '08:30'], ['17:00', '19:30']], activa: true });
      modoZona = false; $('#modoZona').textContent = 'Agregar zona tocando el mapa';
      guardar(); ultimoPlan = null; renderRutas(); return;
    }
    if (modoDeposito || !db.deposito) { db.deposito = { ...p, nombre: 'Depósito' }; modoDeposito = false; $('#modoDeposito').textContent = 'Fijar depósito en el mapa'; }
    else agregarPunto(p);
    guardar(); ultimoPlan = null; renderRutas();
  });
}

function encuadrar() {
  if (!mapa) return;
  const pts = [db.deposito, ...db.puntos].filter(Boolean).map((p) => [p.lat, p.lng]);
  if (pts.length > 1) mapa.fitBounds(pts, { padding: [30, 30], maxZoom: 15 });
  else if (pts.length === 1) mapa.setView(pts[0], 14);
}

function agregarPunto(p, nombre) {
  db.puntos.push({ id: nuevoId(), nombre: nombre || `Punto ${db.puntos.length + 1}`, kg: 0, ...p });
}

const icono = (txt, color) => L.divIcon({ className: '', html: `<div class="dot" style="background:${color}">${esc(txt)}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });

function renderRutas() {
  iniciarMapa();
  if (mapa) {
    setTimeout(() => { mapa.invalidateSize(); if (!encuadrado) { encuadrar(); encuadrado = true; } }, 60);
    capas.clearLayers();
    if (db.deposito) L.marker([db.deposito.lat, db.deposito.lng], { icon: L.divIcon({ className: '', html: '<div class="dot" style="background:#141210;width:28px;height:28px;border:3px solid #fff">D</div>', iconSize: [28, 28], iconAnchor: [14, 14] }) }).bindTooltip('Depósito').addTo(capas);
    const colorDe = new Map();
    ultimoPlan?.rutas.forEach((r, i) => r.orden.forEach((p, k) => colorDe.set(p.id, [COLORES[i % COLORES.length], k + 1])));
    db.puntos.forEach((p, i) => {
      const [color, orden] = colorDe.get(p.id) ?? ['#6b655d', i + 1];
      L.marker([p.lat, p.lng], { icon: icono(orden, color) }).bindTooltip(`${p.nombre}${p.kg ? ` · ${p.kg} kg` : ''}`).addTo(capas);
    });
    if ($('#usarPico').checked) {
      const activas = new Set(zonasActivas(db.zonas, $('#horaSalida').value).map((z) => z.id));
      for (const z of db.zonas) {
        if (z.activa === false) continue;
        const on = activas.has(z.id);
        L.circle([z.lat, z.lng], { radius: z.radioKm * 1000, color: on ? '#c8371e' : '#9a6200', weight: 1, dashArray: on ? null : '4 4', fillOpacity: on ? 0.18 : 0.05 })
          .bindTooltip(`${z.nombre} · ×${z.factor}${on ? ' (activa a esta hora)' : ''}`).addTo(capas);
      }
    }
    ultimoPlan?.rutas.forEach((r, i) => {
      const linea = trazados[i] ?? [db.deposito, ...r.orden, db.deposito].map((p) => [p.lat, p.lng]);
      L.polyline(linea, { color: COLORES[i % COLORES.length], weight: 4, opacity: 0.85, dashArray: trazados[i] ? null : '6 6' }).addTo(capas);
    });
  }
  $('#cantPuntos').textContent = `(${db.puntos.length})`;
  $('#listaPuntos').innerHTML = db.puntos.length
    ? db.puntos.map((p, i) => `<div class="pt"><span class="dot">${i + 1}</span><div><input aria-label="Nombre del punto" data-pnombre="${esc(p.id)}" value="${esc(p.nombre)}" style="min-height:34px;padding:4px 8px;font-size:14px"><small>${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}</small></div><div style="display:flex;gap:4px;align-items:center"><input aria-label="Kilos" data-pkg="${esc(p.id)}" type="number" min="0" value="${esc(p.kg || '')}" placeholder="kg" style="width:70px;min-height:34px;padding:4px 6px;font-size:14px"><button class="btn sec2 small" data-pquitar="${esc(p.id)}" type="button" aria-label="Quitar">✕</button></div></div>`).join('')
    : '<p class="empty">Tocá el mapa o buscá una dirección para agregar puntos.</p>';
  $('#buscarMsg').textContent = db.deposito ? 'También podés tocar el mapa para agregar un punto.' : 'Primero tocá el mapa para fijar el depósito.';
  $('#listaZonas').innerHTML = db.zonas.length ? db.zonas.map((z) => `<div class="zona">
      <input type="checkbox" data-zactiva="${esc(z.id)}" ${z.activa === false ? '' : 'checked'} aria-label="Usar ${esc(z.nombre)}">
      <input data-znombre="${esc(z.id)}" value="${esc(z.nombre)}" aria-label="Nombre de la zona">
      <input data-zfactor="${esc(z.id)}" type="number" step="0.1" min="1" value="${esc(z.factor)}" aria-label="Factor de demora">
      <input class="zh" data-zhoras="${esc(z.id)}" value="${esc(z.horarios.map((h) => h.join('-')).join(', '))}" aria-label="Horarios" title="Horarios, ej: 06:30-08:30, 17:00-19:30">
      <button class="btn sec2 small" data-zquitar="${esc(z.id)}" type="button" aria-label="Quitar zona">✕</button></div>`).join('') : '<p class="empty">Sin zonas.</p>';
  renderResultado();
}

function renderResultado() {
  const r = ultimoPlan;
  if (!r) { $('#resultado').innerHTML = ''; return; }
  const dur = (m) => (m == null ? '' : m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')} min` : `${Math.round(m)} min`);
  $('#resultado').innerHTML = `<div class="card"><h3 style="font-size:18px">${r.rutas.length} ruta${r.rutas.length === 1 ? '' : 's'} · ${num(r.kmTotal, 1)} km${r.minutosTotal ? ` · ${dur(r.minutosTotal)}` : ''}</h3>
    <p class="hint">${esc(r.fuente ?? '')}</p>
    ${r.advertencias.map((a) => `<p class="hint" style="color:var(--warn)">⚠ ${esc(a)}</p>`).join('')}
    <div style="display:grid;gap:10px;margin-top:10px">${r.rutas.map((ru, i) => `<div class="ruta" style="border-color:${COLORES[i % COLORES.length]}">
      <h4>Recolector ${i + 1} · ${ru.orden.length} paradas · ${num(ru.km, 1)} km${ru.minutos ? ` · ${dur(ru.minutos)}` : ''}${ru.kg ? ` · ${num(ru.kg)} kg` : ''}</h4>
      <ol>${ru.orden.map((p) => `<li>${esc(p.nombre)}</li>`).join('')}</ol>
      <div class="lnk"><a class="btn sec2 small" href="${esc(linkGoogleMaps(db.deposito, ru.orden))}" target="_blank" rel="noopener">Abrir en Google Maps${ru.orden.length > 9 ? ' (primeras 9)' : ''}</a><button class="btn sec2 small" type="button" data-copiar-ruta="${i}">Copiar para WhatsApp</button></div>
    </div>`).join('')}</div></div>`;
}

document.addEventListener('input', (e) => {
  const n = e.target.closest('[data-pnombre]');
  const k = e.target.closest('[data-pkg]');
  if (n) { const p = db.puntos.find((x) => x.id === n.dataset.pnombre); if (p) { p.nombre = n.value; guardar(); } }
  if (k) { const p = db.puntos.find((x) => x.id === k.dataset.pkg); if (p) { p.kg = Number(k.value) || 0; guardar(); ultimoPlan = null; renderResultado(); } }
  const zona = (attr) => db.zonas.find((z) => z.id === e.target.dataset[attr]);
  if (e.target.dataset.znombre) { const z = zona('znombre'); if (z) { z.nombre = e.target.value; guardar(); } }
  if (e.target.dataset.zfactor) { const z = zona('zfactor'); if (z) { z.factor = Math.max(1, Number(e.target.value) || 1); guardar(); } }
  if (e.target.dataset.zhoras) {
    const z = zona('zhoras');
    const horas = e.target.value.split(',').map((t) => t.trim().split('-').map((x) => x.trim())).filter((h) => h.length === 2 && h.every((x) => /^\d{1,2}:\d{2}$/.test(x)));
    if (z && horas.length) { z.horarios = horas; guardar(); }
  }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.zactiva) { const z = db.zonas.find((x) => x.id === e.target.dataset.zactiva); if (z) { z.activa = e.target.checked; guardar(); ultimoPlan = null; renderRutas(); } }
  if (e.target.dataset.zfactor || e.target.dataset.zhoras) { ultimoPlan = null; renderRutas(); }
  if (e.target.id === 'usarPico' || e.target.id === 'horaSalida') { ultimoPlan = null; renderRutas(); }
});
document.addEventListener('click', async (e) => {
  const zq = e.target.closest('[data-zquitar]');
  if (zq) { db.zonas = db.zonas.filter((z) => z.id !== zq.dataset.zquitar); guardar(); ultimoPlan = null; renderRutas(); }
  const q = e.target.closest('[data-pquitar]');
  if (q) { db.puntos = db.puntos.filter((x) => x.id !== q.dataset.pquitar); ultimoPlan = null; guardar(); renderRutas(); }
  const c = e.target.closest('[data-copiar-ruta]');
  if (c && ultimoPlan) {
    const ru = ultimoPlan.rutas[+c.dataset.copiarRuta];
    const texto = `*Ruta recolector ${+c.dataset.copiarRuta + 1}* (${num(ru.km, 1)} km${ru.minutos ? `, ~${Math.round(ru.minutos)} min` : ''})\n${ru.orden.map((p, i) => `${i + 1}. ${p.nombre}`).join('\n')}\n${linkGoogleMaps(db.deposito, ru.orden)}`;
    try { await navigator.clipboard.writeText(texto); c.textContent = 'Copiado'; } catch { c.textContent = 'No se pudo copiar'; }
    setTimeout(() => { c.textContent = 'Copiar para WhatsApp'; }, 1500);
  }
});

$('#modoDeposito').addEventListener('click', () => { modoDeposito = !modoDeposito; $('#modoDeposito').textContent = modoDeposito ? 'Tocá el mapa…' : 'Fijar depósito en el mapa'; });
$('#borrarPuntos').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (b.dataset.confirmar !== '1') { b.dataset.confirmar = '1'; b.textContent = '¿Borrar todos?'; setTimeout(() => { b.dataset.confirmar = ''; b.textContent = 'Borrar puntos'; }, 3000); return; }
  db.puntos = []; ultimoPlan = null; guardar(); renderRutas();
});
$('#modoZona').addEventListener('click', () => { modoZona = !modoZona; $('#modoZona').textContent = modoZona ? 'Tocá el mapa…' : 'Agregar zona tocando el mapa'; });
$('#zonasSugeridas').addEventListener('click', () => { db.zonas = copiaZonas(); guardar(); ultimoPlan = null; renderRutas(); });
{ const d = new Date(); $('#horaSalida').value = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }

let calculando = false;
$('#calcular').addEventListener('click', async () => {
  if (calculando) return;
  if (!db.deposito) { $('#buscarMsg').textContent = 'Fijá el depósito antes de calcular.'; return; }
  if (!db.puntos.length) { $('#buscarMsg').textContent = 'Agregá al menos un punto.'; return; }
  calculando = true;
  const boton = $('#calcular');
  boton.textContent = 'Calculando…';
  const todos = [db.deposito, ...db.puntos];
  let km;
  let minutos;
  let fuente;
  if ($('#modoDist').value === 'calles' && todos.length <= MAX_PUNTOS_OSRM) {
    try {
      ({ km, minutos } = await matrizOSRM(todos));
      fuente = 'Distancias y tiempos por calle (OpenStreetMap / OSRM), sin tráfico en vivo.';
    } catch {
      fuente = 'No se pudo consultar las calles: distancias estimadas (línea recta × 1,3, 25 km/h).';
    }
  } else if ($('#modoDist').value === 'calles') {
    fuente = `Más de ${MAX_PUNTOS_OSRM - 1} puntos: distancias estimadas (línea recta × 1,3, 25 km/h).`;
  }
  if (!km) {
    km = matrizDistancias(todos);
    minutos = minutosDesdeKm(km);
    fuente ??= 'Distancias estimadas: línea recta × 1,3 y 25 km/h de promedio.';
  }
  const hora = $('#horaSalida').value;
  if ($('#usarPico').checked) {
    const r = aplicarHoraPico(minutos, todos, db.zonas, hora);
    minutos = r.minutos;
    fuente += r.activas.length ? ` Hora pico a las ${hora}: se evitan ${r.activas.map((z) => z.nombre).join(', ')}.` : ` A las ${hora} no hay zonas de hora pico activas.`;
  }
  const cap = Number($('#capKg').value);
  const mp = Number($('#maxPar').value);
  ultimoPlan = planificarRutas({
    deposito: db.deposito, puntos: db.puntos, matriz: minutos, matrizKm: km,
    minutosPorParada: Math.max(0, Number($('#minParada').value) || 0),
    recolectores: Math.max(1, Number($('#nRec').value) || 1),
    capacidadKg: cap > 0 ? cap : Infinity, maxParadas: mp > 0 ? mp : Infinity,
  });
  ultimoPlan.fuente = fuente;
  trazados = [];
  renderRutas();
  encuadrar();
  if (fuente.startsWith('Distancias y tiempos por calle')) {
    const plan = ultimoPlan;
    trazados = await Promise.all(plan.rutas.map((r) => trazadoOSRM([db.deposito, ...r.orden, db.deposito]).catch(() => null)));
    if (plan === ultimoPlan) renderRutas();
  }
  boton.textContent = 'Calcular rutas';
  calculando = false;
});

async function buscar() {
  const t = $('#buscar').value.trim();
  if (!t) return;
  const msg = $('#buscarMsg');
  const c = leerCoordenadas(t);
  if (c) { finalizarBusqueda(c, 'Punto'); return; }
  msg.textContent = 'Buscando…';
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=py&accept-language=es&q=${encodeURIComponent(t)}`;
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    const d = await r.json();
    if (!d.length) { msg.textContent = 'No encontré esa dirección. Probá con calle y ciudad, o pegá coordenadas.'; return; }
    finalizarBusqueda({ lat: +(+d[0].lat).toFixed(6), lng: +(+d[0].lon).toFixed(6) }, t);
  } catch { msg.textContent = 'No se pudo buscar. Pegá coordenadas o tocá el mapa.'; }
}
function finalizarBusqueda(p, nombre) {
  if (!db.deposito) db.deposito = { ...p, nombre: 'Depósito' };
  else agregarPunto(p, nombre);
  $('#buscar').value = '';
  ultimoPlan = null; guardar(); renderRutas();
  mapa?.panTo([p.lat, p.lng]);
}
$('#btnBuscar').addEventListener('click', buscar);
$('#buscar').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } });

// ───────────── Datos ─────────────
const msgDatos = (t) => { $('#datosMsg').textContent = t; };
$('#copiarRespaldo').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(JSON.stringify({ app: 'tape', version: 1, fecha: hoy, datos: db })); msgDatos('Respaldo copiado. Pegalo en un archivo o en tu correo.'); } catch { msgDatos('No se pudo copiar.'); }
});
$('#restaurar').addEventListener('click', () => {
  try {
    const d = JSON.parse($('#pegarRespaldo').value);
    const datos = d.datos ?? d;
    if (!Array.isArray(datos.vehiculos)) throw new Error();
    db = { ...vacio(), ...datos, esEjemplo: false };
    guardar(); $('#pegarRespaldo').value = ''; msgDatos('Datos restaurados.'); render('datos');
  } catch { msgDatos('Ese texto no es un respaldo de Tape.'); }
});
document.querySelectorAll('[data-csv]').forEach((b) => b.addEventListener('click', async () => {
  const t = b.dataset.csv;
  const filas = db[t].map((r) => {
    const o = { ...r };
    if ('vehiculoId' in o) { o.vehiculo = chapa(o.vehiculoId); delete o.vehiculoId; }
    delete o.id; delete o.vencimientos;
    return o;
  });
  try { await navigator.clipboard.writeText(aCSV(filas).replace(/;/g, '\t')); msgDatos(`Tabla de ${t} copiada: pegala en Excel.`); } catch { msgDatos('No se pudo copiar.'); }
}));
$('#borrarTodo').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (b.dataset.confirmar !== '1') { b.dataset.confirmar = '1'; b.textContent = '¿Seguro? No se puede deshacer'; setTimeout(() => { b.dataset.confirmar = ''; b.textContent = 'Borrar todo'; }, 4000); return; }
  db = vacio(); ultimoPlan = null; guardar(); msgDatos('Datos borrados.'); render('datos');
});
$('#cargarEjemplo').addEventListener('click', () => { db = { ...vacio(), ...ejemplo(), esEjemplo: true }; ultimoPlan = null; guardar(); encuadrar(); msgDatos('Datos de ejemplo cargados.'); render('datos'); });
$('#limpiarEjemplo').addEventListener('click', () => { db = vacio(); ultimoPlan = null; guardar(); location.hash = '#vehiculos'; mostrar(); });

mostrar();
