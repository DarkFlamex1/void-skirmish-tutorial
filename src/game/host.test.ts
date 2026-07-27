import { describe, expect, it } from 'vitest';
import { COUNTDOWN_MS, DRAW_PAUSE_MS, DT, OFFER_COUNT, ROUNDS } from '../core/constants';
import type { PlayerId } from '../core/types';
import { POOL } from '../content/pool';
import type { Net } from '../net/peer';
import type { Msg } from '../net/protocol';
import { createHostSession } from './host';
import type { Session } from './host';
import { Phase } from './match';

type Rig = { session: Session; deliver: (from: PlayerId, m: Msg) => void; leave: (id: PlayerId) => void };

/** A `Net` that goes nowhere: the host session is fully driven through `onMsg` / `onLeave`. */
function rig(): Rig {
  const net: Net = {
    send: () => {},
    toHost: () => {},
    clients: () => [],
    ready: () => false,
    onMsg: () => {},
    onLeave: () => {},
  };
  const session = createHostSession(net, POOL, 'TESTRM', 'Host');
  return { session, deliver: (from, m) => net.onMsg(from, m), leave: (id) => net.onLeave(id) };
}

const ticks = (s: Session, n: number) => {
  for (let i = 0; i < n; i++) s.tick();
};
const msToTicks = (ms: number) => Math.ceil(ms / (DT * 1000)) + 1;

/** Drive past the countdown into `playing`. */
function toPlaying(s: Session): void {
  s.start?.();
  ticks(s, msToTicks(COUNTDOWN_MS));
  expect(s.state().phase).toBe(Phase.Playing);
}

const killTeam = (s: Session, team: number) => {
  const state = s.state();
  for (const ship of s.view().ships) {
    if (state.players.find((p) => p.id === ship.id)?.team === team) ship.hp = 0;
  }
};

describe('lobby', () => {
  it('refuses to start until both teams are manned', () => {
    const { session, deliver } = rig();
    session.start?.();
    expect(session.state().phase).toBe(Phase.Lobby);

    deliver(1, { t: 'hello', name: 'B' });
    expect(session.state().players.map((p) => p.team)).toEqual([0, 1]);

    session.flipTeam?.(1); // both on team 0 now
    session.start?.();
    expect(session.state().phase).toBe(Phase.Lobby);

    session.flipTeam?.(1);
    session.start?.();
    expect(session.state().phase).toBe(Phase.Countdown);
  });

  it('freezes the world during the countdown', () => {
    const { session, deliver } = rig();
    deliver(1, { t: 'hello', name: 'B' });
    session.start?.();
    const before = session.view().ships.map((s) => `${s.x},${s.y}`);
    ticks(session, 30);
    expect(session.state().phase).toBe(Phase.Countdown);
    expect(session.view().ships.map((s) => `${s.x},${s.y}`)).toEqual(before);
  });
});

describe('round resolution', () => {
  it('awards the round to the surviving team and offers the loser three modifiers', () => {
    const { session, deliver } = rig();
    deliver(1, { t: 'hello', name: 'B' });
    toPlaying(session);

    killTeam(session, 1);
    session.tick();

    const st = session.state();
    expect(st.phase).toBe(Phase.RoundEnd);
    expect(st.lastWinner).toBe(0);
    expect(st.wins).toEqual([1, 0]);
    expect(st.offers[1]).toHaveLength(OFFER_COUNT);
    expect(st.offers[0]).toBeUndefined();
  });

  it('holds the DRAW banner for DRAW_PAUSE_MS instead of resolving on the next tick', () => {
    const { session, deliver } = rig();
    deliver(1, { t: 'hello', name: 'B' });
    toPlaying(session);

    killTeam(session, 0);
    killTeam(session, 1);
    session.tick();

    const st = session.state();
    expect(st.phase).toBe(Phase.RoundEnd);
    expect(st.lastWinner).toBeNull();
    expect(st.wins).toEqual([0, 0]); // a draw awards nothing
    expect(Object.keys(st.offers)).toHaveLength(0);

    // An empty offer set makes "everyone has picked" vacuously true; the pause must still run.
    ticks(session, msToTicks(DRAW_PAUSE_MS) - 4);
    expect(session.state().phase).toBe(Phase.RoundEnd);
    ticks(session, 6);
    expect(session.state().phase).toBe(Phase.Countdown);
    expect(session.state().round).toBe(2); // a draw still consumes a round
  });

  it('applies a pick immediately in both the roster and the resolved stats', () => {
    const { session, deliver } = rig();
    deliver(1, { t: 'hello', name: 'B' });
    toPlaying(session);
    killTeam(session, 1);
    session.tick();

    const offered = session.state().offers[1];
    const mid = offered.find((id) => id === 'rapid_fire') ?? offered[0];
    const baseline = session.stats()[1].fireCooldown;

    deliver(1, { t: 'pick', mid });
    expect(session.state().picked).toEqual([1]);
    session.tick(); // everyone has picked -> leave roundEnd early

    expect(session.state().phase).toBe(Phase.Countdown);
    expect(session.state().players.find((p) => p.id === 1)?.mods).toEqual([mid]);
    const expected = mid === 'rapid_fire' ? baseline * 0.7 : baseline;
    expect(session.stats()[1].fireCooldown).toBeCloseTo(expected, 10);
  });

  it('resolves stats from the roster, not the round-frozen world copy', () => {
    // The last round's pick never reaches a `createWorld`, so `world.stats` — which the sim
    // freezes for the whole round — still describes the pre-pick build while every peer has
    // already re-resolved from the new mod list. `stats()` feeds the renderer and must agree
    // with the peers, or the host draws ship radii nobody else does.
    const { session, deliver } = rig();
    deliver(1, { t: 'hello', name: 'B' });
    toPlaying(session);
    session.state().round = ROUNDS; // make the next roundEnd the final one
    killTeam(session, 1);
    session.tick();

    const mid = 'reinforced'; // radius x1.1 — visible to the renderer
    session.state().offers[1] = [mid];
    const before = session.stats()[1].radius;

    deliver(1, { t: 'pick', mid });
    session.tick(); // -> matchEnd, which never calls createWorld

    expect(session.state().phase).toBe(Phase.MatchEnd);
    expect(session.state().players.find((p) => p.id === 1)?.mods).toEqual([mid]);
    expect(session.stats()[1].radius).toBeCloseTo(before * 1.1, 10);
  });

  it('ignores a pick that was never offered', () => {
    const { session, deliver } = rig();
    deliver(1, { t: 'hello', name: 'B' });
    toPlaying(session);
    killTeam(session, 1);
    session.tick();

    deliver(1, { t: 'pick', mid: 'not_a_real_modifier' });
    deliver(0, { t: 'pick', mid: session.state().offers[1][0] }); // winner has no offer
    expect(session.state().picked).toEqual([]);
  });
});

describe('disconnects', () => {
  it('resolves the round for the other team, then abandons a match it can no longer field', () => {
    const { session, deliver, leave } = rig();
    deliver(1, { t: 'hello', name: 'B' }); // team 1
    deliver(2, { t: 'hello', name: 'C' }); // team 0
    expect(session.state().players.map((p) => p.team)).toEqual([0, 1, 0]);
    toPlaying(session);

    leave(1); // team 1 is now empty
    expect(session.state().players.map((p) => p.id)).toEqual([0, 2]);
    expect(session.view().ships.map((s) => s.id)).toEqual([0, 2]);

    session.tick();
    expect(session.state().phase).toBe(Phase.RoundEnd);
    expect(session.state().wins).toEqual([1, 0]);

    ticks(session, msToTicks(DRAW_PAUSE_MS));
    const st = session.state();
    expect(st.phase).toBe(Phase.Lobby); // never a blown-through matchEnd
    expect(st.round).toBe(0);
    expect(st.wins).toEqual([0, 0]);
    expect(st.players).toHaveLength(2);
  });

  it('drops straight to the lobby when only one player is left', () => {
    const { session, deliver, leave } = rig();
    deliver(1, { t: 'hello', name: 'B' });
    toPlaying(session);
    leave(1);
    expect(session.state().phase).toBe(Phase.Lobby);
    expect(session.state().players).toHaveLength(1);
  });
});
