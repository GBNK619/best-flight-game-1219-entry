// Flight model: throttle, pitch, banked turns, stall, fuel, damage,
// ring threading, terrain collision, and the landing judgement.

import { FLIGHT } from './config.js';
import { terrainHeight, onRunway } from './world.js';

export function createPlane() {
  return {
    x: 0, y: 60, z: -980,       // south of the runway, lined up northbound
    heading: 0,                 // radians, 0 = north, clockwise from above
    pitch: 0.04,
    bank: 0,
    speed: 34,                  // m/s
    vy: 0,
    throttle: 0.55,
    fuel: FLIGHT.startFuel,
    damage: 0,
    stalled: false,
    grounded: false,
  };
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// control: { pitchInput, bankInput, throttleDelta, boost }
// Returns an array of event strings for main.js to score and sonify.
export function updateFlight(state, control, dt) {
  const plane = state.plane;
  const world = state.world;
  const events = [];
  if (plane.grounded) return events;

  // --- throttle and fuel -------------------------------------------------
  plane.throttle = clamp(plane.throttle + control.throttleDelta * dt * 0.6, 0, 1);
  const boosting = control.boost && plane.fuel > 0;
  const effThrottle = plane.fuel > 0
    ? clamp(plane.throttle + (boosting ? 0.28 : 0), 0, 1)
    : 0;
  state.boosting = boosting;
  plane.fuel = clamp(
    plane.fuel - dt * (0.30 + effThrottle * 1.18 + (boosting ? 0.9 : 0)) * state.mission.fuelRate,
    0, FLIGHT.startFuel,
  );
  if (plane.fuel <= 0 && !state.fuelWarned) {
    state.fuelWarned = true;
    events.push('fuel-empty');
  }

  // --- pitch, bank, heading ----------------------------------------------
  plane.pitch += control.pitchInput * dt * 0.85;
  if (Math.abs(control.pitchInput) < 0.05) {
    plane.pitch += (0.015 - plane.pitch) * dt * 0.55; // gentle self-level
  }
  plane.pitch = clamp(plane.pitch, -0.58, 0.52);

  const bankTarget = control.bankInput * 0.98;
  plane.bank += (bankTarget - plane.bank) * Math.min(1, dt * 4.2);
  const turnAuthority = clamp(40 / Math.max(plane.speed, 18), 0.5, 1.45);
  plane.heading += Math.sin(plane.bank) * dt * 0.92 * turnAuthority;

  // --- speed, lift, stall --------------------------------------------------
  const targetSpeed = 15 + effThrottle * 62 - Math.sin(plane.pitch) * 40;
  plane.speed += (targetSpeed - plane.speed) * Math.min(1, dt * 0.55);
  plane.speed = clamp(plane.speed, 6, FLIGHT.maxSpeed);

  plane.stalled = plane.speed < FLIGHT.stallSpeed;
  if (plane.stalled) {
    plane.pitch -= dt * 0.55; // nose drops, as it should
    if (!state.stallWarned) {
      state.stallWarned = true;
      events.push('stall');
    }
  } else if (plane.speed > FLIGHT.stallSpeed + 6) {
    state.stallWarned = false;
  }

  const sink = plane.speed < 32 ? (32 - plane.speed) * 0.5 : 1.1;
  plane.vy = Math.sin(plane.pitch) * plane.speed - sink
    - (plane.fuel <= 0 ? 2.2 : 0);

  // --- integrate -----------------------------------------------------------
  const horiz = Math.cos(plane.pitch) * plane.speed;
  plane.x += Math.sin(plane.heading) * horiz * dt;
  plane.z += Math.cos(plane.heading) * horiz * dt;
  plane.y += plane.vy * dt;
  if (plane.y > FLIGHT.ceiling) {
    plane.y = FLIGHT.ceiling;
    plane.pitch = Math.min(plane.pitch, 0);
  }

  // Soft chart edge: nudge the nose back toward the archipelago.
  const distOrigin = Math.hypot(plane.x, plane.z - 300);
  if (distOrigin > FLIGHT.worldBound) {
    const home = Math.atan2(-plane.x, 300 - plane.z);
    plane.heading += angleDiff(home, plane.heading) * dt * 0.8;
    if (!state.edgeWarned) {
      state.edgeWarned = true;
      events.push('chart-edge');
    }
  } else {
    state.edgeWarned = false;
  }

  // --- delivery ring -------------------------------------------------------
  const ring = world.rings[state.ringIndex];
  if (ring) {
    const rel = { x: plane.x - ring.x, y: plane.y - ring.y, z: plane.z - ring.z };
    const along = rel.x * ring.nx + rel.y * ring.ny + rel.z * ring.nz;
    const radial = Math.sqrt(Math.max(0, rel.x ** 2 + rel.y ** 2 + rel.z ** 2 - along ** 2));
    const prevAlong = state.prevRingAlong;
    if (prevAlong !== null && prevAlong < 0 && along >= 0) {
      if (radial <= ring.radius) {
        events.push('ring');
      } else if (radial <= ring.radius + 9) {
        plane.damage = clamp(plane.damage + 18, 0, 100);
        events.push('ring-scrape');
        if (plane.damage >= 100) events.push('crash:damage');
      }
    }
    // Forgiving catch: dead-centre proximity also counts as threading it.
    if (Math.hypot(rel.x, rel.y, rel.z) < ring.radius * 0.55) {
      events.push('ring');
    }
    state.prevRingAlong = along;
  }

  // --- ground contact --------------------------------------------------------
  const ground = terrainHeight(world, plane.x, plane.z);
  const clearance = plane.y - ground;
  if (clearance <= 2.6) {
    const verdict = judgeTouchdown(state, ground);
    events.push(verdict);
  } else if (clearance < 14 && plane.vy < -9) {
    events.push('sink-warning');
  }

  return events;
}

function judgeTouchdown(state, ground) {
  const plane = state.plane;
  const world = state.world;
  const allRings = state.ringIndex >= world.rings.length;
  const aligned = Math.min(
    Math.abs(angleDiff(plane.heading, 0)),
    Math.abs(angleDiff(plane.heading, Math.PI)),
  ) < 0.42;
  const gentle = plane.vy > -6.5;
  const slowEnough = plane.speed < 46;
  const wingsLevel = Math.abs(plane.bank) < 0.38;

  if (ground <= 1.5) {
    return plane.fuel <= 0 ? 'crash:fuel-water' : 'crash:water';
  }
  if (!onRunway(world, plane.x, plane.z, 3)) {
    return plane.fuel <= 0 ? 'crash:fuel-terrain' : 'crash:terrain';
  }
  if (!gentle) return 'crash:hard-landing';
  if (!slowEnough) return 'crash:overshoot';
  if (!aligned || !wingsLevel) return 'crash:runway-excursion';
  if (!allRings) return 'crash:early-landing';

  // A real landing. Grade it for the score sheet.
  const centreOffset = Math.abs(plane.x - world.runway.x);
  if (plane.vy > -3.2 && plane.speed < 38 && centreOffset < 8) {
    state.landingGrade = 'Silk — the mail never felt it';
    state.landingBonus = 500;
  } else if (plane.vy > -5 && centreOffset < 13) {
    state.landingGrade = 'Firm and tidy';
    state.landingBonus = 300;
  } else {
    state.landingGrade = 'Down in one piece';
    state.landingBonus = 150;
  }
  plane.y = world.runway.y + 2.4;
  plane.grounded = true;
  return 'landed';
}

// Rollout after a successful landing: bleed speed, stay on the centreline.
export function updateRollout(state, dt) {
  const plane = state.plane;
  plane.speed = Math.max(0, plane.speed - dt * 9);
  plane.pitch += (0 - plane.pitch) * dt * 3;
  plane.bank += (0 - plane.bank) * dt * 3;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.y = state.world.runway.y + 2.4;
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
