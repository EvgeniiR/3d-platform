/**
 * Naming a selected body from its own shape certificate: a right prism or a pyramid over a convex base is named by the
 * replayed certificate of the volume family, and only when that is the strongest class of the body. Every vertex subset
 * of a box is checked against the exact classifier: an answer, when there is one, is exactly the classifier's name.
 */
import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { classifyPolyhedron, polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { convexHullFaces } from '../../geometry/hull';
import { setAppLocale } from '../../i18n/locale';
import { displayName, escapeName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { classificationOutcome } from '../classificationPublic';
import { combos, spread } from '../worlds.testSupport';
import { PART_RULES } from './registry';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));

const BOX = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'] as const;
const SIZES: readonly Record<string, string>[] = [
  { a: '3', b: '3', c: '3' },
  { a: '2', b: '3', c: '5' },
];

/** The exact classifier's name of the hull of these vertices, or null when they do not bound a convex polyhedron. */
function oracleLabel(scene: Scene, vertices: readonly string[]): string | null {
  const resolved = resolveScene(scene);
  const points = vertices.map((id) => ({ id, position: resolved.byId.get(id)!.position! }));
  const hull = convexHullFaces(points);
  if (hull.warning || hull.coincident.length || hull.onFace.length || new Set(hull.faces.flat()).size !== points.length) return null;
  const index = new Map(points.map((point, at) => [point.id, at]));
  return polyhedronKindLabel(
    classifyPolyhedron(
      points.map((point) => point.position),
      hull.faces.map((face) => face.map((id) => index.get(id)!)),
    ),
  );
}
/** The classes a shape certificate decides: a right prism, a pyramid or a tetrahedron that is not regular. */
const decidable = (label: string | null): boolean => !!label && !label.startsWith('правильн') && /призма|пирамида|^тетраэдр$/.test(label);
function named(scene: Scene, vertices: readonly string[]) {
  const withBody = withPolyhedron(scene, vertices);
  return {
    scene: withBody,
    outcome: classificationOutcome('polyhedron-kind', {
      method: 'synthetic',
      slots: {},
      scene: withBody,
      targetSlots: { body: polyhedronId(vertices) },
    }),
  };
}

/** The six axis-aligned faces of the box as vertex cycles, with the pairing of opposite faces. */
const FACES = [
  ['A', 'B', 'C', 'D'],
  ['A1', 'B1', 'C1', 'D1'],
  ['A', 'B', 'B1', 'A1'],
  ['D', 'C', 'C1', 'D1'],
  ['A', 'D', 'D1', 'A1'],
  ['B', 'C', 'C1', 'B1'],
];
const edges = new Set(
  [...'ABCD']
    .flatMap((c, i, all) => [
      [c, all[(i + 1) % 4]],
      [c, `${c}1`],
      [`${c}1`, `${all[(i + 1) % 4]}1`],
    ])
    .map((pair) => [...pair].sort().join('-')),
);
const sameEdge = (a: string, b: string) => edges.has([a, b].sort().join('-'));

describe('a selected right prism or pyramid is named by its certificate', () => {
  for (const size of SIZES) {
    const label = JSON.stringify(size);
    it(`half-prisms of a box ${label}: the right triangular prism over any triangle of a face`, () => {
      const scene = templateScene('box', size);
      const failures: string[] = [];
      let proved = 0;
      for (const face of [FACES[0], FACES[2], FACES[4]]) {
        const across = FACES.find((other) => other !== face && other.every((p) => !face.includes(p)))!;
        for (const triangle of combos(face, 3)) {
          const vertices = [...triangle, ...triangle.map((p) => across.find((q) => sameEdge(p, q))!)];
          const { scene: withBody, outcome } = named(scene, vertices);
          const expected = oracleLabel(withBody, vertices);
          const where = vertices.join('');
          if (!outcome?.ok) {
            if (decidable(expected)) failures.push(`${where}: refused, the classifier says «${expected}»`);
          } else if (!outcome.solution.answerText?.endsWith(expected!))
            failures.push(`${where}: said «${outcome.solution.answerText}», the classifier says «${expected}»`);
          else proved += 1;
        }
      }
      expect(failures.slice(0, 8)).toEqual([]);
      expect(proved).toBeGreaterThanOrEqual(12);
    });
    it(`corner pyramids and tetrahedra of a box ${label}: named as the classifier names them when answered`, () => {
      const scene = templateScene('box', size);
      const failures: string[] = [];
      let proved = 0;
      for (const face of FACES) {
        const across = FACES.find((other) => other !== face && other.every((p) => !face.includes(p)))!;
        for (const corner of face) {
          // The apex stands over a base vertex: a quadrilateral pyramid over the face, or the tetrahedron at that corner.
          const apex = across.find((q) => sameEdge(corner, q))!;
          const bodies = [
            [...face, apex],
            [corner, apex, ...face.filter((p) => sameEdge(corner, p))],
          ];
          for (const vertices of bodies) {
            const { scene: withBody, outcome } = named(scene, vertices);
            const expected = oracleLabel(withBody, vertices);
            const where = vertices.join('');
            if (expected === null) continue;
            // A refusal is honest; the sweep of every vertex subset below states how many are refused. A name is never wrong.
            if (!outcome?.ok) continue;
            if (!outcome.solution.answerText?.endsWith(expected))
              failures.push(`${where}: said «${outcome.solution.answerText}», the classifier says «${expected}»`);
            else proved += 1;
            if (vertices.length === 5) {
              const final = outcome.solution.steps.at(-1)!;
              expect(final.lines.some((row) => row.includes('\\perp ('))).toBe(true);
              expect(final.note).toContain('лежит вне неё');
              const points = resolveScene(withBody).byId;
              const at = (id: string) => points.get(id)!.position!;
              const base = final.cues.find((cue) => cue.kind === 'plane');
              expect(base?.kind === 'plane' && base.outline?.length).toBe(face.length);
              const sides = final.cues.filter((cue) => cue.kind === 'polygon' && cue.filled);
              expect(sides).toHaveLength(face.length);
              for (const [index, vertex] of face.entries()) {
                const triangle = [apex, vertex, face[(index + 1) % face.length]];
                expect(sides.some((cue) => cue.kind === 'polygon' && triangle.every((id) => cue.points.some((p) => vEq(p, at(id)))))).toBe(
                  true,
                );
              }
            }
          }
        }
      }
      expect(failures.slice(0, 8)).toEqual([]);
      expect(proved).toBeGreaterThan(20);
    });
    // Whatever the subset, an answer is exactly the classifier's: a weaker true name or a wrong one is never printed.
    it(`every vertex subset of a box ${label} is named as the classifier names it or refused`, () => {
      const scene = templateScene('box', size);
      const failures: string[] = [];
      let answered = 0;
      for (const count of [4, 5, 6, 7, 8]) {
        const subsets = combos([...BOX], count);
        for (const vertices of DEEP ? subsets : spread(subsets, 40)) {
          const { scene: withBody, outcome } = named(scene, vertices);
          const expected = oracleLabel(withBody, vertices);
          if (!outcome?.ok) continue;
          answered += 1;
          if (expected === null || !outcome.solution.answerText?.endsWith(expected))
            failures.push(`${vertices.join('')}: said «${outcome.solution.answerText}», the classifier says «${expected}»`);
        }
      }
      expect(failures.slice(0, 8)).toEqual([]);
      expect(answered).toBeGreaterThan(0);
    }, 120000);
  }

  it('names the two tetrahedra on alternate vertices of a cube regular, and never those of a box that is not a cube', () => {
    // The default tier leaves out the fractional cube and the box of three equal edges (they stand for the cube); `DEEP=1` takes all five.
    for (const [template, params, regular] of (
      [
        ['cube', { a: '3' }, true],
        ['cube', { a: '7/3' }, true],
        ['box', { a: '3', b: '3', c: '3' }, true],
        ['box', { a: '2', b: '3', c: '5' }, false],
        ['box', { a: '3', b: '3', c: '4' }, false],
      ] as const
    ).filter((_case, at) => DEEP || at === 0 || at >= 3))
      for (const vertices of [
        ['A', 'C', 'B1', 'D1'],
        ['B', 'D', 'A1', 'C1'],
      ]) {
        const scene = templateScene(template, params);
        const { scene: withBody, outcome } = named(scene, vertices);
        const expected = oracleLabel(withBody, vertices);
        expect(expected === 'правильный тетраэдр', `${template} ${JSON.stringify(params)}`).toBe(regular);
        if (regular) {
          if (!outcome?.ok) throw Error(`${template} ${vertices.join('')}: ${outcome ? outcome.error : 'no answer'}`);
          expect(outcome.solution.answerText?.endsWith('правильный тетраэдр')).toBe(true);
          const final = outcome.solution.steps.at(-1)!;
          expect(final.title).toBe('Тело — правильный тетраэдр');
          expect(final.note).toContain('диагонали граней');
          const edges = combos(vertices, 2);
          const edgeKey = (ends: readonly string[]) => [...ends].sort().join('-');
          const expectedEdges = edges.map(edgeKey).sort();
          const byEquationTerm = new Map(
            edges.flatMap(([a, b]) => [
              [escapeName(a) + escapeName(b), edgeKey([a, b])] as const,
              [escapeName(b) + escapeName(a), edgeKey([a, b])] as const,
            ]),
          );
          expect(
            final.lines.map((row) =>
              row
                .split('=')
                .map((term) => byEquationTerm.get(term))
                .sort(),
            ),
          ).toContainEqual(expectedEdges);

          const points = resolveScene(withBody).byId;
          const drawnEdges = final.cues.flatMap((cue) => {
            if (cue.kind !== 'segment' || !cue.label) return [];
            const [a, b] = [cue.from, cue.to].map((end) => vertices.find((id) => vEq(end, points.get(id)!.position!)));
            if (!a || !b) throw Error(`Unexpected labelled segment ${cue.label}`);
            expect([displayName(a) + displayName(b), displayName(b) + displayName(a)]).toContain(cue.label);
            return [edgeKey([a, b])];
          });
          expect(drawnEdges.sort()).toEqual(expectedEdges);

          const diagnostics = outcome.diagnostics;
          if (diagnostics?.kind !== 'semantic-proof' || !diagnostics.snapshot) throw Error('Missing checked classification proof');
          const { proof, snapshot } = diagnostics;
          const applications = new Map(proof.applications.map((app) => [app.id, app]));
          const root = applications.get(proof.root.app)!;
          expect(root.rule).toBe('body.regular-tetrahedron');
          const premises = root.premises.map(({ app, output }) => applications.get(app)!.outputs[output]);
          expect(premises.map((claim) => (claim.kind === 'square' ? edgeKey(claim.cycle) : claim.kind)).sort()).toEqual(
            FACES.map(edgeKey).sort(),
          );
          const rule = PART_RULES.find(({ id }) => id === root.rule)!;
          expect(rule.check(snapshot, root.binding, premises)).not.toBeNull();
          expect(rule.check(snapshot, root.binding, premises.slice(1))).toBeNull();
          expect(rule.check(snapshot, root.binding, [...premises.slice(1), premises[1]])).toBeNull();
          expect(outcome.solution.steps.flatMap((step) => step.lines).some((row) => row.includes('sqrt'))).toBe(false);
        } else expect(outcome?.ok && outcome.solution.answerText?.endsWith('правильный тетраэдр')).toBeFalsy();
      }
  });

  it('does not name a stronger class than the certificate decides', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const vertices of [[...BOX], ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].slice(0, 4)]) {
      const { outcome } = named(scene, vertices);
      expect(outcome?.ok && /призма|пирамида/.test(outcome.solution.answerText ?? '')).toBeFalsy();
    }
  });

  it('prints a classroom argument in both languages', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const { outcome } = named(scene, ['A', 'B', 'C', 'A1', 'B1', 'C1']);
      if (!outcome?.ok) throw Error(`${locale}: ${outcome ? outcome.error : 'no school answer'}`);
      expect(outcome.solution.answerText).toMatch(locale === 'en' ? /right triangular prism/ : /прямая треугольная призма/);
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(9);
      for (const step of outcome.solution.steps) {
        step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-я]/);
      }
    }
  });
});
