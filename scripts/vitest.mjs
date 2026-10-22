// Runs Vitest over both configurations: `vitest.config.ts` (modules shared between files) and
// `vitest.isolated.config.ts` (a fresh process per file). Arguments are Vitest's own; `--project`
// names are routed to the configuration that defines them, and a configuration with none of the
// requested projects is skipped. The exit code is non-zero when either run fails.
import { spawnSync } from 'node:child_process';

const SHARED = ['unit', 'regression', 'integration'];
const ISOLATED = ['unit-isolated', 'regression-isolated'];

const args = process.argv.slice(2);
const wanted = [];
const rest = [];
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--project' && i + 1 < args.length) wanted.push(args[++i]);
  else if (a.startsWith('--project=')) wanted.push(a.slice('--project='.length));
  else rest.push(a);
}

const runs = [
  { config: 'vitest.config.ts', names: SHARED },
  { config: 'vitest.isolated.config.ts', names: ISOLATED },
];
let status = 0;
for (const { config, names } of runs) {
  const mine = wanted.length === 0 ? [] : wanted.filter((n) => names.includes(n));
  if (wanted.length > 0 && mine.length === 0) continue;
  const projectArgs = mine.flatMap((n) => ['--project', n]);
  // A file filter or `related` list that matches nothing in one configuration is not a failure.
  const result = spawnSync('npx', ['vitest', ...rest.slice(0, 1), '-c', config, ...rest.slice(1), ...projectArgs, '--passWithNoTests'], {
    stdio: 'inherit',
  });
  if (result.status !== 0) status = result.status ?? 1;
}
process.exit(status);
