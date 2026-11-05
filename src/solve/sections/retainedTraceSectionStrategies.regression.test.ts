import { checkedSectionBoundary } from './boundary.testSupport';
import { sectionConstructionGoalPolicy } from './goalPolicy';
import { factKey, freezeSnapshot } from '../claim/identity';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { buildRenderPlan } from '../claim/render';
import { createSectionRenderPolicy } from './renderPolicy';
import { renderSemanticProof } from '../claim/semanticPublication';
import { localesFor } from '../../test/deep.testSupport';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { holds } from '../claim/truth';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES as registry } from './registry';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
afterEach(() => setAppLocale('ru'));
const sourceIds = [
  'supplement1-cube-klm',
  'supplement1-prism-parallel-a1n-mb',
  'supplement1-cube-parallel-bc1',
  'supplement1-cube-parallel-d1cek',
  GENERAL_BOOK_FIXTURES[3].id,
];
function sourceTask(id: string) {
  return LIBRARY.find((t) => t.id === id) ?? GENERAL_BOOK_FIXTURES.find((t) => t.id === id)!;
}
function prepare(source: LibraryTask, reverse = false) {
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  if (reverse) {
    scene.points.reverse();
    scene.points.forEach((p, i) => {
      p.name = `T${i}`;
    });
  }
  const field = slots.plane;
  if (reverse) {
    if (Array.isArray(field)) slots.plane = [...field].reverse();
    else if (field && typeof field === 'object' && 'refs' in field) {
      const refs = [...field.refs];
      if (field.form === 'parallel-line') slots.plane = { ...field, refs: [refs[1], refs[0], refs[3], refs[2]] };
      if (field.form === 'parallel-lines') slots.plane = { ...field, refs: [refs[0], refs[4], refs[3], refs[2], refs[1]] };
      if (field.form === 'parallel-plane') slots.plane = { ...field, refs: [refs[0], ...refs.slice(1).reverse()] };
    }
  }
  return { ...assembleSolveInput({ scene, taskKind: 'section', slots }), method: 'traces' as const };
}
describe('retained complete trace boundaries', () => {
  it.each(['supplement1-cube-klm', 'supplement1-prism-parallel-a1n-mb', 'supplement1-cube-parallel-bc1', GENERAL_BOOK_FIXTURES[3].id])(
    'independently replays %s',
    (id) => {
      const source = LIBRARY.find((t) => t.id === id) ?? GENERAL_BOOK_FIXTURES.find((t) => t.id === id)!;
      const loaded = loadLibraryTask(source);
      if (!loaded.ok) throw Error(loaded.error);
      const input = assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots });
      const result = checkedSectionBoundary({ ...input, method: 'traces' });
      const { proof, snapshot } = result;
      expect(
        replay(snapshot, result.candidate, result.store, registry, result.limits, SECTION_AUTHORITY, {
          context: result.context,
          goalPolicy: sectionConstructionGoalPolicy(snapshot, result.context),
        }).ok,
      ).toBe(true);
      expect(proof.applications.at(-1)?.outputs.some((c) => c.kind === 'section-boundary')).toBe(true);
    },
  );
});

describe('retained trace source search and adversarial boundaries', () => {
  it.each(sourceIds)('searches the original complete boundary for %s', (id) => {
    const result = checkedSectionBoundary(prepare(sourceTask(id)));
    const { snapshot } = result;
    expect(
      replay(snapshot, result.candidate, result.store, registry, result.limits, SECTION_AUTHORITY, {
        context: result.context,
        goalPolicy: sectionConstructionGoalPolicy(snapshot, result.context),
      }).ok,
    ).toBe(true);
    const root = result.store[result.candidate.root.app];
    expect(root.premises.length).toBeGreaterThan(0);
    const corrupt = { ...root, premises: root.premises.map((port, index) => (index === 0 ? { ...port, output: 99 } : port)) };
    expect(
      replay(snapshot, result.candidate, { ...result.store, [root.id]: corrupt }, registry, result.limits, SECTION_AUTHORITY, {
        context: result.context,
        goalPolicy: sectionConstructionGoalPolicy(snapshot, result.context),
      }).ok,
    ).toBe(false);
    for (const app of result.proof.applications) {
      app.outputs.forEach((c) => expect(holds(snapshot, c), factKey(c)).toBe(true));
      if (app.rule !== 'section.menelaus') continue;
      const rule = registry.find((r) => r.id === app.rule)!,
        premises = app.premises.map((p) => result.store[p.app].outputs[p.output]);
      for (let i = 0; i < premises.length; i++)
        expect(
          rule.check(
            snapshot,
            app.binding,
            premises.filter((_, j) => j !== i),
          ),
        ).toBeNull();
    }
    const { id: _id, ...snapshotData } = snapshot;
    const original = snapshot.admission!,
      forged = structuredClone(original.scene);
    const parameter = Object.keys(forged.template!.params).find((p) => ['a', 'h'].includes(p))!;
    forged.template!.params[parameter] = '123';
    expect(SECTION_AUTHORITY.validate(freezeSnapshot({ ...snapshotData, admission: { ...original, scene: forged } }))).toBe(false);
    const sources = { ...snapshot.sources };
    delete sources[Object.keys(sources)[0]];
    expect(SECTION_AUTHORITY.validate(freezeSnapshot({ ...snapshotData, sources }))).toBe(false);
  });
  // The default tier takes two shares of each three and one of each two; `DEEP=1` takes all.
  it('renders signed exterior intercepts in Russian and English from the independently replayed proof', () => {
    const { snapshot, proof } = checkedSectionBoundary(prepare(GENERAL_BOOK_FIXTURES[3]));
    const policy = createSectionRenderPolicy([snapshot]),
      plan = buildRenderPlan(snapshot, proof, registry, { policy });
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const rendered = renderSemanticProof(snapshot, proof, plan).rendered;
      expect(rendered.steps.every((step) => step.note && step.note.length <= 340 && step.cues.length)).toBe(true);
      if (locale === 'en') expect(rendered.steps.flatMap((step) => [step.title, step.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
      for (const step of rendered.steps)
        for (const formula of step.lines) expect(() => renderToString(formula, { throwOnError: true })).not.toThrow();
      // The step that places the trace point is titled by the point it constructs; its note names the theorem that places it.
      expect(proof.applications.some((app) => app.rule === 'section.menelaus')).toBe(true);
      expect(rendered.steps.some((step) => `${step.title} ${step.note}`.includes(locale === 'ru' ? 'Менелая' : 'Menelaus'))).toBe(true);
    }
  });
});
