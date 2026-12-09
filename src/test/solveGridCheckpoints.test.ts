import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished, test, vi } from 'vitest';
// @ts-expect-error The Node CLI is JavaScript; exercise its checkpoint operations through their public entry points.
import * as checkpoints from '../../tools/solve/gridCheckpoints.mjs';

const { gridCheckpointPath, identifyGridRun, lockGridOutput, openGridCheckpoints, publishGridCheckpoint, readGridCheckpoint } = checkpoints;

const scope = { tier: 'core', stride: 1, figure: null, kind: null, review: true, batch: 200 };

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'grid-checkpoints-test-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const root = join(directory, 'repo');
  const out = join(directory, 'out');
  mkdirSync(root);
  mkdirSync(out);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const commit = () => git('-c', 'user.name=Grid Test', '-c', 'user.email=grid@example.test', 'commit', '-qm', 'Fixture');
  git('init', '-q');
  const tracked = join(root, 'geometry source.ts');
  writeFileSync(tracked, 'source');
  writeFileSync(join(root, '.gitignore'), '*.ignored\n');
  git('add', '.');
  commit();
  return { root, out, tracked, git, commit };
}

test('grid checkpoint identity includes the measurement scope and Git source content', () => {
  const { root, tracked, git, commit } = fixture();
  const clean = identifyGridRun(root, scope);
  assert.equal(clean.manifest.source.worktree, null);
  assert.notEqual(identifyGridRun(root, { ...scope, batch: 1 }).id, clean.id);
  assert.equal(
    identifyGridRun(root, { ...scope, kind: ['section', 'angle-lines'] }).id,
    identifyGridRun(root, { ...scope, kind: ['angle-lines', 'section'] }).id,
  );
  for (const change of [{ tier: 'mid' }, { stride: 2 }, { figure: ['cube'] }, { kind: ['section'] }, { review: false }]) {
    assert.notEqual(identifyGridRun(root, { ...scope, ...change }).id, clean.id);
  }
  writeFileSync(join(root, 'output.ignored'), 'ignored');
  assert.equal(identifyGridRun(root, scope).id, clean.id);
  writeFileSync(tracked, 'first edit');
  const dirty = identifyGridRun(root, scope);
  assert.notEqual(dirty.id, clean.id);
  writeFileSync(tracked, 'other edit');
  assert.notEqual(identifyGridRun(root, scope).id, dirty.id);
  const untracked = join(root, 'new.ts');
  writeFileSync(untracked, 'new');
  const firstUntracked = identifyGridRun(root, scope);
  writeFileSync(untracked, 'two');
  assert.notEqual(identifyGridRun(root, scope).id, firstUntracked.id);
  const symlink = join(root, 'selected-source');
  symlinkSync('new.ts', symlink);
  const firstLink = identifyGridRun(root, scope);
  rmSync(symlink);
  symlinkSync('geometry source.ts', symlink);
  assert.notEqual(identifyGridRun(root, scope).id, firstLink.id);
  git('add', '.');
  commit();
  const next = identifyGridRun(root, scope);
  assert.equal(next.manifest.source.worktree, null);
  assert.notEqual(next.manifest.source.revision, clean.manifest.source.revision);
});

test('filtered and legacy grid checkpoints cannot stand in for a full run', () => {
  const { root, out } = fixture();
  const legacy = join(out, 'chunks', 'core');
  mkdirSync(legacy, { recursive: true });
  const legacyMarker = join(legacy, 'cube__a6.jsonl.done');
  writeFileSync(legacyMarker, '1\n');
  const fullRun = identifyGridRun(root, scope);
  const filteredRun = identifyGridRun(root, { ...scope, kind: ['section'], review: false });
  const filtered = openGridCheckpoints(out, filteredRun, false);
  const file = gridCheckpointPath(filtered, 'cube/a6');
  const finished = { complete: true, rows: [{ key: 'section', measured: {} }] };
  writeFileSync(file, JSON.stringify(finished));
  assert.deepEqual(readGridCheckpoint(gridCheckpointPath(openGridCheckpoints(out, filteredRun, false), 'cube/a6')), finished);
  const full = openGridCheckpoints(out, fullRun, true);
  assert.deepEqual(readGridCheckpoint(gridCheckpointPath(full, 'cube/a6')), { complete: false, rows: [] });
  assert.ok(existsSync(legacyMarker));
  assert.ok(existsSync(file));
  writeFileSync(join(full, 'manifest.json'), '{}\n');
  assert.throws(() => openGridCheckpoints(out, fullRun, false), /manifest does not match/);
  assert.equal(openGridCheckpoints(out, fullRun, true), full);
});

test('a batch measured across a source edit cannot replace the verified checkpoint', () => {
  const { root, out, tracked } = fixture();
  const run = identifyGridRun(root, scope);
  const path = openGridCheckpoints(out, run, false);
  const file = gridCheckpointPath(path, 'cube/a6');
  const pending = join(path, 'pending.json');
  const prior = { complete: false, rows: [{ key: 'first', measured: {} }] };
  const next = { complete: true, rows: [...prior.rows, { key: 'second', measured: {} }] };
  writeFileSync(pending, JSON.stringify(prior));
  publishGridCheckpoint(root, run.manifest.source, pending, file);
  writeFileSync(pending, JSON.stringify(next));
  writeFileSync(tracked, 'edit during the batch');
  assert.throws(() => publishGridCheckpoint(root, run.manifest.source, pending, file), /source changed/);
  assert.deepEqual(readGridCheckpoint(file), prior);
  writeFileSync(tracked, 'source');
  publishGridCheckpoint(root, run.manifest.source, pending, file);
  assert.deepEqual(readGridCheckpoint(file), next);
  assert.equal(existsSync(pending), false);
});

test('grid output ownership is exclusive even when an earlier run left a stale lock', () => {
  const { out } = fixture();
  const stale = join(out, '.lock');
  writeFileSync(stale, '2147483647\n');
  const unlock = lockGridOutput(out);
  assert.throws(() => lockGridOutput(out), /Another grid run/);
  unlock();
  assert.ok(existsSync(stale));
  const unlockAgain = lockGridOutput(out);
  assert.throws(() => lockGridOutput(out), /Another grid run/);
  unlockAgain();
});

test('a lock released during the liveness check leaves one owner', () => {
  const { out } = fixture();
  const first = join(out, '.lock');
  writeFileSync(first, `${process.pid}\nprior owner\n`);
  const kill = process.kill;
  let unlockCompetitor: (() => void) | undefined;
  const liveness = vi
    .spyOn(process, 'kill')
    .mockImplementationOnce(() => {
      rmSync(first);
      unlockCompetitor = lockGridOutput(out);
      throw Object.assign(new Error('The prior owner exited'), { code: 'ESRCH' });
    })
    .mockImplementation(kill);
  try {
    assert.throws(() => lockGridOutput(out), /Another grid run/);
    assert.equal(existsSync(join(out, '.lock.1')), false);
  } finally {
    liveness.mockRestore();
    unlockCompetitor?.();
  }
});
