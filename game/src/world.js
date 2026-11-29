// Game state: modes, levels, scoring, repair and the scripted bridge the
// screenshots stage. The world owns the engine and every part in it; the
// renderer and HUD only read this state, they never change it.

import { BREAK, CART, COST, CROSSINGS, GORGE, SCORE, STAGED_CROSSING, STEP, WRECKING_BALL } from './config.js';
import {
  applyWindGust, breakImpactedBeams, breakOverstressedParts, buildStaticScenery,
  countLiveBodies, createPhysicsWorld, driveCart, ensureJointAt, makeBeamPart,
  makeCartAssembly, makeDeckPlank, makeRopePart, makeWreckingBall, stepPhysicsWorld,
} from './physics.js';

export const MODE_TITLE = 'title';
export const MODE_BUILD = 'build';
export const MODE_TEST = 'test';
export const MODE_BREAK = 'break';
export const MODE_DELIVERED = 'delivered';
export const MODE_COLLAPSED = 'collapsed';
export const MODE_PAUSED = 'paused';

export const DARA_LINES = {
  build: 'Balok itu bernyanyi — tambah brace, Nak!',
  test: 'Hati-hati… dengarkan kayunya.',
  ropeSnapped: 'Tali putus! Rebuild, cepat!',
  beamBroken: 'Retak! Jangan panik, perbaiki!',
  delivered: 'Sempurna! Peti sampai, Nak!',
  collapsed: 'Aduh… bangun lagi, lebih kuat!',
  gust: 'Angin naik! Pegangan!',
};

/** Points for one finished crossing, from the real system: base + stars + time. */
export function crossingPoints(stars, secondsLeft, combo) {
  const points = SCORE.crossingBase + SCORE.perStar * stars + Math.max(0, Math.round(secondsLeft)) * SCORE.perSecondLeft;
  return combo ? points * SCORE.comboMultiplier : points;
}

/** Stars for a crossing: intact cart, enough wood left, fast enough. */
export function starsForCrossing(brokenCount, woodLeft, budget, secondsLeft) {
  if (brokenCount === 0 && woodLeft >= budget * 0.2 && secondsLeft > 20) return 3;
  if (brokenCount === 0) return 2;
  return 1;
}

/** The deterministic Warren-truss bridge the screenshots stage: the deck
 *  is the cart's road on top, the truss hangs below it. */
const TRUSS_DECK = [250, 410, 570, 730, 890, 1030];
const TRUSS_LOW = [330, 430, 490, 650, 810, 850, 950];
const DECK_Y = 560;
const LOW_Y = 620;

export function createWorldState(random) {
  return {
    random,
    engine: null,
    joints: [],
    parts: [],
    cart: null,
    ball: null,
    mode: MODE_TITLE,
    levelIndex: STAGED_CROSSING,
    wood: 0,
    woodSpent: 0,
    history: [],
    score: 0,
    best: 0,
    brokenCount: 0,
    splinters: 0,
    tick: 0,
    timeLeft: 0,
    gust: 0,
    gustTimer: 0,
    shake: 0,
    headline: null,
    headlineTick: 0,
    subline: null,
    dara: DARA_LINES.build,
    events: [],
    cartDelivered: false,
    cartFell: false,
    lastRepairCost: 0,
    repairNote: null,
    testStartedTick: 0,
  };
}

/** Fresh engine + scenery for a level; the bridge itself starts empty. */
export function loadCrossing(state, levelIndex) {
  const crossing = CROSSINGS[levelIndex];
  state.engine = createPhysicsWorld(state.random);
  state.joints = [];
  state.parts = [];
  state.cart = null;
  state.ball = null;
  state.levelIndex = levelIndex;
  state.wood = crossing.budget;
  state.woodSpent = 0;
  state.brokenCount = 0;
  state.splinters = 0;
  state.tick = 0;
  state.timeLeft = crossing.stormSeconds;
  state.gust = 0;
  state.gustTimer = 0;
  state.shake = 0;
  state.headline = null;
  state.subline = null;
  state.dara = DARA_LINES.build;
  state.events = [];
  state.cartDelivered = false;
  state.cartFell = false;
  state.lastRepairCost = 0;
  state.repairNote = null;
  state.mode = MODE_BUILD;
  buildStaticScenery(state.engine);
  // Anchor joints on the cliff edges and the post tops, so bridge ends and
  // the bottom chord pin to the rock.
  ensureJointAt(state.engine, state.joints, GORGE.leftEdge, DECK_Y, true);
  ensureJointAt(state.engine, state.joints, GORGE.rightEdge, DECK_Y, true);
  for (const x of GORGE.postX) ensureJointAt(state.engine, state.joints, x, GORGE.postTopY, true);
  // The cart waits on the left cliff, crates loaded. Its wheels rest
  // exactly on the cliff top (550): a lower spawn intersects the rock and
  // the overlap launches the cart end over end.
  state.cart = makeCartAssembly(state.engine, GORGE.leftEdge - 110, DECK_Y - 53, crossing.crates);
  state.ball = makeWreckingBall(state.engine);
  return crossing;
}

/**
 * The scripted truss: deck planks, Warren diagonals hanging below the deck,
 * a bottom chord resting on the posts, and two suspension ropes from the
 * cliff-top towers. `weakRope` rigs the left rope to snap on the ball's
 * impact (the cover staging). Returns the parts it placed.
 */
export function buildScriptedBridge(state, weakRope) {
  const placed = [];
  const joints = state.joints;
  const engine = state.engine;
  for (const x of TRUSS_DECK) ensureJointAt(engine, joints, x, DECK_Y, x === 250 || x === 1030);
  for (const x of TRUSS_LOW) ensureJointAt(engine, joints, x, LOW_Y, x === 430 || x === 850);
  // Deck planks along the deck line — the cart's road. Each plank overhangs
  // its pins toward the middle, so the wheel rolls on one continuous
  // surface; the cliff ends stay flush (an overhang there would dig into
  // the rock and tilt the plank).
  for (let i = 0; i < TRUSS_DECK.length - 1; i += 1) {
    placed.push(makeDeckPlank(engine, joints, { x: TRUSS_DECK[i], y: DECK_Y }, { x: TRUSS_DECK[i + 1], y: DECK_Y }, false, i === 0 ? 0 : 14, i === TRUSS_DECK.length - 2 ? 0 : 14));
  }
  // Warren diagonals, deck node down to low node and back up.
  const diagonalPairs = [
    [250, 330], [330, 410], [410, 430], [490, 570], [570, 650],
    [650, 730], [730, 810], [810, 890], [890, 950], [950, 1030],
  ];
  for (const [a, b] of diagonalPairs) {
    const aY = TRUSS_DECK.includes(a) ? DECK_Y : LOW_Y;
    const bY = TRUSS_DECK.includes(b) ? DECK_Y : LOW_Y;
    placed.push(makeBeamPart(engine, joints, { x: a, y: aY }, { x: b, y: bY }, 'beam'));
  }
  // Bottom chord, resting on the posts.
  for (let i = 0; i < TRUSS_LOW.length - 1; i += 1) {
    placed.push(makeBeamPart(engine, joints, { x: TRUSS_LOW[i], y: LOW_Y }, { x: TRUSS_LOW[i + 1], y: LOW_Y }, 'beam'));
  }
  // Four suspension ropes, two per tower: each mid-deck node hangs from a
  // tower, so the deck stays flat under the cart instead of sagging into a
  // valley that wedges the front wheel.
  placed.push(makeRopePart(engine, joints, { x: GORGE.towerLeft.x, y: GORGE.towerLeft.y }, { x: 410, y: DECK_Y }, weakRope));
  placed.push(makeRopePart(engine, joints, { x: GORGE.towerLeft.x, y: GORGE.towerLeft.y }, { x: 570, y: DECK_Y }, false));
  placed.push(makeRopePart(engine, joints, { x: GORGE.towerRight.x, y: GORGE.towerRight.y }, { x: 730, y: DECK_Y }, false));
  placed.push(makeRopePart(engine, joints, { x: GORGE.towerRight.x, y: GORGE.towerRight.y }, { x: 890, y: DECK_Y }, false));
  state.parts.push(...placed);
  state.woodSpent = placed.reduce((sum, part) => sum + (part.kind === 'plank' ? COST.plank : part.kind === 'rope' ? COST.rope : COST.beam), 0);
  state.wood = CROSSINGS[state.levelIndex].budget - state.woodSpent;
  return placed;
}

/** The cart rolls: switch to test mode and drive. */
export function startTestDrive(state) {
  if (state.mode !== MODE_BUILD && state.mode !== MODE_TEST) return;
  state.mode = MODE_TEST;
  state.testStartedTick = state.tick;
  state.dara = DARA_LINES.test;
  pushEvent(state, 'test', 'TEST DRIVE');
}

/** Release the wrecking ball: the single break effect. The ball drops
 *  from its parked short rope to full length at the release angle, then
 *  swings down onto the deck. */
export function triggerBreakTest(state) {
  if (state.mode !== MODE_TEST && state.mode !== MODE_BUILD) return;
  state.mode = MODE_BREAK;
  state.ball.released = true;
  const { Body, Sleeping } = window.Matter;
  const release = {
    x: state.ball.mount.x + WRECKING_BALL.ropeLength * Math.sin(WRECKING_BALL.releaseAngle),
    y: state.ball.mount.y + WRECKING_BALL.ropeLength * Math.cos(WRECKING_BALL.releaseAngle),
  };
  state.ball.rope.length = WRECKING_BALL.ropeLength;
  Body.setPosition(state.ball.ball, release);
  Body.setVelocity(state.ball.ball, { x: 0, y: 0 });
  Body.setAngularVelocity(state.ball.ball, 0);
  Sleeping.set(state.ball.ball, false);
  // The cart stops dead: the test is about the bridge, not momentum, and
  // the ball must land on the deck under the cart, not behind it.
  for (const body of [state.cart.chassis, ...state.cart.wheels, ...state.cart.crates]) {
    Body.setVelocity(body, { x: 0, y: 0 });
    Body.setAngularVelocity(body, 0);
  }
  state.shake = 6;
  pushEvent(state, 'break', 'BREAK TEST');
}

/** Back to build mode after a test: broken parts stay broken until repaired.
 *  The cart and the ball go back to their start spots, so the player can
 *  repair and retest from a clean state. */
export function backToBuild(state) {
  if (state.mode !== MODE_TEST && state.mode !== MODE_BREAK && state.mode !== MODE_COLLAPSED && state.mode !== MODE_DELIVERED) return;
  const { Body, Sleeping } = window.Matter;
  const startX = GORGE.leftEdge - 110;
  const startY = GORGE.deckY - 53;
  const cart = state.cart;
  Body.setPosition(cart.chassis, { x: startX, y: startY });
  Body.setAngle(cart.chassis, 0);
  Body.setVelocity(cart.chassis, { x: 0, y: 0 });
  Body.setAngularVelocity(cart.chassis, 0);
  for (let i = 0; i < cart.wheels.length; i += 1) {
    const side = i === 0 ? -1 : 1;
    Body.setPosition(cart.wheels[i], { x: startX + side * CART.wheelOffsetX, y: startY + CART.chassisHeight / 2 + CART.wheelRadius + 1 });
    Body.setAngle(cart.wheels[i], 0);
    Body.setVelocity(cart.wheels[i], { x: 0, y: 0 });
    Body.setAngularVelocity(cart.wheels[i], 0);
  }
  for (let i = 0; i < cart.crates.length; i += 1) {
    Body.setPosition(cart.crates[i], { x: startX - (cart.crates.length - 1) * (CART.crateSize / 2) + i * CART.crateSize, y: startY - CART.chassisHeight / 2 - CART.crateSize / 2 });
    Body.setAngle(cart.crates[i], 0);
    Body.setVelocity(cart.crates[i], { x: 0, y: 0 });
    Body.setAngularVelocity(cart.crates[i], 0);
  }
  Sleeping.set(cart.chassis, false);
  state.ball.rope.length = WRECKING_BALL.parkRopeLength;
  Body.setPosition(state.ball.ball, { x: state.ball.mount.x, y: state.ball.mount.y + WRECKING_BALL.parkRopeLength });
  Body.setVelocity(state.ball.ball, { x: 0, y: 0 });
  Body.setAngularVelocity(state.ball.ball, 0);
  state.ball.released = false;
  state.cartDelivered = false;
  state.cartFell = false;
  state.headline = null;
  state.subline = null;
  state.mode = MODE_BUILD;
  state.dara = DARA_LINES.build;
}

/** Reset the level: fresh engine, empty gorge, full budget. */
export function resetCrossing(state) {
  const history = state.history;
  const score = state.score;
  const best = state.best;
  loadCrossing(state, state.levelIndex);
  state.history = history;
  state.score = score;
  state.best = best;
}

/** Undo the last placed part (refund in full while building). */
export function undoLastPart(state) {
  const part = state.parts[state.parts.length - 1];
  if (!part || state.mode !== MODE_BUILD) return null;
  const { Composite } = window.Matter;
  for (const c of part.constraints) Composite.remove(state.engine.world, c);
  for (const b of part.bodies) Composite.remove(state.engine.world, b);
  state.parts.pop();
  const cost = part.kind === 'plank' ? COST.plank : part.kind === 'rope' ? COST.rope : part.kind === 'brace' ? COST.brace : COST.beam;
  state.wood += cost;
  state.woodSpent -= cost;
  return part;
}

/**
 * Repair: mark a replacement beam as rebuilt (drawn in a different wood
 * tone) and show what it cost. The wood itself is already charged by the
 * placement that called this — this only records the visible consequence,
 * so repair reads as a loop with a cost, not a reset (DeepSeek fix #5).
 */
export function recordRepair(state, cost) {
  state.lastRepairCost = cost;
  state.repairNote = `REBUILT −${cost} WOOD`;
}

function pushEvent(state, type, text) {
  state.events.push({ type, text, tick: state.tick });
  if (state.events.length > 8) state.events.shift();
}

function showHeadline(state, text, subline) {
  state.headline = text;
  state.subline = subline || null;
  state.headlineTick = state.tick;
}

/** One fixed step of the whole game: physics, wind, breaks, delivery. */
export function stepWorld(state) {
  const crossing = CROSSINGS[state.levelIndex];
  state.tick += 1;
  // Wind gusts follow a seeded schedule: calm, then a gust, then calm.
  state.gustTimer -= 1;
  if (state.gustTimer <= 0) {
    state.gustTimer = 120 + Math.floor(state.random() * 120);
    state.gust = 0.4 + state.random() * 0.6;
    if (state.gust > 0.85 && state.mode === MODE_TEST) {
      state.dara = DARA_LINES.gust;
      showHeadline(state, `GUST ${crossing.wind} m/s!`, null);
    }
  }
  const windForce = crossing.wind * state.gust;
  if (state.mode === MODE_TEST || state.mode === MODE_BREAK || state.mode === MODE_DELIVERED) {
    applyWindGust(state.engine, windForce, state.gust);
  }
  // Drive the cart while testing; the ball swings once released.
  if (state.mode === MODE_TEST) driveCart(state.cart, true);
  if (state.mode === MODE_BREAK) driveCart(state.cart, false);
  stepPhysicsWorld(state.engine, STEP);
  // Breaks: overstress first, then the ball's impacts.
  const broken = breakOverstressedParts(state.engine, state.parts);
  if (state.ball && state.ball.released) broken.push(...breakImpactedBeams(state.engine, state.parts, state.ball.ball));
  for (const part of broken) {
    state.brokenCount += 1;
    state.splinters += part.kind === 'rope' ? 0 : 1;
    state.shake = Math.max(state.shake, 5);
    if (part.kind === 'rope') {
      state.dara = DARA_LINES.ropeSnapped;
      showHeadline(state, 'ROPE SNAPPED!', 'REBUILD IT — WOOD IS WAITING');
      pushEvent(state, 'rope', 'ROPE SNAPPED');
    } else {
      state.dara = DARA_LINES.beamBroken;
      pushEvent(state, 'beam', `${part.kind.toUpperCase()} BROKE`);
    }
  }
  // Cart progress: delivered when its centre passes the right cliff edge.
  if (!state.cartDelivered && state.cart && state.cart.chassis.position.x > GORGE.rightEdge + 40) {
    state.cartDelivered = true;
    const stars = starsForCrossing(state.brokenCount, state.wood, crossing.budget, state.timeLeft);
    const combo = state.history.length > 0 && state.history[state.history.length - 1].stars === 3;
    const points = crossingPoints(stars, state.timeLeft, combo);
    state.history.push({ stars, points });
    state.score += points;
    if (state.score > state.best) state.best = state.score;
    state.mode = MODE_DELIVERED;
    state.dara = DARA_LINES.delivered;
    showHeadline(state, `CROSSING ${state.levelIndex + 1}/7 COMPLETE ${'★'.repeat(stars)}`, `+${points.toLocaleString('en-US')} PTS${combo ? ' • COMBO x2' : ''}`);
    pushEvent(state, 'delivered', `+${points} PTS`);
  }
  // Cart in the river: collapse.
  if (!state.cartFell && state.cart && state.cart.chassis.position.y > GORGE.riverTop - 10) {
    state.cartFell = true;
    if (state.mode !== MODE_DELIVERED) {
      state.mode = MODE_COLLAPSED;
      state.dara = DARA_LINES.collapsed;
      state.score = Math.max(0, state.score - SCORE.collapsePenalty);
      showHeadline(state, `COLLAPSE! ${state.brokenCount} BEAMS`, `−${SCORE.collapsePenalty} PTS • REBUILD AND TRY AGAIN`);
      pushEvent(state, 'collapse', 'CART IN THE RIVER');
    }
  }
  // Storm clock only runs while testing.
  if (state.mode === MODE_TEST || state.mode === MODE_BREAK) {
    state.timeLeft = Math.max(0, state.timeLeft - STEP);
  }
  if (state.shake > 0) state.shake *= 0.92;
  // Headline fades after ~3.5 seconds.
  if (state.headline && state.tick - state.headlineTick > 210) {
    state.headline = null;
    state.subline = null;
  }
}

/** Live body count guard (the ~120 cap). */
export function liveBodyCount(state) {
  return countLiveBodies(state.engine);
}
