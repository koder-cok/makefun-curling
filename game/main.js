// Sapu Es — tropical curling on a top-down sheet.
// You are the red team. Aim with the mouse, hold to charge weight,
// release to throw, then sweep (hold mouse / S) to carry the stone
// farther and straighten its curl. Four ends, six stones each, the
// hammer (last stone) passes to the team that did not score.

import { SHEET, makeStone, throwStone, stepAllStones, stepStone,
         scoreEnd, outOfPlay, shortOfHog, inHouse } from './physics.js';
import { planAiShot, makeRng } from './ai.js';
import { ensureAudio, setRumble, clack, swish, releaseWhoosh,
         scoreChime, winFanfare } from './audio.js';

const canvas = document.getElementById('sheet');
const ctx = canvas.getContext('2d');
const W = 1280, H = 720;
const STONES_PER_END = 6, ENDS = 4;
const RED = '#e5322d', BLUE = '#1668d8';
const rng = makeRng((Date.now() % 100000) + 7);

const game = {
  state: 'aim',            // aim | charging | sliding | aiwait | end | over
  stones: [],              // stones in play this end
  thrown: { red: 0, blue: 0 },
  score: { red: 0, blue: 0 },
  endScores: [],
  end: 1,
  hammer: 'red',
  turn: 'blue',            // non-hammer throws first
  aimAngle: 0, power: 0, powerDir: 1, spin: 1,
  active: null,            // stone currently sliding
  touched: false,
  sweeping: false, aiSweeps: false,
  trail: [],               // brush trail marks {x, y, life}
  banner: '', bannerUntil: 0,
  paused: false, frozen: false,
  aiTimer: 0, lastClack: 0, swishTimer: 0,
  mouse: { x: SHEET.houseX, y: SHEET.centreY, down: false },
};

function banner(text, ms = 2600) {
  game.banner = text;
  game.bannerUntil = performance.now() + ms;
}

function stonesLeft(team) { return STONES_PER_END - game.thrown[team]; }
function endFinished() {
  return game.thrown.red >= STONES_PER_END && game.thrown.blue >= STONES_PER_END;
}

function startEnd() {
  game.stones = [];
  game.thrown = { red: 0, blue: 0 };
  game.trail = [];
  game.turn = game.hammer === 'red' ? 'blue' : 'red';
  game.state = game.turn === 'red' ? 'aim' : 'aiwait';
  game.aiTimer = 1.1;
  banner(`END ${game.end} — HAMMER: ${game.hammer === 'red' ? 'KAMU' : 'LAWAN'}`);
}

function newMatch() {
  game.score = { red: 0, blue: 0 };
  game.endScores = [];
  game.end = 1;
  game.hammer = 'red';
  startEnd();
}

function launch(team, angle, power, spin) {
  const stone = makeStone(team, SHEET.hackX, SHEET.centreY);
  throwStone(stone, angle, power, spin);
  game.stones.push(stone);
  game.thrown[team]++;
  game.active = stone;
  game.touched = false;
  game.aiSweeps = team === 'blue' && rng() < 0.7;
  game.state = 'sliding';
  releaseWhoosh();
}

function finishThrow() {
  setRumble(0);
  const stone = game.active;
  if (stone && (outOfPlay(stone) || shortOfHog(stone, game.touched))) {
    game.stones = game.stones.filter(s => s !== stone);
    if (shortOfHog(stone, game.touched)) banner('Short of the hog line — stone removed');
  }
  game.stones = game.stones.filter(s => !outOfPlay(s));
  game.active = null;
  game.sweeping = false;
  if (endFinished()) return finishEnd();
  game.turn = game.turn === 'red' ? 'blue' : 'red';
  if (game.turn === 'red') { game.state = 'aim'; game.power = 0; }
  else { game.state = 'aiwait'; game.aiTimer = 1.0; }
}

function finishEnd() {
  const result = scoreEnd(game.stones);
  game.endScores.push(result);
  if (result.team) {
    game.score[result.team] += result.points;
    game.hammer = result.team === 'red' ? 'blue' : 'red';
    scoreChime();
  }
  const tied = game.score.red === game.score.blue;
  if (game.end >= ENDS && !tied) {
    game.state = 'over';
    if (game.score.red > game.score.blue) winFanfare();
  } else {
    game.state = 'end';
  }
}

function nextEnd() {
  game.end++;
  startEnd();
}

// ---------- input ----------
function canvasPos(evt) {
  const r = canvas.getBoundingClientRect();
  return { x: (evt.clientX - r.left) * W / r.width,
           y: (evt.clientY - r.top) * H / r.height };
}
canvas.addEventListener('mousemove', e => { game.mouse = { ...canvasPos(e), down: game.mouse.down }; });
canvas.addEventListener('mousedown', e => {
  ensureAudio();
  game.mouse.down = true;
  if (game.state === 'aim' && !game.paused) {
    // spin buttons live bottom-left; anywhere else starts the charge
    const p = canvasPos(e);
    if (p.y > 676 && p.x < 210) { game.spin = p.x < 108 ? -1 : 1; return; }
    game.state = 'charging'; game.power = 0; game.powerDir = 1;
  } else if (game.state === 'end') nextEnd();
  else if (game.state === 'over') newMatch();
});
window.addEventListener('mouseup', () => {
  game.mouse.down = false;
  if (game.state === 'charging' && !game.paused)
    launch('red', game.aimAngle, game.power, game.spin);
});
const keys = {};
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  ensureAudio();
  if (e.key === 'q' || e.key === 'Q') game.spin = -1;
  if (e.key === 'e' || e.key === 'E') game.spin = 1;
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') game.paused = !game.paused;
  if (e.key === 'r' || e.key === 'R') newMatch();
  if (e.key === ' ' && game.state === 'aim' && !game.paused) {
    game.state = 'charging'; game.power = 0; game.powerDir = 1; e.preventDefault();
  }
  if (e.key === 'Enter' && game.state === 'end') nextEnd();
});
window.addEventListener('keyup', e => {
  keys[e.key.toLowerCase()] = false;
  if (e.key === ' ' && game.state === 'charging' && !game.paused)
    launch('red', game.aimAngle, game.power, game.spin);
});

// ---------- update ----------
function update(dt) {
  if (game.paused || game.frozen) return;
  game.aimAngle = Math.atan2(game.mouse.y - SHEET.centreY,
                             Math.max(60, game.mouse.x - SHEET.hackX));
  if (game.state === 'charging') {
    game.power += game.powerDir * dt * 85;
    if (game.power > 100) { game.power = 100; game.powerDir = -1; }
    if (game.power < 0) { game.power = 0; game.powerDir = 1; }
  }
  if (game.state === 'aiwait') {
    game.aiTimer -= dt;
    if (game.aiTimer <= 0) {
      const plan = planAiShot(game.stones, rng, stonesLeft('blue'));
      banner(plan.kind === 'takeout' ? 'Lawan: TAKE-OUT!' : 'Lawan: draw ke house', 1500);
      launch('blue', plan.angle, plan.power, plan.spin);
    }
  }
  if (game.state === 'sliding' && game.active) {
    const playerStone = game.active.team === 'red';
    game.sweeping = playerStone
      ? (game.mouse.down || keys['s'])
      : game.aiSweeps;
    const before = game.stones.map(s => Math.hypot(s.vx, s.vy));
    const stillMoving = stepAllStones(game.stones, dt, game.sweeping ? game.active : null);
    game.stones.forEach((s, i) => {
      if (s !== game.active && before[i] < 5 && Math.hypot(s.vx, s.vy) > 20) {
        game.touched = true;
        if (performance.now() - game.lastClack > 90) {
          clack(Math.hypot(s.vx, s.vy)); game.lastClack = performance.now();
        }
      }
    });
    const speed = Math.hypot(game.active.vx, game.active.vy);
    setRumble(speed / 4200);
    if (game.sweeping && speed > 30) {
      const ux = game.active.vx / speed, uy = game.active.vy / speed;
      game.trail.push({ x: game.active.x + ux * 44, y: game.active.y + uy * 44, life: 1 });
      game.swishTimer -= dt;
      if (game.swishTimer <= 0) { swish(); game.swishTimer = 0.34; }
    }
    if (!stillMoving) finishThrow();
  }
  for (const t of game.trail) t.life -= dt * 0.16;
  game.trail = game.trail.filter(t => t.life > 0);
}

// Predicted path for the aim guide: simulate a ghost stone on clean ice.
function predictedPath() {
  const ghost = makeStone('red', SHEET.hackX, SHEET.centreY);
  throwStone(ghost, game.aimAngle, Math.max(game.power, 62), game.spin);
  const pts = [];
  for (let i = 0; i < 340 && ghost.moving; i++) {
    stepStone(ghost, 1 / 60, false);
    if (i % 9 === 0) pts.push({ x: ghost.x, y: ghost.y });
  }
  pts.push({ x: ghost.x, y: ghost.y, end: true });
  return pts;
}

// ---------- drawing ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawHud() {
  ctx.fillStyle = '#0b2239';
  ctx.fillRect(0, 0, W, 96);
  ctx.fillStyle = '#ffb703';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SAPU ES', 28, 58);
  ctx.fillStyle = '#cfe8ff';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText('tropical curling', 30, 84);
  // End + hammer, huge
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(`END ${game.end} / ${ENDS}`, 470, 60);
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillStyle = game.hammer === 'red' ? '#ff8a80' : '#8fc3ff';
  ctx.fillText(`HAMMER: ${game.hammer === 'red' ? 'KAMU' : 'LAWAN'}`, 470, 88);
  // Score, huge
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillStyle = RED;
  ctx.fillText(String(game.score.red), 800, 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText('—', 862, 62);
  ctx.fillStyle = '#5aa2ff';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText(String(game.score.blue), 928, 66);
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillStyle = '#ff8a80'; ctx.fillText('KAMU', 800, 90);
  ctx.fillStyle = '#8fc3ff'; ctx.fillText('LAWAN', 928, 90);
  // Stones left as pips
  for (let i = 0; i < STONES_PER_END; i++) {
    ctx.beginPath(); ctx.arc(1030 + i * 34, 38, 12, 0, 7);
    ctx.fillStyle = i < stonesLeft('red') ? RED : '#33506e'; ctx.fill();
    ctx.beginPath(); ctx.arc(1030 + i * 34, 72, 12, 0, 7);
    ctx.fillStyle = i < stonesLeft('blue') ? BLUE : '#33506e'; ctx.fill();
  }
  ctx.fillStyle = '#cfe8ff';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('stones left', 1246, 90);
}

function drawSheet() {
  const grad = ctx.createLinearGradient(0, SHEET.top, 0, SHEET.bottom);
  grad.addColorStop(0, '#eaf6ff');
  grad.addColorStop(0.5, '#d7ecfd');
  grad.addColorStop(1, '#c3e2fa');
  ctx.fillStyle = '#7fb6dd';
  ctx.fillRect(0, 96, W, H - 96);
  roundRect(SHEET.left - 14, SHEET.top - 14,
            SHEET.right - SHEET.left + 28, SHEET.bottom - SHEET.top + 28, 26);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
  // Pebble sparkle, deterministic
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 260; i++) {
    const x = SHEET.left + ((i * 173) % (SHEET.right - SHEET.left));
    const y = SHEET.top + ((i * 271) % (SHEET.bottom - SHEET.top));
    ctx.fillRect(x, y, 3, 3);
  }
  // Centre + tee lines
  ctx.strokeStyle = 'rgba(22,104,216,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(SHEET.left, SHEET.centreY);
  ctx.lineTo(SHEET.right, SHEET.centreY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(SHEET.houseX, SHEET.top);
  ctx.lineTo(SHEET.houseX, SHEET.bottom); ctx.stroke();
  // Hog line
  ctx.strokeStyle = RED; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(SHEET.hogX, SHEET.top);
  ctx.lineTo(SHEET.hogX, SHEET.bottom); ctx.stroke();
  ctx.fillStyle = RED; ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOG LINE', SHEET.hogX, SHEET.bottom - 12);
  // Hack
  ctx.fillStyle = '#123a5c';
  roundRect(SHEET.hackX - 34, SHEET.centreY - 30, 16, 60, 6); ctx.fill();
  // House rings: blue, white, red, button
  const rings = [[SHEET.houseR, BLUE], [104, '#ffffff'], [58, RED], [17, '#ffffff']];
  for (const [r, colour] of rings) {
    ctx.beginPath(); ctx.arc(SHEET.houseX, SHEET.houseY, r, 0, 7);
    ctx.fillStyle = colour; ctx.fill();
    ctx.strokeStyle = 'rgba(11,34,57,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.fillStyle = '#0b2239';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('HOUSE', SHEET.houseX, SHEET.houseY - SHEET.houseR - 12);
}

function drawTrail() {
  for (const t of game.trail) {
    ctx.beginPath();
    ctx.ellipse(t.x, t.y, 30, 13, 0, 0, 7);
    ctx.fillStyle = `rgba(255,255,255,${0.75 * t.life})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(90,160,220,${0.5 * t.life})`;
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(t.x - 26, t.y + i * 5);
      ctx.lineTo(t.x + 26, t.y + i * 5 - 4);
      ctx.stroke();
    }
  }
}

function drawStone(s) {
  ctx.beginPath();
  ctx.ellipse(s.x + 4, s.y + 6, SHEET.stoneR, SHEET.stoneR * 0.92, 0, 0, 7);
  ctx.fillStyle = 'rgba(11,34,57,0.25)'; ctx.fill();
  const grad = ctx.createRadialGradient(s.x - 7, s.y - 8, 4, s.x, s.y, SHEET.stoneR);
  grad.addColorStop(0, '#f4f8fb');
  grad.addColorStop(0.65, '#b9c9d6');
  grad.addColorStop(1, '#7e97ab');
  ctx.beginPath(); ctx.arc(s.x, s.y, SHEET.stoneR, 0, 7);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = '#49657c'; ctx.lineWidth = 2.5; ctx.stroke();
  // Coloured handle, rotated by spin
  ctx.save();
  ctx.translate(s.x, s.y); ctx.rotate(s.angle);
  ctx.fillStyle = s.team === 'red' ? RED : BLUE;
  roundRect(-15, -6, 30, 12, 6); ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, 7);
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.restore();
}

function drawSweepers() {
  if (!game.active || !game.sweeping) return;
  const s = game.active;
  const speed = Math.hypot(s.vx, s.vy) || 1;
  const ux = s.vx / speed, uy = s.vy / speed;
  for (const side of [-1, 1]) {
    const bx = s.x + ux * 52 - uy * side * 30;
    const by = s.y + uy * 52 + ux * side * 30;
    // brush with bristles on the ice ahead of the stone
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(bx, by - 34); ctx.lineTo(bx - ux * 16, by + 6); ctx.stroke();
    ctx.fillStyle = '#ffb703';
    roundRect(bx - ux * 16 - 24, by + 2, 48, 13, 5); ctx.fill();
    // sweeper figure
    ctx.beginPath(); ctx.arc(bx, by - 46, 13, 0, 7);
    ctx.fillStyle = s.team === 'red' ? RED : BLUE; ctx.fill();
    ctx.strokeStyle = '#0b2239'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(bx, by - 34); ctx.lineTo(bx, by - 8); ctx.stroke();
  }
  ctx.fillStyle = '#0b2239';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SWEEP!', s.x, s.y - 92);
}

function drawAim() {
  if (game.state !== 'aim' && game.state !== 'charging') return;
  const pts = predictedPath();
  ctx.fillStyle = 'rgba(229,50,45,0.85)';
  for (const p of pts) {
    ctx.beginPath(); ctx.arc(p.x, p.y, p.end ? 10 : 5, 0, 7); ctx.fill();
  }
  const ghost = makeStone('red', SHEET.hackX, SHEET.centreY);
  drawStone(ghost);
  // Power meter
  const x = 330, y = 682, w = 620, h = 24;
  ctx.fillStyle = 'rgba(11,34,57,0.85)';
  roundRect(x - 8, y - 8, w + 16, h + 16, 12); ctx.fill();
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#2ecc71'); grad.addColorStop(0.62, '#ffb703');
  grad.addColorStop(1, RED);
  ctx.fillStyle = grad;
  roundRect(x, y, Math.max(8, w * game.power / 100), h, 8); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(game.state === 'charging' ? `WEIGHT ${Math.round(game.power)}`
                                         : 'HOLD mouse / SPACE = weight · release = throw',
               x + w / 2, y + 19);
  // Draw / take-out zone labels on the meter
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillStyle = '#0b2239';
  ctx.fillText('DRAW', x + w * 0.66, y - 16);
  ctx.fillText('TAKE-OUT', x + w * 0.93, y - 16);
  // Spin buttons
  for (const [bx, label, spin] of [[24, '◀ CURL Q', -1], [118, 'CURL E ▶', 1]]) {
    ctx.fillStyle = game.spin === spin ? '#ffb703' : 'rgba(11,34,57,0.85)';
    roundRect(bx, 678, 88, 34, 9); ctx.fill();
    ctx.fillStyle = game.spin === spin ? '#0b2239' : '#ffffff';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(label, bx + 44, 700);
  }
}

function drawBannerAndPanels() {
  if (game.banner && performance.now() < game.bannerUntil &&
      game.state !== 'end' && game.state !== 'over') {
    ctx.fillStyle = 'rgba(11,34,57,0.88)';
    roundRect(340, 108, 600, 52, 14); ctx.fill();
    ctx.fillStyle = '#ffb703';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(game.banner, 640, 143);
  }
  if (game.state === 'sliding' && game.active && game.active.team === 'red' && !game.sweeping) {
    ctx.fillStyle = 'rgba(11,34,57,0.85)';
    roundRect(420, 678, 440, 34, 10); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOLD mouse / S = SWEEP the ice ahead', 640, 701);
  }
  if (game.state === 'end' || game.state === 'over') {
    const last = game.endScores[game.endScores.length - 1];
    ctx.fillStyle = 'rgba(11,34,57,0.92)';
    roundRect(330, 196, 620, 330, 22); ctx.fill();
    ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 4; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb703';
    ctx.font = '900 44px system-ui, sans-serif';
    ctx.fillText(game.state === 'over'
      ? (game.score.red > game.score.blue ? 'KAMU MENANG!' : 'LAWAN MENANG')
      : `END ${game.end} SELESAI`, 640, 262);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(last && last.team
      ? `${last.team === 'red' ? 'KAMU' : 'LAWAN'} +${last.points} poin`
      : 'Blank end — no score', 640, 312);
    ctx.font = '900 76px system-ui, sans-serif';
    ctx.fillStyle = RED; ctx.fillText(String(game.score.red), 520, 402);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 48px system-ui, sans-serif';
    ctx.fillText('—', 640, 392);
    ctx.fillStyle = '#5aa2ff'; ctx.font = '900 76px system-ui, sans-serif';
    ctx.fillText(String(game.score.blue), 760, 402);
    ctx.fillStyle = '#cfe8ff';
    ctx.font = '700 22px system-ui, sans-serif';
    const rows = game.endScores.map((r, i) =>
      `End ${i + 1}: ${r.team ? (r.team === 'red' ? 'KAMU' : 'LAWAN') + ' +' + r.points : 'blank'}`).join('   ');
    ctx.fillText(rows, 640, 448);
    ctx.fillStyle = '#ffb703';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillText(game.state === 'over' ? 'Click / R = main lagi'
                                       : `Click = END ${game.end + 1} · HAMMER: ${game.hammer === 'red' ? 'KAMU' : 'LAWAN'}`,
                 640, 496);
  }
  if (game.paused) {
    ctx.fillStyle = 'rgba(11,34,57,0.75)';
    ctx.fillRect(0, 96, W, H - 96);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to resume', 640, 420);
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawHud();
  drawSheet();
  drawTrail();
  drawAim();
  for (const s of game.stones) drawStone(s);
  drawSweepers();
  drawBannerAndPanels();
}

// ---------- deterministic screenshot states (?shot=aim|slide|sweep|score) ----------
function place(team, x, y, angle = 0.6) {
  const s = makeStone(team, x, y); s.angle = angle; game.stones.push(s); return s;
}
function setupShot(name) {
  game.frozen = true;
  game.end = 2; game.hammer = 'red';
  game.score = { red: 3, blue: 2 };
  game.thrown = { red: 3, blue: 3 };
  if (name === 'aim') {
    place('blue', 1006, 352); place('red', 1064, 430);
    place('blue', 948, 448); place('red', 838, 330);
    game.state = 'charging'; game.power = 68; game.spin = 1;
    game.aimAngle = Math.atan2(352 - SHEET.centreY, 1006 - SHEET.hackX);
    banner('END 2 — HAMMER: KAMU', 999999);
  } else if (name === 'slide' || name === 'sweep') {
    place('blue', 1006, 352); place('red', 1064, 430); place('blue', 948, 448);
    const s = place('red', 660, 372, 0.9);
    s.vx = 330; s.vy = -26; s.spin = 1; s.moving = true;
    game.active = s; game.sweeping = true; game.state = 'sliding';
    for (let i = 0; i < 16; i++)
      game.trail.push({ x: 716 - i * 26, y: 366 + i * 2.4, life: 1 - i * 0.045 });
    banner('SWEEP! Brush trail on the ice', 999999);
  } else if (name === 'score') {
    place('red', 1022, 378); place('red', 1078, 420); place('blue', 976, 438);
    place('blue', 1108, 338); place('red', 930, 318); place('blue', 856, 470);
    game.thrown = { red: 6, blue: 6 };
    game.endScores = [{ team: 'red', points: 2 }, { team: 'red', points: 1 }];
    game.state = 'end';
  }
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) setupShot(shot); else newMatch();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
