/** Focused fixtures delegate all inference and validation to the registered core. */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serialize } from 'node:v8';
import type { Scene } from '../../model/types';
import { factKey, stableKey } from '../claim/identity';
import { searchLimits, replay } from '../claim/replay';
import { search } from '../claim/search';
import type { AngleTarget, LineRef, RuleRegistry } from '../claim/types';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { TRANSLATION_RULES } from '../rules/translation';
import { ANGLE_PROJECTION_RULES } from '../rules/angleProjection';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { focusAngleRules } from './demands';
import { regularDiameterIncidence } from '../rules/regularDiameter';
import { sectionDiagonalMidpoints, sectionParallelogram } from '../rules/sectionShapes';
import { definitionNativeRectangle } from '../rules/nativeSolidProperties';
import { squareDiagonalDirections } from '../rules/pilotSquarePyramid';
import { planLines } from './lineStrategies';

export const LINE_TEST_RULES: RuleRegistry = [
  ...new Map(
    [
      ...POINT_PLANE_RULES,
      squareDiagonalDirections,
      ...ELEMENTARY_METRIC_RULES,
      ...ANGLE_METRIC_RULES,
      ...TRANSLATION_RULES,
      ...ANGLE_PROJECTION_RULES,
      definitionOctahedron,
      regularCentralAngle,
      regularChord,
      regularDiameterIncidence,
      sectionParallelogram,
      sectionDiagonalMidpoints,
      definitionNativeRectangle,
    ].map((rule) => [rule.id, rule]),
  ).values(),
];
export const LINE_TEST_CONTEXT = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
export function proveLines(scene: Scene, first: LineRef, second: LineRef, selectedPoints: readonly string[] = []) {
  const selected = [...new Set([...first, ...second, ...selectedPoints])];
  const base = createFigureSnapshot(scene, selected, {}, {});
  if (!base) throw new Error('Invalid line fixture');
  const target: Extract<AngleTarget, { kind: 'lines' }> = { kind: 'lines', first, second };
  const targetKey = factKey({ kind: 'angle', target, value: { cosSquared: { terms: [] }, cosSign: 0 } });
  const recipes = planLines({ base, question: { kind: 'angle-lines', target }, context: LINE_TEST_CONTEXT });
  const limits = { ...searchLimits() };
  for (const cap of ['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const)
    limits[cap] = Math.floor(limits[cap] / Math.max(1, recipes.length));
  const attempts = recipes.map((recipe) => {
    const snapshot = createFigureSnapshot(scene, selected, recipe.planes, recipe.auxiliaries);
    if (!snapshot) throw new Error('Invalid recipe snapshot');
    const found = search({
      snapshot,
      rules: focusAngleRules({ snapshot, recipe }, LINE_TEST_RULES),
      authority: FIGURE_AUTHORITY,
      context: LINE_TEST_CONTEXT,
      limits,
      goal: (claim) => claim.kind === 'angle' && factKey({ ...claim, value: { cosSquared: { terms: [] }, cosSign: 0 } }) === targetKey,
    });
    if (found.status !== 'proved') return { recipe, snapshot, found };
    const checked = replay(snapshot, found.candidate, found.store, LINE_TEST_RULES, limits, FIGURE_AUTHORITY, {
      context: LINE_TEST_CONTEXT,
    });
    if (!checked.ok) throw new Error(checked.error);
    return { recipe, snapshot, found, proof: checked.proof };
  });
  const successes = attempts.filter((attempt) => attempt.found.status === 'proved' && attempt.proof);
  if (!successes.length)
    throw new Error(
      `No finite proof: ${JSON.stringify(attempts.map((a) => ({ id: a.recipe.id, status: a.found.status, stats: a.found.stats })))}`,
    );
  const result = { base, target, recipes, attempts, successes };
  // Retain checked certificates outside the repository for later policy/render checks.
  const directory = process.env.ANGLE_LINES_CERTIFICATES_DIR;
  if (directory) {
    mkdirSync(directory, { recursive: true });
    const id = createHash('sha256')
      .update(stableKey([scene, first, second, selectedPoints]))
      .digest('hex');
    writeFileSync(`${directory}/${id}.bin`, serialize(result));
  }
  return result;
}
