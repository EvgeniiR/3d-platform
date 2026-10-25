/** The trace method through diagonal sections of a figure. */
import { sweepSize } from '../test/deep.testSupport';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crossSection } from '../geometry/section';
import { displayName, radToPlain } from '../math/format';
import { givenPlane } from './givenPlane';
import type { SolveInput } from './types';
import { traceConstruction } from './traces';
import { TRACE_NO_PARALLEL_START, TRACE_STUCK } from './traceTypes';
import { routeCost } from './routes';
import { checkConstruction, diagonalPlanes, figureLabel, fixture, viaSection } from './traces.testSupport';
import { resetTracePublicOutcomes, tracePublicOutcomes } from './traces.testSupport';

describe('the trace method through diagonal sections', () => {
  beforeAll(resetTracePublicOutcomes);
  const FIGURES_WITH_SECTIONS: [string, Record<string, string>][] = [
    ['cube', { a: '6' }],
    ['box', { a: '3', b: '4', c: '6' }],
    ['prism', { n: '3', a: '6', h: '4' }],
    ['prism', { n: '4', a: '3', h: '5' }],
    ['prism', { n: '6', a: '2', h: '5' }],
  ];
  /** Refusals by the faces alone (the method before diagonal sections) and by every route. */
  const counts = { cells: 0, before: 0, after: 0, sectionDefault: 0, routes: 0 };
  const perFigure = new Map<string, { before: number; after: number }>();

  for (const [id, params] of FIGURES_WITH_SECTIONS) {
    const label = figureLabel(id, params);
    for (const kind of ['space', 'face'] as const) {
      it(`builds exactly the section by every route, or refuses truly, parallel to a ${kind} diagonal, on ${label}`, () => {
        const fig = fixture(id, params);
        const own = perFigure.get(label) ?? { before: 0, after: 0 };
        for (const cell of diagonalPlanes(fig, kind, sweepSize(40, 90))) {
          const byId = new Map([...fig.points, ...cell.refs].map((point) => [point.id, point]));
          const plane = givenPlane({ refs: cell.refs.map((point) => point.id), form: cell.form }, byId);
          if (typeof plane === 'string') continue;
          const cut = crossSection(fig.faces, plane.plane);
          if (!cut.ok || cut.section.kind !== 'polygon' || cut.section.coincidesWithFace) continue;
          const where = `${label} ${cell.refs.map((point) => displayName(point.name)).join(',')} ${radToPlain(cell.refs[0].position.x)},${radToPlain(cell.refs[0].position.y)},${radToPlain(cell.refs[0].position.z)} / ${radToPlain(cell.refs[1].position.x)},${radToPlain(cell.refs[1].position.y)},${radToPlain(cell.refs[1].position.z)}`;
          const data: SolveInput = {
            scene: fig.scene,
            allPoints: [...byId.values()],
            faces: fig.faces,
            slots: { plane: plane.through },
            planes: { plane },
            targets: {},
          };
          const construction = traceConstruction(data);
          counts.cells += 1;
          const faceRoute =
            construction.ok && construction.routes.some((route) => route.code.kind === 'traces' && route.code.sections.length === 0);
          if (!faceRoute) {
            counts.before += 1;
            own.before += 1;
          }
          if (!construction.ok) {
            counts.after += 1;
            own.after += 1;
            // The true reason: no start, or a face the walk cannot reach — never a mismatch.
            expect(
              construction.error.startsWith(TRACE_NO_PARALLEL_START) || construction.error.startsWith(TRACE_STUCK),
              `${where}: ${construction.error}`,
            ).toBe(true);
            continue;
          }
          counts.routes += construction.routes.length;
          if (viaSection(construction)) counts.sectionDefault += 1;
          // The default is the cheapest route (§4.2), and it is one of the routes.
          const cheapest = Math.min(...construction.routes.map((route) => routeCost(route.shape)));
          expect(routeCost(construction.shape), where).toBe(cheapest);
          checkConstruction(fig, where, construction, data, plane.plane, cut.section.polygon, plane.through);
        }
        perFigure.set(label, own);
      });
    }
  }

  it('refuses strictly fewer planes than the faces alone did, on every figure', () => {
    // Printed for the report: how many planes the faces alone refused, and how many are still refused.
    console.log(`diagonal-section sweep: ${JSON.stringify(counts)} ${JSON.stringify([...perFigure])}`);
    expect(counts.cells).toBeGreaterThan(300);
    expect(counts.after).toBeLessThan(counts.before);
    // A triangular prism has no diagonal section (every two lateral edges share a face): no change there.
    for (const [label, { before, after }] of perFigure) {
      if (label === 'prism(3,6,4)') expect(after, label).toBe(before);
      else expect(after, label).toBeLessThan(before);
    }
    expect(counts.sectionDefault).toBeGreaterThan(0);
  });
});

// Exact construction coverage remains separate from admitted metric explanations.
// Most metric solves answer; the refusals of an unsupported vertex proof are the minority.
afterAll(() => expect(tracePublicOutcomes.answered).toBeGreaterThan(tracePublicOutcomes.unsupportedVertex));
