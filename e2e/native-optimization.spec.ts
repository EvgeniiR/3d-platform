import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import type { ExplorationSnapshot } from '../src/app/explorationService';
import type { ResourceOptimizationLimits, ResourceOptimizationView } from '../src/solve/runtime/resourceOptimizationTypes';
import appConfig from '../vite.config';
import { expect, test } from './fixtures';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = resolve(root, '.runs', process.env.E2E_RUN ?? 'default', 'native-optimization');
const output = resolve(directory, 'dist');
const prefix = '/native-optimization/';
const assets: { path: string; bytes: number; sha256: string }[] = [];
const edges: { scope: string; file: string; imports: string[]; dynamicImports: string[]; modules: string[] }[] = [];

test.beforeAll(async () => {
  const source = resolve(directory, 'source');
  await mkdir(source, { recursive: true });
  const production = (path: string) => JSON.stringify(resolve(root, path).split(sep).join('/'));
  await writeFile(
    resolve(source, 'index.html'),
    '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Native optimization join</title><script type="module" src="./main.ts"></script>',
  );
  await writeFile(
    resolve(source, 'main.ts'),
    `
import { createExplorationService } from ${production('src/app/explorationService.ts')};
import { sceneFromTemplate } from ${production('src/model/sceneTemplate.ts')};
import { assembleSolveInput } from ${production('src/tasks/taskSolveInput.ts')};
import { setAppLocale } from ${production('src/i18n/locale.ts')};
const originalWorker=window.Worker;
const trace=[],saved=[]; let ordinal=0,holdTerminal=false,frames=0,workDeadline=0,workStarted=0,workTimer,workExpired=false;
const now=()=>performance.timeOrigin+performance.now();
const tick=()=>{frames++;requestAnimationFrame(tick)};requestAnimationFrame(tick);
function record(entry){if(trace.length>=2048)throw Error('Transport observation capacity exceeded');trace.push(entry);}
window.Worker=class extends originalWorker {
  listener=null;
  constructor(url,options){
    super(url,options);this.ordinal=ordinal++;
    record({kind:'worker',worker:this.ordinal,url:String(url),at:now()});
    this.addEventListener('message',(event)=>{
      const listener=this.listener;if(!listener)return;
      const data=event.data,view=data.view;
      record({kind:'response',worker:this.ordinal,type:data.type,key:data.key,epoch:data.epoch,sequence:data.sequence,at:now(),
        status:view?.status,sourceObservation:view?.sourceObservation,published:Boolean(view?.publication),
        slices:view?.accounting?.search?.runtimeSlices??0,queries:view?.accounting?.decisions?.length??0,
        stop:view?.stop?.code});
      if(data.type==='optimization-completed'){
        if(saved.length>=8)throw Error('Saved original response capacity exceeded');
        saved.push({id:saved.length,worker:this.ordinal,type:data.type,key:data.key,epoch:data.epoch,sequence:data.sequence,
          deliver:()=>listener.call(this,event)});
        if(holdTerminal)return;
      }
      listener.call(this,event);
    });
  }
  get onmessage(){return this.listener;}
  set onmessage(listener){this.listener=listener;}
  postMessage(command){
    if(command.type!=='optimize-section')throw Error('Only the original production optimization operation is exercised');
    if(!workDeadline||command.request.deadlineAt>workDeadline)throw Error('A child operation exceeds the common work deadline');
    record({kind:'command',worker:this.ordinal,type:command.type,key:command.key,epoch:command.epoch,sequence:command.sequence,
      at:now(),deadlineAt:command.request.deadlineAt,wallMilliseconds:command.request.wallMilliseconds,
      decisions:command.request.limits?.decisions??5,sourceWork:command.request.limits?.source?.work,
      locale:command.request.binding.locale,names:command.request.input.scene.points.map(point=>point.name)});
    super.postMessage(command);
  }
  terminate(){record({kind:'terminate',worker:this.ordinal,at:now()});super.terminate();}
};
// The default constructor launches the actual explorationWorker asset. There is
// no test worker implementation and no replacement of mathematics or receipts.
const service=createExplorationService();
function request(key,locale,renamed){
  setAppLocale(locale);
  const built=sceneFromTemplate('box',{a:'3',b:'4',c:'12'});
  if(!built.ok)throw Error(built.error);
  const scene=renamed?{...built.scene,points:built.scene.points.map((point,index)=>({...point,name:'V'+(index+1)}))}:built.scene;
  const input={...assembleSolveInput({scene,taskKind:'section',slots:{target:['figure'],plane:['A','C','A1']}}),
    method:'synthetic',scale:{kind:'plain'}};
  return {key,locale,kind:'section',input,constraints:{method:'synthetic'}};
}
const fingerprint=()=>JSON.stringify(service.getSnapshot(),(_key,value)=>typeof value==='bigint'?value.toString()+'n':value);
window.nativeOptimization={
  start(key,locale,renamed,options={}){
    if(!workDeadline){workStarted=now();workDeadline=workStarted+30000;
      // This independent guard never resets between commands or progress frames.
      workTimer=setTimeout(()=>{workExpired=true;service.cancel();},Math.max(0,workDeadline-now()));}
    const input=request(key,locale,renamed);
    const remaining=Math.floor(workDeadline-now()-1);
    if(remaining<=0)throw Error('Common thirty-second work allowance exhausted');
    const wallMilliseconds=Math.min(remaining,options.wallMilliseconds??30000);
    return service.optimizeSection(input,{...options,wallMilliseconds});
  },
  hold(value){holdTerminal=value;},
  replay(id){const entry=saved.find(value=>value.id===id);if(!entry)throw Error('Missing original response');const before=fingerprint();entry.deliver();return before===fingerprint();},
  summary(){const state=service.getSnapshot();return {pending:state.optimizationPending,stop:state.optimizationStop,status:state.status,
    key:state.key,workExpired,frames,queryCount:trace.filter(value=>value.kind==='response'&&value.type==='optimization-completed').reduce((sum,value)=>sum+value.queries,0)};},
  capture(){return {state:service.getSnapshot(),trace:[...trace],saved:saved.map(({deliver,...entry})=>entry),frames,
    workStarted,workDeadline,workElapsed:now()-workStarted,workExpired};},
  dispose(){clearTimeout(workTimer);service.dispose();}
};
`,
  );
  const inventory = (scope: string): Plugin => ({
    name: 'native-optimization-inventory',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle))
        if (file.type === 'chunk')
          edges.push({
            scope,
            file: file.fileName,
            imports: file.imports,
            dynamicImports: file.dynamicImports,
            modules: Object.keys(file.modules).map((id) => (id.startsWith(root + sep) ? id.slice(root.length + 1) : id)),
          });
    },
  });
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
  const files = async (path: string): Promise<string[]> =>
    (
      await Promise.all(
        (await readdir(path, { withFileTypes: true })).map((entry) =>
          entry.isDirectory() ? files(resolve(path, entry.name)) : [resolve(path, entry.name)],
        ),
      )
    ).flat();
  for (const path of (await files(output)).sort()) {
    const bytes = await readFile(path);
    expect(bytes.byteLength, path).toBeLessThanOrEqual(1900000);
    assets.push({ path: path.slice(output.length + 1), bytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  const manifest = JSON.parse(await readFile(resolve(root, 'src/solve/runtime/wasm/manifest.json'), 'utf8')) as {
    assets: Record<string, { sha256: string }>;
    licenses: Record<string, string>;
  };
  for (const name of ['cadical.wasm', 'lrat.wasm'])
    expect(
      assets.some((asset) => asset.sha256 === manifest.assets[name].sha256),
      name,
    ).toBe(true);
  for (const [name, sha256] of Object.entries(manifest.licenses))
    expect(
      assets.some((asset) => asset.path.includes(`sat-${name.replace('.txt', '')}`) && asset.sha256 === sha256),
      name,
    ).toBe(true);
  expect(edges.filter((edge) => edge.scope === 'worker').flatMap((edge) => edge.modules)).toContain('src/app/explorationWorker.ts');
  const graph = new Map(
    edges.map((edge) => [`${edge.scope}:${edge.file}`, [...edge.imports, ...edge.dynamicImports].map((name) => `${edge.scope}:${name}`)]),
  );
  const visit = (node: string, path: readonly string[]): void => {
    expect(path, node).not.toContain(node);
    for (const child of graph.get(node) ?? []) visit(child, [...path, node]);
  };
  for (const node of graph.keys()) visit(node, []);
});

interface TransportRecord {
  kind: 'worker' | 'command' | 'response' | 'terminate';
  worker: number;
  at: number;
  url?: string;
  type?: string;
  key?: string;
  epoch?: number;
  sequence?: number;
  deadlineAt?: number;
  wallMilliseconds?: number;
  decisions?: number;
  sourceWork?: number;
  locale?: string;
  names?: string[];
  slices?: number;
  queries?: number;
}
interface Capture {
  state: ExplorationSnapshot;
  trace: TransportRecord[];
  saved: { id: number; worker: number; type: string; key: string; epoch: number; sequence: number }[];
  frames: number;
  workStarted: number;
  workDeadline: number;
  workElapsed: number;
  workExpired: boolean;
}
interface HarnessWindow extends Window {
  nativeOptimization: {
    start(
      key: string,
      locale: 'en' | 'ru',
      renamed: boolean,
      options?: { wallMilliseconds?: number; limits?: ResourceOptimizationLimits },
    ): boolean;
    hold(value: boolean): void;
    replay(id: number): boolean;
    summary(): {
      pending: boolean;
      stop: string | null;
      status: string;
      key: string | null;
      workExpired: boolean;
      frames: number;
      queryCount: number;
    };
    capture(): Capture;
    dispose(): void;
  };
}

function checkedPublication(view: ResourceOptimizationView, locale: 'en' | 'ru') {
  expect(view.acquisition.provider).toBe('legacy-section-prefix');
  expect(view.acquisition.coverage).toBe('prefix');
  expect(view.acquisition.attemptedPlans).toBeGreaterThan(0);
  expect(view.acquisition.attemptedPlans + view.acquisition.unattemptedPlans).toBe(view.acquisition.availablePlans);
  expect(view.acquisition.skippedPlans).toBeLessThanOrEqual(view.acquisition.attemptedPlans);
  expect(view.sourceObservation).toBe('current');
  expect(view.scope?.coverage.generation).toBe('unknown');
  expect(view.scope?.globalOptimality).toBe('not-claimed');
  expect(view.accounting.source?.work).toBeGreaterThan(0);
  expect(view.accounting.domain?.nativeApplications).toBeGreaterThan(0);
  expect(view.accounting.materialization?.work).toBeGreaterThan(0);
  expect(view.accounting.native?.replayOperations).toBeGreaterThan(0);
  expect(view.accounting.publication?.ruleChecks).toBeGreaterThan(0);
  expect(view.accounting.publication?.artifactBytes).toBeGreaterThan(0);
  expect(view.accounting.search?.runtimeSlices).toBeGreaterThan(0);
  const decisions = view.accounting.decisions;
  expect(decisions.length).toBeGreaterThan(0);
  expect(decisions.length).toBeLessThanOrEqual(5);
  expect(
    decisions.some(
      (row) =>
        row.runtime?.slices &&
        ((row.status === 'sat' && row.runtime.backendStatus === 10 && row.checkedCost !== undefined) ||
          (row.status === 'checked-unsat' && row.runtime.backendStatus === 20 && row.runtime.proofStatus === 'verified')),
    ),
  ).toBe(true);
  for (const row of decisions)
    if (row.status === 'checked-unsat') {
      expect(row.runtime?.backendStatus).toBe(20);
      expect(row.runtime?.proofStatus).toBe('verified');
    }
  if (view.mathematical?.lowerEvidence === 'checked-cnf-unsat') expect(decisions.some((row) => row.status === 'checked-unsat')).toBe(true);
  const publication = view.publication;
  expect(publication).toBeDefined();
  if (!publication) throw Error('The real worker did not publish a checked school proof');
  const mathematical = view.mathematical;
  if (!mathematical || mathematical.upperBound === undefined || !view.scope) throw Error('Missing checked mathematical interval');
  expect(mathematical.metric).toBe(view.scope.metric);
  expect(publication.metric).toBe(view.scope.metric);
  expect(mathematical.lowerBound).toBeGreaterThanOrEqual(0);
  expect(mathematical.lowerBound).toBeLessThanOrEqual(mathematical.upperBound);
  expect(mathematical.upperBound).toBeLessThanOrEqual(publication.cost);
  const certifiedLower = Math.max(0, ...decisions.filter((row) => row.status === 'checked-unsat').map((row) => row.maximumCost + 1));
  expect(mathematical.lowerBound).toBe(certifiedLower);
  expect(publication.optimality).toBe(publication.cost === certifiedLower ? 'same-finite-domain-minimum' : 'not-certified');
  expect(publication.locale).toBe(locale);
  expect(publication.authority).toBe('checked-request-snapshot');
  expect(publication.evidence.replayLanguage).toBe('acyclic-program-v1');
  expect(publication.solution.method).toBe('synthetic');
  expect(publication.solution.steps.length).toBeGreaterThan(0);
  expect(publication.solution.answerTex).toMatch(/\b60\b/);
  expect(publication.solution.answerTex).not.toContain('approx');
  const proof = publication.evidence.proof;
  const rootFact = proof.applications.find((application) => application.id === proof.root.app)?.outputs[proof.root.output];
  expect(rootFact?.kind).toBe('section-area-sq');
  if (rootFact?.kind !== 'section-area-sq') throw Error('The public proof has no section area root');
  expect(rootFact.value).toEqual({ terms: [{ r: 1n, c: { n: 3600n, d: 1n } }] });
}
function sourceRefusal(view: ResourceOptimizationView) {
  expect(view.acquisition.provider).toBe('legacy-section-prefix');
  expect(view.stop?.code).toBe('source-budget');
  expect(view.publication).toBeUndefined();
  expect(view.accounting.decisions).toHaveLength(0);
  expect(view.accounting.search?.runtimeSlices ?? 0).toBe(0);
  expect(view.mathematical?.lowerEvidence).not.toBe('checked-cnf-unsat');
}

test('the existing Explorer worker joins the public geometry input to real WASM and exact school publication after bounded recovery', async ({
  page,
  context,
}, info) => {
  test.setTimeout(Math.max(info.timeout, 115000));
  await context.route(`**${prefix}**`, async (route) => {
    const relative = decodeURIComponent(new URL(route.request().url()).pathname.slice(prefix.length)) || 'index.html';
    const path = resolve(output, relative);
    if (!path.startsWith(output + sep) && path !== resolve(output, 'index.html')) throw Error('Escaping native optimization asset path');
    await route.fulfill({
      status: 200,
      body: await readFile(path),
      contentType: path.endsWith('.html')
        ? 'text/html'
        : path.endsWith('.wasm')
          ? 'application/wasm'
          : path.endsWith('.txt')
            ? 'text/plain'
            : 'text/javascript',
    });
  });
  const wasmRequests: string[] = [];
  context.on('request', (request) => {
    if (request.url().endsWith('.wasm')) wasmRequests.push(request.url());
  });
  await page.goto(`${prefix}?lang=en`);
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as HarnessWindow).nativeOptimization))).toBe(true);
  const capture = () => page.evaluate(() => (window as unknown as HarnessWindow).nativeOptimization.capture());
  const settled = () =>
    expect
      .poll(() => page.evaluate(() => (window as unknown as HarnessWindow).nativeOptimization.summary().pending), { timeout: 35000 })
      .toBe(false);
  const checkpoints: Record<string, Capture> = {};
  try {
    expect(wasmRequests).toHaveLength(0);
    expect(
      await page.evaluate(() =>
        (window as unknown as HarnessWindow).nativeOptimization.start('native-box-en', 'en', false, {
          limits: { source: { work: 0 }, decisions: 0 },
        }),
      ),
    ).toBe(true);
    await settled();
    const refused = (checkpoints.sourceRefusal = await capture());
    if (!refused.state.optimization) throw Error('No real source-budget observation');
    sourceRefusal(refused.state.optimization);
    const oldRefusal = refused.saved.find((entry) => entry.type === 'optimization-completed');
    if (!oldRefusal) throw Error('No actual original completion for stale-delivery control');
    expect(wasmRequests).toHaveLength(0);
    await page.evaluate(() => (window as unknown as HarnessWindow).nativeOptimization.hold(true));
    expect(
      await page.evaluate(() =>
        (window as unknown as HarnessWindow).nativeOptimization.start('native-box-en', 'en', false, {
          wallMilliseconds: 250,
          limits: { source: { work: 0 }, decisions: 0 },
        }),
      ),
    ).toBe(true);
    expect(await page.evaluate((id) => (window as unknown as HarnessWindow).nativeOptimization.replay(id), oldRefusal.id)).toBe(true);
    await expect.poll(() => page.evaluate(() => (window as unknown as HarnessWindow).nativeOptimization.summary().stop)).toBe('deadline');
    const stopped = (checkpoints.watchdog = await capture());
    expect(stopped.state.optimizationPending).toBe(false);
    const watchdogCommands = stopped.trace.filter((entry) => entry.kind === 'command');
    expect(watchdogCommands).toHaveLength(2);
    const watchdogCommand = watchdogCommands.at(-1);
    if (!watchdogCommand) throw Error('The real worker command was not posted');
    expect(watchdogCommand.decisions).toBe(0);
    expect(watchdogCommand.worker).not.toBe(oldRefusal.worker);
    expect(watchdogCommand.epoch).toBeGreaterThan(oldRefusal.epoch);
    expect(stopped.trace.some((entry) => entry.kind === 'terminate' && entry.worker === watchdogCommand.worker)).toBe(true);
    expect(stopped.state.optimizationPublished).toBeNull();
    expect(wasmRequests).toHaveLength(0);
    await page.evaluate(() => (window as unknown as HarnessWindow).nativeOptimization.hold(false));
    expect(await page.evaluate(() => (window as unknown as HarnessWindow).nativeOptimization.start('native-box-en', 'en', false))).toBe(
      true,
    );
    await settled();
    const positive = (checkpoints.positive = await capture());
    const view = positive.state.optimization;
    if (!view) throw Error('No real production optimization view');
    checkedPublication(view, 'en');
    expect(positive.state.optimizationPublished?.binding).toEqual(view.binding);
    expect(positive.state.completion).toBeNull();
    expect(positive.state.view).toBeNull();
    const successful = positive.saved.find((entry) => entry.sequence === view.binding.sequence && entry.type === 'optimization-completed');
    if (!successful) throw Error('No actual checked completion for source-replacement control');
    const allowedWasm = assets.filter((asset) => asset.path.endsWith('.wasm'));
    const requestedWasm = wasmRequests.map((url) => new URL(url).pathname);
    expect(requestedWasm.every((path) => allowedWasm.some((asset) => prefix + asset.path === path))).toBe(true);
    expect(requestedWasm.some((path) => path.includes('/cadical-'))).toBe(true);
    if (view.accounting.decisions.some((row) => row.status === 'checked-unsat'))
      expect(requestedWasm.some((path) => path.includes('/lrat-'))).toBe(true);
    const positiveWasmCount = wasmRequests.length;
    const replacement = await page.evaluate((id) => {
      const harness = (window as unknown as HarnessWindow).nativeOptimization;
      const started = harness.start('native-box-ru-renamed', 'ru', true, { limits: { source: { work: 0 }, decisions: 0 } });
      // The worker cannot deliver a response inside this same main-thread task.
      const clearedBeforeReply = harness.capture().state.optimizationPublished === null;
      const staleIgnored = harness.replay(id);
      return { started, clearedBeforeReply, staleIgnored, capture: harness.capture() };
    }, successful.id);
    expect(replacement.started).toBe(true);
    expect(replacement.clearedBeforeReply).toBe(true);
    expect(replacement.staleIgnored).toBe(true);
    checkpoints.replacing = replacement.capture;
    await settled();
    const replaced = (checkpoints.replaced = await capture());
    expect(replaced.state.key).toBe('native-box-ru-renamed');
    expect(replaced.state.optimizationPublished).toBeNull();
    if (!replaced.state.optimization) throw Error('No actual replacement-source budget observation');
    sourceRefusal(replaced.state.optimization);
    expect(replaced.state.optimization.binding.locale).toBe('ru');
    const commands = replaced.trace.filter((entry) => entry.kind === 'command');
    expect(commands).toHaveLength(4);
    expect(commands.map((entry) => entry.decisions)).toEqual([0, 0, 5, 0]);
    expect(commands.every((entry) => (entry.deadlineAt ?? Infinity) <= replaced.workDeadline)).toBe(true);
    expect(commands.at(-1)?.names?.every((name) => name.startsWith('V'))).toBe(true);
    expect(
      replaced.trace
        .filter((entry) => entry.kind === 'worker')
        .every((entry) => /\/assets\/explorationWorker-[^/]+\.js$/.test(entry.url ?? '')),
    ).toBe(true);
    expect(wasmRequests).toHaveLength(positiveWasmCount);
    expect(replaced.workExpired).toBe(false);
    expect(replaced.workElapsed).toBeLessThanOrEqual(30000);
    const terminals = replaced.trace.filter((entry) => entry.kind === 'response' && entry.type === 'optimization-completed');
    expect(terminals.reduce((sum, entry) => sum + (entry.queries ?? 0), 0)).toBeLessThanOrEqual(5);
  } finally {
    checkpoints.last = await page.evaluate(() => {
      const harness = (window as unknown as HarnessWindow).nativeOptimization;
      harness.dispose();
      return harness.capture();
    });
    await info.attach('production-explorer-wasm-join', {
      body: JSON.stringify(
        { scope: 'actual-existing-worker-public-unqualified-optimization-not-teacher-facade', assets, edges, wasmRequests, checkpoints },
        (_key, value) => (typeof value === 'bigint' ? value.toString() + 'n' : value),
        2,
      ),
      contentType: 'application/json',
    });
  }
});
