/** Explicit offline capture/replay. The input file contains frozen original loaded requests, never regenerated statement IDs. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const usage =
  'Usage: node tools/solve/capture.mjs manifest|capture|replay --inputs original-inputs.json --task ID --method synthetic|traces --file capture.bin [--maximum 1]';
export function parseCaptureArguments(args) {
  const [action, ...rest] = args;
  if (!['manifest', 'capture', 'replay'].includes(action)) throw Error(usage);
  const options = { action, maximum: 1 };
  const seen = new Set();
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i],
      value = rest[i + 1],
      key = flag?.slice(2);
    if (!['inputs', 'task', 'method', 'file', 'maximum'].includes(key) || value === undefined || seen.has(key)) throw Error(usage);
    seen.add(key);
    options[key] = key === 'maximum' ? Number(value) : value;
  }
  if (
    !options.inputs ||
    !options.task ||
    !options.file ||
    !['synthetic', 'traces'].includes(options.method) ||
    !Number.isSafeInteger(options.maximum) ||
    options.maximum < 1 ||
    options.maximum > 32
  )
    throw Error(usage);
  return options;
}
function codeIdentity() {
  const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  // A HEAD label alone is insufficient: reject dirty and untracked source before importing the solver.
  if (git(['status', '--porcelain', '--untracked-files=all'])) throw Error('Capture requires a clean tracked source tree');
  const revision = git(['rev-parse', 'HEAD']);
  const hash = createHash('sha256');
  for (const path of git(['ls-files', '-z']).split('\0').filter(Boolean).sort()) {
    hash
      .update(path)
      .update('\0')
      .update(readFileSync(resolve(root, path)))
      .update('\0');
  }
  return { revision, sourceDigest: hash.digest('hex'), node: process.version, v8: process.versions.v8 };
}
async function run(options) {
  const code = codeIdentity();
  if (options.action === 'capture' && existsSync(options.file)) throw Error('Capture output already exists');
  if (statSync(options.inputs).size > 64 * 1024 * 1024) throw Error('Input file byte limit');
  const rows = JSON.parse(readFileSync(options.inputs, 'utf8'), (_key, value) =>
    value && typeof value === 'object' && Object.keys(value).length === 1 && typeof value.$bigint === 'string'
      ? BigInt(value.$bigint)
      : value,
  );
  const matches = rows.filter((row) => row.taskId === options.task && row.selectedMethod === options.method);
  if (matches.length !== 1 || !['section', 'section-kind'].includes(matches[0].authored.kind))
    throw Error('Expected one supported original section request');
  const row = matches[0];
  let server;
  try {
    server = await createServer({
      configFile: false,
      root,
      server: { middlewareMode: true, watch: null, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      appType: 'custom',
      logLevel: 'silent',
    });
    const load = (path) => server.ssrLoadModule(`/src/${path}.ts`);
    const { taskSolveInput } = await load('tasks/taskSolveInput');
    const {
      captureDataDigest,
      CAPTURE_LIMITS,
      createSectionCaptureObserver,
      encodeReplayCapture,
      decodeReplayCapture,
      replayOriginalCapture,
    } = await load('solve/bench/replayCapture');
    const { findLibraryTask } = await load('tasks/library');
    const { inputIdentity } = await load('solve/bench/comparisonExport');
    const authored = findLibraryTask(row.taskId);
    if (!authored || captureDataDigest(authored) !== captureDataDigest(row.authored) || inputIdentity(authored) !== row.inputId)
      throw Error('Frozen original task does not match the pinned canonical source');
    const { setAppLocale } = await load('i18n/locale');
    setAppLocale('ru');
    const { scene, slots, statement, route } = row.loaded;
    const built = taskSolveInput({
      scene,
      slots,
      taskKind: row.authored.kind,
      scale: { kind: 'plain' },
      statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: row.taskId } },
      ...(route ? { route } : {}),
    });
    if (!built) throw Error('Cannot assemble original loaded request');
    const input = { ...built, method: options.method, ...(route ? { route } : {}) };
    const source = { task: row.taskId, method: options.method, kind: row.authored.kind, taskDigest: captureDataDigest(row), input };
    const manifest = {
      schema: 'original-section-capture-manifest-v1',
      code,
      task: source.task,
      method: source.method,
      kind: source.kind,
      canonicalInputIdentity: row.inputId,
      loadedInputDigest: source.taskDigest,
      assembledInputDigest: captureDataDigest(input),
      route: route ?? null,
      locale: 'ru',
      adapter: 'section-v1',
      scope: 'observed-retained-prefix',
      maximum: options.maximum,
      captureLimits: {
        ...CAPTURE_LIMITS,
        decoder: 'Raw byte limit before V8 decoding; expanded node/byte/nesting checks after decoding. No hard heap or wall-clock claim.',
      },
      proofLimits: 'Original allocated per-plan limits are retained; production defaults are unchanged.',
      integrity:
        'SHA-256 detects byte changes; exact trusted local code/source adapters and independent replay decide acceptance, not artifact authenticity.',
      publication: 'Stored render plan is observation only; fresh replay checks proof and goal policy, not publication or optimality.',
    };
    if (options.action === 'manifest') {
      console.log(JSON.stringify(manifest, null, 2));
      return;
    }
    if (options.action === 'capture') {
      // Print the prospective manifest before any original solver execution.
      console.error(JSON.stringify(manifest));
      const { observeCompetitions } = await load('solve/claim/competition');
      const { solve } = await load('solve/solvers');
      const observer = createSectionCaptureObserver(code, source, options.maximum);
      const outcome = observeCompetitions(observer.observe, () => solve(source.kind, input));
      const capture = observer.finish();
      // A capture is deliverable only when its own fresh decoded certificate replays.
      const bytes = encodeReplayCapture(capture);
      const proof = replayOriginalCapture(decodeReplayCapture(bytes, code, source));
      writeFileSync(options.file, bytes, { flag: 'wx' });
      console.log(
        JSON.stringify({
          ...manifest,
          observed: capture.observed,
          bytes: bytes.length,
          publicOutcome: outcome.ok ? 'ok' : 'refused',
          replayed: proof.length,
        }),
      );
    } else {
      if (statSync(options.file).size > CAPTURE_LIMITS.bytes + 84) throw Error('Capture byte limit');
      const capture = decodeReplayCapture(readFileSync(options.file), code, source);
      const proofs = replayOriginalCapture(capture);
      console.log(
        JSON.stringify({ ...manifest, observed: capture.observed, replayed: proofs.length, roots: proofs.map((proof) => proof.root) }),
      );
    }
  } finally {
    await server?.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await run(parseCaptureArguments(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
