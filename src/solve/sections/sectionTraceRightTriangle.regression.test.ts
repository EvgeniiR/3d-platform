import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { addPoint } from '../../model/sceneObjects';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

describe('section trace across opposite edges of a rectangular face', () => {
  it.each([
    ['ru', false],
    ['en', true],
  ] as const)('proves the trace and reads the legs from the face in %s', (locale, savedRoute) => {
    setAppLocale(locale);
    const source = sceneFromTemplate('box', { a: '6', b: '4', c: '8' });
    if (!source.ok) throw Error(source.error);
    const first = addPoint(source.scene, { name: 'U', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '3' } }).scene;
    const scene = addPoint(first, { name: 'V', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } }).scene;
    const input = assembleSolveInput({
      scene,
      taskKind: 'section',
      slots: { plane: { refs: ['U', 'V', 'A', 'D'], form: 'parallel-line' } },
    });
    const outcome = solve('section', { ...input, method: 'traces', route: savedRoute ? { kind: 'traces', sections: [] } : undefined });
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace solution');
    expect(outcome.solution.route).toEqual({ kind: 'traces', sections: [] });
    expect(outcome.solution.answerTex).toContain('8\\sqrt{10}');
    expect(outcome.diagnostics.derivation?.gaps).toEqual([]);
    const proof = outcome.diagnostics.proof;
    const right = proof.applications.find((app) => app.binding.kind === 'metric.pythagoras');
    if (right?.binding.kind !== 'metric.pythagoras') throw Error('Expected Pythagoras on the divided face');
    expect([right.binding.a, right.binding.b].sort()).toEqual(['U', 'V']);
    expect(proof.applications.some((app) => app.rule === 'metric.affine-length')).toBe(false);
    const notes = outcome.solution.steps.map((step) => step.note).join('\n');
    expect(notes).toMatch(/UH ⟂ (?:HV|VH)/);
    const rows = outcome.solution.steps.flatMap((step) => step.lines).join('\n');
    expect(rows).toContain('UH=AB=6');
    expect(rows).toContain('4-2=2');
    expect(rows).toContain('36+4=40');
  });
});
