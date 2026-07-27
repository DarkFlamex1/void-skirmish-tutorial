import type { PlayerId, Team, World } from '../core/types';
import type { ModifierPool } from '../content/schema';

export const Phase = {
  Lobby: 'lobby',
  Countdown: 'countdown',
  Playing: 'playing',
  RoundEnd: 'roundEnd',
  MatchEnd: 'matchEnd',
} as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

export type Player = { id: PlayerId; name: string; team: Team; mods: string[] };

export type MatchState = {
  v: number; // version, incremented on every broadcast
  phase: Phase;
  round: number; // 0 in lobby, else 1..ROUNDS
  players: Player[];
  wins: [number, number];
  offers: Record<PlayerId, string[]>; // populated only in roundEnd, only for losers
  picked: PlayerId[];
  msLeft: number; // remaining ms in this phase at send time; display only
  lastWinner: Team | null; // winner of the round that just ended; null = draw
  matchWinner: Team | null; // set in matchEnd; null = draw
};

/** A blank lobby state. `v: -1` marks a peer state that no `match` message has filled yet. */
export function emptyState(v: number): MatchState {
  return {
    v,
    phase: Phase.Lobby,
    round: 0,
    players: [],
    wins: [0, 0],
    offers: {},
    picked: [],
    msLeft: 0,
    lastWinner: null,
    matchWinner: null,
  };
}

/** The team with fewer players; tie -> 0. */
export function nextTeam(players: readonly Player[]): Team {
  let n0 = 0;
  let n1 = 0;
  for (const p of players) {
    if (p.team === 0) n0++;
    else n1++;
  }
  return n1 < n0 ? 1 : 0;
}

export type RoundOutcome = { over: false } | { over: true; winner: Team | null };

/**
 * Discriminated on purpose: team `0` is falsy, so a `Team | null` return would make
 * `if (!outcome)` silently wrong. Only players that actually have a ship count.
 */
export function roundOutcome(w: World, players: readonly Player[]): RoundOutcome {
  let a0 = false;
  let a1 = false;
  for (const s of w.ships) {
    if (s.hp <= 0) continue;
    const p = players.find((q) => q.id === s.id);
    if (!p) continue;
    if (p.team === 0) a0 = true;
    else a1 = true;
  }
  if (a0 && a1) return { over: false };
  if (a0) return { over: true, winner: 0 };
  if (a1) return { over: true, winner: 1 };
  return { over: true, winner: null };
}

/** Timeout tiebreak: more ships alive wins; tie -> more total hp; tie -> null. */
export function timeoutOutcome(w: World, players: readonly Player[]): Team | null {
  const alive = [0, 0];
  const hp = [0, 0];
  for (const s of w.ships) {
    const p = players.find((q) => q.id === s.id);
    if (!p) continue;
    if (s.hp > 0) {
      alive[p.team]++;
      hp[p.team] += s.hp;
    }
  }
  if (alive[0] !== alive[1]) return alive[0] > alive[1] ? 0 : 1;
  if (hp[0] !== hp[1]) return hp[0] > hp[1] ? 0 : 1;
  return null;
}

/** Up to `count` modifier ids the player has not yet maxed out, in random order. */
export function makeOffers(p: Player, pool: ModifierPool, count: number): string[] {
  const eligible: string[] = [];
  for (const id of Object.keys(pool)) {
    let held = 0;
    for (const m of p.mods) if (m === id) held++;
    if (held < pool[id].maxStacks) eligible.push(id);
  }
  for (let i = eligible.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = eligible[i];
    eligible[i] = eligible[j];
    eligible[j] = t;
  }
  return eligible.slice(0, count);
}

/** Higher round count wins; equal -> null (a match can legitimately end in a draw). */
export function matchWinnerOf(wins: readonly [number, number]): Team | null {
  if (wins[0] === wins[1]) return null;
  return wins[0] > wins[1] ? 0 : 1;
}

/** True when the host may leave the lobby: at least 2 players and both teams manned. */
export function canStart(players: readonly Player[]): boolean {
  return (
    players.length >= 2 &&
    players.some((p) => p.team === 0) &&
    players.some((p) => p.team === 1)
  );
}

export function teamOf(state: MatchState, id: PlayerId): Team {
  const p = state.players.find((q) => q.id === id);
  return p ? p.team : 0;
}
