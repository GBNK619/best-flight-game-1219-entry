// Cockpit HUD and screens: big legible numbers on dark amber-edged panels,
// compass tape, minimap, approach guidance, title / win / lose / pause.

import {
  VIEW_W, VIEW_H, PALETTE, CONTROLS, headingDeg, compassLabel, formatTime,
} from './config.js';
import { projectPoint } from './render.js';
import { glideAltitude, distanceToRunwayThreshold } from './world.js';
import { clamp } from './flight.js';

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const SANS = '"Avenir Next", "Segoe UI", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function label(ctx, text, x, y, size = 12, color = PALETTE.amber, align = 'left') {
  ctx.font = `700 ${size}px ${SANS}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function value(ctx, text, x, y, size = 34, color = PALETTE.cream, align = 'left') {
  ctx.font = `700 ${size}px ${MONO}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function bar(ctx, x, y, w, h, frac, color, warnColor) {
  ctx.fillStyle = 'rgba(247, 234, 210, 0.16)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = frac < 0.25 && warnColor ? warnColor : color;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.strokeStyle = 'rgba(247, 234, 210, 0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
}

function drawTopStrip(ctx, state) {
  const p = state.plane;
  panel(ctx, 18, 14, VIEW_W - 36, 84, 12);

  label(ctx, 'EMBERWING', 38, 44, 17, PALETTE.amber);
  label(ctx, `SORTIE ${state.mission.id} · ${state.mission.name}`, 38, 68, 12, PALETTE.cream);
  label(ctx, formatTime(state.elapsed), 38, 88, 12, 'rgba(247,234,210,0.7)');

  const altFt = Math.max(0, Math.round(p.y * 3.281));
  const spdKt = Math.round(p.speed * 1.944);
  const hdg = Math.round(headingDeg(p.heading)) % 360;

  const blocks = [
    ['ALT ft', String(altFt).padStart(4, '0'), 330],
    ['SPD kt', String(spdKt).padStart(3, '0'), 520],
    ['HDG', `${String(hdg).padStart(3, '0')}° ${compassLabel(hdg)}`, 700],
  ];
  for (const [name, text, x] of blocks) {
    label(ctx, name, x, 42, 12, PALETTE.amber);
    value(ctx, text, x, 84, 40);
  }

  // Vertical speed needle next to ALT.
  const vs = clamp(p.vy, -18, 18);
  ctx.save();
  ctx.strokeStyle = 'rgba(247,234,210,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(472, 34);
  ctx.lineTo(472, 86);
  ctx.stroke();
  ctx.fillStyle = vs >= 0 ? PALETTE.green : PALETTE.red;
  ctx.beginPath();
  const ny = 60 - vs * 1.4;
  ctx.moveTo(464, ny);
  ctx.lineTo(480, ny - 6);
  ctx.lineTo(480, ny + 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const total = state.world.rings.length;
  const done = Math.min(state.ringIndex, total);
  // Show the ring being flown to (1-based), matching the banner and the
  // target guide; once every ring is delivered it rests at total/total.
  const current = Math.min(done + 1, total);
  label(ctx, 'DELIVERY RINGS', 930, 42, 12, PALETTE.amber);
  value(ctx, `RING ${current}/${total}`, 930, 84, 40, done >= total ? PALETTE.green : PALETTE.gold);

  label(ctx, 'SCORE', 1140, 42, 12, PALETTE.amber, 'right');
  value(ctx, String(state.score).padStart(5, '0'), 1242, 84, 34, PALETTE.cream, 'right');
}

function drawCompass(ctx, state) {
  const cx = VIEW_W / 2;
  const y = 112;
  const w = 420;
  panel(ctx, cx - w / 2, y, w, 34, 8);
  const hdg = headingDeg(state.plane.heading);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2 + 6, y + 3, w - 12, 28);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -75; d <= 75; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (d - (hdg - Math.round(hdg / 5) * 5)) * 2.6;
    const major = deg % 45 === 0;
    const mid = deg % 15 === 0;
    ctx.strokeStyle = major ? PALETTE.gold : 'rgba(247,234,210,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y + 26);
    ctx.lineTo(x, y + (major ? 12 : mid ? 17 : 21));
    ctx.stroke();
    if (major) {
      ctx.font = `700 14px ${SANS}`;
      ctx.fillStyle = deg === 0 ? PALETTE.gold : PALETTE.cream;
      ctx.fillText(compassLabel(deg), x, y + 13);
    } else if (deg % 30 === 0) {
      ctx.font = `600 10px ${MONO}`;
      ctx.fillStyle = 'rgba(247,234,210,0.75)';
      ctx.fillText(String(deg / 10).padStart(2, '0'), x, y + 12);
    }
  }
  ctx.restore();
  // Centre lubber line.
  ctx.fillStyle = PALETTE.orange;
  ctx.beginPath();
  ctx.moveTo(cx - 7, y + 34);
  ctx.lineTo(cx + 7, y + 34);
  ctx.lineTo(cx, y + 24);
  ctx.closePath();
  ctx.fill();
}

function drawGauges(ctx, state) {
  const p = state.plane;
  const x = VIEW_W - 252;
  const y = VIEW_H - 150;
  panel(ctx, x, y, 234, 132, 12);

  label(ctx, 'FUEL', x + 16, y + 28, 12, PALETTE.amber);
  value(ctx, `${Math.round(p.fuel)}%`, x + 218, y + 30, 22,
    p.fuel < 22 ? PALETTE.red : PALETTE.cream, 'right');
  bar(ctx, x + 16, y + 38, 202, 13, p.fuel / 100, PALETTE.amber, PALETTE.red);

  label(ctx, 'THROTTLE', x + 16, y + 74, 12, PALETTE.amber);
  if (state.boosting) label(ctx, 'BOOST', x + 218, y + 74, 12, PALETTE.gold, 'right');
  bar(ctx, x + 16, y + 82, 202, 10, p.throttle, PALETTE.orange);

  label(ctx, 'AIRFRAME', x + 16, y + 116, 12, PALETTE.amber);
  value(ctx, p.damage <= 0 ? 'SOUND' : `${Math.round(p.damage)}% DMG`, x + 218, y + 118, 17,
    p.damage > 55 ? PALETTE.red : PALETTE.cream, 'right');
}

function drawMinimap(ctx, state) {
  const x = 18;
  const y = VIEW_H - 228;
  const w = 210;
  const h = 210;
  panel(ctx, x, y, w, h, 12);
  label(ctx, 'CHART', x + 14, y + 24, 12, PALETTE.amber);
  label(ctx, 'N', x + w - 18, y + 24, 13, PALETTE.gold);

  const mapX = (wx) => x + 12 + ((wx + 1150) / 2300) * (w - 24);
  const mapY = (wz) => y + h - 12 - ((wz + 1250) / 3300) * (h - 44);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 6, y + 30, w - 12, h - 38);
  ctx.clip();
  ctx.fillStyle = 'rgba(20, 85, 90, 0.55)';
  ctx.fillRect(x + 6, y + 30, w - 12, h - 38);
  for (const island of state.world.islands) {
    ctx.beginPath();
    ctx.ellipse(mapX(island.x), mapY(island.z),
      (island.radius / 2300) * (w - 24), (island.radius / 3300) * (h - 44),
      0, 0, Math.PI * 2);
    ctx.fillStyle = island.kind === 'volcano' ? '#8a5a3a' : '#4d8f3f';
    ctx.fill();
    if (island.kind === 'volcano') {
      ctx.beginPath();
      ctx.arc(mapX(island.x), mapY(island.z), 3.4, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.lava;
      ctx.fill();
    }
  }
  // Runway tick.
  const rw = state.world.runway;
  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(mapX(rw.x), mapY(rw.z - rw.length / 2));
  ctx.lineTo(mapX(rw.x), mapY(rw.z + rw.length / 2));
  ctx.stroke();
  // Route line + rings.
  ctx.strokeStyle = 'rgba(255, 210, 62, 0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  state.world.rings.forEach((ring, i) => {
    const rx = mapX(ring.x);
    const ry = mapY(ring.z);
    if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
  });
  ctx.stroke();
  state.world.rings.forEach((ring, i) => {
    const rx = mapX(ring.x);
    const ry = mapY(ring.z);
    ctx.beginPath();
    ctx.arc(rx, ry, i === state.ringIndex ? 6 + Math.sin(state.time * 5) * 1.6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = i < state.ringIndex ? PALETTE.green
      : i === state.ringIndex ? PALETTE.gold : 'rgba(247,234,210,0.75)';
    ctx.fill();
    ctx.font = `700 9px ${MONO}`;
    ctx.fillStyle = '#20140d';
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), rx, ry + 3);
  });
  // Plane marker.
  const px = mapX(state.plane.x);
  const py = mapY(state.plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = PALETTE.orange;
  ctx.strokeStyle = PALETTE.cream;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.4);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawTargetGuide(ctx, state) {
  const ring = state.world.rings[state.ringIndex];
  const p = state.plane;
  if (ring) {
    const dist = Math.round(Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z));
    const s = projectPoint(state, ring);
    const onScreen = s && s.x > 70 && s.x < VIEW_W - 70 && s.y > 170 && s.y < VIEW_H - 70;
    if (onScreen) {
      // Bracket + distance under the ring.
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 210, 62, 0.9)';
      ctx.lineWidth = 2.4;
      const r = clamp(ring.radius * s.scale + 14, 26, 300);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(s.x + sx * r, s.y + sy * r - sy * 18);
        ctx.lineTo(s.x + sx * r, s.y + sy * r);
        ctx.lineTo(s.x + sx * r - sx * 18, s.y + sy * r);
        ctx.stroke();
      }
      ctx.restore();
      // Dark halo so the label reads over the plane and terrain alike.
      ctx.save();
      ctx.shadowColor = 'rgba(20, 10, 4, 0.9)';
      ctx.shadowBlur = 6;
      label(ctx, `RING ${state.ringIndex + 1} · ${dist} m`, s.x, s.y + r + 26, 15, PALETTE.gold, 'center');
      ctx.restore();
    } else {
      // Edge arrow pointing at the next ring.
      const bearing = Math.atan2(ring.x - p.x, ring.z - p.z);
      let rel = bearing - p.heading;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      const cx = VIEW_W / 2 + Math.sin(rel) * 430;
      const cy = VIEW_H / 2 - Math.cos(rel) * 250 + 40;
      ctx.save();
      ctx.translate(clamp(cx, 90, VIEW_W - 90), clamp(cy, 190, VIEW_H - 110));
      ctx.rotate(rel);
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(17, 14);
      ctx.lineTo(0, 5);
      ctx.lineTo(-17, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      label(ctx, `RING ${state.ringIndex + 1} · ${dist} m`,
        clamp(cx, 90, VIEW_W - 90), clamp(cy, 190, VIEW_H - 110) + 44, 15, PALETTE.gold, 'center');
    }
    return;
  }

  // Final approach: glide-slope ladder on the right of the nose.
  const dist = Math.round(distanceToRunwayThreshold(state.world, p));
  const ideal = glideAltitude(state.world, p);
  const error = clamp(p.y - ideal, -60, 60);
  const gx = VIEW_W - 118;
  const gy = 300;
  panel(ctx, gx - 52, gy - 118, 104, 236, 12);
  label(ctx, 'GLIDE', gx, gy - 92, 12, PALETTE.amber, 'center');
  ctx.strokeStyle = 'rgba(247,234,210,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(gx, gy - 76);
  ctx.lineTo(gx, gy + 76);
  ctx.stroke();
  for (const tick of [-40, -20, 0, 20, 40]) {
    const ty = gy - tick * 1.8;
    ctx.strokeStyle = tick === 0 ? PALETTE.green : 'rgba(247,234,210,0.5)';
    ctx.beginPath();
    ctx.moveTo(gx - (tick === 0 ? 26 : 15), ty);
    ctx.lineTo(gx + (tick === 0 ? 26 : 15), ty);
    ctx.stroke();
  }
  const markerY = gy - error * 1.8;
  ctx.fillStyle = Math.abs(error) < 9 ? PALETTE.green : PALETTE.gold;
  ctx.beginPath();
  ctx.moveTo(gx - 34, markerY);
  ctx.lineTo(gx - 16, markerY - 9);
  ctx.lineTo(gx - 16, markerY + 9);
  ctx.closePath();
  ctx.fill();
  label(ctx, error > 9 ? 'HIGH' : error < -9 ? 'LOW' : 'ON GLIDE', gx, gy + 104, 13,
    Math.abs(error) < 9 ? PALETTE.green : PALETTE.gold, 'center');
  label(ctx, `RUNWAY ${dist} m`, VIEW_W / 2, 196, 19, PALETTE.gold, 'center');
  label(ctx, 'Land northbound · under 90 kt · gentle sink', VIEW_W / 2, 220, 13, PALETTE.cream, 'center');
}

function drawBannerAndWarnings(ctx, state) {
  if (state.banner && state.bannerT > 0) {
    const alpha = clamp(state.bannerT, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    const w = Math.max(430, state.banner.length * 13.5);
    panel(ctx, VIEW_W / 2 - w / 2, 158, w, 46, 10);
    label(ctx, state.banner, VIEW_W / 2, 189, 21, PALETTE.gold, 'center');
    ctx.restore();
  }
  const p = state.plane;
  const warnings = [];
  if (p.stalled && state.phase === 'flying') warnings.push(['STALL — nose down, add throttle', PALETTE.red]);
  if (p.fuel <= 0 && state.phase === 'flying') warnings.push(['FUEL EMPTY — glide for the runway', PALETTE.red]);
  else if (p.fuel < 18 && state.phase === 'flying') warnings.push(['LOW FUEL', PALETTE.amber]);
  if (p.damage > 60 && state.phase === 'flying') warnings.push(['AIRFRAME CRITICAL', PALETTE.red]);
  warnings.forEach(([text, color], i) => {
    if (Math.sin(state.time * 6) < -0.55 && color === PALETTE.red) return;
    const w = text.length * 11 + 44;
    const x = VIEW_W / 2 - w / 2;
    const y = 214 + i * 44;
    panel(ctx, x, y, w, 36, 8);
    label(ctx, text, VIEW_W / 2, y + 24, 16, color, 'center');
  });

  if (state.message && state.messageT > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(state.messageT, 0, 1);
    label(ctx, state.message, VIEW_W / 2, VIEW_H - 34, 19, PALETTE.cream, 'center');
    ctx.restore();
  }

  label(ctx, state.mouseSteer
    ? 'Mouse steer ON · hold mouse to boost · P pause · M mute · R restart'
    : 'W/S throttle · Arrows/A,D steer · T mouse steer · P pause · M mute · R restart',
  VIEW_W / 2, VIEW_H - 12, 12.5, 'rgba(247,234,210,0.66)', 'center');
}

export function drawHUD(ctx, state) {
  drawTopStrip(ctx, state);
  drawCompass(ctx, state);
  drawMinimap(ctx, state);
  drawGauges(ctx, state);
  if (state.phase === 'flying') drawTargetGuide(ctx, state);
  drawBannerAndWarnings(ctx, state);
}

function star(ctx, cx, cy, r, filled) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.46;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = filled ? PALETTE.gold : 'rgba(247,234,210,0.22)';
  ctx.fill();
  ctx.strokeStyle = filled ? '#a86e00' : 'rgba(247,234,210,0.4)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

export function drawTitle(ctx, state, missions) {
  // Warm scrim on the left so the title reads over the live scene.
  const scrim = ctx.createLinearGradient(0, 0, VIEW_W * 0.72, 0);
  scrim.addColorStop(0, 'rgba(22, 12, 7, 0.82)');
  scrim.addColorStop(0.72, 'rgba(22, 12, 7, 0.45)');
  scrim.addColorStop(1, 'rgba(22, 12, 7, 0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  label(ctx, 'ARCHIPELAGO COURIER SERVICE', 56, 96, 15, PALETTE.amber);
  ctx.font = `700 96px ${SERIF}`;
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillText('EMBERWING', 50, 186);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = PALETTE.orange;
  ctx.fillRect(56, 204, 300, 6);
  label(ctx, 'Thread the delivery rings. Mind the fuel. Bring the mail home before dark.',
    56, 240, 17, PALETTE.cream);

  // Sortie list.
  missions.forEach((mission, i) => {
    const y = 278 + i * 84;
    const selected = i === state.missionIndex;
    panel(ctx, 52, y, 560, 72, 12);
    if (selected) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 3;
      ctx.strokeRect(52, y, 560, 72);
      ctx.fillStyle = PALETTE.orange;
      ctx.fillRect(52, y, 10, 72);
    }
    label(ctx, `${mission.id}`, 86, y + 48, 34, selected ? PALETTE.gold : 'rgba(247,234,210,0.55)');
    label(ctx, `SORTIE ${mission.id} · ${mission.name}`, 128, y + 32, 21,
      selected ? PALETTE.cream : 'rgba(247,234,210,0.8)');
    label(ctx, mission.tagline, 128, y + 56, 13.5, 'rgba(247,234,210,0.78)');
    label(ctx, `${mission.rings.length} RINGS`, 592, y + 32, 14, PALETTE.amber, 'right');
  });

  label(ctx, 'Press 1 / 2 / 3 to choose a sortie, then ENTER to take off',
    56, 566, 18, PALETTE.gold);

  // Controls, two columns along the bottom.
  panel(ctx, 52, 592, 760, 178, 12);
  label(ctx, 'CONTROLS', 76, 626, 14, PALETTE.amber);
  CONTROLS.forEach(([keys, what], i) => {
    const col = i < 5 ? 0 : 1;
    const row = i % 5;
    const x = 76 + col * 392;
    const y = 654 + row * 24;
    label(ctx, keys, x, y, 13, PALETTE.cream);
    label(ctx, what, x + 196, y, 13, 'rgba(247,234,210,0.72)');
  });
}

export function drawWin(ctx, state) {
  const scrim = ctx.createLinearGradient(VIEW_W * 0.3, 0, VIEW_W, 0);
  scrim.addColorStop(0, 'rgba(22, 12, 7, 0)');
  scrim.addColorStop(0.45, 'rgba(22, 12, 7, 0.55)');
  scrim.addColorStop(1, 'rgba(22, 12, 7, 0.86)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const x = 712;
  const y = 96;
  panel(ctx, x, y, 500, 560, 16);
  label(ctx, 'MAIL DELIVERED', x + 40, y + 62, 16, PALETTE.amber);
  ctx.font = `700 54px ${SERIF}`;
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'left';
  ctx.fillText('Home before dark', x + 38, y + 118);
  label(ctx, `Sortie ${state.mission.id} · ${state.mission.name} — ${state.landingGrade}`,
    x + 40, y + 150, 15, PALETTE.cream);

  for (let i = 0; i < 3; i += 1) {
    star(ctx, x + 92 + i * 86, y + 212, 34, i < state.stars);
  }
  label(ctx, state.stars === 3 ? 'A flawless round' : state.stars === 2 ? 'The harbor approves' : 'Delivered, mostly intact',
    x + 330, y + 222, 16, PALETTE.gold);

  const rows = state.breakdown || [];
  rows.forEach(([name, points], i) => {
    const ry = y + 282 + i * 38;
    label(ctx, name, x + 40, ry, 16, 'rgba(247,234,210,0.88)');
    value(ctx, String(points), x + 460, ry, 21, PALETTE.cream, 'right');
    ctx.strokeStyle = 'rgba(247,234,210,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 40, ry + 10);
    ctx.lineTo(x + 460, ry + 10);
    ctx.stroke();
  });
  const totalY = y + 282 + rows.length * 38 + 22;
  label(ctx, 'TOTAL SCORE', x + 40, totalY, 17, PALETTE.amber);
  value(ctx, String(state.score), x + 460, totalY + 6, 40, PALETTE.gold, 'right');

  label(ctx, 'ENTER — fly it again      R — restart      1/2/3 — change sortie',
    x + 40, y + 522, 14.5, PALETTE.cream);
}

export function drawLose(ctx, state) {
  ctx.fillStyle = 'rgba(22, 10, 7, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const x = VIEW_W / 2 - 330;
  const y = 190;
  panel(ctx, x, y, 660, 380, 16);
  label(ctx, 'THE ROUND IS LOST', x + 48, y + 64, 16, PALETTE.red);
  ctx.font = `700 50px ${SERIF}`;
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'left';
  ctx.fillText(state.loseTitle || 'Down in the archipelago', x + 46, y + 124);
  label(ctx, state.loseReason || '', x + 48, y + 168, 17, PALETTE.cream);
  const total = state.world.rings.length;
  label(ctx, `Rings delivered ${Math.min(state.ringIndex, total)}/${total} · `
    + `Time ${formatTime(state.elapsed)} · Score ${state.score}`,
  x + 48, y + 216, 17, PALETTE.amber);
  label(ctx, 'The mail floats. The harbor sends a boat. You try again at dawn.',
    x + 48, y + 252, 15, 'rgba(247,234,210,0.8)');
  label(ctx, 'ENTER or R — fly the sortie again', x + 48, y + 322, 19, PALETTE.gold);
}

export function drawPause(ctx, state) {
  ctx.fillStyle = 'rgba(22, 12, 7, 0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const x = VIEW_W / 2 - 280;
  const y = 210;
  panel(ctx, x, y, 560, 330, 16);
  ctx.font = `700 52px ${SERIF}`;
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'center';
  ctx.fillText('Holding pattern', VIEW_W / 2, y + 86);
  label(ctx, `Sortie ${state.mission.id} · ${state.mission.name} · Ring `
    + `${Math.min(state.ringIndex, state.world.rings.length)}/${state.world.rings.length}`,
  VIEW_W / 2, y + 128, 16, PALETTE.amber, 'center');
  CONTROLS.slice(0, 6).forEach(([keys, what], i) => {
    label(ctx, keys, VIEW_W / 2 - 210, y + 172 + i * 26, 14, PALETTE.cream);
    label(ctx, what, VIEW_W / 2 + 30, y + 172 + i * 26, 14, 'rgba(247,234,210,0.75)');
  });
  label(ctx, 'P or Esc — resume', VIEW_W / 2, y + 306, 17, PALETTE.gold, 'center');
}
