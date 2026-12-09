import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, readlinkSync, readSync } from 'node:fs';
import { join } from 'node:path';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const git = (root, ...args) =>
  execFileSync('git', ['--no-optional-locks', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function hashFile(path, buffer) {
  const digest = createHash('sha256');
  const file = openSync(path, 'r');
  try {
    for (let size = readSync(file, buffer); size > 0; size = readSync(file, buffer)) digest.update(buffer.subarray(0, size));
    return digest.digest('hex');
  } finally {
    closeSync(file);
  }
}

export function identifySolverSource(root) {
  const revision = git(root, 'rev-parse', 'HEAD').trim();
  const status = git(root, 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames').split('\0').filter(Boolean);
  const buffer = Buffer.alloc(64 * 1024);
  // The status alone cannot distinguish successive edits to an already modified file.
  const changes = status.map((entry) => {
    const path = join(root, entry.slice(3));
    const stat = lstatSync(path, { throwIfNoEntry: false });
    const contentHash = stat?.isSymbolicLink()
      ? hash(readlinkSync(path, { encoding: 'buffer' }))
      : stat?.isFile()
        ? hashFile(path, buffer)
        : null;
    return [entry, stat?.mode ?? null, contentHash];
  });
  return { revision, worktree: changes.length ? hash(JSON.stringify(changes)) : null };
}
