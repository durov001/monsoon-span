// HUD chrome only: top bar, goals panel, wind and foreman panel, bottom
// toolbar, event headlines and the help / pause / title overlays. Chrome is
// deliberately monochrome and dim, so the only reds and oranges on screen
// are the bridge's stress colours (DeepSeek fix #4).

import { CROSSINGS, FONT, PALETTE } from './config.js';
import { MODE_BUILD, MODE_DELIVERED, MODE_PAUSED, MODE_TEST, MODE_TITLE } from './world.js';
import { TOOLS } from './build.js';

const PANEL = PALETTE.panel;
const EDGE = PALETTE.panelEdge;
const TEXT = PALETTE.text;
const MUTED = PALETTE.muted;

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

function label(ctx, text, x, y, size, colour, align = 'left') {
  ctx.fillStyle = colour || MUTED;
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function drawTopBar(ctx, state) {
  const crossing = CROSSINGS[state.levelIndex];
  panel(ctx, 0, 0, 1280, 46);
  label(ctx, `CROSSING ${state.levelIndex + 1}/7 — ${crossing.name}`, 16, 29, 19, TEXT);
  // Storm clock.
  const seconds = Math.ceil(state.timeLeft);
  label(ctx, `STORM ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, 420, 29, 16, MUTED);
  // Score, big and centred.
  label(ctx, 'SCORE', 600, 20, 12, MUTED, 'center');
  label(ctx, state.score.toLocaleString('en-US'), 600, 42, 26, TEXT, 'center');
  label(ctx, `BEST ${state.best.toLocaleString('en-US')}`, 730, 29, 14, MUTED);
  // Wood budget + stars.
  label(ctx, `WOOD ${state.wood}/${crossing.budget}`, 920, 29, 16, TEXT);
  const stars = '★★★';
  ctx.fillStyle = state.brokenCount === 0 ? '#e0b25e' : MUTED;
  ctx.font = `bold 18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(stars, 1120, 30);
}

function drawGoalsPanel(ctx, state) {
  const crossing = CROSSINGS[state.levelIndex];
  panel(ctx, 12, 58, 208, 190);
  label(ctx, 'GOALS', 26, 82, 14, TEXT);
  const goals = [
    { done: state.cartDelivered, text: `Deliver ${crossing.crates} crate${crossing.crates > 1 ? 's' : ''}` },
    { done: state.cartDelivered && state.brokenCount === 0, text: 'Cart intact' },
    { done: state.wood >= crossing.budget * 0.2, text: 'Wood left ≥ 20%' },
  ];
  let y = 108;
  for (const goal of goals) {
    ctx.fillStyle = goal.done ? '#4caf50' : MUTED;
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(goal.done ? '☑' : '☐', 26, y);
    ctx.fillStyle = goal.done ? TEXT : MUTED;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(goal.text, 48, y);
    y += 26;
  }
  label(ctx, 'STRESS', 26, 190, 12, MUTED);
  const ramp = ctx.createLinearGradient(26, 0, 180, 0);
  ramp.addColorStop(0, PALETTE.stressLow);
  ramp.addColorStop(0.5, PALETTE.stressMid);
  ramp.addColorStop(1, PALETTE.stressHigh);
  ctx.fillStyle = ramp;
  ctx.fillRect(26, 198, 154, 10);
  label(ctx, 'safe', 26, 224, 11, MUTED);
  label(ctx, 'snap', 150, 224, 11, MUTED);
  label(ctx, `SPLINTERS ${state.splinters}`, 26, 242, 12, MUTED);
}

function drawWindPanel(ctx, state) {
  const crossing = CROSSINGS[state.levelIndex];
  panel(ctx, 1060, 58, 208, 190);
  label(ctx, 'WIND', 1074, 82, 14, TEXT);
  // Gauge: arrow + speed, monochrome.
  const speed = Math.round(crossing.wind * (0.5 + state.gust * 0.5));
  label(ctx, `${speed} m/s`, 1074, 116, 26, TEXT);
  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(1074, 140);
  ctx.lineTo(1074 + 90, 140);
  ctx.moveTo(1074 + 90, 140);
  ctx.lineTo(1074 + 78, 132);
  ctx.moveTo(1074 + 90, 140);
  ctx.lineTo(1074 + 78, 148);
  ctx.stroke();
  label(ctx, 'GUSTING →', 1180, 144, 11, MUTED, 'right');
  label(ctx, 'WEATHER  RAIN', 1074, 172, 12, MUTED);
  label(ctx, `BODIES ${state.bodyCount || 0}/120`, 1074, 194, 12, MUTED);
  // Foreman Dara speaks here.
  panel(ctx, 1060, 258, 208, 84);
  label(ctx, 'DARA — FOREMAN', 1074, 280, 12, PALETTE.accent);
  wrapText(ctx, state.dara, 1074, 300, 182, 14, TEXT);
}

function wrapText(ctx, text, x, y, maxWidth, size, colour) {
  ctx.fillStyle = colour;
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = 'left';
  const words = text.split(' ');
  let line = '';
  let lineY = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, lineY);
      line = word;
      lineY += size + 4;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, lineY);
}

function drawToolbar(ctx, state, build) {
  panel(ctx, 0, 724, 1280, 76);
  let x = 16;
  for (const tool of TOOLS) {
    const active = build.tool === tool.id;
    ctx.fillStyle = active ? 'rgba(127, 181, 168, 0.25)' : 'rgba(245, 234, 214, 0.06)';
    ctx.fillRect(x, 736, 104, 52);
    ctx.strokeStyle = active ? PALETTE.accent : EDGE;
    ctx.lineWidth = active ? 2 : 1;
    ctx.strokeRect(x + 0.5, 736.5, 103, 51);
    label(ctx, tool.label, x + 52, 758, 15, active ? TEXT : MUTED, 'center');
    label(ctx, `${tool.key} · ${tool.cost ? `${tool.cost} WOOD` : 'FREE'}`, x + 52, 776, 11, MUTED, 'center');
    x += 112;
  }
  // TEST and BREAK actions.
  const testActive = state.mode === MODE_TEST;
  ctx.fillStyle = testActive ? 'rgba(127, 181, 168, 0.35)' : 'rgba(245, 234, 214, 0.12)';
  ctx.fillRect(x, 736, 130, 52);
  ctx.strokeStyle = EDGE;
  ctx.strokeRect(x + 0.5, 736.5, 129, 51);
  label(ctx, 'TEST DRIVE', x + 65, 758, 15, TEXT, 'center');
  label(ctx, 'SPACE', x + 65, 776, 11, MUTED, 'center');
  x += 138;
  ctx.fillStyle = 'rgba(245, 234, 214, 0.12)';
  ctx.fillRect(x, 736, 130, 52);
  ctx.strokeStyle = EDGE;
  ctx.strokeRect(x + 0.5, 736.5, 129, 51);
  label(ctx, 'BREAK TEST', x + 65, 758, 15, TEXT, 'center');
  label(ctx, 'B — WRECKING BALL', x + 65, 776, 11, MUTED, 'center');
  x += 150;
  label(ctx, '1-5 TOOLS · SPACE TEST · B BREAK · R RESET', x, 754, 12, MUTED);
  label(ctx, 'ESC PAUSE · M MUTE · H HELP · RIGHT-CLICK ERASE', x, 774, 12, MUTED);
}

function drawHeadline(ctx, state) {
  if (!state.headline) return;
  const age = state.tick - state.headlineTick;
  const alpha = age > 170 ? Math.max(0, 1 - (age - 170) / 40) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold 46px ${FONT}`;
  const width = ctx.measureText(state.headline).width;
  const x = (1280 - width) / 2;
  ctx.fillStyle = 'rgba(22, 18, 30, 0.85)';
  ctx.fillRect(x - 22, 96, width + 44, 66);
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 22, 96, width + 44, 66);
  ctx.fillStyle = TEXT;
  ctx.textAlign = 'left';
  ctx.fillText(state.headline, x, 140);
  if (state.subline) {
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'center';
    ctx.fillText(state.subline, 640, 184);
  }
  ctx.restore();
}

function drawRepairNote(ctx, state) {
  if (!state.repairNote) return;
  ctx.save();
  ctx.fillStyle = PALETTE.rebuiltWood;
  ctx.font = `bold 16px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(state.repairNote, 640, 700);
  ctx.restore();
}

function drawHelpOverlay(ctx) {
  ctx.fillStyle = 'rgba(10, 8, 16, 0.82)';
  ctx.fillRect(0, 0, 1280, 800);
  panel(ctx, 390, 150, 500, 460);
  label(ctx, 'HOW TO PLAY', 420, 190, 22, TEXT);
  const lines = [
    'Build a timber bridge across the gorge,',
    'then drive the supply cart over it.',
    '',
    '1-5  choose a tool (beam / plank / rope',
    '     / brace / eraser)',
    'Drag  place a part (snaps to grid & anchors)',
    'Wheel  rotate the ghost 45°',
    'Right-click  erase a part (50% refund)',
    'SPACE  test drive the cart',
    'B  break test — wrecking ball',
    'R  reset the crossing',
    'ESC  pause    M  mute    H  help',
    '',
    'Green beams are safe. Yellow bend. Red snap.',
    'Rebuild a broken beam — it costs wood,',
    'but it counts toward your stars.',
  ];
  let y = 222;
  for (const line of lines) {
    ctx.fillStyle = line === '' ? TEXT : MUTED;
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(line, 420, y);
    y += 22;
  }
}

function drawPauseOverlay(ctx, state) {
  ctx.fillStyle = 'rgba(10, 8, 16, 0.6)';
  ctx.fillRect(0, 0, 1280, 800);
  label(ctx, 'PAUSED', 640, 380, 44, TEXT, 'center');
  label(ctx, 'ESC to resume · R to reset the crossing', 640, 420, 16, MUTED, 'center');
}

function drawTitleScreen(ctx, state) {
  ctx.fillStyle = 'rgba(10, 8, 16, 0.45)';
  ctx.fillRect(0, 0, 1280, 800);
  label(ctx, 'MONSOON SPAN', 640, 250, 64, TEXT, 'center');
  label(ctx, 'BRIDGEWRIGHTS OF KARANG BAY', 640, 292, 20, PALETTE.accent, 'center');
  label(ctx, 'Build the bridge. Drive the cart. Mind the storm.', 640, 340, 18, MUTED, 'center');
  label(ctx, 'PRESS SPACE OR CLICK TO START', 640, 420, 18, TEXT, 'center');
  label(ctx, '7 crossings · stress-coloured timber · wrecking-ball break tests', 640, 452, 14, MUTED, 'center');
}

/** Paint every HUD element for one frame. */
export function drawHud(renderer, state, build, showHelp) {
  const { ctx } = renderer;
  drawTopBar(ctx, state);
  drawGoalsPanel(ctx, state);
  drawWindPanel(ctx, state);
  drawToolbar(ctx, state, build);
  drawHeadline(ctx, state);
  drawRepairNote(ctx, state);
  if (showHelp) drawHelpOverlay(ctx);
  else if (state.mode === MODE_PAUSED) drawPauseOverlay(ctx, state);
  else if (state.mode === MODE_TITLE) drawTitleScreen(ctx, state);
}
