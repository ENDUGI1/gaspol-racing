// Ukur AI: jalankan banyak balapan tanpa layar secara paralel, lalu ringkas.
//   node scripts/race-sim.mjs [--seeds 2] [--seconds 60] [--tracks gp,malam] [--start rolling] [--weather rain] [--without nerves|defence|braking|boldness|semua] [--mood grudge|respect|cocky|driven] [--spots]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Kanvas palsu: tekstur tidak digambar, fisika tidak peduli. */
function stubBrowser() {
  const context = (canvas) => new Proxy({ canvas }, {
    get: (own, key) => {
      if (key in own) return own[key];
      if (key === 'createImageData' || key === 'getImageData') {
        return (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
      }
      if (key === 'measureText') return () => ({ width: 10 });
      return () => ({ addColorStop() {} });
    },
    set: (own, key, value) => { own[key] = value; return true; },
  });
  const element = () => { const el = { width: 1, height: 1, style: {} }; el.getContext = () => context(el); return el; };
  globalThis.document = { createElement: element, createElementNS: element, documentElement: { style: {} }, fonts: { load: async () => [] } };
  globalThis.window = globalThis;
  globalThis.location = { search: '', hash: '', href: 'http://sim/' };
}

async function loadSim() {
  stubBrowser();
  const server = await createServer({
    root: ROOT, configFile: false, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
  });
  return { server, sim: await server.ssrLoadModule('/src/dev/raceSim.ts') };
}

function option(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : process.argv[at + 1];
}

const sum = (rows, key) => rows.reduce((total, r) => total + r[key], 0);
const line = (label, rows) => [
  label.padEnd(10), `${rows.length} balapan`.padEnd(12),
  `benturan ${(sum(rows, 'hits') / rows.length).toFixed(1)}`.padEnd(15),
  `macet ${(sum(rows, 'stuck') / rows.length).toFixed(1)}s`.padEnd(14),
  `reset ${(sum(rows, 'resets') / rows.length).toFixed(2)}`.padEnd(12),
  `salip ${(sum(rows, 'passes') / rows.length).toFixed(1)}`.padEnd(12),
  `laju ${(sum(rows, 'pace') / rows.length).toFixed(1)} m/s`.padEnd(14),
  `nitro ${(sum(rows, 'nitros') / rows.length).toFixed(1)}`.padEnd(10),
  `gugup ${(sum(rows, 'rattled') / rows.length).toFixed(1)}`.padEnd(10),
  `tutup ${(sum(rows, 'blocks') / rows.length).toFixed(1)}`,
].join(' ');

async function main() {
  const began = Date.now();
  const { server, sim } = await loadSim();
  const tracks = option('tracks', sim.trackIds.join(',')).split(',');
  await server.close();
  const jobs = [];
  for (let seed = 0; seed < Number(option('seeds', 2)); seed++) {
    for (const difficulty of ['easy', 'med', 'hard']) {
      for (const trackId of tracks) jobs.push({ trackId, difficulty, seed, seconds: Number(option('seconds', 60)), rolling: option('start', '') === 'rolling', weather: option('weather', 'dry'), without: option('without'), mood: option('mood') });
    }
  }
  // Sisakan dua inti supaya komputer tetap nyaman dipakai
  const lanes = Math.min(jobs.length, Math.max(1, availableParallelism() - 2));
  const results = (await Promise.all(Array.from({ length: lanes }, (_, lane) => new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: jobs.filter((_j, i) => i % lanes === lane) });
    // Server Vite di dalam worker menahan proses tetap hidup: hentikan begitu hasilnya sampai
    worker.once('message', (rows) => { worker.terminate(); done(rows); });
    worker.once('error', fail);
  })))).flat();
  for (const id of tracks) console.log(line(id, results.filter((r) => r.trackId === id)));
  console.log(line('SEMUA', results));
  if (process.argv.includes('--spots')) {
    for (const [label, key] of [['reset di:', 'spots'], ['macet di:', 'slow']]) {
      const count = {};
      for (const r of results) for (const s of r[key]) count[`${r.trackId}@${s}`] = (count[`${r.trackId}@${s}`] ?? 0) + 1;
      console.log(label, Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k}x${v}`).join(' ') || '-');
    }
  }
  console.log(`selesai ${((Date.now() - began) / 1000).toFixed(0)} detik, ${lanes} jalur`);
}

if (isMainThread) {
  await main();
  process.exit(0);
} else {
  const { sim } = await loadSim();
  const results = [];
  for (const job of workerData) results.push(await sim.simulate(job));
  parentPort.postMessage(results);
}
