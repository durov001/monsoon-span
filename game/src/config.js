// Every tuning number, colour and level definition for MONSOON SPAN in one
// place. The playfield is a fixed 1280x800 logical area; the renderer scales
// it to the window, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 800 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Pixels per metre in the world; the staged span is ~18.6 m. */
export const PX_PER_M = 42;

/** Gorge geometry: cliffs, posts and river, all in logical pixels.
 *  The deck rides at y=560; the truss hangs BELOW it (bottom chord y=620)
 *  so the cart's path over the deck is clear — diagonals above the deck
 *  would block the cart like a wall. */
export const GORGE = {
  leftEdge: 250,
  rightEdge: 1030,
  deckY: 560,
  bottomY: 620,
  riverTop: 700,
  postX: [430, 650, 850],
  postTopY: 620,
  /** Rope towers on the cliff tops (suspension cables to the deck). */
  towerLeft: { x: 200, y: 440 },
  towerRight: { x: 1080, y: 440 },
  /** Anchor points the player (and the scripted bridge) may snap beams to. */
  anchors: [
    { x: 250, y: 560, label: 'L' },
    { x: 430, y: 620, label: 'P1' },
    { x: 570, y: 560, label: 'M1' },
    { x: 650, y: 620, label: 'P2' },
    { x: 730, y: 560, label: 'M2' },
    { x: 850, y: 620, label: 'P3' },
    { x: 1030, y: 560, label: 'R' },
  ],
};

/** Matter.js solver tuning: stable stacks, fair behaviour when chaotic. */
export const SOLVER = {
  positionIterations: 8,
  velocityIterations: 6,
  constraintIterations: 6,
  enableSleeping: true,
  /** Hard cap on live bodies; the staged bridge stays far below this. */
  maxBodies: 120,
};

/** Beam and rope failure: strain is (length - restLength) / restLength. */
export const BREAK = {
  beamStrain: 0.1,
  ropeStrain: 0.12,
  /** The one weak rope in the cover staging, rigged to snap on impact. */
  weakRopeStrain: 0.012,
  braceStrain: 0.12,
};

/** Build costs, in wood, and the refund for erasing a part. */
export const COST = {
  beam: 60,
  plank: 40,
  rope: 30,
  brace: 50,
  refund: 0.5,
};

/** Longest single beam or rope the player may place, in pixels. */
export const MAX_SPAN = 200;
/** Ropes are cables, not timbers: they may run from a tower to a far deck
 *  node, as the scripted bridge's suspension ropes do (up to ~390 px). */
export const ROPE_MAX_SPAN = 400;
/** Snap radius to grid points and anchor points, in pixels. */
export const SNAP_RADIUS = 26;
export const GRID = 21;

/** The seven crossings: span is fixed, load / wind / budget grow. */
export const CROSSINGS = [
  { name: 'GORGE PERTAMA', crates: 1, wind: 4, budget: 1400, stormSeconds: 90 },
  { name: 'ANGIN 8 m/s', crates: 1, wind: 8, budget: 1300, stormSeconds: 80 },
  { name: 'BEBAN DUA PETI', crates: 2, wind: 12, budget: 1300, stormSeconds: 70 },
  { name: 'BADAI DATANG', crates: 2, wind: 14, budget: 1100, stormSeconds: 60 },
  { name: 'BEBAN TIGA PETI', crates: 3, wind: 14, budget: 1000, stormSeconds: 55 },
  { name: 'ANGIN 16 m/s', crates: 3, wind: 16, budget: 950, stormSeconds: 50 },
  { name: 'NGARAI TERAKHIR', crates: 3, wind: 16, budget: 900, stormSeconds: 45 },
];

/** The staged crossing used by every screenshot. */
export const STAGED_CROSSING = 2;

/** Scoring: every point on the HUD comes from this system, nothing cosmetic. */
export const SCORE = {
  crossingBase: 500,
  perStar: 250,
  perSecondLeft: 10,
  comboMultiplier: 2,
  collapsePenalty: 250,
};

export const CART = {
  chassisWidth: 96,
  chassisHeight: 26,
  wheelRadius: 17,
  wheelOffsetX: 34,
  /** Rolling speed, rad per step: slow enough to climb the deck lip without bouncing or tunnelling. */
  driveSpeed: 0.16,
  crateSize: 34,
};

/** Wrecking ball: the single break effect. Quake/flood are impulse + shake only. */
export const WRECKING_BALL = {
  radius: 26,
  density: 0.012,
  /** Long enough for the ball to swing down onto the deck (crane at y=96, deck at y=560). */
  ropeLength: 470,
  /** Parked, the rope is short: the ball hangs high above the cart's path
   *  and never blocks a crossing. It only drops to full length when the
   *  break test releases it. */
  parkRopeLength: 140,
  craneX: 640,
  craneY: 96,
  /** Released high on the left: the ball swings down across the span and
   *  lands on the deck with real speed, instead of dropping onto it from
   *  a low release and stopping dead. */
  releaseAngle: -1.25,
};

export const PALETTE = {
  skyTop: '#2a1a3a',
  skyMid: '#7a3a52',
  skyLow: '#ff8c42',
  sun: '#ffb347',
  cloud: '#8a6a8a',
  cliff: '#4a3226',
  cliffTop: '#6b4a2f',
  cliffEdge: '#7d5a38',
  river: '#1b7a6e',
  riverLight: '#2a9d8f',
  wood: '#b07a3f',
  woodDark: '#8a5a2b',
  woodLight: '#d9a05b',
  rebuiltWood: '#e0b25e',
  rope: '#d8c49a',
  iron: '#5a5f6a',
  cart: '#c94f32',
  cartDark: '#8f2f1d',
  crate: '#a5713a',
  // Stress colours: red/orange are reserved for stress alone (DeepSeek fix).
  stressLow: '#4caf50',
  stressMid: '#ffc107',
  stressHigh: '#e53935',
  stressGlow: '#ff6b4a',
  // HUD chrome is monochrome / dim on purpose, so stress red keeps its meaning.
  panel: 'rgba(22, 18, 30, 0.82)',
  panelEdge: 'rgba(245, 234, 214, 0.28)',
  text: '#f5ead6',
  muted: '#b8a894',
  dim: '#8a7f70',
  accent: '#7fb5a8',
  rain: 'rgba(200, 220, 235, 0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'monsoon-span.best';
