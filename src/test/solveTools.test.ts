import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function run(tool: 'grid' | 'dump' | 'optimality', args: string[], environment: Record<string, string> = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'solve-tools-'));
  const stdoutPath = join(directory, 'stdout');
  const stderrPath = join(directory, 'stderr');
  const descriptors: number[] = [];
  try {
    // File descriptors also work in runners that cannot capture a child through pipes.
    descriptors.push(openSync(stdoutPath, 'w'));
    descriptors.push(openSync(stderrPath, 'w'));
    const result = spawnSync(process.execPath, [`tools/solve/${tool}.mjs`, ...args], {
      stdio: ['ignore', ...descriptors],
      timeout: 15_000,
      env: { ...process.env, DISABLE_RECIPES: '', ...environment },
    });
    return { ...result, stdout: readFileSync(stdoutPath, 'utf8'), stderr: readFileSync(stderrPath, 'utf8') };
  } finally {
    descriptors.forEach(closeSync);
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('solver measurement command boundaries', () => {
  it.each(['grid', 'dump', 'optimality'] as const)('%s exposes help without loading a mathematical corpus', (tool) => {
    const result = run(tool, ['--help']);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Usage:');
    expect(result.stderr).toBe('');
  });

  it('rejects a grid output directory inside the repository before measuring', () => {
    const result = run('grid', ['--tier', 'core', '--out', 'src']);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--out must be outside the repository');
  });

  it.each([
    { mode: 'experimental ranking', arguments: ['--enroll-all'] },
    { mode: 'selected tasks', arguments: ['--tasks', 'cube-face-diagonals'] },
  ])('protects the committed optimality baseline from $mode', ({ arguments: args }) => {
    const result = run('optimality', [...args, '--write-baseline']);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('requires the full production task book and both committed gates');
  });

  it.each(['angle.recipe', 'id,prefix*'])('rejects the retired grid experiment %s before measuring', (recipe) => {
    const result = run('grid', ['--disable-recipes', recipe]);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--disable-recipes is retired');
    expect(result.stdout).toBe('');
  });

  it.each(['angle.recipe', 'id,prefix*'])('rejects the retired dump experiment %s instead of reporting an unmodified corpus', (recipe) => {
    const result = run('dump', ['--format', 'json'], { DISABLE_RECIPES: recipe });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('DISABLE_RECIPES is retired');
    expect(result.stdout).toBe('');
  });
});
