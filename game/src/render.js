// Pseudo-3D renderer: chase camera, projected terrain, rings, runway,
// landmarks, and the procedurally drawn courier plane. No external assets.

import { VIEW_W, VIEW_H, PALETTE } from './config.js';
import { terrainHeight } from './world.js';
import { clamp } from './flight.js';

const FOCAL = 880;
const SUN_DIR = normalize({ x: -0.42, y: 0.10, z: 0.90 });

function normalize(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

// Camera sits behind and above the plane, looking along its heading with a
// touch of its pitch, so climbs and dives read in the horizon.
export function makeCamera(state) {
  const p = state.plane;
  const back = state.phase === 'win' ? 46 : 40;
  const up = state.phase === 'win' ? 17 : 15;
  const fwdH = { x: Math.sin(p.heading), z: Math.cos(p.heading) };
  const cam = {
    x: p.x - fwdH.x * back,
    y: p.y + up,
    z: p.z - fwdH.z * back,
  };
  const lookPitch = p.pitch * 0.55 - 0.045;
  const forward = normalize({
    x: fwdH.x * Math.cos(lookPitch),
    y: Math.sin(lookPitch),
    z: fwdH.z * Math.cos(lookPitch),
  });
  const right = normalize({ x: Math.cos(p.heading), y: 0, z: -Math.sin(p.heading) });
  const upVec = cross(forward, right);
  return { cam, forward, right, upVec };
}

export function projectWith(camera, point, clampNear = false) {
  const d = {
    x: point.x - camera.cam.x,
    y: point.y - camera.cam.y,
    z: point.z - camera.cam.z,
  };
  let cz = dot(d, camera.forward);
  if (cz < 3) {
    if (!clampNear) return null;
    cz = 3;
  }
  const scale = FOCAL / cz;
  return {
    x: VIEW_W / 2 + dot(d, camera.right) * scale,
    y: VIEW_H * 0.47 - dot(d, camera.upVec) * scale,
    scale,
    depth: cz,
  };
}

export function projectPoint(state, point) {
  return projectWith(makeCamera(state), point);
}

function polygon(ctx, pts, fill, stroke) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}

function drawSky(ctx, camera, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.72);
  grad.addColorStop(0, '#2e4a5e');
  grad.addColorStop(0.34, '#7a5a63');
  grad.addColorStop(0.58, '#d97b4a');
  grad.addColorStop(0.8, '#f7a84b');
  grad.addColorStop(1, '#ffd98a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Sun disc + halo, low ahead-left on the usual northbound legs.
  const sunPos = {
    x: camera.cam.x + SUN_DIR.x * 6000,
    y: camera.cam.y + SUN_DIR.y * 6000,
    z: camera.cam.z + SUN_DIR.z * 6000,
  };
  const sun = projectWith(camera, sunPos);
  if (sun) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 10, sun.x, sun.y, 340);
    halo.addColorStop(0, 'rgba(255, 214, 130, 0.85)');
    halo.addColorStop(0.25, 'rgba(255, 160, 70, 0.38)');
    halo.addColorStop(1, 'rgba(255, 140, 60, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sun.x - 340, sun.y - 340, 680, 680);
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 46, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9b0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, 38, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6d8';
    ctx.fill();
  }

  // High streak clouds catching the light.
  ctx.save();
  for (let i = 0; i < 7; i += 1) {
    const y = 60 + i * 34 + Math.sin(state.time * 0.02 + i) * 4;
    const w = 420 - i * 34;
    const x = ((i * 263 + state.time * (2 + i)) % (VIEW_W + w)) - w / 2;
    ctx.fillStyle = `rgba(255, ${190 - i * 9}, ${140 - i * 6}, ${0.16 - i * 0.012})`;
    ellipse(ctx, x, y, w / 2, 7 + i * 1.6);
    ctx.fill();
  }
  ctx.restore();
}

function ellipse(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
}

function drawOcean(ctx, camera, state) {
  const far = projectWith(camera, {
    x: camera.cam.x + camera.forward.x * 7000,
    y: 0,
    z: camera.cam.z + camera.forward.z * 7000,
  }, true);
  const horizonY = clamp(far ? far.y : VIEW_H * 0.47, -200, VIEW_H);
  const grad = ctx.createLinearGradient(0, horizonY, 0, VIEW_H);
  grad.addColorStop(0, '#e8905a');
  grad.addColorStop(0.12, '#3d7f83');
  grad.addColorStop(0.45, PALETTE.oceanLit);
  grad.addColorStop(1, PALETTE.oceanDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, horizonY, VIEW_W, VIEW_H - horizonY);

  // Sun glitter path on the water.
  ctx.save();
  ctx.lineCap = 'round';
  for (const g of state.world.glitter) {
    const s = projectWith(camera, { x: g.x, y: 0.4, z: g.z });
    if (!s || s.x < -40 || s.x > VIEW_W + 40 || s.y < horizonY || s.y > VIEW_H) continue;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 1.7 + g.phase));
    const len = clamp(s.scale * 7, 2, 42);
    ctx.strokeStyle = `rgba(255, 196, 110, ${0.5 * twinkle})`;
    ctx.lineWidth = clamp(s.scale * 0.55, 1, 3.2);
    ctx.beginPath();
    ctx.moveTo(s.x - len / 2, s.y);
    ctx.lineTo(s.x + len / 2, s.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawClouds(ctx, camera, state, layer) {
  const sorted = [...state.world.clouds]
    .map((c) => ({ c, s: projectWith(camera, c) }))
    .filter((e) => e.s)
    .sort((a, b) => b.s.depth - a.s.depth);
  for (const { c, s } of sorted) {
    const isFar = s.depth > 900;
    if ((layer === 'far') !== isFar) continue;
    const w = c.w * s.scale * 0.55;
    if (w < 8 || s.x < -w || s.x > VIEW_W + w) continue;
    for (let i = 0; i < c.puffs; i += 1) {
      const t = c.puffs === 1 ? 0 : i / (c.puffs - 1) - 0.5;
      const px = s.x + t * w * 0.78;
      const py = s.y + Math.sin(c.seed + i * 1.7) * w * 0.045;
      const r = w * (0.30 - Math.abs(t) * 0.16);
      const g = ctx.createRadialGradient(px, py - r * 0.35, r * 0.1, px, py, r);
      g.addColorStop(0, 'rgba(255, 226, 190, 0.88)');
      g.addColorStop(0.65, 'rgba(244, 178, 138, 0.55)');
      g.addColorStop(1, 'rgba(230, 150, 120, 0)');
      ctx.fillStyle = g;
      ellipse(ctx, px, py, r, r * 0.42);
      ctx.fill();
    }
  }
}

function projectRingPoints(camera, pts) {
  return pts.map((p) => projectWith(camera, p, true));
}

function drawIsland(ctx, camera, island, state) {
  const centre = projectWith(camera, { x: island.x, y: island.height * 0.4, z: island.z }, true);
  if (centre.x < -900 || centre.x > VIEW_W + 900) return;
  const isVolcano = island.kind === 'volcano';

  // Surf foam ring, then beach and grass; hill/peak layers for green
  // islands, a cone profile for the volcano.
  const foam = island.beach.map((p) => ({
    x: island.x + (p.x - island.x) * 1.07, y: 0.6, z: island.z + (p.z - island.z) * 1.07,
  }));
  polygon(ctx, projectRingPoints(camera, foam), 'rgba(255, 240, 214, 0.5)');
  polygon(ctx, projectRingPoints(camera, island.beach), PALETTE.sand);
  polygon(ctx, projectRingPoints(camera, island.grass),
    isVolcano ? '#5d6b3a' : PALETTE.grass);
  if (isVolcano) {
    // No flat hill/peak discs for the volcano: seen from chase height they
    // collapse into thin horizontal streaks. A projected cone profile
    // (drawVolcanoDetail) carries the silhouette instead.
    drawVolcanoDetail(ctx, camera, island, state);
  } else {
    polygon(ctx, projectRingPoints(camera, island.hill), PALETTE.grassDark);
    polygon(ctx, projectRingPoints(camera, island.peak), '#3c7038');
  }

  // Palm dots with tiny fronds when close enough to read.
  ctx.save();
  ctx.strokeStyle = 'rgba(24, 66, 34, 0.9)';
  for (const palm of island.palms) {
    const base = projectWith(camera, palm);
    if (!base || base.depth > 1500) continue;
    const h = palm.size * base.scale;
    if (h < 2.5) continue;
    const topX = base.x + palm.lean * h;
    const topY = base.y - h;
    ctx.lineWidth = clamp(base.scale * 0.5, 0.7, 2.4);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.quadraticCurveTo(base.x, base.y - h * 0.6, topX, topY);
    ctx.stroke();
    ctx.lineWidth = clamp(base.scale * 0.34, 0.6, 1.8);
    for (let f = -2; f <= 2; f += 1) {
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(topX + f * h * 0.22, topY - h * 0.16,
        topX + f * h * 0.34, topY + h * 0.10);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Shore rocks.
  ctx.fillStyle = '#6e5a4c';
  for (const rock of island.rocks) {
    const s = projectWith(camera, { x: rock.x, y: 1.5, z: rock.z });
    if (!s) continue;
    const r = rock.size * s.scale * 0.5;
    if (r < 1.2) continue;
    ellipse(ctx, s.x, s.y, r, r * 0.55);
    ctx.fill();
  }
}

// The volcano as a true cone silhouette: profile levels projected across
// the view direction, so the slopes read from any heading. Dark shaded
// flanks (sunset-lit left, shadowed right), a lighter crater rim with a
// contained lava glow, lava rivulets down the front face, and a dense
// smoke plume. This replaces the flat hill/peak discs, which projected
// as horizontal streaks with a huge glow blob on top.
function drawVolcanoDetail(ctx, camera, island, state) {
  const top = { x: island.x, y: island.height, z: island.z };
  // Horizontal right vector, perpendicular to the view of the island.
  const dx = island.x - camera.cam.x;
  const dz = island.z - camera.cam.z;
  const dist = Math.hypot(dx, dz) || 1;
  const right = { x: dz / dist, z: -dx / dist };

  // [radius fraction, height fraction] from base to crater rim. Steeper
  // than the terrain dome so the cone reads at cover-shot distance.
  const profile = [[0.625, 0.07], [0.4625, 0.30], [0.2625, 0.67], [0.085, 1]];
  const levels = profile.map(([rf, hf]) => {
    const r = island.radius * rf;
    const y = island.height * hf;
    return {
      left: projectWith(camera, { x: island.x - right.x * r, y, z: island.z - right.z * r }),
      right: projectWith(camera, { x: island.x + right.x * r, y, z: island.z + right.z * r }),
      centre: projectWith(camera, { x: island.x, y, z: island.z }),
    };
  });
  if (levels.some((l) => !l.left || !l.right || !l.centre)) return;
  const [base, lower, upper, rim] = levels;
  // Front edge of the base, toward the camera, so the foot arcs naturally.
  const front = projectWith(camera, {
    x: island.x - (dx / dist) * island.radius * 0.58,
    y: island.height * 0.04,
    z: island.z - (dz / dist) * island.radius * 0.58,
  }) || base.centre;

  // Cone body with a vertical sunset gradient.
  const bodyGrad = ctx.createLinearGradient(0, rim.centre.y, 0, front.y);
  bodyGrad.addColorStop(0, '#4a3428');
  bodyGrad.addColorStop(0.45, '#3a2a22');
  bodyGrad.addColorStop(1, '#2c2019');
  polygon(ctx, [
    base.left, lower.left, upper.left, rim.left, rim.right,
    upper.right, lower.right, base.right, front,
  ], bodyGrad);
  // Lit left flank, shadowed right flank, meeting at the centre spine.
  polygon(ctx, [
    base.left, lower.left, upper.left, rim.left, rim.centre,
    upper.centre, lower.centre, front,
  ], 'rgba(255, 150, 80, 0.20)');
  polygon(ctx, [
    front, lower.centre, upper.centre, rim.centre, rim.right,
    upper.right, lower.right, base.right,
  ], 'rgba(0, 0, 0, 0.28)');

  // Slope striations running downhill, never horizontal.
  ctx.save();
  ctx.lineCap = 'round';
  for (const f of [-0.62, -0.34, 0.34, 0.62]) {
    const side = f < 0 ? 'left' : 'right';
    const t = Math.abs(f);
    ctx.strokeStyle = f < 0 ? 'rgba(255, 170, 100, 0.16)' : 'rgba(0, 0, 0, 0.30)';
    ctx.lineWidth = clamp(rim.centre.scale * 1.6, 1, 3);
    ctx.beginPath();
    levels.forEach((level, i) => {
      const x = level.centre.x + (level[side].x - level.centre.x) * t;
      const y = level.centre.y + (level[side].y - level.centre.y) * t;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  ctx.restore();

  // Crater: lighter rim, dark bowl, contained lava glow inside it.
  const rimRx = Math.max(4, (rim.right.x - rim.left.x) / 2);
  const rimRy = rimRx * 0.32;
  const glow = ctx.createRadialGradient(
    rim.centre.x, rim.centre.y, 2, rim.centre.x, rim.centre.y, rimRx * 1.7);
  glow.addColorStop(0, 'rgba(255, 120, 40, 0.55)');
  glow.addColorStop(1, 'rgba(255, 70, 20, 0)');
  ctx.fillStyle = glow;
  ellipse(ctx, rim.centre.x, rim.centre.y, rimRx * 1.7, rimRy * 2.2);
  ctx.fill();
  ctx.fillStyle = '#8a6a52';
  ellipse(ctx, rim.centre.x, rim.centre.y, rimRx, rimRy);
  ctx.fill();
  ctx.fillStyle = '#3a1c12';
  ellipse(ctx, rim.centre.x, rim.centre.y, rimRx * 0.74, rimRy * 0.74);
  ctx.fill();
  ctx.fillStyle = PALETTE.lava;
  ellipse(ctx, rim.centre.x, rim.centre.y, rimRx * 0.5, rimRy * 0.5);
  ctx.fill();

  // Lava rivulets down the front face, widening as they descend.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 96, 32, 0.85)';
  ctx.lineCap = 'round';
  ctx.lineWidth = clamp(rim.centre.scale * 2, 1, 4);
  for (const off of [-0.38, 0.05, 0.42]) {
    const upperHalf = (upper.right.x - upper.left.x) / 2;
    const lowerHalf = (lower.right.x - lower.left.x) / 2;
    ctx.beginPath();
    ctx.moveTo(rim.centre.x + off * rimRx, rim.centre.y + rimRy * 0.4);
    ctx.quadraticCurveTo(
      upper.centre.x + off * upperHalf * 0.8, upper.centre.y,
      lower.centre.x + off * lowerHalf * 0.9,
      lower.centre.y + (front.y - lower.centre.y) * 0.35);
    ctx.stroke();
  }
  ctx.restore();

  // Smoke plume: dense deterministic puffs rising from the crater and
  // drifting gently east, dark against the sunset so the column reads.
  for (let i = 0; i < 26; i += 1) {
    const t = (state.time * 0.045 + i / 26) % 1;
    const pos = {
      x: top.x + t * 95 + Math.sin(t * 9 + i) * 9,
      y: top.y + 10 + t * 175,
      z: top.z + t * 18,
    };
    const s = projectWith(camera, pos);
    if (!s) continue;
    const r = (16 + t * 58) * s.scale;
    if (r < 2) continue;
    const g = ctx.createRadialGradient(s.x, s.y, r * 0.1, s.x, s.y, r);
    g.addColorStop(0, `rgba(74, 60, 58, ${0.52 * (1 - t * 0.72)})`);
    g.addColorStop(0.65, `rgba(96, 78, 72, ${0.30 * (1 - t * 0.72)})`);
    g.addColorStop(1, 'rgba(96, 78, 72, 0)');
    ctx.fillStyle = g;
    ellipse(ctx, s.x, s.y, r, r * 0.74);
    ctx.fill();
  }
}

// Near-plane clipping in camera space, so ground polygons (the runway
// above all) still draw correctly when the camera is over them — on the
// rollout and in the landed shot the near threshold is behind the camera,
// and dropping the whole strip left the plane parked on grass.
function toCameraSpace(camera, point) {
  const d = {
    x: point.x - camera.cam.x,
    y: point.y - camera.cam.y,
    z: point.z - camera.cam.z,
  };
  return {
    x: dot(d, camera.right),
    y: dot(d, camera.upVec),
    z: dot(d, camera.forward),
  };
}

function clipPolygonNear(pts, near = 8) {
  let out = pts;
  const clipped = [];
  for (let i = 0; i < out.length; i += 1) {
    const cur = out[i];
    const prev = out[(i + out.length - 1) % out.length];
    const curIn = cur.z >= near;
    const prevIn = prev.z >= near;
    if (curIn !== prevIn) {
      const t = (near - prev.z) / (cur.z - prev.z);
      clipped.push({
        x: prev.x + (cur.x - prev.x) * t,
        y: prev.y + (cur.y - prev.y) * t,
        z: near,
      });
    }
    if (curIn) clipped.push(cur);
  }
  out = clipped;
  return out;
}

function projectCameraSpace(p) {
  const scale = FOCAL / p.z;
  return {
    x: VIEW_W / 2 + p.x * scale,
    y: VIEW_H * 0.47 - p.y * scale,
    scale,
    depth: p.z,
  };
}

function worldPolygon(ctx, camera, pts, fill) {
  const clipped = clipPolygonNear(pts.map((p) => toCameraSpace(camera, p)));
  if (clipped.length < 3) return;
  polygon(ctx, clipped.map(projectCameraSpace), fill);
}

function worldSegment(ctx, camera, a, b) {
  const near = 8;
  let p = toCameraSpace(camera, a);
  let q = toCameraSpace(camera, b);
  if (p.z < near && q.z < near) return;
  if (p.z < near || q.z < near) {
    const t = (near - p.z) / (q.z - p.z);
    const hit = {
      x: p.x + (q.x - p.x) * t,
      y: p.y + (q.y - p.y) * t,
      z: near,
    };
    if (p.z < near) p = hit; else q = hit;
  }
  const sp = projectCameraSpace(p);
  const sq = projectCameraSpace(q);
  ctx.beginPath();
  ctx.moveTo(sp.x, sp.y);
  ctx.lineTo(sq.x, sq.y);
  ctx.stroke();
}

function drawRunway(ctx, camera, state) {
  const rw = state.world.runway;
  const hw = rw.width / 2;
  const hl = rw.length / 2;
  const zNear = rw.z - hl;
  const zFar = rw.z + hl;

  // Apron, asphalt, edge lines — all near-clipped world geometry.
  worldPolygon(ctx, camera, [
    { x: rw.x - hw - 16, y: rw.y - 0.4, z: zNear - 26 },
    { x: rw.x + hw + 16, y: rw.y - 0.4, z: zNear - 26 },
    { x: rw.x + hw + 16, y: rw.y - 0.4, z: zFar + 26 },
    { x: rw.x - hw - 16, y: rw.y - 0.4, z: zFar + 26 },
  ], '#8a7a63');
  worldPolygon(ctx, camera, [
    { x: rw.x - hw, y: rw.y, z: zNear },
    { x: rw.x + hw, y: rw.y, z: zNear },
    { x: rw.x + hw, y: rw.y, z: zFar },
    { x: rw.x - hw, y: rw.y, z: zFar },
  ], '#3c3a3c');

  ctx.save();
  ctx.strokeStyle = '#f3e5cf';
  ctx.lineWidth = 2;
  worldSegment(ctx, camera,
    { x: rw.x - hw, y: rw.y + 0.05, z: zNear },
    { x: rw.x - hw, y: rw.y + 0.05, z: zFar });
  worldSegment(ctx, camera,
    { x: rw.x + hw, y: rw.y + 0.05, z: zNear },
    { x: rw.x + hw, y: rw.y + 0.05, z: zFar });

  // Threshold piano keys at the near (south) end, in world space so they
  // foreshorten correctly and clip cleanly once the camera passes them.
  for (let i = 0; i < 6; i += 1) {
    const t0 = 0.08 + i * 0.145;
    const xA = rw.x - hw + t0 * rw.width;
    const xB = rw.x - hw + (t0 + 0.085) * rw.width;
    const zB = zNear + rw.length * 0.045;
    worldPolygon(ctx, camera, [
      { x: xA, y: rw.y + 0.06, z: zNear },
      { x: xB, y: rw.y + 0.06, z: zNear },
      { x: xB, y: rw.y + 0.06, z: zB },
      { x: xA, y: rw.y + 0.06, z: zB },
    ], '#f7ead2');
  }
  // Centreline dashes down the middle of the strip.
  for (let i = 0; i < 11; i += 1) {
    const zA = zNear + rw.length * (0.09 + i * 0.082);
    const zB = zA + rw.length * 0.042;
    worldPolygon(ctx, camera, [
      { x: rw.x - 0.95, y: rw.y + 0.06, z: zA },
      { x: rw.x + 0.95, y: rw.y + 0.06, z: zA },
      { x: rw.x + 0.95, y: rw.y + 0.06, z: zB },
      { x: rw.x - 0.95, y: rw.y + 0.06, z: zB },
    ], 'rgba(247, 234, 210, 0.92)');
  }
  ctx.restore();

  // Edge lights, amber, brighter on final approach.
  const onFinal = state.ringIndex >= state.world.rings.length;
  for (let i = 0; i <= 10; i += 1) {
    const z = rw.z - hl + (i / 10) * rw.length;
    for (const side of [-1, 1]) {
      const s = projectWith(camera, { x: rw.x + side * (hw + 3), y: rw.y + 1.2, z });
      if (!s) continue;
      const r = clamp(s.scale * 1.5, 1.4, 5);
      ctx.beginPath();
      ctx.arc(s.x, s.y, r * (onFinal ? 2.1 : 1.4), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 179, 64, 0.30)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.amber;
      ctx.fill();
    }
  }

  // Approach beacon mast at the threshold.
  const mastBase = projectWith(camera, { x: rw.x - hw - 12, y: rw.y, z: rw.z - hl - 8 });
  const mastTop = projectWith(camera, { x: rw.x - hw - 12, y: rw.y + 26, z: rw.z - hl - 8 });
  if (mastBase && mastTop) {
    ctx.strokeStyle = '#e8d7b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mastBase.x, mastBase.y);
    ctx.lineTo(mastTop.x, mastTop.y);
    ctx.stroke();
    const pulse = 0.6 + 0.4 * Math.sin(state.time * 4);
    ctx.beginPath();
    ctx.arc(mastTop.x, mastTop.y, 7 * pulse + 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 210, 62, 0.35)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mastTop.x, mastTop.y, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.gold;
    ctx.fill();
  }
}

function drawTown(ctx, camera, state) {
  const houses = [...state.world.houses]
    .map((h) => ({ h, s: projectWith(camera, { x: h.x, y: 10, z: h.z }) }))
    .filter((e) => e.s && e.s.depth < 2200)
    .sort((a, b) => b.s.depth - a.s.depth);
  for (const { h, s } of houses) {
    const w = h.w * s.scale;
    const hh = h.h * s.scale;
    if (w < 2) continue;
    ctx.fillStyle = h.wall;
    ctx.fillRect(s.x - w / 2, s.y - hh, w, hh);
    ctx.fillStyle = h.roof;
    ctx.beginPath();
    ctx.moveTo(s.x - w * 0.62, s.y - hh);
    ctx.lineTo(s.x, s.y - hh - w * 0.34);
    ctx.lineTo(s.x + w * 0.62, s.y - hh);
    ctx.closePath();
    ctx.fill();
    if (w > 9) {
      ctx.fillStyle = `rgba(255, 196, 96, ${0.55 + h.lit * 0.4})`;
      const cols = Math.max(1, Math.floor(w / 9));
      const rows = Math.max(1, Math.floor(hh / 11));
      for (let cx = 0; cx < cols; cx += 1) {
        for (let ry = 0; ry < rows; ry += 1) {
          if ((cx * 7 + ry * 3 + Math.floor(h.x)) % 3 === 0) continue;
          ctx.fillRect(s.x - w / 2 + 3 + cx * 9, s.y - hh + 4 + ry * 11, 3.4, 4.6);
        }
      }
    }
  }
  // Harbor cranes.
  ctx.save();
  ctx.strokeStyle = '#4a3a30';
  ctx.lineCap = 'round';
  for (const crane of state.world.cranes) {
    const base = projectWith(camera, { x: crane.x, y: 6, z: crane.z });
    const top = projectWith(camera, { x: crane.x, y: 6 + crane.h, z: crane.z });
    const tip = projectWith(camera, { x: crane.x + crane.reach * 0.4, y: 6 + crane.h, z: crane.z - crane.reach });
    if (!base || !top || !tip) continue;
    ctx.lineWidth = clamp(base.scale * 1.6, 1, 4);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x, tip.y + crane.h * 0.34 * base.scale);
    ctx.stroke();
  }
  ctx.restore();
}

function drawLighthouse(ctx, camera, state) {
  const lh = state.world.lighthouse;
  const base = projectWith(camera, { x: lh.x, y: lh.baseY, z: lh.z });
  const top = projectWith(camera, { x: lh.x, y: lh.baseY + lh.height, z: lh.z });
  if (!base || !top) return;
  const wBase = 13 * base.scale;
  const wTop = 8 * top.scale;
  // Rotating beam first, behind the tower.
  const beamAngle = state.time * 0.55;
  const beamEnd = projectWith(camera, {
    x: lh.x + Math.sin(beamAngle) * 520,
    y: lh.baseY + lh.height - 6,
    z: lh.z + Math.cos(beamAngle) * 520,
  }, true);
  const beamGrad = ctx.createLinearGradient(top.x, top.y, beamEnd.x, beamEnd.y);
  beamGrad.addColorStop(0, 'rgba(255, 232, 160, 0.55)');
  beamGrad.addColorStop(1, 'rgba(255, 232, 160, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(beamEnd.x, beamEnd.y - 26 * beamEnd.scale - 8);
  ctx.lineTo(beamEnd.x, beamEnd.y + 26 * beamEnd.scale + 8);
  ctx.closePath();
  ctx.fill();

  // Striped tower.
  for (let i = 0; i < 4; i += 1) {
    const t0 = i / 4;
    const t1 = (i + 1) / 4;
    const y0 = base.y + (top.y - base.y) * t0;
    const y1 = base.y + (top.y - base.y) * t1;
    const w0 = wBase + (wTop - wBase) * t0;
    const w1 = wBase + (wTop - wBase) * t1;
    polygon(ctx, [
      { x: base.x - w0 / 2, y: y0 }, { x: base.x + w0 / 2, y: y0 },
      { x: base.x + w1 / 2, y: y1 }, { x: base.x - w1 / 2, y: y1 },
    ], i % 2 === 0 ? '#f2e6d2' : '#c2452a');
  }
  ctx.fillStyle = '#33241c';
  ctx.fillRect(top.x - wTop * 0.62, top.y - 7 * top.scale - 3, wTop * 1.24, 7 * top.scale + 3);
  const lampPulse = 0.75 + 0.25 * Math.sin(state.time * 3);
  ctx.beginPath();
  ctx.arc(top.x, top.y - 2, Math.max(2.4, 4.4 * top.scale) * lampPulse, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe9a8';
  ctx.fill();
}

function drawBoats(ctx, camera, state) {
  for (const boat of state.world.boats) {
    const driftX = Math.sin(boat.heading) * ((state.time * boat.drift) % 240 - 120);
    const driftZ = Math.cos(boat.heading) * ((state.time * boat.drift) % 240 - 120);
    const s = projectWith(camera, { x: boat.x + driftX, y: 1, z: boat.z + driftZ });
    if (!s || s.depth > 2000) continue;
    const w = boat.size * s.scale;
    if (w < 3) continue;
    ctx.fillStyle = '#7a4630';
    ctx.beginPath();
    ctx.moveTo(s.x - w / 2, s.y);
    ctx.lineTo(s.x + w / 2, s.y);
    ctx.lineTo(s.x + w * 0.32, s.y + w * 0.16);
    ctx.lineTo(s.x - w * 0.32, s.y + w * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4a3a30';
    ctx.lineWidth = Math.max(1, s.scale);
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x, s.y - w * 0.95);
    ctx.stroke();
    ctx.fillStyle = 'rgba(250, 240, 220, 0.94)';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - w * 0.95);
    ctx.lineTo(s.x + w * 0.42, s.y - w * 0.08);
    ctx.lineTo(s.x, s.y - w * 0.08);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBirds(ctx, state) {
  ctx.save();
  ctx.strokeStyle = 'rgba(40, 26, 22, 0.75)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    const x = ((state.time * 26 + i * 197) % (VIEW_W + 160)) - 80;
    const y = 150 + Math.sin(state.time * 0.7 + i * 1.9) * 22 + (i % 3) * 30;
    const flap = Math.sin(state.time * 7 + i * 2.1) * 5;
    ctx.beginPath();
    ctx.moveTo(x - 11, y - flap);
    ctx.quadraticCurveTo(x - 4, y + 3, x, y);
    ctx.quadraticCurveTo(x + 4, y + 3, x + 11, y - flap);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRings(ctx, camera, state) {
  const rings = state.world.rings
    .map((ring) => ({ ring, s: projectWith(camera, ring) }))
    .filter((e) => e.s)
    .sort((a, b) => b.s.depth - a.s.depth);
  for (const { ring, s } of rings) {
    const isNext = ring.index === state.ringIndex;
    const isDone = ring.index < state.ringIndex;
    if (s.depth < 14) continue;
    // Basis perpendicular to the ring normal.
    const n = { x: ring.nx, y: ring.ny, z: ring.nz };
    const helper = Math.abs(n.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const u = normalize(cross(helper, n));
    const v = cross(n, u);
    const pts = [];
    for (let i = 0; i <= 44; i += 1) {
      const a = (i / 44) * Math.PI * 2;
      const p = {
        x: ring.x + (u.x * Math.cos(a) + v.x * Math.sin(a)) * ring.radius,
        y: ring.y + (u.y * Math.cos(a) + v.y * Math.sin(a)) * ring.radius,
        z: ring.z + (u.z * Math.cos(a) + v.z * Math.sin(a)) * ring.radius,
      };
      const sp = projectWith(camera, p, true);
      pts.push(sp);
    }
    const pulse = isNext ? 0.82 + 0.18 * Math.sin(state.time * 4.2) : 1;
    ctx.save();
    ctx.lineJoin = 'round';
    // Glow pass, then core.
    for (const pass of [0, 1]) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      if (isDone) {
        ctx.strokeStyle = pass === 0 ? 'rgba(87, 201, 107, 0.25)' : 'rgba(87, 201, 107, 0.85)';
        ctx.lineWidth = pass === 0 ? clamp(s.scale * 5, 3, 16) : clamp(s.scale * 2.2, 1.6, 7);
      } else if (isNext) {
        ctx.strokeStyle = pass === 0
          ? `rgba(255, 190, 50, ${0.38 * pulse})`
          : `rgba(255, 214, 74, ${0.98 * pulse})`;
        ctx.lineWidth = pass === 0 ? clamp(s.scale * 9, 6, 34) : clamp(s.scale * 3.6, 2.4, 13);
      } else {
        ctx.strokeStyle = pass === 0 ? 'rgba(247, 234, 210, 0.12)' : 'rgba(247, 234, 210, 0.5)';
        ctx.lineWidth = pass === 0 ? clamp(s.scale * 4, 2, 12) : clamp(s.scale * 1.7, 1.2, 5);
      }
      ctx.stroke();
    }
    // Rotating marker beads on the next ring.
    if (isNext) {
      for (let i = 0; i < 4; i += 1) {
        const a = state.time * 1.6 + (i * Math.PI) / 2;
        const p = {
          x: ring.x + (u.x * Math.cos(a) + v.x * Math.sin(a)) * ring.radius,
          y: ring.y + (u.y * Math.cos(a) + v.y * Math.sin(a)) * ring.radius,
          z: ring.z + (u.z * Math.cos(a) + v.z * Math.sin(a)) * ring.radius,
        };
        const sp = projectWith(camera, p, true);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, clamp(s.scale * 2.6, 2.4, 9), 0, Math.PI * 2);
        ctx.fillStyle = '#fff3c4';
        ctx.fill();
      }
      // Beacon column so the target reads from far away.
      const topS = projectWith(camera, { x: ring.x, y: ring.y + 190, z: ring.z }, true);
      const grad = ctx.createLinearGradient(s.x, s.y, topS.x, topS.y);
      grad.addColorStop(0, 'rgba(255, 205, 70, 0.30)');
      grad.addColorStop(1, 'rgba(255, 205, 70, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = clamp(s.scale * 3, 2, 10);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(topS.x, topS.y);
      ctx.stroke();
    }
    if (isDone && s.depth < 900) {
      // Small check at the centre of a delivered ring.
      const r = clamp(s.scale * 9, 6, 30);
      ctx.strokeStyle = 'rgba(120, 230, 140, 0.95)';
      ctx.lineWidth = clamp(s.scale * 2.4, 2, 8);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x - r * 0.55, s.y);
      ctx.lineTo(s.x - r * 0.12, s.y + r * 0.5);
      ctx.lineTo(s.x + r * 0.6, s.y - r * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawParticles(ctx, camera, state) {
  for (const particle of state.particles) {
    const s = projectWith(camera, particle);
    if (!s) continue;
    const r = particle.size * s.scale * (1 + particle.age * 1.6);
    if (r < 0.8) continue;
    const alpha = clamp(1 - particle.age / particle.life, 0, 1);
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fillStyle = particle.color.replace('ALPHA', String(alpha * particle.alpha));
    ctx.fill();
  }
}

function drawPlaneShadow(ctx, camera, state) {
  const p = state.plane;
  const groundY = Math.max(0.5, terrainHeight(state.world, p.x, p.z));
  const s = projectWith(camera, { x: p.x + 14, y: groundY + 0.6, z: p.z + 8 });
  if (!s) return;
  const altitude = Math.max(0, p.y - groundY);
  const fade = clamp(1 - altitude / 320, 0.08, 0.5);
  const rx = clamp(26 * s.scale * (1 + altitude / 260), 6, 190);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(-p.bank * 0.4);
  ctx.fillStyle = `rgba(20, 14, 10, ${fade})`;
  ellipse(ctx, 0, 0, rx, rx * 0.20);
  ctx.fill();
  ellipse(ctx, 0, 0, rx * 0.34, rx * 0.30);
  ctx.fill();
  ctx.restore();
}

// The courier plane, rear three-quarter from above: orange fuselage, cream
// mail stripe, prop blur, nav lights. In flight it sits small and low in a
// chase-behind framing so the ring, volcano, or runway ahead stays fully
// visible above the nose; the title keeps the big scenic plane, and the
// landed plane sits low so the strip and centreline read around it.
export function drawPlane(ctx, state) {
  const p = state.plane;
  const landed = state.phase === 'win' || p.grounded;
  const title = state.phase === 'title';
  const scale = title ? 1 : 0.62;
  const cx = VIEW_W / 2 + Math.sin(state.time * 1.3) * 3;
  const cy = (title ? VIEW_H * 0.60 : landed ? VIEW_H * 0.70 : VIEW_H * 0.68)
    - p.pitch * 90;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.bank * 0.92);
  ctx.scale(scale, scale);
  if (state.shake > 0 && !state.reducedMotion) {
    ctx.translate((Math.random() - 0.5) * state.shake * 14,
      (Math.random() - 0.5) * state.shake * 10);
  }

  const wingSpan = 500;
  const wingY = -34;

  // Propeller blur disc at the nose (top of frame).
  const propSpin = state.phase === 'title' || p.speed > 2;
  if (propSpin) {
    const blur = ctx.createRadialGradient(0, -148, 6, 0, -148, 86);
    blur.addColorStop(0, 'rgba(60, 44, 34, 0.06)');
    blur.addColorStop(0.78, 'rgba(60, 44, 34, 0.16)');
    blur.addColorStop(0.96, 'rgba(40, 28, 20, 0.42)');
    blur.addColorStop(1, 'rgba(40, 28, 20, 0)');
    ctx.fillStyle = blur;
    ellipse(ctx, 0, -148, 88, 30);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -148);
    ctx.rotate(state.time * 42);
    ctx.fillStyle = 'rgba(46, 32, 24, 0.55)';
    ellipse(ctx, 0, 0, 84, 7);
    ctx.fill();
    ctx.rotate(Math.PI / 2.4);
    ellipse(ctx, 0, 0, 84, 6);
    ctx.fill();
    ctx.restore();
  }

  // Main wing with dihedral, cream tips, aileron lines.
  for (const side of [-1, 1]) {
    const tipX = side * wingSpan / 2;
    const tipY = wingY - 26;
    const grad = ctx.createLinearGradient(0, wingY, tipX, tipY);
    grad.addColorStop(0, PALETTE.deepOrange);
    grad.addColorStop(0.72, PALETTE.orange);
    grad.addColorStop(1, '#f7ead2');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 26, wingY - 30);
    ctx.lineTo(tipX, tipY - 13);
    ctx.quadraticCurveTo(tipX + side * 14, tipY + 2, tipX, tipY + 17);
    ctx.lineTo(side * 30, wingY + 34);
    ctx.quadraticCurveTo(side * 12, wingY + 6, side * 26, wingY - 30);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 36, 10, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Aileron hinge + mail roundel.
    ctx.strokeStyle = 'rgba(90, 36, 10, 0.45)';
    ctx.beginPath();
    ctx.moveTo(side * 150, wingY - 6);
    ctx.lineTo(side * 228, tipY + 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(side * 168, wingY - 8, 21, 0, Math.PI * 2);
    ctx.fillStyle = '#f7ead2';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 168, wingY - 8, 13, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.orange;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * 168, wingY - 8, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.gold;
    ctx.fill();
    // Wing strut down to the fuselage.
    ctx.strokeStyle = '#8a3c12';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 120, wingY + 16);
    ctx.lineTo(side * 24, 44);
    ctx.stroke();
    // Nav light: red left, green right, blinking.
    const blink = Math.sin(state.time * 5.2) > -0.2 ? 1 : 0.25;
    ctx.beginPath();
    ctx.arc(tipX, tipY + 2, 10, 0, Math.PI * 2);
    ctx.fillStyle = side < 0
      ? `rgba(255, 60, 50, ${0.30 * blink})`
      : `rgba(70, 255, 130, ${0.30 * blink})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tipX, tipY + 2, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff5040' : '#4dff88';
    ctx.fill();
  }

  // Tailplane.
  for (const side of [-1, 1]) {
    ctx.fillStyle = PALETTE.orange;
    ctx.beginPath();
    ctx.moveTo(side * 10, 118);
    ctx.lineTo(side * 108, 104);
    ctx.quadraticCurveTo(side * 118, 116, side * 104, 130);
    ctx.lineTo(side * 12, 142);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 36, 10, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Fuselage: nose at top, tapering to the tail at the bottom.
  const bodyGrad = ctx.createLinearGradient(-34, 0, 34, 0);
  bodyGrad.addColorStop(0, '#a83f0e');
  bodyGrad.addColorStop(0.38, PALETTE.orange);
  bodyGrad.addColorStop(0.55, '#ff8a3d');
  bodyGrad.addColorStop(1, '#a83f0e');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -162);
  ctx.bezierCurveTo(30, -150, 38, -96, 36, -40);
  ctx.bezierCurveTo(34, 30, 24, 104, 13, 148);
  ctx.quadraticCurveTo(0, 158, -13, 148);
  ctx.bezierCurveTo(-24, 104, -34, 30, -36, -40);
  ctx.bezierCurveTo(-38, -96, -30, -150, 0, -162);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(90, 36, 10, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Cream mail stripe + sack emblem.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, -162);
  ctx.bezierCurveTo(30, -150, 38, -96, 36, -40);
  ctx.bezierCurveTo(34, 30, 24, 104, 13, 148);
  ctx.quadraticCurveTo(0, 158, -13, 148);
  ctx.bezierCurveTo(-24, 104, -34, 30, -36, -40);
  ctx.bezierCurveTo(-38, -96, -30, -150, 0, -162);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#f7ead2';
  ctx.fillRect(-40, 38, 80, 17);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(-40, 55, 80, 5);
  ctx.restore();

  // Engine cowling + spinner.
  ctx.fillStyle = '#8a3c12';
  ellipse(ctx, 0, -140, 27, 20);
  ctx.fill();
  ctx.fillStyle = '#f7ead2';
  ellipse(ctx, 0, -150, 10, 8);
  ctx.fill();

  // Cockpit canopy with sunset reflection.
  const canopy = ctx.createLinearGradient(-20, -96, 20, -30);
  canopy.addColorStop(0, '#ffd9a0');
  canopy.addColorStop(0.45, '#7a4a52');
  canopy.addColorStop(1, '#2e3d4a');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.moveTo(0, -104);
  ctx.bezierCurveTo(21, -96, 24, -62, 19, -34);
  ctx.quadraticCurveTo(0, -24, -19, -34);
  ctx.bezierCurveTo(-24, -62, -21, -96, 0, -104);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 230, 190, 0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 246, 220, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-11, -92);
  ctx.quadraticCurveTo(-15, -64, -10, -42);
  ctx.stroke();

  // Vertical fin with cream flash.
  ctx.fillStyle = PALETTE.deepOrange;
  ctx.beginPath();
  ctx.moveTo(-4, 96);
  ctx.lineTo(0, 62);
  ctx.lineTo(5, 96);
  ctx.lineTo(9, 146);
  ctx.quadraticCurveTo(0, 154, -9, 146);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f7ead2';
  ctx.beginPath();
  ctx.moveTo(-2.5, 84);
  ctx.lineTo(0, 68);
  ctx.lineTo(3, 84);
  ctx.lineTo(4, 104);
  ctx.lineTo(-3, 104);
  ctx.closePath();
  ctx.fill();

  // Landing gear legs and wheels, visible on approach and rollout.
  const gearDown = p.y - terrainHeight(state.world, p.x, p.z) < 130 || landed;
  if (gearDown) {
    ctx.strokeStyle = '#3a2a20';
    ctx.lineWidth = 6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 20, 30);
      ctx.lineTo(side * 52, 74);
      ctx.stroke();
      ctx.fillStyle = '#241a14';
      ellipse(ctx, side * 56, 82, 13, 17);
      ctx.fill();
      ctx.fillStyle = '#cbb086';
      ellipse(ctx, side * 56, 82, 5.5, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#241a14';
    ellipse(ctx, 0, 152, 7, 10);
    ctx.fill();
  }

  // Exhaust shimmer at boost.
  if (state.boosting) {
    const flame = ctx.createRadialGradient(0, 158, 2, 0, 186, 44);
    flame.addColorStop(0, 'rgba(255, 220, 150, 0.9)');
    flame.addColorStop(0.5, 'rgba(255, 140, 50, 0.45)');
    flame.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = flame;
    ellipse(ctx, 0, 182, 20, 40);
    ctx.fill();
  }

  ctx.restore();
}

function drawVignette(ctx) {
  const g = ctx.createRadialGradient(
    VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42,
    VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95,
  );
  g.addColorStop(0, 'rgba(24, 12, 6, 0)');
  g.addColorStop(1, 'rgba(24, 12, 6, 0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

// Full scene. HUD and screens are drawn by hud.js on top of this.
export function drawScene(ctx, state) {
  const camera = makeCamera(state);
  drawSky(ctx, camera, state);
  drawClouds(ctx, camera, state, 'far');
  drawOcean(ctx, camera, state);
  drawBirds(ctx, state);

  const islands = [...state.world.islands]
    .map((island) => ({
      island,
      depth: Math.hypot(island.x - camera.cam.x, island.z - camera.cam.z),
    }))
    .sort((a, b) => b.depth - a.depth);
  for (const { island } of islands) drawIsland(ctx, camera, island, state);

  drawBoats(ctx, camera, state);
  drawTown(ctx, camera, state);
  drawRunway(ctx, camera, state);
  drawLighthouse(ctx, camera, state);
  drawRings(ctx, camera, state);
  drawParticles(ctx, camera, state);
  drawPlaneShadow(ctx, camera, state);
  drawClouds(ctx, camera, state, 'near');
  drawPlane(ctx, state);
  drawVignette(ctx);
}
