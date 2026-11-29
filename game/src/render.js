// World rendering only: sky, gorge, river, bridge, cart, ball and the build
// ghost. It never draws HUD chrome — that is hud.js's job. Stress colours
// are the only reds and oranges on screen; every stressed segment also gets
// a 2 px outline so it reads at thumbnail size.

import { CART, GORGE, PALETTE, VIEW, WRECKING_BALL } from './config.js';
import { drawDebris, drawRain } from './particles.js';

const { Vector } = window.Matter;

export function createWorldRenderer(canvas) {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

/** Blend the stress ramp: green (safe) -> yellow (loaded) -> red (failing). */
export function stressColour(stress) {
  if (stress <= 0.5) {
    const t = stress / 0.5;
    return mixColour(PALETTE.stressLow, PALETTE.stressMid, t);
  }
  const t = Math.min(1, (stress - 0.5) / 0.5);
  return mixColour(PALETTE.stressMid, PALETTE.stressHigh, t);
}

function mixColour(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const out = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${out[0]}, ${out[1]}, ${out[2]})`;
}

function worldPointOf(constraint, end) {
  const body = end === 'A' ? constraint.bodyA : constraint.bodyB;
  const point = end === 'A' ? constraint.pointA : constraint.pointB;
  if (!body) return { x: point.x, y: point.y };
  const rotated = Vector.rotate(point, body.angle);
  return { x: body.position.x + rotated.x, y: body.position.y + rotated.y };
}

function drawTimber(ctx, from, to, thickness, colour, dark) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  ctx.save();
  ctx.translate((from.x + to.x) / 2, (from.y + to.y) / 2);
  ctx.rotate(angle);
  ctx.fillStyle = colour;
  ctx.fillRect(-length / 2, -thickness / 2, length, thickness);
  // Wood grain: two darker lines along the beam.
  ctx.strokeStyle = dark;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-length / 2 + 4, -thickness / 4);
  ctx.lineTo(length / 2 - 4, -thickness / 4);
  ctx.moveTo(-length / 2 + 4, thickness / 4);
  ctx.lineTo(length / 2 - 4, thickness / 4);
  ctx.stroke();
  ctx.restore();
}

function drawSky(ctx, tick) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, PALETTE.skyTop);
  gradient.addColorStop(0.45, PALETTE.skyMid);
  gradient.addColorStop(0.75, PALETTE.skyLow);
  gradient.addColorStop(1, '#3a2a4a');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Low sun over the gorge.
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(640, 430, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 179, 71, 0.25)';
  ctx.beginPath();
  ctx.arc(640, 430, 78, 0, Math.PI * 2);
  ctx.fill();
  // Slow clouds, drifting on a fixed schedule (deterministic in shots).
  ctx.fillStyle = 'rgba(138, 106, 138, 0.5)';
  const clouds = [120, 420, 760, 1040];
  for (let i = 0; i < clouds.length; i += 1) {
    const x = ((clouds[i] + tick * 0.06) % 1500) - 120;
    const y = 90 + i * 46;
    ctx.beginPath();
    ctx.ellipse(x, y, 70, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 40, y + 6, 50, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCliffs(ctx, tick) {
  // Left cliff: rock face with strata, warehouse hut and Dara's post.
  ctx.fillStyle = PALETTE.cliff;
  ctx.beginPath();
  ctx.moveTo(0, VIEW.height);
  ctx.lineTo(0, GORGE.deckY);
  ctx.lineTo(180, GORGE.deckY + 14);
  ctx.lineTo(GORGE.leftEdge, GORGE.deckY);
  ctx.lineTo(GORGE.leftEdge, VIEW.height);
  ctx.closePath();
  ctx.fill();
  // Right cliff.
  ctx.beginPath();
  ctx.moveTo(VIEW.width, VIEW.height);
  ctx.lineTo(VIEW.width, GORGE.deckY);
  ctx.lineTo(1120, GORGE.deckY + 14);
  ctx.lineTo(GORGE.rightEdge, GORGE.deckY);
  ctx.lineTo(GORGE.rightEdge, VIEW.height);
  ctx.closePath();
  ctx.fill();
  // Cliff-top grass edges.
  ctx.fillStyle = PALETTE.cliffEdge;
  ctx.fillRect(0, GORGE.deckY - 4, GORGE.leftEdge, 8);
  ctx.fillRect(GORGE.rightEdge, GORGE.deckY - 4, VIEW.width - GORGE.rightEdge, 8);
  // Strata lines.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.lineWidth = 2;
  for (const y of [620, 670, 730]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(GORGE.leftEdge, y + 10);
    ctx.moveTo(GORGE.rightEdge, y + 10);
    ctx.lineTo(VIEW.width, y);
    ctx.stroke();
  }
  // Posts rising from the river to the bottom chord.
  for (const x of GORGE.postX) {
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(x - 18, GORGE.postTopY, 36, VIEW.height - GORGE.postTopY);
    ctx.fillStyle = PALETTE.wood;
    ctx.fillRect(x - 18, GORGE.postTopY - 6, 36, 10);
  }
  // Suspension towers on the cliff tops, holding the ropes.
  for (const tower of [GORGE.towerLeft, GORGE.towerRight]) {
    ctx.strokeStyle = PALETTE.woodDark;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(tower.x - 26, GORGE.deckY);
    ctx.lineTo(tower.x, tower.y);
    ctx.moveTo(tower.x + 26, GORGE.deckY);
    ctx.lineTo(tower.x, tower.y);
    ctx.stroke();
    ctx.fillStyle = PALETTE.wood;
    ctx.fillRect(tower.x - 8, tower.y - 6, 16, 12);
  }
  // Warehouse hut on the left cliff.
  ctx.fillStyle = '#5d3a22';
  ctx.fillRect(40, GORGE.deckY - 64, 120, 64);
  ctx.fillStyle = '#7a4a2a';
  ctx.beginPath();
  ctx.moveTo(30, GORGE.deckY - 64);
  ctx.lineTo(100, GORGE.deckY - 96);
  ctx.lineTo(170, GORGE.deckY - 64);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(88, GORGE.deckY - 40, 24, 40);
  // Destination flag on the right cliff, waving on a fixed schedule.
  const wave = Math.sin(tick * 0.08) * 4;
  ctx.strokeStyle = '#d8c49a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(1160, GORGE.deckY);
  ctx.lineTo(1160, GORGE.deckY - 90);
  ctx.stroke();
  ctx.fillStyle = '#4caf50';
  ctx.beginPath();
  ctx.moveTo(1160, GORGE.deckY - 90);
  ctx.quadraticCurveTo(1190, GORGE.deckY - 86 + wave, 1214, GORGE.deckY - 80 + wave);
  ctx.lineTo(1160, GORGE.deckY - 66);
  ctx.closePath();
  ctx.fill();
  // Stacked crates waiting at the destination.
  ctx.fillStyle = PALETTE.crate;
  ctx.fillRect(1060, GORGE.deckY - 34, 34, 34);
  ctx.fillRect(1096, GORGE.deckY - 34, 34, 34);
  ctx.fillRect(1078, GORGE.deckY - 68, 34, 34);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1060, GORGE.deckY - 34, 34, 34);
  ctx.strokeRect(1096, GORGE.deckY - 34, 34, 34);
  ctx.strokeRect(1078, GORGE.deckY - 68, 34, 34);
}

function drawRiver(ctx, tick) {
  ctx.fillStyle = PALETTE.river;
  ctx.fillRect(0, GORGE.riverTop, VIEW.width, VIEW.height - GORGE.riverTop);
  ctx.strokeStyle = PALETTE.riverLight;
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i += 1) {
    const y = GORGE.riverTop + 16 + i * 18;
    ctx.beginPath();
    for (let x = 0; x <= VIEW.width; x += 40) {
      const yy = y + Math.sin(x * 0.02 + tick * 0.05 + i * 1.7) * 3;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

function drawCrane(ctx, state) {
  // Tower on the right cliff, jib reaching over the gorge to the mount.
  ctx.strokeStyle = PALETTE.woodDark;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(1120, GORGE.deckY);
  ctx.lineTo(1120, 130);
  ctx.moveTo(1120, 130);
  ctx.lineTo(WRECKING_BALL.craneX, WRECKING_BALL.craneY);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.wood;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(1120, GORGE.deckY);
  ctx.lineTo(1120, 130);
  ctx.moveTo(1120, 130);
  ctx.lineTo(WRECKING_BALL.craneX, WRECKING_BALL.craneY);
  ctx.stroke();
  ctx.fillStyle = PALETTE.iron;
  ctx.beginPath();
  ctx.arc(WRECKING_BALL.craneX, WRECKING_BALL.craneY, 8, 0, Math.PI * 2);
  ctx.fill();
}

function drawRope(ctx, part) {
  const constraint = part.constraints[0];
  const a = worldPointOf(constraint, 'A');
  const b = worldPointOf(constraint, 'B');
  ctx.strokeStyle = part.broken ? 'rgba(216, 196, 154, 0.35)' : PALETTE.rope;
  ctx.lineWidth = part.stress > 0.5 ? 4 : 3;
  ctx.beginPath();
  if (part.slack) {
    const sag = Math.max(8, (part.restLength - Math.hypot(a.x - b.x, a.y - b.y)) * 0.8);
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
  } else {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
  if (part.stress > 0.5 && !part.broken) {
    ctx.strokeStyle = stressColour(part.stress);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function drawBeamPart(ctx, part) {
  const body = part.bodies[0];
  // The timber may overhang its pins; draw the whole body length.
  const length = Math.hypot(part.to.x - part.from.x, part.to.y - part.from.y) + (part.overhangStart || 0) + (part.overhangEnd || 0);
  const thickness = part.kind === 'brace' ? 8 : 11;
  const stressed = part.stress > 0.5 && !part.broken;
  const colour = part.rebuilt
    ? PALETTE.rebuiltWood
    : part.kind === 'plank'
      ? PALETTE.woodLight
      : stressColour(Math.min(1, part.stress));
  ctx.save();
  ctx.translate(body.position.x, body.position.y);
  ctx.rotate(body.angle);
  if (stressed) {
    // 2 px glow outline on stressed segments (DeepSeek fix #4).
    ctx.shadowColor = PALETTE.stressGlow;
    ctx.shadowBlur = 8;
    ctx.strokeStyle = stressColour(part.stress);
    ctx.lineWidth = 2;
    ctx.strokeRect(-length / 2 - 1, -thickness / 2 - 1, length + 2, thickness + 2);
    ctx.shadowBlur = 0;
  }
  ctx.fillStyle = colour;
  ctx.fillRect(-length / 2, -thickness / 2, length, thickness);
  ctx.strokeStyle = PALETTE.woodDark;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-length / 2 + 4, -thickness / 4);
  ctx.lineTo(length / 2 - 4, -thickness / 4);
  ctx.moveTo(-length / 2 + 4, thickness / 4);
  ctx.lineTo(length / 2 - 4, thickness / 4);
  ctx.stroke();
  // Bolt dots at the ends.
  ctx.fillStyle = PALETTE.iron;
  ctx.beginPath();
  ctx.arc(-length / 2 + 6, 0, 2.5, 0, Math.PI * 2);
  ctx.arc(length / 2 - 6, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCart(ctx, state) {
  const cart = state.cart;
  if (!cart) return;
  const { chassis, wheels, crates } = cart;
  // Crates first (they sit on the chassis).
  for (const crate of crates) {
    ctx.save();
    ctx.translate(crate.position.x, crate.position.y);
    ctx.rotate(crate.angle);
    ctx.fillStyle = PALETTE.crate;
    ctx.fillRect(-CART.crateSize / 2, -CART.crateSize / 2, CART.crateSize, CART.crateSize);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-CART.crateSize / 2, -CART.crateSize / 2, CART.crateSize, CART.crateSize);
    ctx.beginPath();
    ctx.moveTo(-CART.crateSize / 2, -CART.crateSize / 2);
    ctx.lineTo(CART.crateSize / 2, CART.crateSize / 2);
    ctx.moveTo(CART.crateSize / 2, -CART.crateSize / 2);
    ctx.lineTo(-CART.crateSize / 2, CART.crateSize / 2);
    ctx.stroke();
    ctx.restore();
  }
  // Chassis.
  ctx.save();
  ctx.translate(chassis.position.x, chassis.position.y);
  ctx.rotate(chassis.angle);
  ctx.fillStyle = PALETTE.cart;
  ctx.fillRect(-CART.chassisWidth / 2, -CART.chassisHeight / 2, CART.chassisWidth, CART.chassisHeight);
  ctx.fillStyle = PALETTE.cartDark;
  ctx.fillRect(-CART.chassisWidth / 2, CART.chassisHeight / 2 - 6, CART.chassisWidth, 6);
  ctx.fillStyle = '#f5ead6';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KARANG BAY', 0, 4);
  ctx.restore();
  // Wheels with spokes, so rolling reads in a still frame.
  for (const wheel of wheels) {
    ctx.save();
    ctx.translate(wheel.position.x, wheel.position.y);
    ctx.rotate(wheel.angle);
    ctx.fillStyle = '#2b2b30';
    ctx.beginPath();
    ctx.arc(0, 0, CART.wheelRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c9b18a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (CART.wheelRadius - 3), Math.sin(a) * (CART.wheelRadius - 3));
    }
    ctx.stroke();
    ctx.fillStyle = '#5a5f6a';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawWreckingBall(ctx, state) {
  const ball = state.ball;
  if (!ball) return;
  const a = ball.mount;
  const b = ball.ball.position;
  ctx.strokeStyle = PALETTE.rope;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.fillStyle = '#3a3f4a';
  ctx.beginPath();
  ctx.arc(b.x, b.y, WRECKING_BALL.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5a5f6a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(b.x, b.y, WRECKING_BALL.radius - 5, 0, Math.PI * 2);
  ctx.stroke();
}

function drawGhost(ctx, build) {
  if (!build.dragging || !build.ghostFrom || !build.ghostTo) return;
  const { ghostFrom, ghostTo, ghostValid, ghostCost } = build;
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = ghostValid ? '#4caf50' : '#e53935';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ghostFrom.x, ghostFrom.y);
  ctx.lineTo(ghostTo.x, ghostTo.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const midX = (ghostFrom.x + ghostTo.x) / 2;
  const midY = (ghostFrom.y + ghostTo.y) / 2;
  ctx.fillStyle = ghostValid ? '#4caf50' : '#e53935';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${ghostCost} WOOD`, midX, midY - 12);
  ctx.restore();
}

function drawGrid(ctx, build) {
  if (!build.dragging) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 234, 214, 0.12)';
  ctx.lineWidth = 1;
  for (let x = GORGE.leftEdge; x <= GORGE.rightEdge; x += 21) {
    ctx.beginPath();
    ctx.moveTo(x, 430);
    ctx.lineTo(x, GORGE.deckY + 40);
    ctx.stroke();
  }
  for (let y = 460; y <= GORGE.deckY + 40; y += 21) {
    ctx.beginPath();
    ctx.moveTo(GORGE.leftEdge, y);
    ctx.lineTo(GORGE.rightEdge, y);
    ctx.stroke();
  }
  // Anchor points glow while placing.
  for (const anchor of GORGE.anchors) {
    ctx.fillStyle = 'rgba(127, 181, 168, 0.9)';
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(127, 181, 168, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, 10, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Paint the whole world for one frame. Shake is a fixed function of tick, so a frozen shot is stable. */
export function drawWorld(renderer, state, particles, build) {
  const { ctx } = renderer;
  const shakeX = state.shake > 0.3 ? Math.sin(state.tick * 1.7) * state.shake : 0;
  const shakeY = state.shake > 0.3 ? Math.cos(state.tick * 2.3) * state.shake * 0.7 : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawSky(ctx, state.tick);
  drawCliffs(ctx, state.tick);
  drawRiver(ctx, state.tick);
  drawCrane(ctx, state);
  drawGrid(ctx, build);
  for (const part of state.parts) {
    if (part.kind === 'rope') drawRope(ctx, part);
    else drawBeamPart(ctx, part);
  }
  drawCart(ctx, state);
  drawWreckingBall(ctx, state);
  drawDebris(ctx, particles);
  drawRain(ctx, particles, state.gust * 0.8);
  drawGhost(ctx, build);
  ctx.restore();
}
