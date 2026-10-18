// Explicit collection versus cached reporting keeps an inspection from silently running a corpus.
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
const usage = `Usage: npm run --silent solve:coverage --
  --source library|configurations|<tasks.json> [--source-id id] [--collection code] [--task id] [--manifest] [--dump source.json]
  --read source.json [--read another-source.json] [--require-source id ...]
External tasks.json is {source: {id, selection}, tasks: LibraryTask[]}.
--manifest enumerates inputs without executing any solver. --dump preserves source evidence for --read.`;
export function parseCoverageArgs(args) {
  if (args.length === 1 && args[0] === '--help') return { help: true };
  const options = { reads: [], required: [] };
  const values = { '--source': 'source', '--source-id': 'id', '--collection': 'collection', '--task': 'task', '--dump': 'dump' };
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    if (flag === '--manifest') {
      if (options.manifest) throw new Error('Duplicate --manifest');
      options.manifest = true;
    } else if (flag === '--read' || flag === '--require-source' || Object.hasOwn(values, flag)) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`Expected a value after ${flag}`);
      if (flag === '--read') options.reads.push(value);
      else if (flag === '--require-source') options.required.push(value);
      else {
        const key = values[flag];
        if (options[key] !== undefined) throw new Error(`Duplicate ${flag}`);
        options[key] = value;
      }
    } else throw new Error(`Unknown option: ${flag}`);
  }
  if (!!options.source === !!options.reads.length) throw new Error('Choose exactly one of --source or --read');
  if (options.manifest && options.dump) throw new Error('--dump requires an executed collection, not --manifest');
  if (options.reads.length && ['manifest', 'id', 'collection', 'task', 'dump'].some((key) => options[key] !== undefined))
    throw new Error('Collection options require --source');
  return options;
}
export async function runCoverage(args, io = { out: console.log, err: console.error }) {
  let server;
  try {
    const options = parseCoverageArgs(args);
    if (options.help) {
      io.out(usage);
      return 0;
    }
    server = await createServer({
      configFile: false,
      root,
      server: { middlewareMode: true, watch: null, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      appType: 'custom',
      logLevel: 'silent',
    });
    const api = await server.ssrLoadModule('/src/solve/bench/coverage.ts');
    let sources;
    if (options.reads.length) sources = options.reads.map((path) => JSON.parse(readFileSync(path, 'utf8')));
    else {
      let tasks, id, selection;
      if (options.source === 'library') {
        tasks = (await server.ssrLoadModule('/src/tasks/library.ts')).LIBRARY;
        id = 'library';
        selection = 'all built-in task identities';
      } else if (options.source === 'configurations') {
        const configurations = await server.ssrLoadModule('/src/solve/bench/configurations.ts');
        tasks = configurations.enumerateCoverageConfigurations();
        id = `configurations-v${configurations.CONFIGURATION_DOMAIN.version}`;
        selection = JSON.stringify(configurations.CONFIGURATION_DOMAIN);
      } else {
        const external = JSON.parse(readFileSync(options.source, 'utf8'));
        if (!external?.source?.id || !external.source.selection || !Array.isArray(external.tasks))
          throw new Error('Expected external {source: {id, selection}, tasks: LibraryTask[]}');
        ({ tasks } = external);
        ({ id, selection } = external.source);
      }
      id = options.id ?? id;
      if (options.collection) {
        tasks = tasks.filter((task) => (task.collection ?? 'core') === options.collection);
        selection += `; collection=${options.collection}`;
      }
      if (options.task) {
        tasks = tasks.filter((task) => task.id === options.task);
        selection += `; task=${options.task}`;
      }
      if (!tasks.length) throw new Error('Source selection contains no tasks');
      const manifest = api.coverageManifest(tasks);
      // Validate identity membership even for enumeration-only output.
      const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
      const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim().length > 0;
      const source = { id, revision, dirty, collectedAt: new Date().toISOString(), selection };
      const empty = { schemaVersion: 1, type: 'solver-coverage-source', source, manifest, records: [] };
      api.validateCoverageSource(empty);
      if (options.manifest) {
        io.out(JSON.stringify({ ...empty, measurement: 'not-run' }, null, 2));
        return 0;
      }
      sources = [api.collectCoverageSource(tasks, source)];
      if (options.dump) writeFileSync(options.dump, `${JSON.stringify(sources[0], null, 2)}\n`);
    }
    const report = api.coverageReport(sources, options.required);
    io.out(JSON.stringify(report, null, 2));
    if (report.sources.some((source) => source.totals.failures || source.totals.invalidSchoolEvidencePairs)) return 1;
    return report.measurement === 'complete' ? 0 : 3;
  } catch (error) {
    io.err(`solve:coverage: ${error instanceof Error ? error.message : String(error)}\n${usage}`);
    return 2;
  } finally {
    if (server) await server.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await runCoverage(process.argv.slice(2));
