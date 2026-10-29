/** Real source/constructor boundaries complement the small injected provenance graphs. */
import { describe, expect, it } from 'vitest';
import { createCheckedFragmentScope, type CheckedFragmentData } from './checkedFragments';
import { freezeSnapshot } from './identity';
import { planeDependencies } from './planes';
import { application, ref } from './core.testSupport';
import type { Application, ProofSnapshot } from './types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from '../sections/registry';
import {
  centralBoxDeclaredSnapshot,
  centralBoxInput,
  centralBoxMetricFanRecipes,
  executeDeclaredSectionRecipe,
} from '../sections/centralBoxAreaStrategies.testSupport';

/** Only exact declared construction ancestry is retained; positional coincidences play no role. */
function cornerPiece(
  snapshot: ProofSnapshot,
  applications: readonly Application[],
  owner: Application,
  context: CheckedFragmentData['context'],
): CheckedFragmentData {
  const store = new Map(applications.map((app) => [app.id, app])),
    used = new Set<string>();
  const visit = (app: Application) => {
    if (used.has(app.id)) return;
    used.add(app.id);
    for (const input of app.premises) visit(store.get(input.app)!);
  };
  visit(owner);
  const apps = applications.filter((app) => used.has(app.id)),
    introduced = new Set(apps.flatMap((app) => app.introduces));
  const points = Object.fromEntries(
    Object.entries(snapshot.points).filter(([id, point]) => point.origin === 'given' || introduced.has(id)),
  );
  const planes = Object.fromEntries(
    Object.entries(snapshot.planes).filter(([id]) => planeDependencies(snapshot, id).every((point) => !!points[point])),
  );
  const { id: _id, ...source } = snapshot;
  const narrower = freezeSnapshot({
    ...source,
    points,
    planes,
    section: { ...snapshot.section!, goalCorners: snapshot.section!.goalCorners.filter(({ point }) => introduced.has(point)) },
    constructors: { ...snapshot.constructors!, entries: snapshot.constructors!.entries.filter((point) => introduced.has(point)) },
  });
  // Snapshot-bound identities must be recomputed before the fresh original checker can issue a handle.
  const rebuilt = new Map<string, Application>();
  for (const app of apps) {
    const rule = SECTION_RULES.find((rule) => rule.id === app.rule)!,
      premises = app.premises.map((input) => ref(rebuilt.get(input.app)!, input.output));
    const checked = rule.check(
      narrower,
      app.binding,
      premises.map((input) => [...rebuilt.values()].find((producer) => producer.id === input.app)!.outputs[input.output]),
    );
    if (!checked) throw Error(`Constructor ancestor refused: ${app.rule}`);
    rebuilt.set(app.id, application(narrower, app.binding, premises, checked.outputs, checked.introduces));
  }
  return { snapshot: narrower, context, outputs: [ref(rebuilt.get(owner.id)!)], required: [], applications: [...rebuilt.values()] };
}

describe('checked fragment section construction contexts', () => {
  for (const [dimensions, reverse] of [
    [['3', '4', '12'], false],
    [['5/2', '7', '11'], true],
  ] as const)
    it(`unions independently checked boundary-corner namespaces with reverse=${reverse}`, () => {
      const input = centralBoxInput([...dimensions], { reverse, names: reverse ? ['U', 'V', 'W'] : undefined });
      const recipe = centralBoxMetricFanRecipes(input)[0];
      expect(recipe).toBeDefined();
      const { snapshot, context } = centralBoxDeclaredSnapshot(input, recipe),
        executed = executeDeclaredSectionRecipe(snapshot, context, recipe);
      const owners = executed.proof.applications.filter((app) =>
        app.introduces.some((point) => snapshot.section!.goalCorners.some((role) => role.point === point)),
      );
      expect(owners.length).toBeGreaterThanOrEqual(2);
      const pieces = owners.slice(0, 2).map((owner) => cornerPiece(snapshot, executed.proof.applications, owner, context));
      expect(pieces[0].snapshot.id).not.toBe(pieces[1].snapshot.id);
      expect(pieces.every((piece) => SECTION_AUTHORITY.validate(piece.snapshot))).toBe(true);
      const { id: _id, ...source } = snapshot;
      const base = freezeSnapshot({
        ...source,
        points: Object.fromEntries(Object.entries(snapshot.points).filter(([, point]) => point.origin === 'given')),
        planes: Object.fromEntries(
          Object.entries(snapshot.planes).filter(([id]) =>
            planeDependencies(snapshot, id).every((point) => snapshot.points[point].origin === 'given'),
          ),
        ),
        section: { ...snapshot.section!, goalCorners: [] },
        constructors: { ...snapshot.constructors!, entries: [] },
      });
      const scope = createCheckedFragmentScope({
        snapshot: base,
        context,
        rules: SECTION_RULES,
        authority: SECTION_AUTHORITY,
        limits: { goalCorners: 3, auxiliaries: 1 },
      });
      const result = scope.checkMany(pieces);
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) return;
      const view = scope.inspect(result.fragment);
      expect(SECTION_AUTHORITY.validate(view.snapshot)).toBe(true);
      const required = new Set(pieces.flatMap((piece) => piece.snapshot.section!.goalCorners.map(({ point }) => point)));
      expect(new Set(view.snapshot.section!.goalCorners.map(({ point }) => point))).toEqual(required);
      for (const piece of pieces)
        for (const role of piece.snapshot.section!.goalCorners) expect(view.snapshot.section!.goalCorners).toContainEqual(role);
      // A midpoint on the wrong native edge cannot obtain the source-authorized corner allowance.
      const first = pieces[0],
        role = first.snapshot.section!.goalCorners[0];
      const { id: _firstId, ...firstSource } = first.snapshot;
      const forged = freezeSnapshot({
        ...firstSource,
        section: { ...first.snapshot.section!, goalCorners: [{ ...role, edge: ['A', 'B'] }] },
      });
      expect(SECTION_AUTHORITY.validate(forged)).toBe(false);
      expect(scope.check({ ...first, snapshot: forged })).toMatchObject({ ok: false, kind: 'invalid' });
    });
});
