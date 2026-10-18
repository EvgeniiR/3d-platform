// The normal command is read-only. Baseline replacement requires the explicit writing flag.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const usage = 'Usage: node tools/solve/bench.mjs [--input corpus.json] [--format table|json] [--write-baseline]';
const args = process.argv.slice(2);
const options = { format: 'table', input: null, write: false };
let invalid = false;
const seen = new Set();
for (let i = 0; i < args.length; i += 1) {
  const flag = args[i];
  if (seen.has(flag)) {
    invalid = true;
    break;
  }
  seen.add(flag);
  if (flag === '--write-baseline') options.write = true;
  else if (flag === '--input' && args[i + 1] && !args[i + 1].startsWith('--')) options.input = args[++i];
  else if (flag === '--format' && ['table', 'json'].includes(args[i + 1])) options.format = args[++i];
  else {
    invalid = true;
    break;
  }
}

if (args.length === 1 && args[0] === '--help') {
  console.log(usage);
} else if (invalid) {
  console.error(usage);
  process.exitCode = 2;
} else {
  let server;
  try {
    server = await createServer({
      configFile: false,
      root: fileURLToPath(new URL('../../', import.meta.url)),
      server: { middlewareMode: true, watch: null, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      appType: 'custom',
      logLevel: 'silent',
    });
    const { collectCorpus, CORPUS_METHODS } = await server.ssrLoadModule('/src/solve/bench/corpus.ts');
    const { LIBRARY } = await server.ssrLoadModule('/src/tasks/library.ts');
    const { BENCHMARK_REFERENCES } = await server.ssrLoadModule('/src/solve/bench/references.ts');
    const { validateReference } = await server.ssrLoadModule('/src/solve/bench/references.validation.ts');
    const { createBaseline, parseBaseline, scoreCorpus, formatScore } = await server.ssrLoadModule('/src/solve/bench/scorer.ts');
    const { parseRefusals, retainRetiredLosses } = await server.ssrLoadModule('/src/solve/bench/refusals.ts');
    const inventory = LIBRARY.flatMap((task) => CORPUS_METHODS.map((method) => ({ task: task.id, method })));
    let checkedClaims = 0;
    for (const reference of BENCHMARK_REFERENCES) {
      const checks = validateReference(reference);
      if (!checks.length || !checks.some((check) => check.role === 'answer') || checks.some((check) => !check.holds)) {
        throw new Error(
          `Invalid teacher reference ${reference.task}/${reference.method}: ${checks
            .filter((check) => !check.holds)
            .map((check) => check.claim)
            .join('; ')}`,
        );
      }
      checkedClaims += checks.length;
    }
    const snapshot = options.input ? JSON.parse(await readFile(options.input, 'utf8')) : collectCorpus();
    if (
      snapshot?.schemaVersion !== 1 ||
      snapshot.locale !== 'ru' ||
      !Array.isArray(snapshot.records) ||
      !Array.isArray(snapshot.methods) ||
      JSON.stringify(snapshot.methods) !== JSON.stringify(CORPUS_METHODS)
    ) {
      throw new Error('Expected a complete schemaVersion 1 Russian printed corpus');
    }
    const baselinePath = new URL('../../src/solve/bench/bench-baseline.json', import.meta.url);
    const declared = parseRefusals(
      JSON.parse(await readFile(new URL('../../src/solve/bench/bench-refusals.json', import.meta.url), 'utf8')),
    );
    const committed = JSON.parse(await readFile(baselinePath, 'utf8'));
    const baseline = options.write
      ? retainRetiredLosses(createBaseline(snapshot.records, inventory), parseBaseline(committed), declared)
      : parseBaseline(committed, inventory);
    const score = scoreCorpus(snapshot.records, baseline, BENCHMARK_REFERENCES, 'full', declared);
    const referenceValidation = {
      references: BENCHMARK_REFERENCES.length,
      checkedClaims,
      truth: 'exact-independent-checks',
      scope: 'answer-and-selected-intermediates',
      proofReplay: 'not-performed-on-reference-prose',
      pedagogy: 'unreviewed',
      printedAnswerTruth: 'baseline-comparison-only',
    };
    if (options.write && !score.regressions.length) {
      await writeFile(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
      console.error(`Wrote ${baseline.records.length} baseline cases explicitly.`);
    }
    if (options.format === 'json') console.log(JSON.stringify({ schemaVersion: 1, ...score, referenceValidation }, null, 2));
    else {
      console.log(formatScore(score));
      console.log(
        `Reference validation: ${referenceValidation.references} references, ${checkedClaims} exact checks of answers and selected intermediates; reference prose is not replayed; pedagogy unreviewed. Core replay provenance is reported separately. Printed answers are compared to the baseline, not to teacher TeX.`,
      );
    }
    if (score.regressions.length) process.exitCode = 1;
  } catch (error) {
    console.error(`solve:bench: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    if (server) await server.close();
  }
}
