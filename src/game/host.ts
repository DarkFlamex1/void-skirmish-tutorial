import {
  COUNTDOWN_MS,
  DRAW_PAUSE_MS,
  DT,
  MAX_PLAYERS,
  OFFER_COUNT,
  PICK_TIMEOUT_MS,
  ROUNDS,
  ROUND_TIMEOUT_MS,
  SNAP_EVERY,
} from '../core/constants';
import type { Stats } from '../core/constants';
import type { Input, PlayerId, Team, World, WorldView } from '../core/types';
import { readInput } from '../input';
import { resolveStats } from '../core/stats';
import { createWorld, stepWorld } from '../sim/step';
import type { ModifierPool } from '../content/schema';
import type { Net } from '../net/peer';
import type { Msg } from '../net/protocol';
import { encodeSnap } from '../net/protocol';
import {
  canStart,
  emptyState,
  makeOffers,
  matchWinnerOf,
  nextTeam,
  Phase,
  roundOutcome,
  timeoutOutcome,
} from './match';
import type { MatchState } from './match';

/**
 * The one interface both roles implement, so `main.ts` never branches on role after
 * construction. Optional members are host-only; the HUD hides a control when it is absent.
 */
export type Session = {
  id: PlayerId; // 0 on the host; -1 on a peer until the first `match` sets it from `you`
  readonly code: string; // room code, for the HUD to display
  tick(): void; // exactly one DT step
  view(): WorldView; // what to draw right now
  state(): MatchState;
  stats(): Record<PlayerId, Stats>; // resolved stats, for radius scaling in the renderer
  pick(mid: string): void; // HUD -> modifier choice
  start?(): void; // host only
  flipTeam?(pid: PlayerId): void; // host only; lobby row click
  toLobby?(): void; // host only; from matchEnd
  hostGone?: boolean; // peer only; set when the host's channel dies (no host migration)
};

export function createHostSession(
  net: Net,
  pool: ModifierPool,
  code: string,
  name: string,
): Session {
  const state: MatchState = emptyState(0);
  state.players.push({ id: 0, name, team: 0, mods: [] });

  let world: World = createWorld([], pool);
  let phaseMs = 0;
  let sinceSnap = 0;

  /** Newest input the host has accepted per peer; the `seq` doubles as the ack value. */
  const latest = new Map<PlayerId, { seq: number; k: Input }>();
  /** Modifier chosen this roundEnd, before it is folded into `player.mods`. */
  const picks = new Map<PlayerId, string>();
  const inputs = new Map<PlayerId, Input>();
  const ack: Record<PlayerId, number> = {};

  /**
   * Render stats, resolved from `players[].mods` exactly as `client.ts` does. `world.stats` is
   * the *simulation's* copy, deliberately frozen at `createWorld` for the whole round; between
   * the final pick and `matchEnd` the two would otherwise disagree and the host would draw ship
   * radii the peers do not.
   */
  let statsById: Record<PlayerId, Stats> = { 0: resolveStats([], pool) };

  /** The ONLY way `state` reaches peers. Never mutate `state` without ending here. */
  function commit(): void {
    state.v++;
    state.msLeft = Math.max(0, Math.round(phaseMs));
    statsById = {};
    for (const p of state.players) statsById[p.id] = resolveStats(p.mods, pool);
    for (const pid of net.clients()) net.send(pid, { t: 'match', you: pid, s: state });
  }

  const playerOf = (pid: PlayerId) => state.players.find((p) => p.id === pid);

  function freeId(): PlayerId {
    for (let i = 1; i < MAX_PLAYERS; i++) {
      if (!state.players.some((p) => p.id === i)) return i;
    }
    return -1;
  }

  function endRound(winner: Team | null): void {
    state.phase = Phase.RoundEnd;
    state.lastWinner = winner;
    if (winner !== null) state.wins[winner]++;
    state.offers = {};
    state.picked = [];
    picks.clear();
    if (winner !== null) {
      const loser = winner === 0 ? 1 : 0;
      for (const p of state.players) {
        if (p.team !== loser) continue;
        const offer = makeOffers(p, pool, OFFER_COUNT);
        if (offer.length > 0) state.offers[p.id] = offer;
      }
    }
    phaseMs = Object.keys(state.offers).length > 0 ? PICK_TIMEOUT_MS : DRAW_PAUSE_MS;
    commit();
  }

  function beginRound(round: number): void {
    state.round = round;
    state.phase = Phase.Countdown;
    state.offers = {};
    state.picked = [];
    picks.clear();
    latest.clear();
    world = createWorld(state.players, pool);
    phaseMs = COUNTDOWN_MS;
    commit();
  }

  function leaveRoundEnd(): void {
    for (const key of Object.keys(state.offers)) {
      const pid = Number(key);
      const offer = state.offers[pid];
      const mid = picks.get(pid) ?? offer[0];
      const p = playerOf(pid);
      if (p && mid) p.mods.push(mid);
    }
    // Someone left and a team is now empty: every remaining round would resolve on its first
    // tick. Abandon the match rather than blast through to a meaningless matchEnd.
    if (!canStart(state.players)) {
      toLobby();
      return;
    }
    if (state.round >= ROUNDS) {
      state.phase = Phase.MatchEnd;
      state.matchWinner = matchWinnerOf(state.wins);
      state.offers = {};
      state.picked = [];
      picks.clear();
      phaseMs = 0;
      commit();
      return;
    }
    beginRound(state.round + 1);
  }

  function toLobby(): void {
    state.phase = Phase.Lobby;
    state.round = 0;
    state.wins = [0, 0];
    state.offers = {};
    state.picked = [];
    state.lastWinner = null;
    state.matchWinner = null;
    for (const p of state.players) p.mods = [];
    picks.clear();
    latest.clear();
    world = createWorld([], pool);
    phaseMs = 0;
    commit();
  }

  function applyPick(from: PlayerId, mid: string): void {
    if (state.phase !== Phase.RoundEnd) return;
    if (!state.offers[from]?.includes(mid)) return;
    if (state.picked.includes(from)) return;
    picks.set(from, mid);
    state.picked.push(from);
    commit();
  }

  function dropPlayer(pid: PlayerId): void {
    const idx = state.players.findIndex((p) => p.id === pid);
    if (idx < 0) return;
    state.players.splice(idx, 1);
    world.ships = world.ships.filter((s) => s.id !== pid);
    delete world.stats[pid];
    delete state.offers[pid];
    delete ack[pid];
    state.picked = state.picked.filter((p) => p !== pid);
    picks.delete(pid);
    latest.delete(pid);
    // A now-empty team has no live ships, so the normal roundOutcome check resolves the round
    // for the other side on the next tick — no special case needed here. Whether the *match*
    // can continue is decided in `leaveRoundEnd`, once that banner has been shown.
    if (state.players.length < 2 && state.phase !== Phase.Lobby) {
      toLobby();
      return;
    }
    commit();
  }

  net.onMsg = (from: PlayerId, m: Msg): void => {
    switch (m.t) {
      case 'hello': {
        if (playerOf(from)) return;
        if (state.players.length >= MAX_PLAYERS) return;
        const id = from >= 0 ? from : freeId();
        if (id < 0) return;
        state.players.push({ id, name: m.name.slice(0, 16) || `Player ${id}`, team: nextTeam(state.players), mods: [] });
        commit();
        return;
      }
      case 'input': {
        if (m.seq > (latest.get(from)?.seq ?? 0)) latest.set(from, { seq: m.seq, k: m.k });
        return;
      }
      case 'pick': {
        applyPick(from, m.mid);
        return;
      }
      default:
        return; // snap / match are host->peer only
    }
  };

  net.onLeave = dropPlayer;

  function sendSnap(): void {
    for (const pid of net.clients()) ack[pid] = latest.get(pid)?.seq ?? 0;
    const snap = encodeSnap(world, ack);
    // Skip a backed-up client rather than queueing: a late snapshot is worse than none.
    for (const pid of net.clients()) if (net.ready(pid)) net.send(pid, snap);
  }

  function tick(): void {
    phaseMs -= DT * 1000;

    if (state.phase === Phase.Playing) {
      inputs.clear();
      inputs.set(0, readInput());
      for (const [pid, v] of latest) inputs.set(pid, v.k);
      stepWorld(world, inputs, DT);
    }

    if (state.phase === Phase.Playing || state.phase === Phase.Countdown) {
      if (++sinceSnap >= SNAP_EVERY) {
        sinceSnap = 0;
        sendSnap();
      }
    }

    switch (state.phase) {
      case Phase.Countdown: {
        if (phaseMs <= 0) {
          state.phase = Phase.Playing;
          phaseMs = ROUND_TIMEOUT_MS;
          commit();
        }
        return;
      }
      case Phase.Playing: {
        const o = roundOutcome(world, state.players);
        if (o.over) endRound(o.winner);
        else if (phaseMs <= 0) endRound(timeoutOutcome(world, state.players));
        return;
      }
      case Phase.RoundEnd: {
        // With no offers (a draw, or nothing left to unlock) `every` is vacuously true, which
        // would skip the DRAW_PAUSE_MS banner entirely — so an empty offer set waits out the
        // clock instead of resolving on the next tick.
        const ids = Object.keys(state.offers);
        const allPicked =
          ids.length > 0 && ids.every((key) => state.picked.includes(Number(key)));
        if (allPicked || phaseMs <= 0) leaveRoundEnd();
        return;
      }
      default:
        return; // lobby and matchEnd advance only on a host click
    }
  }

  return {
    id: 0,
    code,
    tick,
    view: () => world,
    state: () => state,
    stats: () => statsById,
    pick: (mid: string) => applyPick(0, mid),
    start: () => {
      if (state.phase !== Phase.Lobby || !canStart(state.players)) return;
      state.wins = [0, 0];
      state.lastWinner = null;
      state.matchWinner = null;
      for (const p of state.players) p.mods = [];
      beginRound(1);
    },
    flipTeam: (pid: PlayerId) => {
      if (state.phase !== Phase.Lobby) return;
      const p = playerOf(pid);
      if (!p) return;
      p.team = p.team === 0 ? 1 : 0;
      commit();
    },
    toLobby: () => {
      if (state.phase === Phase.MatchEnd) toLobby();
    },
  };
}
