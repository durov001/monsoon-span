// The Matter.js wrapper: everything that touches the physics engine lives
// here, and nowhere else. A bridge is joints + beams: each beam is a timber
// body whose ends pin to joint bodies (small dynamic circles) or to static
// anchor points on the cliffs and posts. Ropes are tension-only constraints
// (they go slack instead of pushing). Stress is the separation at a beam's
// end joints, read every step; a joint past its limit snaps, and the beam it
// held becomes debris.
import { BREAK, CART, GORGE, MAX_SPAN, SOLVER, WRECKING_BALL } from './config.js';

const { Engine, Bodies, Body, Composite, Constraint, Sleeping, Vector } = window.Matter;

/** A joint that has separated this far (px) from its pin is at full stress. */
const JOINT_FULL_STRESS_PX = 7;
/** A beam whose body is hit this hard (relative speed) snaps outright. */
const IMPACT_SNAP_SPEED = 5;

let partCounter = 0;

function nextPartId(kind) {
  partCounter += 1;
  return `${kind}-${partCounter}`;
}

/** Attach offset for a pin on `body` for a world point `p`.
 *  Matter stores a constraint's pointA/pointB as the WORLD offset from the
 *  body's position (it rotates the stored offset in place as the body
 *  turns, so the attach point stays on the same material point). Passing
 *  the body-local point instead is wrong for any rotated beam: the solver
 *  then pulls the beam to twice its design angle on the first step, and
 *  the pin ends up attached to a point floating off the timber. */
function localPoint(body, p) {
  return { x: p.x - body.position.x, y: p.y - body.position.y };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Build a fresh engine: solver tuning from config, all randomness seeded. */
export function createPhysicsWorld(random) {
  // Matter's own Common.random draws from this stream too, so the engine is
  // deterministic from the same seed (DeepSeek fix #1).
  window.Matter.Common.random = random;
  const engine = Engine.create({
    positionIterations: SOLVER.positionIterations,
    velocityIterations: SOLVER.velocityIterations,
    constraintIterations: SOLVER.constraintIterations,
    enableSleeping: SOLVER.enableSleeping,
  });
  engine.gravity.y = 1;
  return engine;
}

/** Static scenery: cliff bodies, posts, riverbed and the crane mount. */
export function buildStaticScenery(engine) {
  const statics = [];
  const cliff = (x, y, w, h) => {
    const body = Bodies.rectangle(x, y, w, h, { isStatic: true, friction: 0.9, label: 'cliff' });
    statics.push(body);
    return body;
  };
  // Left and right cliffs (their tops are the deck line).
  cliff(GORGE.leftEdge / 2 - 10, GORGE.deckY + 220, GORGE.leftEdge + 40, 460);
  cliff(GORGE.rightEdge + (1280 - GORGE.rightEdge) / 2 + 10, GORGE.deckY + 220, (1280 - GORGE.rightEdge) + 40, 460);
  // Posts rising from the river to the bottom chord, carrying the truss.
  for (const x of GORGE.postX) {
    cliff(x, (GORGE.postTopY + 800) / 2, 36, 800 - GORGE.postTopY);
  }
  // Riverbed (bodies that fall in splash and rest here).
  cliff(640, 812, 1280, 24);
  Composite.add(engine.world, statics);
  return statics;
}

/** A joint body at a node point: beams pin to it, and it carries their load.
 *  It is a sensor, not a solid ball: it must never collide with the beams
 *  it pins, or the collision solver ejects it and the pins go slack.
 *  Its density matches the timber around it: a featherweight node gets
 *  yanked by every correction and the solver diverges. */
export function makeJointBody(engine, x, y) {
  const joint = Bodies.circle(x, y, 4, {
    density: 0.05,
    friction: 0.4,
    isSensor: true,
    label: 'joint',
  });
  Composite.add(engine.world, joint);
  return joint;
}

/** Find (or create) the joint body nearest a point, within `radius`. */
export function jointNear(joints, x, y, radius) {
  let best = null;
  let bestDistance = radius;
  for (const joint of joints) {
    const d = Math.hypot(joint.position.x - x, joint.position.y - y);
    if (d < bestDistance) {
      best = joint;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * The joint at a point, creating one if none is near. `anchored` pins it to
 * the world point (cliff and post-top joints), so a bridge end cannot walk
 * off the rock it was built on.
 */
export function ensureJointAt(engine, joints, x, y, anchored = false) {
  let joint = jointNear(joints, x, y, 30);
  if (!joint) {
    joint = makeJointBody(engine, x, y);
    joints.push(joint);
    if (anchored) {
      Composite.add(engine.world, Constraint.create({
        bodyA: joint,
        pointA: { x: 0, y: 0 },
        pointB: { x, y },
        length: 1,
        stiffness: 1,
        damping: 0.1,
      }));
    }
  }
  return joint;
}

function pinConstraint(bodyA, pointA, bodyB, pointB, stiffness = 1) {
  // Rest length 1, not 0: a zero-length constraint whose ends coincide
  // divides by zero in Matter's solver and poisons positions with NaN.
  return Constraint.create({
    bodyA,
    pointA,
    bodyB,
    pointB,
    length: 1,
    stiffness,
    damping: 0.1,
  });
}

/**
 * A timber beam between two world points. Returns a part record: one body,
 * two pin constraints (to joints or static anchors), and its stress state.
 * `kind` is 'beam' or 'brace'; `rebuilt` marks a replacement beam.
 */
export function makeBeamPart(engine, joints, from, to, kind = 'beam', rebuilt = false, overhangStart = 0, overhangEnd = 0) {
  const length = distance(from, to) + overhangStart + overhangEnd;
  // The body extends past the pins by the overhangs, so the pins (which
  // stay at from/to) sit inside the timber instead of at its very ends.
  const axisX = (to.x - from.x) / distance(from, to);
  const axisY = (to.y - from.y) / distance(from, to);
  const midX = (from.x + to.x) / 2 + axisX * (overhangEnd - overhangStart) / 2;
  const midY = (from.y + to.y) / 2 + axisY * (overhangEnd - overhangStart) / 2;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const body = Bodies.rectangle(midX, midY, length, kind === 'brace' ? 8 : 11, {
    angle,
    density: 0.0011,
    friction: 0.7,
    frictionStatic: 0.9,
    restitution: 0.05,
    // Bridge parts never collide with each other: at every node several
    // beams overlap, and the collision solver would shove them apart and
    // stretch the pins. They still collide with the cart, the ball and
    // the cliffs (all in the default group).
    collisionFilter: { group: -2 },
    label: kind,
  });
  const constraints = [];
  for (const end of [from, to]) {
    const joint = jointNear(joints, end.x, end.y, 30);
    if (joint) {
      constraints.push(pinConstraint(body, localPoint(body, end), joint, { x: 0, y: 0 }));
    } else {
      // Static anchor on a cliff or post: pin straight to the world point.
      constraints.push(pinConstraint(body, localPoint(body, end), null, end));
    }
  }
  Composite.add(engine.world, [body, ...constraints]);
  return {
    id: nextPartId(kind),
    kind,
    bodies: [body],
    constraints,
    breakStrain: kind === 'brace' ? BREAK.braceStrain : BREAK.beamStrain,
    rebuilt,
    broken: false,
    stress: 0,
    from: { ...from },
    to: { ...to },
    overhangStart,
    overhangEnd,
  };
}

/** A deck plank: a flat timber that rides on the beams below it.
 *  Its ends overhang the pins, so the wheel rolls on one continuous
 *  surface and never drops onto a diagonal's end corner at a seam. */
export function makeDeckPlank(engine, joints, from, to, rebuilt = false, overhangStart = 0, overhangEnd = 0) {
  const part = makeBeamPart(engine, joints, from, to, 'plank', rebuilt, overhangStart, overhangEnd);
  part.bodies[0].label = 'plank';
  return part;
}

/**
 * A rope between two world points. Tension-only: every step, a slack rope
 * (shorter than its rest length) drops its stiffness to zero instead of
 * pushing its ends apart. `weak` rigs it to snap at a much lower strain.
 */
export function makeRopePart(engine, joints, from, to, weak = false) {
  const restLength = distance(from, to);
  // The joints (if any) must be named in the create call itself: Matter
  // reads each body's angle into angleA/angleB at creation, and a body
  // assigned afterwards leaves angleB undefined, which NaNs the solver
  // on the first step (angle - undefined = NaN).
  const jointA = jointNear(joints, from.x, from.y, 30);
  const jointB = jointNear(joints, to.x, to.y, 30);
  const constraint = Constraint.create({
    bodyA: jointA || null,
    pointA: jointA ? { x: 0, y: 0 } : from,
    bodyB: jointB || null,
    pointB: jointB ? { x: 0, y: 0 } : to,
    length: restLength,
    stiffness: 1,
    damping: 0.05,
  });
  Composite.add(engine.world, constraint);
  return {
    id: nextPartId('rope'),
    kind: 'rope',
    bodies: [],
    constraints: [constraint],
    restLength,
    breakStrain: weak ? BREAK.weakRopeStrain : BREAK.ropeStrain,
    weak,
    broken: false,
    stress: 0,
    slack: false,
    from: { ...from },
    to: { ...to },
  };
}

/** The supply cart: chassis, two driven wheels, and its crates. */
export function makeCartAssembly(engine, x, y, crates) {
  const chassis = Bodies.rectangle(x, y, CART.chassisWidth, CART.chassisHeight, {
    density: 0.002,
    friction: 0.5,
    label: 'cart',
  });
  const wheels = [];
  const constraints = [];
  for (const side of [-1, 1]) {
    // The wheel hangs just below the chassis (1 px clear): any overlap
    // between wheel and chassis makes the collision solver spin the cart.
    const wheel = Bodies.circle(x + side * CART.wheelOffsetX, y + CART.chassisHeight / 2 + CART.wheelRadius + 1, CART.wheelRadius, {
      density: 0.002,
      friction: 1,
      frictionStatic: 1,
      restitution: 0.1,
      label: 'wheel',
    });
    wheels.push(wheel);
    constraints.push(Constraint.create({
      bodyA: chassis,
      pointA: { x: side * CART.wheelOffsetX, y: CART.chassisHeight / 2 + CART.wheelRadius + 1 },
      bodyB: wheel,
      pointB: { x: 0, y: 0 },
      length: 1,
      stiffness: 1,
      damping: 0.1,
    }));
  }
  const crateBodies = [];
  for (let i = 0; i < crates; i += 1) {
    const crate = Bodies.rectangle(x - (crates - 1) * (CART.crateSize / 2) + i * CART.crateSize, y - CART.chassisHeight / 2 - CART.crateSize / 2, CART.crateSize, CART.crateSize, {
      density: 0.0008,
      friction: 0.6,
      label: 'crate',
    });
    crateBodies.push(crate);
    // A strap holds each crate down; it snaps in a real collapse.
    constraints.push(Constraint.create({
      bodyA: chassis,
      pointA: { x: crate.position.x - chassis.position.x, y: -CART.chassisHeight / 2 },
      bodyB: crate,
      pointB: { x: 0, y: CART.crateSize / 2 },
      length: 1,
      stiffness: 0.9,
      damping: 0.1,
    }));
  }
  Composite.add(engine.world, [chassis, ...wheels, ...crateBodies, ...constraints]);
  return { chassis, wheels, crates: crateBodies, constraints };
}

/** The wrecking ball: one heavy ball on a rope from the crane mount.
 *  Parked on a short rope, high above the cart's path; the break test
 *  drops it to full length at the release angle. */
export function makeWreckingBall(engine) {
  const mount = { x: WRECKING_BALL.craneX, y: WRECKING_BALL.craneY };
  const ball = Bodies.circle(mount.x, mount.y + WRECKING_BALL.parkRopeLength, WRECKING_BALL.radius, {
    density: WRECKING_BALL.density,
    friction: 0.3,
    restitution: 0.2,
    label: 'wrecking-ball',
  });
  const rope = Constraint.create({
    pointA: mount,
    bodyB: ball,
    pointB: { x: 0, y: 0 },
    length: WRECKING_BALL.parkRopeLength,
    stiffness: 1,
    damping: 0.02,
  });
  Composite.add(engine.world, [ball, rope]);
  return { ball, rope, mount, released: false };
}

/** Drive the cart: hold the wheels at the configured rolling speed. */
export function driveCart(cart, active) {
  for (const wheel of cart.wheels) {
    Sleeping.set(wheel, false);
    Body.setAngularVelocity(wheel, active ? CART.driveSpeed : wheel.angularVelocity * 0.9);
  }
  Sleeping.set(cart.chassis, false);
}

/** A horizontal gust: pushes the cart, the ball and every loose body. */
export function applyWindGust(engine, windSpeed, gustFactor) {
  const force = windSpeed * gustFactor * 0.000004;
  for (const body of Composite.allBodies(engine.world)) {
    if (body.isStatic || body.label === 'joint') continue;
    Body.applyForce(body, body.position, { x: force * body.mass, y: 0 });
  }
}

/**
 * Current length of a constraint between its two attach points. Matter
 * keeps each constraint's local point rotated in step with its body (see
 * Constraint.solve), so the world point is body.position + point — the
 * point must NOT be rotated again here, or diagonal beams read a phantom
 * separation of nearly their own length and "break" for nothing.
 */
function constraintLength(constraint) {
  const a = constraint.bodyA
    ? { x: constraint.bodyA.position.x + constraint.pointA.x, y: constraint.bodyA.position.y + constraint.pointA.y }
    : constraint.pointA;
  const b = constraint.bodyB
    ? { x: constraint.bodyB.position.x + constraint.pointB.x, y: constraint.bodyB.position.y + constraint.pointB.y }
    : constraint.pointB;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Read every part's stress and snap what is past its limit. Returns the
 * parts that broke on this step, so the world can count, sound and show them.
 */
export function breakOverstressedParts(engine, parts) {
  const broken = [];
  for (const part of parts) {
    if (part.broken) continue;
    if (part.kind === 'rope') {
      const constraint = part.constraints[0];
      const length = constraintLength(constraint);
      part.slack = length < part.restLength * 0.999;
      // Tension-only: a slack rope stops pulling.
      constraint.stiffness = part.slack ? 0 : 1;
      const strain = Math.max(0, (length - part.restLength) / part.restLength);
      part.stress = Math.min(1.5, strain / part.breakStrain);
      if (strain > part.breakStrain) {
        Composite.remove(engine.world, constraint);
        part.broken = true;
        broken.push(part);
      }
      continue;
    }
    // Beams, braces and planks: stress is the worst joint separation past
    // the pins' 1 px rest length.
    let worst = 0;
    for (const constraint of part.constraints) {
      worst = Math.max(worst, Math.max(0, constraintLength(constraint) - 1));
    }
    part.stress = Math.min(1.5, worst / JOINT_FULL_STRESS_PX);
    if (worst > JOINT_FULL_STRESS_PX * (1 + part.breakStrain)) {
      for (const constraint of part.constraints) Composite.remove(engine.world, constraint);
      part.broken = true;
      broken.push(part);
    }
  }
  return broken;
}

/** Beams hit hard enough by the ball (or a falling crate) snap outright. */
export function breakImpactedBeams(engine, parts, ball) {
  const broken = [];
  if (!ball) return broken;
  for (const part of parts) {
    if (part.broken || part.kind === 'rope' || part.bodies.length === 0) continue;
    const body = part.bodies[0];
    const relative = Math.hypot(body.velocity.x - ball.velocity.x, body.velocity.y - ball.velocity.y);
    const gap = Math.hypot(body.position.x - ball.position.x, body.position.y - ball.position.y);
    if (relative > IMPACT_SNAP_SPEED && gap < WRECKING_BALL.radius + 120) {
      for (const constraint of part.constraints) Composite.remove(engine.world, constraint);
      part.broken = true;
      broken.push(part);
    }
  }
  return broken;
}

/** Advance the engine one fixed step, then refresh rope slack states. */
export function stepPhysicsWorld(engine, dtSeconds) {
  Engine.update(engine, dtSeconds * 1000);
}

/** How many live bodies the world holds (the ~120 cap guard). */
export function countLiveBodies(engine) {
  return Composite.allBodies(engine.world).length;
}
