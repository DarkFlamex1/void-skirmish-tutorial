# 33. Ship it

You have built the firing range. It is time to run it locally. Click the <button class="wb-btn primary" data-export>Export project</button> button to download a self-contained Node script.

## What you're building

Run these commands:

```bash
node create-firing-range.mjs
cd firing-range
npm i
npm run dev
npm run test:run
```

The exported test files are the lesson tests unmodified. This proves the in-browser harness is an honest subset of vitest. The shipped `vitest.config.ts` excludes the six `env=dom` suites because WebGL and `KeyboardEvent` need a browser, so 25 of 31 suites run under the Node runner.

`src/main.ts` is the one file you did not write. It composes your modules into one game. Read it line by line: it imports your `createLocalSession`, `createApp`, `createScene`, `createInput`, and wires them together.

## Background

In `src/main.ts`, the two-view interpolation lives in the caller for a local session. A peer interpolates inside `view()` instead; see `64-reconcile`. On a frame where zero steps ran, `prev` still holds the previous frame's view and `blend` degenerates to a hold — correct, not a bug.

## Why this shape

Here are three concrete extensions to try:

1. Add a modifier to the pool in `content/pool.ts`.
2. Give targets a weapon of their own reusing the same `tryFire` shape.
3. Go real-multiplayer by swapping `Net` for `src/net/peer.ts`'s `host()`/`join()`.

Read more in [Player flow](../docs/#/player-flow) and [Testing](../docs/#/testing).
