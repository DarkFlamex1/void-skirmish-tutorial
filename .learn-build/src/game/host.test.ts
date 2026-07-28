import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { IN_FIRE, IN_RIGHT } from 'core/input';
import { createHostSession } from 'game/host';
import type { Net, Link } from 'net/loopback';
import { createLink } from 'net/loopback';
import type { Msg, Snap } from 'net/protocol';
import { KIND_SHIP } from 'sim/object';

const stats = { ...BASE };

function solo(snapEvery = 3): { host: ReturnType<typeof createHostSession>; sent: Msg[]; net: Net } {
  const sent: Msg[] = [];
  const net: Net = { send: (m) => sent.push(m), onMsg: () => {} };
  return { host: createHostSession(stats, 6, net, snapEvery), sent, net };
}

describe('createHostSession conformance', () => {
  it('starts with one ship and the whole ring', () => {
    const { host } = solo();
    const v = host.view();
    expect(v.n).toBe(7);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_SHIP)).toHaveLength(1);
  });

  it('reports this tick\'s events and only this tick\'s', () => {
    const { host } = solo();
    host.tick(IN_FIRE);
    expect(host.events().filter((e) => e.t === 'fire')).toHaveLength(1);
    host.tick(0);
    expect(host.events().filter((e) => e.t === 'fire')).toHaveLength(0);
  });

  it('scores hits on the ring', () => {
    const { host } = solo();
    for (let i = 0; i < 400; i++) host.tick(IN_FIRE);
    expect(host.score().shots).toBeGreaterThan(0);
    expect(host.score().hits).toBeGreaterThan(0);
  });

  it('hands out the same RenderView object every frame', () => {
    const { host } = solo();
    expect(host.view()).toBe(host.view());
  });

  it('advances the view tick by exactly one per call', () => {
    const { host } = solo();
    const t0 = host.view().tick;
    host.tick(0);
    expect(host.view().tick).toBe(t0 + 1);
  });
});

describe('createHostSession authority', () => {
  it('ignores an input packet older than one it has already applied', () => {
    const { host, net } = solo();
    net.onMsg({ t: 'input', seq: 5, k: IN_RIGHT });
    net.onMsg({ t: 'input', seq: 3, k: 0 });
    host.tick(0);
    expect(host.lastAck()).toBe(5);
    // IN_RIGHT for one tick: 3.6/60 rad
    expect(host.view().objects[0].rot).toBeCloseTo(3.6 / 60, 9);
  });

  it('sends one snapshot every snapEvery ticks and stamps the tick it describes', () => {
    const { host, sent } = solo(3);
    for (let i = 0; i < 9; i++) host.tick(0);
    const snaps = sent.filter((m): m is Snap => m.t === 'snap');
    expect(snaps).toHaveLength(3);
    expect(snaps.map((s) => s.tick)).toEqual([3, 6, 9]);
  });

  it('acknowledges the highest seq it has seen at send time', () => {
    const { host, sent, net } = solo(1);
    net.onMsg({ t: 'input', seq: 11, k: 0 });
    host.tick(0);
    const snap = sent[0] as Snap;
    expect(snap.ack).toBe(11);
  });

  it('applies zero and never throws when nothing arrived', () => {
    const { host } = solo();
    expect(() => host.tick(0)).not.toThrow();
    expect(host.lastAck()).toBe(0);
  });

  it('runs over a real link without either side knowing', () => {
    const link: Link = createLink(60, 0, 0, 1);
    const host = createHostSession(stats, 4, link.a, 3);
    const seen: Msg[] = [];
    link.b.onMsg = (m) => seen.push(m);
    link.b.send({ t: 'input', seq: 1, k: IN_FIRE });
    for (let i = 0; i < 10; i++) {
      link.advance(1000 / 60);
      host.tick(0);
    }
    expect(host.lastAck()).toBe(1);
    expect(seen.filter((m) => m.t === 'snap').length).toBeGreaterThan(0);
  });
});
