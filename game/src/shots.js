// Deterministic screenshot scenes: ?shot=start|play|return|end&seed=N
// Each shot freezes a composed moment — title over the archipelago, the
// banked run at the volcano ring, final approach, and the win screen —
// and main.js draws it synchronously on load, then keeps redrawing it.

export const SHOT_NAMES = ['start', 'play', 'return', 'end'];

export function parseShot(search) {
  const params = new URLSearchParams(search || '');
  const shot = params.get('shot');
  const seedRaw = Number.parseInt(params.get('seed') || '7', 10);
  return {
    shot: SHOT_NAMES.includes(shot) ? shot : null,
    seed: Number.isFinite(seedRaw) ? seedRaw : 7,
  };
}

// Mutates a freshly created state into the composed shot scene.
// The world must already exist (mission 2 for play/start, so the ring
// counter and volcano framing match the cover composition).
export function setupShot(state, shot) {
  const p = state.plane;
  state.shot = shot;
  state.paused = false;
  state.particles = [];
  state.shake = 0;
  state.message = '';
  state.messageT = 0;

  if (shot === 'start') {
    state.phase = 'title';
    state.time = 12.4;
    state.elapsed = 0;
    state.ringIndex = 0;
    state.score = 0;
    // Scenic cruise toward the volcano so the title sits over live terrain.
    Object.assign(p, {
      x: -210, y: 168, z: 60, heading: 0.22, pitch: 0.03, bank: -0.16,
      speed: 47, vy: 1.2, throttle: 0.68, fuel: 100, damage: 0, grounded: false,
    });
    state.banner = '';
    state.bannerT = 0;
  } else if (shot === 'play') {
    state.phase = 'flying';
    state.time = 26.8;
    state.elapsed = 74;
    state.ringIndex = 2; // flying to ring 3/8, framing the volcano dead ahead
    state.score = 750;
    // Close enough that the gold ring fills the centre frame with the
    // volcano cone and its smoke inside it; the small, low chase plane
    // (render.js) leaves the whole ring clear above the nose. Position
    // and heading put camera, ring 3 (0, 150, 620) and the volcano
    // centre (60, 1180) on one line, so the cone centres in the ring.
    Object.assign(p, {
      x: -19, y: 142, z: 478, heading: 0.107, pitch: 0.04, bank: -0.30,
      speed: 49, vy: 2.4, throttle: 0.74, fuel: 68, damage: 0, grounded: false,
    });
    state.banner = 'SORTIE 2 · VOLCANO POST — RING 3/8';
    state.bannerT = 4;
    state.message = 'Two delivered. The volcano ring is next.';
    state.messageT = 4;
  } else if (shot === 'return') {
    state.phase = 'flying';
    state.time = 41.2;
    state.elapsed = 231;
    state.ringIndex = state.world.rings.length;
    state.score = 2450;
    // Short final, on the glide (ideal altitude here is about 20 m): the
    // runway strip with its threshold keys sits centre-ahead above the
    // nose, harbor town to the right.
    Object.assign(p, {
      x: 2, y: 21, z: -1020, heading: -0.005, pitch: -0.06, bank: 0.05,
      speed: 34, vy: -2.6, throttle: 0.34, fuel: 31, damage: 0, grounded: false,
    });
    state.banner = 'ALL MAIL DELIVERED — BRING HER HOME';
    state.bannerT = 4;
    state.message = 'Runway ahead. Ease her down.';
    state.messageT = 4;
  } else if (shot === 'end') {
    state.phase = 'win';
    state.time = 58.6;
    state.elapsed = 244;
    state.ringIndex = state.world.rings.length;
    const total = state.world.rings.length;
    state.landingGrade = 'Silk — the mail never felt it';
    state.landingBonus = 500;
    state.breakdown = [
      [`Delivery rings ${total}/${total}`, total * 250],
      ['Time bonus', 320],
      ['Fuel remaining', 164],
      ['Landing — silk', 500],
      ['Airframe sound', 250],
    ];
    state.score = state.breakdown.reduce((sum, row) => sum + row[1], 0);
    state.stars = 3;
    // Parked on the centreline mid-strip; the near-clipped runway in
    // render.js draws the asphalt and dashes around and ahead of her.
    Object.assign(p, {
      x: 0, y: state.world.runway.y + 2.4, z: -520, heading: 0, pitch: 0, bank: 0,
      speed: 0, vy: 0, throttle: 0, fuel: 41, damage: 0, grounded: true,
    });
    state.banner = '';
    state.bannerT = 0;
  }
  state.prevRingAlong = null;
  return state;
}
