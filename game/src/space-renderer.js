// Orbital deep-space canvas renderer: nebulae, parallax stars, planets, rings, ship & scan beams.

import { SECTOR_INFO } from './sector-data.js';

export class SpaceRenderer {
  constructor() {
    this.stars = this.createStarfield(340);
    this.asteroids = this.createAsteroidBelt(72);
    this.nebulae = [
      { x: 960, y: 760, r: 520, c1: 'rgba(56, 128, 255, 0.16)', c2: 'rgba(14, 24, 58, 0)' },
      { x: 2250, y: 1080, r: 580, c1: 'rgba(255, 132, 72, 0.13)', c2: 'rgba(38, 12, 18, 0)' },
      { x: 2560, y: 1740, r: 540, c1: 'rgba(176, 92, 255, 0.15)', c2: 'rgba(20, 8, 44, 0)' },
      { x: 740, y: 1680, r: 460, c1: 'rgba(58, 224, 182, 0.11)', c2: 'rgba(8, 26, 30, 0)' },
    ];
  }

  createStarfield(count) {
    const out = [];
    let seed = 4219;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      out.push({
        x: next() * SECTOR_INFO.width,
        y: next() * SECTOR_INFO.height,
        size: 0.7 + next() * 1.9,
        depth: 0.25 + next() * 0.75,
        twinkle: next() * Math.PI * 2,
        hue: next() > 0.75 ? '#ffdba8' : next() > 0.45 ? '#9ed8ff' : '#ffffff',
      });
    }
    return out;
  }

  createAsteroidBelt(count) {
    const belt = [];
    let seed = 9103;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + next() * 0.2;
      const dist = 540 + (next() - 0.5) * 95;
      belt.push({
        angle,
        dist,
        speed: 0.018 + next() * 0.015,
        size: 4 + next() * 9,
        sides: 5 + Math.floor(next() * 3),
        rot: next() * Math.PI * 2,
      });
    }
    return belt;
  }

  render(ctx, viewW, viewH, state, timeSec) {
    const camX = state.ship.x - viewW / 2;
    const camY = state.ship.y - viewH / 2;

    const bgGrad = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.45,
      40,
      viewW * 0.5,
      viewH * 0.5,
      Math.max(viewW, viewH) * 0.85,
    );
    bgGrad.addColorStop(0, '#0a1328');
    bgGrad.addColorStop(0.55, '#050a18');
    bgGrad.addColorStop(1, '#02040a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Nebula clouds
    for (const neb of this.nebulae) {
      const sx = neb.x - camX * 0.65;
      const sy = neb.y - camY * 0.65;
      const g = ctx.createRadialGradient(sx, sy, 20, sx, sy, neb.r);
      g.addColorStop(0, neb.c1);
      g.addColorStop(1, neb.c2);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, neb.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Parallax stars
    for (const s of this.stars) {
      const sx = ((s.x - camX * s.depth) % SECTOR_INFO.width + SECTOR_INFO.width) % SECTOR_INFO.width;
      const sy = ((s.y - camY * s.depth) % SECTOR_INFO.height + SECTOR_INFO.height) % SECTOR_INFO.height;
      if (sx > viewW + 20 || sy > viewH + 20) continue;
      const alpha = 0.45 + 0.45 * Math.sin(timeSec * 1.9 + s.twinkle);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.hue;
      ctx.beginPath();
      ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(-camX, -camY);

    // Subtle sector coordinate grid
    ctx.strokeStyle = 'rgba(72, 138, 224, 0.07)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= SECTOR_INFO.width; gx += 340) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, SECTOR_INFO.height);
      ctx.stroke();
    }
    for (let gy = 0; gy <= SECTOR_INFO.height; gy += 340) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(SECTOR_INFO.width, gy);
      ctx.stroke();
    }

    // Orbital arcs around central star
    for (const site of state.sites) {
      ctx.strokeStyle = site.scanned ? 'rgba(82, 242, 168, 0.14)' : 'rgba(116, 178, 255, 0.1)';
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.arc(SECTOR_INFO.starX, SECTOR_INFO.starY, Math.hypot(site.x - SECTOR_INFO.starX, site.y - SECTOR_INFO.starY), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Central Cygnus Star
    this.drawCentralStar(ctx, SECTOR_INFO.starX, SECTOR_INFO.starY, timeSec);

    // Asteroid belt
    for (const rock of this.asteroids) {
      const a = rock.angle + timeSec * rock.speed;
      const rx = SECTOR_INFO.starX + Math.cos(a) * rock.dist;
      const ry = SECTOR_INFO.starY + Math.sin(a) * rock.dist;
      this.drawAsteroid(ctx, rx, ry, rock.size, rock.sides, rock.rot + timeSec * 0.3);
    }

    // Collectible drifting crystal pods
    for (const pod of state.pods) {
      if (pod.collected) continue;
      this.drawCrystalPod(ctx, pod, timeSec);
    }

    // Celestial sites
    for (const site of state.sites) {
      this.drawSite(ctx, site, site.id === state.selectedSiteId, timeSec);
    }

    // Autopilot vector line
    if (state.autopilotTarget) {
      ctx.save();
      ctx.strokeStyle = 'rgba(77, 228, 255, 0.45)';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(state.ship.x, state.ship.y);
      ctx.lineTo(state.autopilotTarget.x, state.autopilotTarget.y);
      ctx.stroke();
      ctx.restore();
    }

    // Ship thruster trail particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Active scan wave
    if (state.scanPulse > 0) {
      const progress = 1 - state.scanPulse;
      const r = 40 + progress * (210 + state.upgrades.scanner * 45);
      ctx.strokeStyle = `rgba(77, 228, 255, ${(state.scanPulse * 0.85).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(state.ship.x, state.ship.y, r, 0, Math.PI * 2);
      ctx.stroke();

      const target = state.sites.find((s) => s.id === state.selectedSiteId);
      if (target && Math.hypot(target.x - state.ship.x, target.y - state.ship.y) < 320) {
        ctx.strokeStyle = `rgba(82, 242, 168, ${(state.scanPulse * 0.75).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(state.ship.x, state.ship.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
      }
    }

    // Player exploration ship
    this.drawShip(ctx, state.ship, timeSec);

    ctx.restore();
  }

  drawCentralStar(ctx, x, y, timeSec) {
    const corona = ctx.createRadialGradient(x, y, 25, x, y, 210);
    corona.addColorStop(0, 'rgba(255, 244, 198, 0.96)');
    corona.addColorStop(0.28, 'rgba(255, 185, 76, 0.58)');
    corona.addColorStop(0.62, 'rgba(255, 114, 42, 0.16)');
    corona.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(x, y, 210, 0, Math.PI * 2);
    ctx.fill();

    const pulse = 62 + Math.sin(timeSec * 2.4) * 2.5;
    const core = ctx.createRadialGradient(x - 14, y - 14, 6, x, y, pulse);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.5, '#ffe394');
    core.addColorStop(1, '#ff8e36');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, pulse, 0, Math.PI * 2);
    ctx.fill();
  }

  drawAsteroid(ctx, x, y, size, sides, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = '#536278';
    ctx.strokeStyle = '#8da0bd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const r = size * (i % 2 === 0 ? 1 : 0.76);
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawCrystalPod(ctx, pod, timeSec) {
    const bob = Math.sin(timeSec * 3 + pod.x) * 3;
    ctx.save();
    ctx.translate(pod.x, pod.y + bob);
    ctx.rotate(timeSec * 1.1);
    ctx.fillStyle = '#57f2ff';
    ctx.shadowColor = '#57f2ff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawSite(ctx, site, isSelected, timeSec) {
    ctx.save();
    ctx.translate(site.x, site.y);

    // Atmosphere halo
    const halo = ctx.createRadialGradient(0, 0, site.radius * 0.7, 0, 0, site.radius * 1.9);
    halo.addColorStop(0, site.atmosphere);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, site.radius * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Back half of rings
    if (site.hasRings) {
      this.drawPlanetaryRings(ctx, site, true);
    }

    if (site.isStation) {
      this.drawRelayStation(ctx, site, timeSec);
    } else if (site.isDerelict) {
      this.drawDerelictArk(ctx, site);
    } else if (site.isMonolith) {
      this.drawWarpMonolith(ctx, site, timeSec);
    } else {
      const grad = ctx.createRadialGradient(
        -site.radius * 0.35,
        -site.radius * 0.35,
        site.radius * 0.1,
        0,
        0,
        site.radius,
      );
      grad.addColorStop(0, site.colorCore);
      grad.addColorStop(1, site.colorRim);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, site.radius, 0, Math.PI * 2);
      ctx.fill();

      // Surface band accent
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, -site.radius * 0.16, site.radius * 0.88, site.radius * 0.22, -0.15, 0, Math.PI);
      ctx.stroke();

      if (site.isBlackHole) {
        ctx.strokeStyle = '#d3a8ff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, site.radius + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Front half of rings
    if (site.hasRings) {
      this.drawPlanetaryRings(ctx, site, false);
    }

    // Selection reticle
    if (isSelected) {
      const pulse = site.radius + 18 + Math.sin(timeSec * 4) * 3;
      ctx.strokeStyle = '#4de4ff';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Site label + status badge
    const labelY = site.radius + (site.hasRings ? 34 : 24);
    ctx.font = '700 12px "Cascadia Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = site.scanned ? '#52f2a8' : '#e8f3ff';
    ctx.fillText(site.name.toUpperCase(), 0, labelY);

    ctx.font = '600 10px "Cascadia Mono", Consolas, monospace';
    ctx.fillStyle = site.surfaceVisited ? '#ffbe55' : site.scanned ? '#7ef7c2' : '#89a5c7';
    const tag = site.surfaceVisited ? 'ROVER SURVEYED' : site.scanned ? 'SCANNED' : site.kind.toUpperCase();
    ctx.fillText(tag, 0, labelY + 13);

    ctx.restore();
  }

  drawPlanetaryRings(ctx, site, backHalf) {
    ctx.save();
    ctx.rotate(site.ringAngle ?? -0.3);
    ctx.strokeStyle = site.isBlackHole ? 'rgba(202, 146, 255, 0.55)' : 'rgba(255, 224, 178, 0.45)';
    ctx.lineWidth = 7;
    const start = backHalf ? Math.PI : 0;
    const end = backHalf ? Math.PI * 2 : Math.PI;
    ctx.beginPath();
    ctx.ellipse(0, 0, site.ringOuter, site.ringOuter * 0.3, 0, start, end);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(130, 198, 255, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, site.ringInner, site.ringInner * 0.3, 0, start, end);
    ctx.stroke();
    ctx.restore();
  }

  drawRelayStation(ctx, site, timeSec) {
    ctx.save();
    ctx.rotate(timeSec * 0.25);
    ctx.strokeStyle = '#7ce8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, site.radius * 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#1d4f91';
    ctx.fillRect(-10, -28, 20, 56);
    ctx.fillRect(-28, -10, 56, 20);
    ctx.fillStyle = '#52f2a8';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawDerelictArk(ctx, site) {
    ctx.save();
    ctx.rotate(-0.4);
    ctx.fillStyle = '#5c6f87';
    ctx.strokeStyle = '#c8dbf2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-30, -10);
    ctx.lineTo(24, -14);
    ctx.lineTo(34, 0);
    ctx.lineTo(20, 14);
    ctx.lineTo(-28, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffbe55';
    ctx.fillRect(-6, -4, 14, 8);
    ctx.restore();
  }

  drawWarpMonolith(ctx, site, timeSec) {
    ctx.save();
    ctx.strokeStyle = '#e2a8ff';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, site.radius * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(timeSec * 0.45);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#57f2ff';
      ctx.fillRect(-4, -site.radius * 0.96, 8, 14);
    }
    const core = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(1, 'rgba(148, 86, 255, 0.25)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawShip(ctx, ship, timeSec) {
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);

    // Engine glow when thrusting
    if (ship.thrusting) {
      const flicker = 16 + Math.sin(timeSec * 45) * 5 + (ship.boosting ? 14 : 0);
      const flame = ctx.createLinearGradient(-16, 0, -16 - flicker, 0);
      flame.addColorStop(0, '#ffffff');
      flame.addColorStop(0.35, ship.boosting ? '#ffbe55' : '#4de4ff');
      flame.addColorStop(1, 'rgba(77, 228, 255, 0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-14, -5);
      ctx.lineTo(-16 - flicker, 0);
      ctx.lineTo(-14, 5);
      ctx.closePath();
      ctx.fill();
    }

    // Winged explorer vessel silhouette
    ctx.fillStyle = '#dceaff';
    ctx.strokeStyle = '#4de4ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(4, -7);
    ctx.lineTo(-10, -16);
    ctx.lineTo(-16, -12);
    ctx.lineTo(-11, -4);
    ctx.lineTo(-15, 0);
    ctx.lineTo(-11, 4);
    ctx.lineTo(-16, 12);
    ctx.lineTo(-10, 16);
    ctx.lineTo(4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Canopy & core stripe
    ctx.fillStyle = '#183761';
    ctx.beginPath();
    ctx.ellipse(6, 0, 7, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffbe55';
    ctx.fillRect(-9, -1.5, 9, 3);

    ctx.restore();
  }
}
