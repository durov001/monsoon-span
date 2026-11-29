// Build tools: the toolbar's materials, ghost placement with snap, costs
// and erase. A part is placed by click-drag between two points; the ghost
// snaps to the grid and to anchor points, and the wheel rotates the aim in
// 45-degree steps. Every placement goes through the same checks the scripted
// bridge uses, so a staged bridge is a bridge a player could have built.

import { COST, GORGE, GRID, MAX_SPAN, ROPE_MAX_SPAN, SNAP_RADIUS } from './config.js';
import { ensureJointAt, makeBeamPart, makeDeckPlank, makeRopePart } from './physics.js';
import { recordRepair } from './world.js';

export const TOOL_BEAM = 'beam';
export const TOOL_PLANK = 'plank';
export const TOOL_ROPE = 'rope';
export const TOOL_BRACE = 'brace';
export const TOOL_ERASER = 'eraser';

export const TOOLS = [
  { id: TOOL_BEAM, key: '1', label: 'BEAM', cost: COST.beam, hint: 'stiff timber' },
  { id: TOOL_PLANK, key: '2', label: 'PLANK', cost: COST.plank, hint: 'deck floor' },
  { id: TOOL_ROPE, key: '3', label: 'ROPE', cost: COST.rope, hint: 'pull only' },
  { id: TOOL_BRACE, key: '4', label: 'BRACE', cost: COST.brace, hint: 'diagonal' },
  { id: TOOL_ERASER, key: '5', label: 'ERASER', cost: 0, hint: 'refund 50%' },
];

export function toolById(id) {
  return TOOLS.find((tool) => tool.id === id) || TOOLS[0];
}

export function toolCost(id) {
  const tool = toolById(id);
  return tool.cost;
}

export function createBuildState() {
  return {
    tool: TOOL_BEAM,
    dragging: false,
    ghostFrom: null,
    ghostTo: null,
    ghostAngle: 0,
    ghostValid: false,
    ghostCost: 0,
  };
}

/** Snap a point to the grid, preferring anchor points when one is near. */
export function snapPoint(x, y) {
  for (const anchor of GORGE.anchors) {
    if (Math.hypot(anchor.x - x, anchor.y - y) < SNAP_RADIUS) return { x: anchor.x, y: anchor.y, snapped: true };
  }
  return { x: Math.round(x / GRID) * GRID, y: Math.round(y / GRID) * GRID, snapped: false };
}

function partLength(from, to) {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

function placementError(state, build, from, to) {
  const length = partLength(from, to);
  if (length < 24) return 'too short';
  if (length > (build.tool === TOOL_ROPE ? ROPE_MAX_SPAN : MAX_SPAN)) return 'too long';
  if (build.tool === TOOL_ROPE && to.y > from.y + 10) return 'ropes pull up';
  if (state.wood < toolCost(build.tool)) return 'not enough wood';
  return null;
}

export function beginDrag(build, x, y) {
  build.dragging = true;
  build.ghostFrom = snapPoint(x, y);
  build.ghostTo = { ...build.ghostFrom };
  build.ghostAngle = 0;
  build.ghostValid = false;
}

export function updateDrag(state, build, x, y) {
  if (!build.dragging || !build.ghostFrom) return;
  let to = snapPoint(x, y);
  if (build.ghostAngle !== 0) {
    // Wheel rotation: hold the ghost at a fixed 45-degree aim from its start.
    const length = Math.max(24, partLength(build.ghostFrom, to));
    to = {
      x: Math.round(build.ghostFrom.x + Math.cos(build.ghostAngle) * length),
      y: Math.round(build.ghostFrom.y + Math.sin(build.ghostAngle) * length),
      snapped: false,
    };
  }
  build.ghostTo = to;
  const error = placementError(state, build, build.ghostFrom, build.ghostTo);
  build.ghostValid = error === null;
  build.ghostCost = toolCost(build.tool);
}

/** Rotate the drag ghost by one 45-degree step (mouse wheel). */
export function rotateGhost(build, direction) {
  if (!build.dragging || !build.ghostFrom) return;
  build.ghostAngle += direction * (Math.PI / 4);
}

/** Finish the drag: place the part if the ghost is valid. */
export function endDrag(state, build) {
  build.dragging = false;
  if (!build.ghostFrom || !build.ghostTo || !build.ghostValid) {
    build.ghostFrom = null;
    build.ghostTo = null;
    return null;
  }
  const part = placePart(state, build.tool, build.ghostFrom, build.ghostTo, state.brokenCount > 0);
  build.ghostFrom = null;
  build.ghostTo = null;
  return part;
}

/** Place one part through the real rules: joints, cost, budget. */
export function placePart(state, tool, from, to, rebuilt) {
  const engine = state.engine;
  const joints = state.joints;
  const cost = toolCost(tool);
  if (state.wood < cost) return null;
  ensureJointAt(engine, joints, from.x, from.y, GORGE.anchors.some((a) => a.x === from.x && a.y === from.y));
  ensureJointAt(engine, joints, to.x, to.y, GORGE.anchors.some((a) => a.x === to.x && a.y === to.y));
  let part = null;
  if (tool === TOOL_BEAM) part = makeBeamPart(engine, joints, from, to, 'beam', rebuilt);
  else if (tool === TOOL_BRACE) part = makeBeamPart(engine, joints, from, to, 'brace', rebuilt);
  else if (tool === TOOL_PLANK) part = makeDeckPlank(engine, joints, from, to, rebuilt);
  else if (tool === TOOL_ROPE) part = makeRopePart(engine, joints, from, to, false);
  if (!part) return null;
  state.parts.push(part);
  state.wood -= cost;
  state.woodSpent += cost;
  if (rebuilt) recordRepair(state, cost);
  return part;
}

/** Erase the part whose body is nearest a point; refund half its cost. */
export function eraseAt(state, x, y) {
  const { Composite } = window.Matter;
  let best = null;
  let bestDistance = 40;
  for (const part of state.parts) {
    for (const body of part.bodies) {
      const d = Math.hypot(body.position.x - x, body.position.y - y);
      if (d < bestDistance) {
        best = part;
        bestDistance = d;
      }
    }
  }
  if (!best) return null;
  for (const c of best.constraints) Composite.remove(state.engine.world, c);
  for (const b of best.bodies) Composite.remove(state.engine.world, b);
  state.parts.splice(state.parts.indexOf(best), 1);
  const cost = toolCost(best.kind === 'plank' ? TOOL_PLANK : best.kind === 'rope' ? TOOL_ROPE : best.kind === 'brace' ? TOOL_BRACE : TOOL_BEAM);
  const refund = Math.floor(cost * COST.refund);
  state.wood += refund;
  state.woodSpent -= refund;
  return best;
}
