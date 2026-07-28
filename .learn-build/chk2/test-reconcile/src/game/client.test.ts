import { describe, expect, it } from 'vitest';
import { ARENA, BASE } from 'core/constants';
import { IN_FIRE } from 'core/input';
import { CORRECTION_DECAY, HARD_SNAP_DIST, SNAP_BUFFER_MAX, createPeerSession } from 'game/client';
import type { Net } from 'net/loopback';
import { encodeSnap } from 'net/protocol';
import type { Snap } from 'net/protocol';
import { KIND_SHIP, KIND_TARGET } from 'sim/object';
import { Ship } from 'sim/ship';
import { spawnRing } from 'sim/target';
import { World } from 'sim/world';

const stats = { ...BASE };
const DT = 1 / 60;

function authority(): { w: World; s: Ship } {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = ARENA.w / 2;
  s.y = ARENA.h / 2;
  s.radius = BASE.radius;
  s.hp = BASE.hpMax;
  s.hpMax = BASE.hpMax;
  w.flush();
  spawnRing(w, 4, 60);
  return { w, s };
}

function rig(): {
  peer: ReturnType<typeof createPeerSession>;
  host: { w: World; s: Ship };
  sent: unknown[];
  deliver: (ack?: number) => void;
  raw: (s: Snap) => void;
  clock: { t: number };
} {
  const clock = { t: 0 };
  const sent: unknown[] = [];
  const net: Net = { send: (m) => sent.push(m), onMsg: () => {} };
  const peer = createPeerSession(stats, net, DT, () => clock.t);
  const host = authority();
  const deliver = (ack = 0): void => {
    host.w.tick++;
    net.onMsg(encodeSnap(host.w, ack));
  };
  return { peer, host, sent, deliver, raw: (s: Snap) => net.onMsg(s), clock };
}

function own(peer: ReturnType<typeof createPeerSession>): { x: number; y: number } {
  const v = peer.view();
  for (let i = 0; i < v.n; i++) if (v.objects[i].kind === KIND_SHIP) return { x: v.objects[i].x, y: v.objects[i].y };
  throw new Error('no own ship in the view');
}

describe('createPeerSession shape', () => {
  it('shows the whole replicated world once a snapshot has landed', () => {
    const { peer, deliver } = rig();
    deliver();
    const v = peer.view();
    expect(v.n).toBe(5);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_SHIP)).toHaveLength(1);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_TARGET)).toHaveLength(4);
  });

  it('hands out the same RenderView object every frame', () => {
    const { peer, deliver } = rig();
    deliver();
    expect(peer.view()).toBe(peer.view());
  });

  it('predicts its own muzzle flash and forgets it next tick', () => {
    const { peer, deliver } = rig();
    deliver();
    peer.tick(IN_FIRE);
    expect(peer.events().filter((e) => e.t === 'fire')).toHaveLength(1);
    peer.tick(0);
    expect(peer.events().filter((e) => e.t === 'fire')).toHaveLength(0);
    expect(peer.score().shots).toBe(1);
  });

  it('sends one input message per tick', () => {
    const { peer, sent } = rig();
    peer.tick(0);
    peer.tick(IN_FIRE);
    expect(sent).toHaveLength(2);
  });
});

describe('createPeerSession interpolation', () => {
  it('blends the two frames that bracket now minus the interpolation delay', () => {
    const { peer, host, deliver, clock } = rig();
    const target = host.w.objects[1];
    const x0 = target.x;

    clock.t = 0;
    deliver();
    target.x = x0 + 100;
    clock.t = 50;
    deliver();

    // target time 135 - 110 = 25, one half of the way from frame 0 to frame 50
    clock.t = 135;
    const v = peer.view();
    const seen = v.objects.slice(0, v.n).find((o) => o.id === target.id);
    expect(seen?.x).toBeCloseTo(x0 + 50, 4);
  });

  it('holds the newest frame rather than extrapolating past it', () => {
    const { peer, host, deliver, clock } = rig();
    const target = host.w.objects[1];
    clock.t = 0;
    deliver();
    target.x += 100;
    clock.t = 50;
    deliver();

    clock.t = 5000;
    const v = peer.view();
    const seen = v.objects.slice(0, v.n).find((o) => o.id === target.id);
    expect(seen?.x).toBeCloseTo(target.x, 1);
  });

  it('ignores a snapshot older than one it has already applied', () => {
    const { peer, host, deliver, raw, clock } = rig();
    const target = host.w.objects[1];
    const good = target.x;

    clock.t = 0;
    deliver();
    clock.t = 5000;
    expect(peer.view().objects.slice(0, peer.view().n).find((o) => o.id === target.id)?.x).toBeCloseTo(good, 1);

    // same contents, but stamped with a tick the peer has already passed
    target.x = good + 400;
    const stale = encodeSnap(host.w, 0);
    stale.tick = host.w.tick - 1;
    raw(stale);

    expect(peer.view().objects.slice(0, peer.view().n).find((o) => o.id === target.id)?.x).toBeCloseTo(good, 1);

    // and a fresh one is still accepted (clock pushed on so it is the held frame, not a blend)
    deliver();
    clock.t = 20000;
    expect(peer.view().objects.slice(0, peer.view().n).find((o) => o.id === target.id)?.x).toBeCloseTo(good + 400, 1);
  });

  it('never keeps more than SNAP_BUFFER_MAX frames', () => {
    const { peer, deliver, clock } = rig();
    for (let i = 0; i < 40; i++) {
      clock.t = i * 50;
      deliver();
      expect(peer.frames()).toBeLessThanOrEqual(SNAP_BUFFER_MAX);
    }
    expect(peer.frames()).toBe(SNAP_BUFFER_MAX);
  });
});

describe('createPeerSession reconciliation', () => {
  it('decays a small correction away smoothly and lands on exactly zero', () => {
    const { peer, host, deliver, clock } = rig();
    clock.t = 0;
    deliver();
    clock.t = 1000;
    peer.view(); // establish what is on screen

    // the host disagrees by 40 px
    host.s.x += 40;
    deliver();
    const authX = host.s.x;

    let calls = 0;
    let err = Math.abs(own(peer).x - authX);
    while (err >= 1 && calls < 25) {
      calls++;
      err = Math.abs(own(peer).x - authX);
    }
    expect(calls).toBeLessThan(25);
    expect(err).toBeLessThan(1);

    for (let i = 0; i < 40; i++) peer.view();
    expect(own(peer).x).toBe(authX);
  });

  it('snaps instead of smoothing when the error is beyond saving', () => {
    const { peer, host, deliver, clock } = rig();
    clock.t = 0;
    deliver();
    clock.t = 1000;
    peer.view();

    host.s.x += HARD_SNAP_DIST + 80;
    deliver();
    expect(own(peer).x).toBe(host.s.x);
  });

  it('decays by CORRECTION_DECAY per view call', () => {
    const { peer, host, deliver, clock } = rig();
    clock.t = 0;
    deliver();
    clock.t = 1000;
    peer.view();

    host.s.x += 40;
    deliver();
    const authX = host.s.x;
    const first = own(peer).x - authX;
    const second = own(peer).x - authX;
    expect(second / first).toBeCloseTo(CORRECTION_DECAY, 6);
  });
});
