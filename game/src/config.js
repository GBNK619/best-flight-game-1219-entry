// EMBERWING — shared constants, palette, and the three sorties.

export const VIEW_W = 1280;
export const VIEW_H = 800;

// Sunset archipelago palette. Amber/cream cockpit text, one orange accent.
export const PALETTE = {
  ink: '#20140d',
  panel: 'rgba(24, 15, 10, 0.82)',
  panelEdge: 'rgba(255, 179, 64, 0.55)',
  cream: '#f7ead2',
  amber: '#ffb340',
  gold: '#ffd23e',
  orange: '#f06414',
  deepOrange: '#c24a0d',
  red: '#e23b2e',
  green: '#57c96b',
  teal: '#14555a',
  oceanDeep: '#0d3d4a',
  oceanLit: '#1c7d86',
  sand: '#e8c98f',
  grass: '#4d8f3f',
  grassDark: '#2f6530',
  rock: '#5a4234',
  lava: '#ff5a1f',
};

export const FLIGHT = {
  maxSpeed: 82,          // m/s, roughly 160 kt
  stallSpeed: 24,        // m/s, roughly 47 kt
  ceiling: 620,          // metres
  ringRadius: 34,        // metres
  startFuel: 100,
  worldBound: 1900,      // soft edge of the chart, metres from origin
};

// Ring routes loop out over the islands and end south of the runway, so the
// final approach is a straight northbound landing. Coordinates are metres:
// x east, y up, z north.
export const MISSIONS = [
  {
    id: 1,
    name: 'HARBOR RUN',
    tagline: 'Six rings over the harbor and the east shore. A gentle first post.',
    fuelRate: 0.82,
    parSeconds: 210,
    rings: [
      [0, 92, -220], [340, 112, 60], [560, 142, 560],
      [80, 162, 900], [-420, 122, 300], [-180, 76, -930],
    ],
  },
  {
    id: 2,
    name: 'VOLCANO POST',
    tagline: 'Eight rings, one framed volcano, and the mail must not be late.',
    fuelRate: 1.0,
    parSeconds: 260,
    rings: [
      [0, 92, -220], [-300, 122, 140], [0, 150, 620],
      [380, 176, 920], [40, 216, 1400], [-560, 162, 980],
      [-520, 122, 120], [-180, 76, -930],
    ],
  },
  {
    id: 3,
    name: 'DUSK EXPRESS',
    tagline: 'Ten rings on a tight tank. Every throttle nudge counts.',
    fuelRate: 1.34,
    parSeconds: 300,
    rings: [
      [0, 86, -220], [420, 106, -60], [640, 136, 520],
      [300, 166, 980], [40, 206, 1420], [-420, 182, 1180],
      [-700, 142, 620], [-520, 116, -40], [-300, 92, -520],
      [-170, 72, -930],
    ],
  },
];

export const CONTROLS = [
  ['W / S or Shift / Ctrl', 'throttle up / down'],
  ['Arrow Left / Right or A / D', 'bank and turn'],
  ['Arrow Up / Down', 'climb / descend'],
  ['Mouse (T toggles steer)', 'steer toward pointer'],
  ['Hold mouse button', 'boost, burns extra fuel'],
  ['P or Esc', 'pause'],
  ['M', 'mute'],
  ['R', 'restart sortie'],
  ['1 / 2 / 3', 'choose sortie on the title screen'],
];

export function headingDeg(headingRad) {
  const deg = (headingRad * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function compassLabel(deg) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(deg / 45) % 8];
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
