// Main Aether Drift game loop, physics, input handling, and state transitions.

import { AudioSynth } from './audio-synth.js';
import { HudController } from './hud-controller.js';
import { RoverSurfaceMode } from './rover-surface.js';
import { CELESTIAL_SITES, SECTOR_INFO } from './sector-data.js';
import { SpaceRenderer } from './space-renderer.js';

const canvas = document.getElementById('space-canvas');
const ctx = canvas.getContext('2d');

const audio = new AudioSynth();
const spaceRenderer = new SpaceRenderer();
const roverMode = new RoverSurfaceMode();

function createCrystalPods() {
  return [
    { x: 1620, y: 980, collected: false },
    { x: 1850, y: 1120, collected: false },
    { x: 1480, y: 1320, collected: false },
    { x: 2140, y: 1200, collected: false },
    { x: 1180, y: 1180, collected: false },
    { x: 2430, y: 1030, collected: false },
    { x: 960, y: 1650, collected: false },
    { x: 2540, y: 1580, collected: false },
  ];
}

const state = {
  mode: 'orbit',
  modal: null,
  selectedSiteId: 'aurelia-prime',
  autopilotTarget: null,
  scanPulse: 0,
  crystals: 12,
  missionTimeSec: 0,
  ship: {
    x: 1790,
    y: 1030,
    vx: 24,
    vy: -12,
    angle: -0.38,
    thrusting: false,
    boosting: false,
    fuel: 88,
    maxFuel: 100,
    hull: 96,
    energy: 92,
  },
  upgrades: {
    thrusters: 0,
    scanner: 0,
    tanks: 0,
    'rover-rig': 0,
  },
  sites: CELESTIAL_SITES.map((s) => ({
    ...s,
    scanned: s.id === 'kestrel-beacon',
    surfaceVisited: false,
  })),
  pods: createCrystalPods(),
  particles: [],
  logs: [
    {
      stamp: 'T+00:08',
      kind: 'discovery',
      text: 'Kestrel Relay-04 synced: fuel tanks topped off and Cygnus sector beacons mapped.',
    },
    {
      stamp: 'T+00:02',
      kind: 'info',
      text: 'AEV-07 Kepler-Path cleared orbital launch. Approach Aurelia Prime and press E to scan.',
    },
  ],
};

function formatMissionStamp(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(Math.floor(sec % 60)).padStart(2, '0');
  return `T+${m}:${s}`;
}

function addLog(text, kind = 'info') {
  state.logs.unshift({
    stamp: formatMissionStamp(state.missionTimeSec),
    kind,
    text,
  });
  if (state.logs.length > 30) state.logs.length = 30;
  hud.renderLog(state.logs);
}

const hud = new HudController({
  onScanOrDrill: () => handleAction(),
  onToggleSurface: () => toggleSurfaceMode(),
  onToggleModal: (kind) => {
    state.modal = state.modal === kind ? null : kind;
    if (state.modal) hud.openModal(state.modal, state);
    else hud.closeModal();
  },
  onCloseModal: () => {
    state.modal = null;
    hud.closeModal();
  },
  onToggleAudio: () => {
    const on = audio.toggle();
    document.getElementById('btn-audio').textContent = on ? 'SFX ON' : 'SFX OFF';
  },
  onSelectAutopilot: (siteId) => {
    const site = state.sites.find((s) => s.id === siteId);
    if (!site) return;
    state.selectedSiteId = site.id;
    state.autopilotTarget = site;
    state.modal = null;
    hud.closeModal();
    addLog(`Autopilot plotted to ${site.name}.`, 'info');
  },
  onBuyUpgrade: (id, price) => {
    if (state.crystals < price) return;
    state.crystals -= price;
    state.upgrades[id] = (state.upgrades[id] ?? 0) + 1;
    if (id === 'tanks') {
      state.ship.maxFuel += 35;
      state.ship.fuel = Math.min(state.ship.maxFuel, state.ship.fuel + 35);
    }
    audio.playDiscovery();
    addLog(`Installed upgrade: ${id.toUpperCase()} LV ${state.upgrades[id]}.`, 'discovery');
    hud.openModal('upgrades', state);
  },
});

const keys = new Set();

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyE' || e.code === 'Space') {
    e.preventDefault();
    handleAction();
  } else if (e.code === 'KeyL') {
    toggleSurfaceMode();
  } else if (e.code === 'KeyM') {
    state.modal = state.modal === 'map' ? null : 'map';
    if (state.modal) hud.openModal('map', state);
    else hud.closeModal();
  } else if (e.code === 'KeyU') {
    state.modal = state.modal === 'upgrades' ? null : 'upgrades';
    if (state.modal) hud.openModal('upgrades', state);
    else hud.closeModal();
  } else if (e.code === 'KeyV') {
    const on = audio.toggle();
    document.getElementById('btn-audio').textContent = on ? 'SFX ON' : 'SFX OFF';
  } else if (e.code === 'KeyJ') {
    const scannedCount = state.sites.filter((s) => s.scanned).length;
    if (scannedCount >= state.sites.length) {
      audio.playDiscovery();
      addLog('Kronos Warp Gate engaged! Telemetry archived for Outer Rim expedition.', 'discovery');
    }
  } else if (e.code === 'Escape') {
    state.modal = null;
    hud.closeModal();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('click', (e) => {
  if (state.mode !== 'orbit' || state.modal) return;
  const rect = canvas.getBoundingClientRect();
  const clickX = e.clientX - rect.left + (state.ship.x - canvas.width / 2);
  const clickY = e.clientY - rect.top + (state.ship.y - canvas.height / 2);

  let picked = null;
  let best = 140;
  for (const site of state.sites) {
    const d = Math.hypot(site.x - clickX, site.y - clickY);
    if (d < best) {
      best = d;
      picked = site;
    }
  }
  if (picked) {
    state.selectedSiteId = picked.id;
    state.autopilotTarget = picked;
    addLog(`Target locked: ${picked.name}. Autopilot vector engaged.`, 'info');
  } else {
    state.autopilotTarget = { x: clickX, y: clickY, name: 'Waypoint' };
  }
});

function handleAction() {
  if (state.mode === 'surface') {
    roverMode.attemptSample(state, addLog, audio);
    return;
  }

  state.scanPulse = 1;
  state.ship.energy = Math.max(0, state.ship.energy - 8);
  audio.playScanPing();

  const scanRange = 230 + state.upgrades.scanner * 50;
  const near = state.sites.find(
    (s) => Math.hypot(s.x - state.ship.x, s.y - state.ship.y) <= scanRange,
  );
  if (!near) {
    addLog('Deep-pulse scan complete: no major anomaly within sensor range.', 'info');
    return;
  }

  state.selectedSiteId = near.id;
  if (near.isStation) {
    state.ship.fuel = Math.min(state.ship.maxFuel, state.ship.fuel + near.fuelRefill);
    state.ship.hull = Math.min(100, state.ship.hull + near.hullRepair);
  }
  if (!near.scanned) {
    near.scanned = true;
    const reward = near.crystalYield + state.upgrades.scanner * 3;
    state.crystals += reward;
    audio.playDiscovery();
    addLog(`${near.name} scanned (+${reward} Xenocrystals): ${near.discoveryNote}`, 'discovery');
  } else {
    addLog(`${near.name} telemetry refreshed. ${near.landable ? 'Ready for Rover landing [L].' : 'Orbital site charted.'}`, 'info');
  }
}

function toggleSurfaceMode() {
  if (state.mode === 'surface') {
    state.mode = 'orbit';
    addLog(`Launched from ${roverMode.activeSite.name} back into orbital flight.`, 'info');
    return;
  }
  const site = state.sites.find((s) => s.id === state.selectedSiteId);
  if (!site || !site.landable || !site.scanned) {
    addLog('Scan a terrestrial world or moon before deploying the surface rover.', 'hazard');
    return;
  }
  const dist = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
  if (dist > 185) {
    addLog(`Move within 185 km of ${site.name} to deploy the surface rover.`, 'info');
    return;
  }
  state.mode = 'surface';
  state.autopilotTarget = null;
  roverMode.enter(site);
  audio.playDiscovery();
  addLog(`Rover deployed onto ${site.name}. Drive with A/D and drill veins with E.`, 'rover');
}

function updateOrbit(dt) {
  const ship = state.ship;
  const accelBase = 240 + state.upgrades.thrusters * 65;
  let ax = 0;
  let ay = 0;

  if (keys.has('KeyW') || keys.has('ArrowUp')) ay -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) ay += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ax -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ax += 1;

  if (ax !== 0 || ay !== 0) {
    state.autopilotTarget = null;
    const len = Math.hypot(ax, ay);
    ax /= len;
    ay /= len;
  } else if (state.autopilotTarget) {
    const dx = state.autopilotTarget.x - ship.x;
    const dy = state.autopilotTarget.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 115) {
      state.autopilotTarget = null;
    } else {
      ax = dx / dist;
      ay = dy / dist;
    }
  }

  const manualActive = ax !== 0 || ay !== 0;
  ship.boosting = manualActive && (keys.has('ShiftLeft') || keys.has('ShiftRight')) && ship.energy > 5;
  ship.thrusting = manualActive && ship.fuel > 0;

  if (ship.thrusting) {
    const mult = ship.boosting ? 1.65 : 1;
    ship.vx += ax * accelBase * mult * dt;
    ship.vy += ay * accelBase * mult * dt;
    ship.angle = Math.atan2(ay, ax);
    ship.fuel = Math.max(0, ship.fuel - (ship.boosting ? 4.4 : 2.1) * dt);
    if (ship.boosting) ship.energy = Math.max(0, ship.energy - 9 * dt);
    audio.playThrust();

    state.particles.push({
      x: ship.x - Math.cos(ship.angle) * 18,
      y: ship.y - Math.sin(ship.angle) * 18,
      size: ship.boosting ? 6 : 4,
      life: 1,
      color: ship.boosting ? '#ffbe55' : '#4de4ff',
    });
  }

  // Space drag & speed limit
  ship.vx *= Math.pow(0.55, dt);
  ship.vy *= Math.pow(0.55, dt);
  const speed = Math.hypot(ship.vx, ship.vy);
  const maxSpeed = 360 + state.upgrades.thrusters * 55;
  if (speed > maxSpeed) {
    ship.vx = (ship.vx / speed) * maxSpeed;
    ship.vy = (ship.vy / speed) * maxSpeed;
  }

  ship.x = Math.max(80, Math.min(SECTOR_INFO.width - 80, ship.x + ship.vx * dt));
  ship.y = Math.max(80, Math.min(SECTOR_INFO.height - 80, ship.y + ship.vy * dt));

  // Solar recharge near central star + passive cryo cells
  const starDist = Math.hypot(ship.x - SECTOR_INFO.starX, ship.y - SECTOR_INFO.starY);
  if (starDist < 380) {
    ship.energy = Math.min(100, ship.energy + 12 * dt);
    if (starDist < 125) {
      ship.hull = Math.max(5, ship.hull - 9 * dt);
    }
  } else {
    ship.energy = Math.min(100, ship.energy + 3.5 * dt);
  }
  if (state.upgrades.tanks > 0) {
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + state.upgrades.tanks * 1.1 * dt);
  }

  // Collect drifting crystal pods
  for (const pod of state.pods) {
    if (!pod.collected && Math.hypot(pod.x - ship.x, pod.y - ship.y) < 34) {
      pod.collected = true;
      state.crystals += 4;
      ship.fuel = Math.min(ship.maxFuel, ship.fuel + 8);
      audio.playDiscovery();
      addLog('Collected drifting xenocrystal pod (+4 Crystals, +8% Fuel).', 'discovery');
    }
  }

  // Auto-select closest site if nearby
  let nearest = null;
  let minD = Infinity;
  for (const site of state.sites) {
    const d = Math.hypot(site.x - ship.x, site.y - ship.y);
    if (d < minD) {
      minD = d;
      nearest = site;
    }
  }
  if (nearest && minD < 260 && !state.autopilotTarget) {
    state.selectedSiteId = nearest.id;
  }
}

function applyShotPreset() {
  const shot = new URLSearchParams(window.location.search).get('shot');
  if (!shot) return;

  if (shot === 'orbit') {
    state.ship.x = 1855;
    state.ship.y = 1015;
    state.ship.angle = -0.45;
    state.ship.thrusting = true;
    state.selectedSiteId = 'aurelia-prime';
    state.crystals = 18;
    state.sites[0].scanned = true;
    state.sites[1].scanned = true;
    addLog('Aurelia Prime scanned (+8 Xenocrystals): Upper cloud bands carry resonant helium-3 filaments.', 'discovery');
  } else if (shot === 'scan') {
    state.ship.x = 925;
    state.ship.y = 835;
    state.ship.angle = -2.4;
    state.ship.thrusting = true;
    state.scanPulse = 0.62;
    state.selectedSiteId = 'vesper-derelict';
    state.crystals = 34;
    state.sites[0].scanned = true;
    state.sites[1].scanned = true;
    state.sites[4].scanned = true;
    addLog('Vesper-9 Derelict scanned (+14 Xenocrystals): Black-box core recovered.', 'discovery');
  } else if (shot === 'rover') {
    const target = state.sites[2];
    target.scanned = true;
    state.sites[0].scanned = true;
    state.sites[1].scanned = true;
    state.selectedSiteId = target.id;
    state.crystals = 42;
    state.mode = 'surface';
    roverMode.enter(target);
    roverMode.roverX = 505;
    roverMode.drillPulse = 0.7;
    roverMode.samples[0].collected = true;
    addLog('Thalassa IV surface: harvested Resonant Crystal Vein (+5 Xenocrystals).', 'rover');
  } else if (shot === 'chart') {
    state.sites.forEach((s, idx) => {
      if (idx < 6) s.scanned = true;
    });
    state.sites[1].surfaceVisited = true;
    state.crystals = 56;
    state.modal = 'map';
    hud.openModal('map', state);
    addLog('Six of eight Cygnus sites charted. Kronos Gate signal detected in outer sector.', 'discovery');
  }
}

function resizeCanvas() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

applyShotPreset();
hud.renderLog(state.logs);
hud.update(state);

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  state.missionTimeSec += dt;

  if (!state.modal) {
    if (state.mode === 'orbit') {
      updateOrbit(dt);
    } else {
      roverMode.update(dt, keys, state, canvas.width, canvas.height);
    }
  }

  if (state.scanPulse > 0) {
    state.scanPulse = Math.max(0, state.scanPulse - dt * 1.1);
  }
  for (let i = state.particles.length - 1; i >= 0; i--) {
    state.particles[i].life -= dt * 2.4;
    if (state.particles[i].life <= 0) state.particles.splice(i, 1);
  }

  const timeSec = now / 1000;
  if (state.mode === 'orbit') {
    spaceRenderer.render(ctx, canvas.width, canvas.height, state, timeSec);
  } else {
    roverMode.render(ctx, canvas.width, canvas.height, state, timeSec);
  }

  hud.update(state);
  window.__aetherReady = true;
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
