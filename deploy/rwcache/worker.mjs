// Rewrite worker: the only place the rewriter runs, so a slow or crashing script never blocks the HTTP loop.
import { parentPort, workerData } from 'node:worker_threads';
const { loader, root } = workerData;
const { loadRewriter } = await import(loader);
const rw = loadRewriter(root);
parentPort.postMessage({ ready: true, rwVer: rw.rwVer });
parentPort.on('message', ({ id, src, imp }) => {
  const t = process.hrtime.bigint();
  try {
    const out = rw.rewrite(src, imp);
    parentPort.postMessage({ id, out, ms: Number(process.hrtime.bigint() - t) / 1e6 });
  } catch (e) {
    parentPort.postMessage({ id, err: String(e && e.message || e).slice(0, 200) });
  }
});
