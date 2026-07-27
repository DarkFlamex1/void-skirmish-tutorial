import { ARENA, BASE_STATS, SPREAD_RAD, WALL_BOUNCE } from '../core/constants';
import type { Stats } from '../core/constants';
import { clamp, overlaps, turnToward } from '../core/math';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from '../core/types';
import type { Bullet, Input, PlayerId, Ship, World } from '../core/types';
import { resolveStats } from '../core/stats';
import type { ModifierPool } from '../content/schema';
import type { Player } from '../game/match';

/**
 * Pure ship kinematics: turn, thrust, drag, speed clamp, integrate, wall bounce, cooldown.
 *
 * Shared verbatim by the host sim and by peer prediction, and it deliberately never touches
 * `World.bullets` — firing lives in `tryFire`, reachable only from `stepWorld`. That split is the
 * only reason a peer can replay its own inputs through this function without spawning ghost
 * bullets the host never authorised.
 */
export function stepShip(s: Ship, k: Input, st: Stats, dt: number): void {
  s.k = k;
  if (s.hp <= 0) {
    s.cool = 0;
    return;
  }

  s.rot += (((k & IN_RIGHT) !== 0 ? 1 : 0) - ((k & IN_LEFT) !== 0 ? 1 : 0)) * st.turnRate * dt;

  if ((k & IN_THRUST) !== 0) {
    s.vx += Math.cos(s.rot) * st.thrust * dt;
    s.vy += Math.sin(s.rot) * st.thrust * dt;
  }

  const d = 1 - st.drag * dt;
  s.vx *= d;
  s.vy *= d;

  const sp = Math.hypot(s.vx, s.vy);
  if (sp > st.maxSpeed) {
    const f = st.maxSpeed / sp;
    s.vx *= f;
    s.vy *= f;
  }

  s.x += s.vx * dt;
  s.y += s.vy * dt;

  // Position is clamped *before* the velocity flip, per axis, so a ship can neither tunnel
  // through a wall nor stick to one.
  if (s.x < st.radius) {
    s.x = st.radius;
    s.vx = -s.vx * WALL_BOUNCE;
  } else if (s.x > ARENA.w - st.radius) {
    s.x = ARENA.w - st.radius;
    s.vx = -s.vx * WALL_BOUNCE;
  }
  if (s.y < st.radius) {
    s.y = st.radius;
    s.vy = -s.vy * WALL_BOUNCE;
  } else if (s.y > ARENA.h - st.radius) {
    s.y = ARENA.h - st.radius;
    s.vy = -s.vy * WALL_BOUNCE;
  }

  s.cool = Math.max(0, s.cool - dt);
}

/**
 * Spawns `st.bulletCount` bullets from the ship's nose. Host-only by construction: it is private
 * and only `stepWorld` calls it.
 */
function tryFire(w: World, s: Ship, st: Stats): void {
  if (s.cool > 0) return;
  s.cool = st.fireCooldown;

  const n = st.bulletCount;
  const off = st.radius + st.bulletRadius + 1;
  const nx = s.x + Math.cos(s.rot) * off;
  const ny = s.y + Math.sin(s.rot) * off;

  for (let i = 0; i < n; i++) {
    const a = s.rot + SPREAD_RAD * (i - (n - 1) / 2);
    // Bullets do not inherit ship velocity: a fast ship can never outrun its own shots.
    // Each bullet copies the shooter's resolved stats now, so bullet behaviour never looks the
    // owner up again and a bullet outlives modifier changes.
    w.bullets.push({
      id: w.nextBulletId++,
      owner: s.id,
      team: s.team,
      x: nx,
      y: ny,
      vx: Math.cos(a) * st.bulletSpeed,
      vy: Math.sin(a) * st.bulletSpeed,
      r: st.bulletRadius,
      dmg: st.bulletDamage,
      life: st.bulletLifetime,
      bounces: st.bulletBounces,
      explode: st.explodeRadius,
      stick: st.stickyDuration,
      homing: st.homing,
      stuck: false,
    });
  }
}

/** Nearest enemy ship with hp left, by squared distance. `null` when there is none. */
function nearestEnemy(w: World, b: Bullet): Ship | null {
  let best: Ship | null = null;
  let bestD = Infinity;
  for (const s of w.ships) {
    if (s.hp <= 0 || s.team === b.team) continue;
    const dx = s.x - b.x;
    const dy = s.y - b.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function stepBullets(w: World, dt: number): void {
  for (const b of w.bullets) {
    b.life -= dt;
    // Mines do not move, but they do expire and they still collide.
    if (b.stuck) continue;

    if (b.homing > 0) {
      const t = nearestEnemy(w, b);
      if (t !== null) {
        const sp = Math.hypot(b.vx, b.vy);
        const a = turnToward(
          Math.atan2(b.vy, b.vx),
          Math.atan2(t.y - b.y, t.x - b.x),
          b.homing * dt,
        );
        b.vx = Math.cos(a) * sp;
        b.vy = Math.sin(a) * sp;
      }
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    const hitL = b.x < b.r;
    const hitR = b.x > ARENA.w - b.r;
    const hitT = b.y < b.r;
    const hitB = b.y > ARENA.h - b.r;
    if (!(hitL || hitR || hitT || hitB)) continue;

    if (b.bounces > 0) {
      b.bounces--;
      // No restitution for bullets: they bounce at full speed.
      if (hitL) {
        b.x = b.r;
        b.vx = -b.vx;
      } else if (hitR) {
        b.x = ARENA.w - b.r;
        b.vx = -b.vx;
      }
      if (hitT) {
        b.y = b.r;
        b.vy = -b.vy;
      } else if (hitB) {
        b.y = ARENA.h - b.r;
        b.vy = -b.vy;
      }
    } else if (b.stick > 0) {
      b.x = clamp(b.x, b.r, ARENA.w - b.r);
      b.y = clamp(b.y, b.r, ARENA.h - b.r);
      b.vx = 0;
      b.vy = 0;
      b.life = b.stick;
      b.stuck = true;
    } else {
      b.life = 0;
    }
  }
}

function radiusOf(w: World, id: PlayerId): number {
  const st = w.stats[id];
  return st !== undefined ? st.radius : BASE_STATS.radius;
}

function collide(w: World): void {
  for (const b of w.bullets) {
    if (b.life <= 0) continue;
    for (const s of w.ships) {
      // No friendly fire, ever — including from explosions.
      if (s.hp <= 0 || s.id === b.owner || s.team === b.team) continue;
      if (!overlaps(b.x, b.y, b.r, s.x, s.y, radiusOf(w, s.id))) continue;

      s.hp = Math.max(0, s.hp - b.dmg);
      if (b.explode > 0) {
        for (const o of w.ships) {
          if (o === s || o.hp <= 0 || o.team === b.team) continue;
          if (overlaps(b.x, b.y, b.explode, o.x, o.y, radiusOf(w, o.id))) {
            o.hp = Math.max(0, o.hp - b.dmg * 0.5);
          }
        }
      }
      b.life = 0;
      break;
    }
  }
}

/**
 * Host-only: advances the whole world one fixed step. The order is load-bearing — collision
 * results depend on it. Ships never collide with each other; they pass through.
 */
export function stepWorld(w: World, inputs: ReadonlyMap<PlayerId, Input>, dt: number): void {
  for (const s of w.ships) stepShip(s, inputs.get(s.id) ?? 0, w.stats[s.id], dt);
  for (const s of w.ships) {
    if (s.hp > 0 && ((inputs.get(s.id) ?? 0) & IN_FIRE) !== 0) tryFire(w, s, w.stats[s.id]);
  }
  stepBullets(w, dt);
  collide(w);
  // One pass, no splice-during-iterate.
  w.bullets = w.bullets.filter((b) => b.life > 0);
  w.tick++;
}

/** Fresh world for a round: stats resolved once, ships at deterministic team spawns. */
export function createWorld(players: readonly Player[], pool: ModifierPool): World {
  const stats: Record<PlayerId, Stats> = {};
  const ships: Ship[] = [];
  const size: [number, number] = [0, 0];
  for (const p of players) size[p.team]++;
  const seen: [number, number] = [0, 0];

  for (const p of players) {
    const st = resolveStats(p.mods, pool);
    stats[p.id] = st;
    const i = seen[p.team]++;
    const n = size[p.team];
    ships.push({
      id: p.id,
      team: p.team,
      x: p.team === 0 ? ARENA.w * 0.18 : ARENA.w * 0.82,
      y: (ARENA.h * (i + 1)) / (n + 1),
      vx: 0,
      vy: 0,
      rot: p.team === 0 ? 0 : Math.PI,
      hp: st.hpMax,
      cool: 0,
      k: 0,
    });
  }

  return { tick: 0, ships, bullets: [], nextBulletId: 1, stats };
}
