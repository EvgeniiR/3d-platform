import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import appConfig from '../vite.config';
import { test, expect } from './fixtures';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = resolve(root, '.runs', process.env.E2E_RUN ?? 'default', 'browser-sat-leaf');
const output = resolve(directory, 'dist');
const prefix = '/browser-sat-leaf/';
let builtAssets: { path: string; bytes: number; sha256: string }[] = [];
const builtEdges: { scope: string; file: string; imports: string[]; dynamicImports: string[]; modules: string[] }[] = [];

/** Read packaging metadata only; this does not instantiate or execute WASM. */
function exportedFunctionIndex(bytes: Uint8Array, name: string): number {
  let at = 8;
  const integer = () => {
    let value = 0,
      shift = 0,
      byte: number;
    do {
      byte = bytes[at++];
      value += (byte & 127) * 2 ** shift;
      shift += 7;
    } while (byte & 128);
    return value;
  };
  const string = () => {
    const length = integer();
    const text = new TextDecoder().decode(bytes.subarray(at, at + length));
    at += length;
    return text;
  };
  while (at < bytes.length) {
    const section = bytes[at++],
      length = integer(),
      end = at + length;
    if (section === 7) {
      for (let count = integer(); count > 0; count--) {
        const field = string(),
          kind = bytes[at++],
          index = integer();
        if (field === name && kind === 0) return index;
      }
    }
    at = end;
  }
  throw Error(`The pinned module does not export ${name}`);
}

test.beforeAll(async () => {
  const source = resolve(directory, 'source');
  await mkdir(source, { recursive: true });
  const glue = await readFile(resolve(root, 'src/solve/runtime/wasm/cadical.mjs'), 'utf8');
  const solveName = glue.match(/Module\["_p0_solve"\]=wasmExports\["([^\"]+)"\]/)?.[1];
  if (!solveName) throw Error('The pinned native solve export is missing');
  const solveIndex = exportedFunctionIndex(new Uint8Array(await readFile(resolve(root, 'src/solve/runtime/wasm/cadical.wasm'))), solveName);
  const production = (name: string) => JSON.stringify(resolve(root, name).split(sep).join('/'));
  await writeFile(
    resolve(source, 'index.html'),
    '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>SAT leaf test</title><script type="module" src="./main.ts"></script>',
  );
  await writeFile(
    resolve(source, 'worker.ts'),
    `
import { runBrowserSatDecision, verifyBrowserSatProof, browserSatUnsatReceipt } from ${production('src/solve/runtime/browserSat.ts')};
import { runBrowserSatModule, BROWSER_SAT_LIMITS } from ${production('src/solve/runtime/browserSatModule.ts')};
import { compileResourceClosureDecision, decodeResourceClosureAssignment } from ${production('src/solve/claim/resourceClosureEncoding.ts')};
import { admittedResourceProblem, resourceInstance, resourceProblem } from ${production('src/solve/claim/resourceClosureFixture.testSupport.ts')};
const bounds = { wallMilliseconds:5000,maxSlices:8,conflictsPerSlice:128,decisionsPerSlice:1024,proofBytes:8192 };
const realNow = performance.now.bind(performance);
Object.assign(Error, { stackTraceLimit:64 });
let watched = null;
Object.defineProperty(performance, 'now', { configurable:true, value:() => {
  const value = realNow();
  if (watched) {
    const stack = new Error().stack ?? '';
    const inside = stack.includes('wasm-function[${solveIndex}]');
    if (inside && !watched.entered) { watched.entered=true; self.postMessage({ ...watched.envelope,type:'native-entered',stack }); }
    else if (watched.entered && !inside && !watched.returned) { watched.returned=true; self.postMessage({ ...watched.envelope,type:'native-returned' }); }
  }
  return value;
} });
function decision(cost, generation) {
  const problem = admittedResourceProblem(resourceProblem([resourceInstance('A',[],['a'])],['a'],2));
  const result = compileResourceClosureDecision(problem,{ maximumCost:cost,generation });
  if (result.status !== 'compiled') throw Error(result.reason);
  return result.decision;
}
async function tiny(generation) {
  const query = decision(1,generation), sat = await runBrowserSatDecision(query,bounds);
  if (sat.status !== 'sat' || decodeResourceClosureAssignment(query,sat.model).status !== 'feasible') throw Error('Unchecked SAT model');
  const lower = decision(0,generation), unsat = await runBrowserSatDecision(lower,bounds);
  if (unsat.status !== 'checked-unsat') throw Error('Missing checked UNSAT');
  const evidence = browserSatUnsatReceipt(unsat.receipt,lower);
  const strict = Boolean(evidence) && !browserSatUnsatReceipt({...unsat.receipt},lower) && !browserSatUnsatReceipt(unsat.receipt,decision(0,generation+1));
  const bad = await verifyBrowserSatProof(lower,new Uint8Array([0]),bounds);
  const recovery = await runBrowserSatDecision(decision(0,generation+2),bounds);
  return { model:true, checkerExit:evidence?.check.checkedEmptyClauseExit,strict,bad:bad.status,recovered:recovery.status,
    memory:[sat.ledger.wasmMemoryBytes,unsat.ledger.wasmMemoryBytes,recovery.ledger.wasmMemoryBytes] };
}
self.onmessage = async ({data}) => {
  const envelope = { epoch:data.epoch,sequence:data.sequence,source:data.source,locale:data.locale };
  try {
    if (data.kind === 'tiny') self.postMessage({...envelope,type:'result',value:await tiny(data.sequence)});
    else {
      // Deliberately hard, bounded Boolean input; no geometry/native publication.
      const pigeons=20,holes=19,clauses=[];
      const variable=(p,h)=>p*holes+h+1;
      for(let p=0;p<pigeons;p++) clauses.push(Object.freeze(Array.from({length:holes},(_,h)=>variable(p,h))));
      for(let h=0;h<holes;h++) for(let a=0;a<pigeons;a++) for(let b=a+1;b<pigeons;b++) clauses.push(Object.freeze([-variable(a,h),-variable(b,h)]));
      watched={envelope,entered:false,returned:false};
      const value = await runBrowserSatModule(Object.freeze({variables:pigeons*holes,clauses:Object.freeze(clauses)}),
        {wallMilliseconds:30000,maxSlices:BROWSER_SAT_LIMITS.maxSlices,conflictsPerSlice:BROWSER_SAT_LIMITS.conflictsPerSlice,
         decisionsPerSlice:BROWSER_SAT_LIMITS.decisionsPerSlice,proofBytes:BROWSER_SAT_LIMITS.proofBytes});
      watched=null;
      self.postMessage({...envelope,type:'result',value});
    }
  } catch(error) { self.postMessage({...envelope,type:'error',message:String(error)}); }
};
`,
  );
  await writeFile(
    resolve(source, 'main.ts'),
    `
let worker=null,epoch=0,sequence=0,pending=null,saved=null,terminated=0,frames=0;
const tick=()=>{frames++;requestAnimationFrame(tick)};requestAnimationFrame(tick);
const state={status:'idle',entered:false,returned:false,stack:'',value:null,ignored:0,enteredFrames:0,watchdogFrames:0,enteredAt:0,watchdogAt:0};
function stop(){if(worker){worker.onmessage=null;worker.onerror=null;worker.terminate();terminated++;}worker=null;epoch++;}
function create(){
  if(worker)return;
  const active=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'}),generation=epoch;
  worker=active;
  const receive=({data})=>{
    if(worker!==active||epoch!==generation||!pending||data.epoch!==generation||data.sequence!==pending.sequence||data.source!==pending.source||data.locale!==pending.locale){state.ignored++;return;}
    if(data.type==='native-entered'){state.entered=true;state.stack=data.stack;state.enteredFrames=frames;state.enteredAt=performance.now();return;}
    if(data.type==='native-returned'){state.returned=true;return;}
    if(data.type==='error'){clearTimeout(pending.timer);pending=null;state.status='error';state.value=data.message;return;}
    saved=()=>receive({data});clearTimeout(pending.timer);pending=null;state.status='result';state.value=data.value;
  };
  active.onmessage=receive;
  active.onerror=(event)=>{if(pending)clearTimeout(pending.timer);pending=null;state.status='error';state.value=event.message;};
}
window.browserSatLeaf={
  start(kind,source='source-a',locale='en'){
    if(pending)throw Error('One active request required');create();
    const command={kind,source,locale,epoch,sequence:++sequence};
    state.status='busy';state.entered=false;state.returned=false;state.value=null;
    // Fault-control envelope: the outer watchdog is intentionally stricter than
    // the native cooperative budget, so success requires real worker termination.
    const timer=setTimeout(()=>{if(!pending)return;pending=null;stop();state.watchdogFrames=frames;state.watchdogAt=performance.now();state.status='watchdog';},kind==='busy'?250:5000);
    pending={...command,timer};worker.postMessage(command);
  },
  injectOld(){saved?.();},
  snapshot(){return {...state,epoch,terminated,frames,workerAlive:Boolean(worker)};},
  dispose(){if(pending)clearTimeout(pending.timer);pending=null;stop();}
};
`,
  );
  // This is a standalone test entry for the real leaf, not another production
  // worker platform or an assertion about the Explorer's composed UI lifecycle.
  const plugins = (appConfig.plugins ?? [])
    .flat()
    .filter(
      (entry) =>
        entry &&
        typeof entry === 'object' &&
        'name' in entry &&
        typeof entry.name === 'string' &&
        ['browser-sat-notices', 'bounded-runtime-assets'].includes(entry.name),
    ) as Plugin[];
  const inventory = (scope: string): Plugin => ({
    name: 'browser-sat-leaf-inventory',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle))
        if (file.type === 'chunk')
          builtEdges.push({
            scope,
            file: file.fileName,
            imports: file.imports,
            dynamicImports: file.dynamicImports,
            modules: Object.keys(file.modules).map((id) => (id.startsWith(root + sep) ? id.slice(root.length + 1) : id)),
          });
    },
  });
  await build({
    configFile: false,
    root: source,
    base: './',
    logLevel: 'error',
    plugins: [...plugins, inventory('main')],
    worker: { ...appConfig.worker, plugins: () => [inventory('worker')] },
    build: {
      outDir: output,
      emptyOutDir: true,
      target: 'es2022',
      minify: 'esbuild',
      rollupOptions: { input: resolve(source, 'index.html'), output: appConfig.build?.rollupOptions?.output },
    },
  });
  const files = async (directory: string): Promise<string[]> =>
    (
      await Promise.all(
        (await readdir(directory, { withFileTypes: true })).map((entry) =>
          entry.isDirectory() ? files(resolve(directory, entry.name)) : [resolve(directory, entry.name)],
        ),
      )
    ).flat();
  builtAssets = await Promise.all(
    (await files(output)).sort().map(async (path) => {
      const bytes = await readFile(path);
      expect(bytes.byteLength, path).toBeLessThanOrEqual(1900000);
      return { path: path.slice(output.length + 1), bytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
    }),
  );
  const manifest = JSON.parse(await readFile(resolve(root, 'src/solve/runtime/wasm/manifest.json'), 'utf8')) as {
    assets: Record<string, { sha256: string }>;
    licenses: Record<string, string>;
  };
  for (const name of ['cadical.wasm', 'lrat.wasm'])
    expect(
      builtAssets.some((asset) => asset.sha256 === manifest.assets[name].sha256),
      `${name} emitted bytes`,
    ).toBe(true);
  for (const [name, sha256] of Object.entries(manifest.licenses))
    expect(
      builtAssets.some((asset) => asset.path.includes(`sat-${name.replace('.txt', '')}`) && asset.sha256 === sha256),
      name,
    ).toBe(true);
});

interface Snapshot {
  status: string;
  entered: boolean;
  returned: boolean;
  stack: string;
  ignored: number;
  terminated: number;
  frames: number;
  enteredFrames: number;
  watchdogFrames: number;
  enteredAt: number;
  watchdogAt: number;
  epoch: number;
  workerAlive: boolean;
  value: { model: boolean; checkerExit: number; strict: boolean; bad: string; recovered: string; memory: number[] } | string | null;
}
interface LeafWindow extends Window {
  browserSatLeaf: { start(kind: string, source?: string, locale?: string): void; injectOld(): void; snapshot(): Snapshot; dispose(): void };
}

test('standalone SAT leaf checks certificates and terminates a genuine busy WASM call before worker replacement', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(Math.max(testInfo.timeout, 30000));
  await context.route(`**${prefix}**`, async (route) => {
    const relative = decodeURIComponent(new URL(route.request().url()).pathname.slice(prefix.length)) || 'index.html';
    const path = resolve(output, relative);
    if (!path.startsWith(output + sep) && path !== resolve(output, 'index.html')) throw Error('Escaping standalone asset path');
    const body = await readFile(path);
    const contentType = path.endsWith('.html')
      ? 'text/html'
      : path.endsWith('.wasm')
        ? 'application/wasm'
        : path.endsWith('.txt')
          ? 'text/plain'
          : 'text/javascript';
    await route.fulfill({ status: 200, body, contentType });
  });
  const wasmRequests: string[] = [];
  context.on('request', (request) => {
    if (request.url().endsWith('.wasm')) wasmRequests.push(request.url());
  });
  await page.goto(prefix);
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as LeafWindow).browserSatLeaf))).toBe(true);
  expect(wasmRequests).toHaveLength(0);
  const snapshot = () => page.evaluate(() => (window as unknown as LeafWindow).browserSatLeaf.snapshot());
  const checkpoints: Record<string, Snapshot> = {};
  try {
    await page.evaluate(() => (window as unknown as LeafWindow).browserSatLeaf.start('tiny'));
    await expect.poll(async () => (await snapshot()).status).toBe('result');
    const first = (checkpoints.first = await snapshot());
    expect(first.value).toMatchObject({ model: true, checkerExit: 20, strict: true, bad: 'inconclusive', recovered: 'checked-unsat' });
    if (!first.value || typeof first.value === 'string') throw Error('Missing checked leaf summary');
    expect(Math.max(...first.value.memory)).toBeLessThanOrEqual(256 * 1024 * 1024);
    const expectedWasm = builtAssets
      .filter((asset) => asset.path.endsWith('.wasm'))
      .map((asset) => prefix + asset.path)
      .sort();
    expect(wasmRequests.map((url) => new URL(url).pathname).sort()).toEqual(expectedWasm);
    await page.evaluate(() => (window as unknown as LeafWindow).browserSatLeaf.start('busy'));
    await expect.poll(async () => (await snapshot()).entered).toBe(true);
    const entered = (checkpoints.entered = await snapshot());
    expect(entered.stack).toContain('wasm-function[');
    await expect.poll(async () => (await snapshot()).status).toBe('watchdog');
    const stopped = (checkpoints.stopped = await snapshot());
    expect(stopped.returned).toBe(false);
    expect(stopped.workerAlive).toBe(false);
    expect(stopped.watchdogFrames - stopped.enteredFrames).toBeGreaterThanOrEqual(2);
    expect(stopped.watchdogAt).toBeGreaterThan(stopped.enteredAt);
    await page.evaluate(() => (window as unknown as LeafWindow).browserSatLeaf.start('tiny', 'source-b', 'ru'));
    await page.evaluate(() => (window as unknown as LeafWindow).browserSatLeaf.injectOld());
    await expect.poll(async () => (await snapshot()).status).toBe('result');
    const recovered = (checkpoints.recovered = await snapshot());
    expect(recovered.value).toMatchObject({ model: true, checkerExit: 20, strict: true, recovered: 'checked-unsat' });
    expect(recovered.ignored).toBeGreaterThan(0);
    expect(recovered.terminated).toBe(1);
    expect(recovered.epoch).toBeGreaterThan(first.epoch);
  } finally {
    checkpoints.last = await snapshot();
    await testInfo.attach('standalone-sat-runtime', {
      body: JSON.stringify({ scope: 'standalone-leaf-not-Explorer-watchdog', builtAssets, builtEdges, wasmRequests, checkpoints }, null, 2),
      contentType: 'application/json',
    });
    await page.evaluate(() => (window as unknown as LeafWindow).browserSatLeaf.dispose());
  }
});
