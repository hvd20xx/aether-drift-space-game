// Telemetry HUD, Sector Radar minimap, Discovery Log, Star Chart, and Upgrade Bay UI.

import { SECTOR_INFO, SHIP_UPGRADES } from './sector-data.js';

export class HudController {
  constructor(handlers) {
    this.handlers = handlers;
    this.el = {
      modePill: document.getElementById('mode-pill'),
      valFuel: document.getElementById('val-fuel'),
      barFuel: document.getElementById('bar-fuel'),
      valHull: document.getElementById('val-hull'),
      barHull: document.getElementById('bar-hull'),
      valEnergy: document.getElementById('val-energy'),
      barEnergy: document.getElementById('bar-energy'),
      valCrystals: document.getElementById('val-crystals'),
      valSurveyed: document.getElementById('val-surveyed'),
      targetName: document.getElementById('target-name'),
      targetType: document.getElementById('target-type'),
      targetDist: document.getElementById('target-dist'),
      targetStatus: document.getElementById('target-status'),
      targetHazard: document.getElementById('target-hazard'),
      targetYield: document.getElementById('target-yield'),
      btnScan: document.getElementById('btn-scan'),
      btnLand: document.getElementById('btn-land'),
      btnMap: document.getElementById('btn-map'),
      btnUpgrades: document.getElementById('btn-upgrades'),
      btnAudio: document.getElementById('btn-audio'),
      minimap: document.getElementById('minimap-canvas'),
      logList: document.getElementById('discovery-log'),
      logCount: document.getElementById('log-count'),
      jumpBanner: document.getElementById('jump-banner'),
      modalOverlay: document.getElementById('modal-overlay'),
      modalTitle: document.getElementById('modal-title'),
      modalBody: document.getElementById('modal-body'),
      modalClose: document.getElementById('modal-close'),
    };

    this.el.btnScan.addEventListener('click', () => handlers.onScanOrDrill());
    this.el.btnLand.addEventListener('click', () => handlers.onToggleSurface());
    this.el.btnMap.addEventListener('click', () => handlers.onToggleModal('map'));
    this.el.btnUpgrades.addEventListener('click', () => handlers.onToggleModal('upgrades'));
    this.el.btnAudio.addEventListener('click', () => handlers.onToggleAudio());
    this.el.modalClose.addEventListener('click', () => handlers.onCloseModal());
  }

  update(state) {
    const fuelPct = Math.round((state.ship.fuel / state.ship.maxFuel) * 100);
    const hullPct = Math.round(state.ship.hull);
    const energyPct = Math.round(state.ship.energy);

    this.el.valFuel.textContent = `${fuelPct}%`;
    this.el.barFuel.style.width = `${Math.max(0, Math.min(100, fuelPct))}%`;
    this.el.valHull.textContent = `${hullPct}%`;
    this.el.barHull.style.width = `${Math.max(0, Math.min(100, hullPct))}%`;
    this.el.valEnergy.textContent = `${energyPct}%`;
    this.el.barEnergy.style.width = `${Math.max(0, Math.min(100, energyPct))}%`;

    this.el.valCrystals.textContent = `${state.crystals}`;
    const scannedCount = state.sites.filter((s) => s.scanned).length;
    this.el.valSurveyed.textContent = `${scannedCount} / ${state.sites.length}`;

    if (state.mode === 'surface') {
      this.el.modePill.textContent = 'ROVER SURFACE';
      this.el.modePill.className = 'pill pill-surface';
      this.el.btnScan.textContent = 'DRILL SAMPLE [E]';
      this.el.btnLand.textContent = 'LAUNCH TO ORBIT [L]';
      this.el.btnLand.disabled = false;
      this.el.btnScan.disabled = false;
    } else {
      this.el.modePill.textContent = 'ORBITAL FLIGHT';
      this.el.modePill.className = 'pill pill-orbit';
      this.el.btnScan.textContent = 'SCAN SITE [E]';
      this.el.btnLand.textContent = 'DEPLOY ROVER [L]';
    }

    const site = state.sites.find((s) => s.id === state.selectedSiteId) ?? state.sites[0];
    const dist = Math.round(Math.hypot(site.x - state.ship.x, site.y - state.ship.y));
    this.el.targetName.textContent = site.name.toUpperCase();
    this.el.targetType.textContent = site.kind;
    this.el.targetDist.textContent = state.mode === 'surface' ? 'ON SURFACE' : `${dist} km`;
    this.el.targetStatus.textContent = site.surfaceVisited
      ? 'SURFACE MAPPED'
      : site.scanned
        ? 'SCANNED'
        : 'UNSCANNED';
    this.el.targetHazard.textContent = site.hazard;
    this.el.targetYield.textContent = `+${site.crystalYield} CRYSTALS`;

    if (state.mode === 'orbit') {
      this.el.btnScan.disabled = dist > 230 + state.upgrades.scanner * 50;
      this.el.btnLand.disabled = !(site.landable && site.scanned && dist <= 185);
    }

    if (scannedCount >= state.sites.length) {
      this.el.jumpBanner.classList.remove('hidden');
    } else {
      this.el.jumpBanner.classList.add('hidden');
    }

    this.renderMinimap(state);
  }

  renderLog(logs) {
    this.el.logCount.textContent = `${logs.length}`;
    this.el.logList.innerHTML = '';
    for (const entry of logs.slice(0, 12)) {
      const li = document.createElement('li');
      li.className = `kind-${entry.kind}`;
      const time = document.createElement('time');
      time.textContent = entry.stamp;
      const body = document.createElement('span');
      body.textContent = entry.text;
      li.append(time, body);
      this.el.logList.appendChild(li);
    }
  }

  renderMinimap(state) {
    const ctx = this.el.minimap.getContext('2d');
    const w = this.el.minimap.width;
    const h = this.el.minimap.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#040a18';
    ctx.fillRect(0, 0, w, h);

    const sx = w / SECTOR_INFO.width;
    const sy = h / SECTOR_INFO.height;

    // Central star
    ctx.fillStyle = '#ffbe55';
    ctx.beginPath();
    ctx.arc(SECTOR_INFO.starX * sx, SECTOR_INFO.starY * sy, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Sites
    for (const site of state.sites) {
      const px = site.x * sx;
      const py = site.y * sy;
      ctx.fillStyle = site.surfaceVisited ? '#ffbe55' : site.scanned ? '#52f2a8' : '#7098c9';
      ctx.beginPath();
      ctx.arc(px, py, site.id === state.selectedSiteId ? 4 : 2.8, 0, Math.PI * 2);
      ctx.fill();

      if (site.id === state.selectedSiteId) {
        ctx.strokeStyle = '#4de4ff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Ship blip
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(state.ship.x * sx, state.ship.y * sy, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  openModal(kind, state) {
    this.el.modalOverlay.classList.remove('hidden');
    if (kind === 'map') {
      this.el.modalTitle.textContent = 'SECTOR STAR CHART — VEIL OF CYGNUS';
      this.renderStarChartModal(state);
    } else if (kind === 'upgrades') {
      this.el.modalTitle.textContent = `SHIP & ROVER UPGRADE BAY (${state.crystals} CRYSTALS)`;
      this.renderUpgradesModal(state);
    }
  }

  closeModal() {
    this.el.modalOverlay.classList.add('hidden');
  }

  renderStarChartModal(state) {
    const grid = document.createElement('div');
    grid.className = 'chart-grid';

    for (const site of state.sites) {
      const card = document.createElement('div');
      card.className = `chart-card${site.scanned ? ' done' : ''}`;
      const dist = Math.round(Math.hypot(site.x - state.ship.x, site.y - state.ship.y));

      const title = document.createElement('h3');
      title.textContent = `${site.name} (${site.scanned ? 'SCANNED' : 'UNSCANNED'})`;

      const desc = document.createElement('p');
      desc.textContent = site.scanned
        ? site.discoveryNote
        : `${site.kind} • Hazard: ${site.hazard} • ${dist} km away`;

      const btn = document.createElement('button');
      btn.className = 'act-btn primary';
      btn.textContent = 'SET AUTOPILOT WAYPOINT';
      btn.addEventListener('click', () => this.handlers.onSelectAutopilot(site.id));

      card.append(title, desc, btn);
      grid.appendChild(card);
    }

    this.el.modalBody.replaceChildren(grid);
  }

  renderUpgradesModal(state) {
    const list = document.createElement('div');
    list.className = 'upgrade-list';

    for (const upg of SHIP_UPGRADES) {
      const level = state.upgrades[upg.id] ?? 0;
      const price = upg.cost + level * 6;
      const row = document.createElement('div');
      row.className = 'upgrade-row';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `${upg.name} (LV ${level}/${upg.maxLevel})`;
      const desc = document.createElement('span');
      desc.textContent = upg.desc;
      info.append(title, desc);

      const btn = document.createElement('button');
      btn.className = 'act-btn accent';
      if (level >= upg.maxLevel) {
        btn.textContent = 'MAXED';
        btn.disabled = true;
      } else {
        btn.textContent = `INSTALL (${price} CRYSTALS)`;
        btn.disabled = state.crystals < price;
        btn.addEventListener('click', () => this.handlers.onBuyUpgrade(upg.id, price));
      }

      row.append(info, btn);
      list.appendChild(row);
    }

    this.el.modalBody.replaceChildren(list);
  }
}
