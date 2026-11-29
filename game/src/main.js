// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between title, build, test,
// break, delivered, collapsed and paused.
//
// ?seed=N fixes every random stream. ?shot=cover|build|collapse|delivery
// (with &seed=N) stages that scene instead of running the loop, freezes it,
// paints it twice and sets window.__shotReady for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createSeededRandom, deriveSeed } from './random.js';
import { createWorldState, liveBodyCount, loadCrossing, resetCrossing, backToBuild, buildScriptedBridge, startTestDrive, stepWorld, triggerBreakTest, MODE_BUILD, MODE_PAUSED, MODE_TEST, MODE_TITLE } from './world.js';
import { beginDrag, createBuildState, endDrag, eraseAt, rotateGhost, updateDrag } from './build.js';
import { createParticleSystem, spawnSplash, stepParticles } from './particles.js';
import { createAudio, playClick, playCreak, playFanfare, playSnap, playSplash, playThud, toggleMute, unlockAudio } from './audio.js';
import { createWorldRenderer, drawWorld } from './render.js';
import { drawHud } from './hud.js';
import { ACTION_BREAK, ACTION_CONFIRM, ACTION_HELP, ACTION_MUTE, ACTION_PAUSE, ACTION_RESET, ACTION_TEST, attachMouseDrag, createPointerInput } from './input.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createSeededRandom(seed);
const state = createWorldState(random);
const particles = createParticleSystem(createSeededRandom(deriveSeed(random)));
const build = createBuildState();
const audio = createAudio();
const renderer = createWorldRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  stageShot(name, state, particles, build);
  state.bodyCount = liveBodyCount(state);
  if (params.get('debug')) {
    const debug = document.getElementById('debug');
    const worst = state.parts.reduce((m, p) => Math.max(m, p.stress || 0), 0);
    const beam0 = state.parts[0] && state.parts[0].bodies[0];
    const joint0 = state.joints[0];
    debug.textContent = JSON.stringify({
      tick: state.tick,
      mode: state.mode,
      brokenCount: state.brokenCount,
      splinters: state.splinters,
      events: state.events.map((e) => e.type),
      headline: state.headline,
      cartX: Math.round(state.cart.chassis.position.x),
      cartY: Math.round(state.cart.chassis.position.y),
      cartAngle: state.cart.chassis.angle.toFixed(2),
      ballX: Math.round(state.ball.ball.position.x),
      ballY: Math.round(state.ball.ball.position.y),
      worstStress: worst.toFixed(2),
      parts: state.parts.length,
      bodies: state.bodyCount,
      score: state.score,
      wood: state.wood,
      beam0: beam0 ? [Math.round(beam0.position.x), Math.round(beam0.position.y), beam0.angle.toFixed(2)] : null,
      beam0constraints: state.parts[0] ? state.parts[0].constraints.length : 0,
      joint0: joint0 ? [Math.round(joint0.position.x), Math.round(joint0.position.y)] : null,
      joints: state.joints.length,
    });
  }
  let painted = 0;
  function paint() {
    drawWorld(renderer, state, particles, build);
    drawHud(renderer, state, build, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createPointerInput(canvas, {
    onTool: (tool) => {
      if (state.mode === MODE_BUILD) {
        build.tool = tool;
        playClick(audio);
      }
    },
    onDragStart: (x, y) => {
      unlockAudio(audio);
      if (state.mode === MODE_TITLE) {
        state.mode = MODE_BUILD;
        return;
      }
      if (state.mode === MODE_BUILD) beginDrag(build, x, y);
    },
    onDragMove: (x, y) => {
      if (state.mode === MODE_BUILD) updateDrag(state, build, x, y);
    },
    onDragEnd: () => {
      if (state.mode === MODE_BUILD) {
        const placed = endDrag(state, build);
        if (placed) playClick(audio);
      }
    },
    onErase: (x, y) => {
      if (state.mode === MODE_BUILD && eraseAt(state, x, y)) playClick(audio);
    },
    onWheel: (direction) => {
      if (state.mode === MODE_BUILD) rotateGhost(build, direction);
    },
  });
  attachMouseDrag(canvas, state.engine);

  let best = readBest();
  let showHelp = false;
  let accumulator = 0;
  let last = performance.now();
  let seenEvents = 0;
  let creakCooldown = 0;

  function announce(message) {
    status.textContent = message;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = toggleMute(audio);
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_HELP) {
      showHelp = !showHelp;
      return;
    }
    if (showHelp) {
      if (actions & (ACTION_CONFIRM | ACTION_PAUSE)) showHelp = false;
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (state.mode === MODE_PAUSED) {
        state.mode = MODE_BUILD;
        announce('Playing.');
      } else if (state.mode === MODE_BUILD || state.mode === MODE_TEST) {
        state.mode = MODE_PAUSED;
        announce('Paused.');
      }
      return;
    }
    if (state.mode === MODE_PAUSED) return;
    if (actions & ACTION_RESET) {
      resetCrossing(state);
      attachMouseDrag(canvas, state.engine);
      seenEvents = 0;
      announce('Crossing reset.');
    }
    if (actions & ACTION_TEST) {
      if (state.mode === MODE_TITLE) {
        state.mode = MODE_BUILD;
        announce('Build your bridge, then press Space to test it.');
      } else if (state.mode === MODE_BUILD) {
        startTestDrive(state);
        announce('Test drive! The cart is rolling.');
      } else if (state.mode === MODE_TEST || state.mode === MODE_BREAK || state.mode === MODE_COLLAPSED || state.mode === MODE_DELIVERED) {
        // Space again: stop the test and go back to fix the bridge. The
        // broken parts stay broken until repaired.
        backToBuild(state);
        announce('Back to build. Repair the broken parts, then test again.');
      }
    }
    if (actions & ACTION_BREAK) {
      if (state.mode === MODE_BUILD || state.mode === MODE_TEST) {
        triggerBreakTest(state);
        playThud(audio);
        announce('Break test! The wrecking ball swings.');
      }
    }
  }

  /** Sounds and splash particles for events the world just raised. */
  function drainEventFeedback() {
    while (seenEvents < state.events.length) {
      const event = state.events[seenEvents];
      seenEvents += 1;
      if (event.type === 'rope' || event.type === 'beam') playSnap(audio);
      else if (event.type === 'delivered') {
        playFanfare(audio);
        if (state.score > best) {
          best = state.score;
          saveBest(best);
          state.best = best;
        }
      } else if (event.type === 'collapse') {
        playSplash(audio);
        spawnSplash(particles, state.cart.chassis.position.x, 700, 20);
      }
    }
    // Timber creaks while the bridge is heavily loaded.
    creakCooldown -= 1;
    if (creakCooldown <= 0) {
      let worst = 0;
      for (const part of state.parts) worst = Math.max(worst, part.stress || 0);
      if (worst > 0.7 && (state.mode === MODE_TEST || state.mode === MODE_BUILD)) {
        playCreak(audio, worst);
        creakCooldown = 45;
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (!showHelp && state.mode !== MODE_PAUSED && state.mode !== MODE_TITLE) {
      while (accumulator >= STEP) {
        stepWorld(state);
        stepParticles(particles, state.gust);
        accumulator -= STEP;
      }
      drainEventFeedback();
    } else {
      accumulator = 0;
    }
    state.bodyCount = liveBodyCount(state);
    drawWorld(renderer, state, particles, build);
    drawHud(renderer, state, build, showHelp);
  }

  state.mode = MODE_TITLE;
  announce('Monsoon Span. Press Space or click to start.');
  requestAnimationFrame(frame);
}

loadCrossing(state, 2);
if (shot) runShot(shot);
else runGame();
