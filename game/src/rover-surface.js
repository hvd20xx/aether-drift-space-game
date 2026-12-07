// Planetary surface rover simulation & procedural terrain renderer.

export class RoverSurfaceMode {
  constructor() {
    this.activeSite = null;
    this.roverX = 240;
    this.roverY = 460;
    this.facing = 1;
    this.wheelSpin = 0;
    this.drillPulse = 0;
    this.samples = [];
    this.geysers = [];
    this.terrainSeed = 1;
  }

  enter(site) {
    this.activeSite = site;
    this.roverX = 430;
    this.facing = 1;
    this.drillPulse = 0;
    this.terrainSeed = site.x * 13 + site.y * 7;

    if (!site.surfaceSamples) {
      site.surfaceSamples = [
        { id: 'c1', x: 560, kind: 'crystal', label: 'Resonant Crystal Vein', yield: 5, collected: false },
        { id: 'c2', x: 775, kind: 'monolith', label: 'Precursor Telemetry Pillar', yield: 8, collected: false },
        { id: 'c3', x: 1010, kind: 'crystal', label: 'Deep Isotope Outcrop', yield: 6, collected: false },
      ];
    }
    this.samples = site.surfaceSamples;
    this.geysers = [665, 915];
    this.roverY = this.getGroundY(this.roverX, 720);
  }

  getGroundY(x, viewH) {
    const base = viewH * 0.71;
    const w1 = Math.sin(x * 0.008 + this.terrainSeed) * 26;
    const w2 = Math.cos(x * 0.022 + this.terrainSeed * 0.5) * 11;
    return base + w1 + w2;
  }

  update(dt, keys, state, viewW, viewH) {
    if (!this.activeSite) return;
    const speed = 195 + state.upgrades['rover-rig'] * 45;
    let move = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) move -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) move += 1;

    if (move !== 0) {
      this.facing = move;
      this.roverX = Math.max(290, Math.min(viewW - 70, this.roverX + move * speed * dt));
      this.wheelSpin += move * dt * 10;
      state.ship.energy = Math.max(5, state.ship.energy - dt * 1.4);
    }

    this.roverY = this.getGroundY(this.roverX, viewH);

    // Geyser hazard pulse
    for (const gx of this.geysers) {
      const ventActive = Math.sin(performance.now() * 0.003 + gx) > 0.55;
      if (ventActive && Math.abs(this.roverX - gx) < 28) {
        state.ship.hull = Math.max(10, state.ship.hull - dt * 8);
      }
    }

    if (this.drillPulse > 0) {
      this.drillPulse = Math.max(0, this.drillPulse - dt * 2.2);
    }
  }

  attemptSample(state, logFn, audio) {
    this.drillPulse = 1;
    audio.playDrill();

    for (const sample of this.samples) {
      if (!sample.collected && Math.abs(sample.x - this.roverX) < 76) {
        sample.collected = true;
        const bonus = state.upgrades['rover-rig'] * 3;
        const totalYield = sample.yield + bonus;
        state.crystals += totalYield;
        if (this.samples.every((s) => s.collected)) {
          this.activeSite.surfaceVisited = true;
        }
        audio.playDiscovery();
        logFn(
          `${this.activeSite.name} surface: harvested ${sample.label} (+${totalYield} Xenocrystals).`,
          'rover',
        );
        return true;
      }
    }
    logFn('Rover drill sampled regolith — move closer to a glowing crystal vein or monolith.', 'info');
    return false;
  }

  render(ctx, viewW, viewH, state, timeSec) {
    const site = this.activeSite;
    const pal = site.surfacePalette;

    // Alien sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, viewH * 0.78);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, viewH);

    // High-altitude stars & companion planet in the sky
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    for (let i = 0; i < 65; i++) {
      const sx = ((i * 197 + 41) % viewW);
      const sy = ((i * 89 + 27) % (viewH * 0.45));
      ctx.fillRect(sx, sy, (i % 3 === 0 ? 2 : 1.2), (i % 3 === 0 ? 2 : 1.2));
    }

    // Companion ringed moon in sky
    ctx.save();
    ctx.translate(viewW * 0.73, viewH * 0.24);
    const moonGrad = ctx.createRadialGradient(-16, -16, 4, 0, 0, 52);
    moonGrad.addColorStop(0, site.colorCore);
    moonGrad.addColorStop(1, site.colorRim);
    ctx.fillStyle = moonGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 232, 195, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 88, 22, -0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Distant mountain ridge
    ctx.fillStyle = pal.ridge;
    ctx.beginPath();
    ctx.moveTo(0, viewH);
    for (let x = 0; x <= viewW; x += 24) {
      const y = viewH * 0.56 + Math.sin(x * 0.005 + 1.2) * 38 + Math.cos(x * 0.015) * 16;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(viewW, viewH);
    ctx.closePath();
    ctx.fill();

    // Foreground surface terrain
    ctx.fillStyle = pal.ground;
    ctx.beginPath();
    ctx.moveTo(0, viewH);
    for (let x = 0; x <= viewW; x += 12) {
      ctx.lineTo(x, this.getGroundY(x, viewH));
    }
    ctx.lineTo(viewW, viewH);
    ctx.closePath();
    ctx.fill();

    // Subtle surface craters and ridge highlights
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= viewW; x += 12) {
      const y = this.getGroundY(x, viewH);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    for (const [cx, cw] of [[390, 52], [620, 74], [860, 62], [1120, 68]]) {
      const cy = this.getGroundY(cx, viewH) + 34;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lander shuttle parked in open view beside the rover zone
    this.drawLander(ctx, 325, this.getGroundY(325, viewH));

    // Thermal geyser vents
    for (const gx of this.geysers) {
      const gy = this.getGroundY(gx, viewH);
      const active = Math.sin(timeSec * 3 + gx) > 0.55;
      ctx.fillStyle = '#1f1b24';
      ctx.fillRect(gx - 12, gy - 4, 24, 8);
      if (active) {
        const plume = ctx.createLinearGradient(gx, gy, gx, gy - 110);
        plume.addColorStop(0, 'rgba(255, 165, 92, 0.85)');
        plume.addColorStop(1, 'rgba(255, 165, 92, 0)');
        ctx.fillStyle = plume;
        ctx.beginPath();
        ctx.moveTo(gx - 8, gy);
        ctx.lineTo(gx - 22, gy - 110);
        ctx.lineTo(gx + 22, gy - 110);
        ctx.lineTo(gx + 8, gy);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Surface crystals & monoliths
    for (const sample of this.samples) {
      const sy = this.getGroundY(sample.x, viewH);
      this.drawSampleNode(ctx, sample, sy, pal.crystal, timeSec);
    }

    // Articulated 6-wheel rover
    this.drawRover(ctx, this.roverX, this.roverY, this.facing, this.wheelSpin, this.drillPulse);
  }

  drawLander(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#89a5c7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-22, 2);
    ctx.lineTo(-10, -18);
    ctx.moveTo(22, 2);
    ctx.lineTo(10, -18);
    ctx.stroke();

    ctx.fillStyle = '#dceaff';
    ctx.beginPath();
    ctx.moveTo(-18, -14);
    ctx.lineTo(-8, -42);
    ctx.lineTo(8, -42);
    ctx.lineTo(18, -14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4de4ff';
    ctx.fillRect(-6, -34, 12, 8);
    ctx.restore();
  }

  drawSampleNode(ctx, sample, y, color, timeSec) {
    ctx.save();
    ctx.translate(sample.x, y);
    if (sample.collected) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-10, -5, 20, 6);
      ctx.restore();
      return;
    }

    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    if (sample.kind === 'monolith') {
      ctx.fillStyle = '#283655';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.fillRect(-14, -68, 28, 70);
      ctx.strokeRect(-14, -68, 28, 70);
      ctx.fillStyle = color;
      ctx.fillRect(-4, -52 + Math.sin(timeSec * 3) * 4, 8, 22);
    } else {
      ctx.fillStyle = color;
      for (const [dx, h, tilt] of [[-9, 26, -0.22], [0, 38, 0.05], [10, 22, 0.28]]) {
        ctx.save();
        ctx.translate(dx, 0);
        ctx.rotate(tilt);
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(0, -h);
        ctx.lineTo(6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.shadowBlur = 0;
    ctx.font = '700 10px "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sample.label.toUpperCase(), 0, -76);
    ctx.restore();
  }

  drawRover(ctx, x, y, facing, wheelSpin, drillPulse) {
    ctx.save();
    ctx.translate(x, y - 14);
    ctx.scale(facing, 1);

    // Headlight beam
    const beam = ctx.createLinearGradient(26, -12, 165, 8);
    beam.addColorStop(0, 'rgba(130, 240, 255, 0.35)');
    beam.addColorStop(1, 'rgba(130, 240, 255, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(26, -12);
    ctx.lineTo(165, -36);
    ctx.lineTo(165, 22);
    ctx.closePath();
    ctx.fill();

    // Drill pulse ring
    if (drillPulse > 0) {
      ctx.strokeStyle = `rgba(255, 190, 85, ${drillPulse.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(32, 4, (1 - drillPulse) * 52 + 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Chassis
    ctx.fillStyle = '#e7effa';
    ctx.strokeStyle = '#4de4ff';
    ctx.lineWidth = 2;
    ctx.fillRect(-28, -22, 56, 18);
    ctx.strokeRect(-28, -22, 56, 18);

    // Solar mast & dish
    ctx.fillStyle = '#ffbe55';
    ctx.fillRect(-20, -34, 18, 6);
    ctx.fillStyle = '#1d4f91';
    ctx.fillRect(6, -19, 16, 10);

    // 3 visible wheels on side
    for (const wx of [-20, 0, 20]) {
      ctx.save();
      ctx.translate(wx, 4);
      ctx.rotate(wheelSpin);
      ctx.fillStyle = '#1b2434';
      ctx.strokeStyle = '#9db4d4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}
