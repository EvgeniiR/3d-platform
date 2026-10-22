/** Rebuilds a fixed theorem worksheet from original source authority, without search. */
import { application, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { Application, RuleBinding } from '../claim/types';
import { prepareSection } from './prepare';
import { sectionInput } from './prepare.testSupport';
import { cubeSectionAreaPlanner, pyramidSectionAreaPlanner, SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { cubeProjection, pyramidFan, pyramidPerpendicularDiagonals } from './teachingWorksheets.testSupport';

/**
 * The worksheets index the outputs of a box definition as they stood before native faces with equal declared
 * edges added a `square` claim; the claims keep their order, so an old index names the same claim without the squares.
 */
function legacyOutput(app: Application, output: number): number {
  if (app.binding.kind !== 'definition.box') return output;
  const claim = app.outputs.filter((candidate) => candidate.kind !== 'square')[output];
  return app.outputs.indexOf(claim);
}

export function teachingFixture(family: 'cube' | 'pyramid' = 'pyramid', fan = false, authored = false, size = '6', share = '1/3') {
  const input = sectionInput(family, share, size);
  if (authored) {
    const point = input.scene!.points.find((p) => p.id === (family === 'pyramid' ? 'M' : 'K'))!;
    point.name = 'Authored midpoint';
  }
  const prepared = prepareSection(
    { ...input, method: 'synthetic', chapter: 'perpendicularity' },
    'section',
    family === 'cube' ? cubeSectionAreaPlanner : pyramidSectionAreaPlanner,
  );
  if (prepared.status !== 'ready') throw Error('Teaching fixture admission failed');
  const { snapshot, recipe, limits } = prepared.plans[family === 'cube' || fan ? 0 : 1];
  const aliases = Object.fromEntries(
    Object.entries(snapshot.points)
      .filter(([, p]) => p.origin === 'auxiliary')
      .map(([id, p]) => ['@' + p.preferredName, id]),
  );
  const worksheet = family === 'cube' ? cubeProjection : fan ? pyramidFan : pyramidPerpendicularDiagonals;
  const apps: Application[] = [];
  for (const [original, parents] of worksheet) {
    const binding = JSON.parse(JSON.stringify(original), (_key, value) =>
      typeof value === 'string' && aliases[value] ? aliases[value] : value,
    ) as RuleBinding;
    let refs = parents.map(([index, output]) => ref(apps[index], legacyOutput(apps[index], output)));
    if (binding.kind === 'section.boundary')
      refs = refs.flatMap((parent) => {
        const claim = apps.find((a) => a.id === parent.app)!.outputs[parent.output];
        if (claim.kind !== 'division') return [parent];
        const placement = snapshot.section!.goalCorners.find((goal) => goal.point === claim.point);
        if (!placement) return [parent];
        const key = factKey({ kind: 'on-line', point: claim.point, line: placement.edge });
        const constructor = apps.find(
          (app) => app.introduces.includes(claim.point) && app.outputs.some((output) => factKey(output) === key),
        );
        if (!constructor) throw Error('Teaching boundary lacks checked constructor incidence');
        return [
          parent,
          ref(
            constructor,
            constructor.outputs.findIndex((output) => factKey(output) === key),
          ),
        ];
      });
    const inputs = refs.map((r) => apps.find((a) => a.id === r.app)!.outputs[r.output]);
    const rule = SECTION_RULES.find((r) => r.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, inputs);
    if (!checked) throw Error(`Teaching worksheet theorem failed: ${binding.kind}`);
    apps.push(application(snapshot, binding, refs, checked.outputs, checked.introduces));
  }
  const candidate = { root: ref(apps.at(-1)!), applications: apps.map((a) => a.id) };
  const store = Object.fromEntries(apps.map((a) => [a.id, a]));
  const result = replay(snapshot, candidate, store, SECTION_RULES, limits, SECTION_AUTHORITY, {
    context: prepared.context,
    goalPolicy: sectionGoalPolicy(snapshot, prepared.context),
  });
  if (!result.ok) throw Error(result.error);
  return { snapshot, recipe, proof: result.proof, candidate, store };
}
