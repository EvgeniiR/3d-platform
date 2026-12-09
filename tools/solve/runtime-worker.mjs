import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
// Private worker: each invocation owns a fresh solver module graph and memo cache.
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { RUNTIME_CASES, runtimeDistribution, runtimeObservations } from './runtime.mjs';

const options = JSON.parse(process.argv[2] ?? '{}');
const entry = RUNTIME_CASES.find(({ id }) => id === options.id);
if (
  !entry ||
  !['samples', 'warmup', 'memoCalls'].every((key) => Number.isSafeInteger(options[key]) && options[key] >= (key === 'memoCalls' ? 1 : 0))
)
  throw new Error('Invalid private runtime worker request');
let server, report;
try {
  server = await createServer({
    configFile: false,
    root: options.root ?? fileURLToPath(new URL('../../', import.meta.url)),
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    logLevel: 'silent',
  });
  const load = (path) => server.ssrLoadModule(`/src/${path}.ts`);
  const { setAppLocale } = await load('i18n/locale');
  setAppLocale('ru');
  let input, call, metadata;
  if (entry.scope === 'public-solve') {
    const { LIBRARY, loadLibraryTask } = await load('tasks/library');
    const { taskSolveInput } = await load('tasks/taskSolveInput');
    const { solve } = await load('solve/solvers');
    const { TEACHER_REFERENCES } = await load('solve/bench/references');
    const task = entry.fixture ?? LIBRARY.find(({ id }) => id === entry.task);
    if (!task) throw new Error(`Unknown library task ${entry.task}`);
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw new Error(loaded.error);
    const { scene, slots, statement } = loaded.loaded;
    const built = taskSolveInput({
      scene,
      slots,
      taskKind: task.kind,
      scale: { kind: 'plain' },
      statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: task.id } },
    });
    if (!built) throw new Error(`Cannot assemble ${entry.task}`);
    input = { ...built, method: entry.method };
    call = (value) => solve(task.kind, value);
    const reference = TEACHER_REFERENCES.find(({ task: id, method }) => id === entry.task && method === entry.method);
    metadata = {
      scope: entry.scope,
      sourceIdentity: createHash('sha256').update(JSON.stringify(task)).digest('hex'),
      profiling: options.profile ?? 'off',
      kind: task.kind,
      template: task.template.id,
      method: entry.method,
      locale: 'ru',
      chapter: input.chapter,
      corpusMembership: entry.membership ?? 'not-declared',
      obligation: entry.obligation ?? null,
      reference: reference
        ? {
            provenance: reference.provenance.status,
            pedagogy: reference.validation.pedagogy,
            membership: reference.acceptance?.membership ?? 'not-declared',
          }
        : { provenance: 'not-enrolled', pedagogy: 'unreviewed', membership: 'not-declared' },
      strategy: 'public dispatch with production activation and limits; selected rule IDs observed from checked proof',
      searchLimits: {
        status: 'reported-with-explicit-availability',
        source: 'outcome.search: actual search allocations or coordinate request limits, explicit no-search or unavailable',
      },
      searchCaps: {
        status: 'reported-with-explicit-availability',
        source: 'outcome.search: actual search/coordinate request cap hits, explicit no-search or unavailable',
      },
    };
  } else {
    const { sectionInput } = await load('solve/sections/prepare.testSupport');
    const { solveSection } = await load('solve/sections/solve');
    const { SECTION_AREA_PLANNERS } = await load('solve/sections/registry');
    input = { ...sectionInput(entry.family), method: 'synthetic', chapter: 'perpendicularity' };
    call = (value) => solveSection(value, 'section', { planners: SECTION_AREA_PLANNERS });
    metadata = {
      scope: entry.scope,
      kind: 'section',
      template: entry.family,
      method: 'synthetic',
      locale: 'ru',
      chapter: input.chapter,
      source: 'src/solve/sections/prepare.testSupport.ts: sectionInput; default exact dimensions and ratios',
      reference: {
        provenance: 'standalone-engineering-fixture',
        pedagogy: 'unreviewed',
        membership: 'calibration',
        membershipSource: 'src/solve/sections/sourceAcceptance.regression.test.ts: default size=6 probes',
      },
      strategy: "standalone solveSection; focused, gated rules; producers='first'; default search limits with recipe allowances",
      publicAvailability: 'not-measured: this case bypasses public dispatch',
      memoization: 'not-applicable: standalone solveSection has no memo API',
      searchLimits: { status: 'retained-when-searched', source: 'outcome.attempts[].allocatedLimits' },
      searchCaps: { status: 'retained-when-searched', source: 'outcome.stats.caps and outcome.attempts[].found.stats.caps' },
    };
  }
  function observation(outcome) {
    const solution = outcome.solution;
    const proof = outcome.diagnostics?.proof ?? outcome.proof;
    return {
      profiling: phaseObservation ?? { status: 'unavailable', reason: 'Profiling disabled.' },
      success: outcome.ok === true || outcome.status === 'proved',
      status: outcome.status ?? (outcome.ok ? 'ok' : 'refused'),
      ...(outcome.error ? { error: outcome.error } : {}),
      ...(outcome.reason ? { reason: outcome.reason } : {}),
      ...(outcome.detail ? { detail: outcome.detail } : {}),
      steps: solution?.steps.length ?? null,
      answer: solution ? { tex: solution.answerTex, text: solution.answerText ?? null, argument: solution.argument ?? null } : null,
      proof: proof
        ? {
            kind: outcome.diagnostics?.kind ?? 'semantic-proof',
            cost: proof.cost ?? null,
            applications: proof.applications?.length ?? null,
            usedRuleIds: [...new Set(proof.applications?.map((app) => app.rule ?? app.binding.kind) ?? [])].sort(),
            ...(proof.candidate
              ? {
                  coordinateBudget: { recipe: proof.candidate.recipe, limits: proof.candidate.limits, usage: proof.usage },
                }
              : {}),
          }
        : null,
      search:
        outcome.search && typeof outcome.search === 'object'
          ? outcome.search
          : outcome.stats
            ? {
                status: outcome.search ?? null,
                planId: outcome.planId ?? null,
                stats: outcome.stats,
                attempts:
                  outcome.attempts?.map(({ id, allocatedLimits, found }) => ({
                    id,
                    allocatedLimits,
                    status: found.status,
                    stats: found.stats,
                  })) ?? [],
              }
            : null,
    };
  }
  const { observeSolve } = await load('solve/observation');
  const rawCall = call;
  let phaseObservation;
  if (options.profile === 'on')
    call = (value) => {
      const captured = observeSolve(() => rawCall(value));
      phaseObservation = captured.observation;
      return captured.value;
    };
  const start = performance.now();
  const first = call(input);
  const coldMs = performance.now() - start;
  const coldObservation = observation(first);
  let warmAnswerMiss = null,
    memoized = null;
  if (options.samples) {
    for (let i = 0; i < options.warmup; i++) call(structuredClone(input));
    const times = [],
      observations = [];
    for (let i = 0; i < options.samples; i++) {
      const fresh = structuredClone(input);
      const start = performance.now();
      const outcome = call(fresh);
      times.push(performance.now() - start);
      observations.push(observation(outcome));
    }
    warmAnswerMiss = { ...runtimeDistribution(times), observations: runtimeObservations(observations) };
    if (entry.scope === 'public-solve') {
      const times = [],
        observations = [];
      for (let i = 0; i < options.samples; i++) {
        let outcome;
        const start = performance.now();
        for (let j = 0; j < options.memoCalls; j++) outcome = call(input);
        times.push((performance.now() - start) / options.memoCalls);
        observations.push(observation(outcome));
      }
      memoized = { ...runtimeDistribution(times), callsPerSample: options.memoCalls, observations: runtimeObservations(observations) };
    }
  }
  report = { metadata, coldMs, coldObservation, warmAnswerMiss, memoized };
} finally {
  if (server) await server.close();
}
const output = JSON.stringify({ ...report, peakRssKiB: process.resourceUsage().maxRSS });
if (options.output) writeFileSync(options.output, output);
else console.log(output);
