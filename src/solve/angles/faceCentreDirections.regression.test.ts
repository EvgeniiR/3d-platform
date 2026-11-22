import { describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { addPoint } from '../../model/sceneObjects';
import type { PointDef } from '../../model/types';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import type { Square, Triple } from '../claim/types';
import { solve } from '../solvers';

const pairs: readonly { faces: readonly [Square, Square]; plane: Triple }[] = [
  {
    faces: [
      ['A', 'B', 'B1', 'A1'],
      ['D', 'C', 'C1', 'D1'],
    ],
    plane: ['A', 'B', 'C'],
  },
  {
    faces: [
      ['A', 'D', 'D1', 'A1'],
      ['B', 'C', 'C1', 'B1'],
    ],
    plane: ['A1', 'D1', 'C1'],
  },
  {
    faces: [
      ['A', 'B', 'C', 'D'],
      ['A1', 'B1', 'C1', 'D1'],
    ],
    plane: ['B', 'C', 'C1'],
  },
];

function centre(face: Square, choice: number): PointDef {
  if (choice === 0) return { kind: 'midpoint', a: face[0], b: face[2] };
  if (choice === 1) return { kind: 'ratio', a: face[3], b: face[1], m: '2', n: '2' };
  return { kind: 'face-center', definition: 'parallelogram-diagonals', refs: [face[1], face[0], face[3], face[2]] };
}

describe('the direction between opposite parallelogram face centres', () => {
  it.each(pairs)(
    'reads both diagonals and the face-centre definition for the plane $plane',
    ({ faces, plane }) => {
      const saved = appLocale();
      try {
        for (const left of [0, 1, 2])
          for (const right of [0, 1, 2]) {
            const alternate = (left + right) % 2 === 1;
            setAppLocale(alternate ? 'en' : 'ru');
            let scene = alternate ? templateScene('box', { a: '3/2', b: '4', c: 'sqrt(5)' }) : templateScene('cube', { a: 'sqrt(3)' });
            scene = addPoint(scene, { name: 'U', role: 'aux', def: centre(faces[0], left) }).scene;
            scene = addPoint(scene, { name: 'V', role: 'aux', def: centre(faces[1], right) }).scene;
            const result = solve('angle-line-plane', {
              ...assembleSolveInput({
                scene,
                taskKind: 'angle-line-plane',
                slots: {
                  line: alternate ? ['V', 'U'] : ['U', 'V'],
                  plane: alternate ? [...plane].reverse() : [...plane],
                },
              }),
              method: 'synthetic',
            });
            if (!result.ok) throw Error(`Face definitions ${left}/${right}: ${result.error}`);
            const diagnostics = result.diagnostics;
            if (diagnostics?.kind !== 'semantic-proof') throw Error('Missing replayed geometry');
            const proof = diagnostics.proof;
            expect(proof.applications.find((app) => app.id === proof.root.app)?.rule).toBe('angle.line-plane-parallel');
            expect(proof.applications.map((app) => app.rule)).toContain('parallel.midpoint-transfer');
            expect(auditPublishedSolution(result.solution, diagnostics).gaps).toEqual([]);
            const steps = result.solution.steps;
            expect(steps.length).toBeLessThanOrEqual(2);
            expect(steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\(?:cos|sin|tan)/);
            const notes = steps.map((step) => step.note).join(' ');
            expect(notes).toContain(alternate ? 'translation from' : 'Перенос из');
            if (left === 2 || right === 2) expect(notes).toContain(alternate ? 'both its diagonals' : 'обе его диагонали');
            expect(notes).toContain('0°');
            expect(result.solution.answerTex).toContain('0^\\circ');
          }
      } finally {
        setAppLocale(saved);
      }
    },
    60_000,
  );

  it('keeps the midpoint and direction premises when an endpoint moves off centre', () => {
    let scene = templateScene('box', { a: '3', b: '4', c: '6' });
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B1' } }).scene;
    for (const share of ['1/3', '5/12', '7/12', '2/3']) {
      const moved = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'D1', t: share } }).scene;
      const input = assembleSolveInput({ scene: moved, taskKind: 'angle-line-plane', slots: { line: ['M', 'N'], plane: ['A', 'B', 'C'] } });
      const exact = solve('angle-line-plane', { ...input, method: 'coordinate' });
      if (!exact.ok) throw Error(exact.error);
      expect(exact.solution.answerTex).not.toMatch(/=\s*0\^\\circ(?:\s|$)/);
      const school = solve('angle-line-plane', { ...input, method: 'synthetic' });
      if (school.ok) expect(school.solution.answerTex).toBe(exact.solution.answerTex);
    }
  });
});
