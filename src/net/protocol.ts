/**
 * The complete wire contract: four message types and the snapshot codec.
 *
 * No zod on the wire — peers are trusted, and per-packet validation at 60 Hz is not worth it.
 * zod guards content only. Messages travel as plain objects over PeerJS's default `binary`
 * serialization, which msgpack-encodes them and auto-chunks past 16300 bytes.
 *
 * `encodeSnap` / `decodeSnap` are the ONLY functions that know the tuple layout, so a binary
 * codec could replace them later without touching sim, game or render code.
 */

import type { Bullet, PlayerId, Ship, Team, World, WorldView } from '../core/types';
import type { MatchState } from '../game/match';

export type ShipTuple = [
  id: number,
  x: number,
  y: number,
  rot: number,
  vx: number,
  vy: number,
  hp: number,
  k: number,
];

export type BulletTuple = [
  id: number,
  x: number,
  y: number,
  vx: number,
  vy: number,
  owner: number,
  r: number,
];

export type Snap = {
  t: 'snap';
  tick: number;
  /** `ack[pid]` = the highest `input.seq` the host has consumed. The whole basis of prediction. */
  ack: Record<number, number>;
  ships: ShipTuple[];
  bullets: BulletTuple[];
};

export type Msg =
  // peer -> host
  | { t: 'hello'; name: string } // once, after the channel opens
  | { t: 'input'; seq: number; k: number } // every sim tick, 60 Hz
  | { t: 'pick'; mid: string } // during roundEnd
  // host -> peer
  | Snap // every SNAP_EVERY ticks, 20 Hz
  | { t: 'match'; you: number; s: MatchState }; // on every MatchState change

/** Quantise a pixel-space quantity to 0.1. */
const q = (v: number) => Math.round(v * 10) / 10;

/**
 * `rot` is deliberately NOT quantised. A 0.1 rad grid is 5.7 degrees — larger than a single
 * tick of turning (`turnRate * DT` = 0.06 rad) — so snapping it every snapshot would make the
 * local player's aim visibly stutter after each prediction reset. Angles are cheap; keep them.
 */
export function encodeSnap(w: World, ack: Record<number, number>): Snap {
  const ships: ShipTuple[] = [];
  for (const s of w.ships) {
    ships.push([s.id, q(s.x), q(s.y), s.rot, q(s.vx), q(s.vy), q(s.hp), s.k]);
  }
  const bullets: BulletTuple[] = [];
  for (const b of w.bullets) {
    bullets.push([b.id, q(b.x), q(b.y), q(b.vx), q(b.vy), b.owner, q(b.r)]);
  }
  return { t: 'snap', tick: w.tick, ack, ships, bullets };
}

/**
 * Rebuild a render-only `WorldView`. Team never crosses the wire because it cannot change
 * mid-round; it is filled from `teamOf`, derived on the peer from `MatchState.players`.
 *
 * Fields the renderer never reads (`Ship.cool`, and a bullet's `dmg`/`life`/`bounces`/
 * `explode`/`stick`/`homing`) get harmless defaults — a peer never simulates, so nothing
 * downstream consumes them. `stuck` is derived rather than sent: a mine is the only bullet
 * with zero velocity.
 */
export function decodeSnap(s: Snap, teamOf: (id: PlayerId) => Team): WorldView {
  const ships: Ship[] = [];
  for (const [id, x, y, rot, vx, vy, hp, k] of s.ships) {
    ships.push({ id, team: teamOf(id), x, y, vx, vy, rot, hp, cool: 0, k });
  }
  const bullets: Bullet[] = [];
  for (const [id, x, y, vx, vy, owner, r] of s.bullets) {
    bullets.push({
      id,
      owner,
      team: teamOf(owner),
      x,
      y,
      vx,
      vy,
      r,
      dmg: 0,
      life: 1,
      bounces: 0,
      explode: 0,
      stick: 0,
      homing: 0,
      stuck: vx === 0 && vy === 0,
    });
  }
  return { ships, bullets };
}
