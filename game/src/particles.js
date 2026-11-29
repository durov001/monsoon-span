// Particles: rain, splinters, dust, river splash, confetti and leaves.
// Everything draws from the same seeded stream as the physics, so a staged
// screenshot's particles are identical on every run.

import { randomRange } from './random.js';

const RAIN_COUNT = 130;

export function createParticleSystem(random) {
  const rain = [];
  for (let i = 0; i < RAIN_COUNT; i += 1) {
    rain.push({
      x: random() * 1280,
      y: random() * 800,
      speed: 9 + random() * 5,
      length: 10 + random() * 8,
    });
  }
  return {
    random,
    rain,
    splinters: [],
    dust: [],
    splashes: [],
    confetti: [],
    leaves: [],
  };
}

export function spawnSplinters(system, x, y, count) {
  for (let i = 0; i < count; i += 1) {
    system.splinters.push({
      x,
      y,
      vx: randomRange(system.random, -3.2, 3.2),
      vy: randomRange(system.random, -5, -0.5),
      angle: system.random() * Math.PI * 2,
      spin: randomRange(system.random, -0.3, 0.3),
      size: randomRange(system.random, 3, 9),
      life: 1,
    });
  }
}

export function spawnDust(system, x, y, count) {
  for (let i = 0; i < count; i += 1) {
    system.dust.push({
      x: x + randomRange(system.random, -14, 14),
      y: y + randomRange(system.random, -8, 8),
      vx: randomRange(system.random, -0.8, 0.8),
      vy: randomRange(system.random, -0.6, 0.2),
      size: randomRange(system.random, 4, 12),
      life: 1,
    });
  }
}

export function spawnSplash(system, x, y, count) {
  for (let i = 0; i < count; i += 1) {
    system.splashes.push({
      x: x + randomRange(system.random, -10, 10),
      y,
      vx: randomRange(system.random, -2.4, 2.4),
      vy: randomRange(system.random, -7, -2),
      size: randomRange(system.random, 2, 6),
      life: 1,
    });
  }
}

export function spawnConfetti(system, x, y, count) {
  const colours = ['#ffb347', '#7fb5a8', '#f5ead6', '#e0b25e', '#4caf50'];
  for (let i = 0; i < count; i += 1) {
    system.confetti.push({
      x: x + randomRange(system.random, -30, 30),
      y: y + randomRange(system.random, -10, 10),
      vx: randomRange(system.random, -1.6, 1.6),
      vy: randomRange(system.random, -4.5, -1),
      angle: system.random() * Math.PI * 2,
      spin: randomRange(system.random, -0.25, 0.25),
      size: randomRange(system.random, 4, 8),
      colour: colours[Math.floor(system.random() * colours.length) % colours.length],
      life: 1,
    });
  }
}

export function spawnLeaf(system) {
  system.leaves.push({
    x: randomRange(system.random, -20, 1280),
    y: -12,
    vx: randomRange(system.random, -0.6, 0.6),
    vy: randomRange(system.random, 0.5, 1.1),
    angle: system.random() * Math.PI * 2,
    spin: randomRange(system.random, -0.05, 0.05),
    size: randomRange(system.random, 5, 9),
    life: 1,
  });
}

/** One fixed step: rain falls and recycles, debris arcs and fades. */
export function stepParticles(system, wind) {
  for (const drop of system.rain) {
    drop.y += drop.speed;
    drop.x += wind * 2.2;
    if (drop.y > 800) {
      drop.y = -12;
      drop.x = system.random() * 1280;
    }
    if (drop.x > 1300) drop.x = -20;
    if (drop.x < -20) drop.x = 1300;
  }
  for (const list of [system.splinters, system.splashes, system.confetti]) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.vy += 0.22;
      p.x += p.vx;
      p.y += p.vy;
      if (p.spin !== undefined) p.angle += p.spin;
      p.life -= 0.016;
      if (p.life <= 0 || p.y > 810) list.splice(i, 1);
    }
  }
  for (let i = system.dust.length - 1; i >= 0; i -= 1) {
    const p = system.dust[i];
    p.x += p.vx;
    p.y += p.vy;
    p.size += 0.25;
    p.life -= 0.02;
    if (p.life <= 0) system.dust.splice(i, 1);
  }
  for (let i = system.leaves.length - 1; i >= 0; i -= 1) {
    const p = system.leaves[i];
    p.x += p.vx + wind * 1.4 + Math.sin(p.y * 0.05) * 0.4;
    p.y += p.vy;
    p.angle += p.spin;
    if (p.y > 810) system.leaves.splice(i, 1);
  }
}

/** Draw rain as slanted streaks (the monsoon slant follows the wind). */
export function drawRain(ctx, system, wind) {
  ctx.strokeStyle = 'rgba(200, 220, 235, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const drop of system.rain) {
    const slant = wind * 6;
    ctx.moveTo(drop.x, drop.y);
    ctx.lineTo(drop.x - slant, drop.y + drop.length);
  }
  ctx.stroke();
}

export function drawDebris(ctx, system) {
  for (const p of system.splinters) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#8a5a2b';
    ctx.fillRect(-p.size / 2, -2, p.size, 4);
    ctx.restore();
  }
  for (const p of system.dust) {
    ctx.globalAlpha = Math.max(0, p.life) * 0.35;
    ctx.fillStyle = '#c9b18a';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const p of system.splashes) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = '#7fd4c5';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const p of system.confetti) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = p.colour;
    ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const p of system.leaves) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#7fae5a';
    ctx.fillRect(-p.size / 2, -2, p.size, 4);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
