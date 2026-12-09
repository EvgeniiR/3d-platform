import { createHash, randomUUID } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { identifySolverSource } from './sourceIdentity.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');

export function identifyGridRun(root, options) {
  const filters = (values) => (values ? [...new Set(values)].sort() : null);
  const manifest = {
    version: 1,
    source: identifySolverSource(root),
    scope: {
      tier: options.tier,
      stride: options.stride,
      figures: filters(options.figure),
      kinds: filters(options.kind),
      review: options.review,
    },
    // Each child starts with a cold cache, so the batch size affects the timing conditions.
    runtime: { node: process.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model ?? null, batch: options.batch },
  };
  return { id: hash(JSON.stringify(manifest)), manifest };
}

// Legacy tier folders have no verified provenance. They remain outside this namespace.
export const gridRunPath = (out, runId) => join(out, 'chunks', runId);

export function openGridCheckpoints(out, run, fresh) {
  const path = gridRunPath(out, run.id);
  const manifestPath = join(path, 'manifest.json');
  if (fresh) rmSync(path, { recursive: true, force: true });
  const contents = `${JSON.stringify(run.manifest, null, 2)}\n`;
  if (!existsSync(path)) {
    mkdirSync(path, { recursive: true });
    writeFileSync(manifestPath, contents, { flag: 'wx' });
  } else if (!existsSync(manifestPath) || readFileSync(manifestPath, 'utf8') !== contents) {
    throw new Error('Grid checkpoint manifest does not match this run. Use --fresh or a different --out directory.');
  }
  return path;
}

export function assertGridSource(root, source) {
  if (JSON.stringify(identifySolverSource(root)) !== JSON.stringify(source)) {
    throw new Error('The source changed during the grid run. Rerun to measure the current source.');
  }
}

export const gridCheckpointPath = (path, chunk) => join(path, `${chunk.replace('/', '__')}.json`);

export function readGridCheckpoint(file) {
  if (!existsSync(file)) return { complete: false, rows: [] };
  const checkpoint = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof checkpoint?.complete !== 'boolean' || !Array.isArray(checkpoint.rows))
    throw new Error(`Invalid grid checkpoint ${file}. Use --fresh to start the run again.`);
  return checkpoint;
}

export function publishGridCheckpoint(root, source, pending, file) {
  // The child stages its batch away from the resume data. A failed source check or an interruption
  // can only discard the in-flight batch, while earlier verified batches remain resumable.
  assertGridSource(root, source);
  renameSync(pending, file);
}

function isRunning(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'EPERM') return true;
    if (error.code !== 'ESRCH') throw error;
    return false;
  }
}

function readOwner(lock) {
  try {
    return readFileSync(lock, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export function lockGridOutput(out) {
  mkdirSync(out, { recursive: true });
  const attempt = mkdtempSync(join(out, '.grid-lock-'));
  const owner = join(attempt, 'owner');
  try {
    writeFileSync(owner, `${process.pid}\n${randomUUID()}\n`);
    for (let generation = 0; ;) {
      const lock = join(out, generation ? `.lock.${generation}` : '.lock');
      try {
        linkSync(owner, lock);
        return () => rmSync(lock, { force: true });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      const marker = readOwner(lock);
      if (marker === null) continue;
      const pid = Number(marker.split('\n', 1)[0]);
      if (isRunning(pid)) throw new Error(`Another grid run (pid ${pid}) owns ${out}`);
      // Advance only past a marker the dead owner left in place. A cleanly released marker can
      // be replaced at this generation, including by a process that reused the owner's PID.
      if (readOwner(lock) !== marker) continue;
      generation++;
    }
  } finally {
    rmSync(attempt, { recursive: true, force: true });
  }
}
