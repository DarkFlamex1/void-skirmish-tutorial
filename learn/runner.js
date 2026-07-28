/* Void Skirmish learn — module-worker test runner.
 *
 * Started as `new Worker('runner.js?test=<blob url>', { type: 'module' })`. The blob is the
 * linked test module; it imports the harness by absolute URL, and `./harness.js` here resolves
 * to that same URL, so both sides share one module instance inside this worker.
 *
 * The workbench arms a 3 s watchdog and terminates the worker if this never posts back.
 */

const testUrl = new URL(self.location.href).searchParams.get('test');

(async () => {
  try {
    const H = await import('./harness.js?v=2');
    H.__reset();
    await import(testUrl);
    self.postMessage({ results: await H.__run() });
  } catch (err) {
    self.postMessage({ error: describeError(err) });
  }
})();

function describeError(err) {
  if (err instanceof Error) {
    const first = String(err.stack || '').split('\n').slice(1).find((l) => l.trim());
    return `${err.name}: ${err.message}${first ? `\n${first.trim()}` : ''}`;
  }
  return String(err);
}
