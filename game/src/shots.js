// The screenshot scenes behind ?shot=cover|build|collapse|delivery. Each
// one plays the real rules forward from a fresh world for a fixed number of
// steps, steered by the same build / test / break mechanics a player uses,
// so the frame is what a short game really looks like and the same seed
// always gives the same frame. The world is frozen after staging; main.js
// then paints it twice and sets window.__shotReady.
//
// Scoring in the shots is honest: the staged crossing is the third of the
// run, and the score shown is the sum of the first two crossings' real
// points (3 stars each, second one on a combo).

import { COST, CROSSINGS, GORGE, STEP } from './config.js';
import { MODE_BUILD, MODE_TEST, buildScriptedBridge, crossingPoints, loadCrossing, startTestDrive, stepWorld, triggerBreakTest } from './world.js';
import { TOOL_BEAM } from './build.js';
import { spawnConfetti, spawnDust, spawnSplash, spawnSplinters } from './particles.js';

/** The two crossings before the staged one, scored by the real system. */
function stagedHistory() {
  return [
    { stars: 3, points: crossingPoints(3, 42, false) },
    { stars: 3, points: crossingPoints(3, 35, true) },
  ];
}

function seedHistory(state) {
  state.history = stagedHistory();
  state.score = state.history.reduce((sum, entry) => sum + entry.points, 0);
  state.best = state.score;
}

/** Spawn particles for parts that broke on this step (deterministic). */
function drainBreakParticles(state, particles) {
  for (const part of state.parts) {
    if (part.broken && !part.particlesSpawned) {
      part.particlesSpawned = true;
      const body = part.bodies[0];
      if (body) {
        if (part.kind === 'rope') spawnDust(particles, body.position.x, body.position.y, 6);
        else spawnSplinters(particles, body.position.x, body.position.y, 8);
      }
    }
  }
  if (state.cartFell && !state.splashSpawned) {
    state.splashSpawned = true;
    spawnSplash(particles, state.cart.chassis.position.x, GORGE.riverTop, 26);
  }
}

function stepStaged(state, particles, count) {
  for (let i = 0; i < count; i += 1) {
    stepWorld(state);
    drainBreakParticles(state, particles);
  }
}

/** Run until `condition` holds, then `extra` more steps; always bounded. */
function stepUntil(state, particles, condition, extra, cap) {
  let steps = 0;
  while (!condition(state) && steps < cap) {
    stepWorld(state);
    drainBreakParticles(state, particles);
    steps += 1;
  }
  stepStaged(state, particles, extra);
}

/**
 * Stage the cover: the early-collapse moment (Sol fix #1). The cart is
 * mid-crossing when the wrecking ball strikes the weak rope; the deck
 * cracks, one beam hangs loose, the cart's front wheels lift — and the
 * rest of the truss still reads as a bridge the player built.
 */
function stageCover(state, particles, build) {
  loadCrossing(state, 2);
  seedHistory(state);
  buildScriptedBridge(state, true);
  startTestDrive(state);
  // The cart rolls out; the ball is released once it reaches the impact
  // zone, so the ball lands on the deck right under it.
  stepUntil(state, particles, (s) => s.cart.chassis.position.x > 440, 0, 400);
  triggerBreakTest(state);
  // Freeze in the early collapse: the ball has shattered the deck, the
  // cart is tipping into the gap, debris is in the air, and the right half
  // of the truss still reads as a bridge. (The weak rope is rigged to snap
  // but the deck gives way first, so the freeze keys on the beam break,
  // not the rope — the subline says what actually happened.)
  stepUntil(state, particles, (s) => s.events.some((e) => e.type === 'beam'), 30, 400);
  state.headline = 'SPAN GIVES WAY!';
  state.subline = 'DECK SHATTERED • GUST 12 m/s • REBUILD IT';
  state.headlineTick = state.tick;
  state.dara = 'Retak! Jangan panik, perbaiki!';
  return { screen: MODE_TEST };
}

/** Stage the build shot: half a bridge, a ghost beam on the drag, tools out. */
function stageBuild(state, particles, build) {
  loadCrossing(state, 2);
  seedHistory(state);
  // Only the left half of the truss, so the ghost beam has somewhere to go.
  const placed = buildScriptedBridge(state, false);
  const { Composite } = window.Matter;
  for (const part of placed) {
    const midX = (part.from.x + part.to.x) / 2;
    if (midX >= 640) {
      for (const c of part.constraints) Composite.remove(state.engine.world, c);
      for (const b of part.bodies) Composite.remove(state.engine.world, b);
      state.parts.splice(state.parts.indexOf(part), 1);
    }
  }
  // The wood shown is the budget minus what the half bridge actually cost.
  state.woodSpent = state.parts.reduce((sum, part) => sum + (part.kind === 'plank' ? COST.plank : part.kind === 'rope' ? COST.rope : COST.beam), 0);
  state.wood = CROSSINGS[2].budget - state.woodSpent;
  state.mode = MODE_BUILD;
  build.tool = TOOL_BEAM;
  build.dragging = true;
  build.ghostFrom = { x: 570, y: 560, snapped: true };
  build.ghostTo = { x: 650, y: 620, snapped: true };
  build.ghostValid = true;
  build.ghostCost = 60;
  stepStaged(state, particles, 30);
  return { screen: MODE_BUILD };
}

/** Stage the collapse shot: the full failure, cart in the river. */
function stageCollapse(state, particles, build) {
  loadCrossing(state, 2);
  seedHistory(state);
  buildScriptedBridge(state, true);
  startTestDrive(state);
  stepUntil(state, particles, (s) => s.cart.chassis.position.x > 440, 0, 400);
  triggerBreakTest(state);
  stepUntil(state, particles, (s) => s.cartFell, 30, 900);
  state.headlineTick = state.tick;
  return { screen: MODE_TEST };
}

/** Stage the delivery shot: a strong bridge, the cart home, confetti. */
function stageDelivery(state, particles, build) {
  loadCrossing(state, 2);
  seedHistory(state);
  buildScriptedBridge(state, false);
  startTestDrive(state);
  stepUntil(state, particles, (s) => s.cartDelivered, 40, 1200);
  if (state.cartDelivered) {
    spawnConfetti(particles, state.cart.chassis.position.x, state.cart.chassis.position.y - 60, 60);
  }
  state.headlineTick = state.tick;
  return { screen: MODE_TEST };
}

/**
 * Set `state` to the named scene (cover, build, collapse or delivery; any
 * other name is cover) and return the screen to draw over it.
 */
export function stageShot(name, state, particles, build) {
  if (name === 'build') return stageBuild(state, particles, build);
  if (name === 'collapse') return stageCollapse(state, particles, build);
  if (name === 'delivery') return stageDelivery(state, particles, build);
  return stageCover(state, particles, build);
}
