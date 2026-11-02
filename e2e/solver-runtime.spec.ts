import { execFileSync } from 'node:child_process';
import { availableParallelism, cpus, freemem, loadavg, platform, release, totalmem } from 'node:os';
import type { Locator, Page } from '@playwright/test';
import type { SolveSearchDiagnostics } from '../src/solve/searchDiagnostics';
import type { SolverRequest, SolverCommand, SolverResponse } from '../src/app/solverProtocol';
import type { Rad } from '../src/math/rad';
import { radEq } from '../src/math/rad';
import { expect, test } from './fixtures';
import { closeDisplayMenu, openDocumentState, openViewMenu, pointLabelAnchors, waitForScene } from './helpers';
import { BROWSER_RUNTIME_CASES, browserRuntimeFixture } from './solver-runtime-cases';
import { controlWorkerMessages, type WorkerWindow } from './solver-worker-control';

function sampleCount(name: string, fallback: number): number {
  const text = process.env[name] ?? String(fallback);
  if (!/^[1-9]\d*$/.test(text) || !Number.isSafeInteger(Number(text))) throw new Error(`${name} must be a positive safe integer`);
  return Number(text);
}
const coldSamples = sampleCount('SOLVER_RUNTIME_COLD_SAMPLES', 3);
const warmSamples = sampleCount('SOLVER_RUNTIME_SAMPLES', 10);
const distribution = (samplesMs: number[]) => {
  const sorted = [...samplesMs].sort((a, b) => a - b);
  return {
    samplesMs,
    samples: sorted.length,
    p50Ms: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
    minMs: sorted[0],
    maxMs: sorted.at(-1),
  };
};

interface Sample {
  mode: 'cold-worker' | 'warm-worker-cached';
  startedMs: number;
  selectedMs: number;
  completedMs: number;
  framesBeforeSelected: number;
  longestFrameGapMs: number;
  success: boolean;
  answerTex: string | null;
  refusal: string | null;
  method: string | null;
  proofKind: string | null;
  rules: string[];
  rootSquared: string | null;
  selectedSearch: SolveSearchDiagnostics | null;
  discoverySearch: { method: string; search: SolveSearchDiagnostics | null }[];
  outcomeFingerprint: string;
}
interface Probe {
  pending: boolean;
  samples: Sample[];
}
type ProbeWindow = Window & { solverRuntimeProbe: Probe };

interface CameraProbe {
  actionStartMs: number | null;
  changedMs: number | null;
  renderedMs: number | null;
  trustedClick: boolean;
}
type CameraProbeWindow = Window & { solverRuntimeCameraProbe: CameraProbe };

/** Timestamp the real click and the drawing's frames, independently of Playwright polling latency. */
async function observeCamera(button: Locator): Promise<void> {
  await button.evaluate((element) => {
    const anchors = () =>
      Array.from(document.querySelectorAll<HTMLElement>('.viewport-labels [data-point-label]'), (label) => ({
        id: label.dataset.pointLabel,
        transform: label.style.transform,
      }));
    const before = JSON.stringify(anchors());
    if (before === '[]') throw new Error('The camera probe needs rendered point anchors');
    const probe: CameraProbe = { actionStartMs: null, changedMs: null, renderedMs: null, trustedClick: false };
    (window as unknown as CameraProbeWindow).solverRuntimeCameraProbe = probe;
    element.addEventListener(
      'click',
      (event) => {
        probe.actionStartMs = performance.now();
        probe.trustedClick = event.isTrusted;
      },
      { once: true, capture: true },
    );
    const frame = () => {
      if (probe.changedMs !== null) {
        // A subsequent animation frame proves the changed drawing had a rendering opportunity.
        probe.renderedMs = performance.now();
        return;
      }
      if (probe.actionStartMs !== null && JSON.stringify(anchors()) !== before) probe.changedMs = performance.now();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

/** Use the exact asset the application launches, including production chunking and dynamic imports. */
async function builtWorkerURL(observed: readonly string[]): Promise<string> {
  const ordinaryRuntime = () => observed.find((url) => /\/assets\/solverWorker-[^/]+\.js$/.test(url));
  await expect.poll(ordinaryRuntime).toBeTruthy();
  return ordinaryRuntime()!;
}

async function measureWorkers(page: Page, url: string, request: SolverRequest): Promise<Sample[]> {
  return page.evaluate(
    async ({ url, request, coldSamples, warmSamples }) => {
      const probe: Probe = { pending: false, samples: [] };
      (window as unknown as ProbeWindow).solverRuntimeProbe = probe;
      let id = 0;
      async function run(worker: Worker, mode: Sample['mode'], retain = true): Promise<void> {
        // No delayed replies, artificial work, cache flushing, GC forcing or modified search limits.
        // Warm requests cross postMessage again and exercise the worker's content-keyed input reuse.
        const commandId = ++id;
        const startedMs = performance.now();
        let frames = 0;
        let previousFrame = startedMs;
        let longestFrameGapMs = 0;
        let animation = 0;
        let sample: Sample | null = null;
        let selectedData = '';
        const tick = (now: number) => {
          frames++;
          longestFrameGapMs = Math.max(longestFrameGapMs, now - previousFrame);
          previousFrame = now;
          animation = requestAnimationFrame(tick);
        };
        animation = requestAnimationFrame(tick);
        probe.pending = true;
        try {
          await new Promise<void>((resolve, reject) => {
            worker.onerror = (event) => reject(new Error(event.message));
            worker.onmessageerror = () => reject(new Error('Native worker response could not be read'));
            worker.onmessage = ({ data }: MessageEvent<SolverResponse>) => {
              if (data.id !== commandId || data.key !== request.key) return;
              if (data.type === 'error') return reject(new Error(data.error));
              if (data.type === 'selected') {
                const outcome = data.outcome;
                selectedData = JSON.stringify(outcome, (_, value) => (typeof value === 'bigint' ? `${value}n` : value));
                const proof = outcome.ok ? outcome.diagnostics : undefined;
                const semantic = proof?.kind === 'semantic-proof' ? proof.proof : null;
                const root = semantic?.applications.find((app) => app.id === semantic.root.app)?.outputs[semantic.root.output];
                sample = {
                  mode,
                  startedMs,
                  selectedMs: performance.now() - startedMs,
                  completedMs: 0,
                  framesBeforeSelected: frames,
                  longestFrameGapMs,
                  success: outcome.ok,
                  answerTex: outcome.ok ? outcome.solution.answerTex : null,
                  refusal: outcome.ok ? null : outcome.error,
                  method: outcome.ok ? (outcome.solution.method ?? null) : null,
                  proofKind: proof?.kind ?? null,
                  rules: [...new Set(semantic?.applications.map((app) => app.rule) ?? [])].sort(),
                  selectedSearch: outcome.search ?? null,
                  discoverySearch: [],
                  outcomeFingerprint: '',
                  rootSquared:
                    root?.kind === 'distance-sq'
                      ? JSON.stringify(root.value, (_, value) => (typeof value === 'bigint' ? `${value}n` : value))
                      : null,
                };
              } else if (data.type === 'methods') {
                if (!sample) return reject(new Error('Method discovery overtook the selected result'));
                sample.completedMs = performance.now() - startedMs;
                sample.discoverySearch = data.methods.map(({ method, search }) => ({ method, search: search ?? null }));
                if (data.outcome && !data.outcome.ok) sample.refusal = data.outcome.error;
                if (retain) probe.samples.push(sample);
                resolve();
              }
            };
            worker.postMessage({ id: commandId, request } satisfies SolverCommand);
          });
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(selectedData));
          // Compare the complete mathematical outcome, presentation, cues and execution
          // evidence across cold and cached requests, independently of elapsed time.
          sample!.outcomeFingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
        } finally {
          probe.pending = false;
          cancelAnimationFrame(animation);
        }
      }
      for (let i = 0; i < coldSamples; i++) {
        const worker = new Worker(url, { type: 'module' });
        try {
          await run(worker, 'cold-worker');
        } finally {
          worker.terminate();
        }
      }
      const warm = new Worker(url, { type: 'module' });
      try {
        await run(warm, 'warm-worker-cached', false);
        for (let i = 0; i < warmSamples; i++) await run(warm, 'warm-worker-cached');
      } finally {
        warm.terminate();
      }
      return probe.samples;
    },
    { url, request, coldSamples, warmSamples },
  );
}

function expectExecutionEvidence(search: SolveSearchDiagnostics | null): void {
  expect(search).not.toBeNull();
  if (!search) return;
  expect(search.status).not.toBe('unavailable');
  if (search.status === 'searched') {
    expect(search.attempts.length).toBeGreaterThan(0);
    for (const attempt of search.attempts) {
      expect(attempt.execution).not.toBeNull();
      expect(attempt.execution?.ruleIds.length).toBeGreaterThan(0);
      for (const cap of attempt.stats.caps) expect(cap in attempt.allocatedLimits).toBe(true);
    }
  } else if (search.status === 'coordinate-budget') {
    for (const cap of search.caps) expect(cap in search.limits).toBe(true);
  } else {
    expect(search.outcome).toBeTruthy();
  }
}

test.use({ viewport: { width: 1920, height: 1080 } });
for (const entry of BROWSER_RUNTIME_CASES) {
  test(`native worker runtime: ${entry.membership} ${entry.task}/${entry.method}`, async ({ page, browser }, testInfo) => {
    test.setTimeout(Math.max(test.info().timeout, 180_000));
    const fixture = browserRuntimeFixture(entry);
    const refused = 'expectation' in entry && entry.expectation === 'refused';
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => consoleErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    const applicationWorkers: string[] = [];
    page.on('worker', (worker) => applicationWorkers.push(worker.url()));
    await controlWorkerMessages(page);
    await page.goto('/?lang=ru');
    await waitForScene(page);
    await openDocumentState(page, fixture.state);
    // Finish the application's own discovery before the serial measurement: no competing solver work.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const messages = (window as unknown as WorkerWindow).solverWorkerMessages;
            const command = messages.commands.at(-1);
            return command !== undefined && messages.messages.some((message) => message.id === command.id && message.type === 'methods');
          }),
        { timeout: Math.max(test.info().timeout, 60_000) },
      )
      .toBe(true);
    await expect(page.locator('.task-panel').getByRole('status').filter({ hasText: 'Подготавливаем решение…' })).toHaveCount(0);
    if (refused) {
      await expect(page.locator('.task-panel .solution-method__reason')).not.toHaveText('');
      await expect(page.locator('.answer__value, .scene-label--cue')).toHaveCount(0);
    }
    const url = await builtWorkerURL(applicationWorkers);
    const before = await pointLabelAnchors(page);
    // Measure the visible camera action and its rendering; prepare menu navigation before the timed probe.
    const cameraMenu = await openViewMenu(page);
    const cameraButton = cameraMenu.getByRole('button', { name: 'сверху', exact: true });
    await observeCamera(cameraButton);
    const measuring = measureWorkers(page, url, fixture.request);
    // Observe actual in-flight native execution, never a fabricated pending state.
    await expect.poll(() => page.evaluate(() => (window as unknown as ProbeWindow).solverRuntimeProbe?.pending ?? false)).toBe(true);
    await cameraButton.click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as CameraProbeWindow).solverRuntimeCameraProbe.renderedMs))
      .not.toBeNull();
    await expect.poll(() => pointLabelAnchors(page)).not.toEqual(before);
    const camera = await page.evaluate(() => (window as unknown as CameraProbeWindow).solverRuntimeCameraProbe);
    expect(camera.trustedClick).toBe(true);
    expect(camera.actionStartMs).not.toBeNull();
    expect(camera.changedMs).not.toBeNull();
    expect(camera.renderedMs).not.toBeNull();
    const actionStartMs = camera.actionStartMs!;
    const renderedMs = camera.renderedMs!;
    await closeDisplayMenu(page);
    const samples = await measuring;
    const overlap = samples.filter((sample) => sample.startedMs <= actionStartMs && sample.startedMs + sample.selectedMs >= renderedMs);
    const report = {
      schemaVersion: 1,
      timestamp: new Date().toISOString(),
      revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      dirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()),
      case: entry,
      context: {
        kind: fixture.request.kind,
        locale: fixture.request.locale,
        scale: fixture.request.input.scale,
        chapter: fixture.request.input.chapter,
        route: fixture.request.input.route ?? null,
      },
      source: {
        template: fixture.state.scene.template,
        slots: fixture.state.slots,
        names: fixture.state.scene.points.map(({ id, name }) => ({ id, name })),
      },
      environment: {
        browser: browser.version(),
        executable: testInfo.project.use.launchOptions?.executablePath ?? browser.browserType().executablePath(),
        viewport: page.viewportSize(),
        device: await page.evaluate(() => ({
          dpr: devicePixelRatio,
          userAgent: navigator.userAgent,
          hardwareConcurrency: navigator.hardwareConcurrency,
        })),
        platform: platform(),
        release: release(),
        cpu: cpus()[0]?.model,
        logicalCpus: cpus().length,
        availableParallelism: availableParallelism(),
        totalMemoryBytes: totalmem(),
        freeMemoryBytes: freemem(),
        loadAverage: loadavg(),
        concurrentBrowserWorkers: testInfo.config.workers,
      },
      execution: {
        workerURL: url,
        protocol: 'Production ordinary solver protocol on one retained native worker',
        clock: 'Browser performance.now; milliseconds from postMessage to native selected/methods response',
        cold: 'Fresh native worker and JavaScript module graph; browser HTTP/OS caches are retained',
        warm: 'One unrecorded warmup, then identical source data cloned through postMessage; bounded worker input reuse stays enabled',
        selected: 'Includes transport and cache lookup; cache misses also include preparation, search, replay and public presentation',
        completed: 'Includes selected solve plus discovery of all method options and any refusal refinement',
        percentiles: 'Nearest-rank; every raw sample retained; three cold samples do not establish a population p95',
        budgets: 'Unmodified production activation, strategies and default search limits; no time-based search cutoff',
        caps: {
          status: 'recorded',
          source:
            'Every sample retains selectedSearch and discoverySearch: actual competition attempts/effective budgets/cap hits or explicit no-search classification; coordinate sections retain their whole request budget ledger',
          accounting:
            'Outcome evidence describes its retained computation, not fresh work on cache hits; selected, discovery and repeated requests may share it',
        },
        interpretation:
          'Raw workstation observations evaluated against a separately frozen engineering budget; neither a global CI latency SLA nor human teaching review',
      },
      responsiveness: {
        criterion:
          'For the slow pyramid geometric challenge, the camera visibly changes and animation frames render before an actual selected response arrives',
        actionStartMs,
        changedMs: camera.changedMs,
        renderedMs,
        trustedClick: camera.trustedClick,
        overlappingSelectedRequests: overlap.length,
        samplesWithPendingAnimationFrames: samples.filter((sample) => sample.framesBeforeSelected > 0).length,
      },
      modes: Object.fromEntries(
        (['cold-worker', 'warm-worker-cached'] as const).map((mode) => {
          const selected = samples.filter((sample) => sample.mode === mode);
          return [
            mode,
            {
              selected: distribution(selected.map((sample) => sample.selectedMs)),
              completed: distribution(selected.map((sample) => sample.completedMs)),
            },
          ];
        }),
      ),
      samples,
    };
    await testInfo.attach('solver-runtime.json', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
    expect(samples).toHaveLength(coldSamples + warmSamples);
    for (const sample of samples) {
      expect(sample.outcomeFingerprint).toBe(samples[0].outcomeFingerprint);
      expectExecutionEvidence(sample.selectedSearch);
      expect(sample.discoverySearch.map(({ method }) => method)).toEqual(['synthetic', 'traces', 'volume', 'coordinate']);
      for (const method of sample.discoverySearch) {
        const unavailable =
          'unavailableDiscovery' in entry ? entry.unavailableDiscovery.find((expected) => expected.method === method.method) : undefined;
        if (unavailable) expect(method.search).toEqual(unavailable.search);
        else expectExecutionEvidence(method.search);
      }
      expect(sample.success).toBe(!refused);
      if (refused) {
        expect(sample.refusal).toBeTruthy();
        expect(sample.refusal).not.toMatch(/planner|budget|search|internal-error|undefined|NaN|\{\{/i);
        expect(sample.answerTex).toBeNull();
        expect(sample.proofKind).toBeNull();
        expect(sample.rules).toEqual([]);
      } else {
        expect(sample.method).toBe(entry.method);
        expect(sample.answerTex).toBeTruthy();
        expect(sample.refusal).toBeNull();
      }
      expect(sample.selectedMs).toBeGreaterThanOrEqual(0);
      expect(sample.completedMs).toBeGreaterThanOrEqual(sample.selectedMs);
      if (fixture.reference) {
        expect(sample.proofKind).toBe('semantic-proof');
        expect(sample.rules).toContain('inverse.box-edge');
        expect(sample.rootSquared).not.toBeNull();
        const root: Rad = JSON.parse(sample.rootSquared!, (_, value) =>
          typeof value === 'string' && /^-?\d+n$/.test(value) ? BigInt(value.slice(0, -1)) : value,
        );
        expect(radEq(root, fixture.reference.expected.squared)).toBe(true);
      }
    }
    if (entry.task === 'school-pyramid4-far-vertex-face-distance' && entry.method === 'synthetic')
      expect(overlap.length).toBeGreaterThan(0);
    expect(consoleErrors).toEqual([]);
  });
}
