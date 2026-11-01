import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { resolveScene } from '../../model/resolveScene';
import { parseExact } from '../../math/parse';
import { solvePointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { PUBLISHED_SCHOOL_REFERENCES, PUBLISHED_SCHOOL_REFERENCE_STATUS } from './references.published-school';

/** Published problems the point-plane solver does not prove at present; the gap is listed in the producer inventory of the solver notes. */
const UNPROVED = new Set(['yakovlev-box-volume']);

it.each(PUBLISHED_SCHOOL_REFERENCES.filter((reference) => !UNPROVED.has(reference.id)))(
  'checks independently published conditions and exact answer: $id',
  (reference) => {
    const { solid, point, plane, ...dimensions } = reference.conditions;
    const scene = templateScene(solid, dimensions);
    const resolved = resolveScene(scene);
    const named = (id: string) => ({ id, name: scene.points.find((p) => p.id === id)!.name, position: resolved.byId.get(id)!.position! });
    const result = solvePointPlane(
      { scene, slots: { point: [named(point)], plane: plane.map(named) }, method: 'synthetic' },
      { rules: POINT_PLANE_RULES },
    );
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.squared).toEqual(parseExact(reference.squaredAnswer));
    const goal = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!.outputs[
      result.checkedProof.root.output
    ];
    if (goal.kind !== 'distance-sq') throw Error('Wrong reference target');
    expect(
      replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, {}, FIGURE_AUTHORITY, {
        context: result.checkedProof.context,
        goalPolicy: pointPlaneMethodPolicy(result.snapshot, goal, result.argumentPlan),
      }).ok,
    ).toBe(true);
    // Bounds follow each complete publication chain, not a common fitted threshold.
    // The cube source asserts trisection, so it has no complete independent work ceiling.
    const comparison = reference.workComparison;
    if (comparison.status === 'complete-source-chain') {
      expect(result.checkedProof.applications.some((app) => app.rule === comparison.requiredRule)).toBe(true);
    } else expect(comparison.prerequisite).toContain('not derived');
    expect(result.checkedProof.quality!.arithmetic.unknown).toEqual([]);
    expect(PUBLISHED_SCHOOL_REFERENCE_STATUS.pedagogy).toBe('no project human review recorded');
  },
  60_000,
);
