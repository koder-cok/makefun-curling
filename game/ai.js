// Sapu Es opponent: picks a draw or a take-out the way a skip would.
// Draws aim to sit in the house; take-outs aim at the player's counting
// stone with extra weight. A seeded error keeps it beatable but honest.

import { SHEET, distanceToButton, inHouse } from './physics.js';

export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function bestStoneOf(stones, team) {
  const mine = stones.filter(s => s.team === team && inHouse(s));
  if (!mine.length) return null;
  return mine.sort((a, b) => distanceToButton(a) - distanceToButton(b))[0];
}

// Returns {angle, power, spin, kind} for the AI's next throw.
export function planAiShot(stones, rng, stonesLeft) {
  const playerBest = bestStoneOf(stones, 'red');
  const aiBest = bestStoneOf(stones, 'blue');
  const playerCounting = playerBest &&
    (!aiBest || distanceToButton(playerBest) < distanceToButton(aiBest));
  const err = () => (rng() + rng() - 1) * 0.016; // ~±0.9 degrees, bell-ish

  if (playerCounting && rng() < 0.78) {
    // Take-out: hit the counting stone full enough to remove it.
    const dx = playerBest.x - SHEET.hackX;
    const dy = playerBest.y - SHEET.centreY;
    return {
      kind: 'takeout',
      angle: Math.atan2(dy, dx) + err(),
      power: 88 + rng() * 10,
      spin: rng() < 0.5 ? -0.4 : 0.4,
    };
  }
  // Draw: aim a touch wide of the button so curl brings it in, or tuck
  // behind a guard when the house is already friendly.
  const guard = stones.find(s => s.team === 'blue' && !inHouse(s) && s.x > SHEET.hogX);
  const targetY = SHEET.houseY + (rng() - 0.5) * 90;
  const spin = targetY < SHEET.houseY ? 0.8 : -0.8;
  const aimY = guard ? guard.y + (targetY > guard.y ? 34 : -34) : targetY - spin * 46;
  const dx = SHEET.houseX - SHEET.hackX;
  const dy = aimY - SHEET.centreY;
  // Weight matched to a draw that dies in the house, with honest error;
  // late in the end the AI plays a touch heavier to avoid coming up short.
  const lateBoost = stonesLeft <= 2 ? 3 : 0;
  return {
    kind: 'draw',
    angle: Math.atan2(dy, dx) + err(),
    power: 63 + rng() * 7 + lateBoost,
    spin,
  };
}
