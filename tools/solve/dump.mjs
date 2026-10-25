// JSON stdout is the default; stderr is reserved for operational diagnostics.
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const usage = 'Usage: npm run --silent solve:dump -- [--format json|text|tuples]';
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log(usage);
} else if (args.length && (args.length !== 2 || args[0] !== '--format' || !['json', 'text', 'tuples'].includes(args[1]))) {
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
    const { collectCorpus } = await server.ssrLoadModule('/src/solve/bench/corpus.ts');
    // DISABLE_RECIPES=id,prefix*: the library without these recipes, to compare a retirement; not a baseline.
    const disabled = (process.env.DISABLE_RECIPES ?? '').split(',').filter(Boolean);
    const { withDisabledRecipes } = await server.ssrLoadModule('/src/solve/planning/techniques/legacy.ts');
    const snapshot = withDisabledRecipes(disabled, collectCorpus);
    const format = args[1] ?? 'json';
    if (format === 'text') console.log(snapshot.records.map(formatRecord).join('\n'));
    else console.log(JSON.stringify(format === 'tuples' ? snapshot.tuples : snapshot, null, 2));
    const failures = snapshot.records.filter((r) => !['ok', 'refused'].includes(r.status));
    if (failures.length) {
      console.error(`solve:dump: ${failures.length} failed task/method records (see stdout)`);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(`solve:dump: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    if (server) await server.close();
  }
}

function formatRecord(r) {
  const lines = [`########## ${r.task} | ${r.method} | ${r.title} | ${r.kind} | collection=${r.collection} | template=${r.template}`];
  if (r.status !== 'ok') return [...lines, `${r.status === 'refused' ? 'REFUSED' : r.status.toUpperCase()}: ${r.reason}`].join('\n');
  lines.push(`ANSWER: ${r.answer.text ?? ''} | ${r.answer.tex}`);
  if (r.route) lines.push(`ROUTE: ${JSON.stringify(r.route)} ROUTES: ${r.routes.map((x) => `${x.label}(${x.cost})`).join('; ')}`);
  r.steps.forEach((s, i) => {
    lines.push(`[${i + 1}] ${s.title}${s.defines ? ` {defines ${s.defines}}` : ''}`, ...s.lines.map((line) => `  $ ${line}`));
    if (s.note) lines.push(`  note: ${s.note}`);
  });
  return lines.join('\n');
}
