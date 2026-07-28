# 32. Two clients, one truth

The final preview. Watch the host and peer run side by side, and see how prediction and interpolation handle extreme network conditions.

## What you're building

No code to write. Observe the preview and verify the behaviour against the checklist.

## Background

Run this manual checklist:

1. Latency 0 / jitter 0 / loss 0 makes them visually identical.
2. Latency 200 moves the peer's own ship on the very next frame while the peer's targets visibly trail the host's.
3. Loss 30% makes the peer's targets hold position briefly and then resume, never overshoot and snap back.
4. Latency 400 then back to 0 converges smoothly except for a single hard snap past 120 px.

Note: moving a slider rebuilds the link and both sessions.

## See it break

```preview for=capstone
import { BASE, DT } from 'core/constants';
import { createPeerSession } from 'game/client';
import { createHostSession } from 'game/host';
import type { Session } from 'game/session';
import { createInput } from 'input/keyboard';
import { createLink } from 'net/loopback';
import { createApp } from 'render/app';
import { createScene, present } from 'render/present';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';

const SNAP_EVERY = 3;
const PER_KIND = { [KIND_SHIP]: 1, [KIND_BULLET]: 256, [KIND_TARGET]: 16 };

/**
 * The only preview in the course that takes a container rather than a canvas: it needs two of
 * them side by side, plus the sliders that make the network hurt.
 */
export function mount(root: HTMLElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  const figure = (caption: string): { fig: HTMLElement; canvas: HTMLCanvasElement } => {
    const fig = document.createElement('figure');
    const cap = document.createElement('figcaption');
    cap.textContent = caption;
    const canvas = document.createElement('canvas');
    fig.append(cap, canvas);
    return { fig, canvas };
  };

  const row = document.createElement('div');
  row.className = 'wb-canvases';
  const left = figure('host — authoritative');
  const right = figure('peer — predicted');
  row.append(left.fig, right.fig);

  const sliders = document.createElement('div');
  sliders.className = 'wb-sliders';
  const knob = (label: string, max: number, value: number, unit: string): { input: HTMLInputElement; read: () => number } => {
    const wrap = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = String(max);
    input.value = String(value);
    const out = document.createElement('output');
    out.textContent = `${value}${unit}`;
    input.addEventListener('input', () => {
      out.textContent = `${input.value}${unit}`;
    });
    wrap.append(document.createTextNode(label), input, out);
    sliders.append(wrap);
    return { input, read: () => Number(input.value) };
  };

  const latency = knob('latency', 400, 0, ' ms');
  const jitter = knob('jitter', 120, 0, ' ms');
  const loss = knob('loss', 30, 0, ' %');

  root.append(row, sliders);

  void (async () => {
    const hostApp = await createApp(left.canvas);
    const peerApp = await createApp(right.canvas);
    if (stopped) {
      hostApp.destroy();
      peerApp.destroy();
      return;
    }

    const hostScene = createScene(hostApp, PER_KIND);
    const peerScene = createScene(peerApp, PER_KIND);
    const input = createInput(right.canvas);
    right.canvas.tabIndex = 0;

    let clock = 0;
    let link = createLink(0, 0, 0, 1);
    let host: Session & { lastAck(): number } = createHostSession({ ...BASE }, 8, link.a, SNAP_EVERY);
    let peer: Session & { frames(): number } = createPeerSession({ ...BASE }, link.b, DT, () => clock);

    const rewire = (): void => {
      link = createLink(latency.read(), jitter.read(), loss.read() / 100, 1);
      host = createHostSession({ ...BASE }, 8, link.a, SNAP_EVERY);
      peer = createPeerSession({ ...BASE }, link.b, DT, () => clock);
    };
    for (const s of [latency.input, jitter.input, loss.input]) s.addEventListener('change', rewire);

    let acc = 0;
    const frame = (): void => {
      acc += hostApp.ticker.deltaMS;
      let steps = 0;
      while (acc >= DT * 1000 && steps < 8) {
        clock += DT * 1000;
        link.advance(DT * 1000);
        peer.tick(input.read());
        host.tick(0);
        acc -= DT * 1000;
        steps++;
      }
      if (steps === 8) acc = 0;
      present(hostScene, host.view());
      present(peerScene, peer.view());
    };

    hostApp.ticker.add(frame);
    hostApp.start();
    peerApp.start();
    right.canvas.focus();

    teardown = (): void => {
      for (const s of [latency.input, jitter.input, loss.input]) s.removeEventListener('change', rewire);
      input.dispose();
      hostApp.ticker.remove(frame);
      hostApp.destroy();
      peerApp.destroy();
      row.remove();
      sliders.remove();
    };
  })();

  return () => {
    stopped = true;
    teardown();
  };
}
```

## Why this shape

To go real: swap `Net` for `src/net/peer.ts`'s `host()`/`join()`, add the `hello` and `match` messages, keep a per-peer ack record instead of one number, and cap at `MAX_PLAYERS`.

We deliberately skipped server-side lag compensation. Read more in [Prediction](../docs/#/prediction), [Networking](../docs/#/networking), [Sessions](../docs/#/sessions) and [Player flow](../docs/#/player-flow).
