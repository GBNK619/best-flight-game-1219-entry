// The archipelago: islands, volcano, lighthouse, harbor town, runway, rings.
// Everything is generated from a seed; the layout is fixed enough that the
// ring routes always thread recognisable terrain.

import { FLIGHT } from './config.js';
import { makeRng } from './random.js';

const ISLAND_DEFS = [
  // x, z, radius, height, kind
  [0, -650, 300, 26, 'harbor'],
  [-540, -60, 310, 74, 'green'],
  [570, 80, 290, 66, 'green'],
  [-190, 540, 250, 58, 'green'],
  [60, 1180, 400, 205, 'volcano'],
  [720, 920, 270, 70, 'green'],
  [-740, 960, 250, 62, 'green'],
  [-10, 1820, 320, 80, 'green'],
  [650, -640, 215, 48, 'green'],
  [-660, -640, 225, 52, 'green'],
  [980, 180, 190, 44, 'green'],
  [-1020, 300, 200, 46, 'green'],
];

function ringPoints(rng, cx, cz, radius, y, wobble, count = 26) {
  const pts = [];
  const phase = rng.range(0, Math.PI * 2);
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const r = radius * (1 + Math.sin(a * 3 + phase) * wobble + rng.range(-wobble, wobble) * 0.6);
    pts.push({ x: cx + Math.cos(a) * r, y, z: cz + Math.sin(a) * r });
  }
  return pts;
}

function buildIsland(rng, def) {
  const [x, z, radius, height, kind] = def;
  const island = { x, z, radius, height, kind, palms: [], rocks: [] };
  island.beach = ringPoints(rng, x, z, radius, 2, 0.10);
  island.grass = ringPoints(rng, x, z, radius * 0.84, Math.max(6, height * 0.34), 0.12);
  island.hill = ringPoints(rng, x, z, radius * 0.54, height * 0.72, 0.14);
  island.peak = ringPoints(rng, x, z, radius * 0.24, height, 0.16, 18);
  const palmCount = kind === 'volcano' ? 14 : 46;
  for (let i = 0; i < palmCount; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const r = radius * rng.range(0.45, 0.8);
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    island.palms.push({ x: px, z: pz, y: islandHeightAt(island, px, pz), lean: rng.range(-0.25, 0.25), size: rng.range(7, 12) });
  }
  for (let i = 0; i < 10; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    island.rocks.push({
      x: x + Math.cos(a) * radius * rng.range(0.95, 1.12),
      z: z + Math.sin(a) * radius * rng.range(0.95, 1.12),
      size: rng.range(4, 11),
    });
  }
  return island;
}

function islandHeightAt(island, x, z) {
  const d = Math.hypot(x - island.x, z - island.z) / island.radius;
  if (d >= 1) return 0;
  // Cone with a soft shoulder; the volcano keeps a steep profile.
  const t = 1 - d;
  const shaped = island.kind === 'volcano' ? Math.pow(t, 1.35) : Math.pow(t, 1.8);
  return island.height * shaped + 2;
}

export function createWorld(seed, mission) {
  const rng = makeRng(seed * 7919 + mission.id * 104729);
  const islands = ISLAND_DEFS.map((def) => buildIsland(rng, def));
  const volcano = islands.find((i) => i.kind === 'volcano');

  const runway = {
    x: 0, z: -600, y: 9, length: 470, width: 38, heading: 0, // northbound
  };

  // Harbor town east of the runway, cranes on the south shore.
  const houses = [];
  for (let i = 0; i < 34; i += 1) {
    const hx = rng.range(95, 245);
    const hz = rng.range(-820, -430);
    houses.push({
      x: hx, z: hz, w: rng.range(13, 24), h: rng.range(10, 30),
      roof: rng.pick(['#a44a28', '#7d3b22', '#c06a35', '#5f4a3a']),
      wall: rng.pick(['#e8d7b8', '#dcc39c', '#cbb086', '#efe3cb']),
      lit: rng.range(0.3, 1),
    });
  }
  const cranes = [
    { x: 150, z: -880, h: 52, reach: 46 },
    { x: 215, z: -855, h: 44, reach: 38 },
    { x: -170, z: -865, h: 48, reach: 42 },
  ];

  const lighthouse = { x: -318, z: 205, baseY: 16, height: 58 };

  const boats = [];
  for (let i = 0; i < 9; i += 1) {
    boats.push({
      x: rng.range(-900, 900), z: rng.range(-1000, 1500),
      heading: rng.range(0, Math.PI * 2), size: rng.range(11, 19),
      drift: rng.range(0.6, 1.6),
    });
  }

  const clouds = [];
  for (let i = 0; i < 42; i += 1) {
    clouds.push({
      x: rng.range(-1700, 1700), y: rng.range(240, 430), z: rng.range(-1400, 2300),
      w: rng.range(150, 380), puffs: rng.int(3, 6), seed: rng.range(0, 100),
    });
  }

  // Sun glitter points scattered on the water.
  const glitter = [];
  for (let i = 0; i < 260; i += 1) {
    glitter.push({ x: rng.range(-1500, 1500), z: rng.range(-1300, 2200), phase: rng.range(0, 6.28) });
  }

  // Delivery rings, each oriented along the route direction into it.
  const rings = mission.rings.map((pos, idx) => {
    const prev = idx === 0 ? [0, 60, -700] : mission.rings[idx - 1];
    const dx = pos[0] - prev[0];
    const dy = pos[1] - prev[1];
    const dz = pos[2] - prev[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    return {
      x: pos[0], y: pos[1], z: pos[2],
      radius: FLIGHT.ringRadius,
      nx: dx / len, ny: dy / len, nz: dz / len,
      index: idx,
    };
  });

  return {
    seed, islands, volcano, runway, houses, cranes, lighthouse,
    boats, clouds, glitter, rings,
  };
}

export function terrainHeight(world, x, z) {
  // The runway apron is graded flat.
  const rw = world.runway;
  if (Math.abs(x - rw.x) < rw.width * 0.9 && Math.abs(z - rw.z) < rw.length * 0.58) {
    return rw.y;
  }
  let h = 0;
  for (const island of world.islands) {
    const ih = islandHeightAt(island, x, z);
    if (ih > h) h = ih;
  }
  return h;
}

export function onRunway(world, x, z, margin = 0) {
  const rw = world.runway;
  return Math.abs(x - rw.x) <= rw.width / 2 + margin
    && Math.abs(z - rw.z) <= rw.length / 2 + margin;
}

export function distanceToRunwayThreshold(world, plane) {
  const rw = world.runway;
  const thresholdZ = rw.z - rw.length / 2;
  return Math.hypot(plane.x - rw.x, plane.z - thresholdZ);
}

// Ideal altitude on a 3.2-degree-ish glide to the threshold.
export function glideAltitude(world, plane) {
  const rw = world.runway;
  const along = (rw.z - rw.length / 2) - plane.z;
  return rw.y + Math.max(0, along) * 0.062;
}
