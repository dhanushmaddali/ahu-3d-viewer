import * as THREE from 'three';

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, p) => a + (b - a) * p;
const rnd = (a, b) => a + Math.random() * (b - a);
const fmt = (v, unit = '') => (v === null || v === undefined) ? '-' : `${Number(v).toFixed(1)}${unit ? ' ' + unit : ''}`;
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeBack = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
const PANEL_KEYS = ['RAT', 'SAT', 'RA_CO2', 'DPT', 'VFD_FB', 'CHW_FB', 'POWER', 'FILTER', 'RUN_TODAY', 'TRIP', 'COMM', 'VFD_STATUS'];
const POLL_MS = 3000;
const BW = 20, BD = 10;

// ---------- fixed day palette ----------
const P = { bg: 0xdfe9f1, grid: 0x0d9488, gridLine: 0xb9c8d8, slab: 0xcbd5e1,
  shell: 0x0284c7, edge: 0x0d9488, stop: 0x94a3b8, ok: 0x16a34a,
  alarm: 0xdc2626, hemiSky: 0xffffff, hemiGround: 0xc7d6e4, sun: 0.9 };

// ---------- settings ----------
const SETTINGS_KEY = 'ahu3d.settings';
const DEFAULT_API_BASE = 'https://gxrpugiakbmctzxquvld.supabase.co/functions/v1/ahu-api';
const requestedApiBase = new URLSearchParams(location.search).get('apiBase');
const twinPath = location.pathname.lastIndexOf('/twin/');
const SAME_ORIGIN = (() => {
  if (!location.protocol.startsWith('http')) return DEFAULT_API_BASE;
  if (requestedApiBase) {
    try {
      const candidate = new URL(requestedApiBase);
      if (candidate.protocol === 'https:' &&
          (candidate.hostname === 'supabase.co' || candidate.hostname.endsWith('.supabase.co')) &&
          candidate.pathname.replace(/\/+$/, '') === '/functions/v1/ahu-api' &&
          !candidate.username && !candidate.password && !candidate.search && !candidate.hash) {
        return candidate.href.replace(/\/+$/, '');
      }
    } catch { /* ignore invalid URL parameters */ }
  }
  if (location.hostname === 'dhanushmaddali.github.io') return DEFAULT_API_BASE;
  return `${location.origin}${twinPath >= 0 ? location.pathname.slice(0, twinPath) : ''}`;
})();
let settings = { mode: 'demo', url: SAME_ORIGIN, key: '' };
try { settings = { ...settings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; } catch { /* ignore */ }

// ---------- data sources (same shapes, so the scene does not care which is active) ----------
class DemoSource {
  constructor() {
    this.name = 'Demo';
    this.oat = 36.8; this.rh = 47.2; this.co2 = 424;
    this.equipment = [];
    for (let i = 1; i <= 5; i++) this.equipment.push(this.make('11', i));
    for (let i = 1; i <= 4; i++) this.equipment.push(this.make('12', i));
  }
  make(floor, idx) {
    const running = !(floor === '11' && idx === 2);
    return {
      id: `F${floor}_AHU_${idx}`, name: `${floor}F AHU-${idx}`, floor: `${floor}F`, running,
      fan: running ? rnd(55, 95) : 0, sat: rnd(18.5, 20.5), rat: rnd(22, 23.5), co2: rnd(700, 950),
      dpt: rnd(66, 74), chw: running ? rnd(20, 60) : 0, power: running ? rnd(3, 6) : 0.2,
      filter: (floor === '12' && idx === 2) ? 'Dirty' : 'Normal', today: rnd(3, 6),
    };
  }
  tick() {
    for (const u of this.equipment) {
      if (u.running) {
        u.sat = clamp(u.sat + rnd(-0.1, 0.1), 17, 22);
        u.rat = clamp(u.rat + rnd(-0.1, 0.1), 20, 25);
        u.co2 = clamp(u.co2 + rnd(-15, 15), 600, 1100);
        u.dpt = clamp(u.dpt + rnd(-0.6, 0.6), 60, 80);
        u.fan = clamp(u.fan + rnd(-2, 2), 40, 100);
        u.power = clamp(u.power + rnd(-0.1, 0.1), 2, 7);
      }
    }
    this.oat = clamp(this.oat + rnd(-0.1, 0.1), 34, 39);
  }
  alarmsOf(u) {
    const a = [];
    if (u.filter !== 'Normal') a.push({ key: 'FILTER', label: 'Filter status', value: u.filter });
    if (u.co2 > 1000) a.push({ key: 'RA_CO2', label: 'Return air CO₂', value: fmt(u.co2, 'ppm') });
    return a;
  }
  summary(u) {
    return { id: u.id, name: u.name, floor: u.floor, running: u.running, fan_pct: u.fan,
      sat: u.sat, rat: u.rat, co2: u.co2, power_kw: u.power, alarm_count: this.alarmsOf(u).length };
  }
  async site() {
    const alarms = this.equipment.reduce((n, u) => n + this.alarmsOf(u).length, 0);
    return {
      name: 'Smart Digital Twin - Demo Site', source: this.name,
      running: this.equipment.filter((u) => u.running).length, total: this.equipment.length, alarms,
      env: { OAT: fmt(this.oat, '°C'), OA_RH: fmt(this.rh, '%RH'), OA_CO2: fmt(this.co2, 'ppm') },
    };
  }
  async units() { return this.equipment.map((u) => this.summary(u)); }
  async detail(id) {
    const u = this.equipment.find((x) => x.id === id);
    if (!u) throw new Error('Unknown unit');
    const p = (label, display, alarm = false) => ({ label, display, alarm });
    const points = {
      RAT: p('Return air temp', fmt(u.rat, '°C')),
      SAT: p('Supply air temp', fmt(u.sat, '°C')),
      RA_CO2: p('Return air CO₂', fmt(u.co2, 'ppm'), u.co2 > 1000),
      DPT: p('Duct pressure', fmt(u.dpt, 'Pa')),
      VFD_FB: p('Fan speed', fmt(u.fan, '%')),
      CHW_FB: p('Chilled water valve', fmt(u.chw, '%')),
      POWER: p('Power', fmt(u.power, 'kW')),
      FILTER: p('Filter status', u.filter, u.filter !== 'Normal'),
      RUN_TODAY: p('Run hours today', fmt(u.today, 'h')),
      TRIP: p('AHU trip', 'Normal'),
      COMM: p('Controller', 'Normal'),
      VFD_STATUS: p('VFD status', 'OK'),
    };
    return { id: u.id, name: u.name, floor: u.floor, running: u.running, alarm_count: this.alarmsOf(u).length, points };
  }
}

class ApiSource {
  constructor(url, key) { this.name = 'Live'; this.base = url.replace(/\/+$/, ''); this.key = key; }
  async get(path) {
    let r;
    try { r = await fetch(this.base + path, { headers: { 'X-API-Key': this.key } }); }
    catch { throw new Error('Cannot reach the server'); }
    if (r.status === 401) throw new Error('Wrong API key');
    if (!r.ok) throw new Error(`Server error ${r.status}`);
    return r.json();
  }
  async site() {
    const s = await this.get('/api/site');
    return { name: s.site, source: s.source, running: s.running, total: s.ahu_count, alarms: s.active_alarms,
      env: Object.fromEntries(s.environment.map((p) => [p.name, p.display])) };
  }
  async units() {
    const list = await this.get('/api/equipment');
    return list.map((e) => ({ id: e.id, name: e.name, floor: e.floor, running: e.running, fan_pct: e.fan_pct,
      sat: e.sat, rat: e.rat, co2: e.co2, power_kw: e.power_kw, alarm_count: e.alarm_count }));
  }
  async detail(id) {
    const d = await this.get(`/api/equipment/${encodeURIComponent(id)}`);
    const points = {};
    d.groups.forEach((g) => g.points.forEach((p) => { points[p.name] = { label: p.label, display: p.display, alarm: p.alarm }; }));
    return { id: d.id, name: d.name, floor: d.floor, running: d.running, alarm_count: d.alarm_count, points };
  }
}

let source = new DemoSource();
let online = true;

// ---------- HUD helpers ----------
function setText(el, text) {
  if (el.textContent === text) return;
  el.textContent = text;
  el.classList.remove('bump');
  void el.offsetWidth;          // restart the CSS animation
  el.classList.add('bump');
}
function setBadge(text, cls = '') {
  const b = $('modeBadge');
  b.textContent = text;
  b.className = 'badge ' + cls;
}

// ---------- toast ----------
let toastTimer = null;
function toast(msg, isError = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast' + (isError ? ' error' : '');
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
}

// ---------- connection ----------
async function connect() {
  // first visit on a page served by the backend: use it as the live source if it is reachable
  if (!localStorage.getItem(SETTINGS_KEY) && location.protocol.startsWith('http') && settings.key) {
    try {
      const r = await fetch(SAME_ORIGIN + '/api/health');
      if (r.ok) settings = { ...settings, mode: 'live', url: SAME_ORIGIN };
    } catch { /* not served by the backend */ }
  }
  if (settings.mode === 'demo') {
    source = new DemoSource();
    setBadge('DEMO', 'demo');
    online = true;
    return;
  }
  const live = new ApiSource(settings.url, settings.key);
  try {
    await live.get('/api/health');
    await live.get('/api/site');
    source = live;
    setBadge('LIVE');
    online = true;
  } catch (err) {
    toast(`${err.message}. Showing demo data.`, true);
    source = new DemoSource();
    setBadge('OFFLINE · DEMO', 'off');
    online = false;
  }
}

// ---------- animation engine ----------
let T = 0;                         // elapsed seconds
const anims = [];
function tween(duration, step, { delay = 0, ease = easeOut, tag = '', onDone = null } = {}) {
  anims.push({ start: T + delay, duration, step, ease, tag, onDone });
}
function stopTweens(tag) {
  for (let i = anims.length - 1; i >= 0; i--) if (anims[i].tag === tag) anims.splice(i, 1);
}
function runTweens() {
  for (let i = anims.length - 1; i >= 0; i--) {
    const a = anims[i];
    if (T < a.start) continue;
    const p = Math.min(1, (T - a.start) / a.duration);
    a.step(a.ease(p));
    if (p >= 1) {
      anims.splice(i, 1);
      if (a.onDone) a.onDone();
    }
  }
}

// ---------- renderer, camera and light ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
$('scene').appendChild(renderer.domElement);
const canvas = renderer.domElement;

const scene = new THREE.Scene();
scene.background = new THREE.Color(P.bg);
scene.fog = new THREE.Fog(P.bg, 55, 120);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300);

const hemi = new THREE.HemisphereLight(P.hemiSky, P.hemiGround, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, P.sun);
sun.position.set(15, 30, 10);
scene.add(sun);

const target = new THREE.Vector3(0, 3.5, 0);
const HOME = { theta: 0.7455, phi: 1.2, r: 37.9 };
const orbit = { ...HOME };
let autoRotate = false;
let labelsOn = true;
let floorFilter = 'all';
let selectedId = null;

function placeCamera() {
  const { theta, phi, r } = orbit;
  camera.position.set(
    target.x + r * Math.sin(phi) * Math.sin(theta),
    target.y + r * Math.cos(phi),
    target.z + r * Math.sin(phi) * Math.cos(theta));
  camera.lookAt(target);
}

// ---------- building ----------
let grid = null;
const slabs = [];
let shellMat, edgeMat;
const labelsHost = $('labels');
const bodies = [];
const units = new Map();
const tags = [];

function buildGrid() {
  if (grid) scene.remove(grid);
  grid = new THREE.GridHelper(80, 40, P.grid, P.gridLine);
  grid.position.y = -0.01;
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);
}

function addTag(text, anchor) {
  const el = document.createElement('div');
  el.className = 'tag';
  el.textContent = text;
  labelsHost.appendChild(el);
  const tag = { el, anchor, hidden: false, floor: null, visible: true };
  tags.push(tag);
  return tag;
}

function buildBuilding() {
  shellMat = new THREE.MeshPhysicalMaterial({ color: P.shell, transparent: true, opacity: 0.07, roughness: 0.1, depthWrite: false });
  const shell = new THREE.Mesh(new THREE.BoxGeometry(BW, 8, BD), shellMat);
  shell.position.y = 4;
  scene.add(shell);
  edgeMat = new THREE.LineBasicMaterial({ color: P.edge, transparent: true, opacity: 0.75 });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BW, 8, BD)), edgeMat);
  edges.position.y = 4;
  scene.add(edges);
  [0, 4, 8].forEach((y, i) => {
    const mat = new THREE.MeshStandardMaterial({ color: P.slab, roughness: 0.9 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(BW, 0.25, BD), mat);
    slab.position.y = y;
    slab.scale.y = 0.001;
    scene.add(slab);
    slabs.push(slab);
    // slabs rise into place one after another
    tween(0.9, (p) => { slab.scale.y = Math.max(0.001, p); }, { delay: 0.2 + i * 0.25, ease: easeOut });
  });
  addTag('12F', new THREE.Vector3(-BW / 2 - 1.5, 4.6, 0)).floor = '12';
  addTag('11F', new THREE.Vector3(-BW / 2 - 1.5, 0.6, 0)).floor = '11';
  buildGrid();
}

function makeUnit(e) {
  const m = e.id.match(/^F(\d+)_AHU_(\d+)$/);
  if (!m) return null;
  const upper = m[1] === '11';
  const idx = Number(m[2]);
  const floorY = upper ? 0.125 : 4.125;
  const x = upper ? -8 + (idx - 1) * 4 : -6 + (idx - 1) * 4;
  const z = upper ? 2 : -2;
  const order = units.size;

  const group = new THREE.Group();
  group.position.set(x, floorY, z);
  group.scale.setScalar(0.001);
  tween(0.8, (p) => group.scale.setScalar(Math.max(0.001, p)), { delay: 0.7 + order * 0.09, ease: easeBack });

  const mat = new THREE.MeshStandardMaterial({ color: P.stop, metalness: 0.3, roughness: 0.45 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 1.6), mat);
  body.position.y = 0.85;
  body.userData.id = e.id;
  group.add(body);
  bodies.push(body);

  // fan on the supply face
  const hub = new THREE.Group();
  hub.position.set(1.32, 0.85, 0);
  hub.rotation.z = Math.PI / 2;
  const spinner = new THREE.Group();
  hub.add(spinner);
  spinner.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 24),
    new THREE.MeshStandardMaterial({ color: 0x0f172a })));
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 });
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.9), bladeMat);
    blade.rotation.y = (i * Math.PI) / 4;
    spinner.add(blade);
  }
  group.add(hub);

  // supply air (blue, leaving the fan) and return air (purple, coming back)
  const supplyMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
  const returnMat = new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.9 });
  const supply = [], ret = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), supplyMat);
    s.position.set(1.8 + i * 0.6, 0.85, 0);
    group.add(s);
    supply.push(s);
  }
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), returnMat);
    r.position.set(4.4 - i * 0.9, 0.5, 0.5);
    group.add(r);
    ret.push(r);
  }

  // alarm halo on the floor, and a selection ring
  const haloMat = new THREE.MeshBasicMaterial({ color: P.alarm, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.85, 48), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  group.add(halo);
  const selMat = new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const sel = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.25, 64), selMat);
  sel.rotation.x = -Math.PI / 2;
  sel.position.y = 0.05;
  group.add(sel);

  scene.add(group);
  const tag = addTag(e.name, new THREE.Vector3(x, floorY + 2.6, z));
  tag.floor = m[1];
  const unit = { id: e.id, group, body, mat, spinner, supply, ret, halo, haloMat, sel, selMat,
    tag, data: e, speed: 0, alarm: false, running: false, shown: true, haloO: 0, selO: 0 };
  units.set(e.id, unit);
  return unit;
}

function syncUnit(e) {
  const u = units.get(e.id) || makeUnit(e);
  if (!u) return;
  u.data = e;
  u.alarm = e.alarm_count > 0;
  u.running = e.running;
  u.speed = e.running ? (e.fan_pct ?? 0) / 100 : 0;
  u.mat.color.setHex(u.alarm ? P.alarm : (e.running ? P.ok : P.stop));
  u.tag.el.textContent = e.name + (u.alarm ? '  ⚠' : '');
  u.tag.el.classList.toggle('alarm', u.alarm);
  u.supply.forEach((s) => { s.visible = e.running; });
  u.ret.forEach((r) => { r.visible = e.running; });
}

function syncAllUnits() {
  for (const u of units.values()) syncUnit(u.data);
}

// ---------- per-frame animation ----------
function animateScene(dt) {
  for (const u of units.values()) {
    u.spinner.rotation.y += dt * u.speed * 14;
    if (u.running) {
      for (const s of u.supply) {
        s.position.x += dt * (0.6 + u.speed * 2.2);
        if (s.position.x > 4.4) s.position.x = 1.8;
      }
      for (const r of u.ret) {
        r.position.x -= dt * (0.5 + u.speed * 1.6);
        if (r.position.x < 1.8) r.position.x = 4.4;
      }
    }
    // body glow: red pulse for alarms, soft green for running
    if (u.alarm) {
      u.mat.emissive.setHex(P.alarm);
      u.mat.emissiveIntensity = 0.25 + 0.2 * Math.sin(T * 5);
    } else if (u.running) {
      u.mat.emissive.setHex(P.ok);
      u.mat.emissiveIntensity = 0.1 + 0.05 * Math.sin(T * 2 + u.group.position.x);
    } else {
      u.mat.emissiveIntensity = 0;
    }
    // alarm halo expands and fades; selection ring turns slowly
    const pulse = 0.5 + 0.5 * Math.sin(T * 3.2);
    const haloTarget = u.alarm ? 0.2 + 0.35 * pulse : 0;
    u.haloO += (haloTarget - u.haloO) * Math.min(1, dt * 6);
    u.haloMat.opacity = u.haloO;
    u.halo.scale.setScalar(u.alarm ? 1 + 0.18 * pulse : 1);
    const selTarget = selectedId === u.id ? 0.9 : 0;
    u.selO += (selTarget - u.selO) * Math.min(1, dt * 8);
    u.selMat.opacity = u.selO;
    u.sel.rotation.z += dt * 0.8;
  }
}

function setFloorFilter(f) {
  floorFilter = f;
  document.querySelectorAll('#floorSeg button').forEach((x) => x.classList.toggle('on', x.dataset.floor === f));
  for (const u of units.values()) {
    const show = f === 'all' || u.data.floor === f + 'F';
    if (show === u.shown) continue;
    u.shown = show;
    if (show) {
      u.group.visible = true;
      tween(0.5, (p) => u.group.scale.setScalar(Math.max(0.001, p)), { ease: easeBack });
    } else {
      tween(0.3, (p) => u.group.scale.setScalar(Math.max(0.001, 1 - p)), {
        ease: easeInOut, onDone: () => { u.group.visible = false; } });
    }
  }
  for (const t of tags) if (t.floor) t.hidden = f !== 'all' && t.floor !== f;
}

// ---------- labels ----------
const tmp = new THREE.Vector3();
function updateLabels() {
  for (const t of tags) {
    const want = labelsOn && !t.hidden;
    tmp.copy(t.anchor).project(camera);
    const onScreen = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
    if (want && onScreen) {
      t.el.style.left = (tmp.x * 0.5 + 0.5) * innerWidth + 'px';
      t.el.style.top = (-tmp.y * 0.5 + 0.5) * innerHeight + 'px';
    }
    const opacity = want && onScreen ? '1' : '0';
    if (t.el.style.opacity !== opacity) t.el.style.opacity = opacity;
    t.el.style.pointerEvents = 'none';
  }
}

// ---------- camera moves ----------
function glideTo(unit) {
  const from = target.clone();
  const to = new THREE.Vector3(unit.group.position.x, 1.2, unit.group.position.z);
  const r0 = orbit.r, phi0 = orbit.phi, r1 = 17, phi1 = 0.95;
  stopTweens('camera');
  tween(1.1, (p) => {
    target.lerpVectors(from, to, p);
    orbit.r = lerp(r0, r1, p);
    orbit.phi = lerp(phi0, phi1, p);
  }, { ease: easeInOut, tag: 'camera' });
}
function resetView() {
  const from = target.clone();
  const r0 = orbit.r, phi0 = orbit.phi, th0 = orbit.theta;
  stopTweens('camera');
  tween(1.1, (p) => {
    target.lerpVectors(from, new THREE.Vector3(0, 3.5, 0), p);
    orbit.r = lerp(r0, HOME.r, p);
    orbit.phi = lerp(phi0, HOME.phi, p);
    orbit.theta = lerp(th0, HOME.theta, p);
  }, { ease: easeInOut, tag: 'camera' });
}
function introFlyIn() {
  orbit.theta = HOME.theta + 1.3;
  orbit.phi = 1.45;
  orbit.r = 72;
  stopTweens('camera');
  tween(3.2, (p) => {
    orbit.theta = lerp(HOME.theta + 1.3, HOME.theta, p);
    orbit.phi = lerp(1.45, HOME.phi, p);
    orbit.r = lerp(72, HOME.r, p);
  }, { ease: easeOut, tag: 'camera' });
  setTimeout(() => $('intro').classList.add('done'), 2600);
  setTimeout(() => $('intro').remove(), 3600);
}

// ---------- detail panel ----------
const panel = $('panel');
const lastVals = new Map();

async function showDetail(id) {
  const d = await source.detail(id);
  selectedId = id;
  const state = d.running ? 'ok' : 'stop';
  const prev = lastVals.get(id) || {};
  const now = {};
  const rows = PANEL_KEYS.filter((k) => d.points[k]).map((k) => {
    const p = d.points[k];
    now[k] = p.display;
    const changed = prev[k] !== undefined && prev[k] !== p.display;
    return `<div class="line ${changed ? 'flash' : ''}"><span>${esc(p.label)}</span>` +
           `<span class="val ${p.alarm ? 'bad' : ''}">${esc(p.display)}</span></div>`;
  }).join('');
  lastVals.set(id, now);
  const wasHidden = panel.hidden;
  panel.innerHTML =
    `<button class="close" id="btnClose" aria-label="Close">✕</button>` +
    `<h2>${esc(d.name)}</h2>` +
    `<div class="sub">${esc(d.floor)}</div>` +
    `<span class="pill ${state}">${d.running ? 'Running' : 'Stopped'}</span>` +
    (d.alarm_count ? `<span class="pill alarm">${d.alarm_count} alarm(s)</span>` : '') +
    `<div style="margin-top:10px">${rows}</div>`;
  if (wasHidden) {
    panel.style.animation = 'none';
    void panel.offsetWidth;
    panel.style.animation = '';
  }
  panel.hidden = false;
  for (const t of tags) t.el.classList.toggle('selected', units.has(id) && t.el.textContent.startsWith(d.name));
}

function closePanel() {
  selectedId = null;
  panel.hidden = true;
  for (const t of tags) t.el.classList.remove('selected');
}

panel.addEventListener('click', (e) => { if (e.target.id === 'btnClose') closePanel(); });

// ---------- picking and camera control ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) {
    if (!drag.moved) stopTweens('camera');
    drag.moved = true;
  }
  if (drag.moved) {
    orbit.theta -= (e.clientX - drag.x) * 0.006;
    orbit.phi = clamp(orbit.phi - (e.clientY - drag.y) * 0.006, 0.2, 1.5);
    drag.x = e.clientX;
    drag.y = e.clientY;
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (drag && !drag.moved) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(bodies, false)[0];
    if (hit) {
      const unit = units.get(hit.object.userData.id);
      glideTo(unit);
      showDetail(unit.id).catch((err) => toast(err.message, true));
    }
  }
  drag = null;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  stopTweens('camera');
  orbit.r = clamp(orbit.r + e.deltaY * 0.03, 9, 70);
}, { passive: false });

// ---------- HUD and refresh ----------
function updateHud(s) {
  setText($('siteName'), s.name);
  setText($('ahuRun'), `${s.running} / ${s.total}`);
  setText($('alarmCount'), String(s.alarms));
  $('alarmCount').style.color = s.alarms ? 'var(--danger)' : 'var(--ok)';
  setText($('oat'), s.env.OAT ?? '-');
  setText($('rh'), s.env.OA_RH ?? '-');
  setText($('co2'), s.env.OA_CO2 ?? '-');
}

let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    if (source instanceof DemoSource) source.tick();
    const [site, list] = await Promise.all([source.site(), source.units()]);
    updateHud(site);
    list.forEach(syncUnit);
    if (!online && source instanceof ApiSource) { online = true; setBadge('LIVE'); }
    if (selectedId && !panel.hidden) await showDetail(selectedId);
  } catch (err) {
    if (source instanceof ApiSource) {
      online = false;
      setBadge('OFFLINE', 'off');
      setText($('siteName'), err.message);
    }
  } finally {
    refreshing = false;
  }
}

// ---------- controls ----------
$('btnReset').onclick = () => resetView();
$('btnRotate').onclick = (e) => {
  autoRotate = !autoRotate;
  e.currentTarget.classList.toggle('on', autoRotate);
};
$('btnLabels').onclick = (e) => {
  labelsOn = !labelsOn;
  e.currentTarget.classList.toggle('on', labelsOn);
};
document.querySelectorAll('#floorSeg button').forEach((b) => { b.onclick = () => setFloorFilter(b.dataset.floor); });

const modal = $('settings');
function openSettings() {
  document.querySelectorAll('input[name="mode"]').forEach((r) => { r.checked = r.value === settings.mode; });
  $('setUrl').value = settings.url;
  $('setKey').value = settings.key;
  modal.hidden = false;
}
function readSettingsForm() {
  const mode = document.querySelector('input[name="mode"]:checked')?.value || 'demo';
  return { mode, url: $('setUrl').value.trim() || SAME_ORIGIN, key: $('setKey').value.trim() };
}
$('btnSettings').onclick = openSettings;
$('btnCancel').onclick = () => { modal.hidden = true; };
$('btnTest').onclick = async () => {
  const s = readSettingsForm();
  try {
    await new ApiSource(s.url, s.key).get('/api/site');
    toast('Connected to the server');
  } catch (err) {
    toast(err.message, true);
  }
};
$('btnSave').onclick = async () => {
  settings = readSettingsForm();
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  modal.hidden = true;
  await connect();
  await refresh();
};

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- start ----------
buildBuilding();
introFlyIn();
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  T = clock.elapsedTime;
  if (autoRotate) orbit.theta += dt * 0.2;
  runTweens();
  animateScene(dt);
  placeCamera();
  renderer.render(scene, camera);
  updateLabels();
  requestAnimationFrame(loop);
}
loop();
connect().then(refresh);
setInterval(refresh, POLL_MS);
