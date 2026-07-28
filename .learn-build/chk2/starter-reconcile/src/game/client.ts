import { ARENA } from 'core/constants';
import type { Stats } from 'core/constants';
import { IN_FIRE, has } from 'core/input';
import type { Input } from 'core/input';
import { angleDelta } from 'core/math';
import { pushInput, replay } from 'game/predict';
import type { History } from 'game/predict';
import type { Session } from 'game/session';
import type { Net } from 'net/loopback';
import { decodeSnap } from 'net/protocol';
import { blend } from 'render/blend';
import { KIND_SHIP } from 'sim/object';
import type { GameObject } from 'sim/object';
import { Ship } from 'sim/ship';
import { newScore } from 'sim/score';
import type { Score } from 'sim/score';
import { capture, copyInto, newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';
import { World } from 'sim/world';
import type { SimEvent } from 'sim/world';

export const INTERP_DELAY_MS = 110;
export const SNAP_BUFFER_MAX = 16;
export const CORRECTION_DECAY = 0.82;
export const HARD_SNAP_DIST = 120;

const HISTORY_MAX = 120;

type Frame = { at: number; view: RenderView };

export function createPeerSession(
  stats: Stats,
  net: Net,
  dt: number,
  now: () => number,
): Session & { frames(): number } {
  const w = new World(stats);
  const ring: Frame[] = [];
  const history: History = [];
  const out = newRenderView();
  const sc = newScore();
  const local: SimEvent[] = [];
  const scratch: GameObject[] = [];

  const predicted = new Ship();
  predicted.x = ARENA.w / 2;
  predicted.y = ARENA.h / 2;
  predicted.hp = stats.hpMax;
  predicted.hpMax = stats.hpMax;
  predicted.radius = stats.radius;

  let ownId = 0;
  let seq = 0;
  let lastTick = -1;
  let offX = 0;
  let offY = 0;
  let offRot = 0;

  // TODO on a snapshot:
  // TODO   ignore it when its tick is not newer than the newest you have applied
  // TODO   remember what is CURRENTLY on screen (predicted + offset)
  // TODO   decodeSnap into the peer world
  // TODO   rebuild `predicted` from the authoritative ship, then replay(history, s.ack)
  // TODO   drop acknowledged history
  // TODO   the new offset is (what was shown) - (where the prediction now is)
  // TODO   beyond HARD_SNAP_DIST, zero the offset instead of smoothing it
  // TODO   stamp a ring slot with now() and capture into it, reusing the oldest of 16
  net.onMsg = () => {};
  void decodeSnap;
  void capture;
  void replay;
  void angleDelta;
  void KIND_SHIP;
  void scratch;
  void ring;
  void lastTick;

  return {
    tick(k: Input): void {
      // TODO: clear last tick's local events, bump seq, push it into history, send it
      // TODO: step the predicted ship, and on a fresh trigger record a predicted 'fire'
      void k;
      void seq;
      void pushInput;
      void HISTORY_MAX;
      void predicted;
      void has;
      void IN_FIRE;
      void local;
      void sc;
      void dt;
      void stats;
      void net;
    },

    view(): RenderView {
      // TODO: decay offX/offY/offRot by CORRECTION_DECAY, snapping tiny values to exactly 0
      // TODO: find the two ring frames bracketing now() - INTERP_DELAY_MS and blend them
      // TODO: with no bracketing pair, HOLD the newest — never extrapolate
      // TODO: finally overwrite the own-ship record with predicted + the decaying offset
      void blend;
      void copyInto;
      void ownId;
      void INTERP_DELAY_MS;
      void CORRECTION_DECAY;
      void HARD_SNAP_DIST;
      void SNAP_BUFFER_MAX;
      void offX;
      void offY;
      void offRot;
      void now;
      return out;
    },

    events(): readonly SimEvent[] {
      return local;
    },

    score(): Score {
      return sc;
    },

    frames(): number {
      return ring.length;
    },
  };
}
