// EMBERWING — Archipelago Courier.
// State machine, game loop, scoring, and wiring between flight, render,
// HUD, input, and audio. Shot mode (?shot=...&seed=N) draws a frozen
// composed scene synchronously on load and keeps redrawing that frame.

import { VIEW_W, VIEW_H, MISSIONS } from './config.js';
import { createWorld } from './world.js';
import { createPlane, updateFlight, updateRollout, clamp } from './flight.js';
import { drawScene } from './render.js';
import { drawHUD, drawTitle, drawWin, drawLose, drawPause } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { parseShot, setupShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

const { shot, seed } = parseShot(window.location.search);
const reducedMotion = window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const input = createInput(canvas);
const audio = createAudio();

function fitCanvas() {
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
  canvas.width = VIEW_W * dpr;
  canvas.height = VIEW_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function freshState(missionIndex, worldSeed) {
  const mission = MISSIONS[missionIndex];
  return {
    phase: 'title', // title | flying | win | lose
    paused: false,
    missionIndex,
    mission,
    seed: worldSeed,
    world: createWorld(worldSeed, mission),
    plane: createPlane(),
    ringIndex: 0,
    prevRingAlong: null,
    score: 0,
    elapsed: 0,
    time: 0,
    banner: '',
    bannerT: 0,
    message: '',
    messageT: 0,
    particles: [],
    shake: 0,
    boosting: false,
    mouseSteer: false,
    reducedMotion,
    fuelWarned: false,
    stallWarned: false,
    edgeWarned: false,
    landingGrade: '',
    landingBonus: 0,
    breakdown: [],
    stars: 0,
    loseTitle: '',
    loseReason: '',
    shot: null,
    exhaustT: 0,
  };
}

// Shot scenes use sortie 2 so the volcano ring composition holds.
let state = freshState(shot ? 1 : 0, seed);
if (shot) {
  setupShot(state, shot);
  draw(); // first paint, synchronously, before any animation frame
}

function startSortie(missionIndex) {
  const keepMouseSteer = state.mouseSteer;
  state = freshState(missionIndex, seed + Math.floor(Math.random() * 0));
  state.mouseSteer = keepMouseSteer;
  state.phase = 'flying';
  state.plane.throttle = 0.62;
  state.banner = `SORTIE ${state.mission.id} · ${state.mission.name} — RING 1/${state.world.rings.length}`;
  state.bannerT = 4;
  state.message = 'Mail aboard. First ring ahead.';
  state.messageT = 4;
  audio.start();
  announce(`Sortie ${state.mission.id}, ${state.mission.name}. `
    + `${state.world.rings.length} delivery rings. Good flying.`);
}

function toTitle(missionIndex) {
  const keepMouseSteer = state.mouseSteer;
  state = freshState(missionIndex, seed);
  state.mouseSteer = keepMouseSteer;
  // Idle scenic cruise behind the title.
  Object.assign(state.plane, {
    x: -210, y: 168, z: 60, heading: 0.22, pitch: 0.03, bank: -0.16,
    speed: 47, throttle: 0.68,
  });
  announce('Emberwing title screen. Choose a sortie with 1, 2, or 3, then press Enter.');
}

if (!shot) toTitle(0);

function burst(x, y, z, color, count = 26, spread = 13) {
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const b = Math.random() * Math.PI - Math.PI / 2;
    const speed = 6 + Math.random() * spread;
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(b) * speed,
      vy: Math.sin(b) * speed + 3,
      vz: Math.sin(a) * Math.cos(b) * speed,
      age: 0,
      life: 0.9 + Math.random() * 0.7,
      size: 1.6 + Math.random() * 2.4,
      color,
      alpha: 0.9,
    });
  }
}

const LOSE_TEXT = {
  water: ['Down in the drink', 'The sea took the mail sack. Watch your altitude over the water.'],
  terrain: ['Into the hillside', 'The island was not a runway. Climb earlier over high ground.'],
  'fuel-water': ['Out of fuel, into the sea', 'The tank ran dry short of home. Ease the throttle on long legs.'],
  'fuel-terrain': ['Out of fuel, into the island', 'A dead engine and high ground. Glide for the strip next time.'],
  'hard-landing': ['Too hard on the strip', 'That sink rate broke the gear. Flare gently before touchdown.'],
  overshoot: ['Too fast to stop', 'You floated past the far threshold. Land under 90 knots.'],
  'runway-excursion': ['Off the side of the strip', 'Wings level and lined up with the centreline, then touch down.'],
  'early-landing': ['Landed with mail aboard', 'Every ring first, then the runway. The harbor is strict about it.'],
  damage: ['The airframe gave up', 'Too many scrapes. Thread the rings clean, not close.'],
};

function finishLose(kind) {
  const [title, reason] = LOSE_TEXT[kind] || LOSE_TEXT.terrain;
  state.phase = 'lose';
  state.loseTitle = title;
  state.loseReason = reason;
  state.shake = reducedMotion ? 0 : 1;
  burst(state.plane.x, Math.max(state.plane.y, 4), state.plane.z,
    'rgba(255, 140, 60, ALPHA)', 42, 18);
  audio.crash();
  announce(`${title}. ${reason} Press Enter to retry.`);
}

function finishWin() {
  const total = state.world.rings.length;
  const timeBonus = Math.max(0, Math.round((state.mission.parSeconds - state.elapsed) * 4));
  const fuelBonus = Math.round(state.plane.fuel * 4);
  const airframeBonus = state.plane.damage <= 0 ? 250
    : Math.max(0, 200 - Math.round(state.plane.damage * 2));
  state.breakdown = [
    [`Delivery rings ${total}/${total}`, total * 250],
    ['Time bonus', timeBonus],
    ['Fuel remaining', fuelBonus],
    [`Landing — ${state.landingGrade.split(' — ')[0].toLowerCase()}`, state.landingBonus],
    [state.plane.damage <= 0 ? 'Airframe sound' : 'Airframe bonus', airframeBonus],
  ];
  state.score = state.breakdown.reduce((sum, row) => sum + row[1], 0);
  const maxish = total * 250 + 700 + 400 + 500 + 250;
  state.stars = state.score > maxish * 0.78 ? 3 : state.score > maxish * 0.58 ? 2 : 1;
  state.phase = 'win';
  audio.touchdown();
  announce(`Mail delivered. ${state.landingGrade}. Score ${state.score}, `
    + `${state.stars} star${state.stars === 1 ? '' : 's'}.`);
}

function handleEvents(events) {
  for (const event of events) {
    if (event === 'ring') {
      const ring = state.world.rings[state.ringIndex];
      if (ring) burst(ring.x, ring.y, ring.z, 'rgba(255, 214, 74, ALPHA)', 34, 15);
      state.ringIndex += 1;
      state.prevRingAlong = null;
      state.score += 250;
      audio.ringChime(state.ringIndex);
      const total = state.world.rings.length;
      if (state.ringIndex >= total) {
        state.banner = 'ALL MAIL DELIVERED — BRING HER HOME';
        state.bannerT = 4.5;
        state.message = 'Follow the chart back to the runway.';
        state.messageT = 4.5;
        announce('All rings delivered. Land on the runway to finish.');
      } else {
        state.banner = `RING ${state.ringIndex}/${total} DELIVERED`;
        state.bannerT = 2.6;
        state.message = `Next ring ${state.ringIndex + 1} of ${total}.`;
        state.messageT = 2.6;
        announce(`Ring ${state.ringIndex} of ${total} delivered.`);
      }
    } else if (event === 'ring-scrape') {
      state.shake = reducedMotion ? 0 : 0.7;
      state.message = 'Clipped the ring — airframe damaged.';
      state.messageT = 3;
      audio.scrape();
      announce('You clipped the ring. Airframe damaged.');
    } else if (event === 'stall') {
      audio.stallHorn();
      announce('Stall warning. Nose down and add throttle.');
    } else if (event === 'fuel-empty') {
      state.message = 'Tank dry. Glide for the runway.';
      state.messageT = 4;
      announce('Fuel empty. Glide for the runway.');
    } else if (event === 'chart-edge') {
      state.message = 'Edge of the chart — turning back to the archipelago.';
      state.messageT = 3.5;
    } else if (event === 'sink-warning') {
      if (state.messageT <= 0) {
        state.message = 'Sink rate — pull up.';
        state.messageT = 1.4;
      }
    } else if (event === 'landed') {
      finishWin();
    } else if (event.startsWith('crash:')) {
      finishLose(event.slice('crash:'.length));
    }
  }
}

function handlePressed(pressed) {
  if (pressed.has('KeyM')) {
    const muted = audio.toggleMute();
    state.message = muted ? 'Sound off.' : 'Sound on.';
    state.messageT = 2;
  }
  if (pressed.has('KeyT')) {
    state.mouseSteer = !state.mouseSteer;
    input.mouseSteer = state.mouseSteer;
    state.message = state.mouseSteer
      ? 'Mouse steer on. Hold the button to boost.'
      : 'Mouse steer off. Keyboard has the stick.';
    state.messageT = 3;
  }

  if (state.phase === 'title') {
    if (pressed.has('Digit1')) { toTitle(0); audio.click(); }
    if (pressed.has('Digit2')) { toTitle(1); audio.click(); }
    if (pressed.has('Digit3')) { toTitle(2); audio.click(); }
    if (pressed.has('Enter')) startSortie(state.missionIndex);
    return;
  }
  if (state.phase === 'flying') {
    if (pressed.has('KeyP') || pressed.has('Escape')) {
      state.paused = !state.paused;
      announce(state.paused ? 'Paused.' : 'Resumed.');
    }
    if (pressed.has('KeyR')) startSortie(state.missionIndex);
    return;
  }
  // win / lose
  if (pressed.has('Digit1')) toTitle(0);
  else if (pressed.has('Digit2')) toTitle(1);
  else if (pressed.has('Digit3')) toTitle(2);
  else if (pressed.has('Enter') || pressed.has('KeyR')) startSortie(state.missionIndex);
}

function update(dt) {
  if (shot) return; // frozen composition; draw() keeps painting it
  handlePressed(input.consumePressed());
  if (input.anyInteraction) audio.start();

  state.time += dt;
  state.bannerT = Math.max(0, state.bannerT - dt);
  state.messageT = Math.max(0, state.messageT - dt);
  state.shake = Math.max(0, state.shake - dt * 2.2);

  // Particles always settle, even on end screens.
  for (const particle of state.particles) {
    particle.age += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy -= 6 * dt;
  }
  state.particles = state.particles.filter((p) => p.age < p.life);

  if (state.phase === 'title') {
    // Slow scenic bank behind the title.
    const p = state.plane;
    p.heading += Math.sin(state.time * 0.11) * dt * 0.05;
    p.bank = -0.16 + Math.sin(state.time * 0.3) * 0.07;
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;
    if (Math.hypot(p.x, p.z - 500) > 900) {
      p.x = -210; p.z = 60; p.heading = 0.22;
    }
    audio.updateEngine(0.4, p.speed, false);
    return;
  }

  if (state.paused) {
    audio.updateEngine(0, 0, false);
    return;
  }

  if (state.phase === 'flying') {
    state.elapsed += dt;
    const events = updateFlight(state, input.control(), dt);
    handleEvents(events);
    // Exhaust puffs at high throttle.
    state.exhaustT -= dt;
    if (state.plane.throttle > 0.55 && state.exhaustT <= 0) {
      state.exhaustT = state.boosting ? 0.03 : 0.09;
      const p = state.plane;
      state.particles.push({
        x: p.x - Math.sin(p.heading) * 9,
        y: p.y - 1.5,
        z: p.z - Math.cos(p.heading) * 9,
        vx: -Math.sin(p.heading) * 7,
        vy: -1,
        vz: -Math.cos(p.heading) * 7,
        age: 0, life: 0.8, size: 1.5,
        color: 'rgba(240, 220, 200, ALPHA)', alpha: 0.35,
      });
    }
    audio.updateEngine(state.plane.throttle, state.plane.speed, true);
    return;
  }

  if (state.phase === 'win') {
    updateRollout(state, dt);
    audio.updateEngine(state.plane.speed / 60, state.plane.speed, state.plane.speed > 1);
    return;
  }

  audio.updateEngine(0, 0, false);
}

function draw() {
  drawScene(ctx, state);
  if (state.phase === 'title') {
    drawTitle(ctx, state, MISSIONS);
  } else {
    drawHUD(ctx, state);
    if (state.phase === 'win') drawWin(ctx, state);
    if (state.phase === 'lose') drawLose(ctx, state);
    if (state.paused && state.phase === 'flying') drawPause(ctx, state);
  }
}

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

canvas.addEventListener('pointerdown', (event) => {
  audio.start();
  if (state.phase === 'title' && !shot) {
    // Clicking a sortie row selects it; clicking elsewhere takes off.
    const rect = canvas.getBoundingClientRect();
    const y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
    for (let i = 0; i < MISSIONS.length; i += 1) {
      const rowY = 278 + i * 84;
      if (x >= 52 && x <= 612 && y >= rowY && y <= rowY + 72) {
        toTitle(i);
        return;
      }
    }
  }
});
