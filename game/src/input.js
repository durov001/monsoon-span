// Keyboard and pointer input. Held keys are read every frame; one-shot
// presses (test, break, reset, pause, mute, help) are queued as bit flags
// and taken once by the loop, so a press between two frames is never lost
// and never counted twice. Pointer positions are mapped to the game's
// 1280x800 logical area, whatever the window size is.

import { TOOL_BRACE, TOOL_BEAM, TOOL_ERASER, TOOL_PLANK, TOOL_ROPE, TOOLS } from './build.js';

export const ACTION_TEST = 1;
export const ACTION_BREAK = 2;
export const ACTION_RESET = 4;
export const ACTION_PAUSE = 8;
export const ACTION_MUTE = 16;
export const ACTION_HELP = 32;
export const ACTION_CONFIRM = 64;

const TOOL_KEYS = { Digit1: TOOL_BEAM, Digit2: TOOL_PLANK, Digit3: TOOL_ROPE, Digit4: TOOL_BRACE, Digit5: TOOL_ERASER };

function toLogical(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * 1280,
    y: ((clientY - rect.top) / rect.height) * 800,
  };
}

/** Toolbar hit zones, in logical pixels (kept in sync with hud.js). */
function toolbarHit(x, y) {
  if (y < 736 || y > 788) return null;
  let slotX = 16;
  for (const tool of TOOLS) {
    if (x >= slotX && x < slotX + 104) return { type: 'tool', tool: tool.id };
    slotX += 112;
  }
  if (x >= 576 && x < 706) return { type: 'test' };
  if (x >= 714 && x < 844) return { type: 'break' };
  return null;
}

export function createPointerInput(canvas, hooks) {
  let actions = 0;
  let dragging = false;

  function queue(flag) {
    actions |= flag;
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (TOOL_KEYS[event.code]) {
      hooks.onTool(TOOL_KEYS[event.code]);
      event.preventDefault();
    } else if (event.code === 'Space' || event.code === 'Enter') {
      queue(ACTION_CONFIRM | ACTION_TEST);
      event.preventDefault();
    } else if (event.code === 'KeyB') {
      queue(ACTION_BREAK);
      event.preventDefault();
    } else if (event.code === 'KeyR') {
      queue(ACTION_RESET);
      event.preventDefault();
    } else if (event.code === 'Escape' || event.code === 'KeyP') {
      queue(ACTION_PAUSE);
      event.preventDefault();
    } else if (event.code === 'KeyM') {
      queue(ACTION_MUTE);
      event.preventDefault();
    } else if (event.code === 'KeyH') {
      queue(ACTION_HELP);
      event.preventDefault();
    }
  });

  canvas.addEventListener('pointerdown', (event) => {
    const point = toLogical(canvas, event.clientX, event.clientY);
    if (event.button === 2) {
      hooks.onErase(point.x, point.y);
      return;
    }
    if (event.button !== 0) return;
    const hit = toolbarHit(point.x, point.y);
    if (hit) {
      if (hit.type === 'tool') hooks.onTool(hit.tool);
      else if (hit.type === 'test') queue(ACTION_TEST);
      else if (hit.type === 'break') queue(ACTION_BREAK);
      return;
    }
    dragging = true;
    hooks.onDragStart(point.x, point.y);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const point = toLogical(canvas, event.clientX, event.clientY);
    hooks.onDragMove(point.x, point.y);
  });

  window.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    hooks.onDragEnd();
  });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    hooks.onWheel(event.deltaY > 0 ? 1 : -1);
  }, { passive: false });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

/** Let the player grab and shove parts with the mouse while testing. */
export function attachMouseDrag(canvas, engine) {
  const { Mouse, MouseConstraint } = window.Matter;
  const mouse = Mouse.create(canvas);
  mouse.pixelRatio = 1;
  const drag = MouseConstraint.create({
    engine,
    mouse,
    constraint: { stiffness: 0.1, angularStiffness: 0 },
  });
  window.Matter.Composite.add(engine.world, drag);
  return drag;
}
