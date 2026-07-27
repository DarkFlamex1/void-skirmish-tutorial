import { describe, expect, it } from 'vitest';
import { POOL } from '../content/pool';
import { createWorld } from '../sim/step';
import type { World } from '../core/types';
import {
  canStart,
  makeOffers,
  matchWinnerOf,
  nextTeam,
  roundOutcome,
  timeoutOutcome,
} from './match';
import type { Player } from './match';

const four = (): Player[] => [
  { id: 0, name: 'a', team: 0, mods: [] },
  { id: 1, name: 'b', team: 0, mods: [] },
  { id: 2, name: 'c', team: 1, mods: [] },
  { id: 3, name: 'd', team: 1, mods: [] },
];

const kill = (w: World, ...ids: number[]) => {
  for (const s of w.ships) if (ids.includes(s.id)) s.hp = 0;
};

describe('roundOutcome', () => {
  it('keeps the round open while both teams have a live ship', () => {
    const players = four();
    const w = createWorld(players, POOL);
    kill(w, 1, 3);
    expect(roundOutcome(w, players)).toEqual({ over: false });
  });

  it('awards the round to the team still standing', () => {
    const players = four();
    const w = createWorld(players, POOL);
    kill(w, 2, 3);
    expect(roundOutcome(w, players)).toEqual({ over: true, winner: 0 });
  });

  it('reports a draw when both teams are wiped on the same tick', () => {
    const players = four();
    const w = createWorld(players, POOL);
    kill(w, 0, 1, 2, 3);
    expect(roundOutcome(w, players)).toEqual({ over: true, winner: null });
  });

  it('resolves for the other team when the last member of a team drops mid-round', () => {
    const players = four();
    const w = createWorld(players, POOL);
    expect(roundOutcome(w, players).over).toBe(false);
    // dropPlayer removes both the Player and its ship
    for (const pid of [2, 3]) {
      players.splice(
        players.findIndex((p) => p.id === pid),
        1,
      );
      w.ships = w.ships.filter((s) => s.id !== pid);
    }
    expect(roundOutcome(w, players)).toEqual({ over: true, winner: 0 });
  });

  it('ignores a shipless player who joined mid-round', () => {
    const players = four();
    const w = createWorld(players, POOL);
    players.push({ id: 4, name: 'late', team: 1, mods: [] });
    kill(w, 2, 3);
    // team 1 has a live *player* but no ship, so the round is still over
    expect(roundOutcome(w, players)).toEqual({ over: true, winner: 0 });
  });
});

describe('timeoutOutcome', () => {
  it('prefers more ships alive', () => {
    const players = four();
    const w = createWorld(players, POOL);
    kill(w, 3);
    expect(timeoutOutcome(w, players)).toBe(0);
  });

  it('falls back to total hp when ship counts tie', () => {
    const players = four();
    const w = createWorld(players, POOL);
    for (const s of w.ships) if (s.id === 0) s.hp = 10;
    expect(timeoutOutcome(w, players)).toBe(1);
  });

  it('returns null on a total tie', () => {
    const players = four();
    const w = createWorld(players, POOL);
    expect(timeoutOutcome(w, players)).toBeNull();
  });
});

describe('makeOffers', () => {
  it('never offers a modifier the player has already maxed out', () => {
    const p: Player = { id: 0, name: 'a', team: 0, mods: [] };
    for (let i = 0; i < POOL.sticky_mines.maxStacks; i++) p.mods.push('sticky_mines');
    for (let i = 0; i < 200; i++) {
      expect(makeOffers(p, POOL, 3)).not.toContain('sticky_mines');
    }
  });

  it('returns an empty list once everything is maxed', () => {
    const p: Player = { id: 0, name: 'a', team: 0, mods: [] };
    for (const [id, m] of Object.entries(POOL)) {
      for (let i = 0; i < m.maxStacks; i++) p.mods.push(id);
    }
    expect(makeOffers(p, POOL, 3)).toEqual([]);
  });

  it('offers distinct ids, at most `count` of them', () => {
    const p: Player = { id: 0, name: 'a', team: 0, mods: [] };
    const offer = makeOffers(p, POOL, 3);
    expect(offer).toHaveLength(3);
    expect(new Set(offer).size).toBe(3);
  });
});

describe('lobby helpers', () => {
  it('matchWinnerOf reports a draw on equal wins', () => {
    expect(matchWinnerOf([2, 2])).toBeNull();
    expect(matchWinnerOf([3, 2])).toBe(0);
    expect(matchWinnerOf([0, 1])).toBe(1);
  });

  it('nextTeam balances, tie goes to team 0', () => {
    expect(nextTeam([])).toBe(0);
    expect(nextTeam([{ id: 0, name: 'a', team: 0, mods: [] }])).toBe(1);
    expect(
      nextTeam([
        { id: 0, name: 'a', team: 0, mods: [] },
        { id: 1, name: 'b', team: 1, mods: [] },
      ]),
    ).toBe(0);
  });

  it('canStart requires two players on two teams', () => {
    expect(canStart([])).toBe(false);
    expect(canStart([{ id: 0, name: 'a', team: 0, mods: [] }])).toBe(false);
    expect(
      canStart([
        { id: 0, name: 'a', team: 0, mods: [] },
        { id: 1, name: 'b', team: 0, mods: [] },
      ]),
    ).toBe(false);
    expect(
      canStart([
        { id: 0, name: 'a', team: 0, mods: [] },
        { id: 1, name: 'b', team: 1, mods: [] },
      ]),
    ).toBe(true);
  });
});
