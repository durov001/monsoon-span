// A small seeded random number generator (mulberry32) plus the helpers the
// game uses for gusts, rain and debris. The same seed gives the same game,
// which is what makes the screenshot scenes repeatable: every random choice
// in the game, including Matter's own Common.random, draws from this stream.

export function createSeededRandom(seed) {
  let a = seed | 0;
  return function seededRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A uniform float in [min, max). */
export function randomRange(random, min, max) {
  return min + random() * (max - min);
}

/** One element of `items`, uniformly. */
export function randomPick(random, items) {
  return items[Math.floor(random() * items.length) % items.length];
}

/** A fresh seed derived from another stream, for a subsystem of its own. */
export function deriveSeed(random) {
  return Math.floor(random() * 4294967296) | 0;
}
