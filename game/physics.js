// Sapu Es physics: sliding stones, curl, sweeping, collisions, scoring.
// Pure functions over plain stone objects so the same rules can be tested
// headlessly: a stone is {x, y, vx, vy, spin, team, moving}.

export const SHEET = {
  left: 60, right: 1220, top: 118, bottom: 664,
  hackX: 168, centreY: 391,
  houseX: 1032, houseY: 391, houseR: 148,
  hogX: 742, backX: 1196,
  stoneR: 22,
};

export const FRICTION = 62;        // px/s^2 on unswept ice
export const SWEPT_FRICTION = 52;  // px/s^2 while the brush works ahead
export const CURL = 13;            // lateral px/s^2 at full spin, fresh stone
export const STOP_SPEED = 4;

export function makeStone(team, x, y) {
  return { x, y, vx: 0, vy: 0, spin: 0, team, moving: false, swept: false, angle: 0 };
}

export function throwStone(stone, angle, power, spin) {
  // Weight matched to the sheet: power ~65 dies in the house (864 px
  // from the hack), power 90+ is take-out weight through the house.
  const speed = 120 + power * 3.2; // power 0..100 -> 120..440 px/s
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin; // -1 curls up-screen, +1 curls down-screen
  stone.moving = true;
  return stone;
}

// One physics step. `sweeping` is true while the brush is working the ice
// ahead of this stone: friction drops and the curl straightens a little.
export function stepStone(stone, dt, sweeping) {
  if (!stone.moving) return stone;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= STOP_SPEED) { stone.vx = 0; stone.vy = 0; stone.moving = false; return stone; }
  const ux = stone.vx / speed, uy = stone.vy / speed;
  // Curl: lateral acceleration, strongest while the stone is fresh and
  // fading as it slows, exactly when a real stone bends most visibly
  // relative to its remaining travel.
  const curlAccel = stone.spin * CURL * Math.min(1, speed / 260) * (sweeping ? 0.55 : 1);
  stone.vx += -uy * curlAccel * dt;
  stone.vy += ux * curlAccel * dt;
  const friction = sweeping ? SWEPT_FRICTION : FRICTION;
  const newSpeed = Math.max(0, speed - friction * dt);
  const scale = speed > 0 ? newSpeed / speed : 0;
  stone.vx *= scale; stone.vy *= scale;
  stone.x += stone.vx * dt;
  stone.y += stone.vy * dt;
  stone.angle += stone.spin * dt * 1.6;
  stone.swept = sweeping;
  if (newSpeed <= STOP_SPEED) { stone.vx = 0; stone.vy = 0; stone.moving = false; }
  return stone;
}

// Equal-mass elastic collision with a little energy loss: a take-out
// transfers almost all momentum to the struck stone.
export function collideStones(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = SHEET.stoneR * 2;
  if (dist === 0 || dist >= minDist) return false;
  const nx = dx / dist, ny = dy / dist;
  const overlap = (minDist - dist) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const relVx = a.vx - b.vx, relVy = a.vy - b.vy;
  const along = relVx * nx + relVy * ny;
  if (along <= 0) return true;
  const restitution = 0.92;
  const impulse = along * (1 + restitution) / 2;
  a.vx -= impulse * nx; a.vy -= impulse * ny;
  b.vx += impulse * nx; b.vy += impulse * ny;
  b.spin = a.spin * 0.4;
  a.moving = Math.hypot(a.vx, a.vy) > STOP_SPEED;
  b.moving = Math.hypot(b.vx, b.vy) > STOP_SPEED;
  return true;
}

export function stepAllStones(stones, dt, sweptStone) {
  for (const s of stones) stepStone(s, dt, s === sweptStone);
  for (let i = 0; i < stones.length; i++)
    for (let j = i + 1; j < stones.length; j++)
      collideStones(stones[i], stones[j]);
  return stones.some(s => s.moving);
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.houseX, stone.y - SHEET.houseY);
}

export function inHouse(stone) {
  return distanceToButton(stone) <= SHEET.houseR + SHEET.stoneR;
}

export function outOfPlay(stone) {
  return stone.x > SHEET.backX + SHEET.stoneR ||
         stone.y < SHEET.top - SHEET.stoneR ||
         stone.y > SHEET.bottom + SHEET.stoneR ||
         stone.x < SHEET.left - SHEET.stoneR;
}

// Curling scoring: only the team with the stone closest to the button
// scores, one point per stone closer than the opponent's best.
export function scoreEnd(stones) {
  const inPlay = stones.filter(inHouse)
    .map(s => ({ team: s.team, d: distanceToButton(s) }))
    .sort((a, b) => a.d - b.d);
  if (!inPlay.length) return { team: null, points: 0, counting: [] };
  const winner = inPlay[0].team;
  const counting = [];
  for (const s of inPlay) {
    if (s.team !== winner) break;
    counting.push(s);
  }
  return { team: winner, points: counting.length, counting };
}

// A stone that stops before the hog line without touching another stone
// is removed, as in the real game.
export function shortOfHog(stone, touchedAny) {
  return !touchedAny && stone.x + SHEET.stoneR < SHEET.hogX;
}
