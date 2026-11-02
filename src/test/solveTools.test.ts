import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

function run(tool: 'grid' | 'dump', args: string[], environment: Record<string, string> = {}) {
  return spawnSync(process.execPath, [`tools/solve/${tool}.mjs`, ...args], {
    encoding: 'utf8',
    timeout: 15_000,
    env: { ...process.env, DISABLE_RECIPES: '', ...environment },
  });
}

describe('solver measurement command boundaries', () => {
  it.each(['grid', 'dump'] as const)('%s exposes help without loading a mathematical corpus', (tool) => {
    const result = run(tool, ['--help']);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Usage:');
    expect(result.stderr).toBe('');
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
