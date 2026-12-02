import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { renderSemanticProof } from '../claim/semanticPublication';
import { metricDivisionLength } from '../rules/elementaryMetric';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { fragmentFixture } from './dihedralRealization.testSupport';

function midpointFixture() {
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
    point = auxiliaryId(definition);
  const snapshot = freezeSnapshot({
    points: {
      A: { ...fixed(0, 0, 0), name: 'A' },
      B: { ...fixed(4, 0, 0), name: 'B' },
      [point]: { origin: 'auxiliary' as const, definition, preferredName: 'M' },
    },
    planes: {},
    sources: {
      edge: {
        claim: { kind: 'length-sq', segment: ['A', 'B'], value: parseExact('16') },
        origin: { kind: 'template', clause: 'isolated-render-fixture' },
      },
    },
    reservedNames: [],
  });
  return { ...fragmentFixture(snapshot, [], { kind: 'construction.midpoint', point, a: 'A', b: 'B' }, constructionMidpoint), point };
}

afterEach(() => setAppLocale('ru'));
it('defines an original constructed midpoint once in its own title in both languages', () => {
  const f = midpointFixture();
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, f.rules)).rendered;
    const root = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(f.root.id))!;
    expect(root.title.match(locale === 'ru' ? /середин/gu : /midpoint/gu)).toHaveLength(1);
    expect(root.title).not.toContain(locale === 'ru' ? 'где' : 'where');
    expect(root.note).toContain(locale === 'ru' ? 'середин' : 'midpoint');
  }
});

it('retains the midpoint definition when its point is named by a different mathematical conclusion', () => {
  const f = midpointFixture(),
    metric = f.snapshot.sources.edge.claim;
  const source = application(f.snapshot, { kind: 'source.admit', source: 'edge' }, [], [metric]);
  const binding = { kind: 'metric.division-length' as const, point: f.point, a: 'A', b: 'B' };
  const checked = metricDivisionLength.check(f.snapshot, binding, [f.root.outputs[0], metric]);
  expect(checked).not.toBeNull();
  if (!checked) throw Error('Original division length rule rejected its midpoint');
  const root = application(f.snapshot, binding, [ref(f.root), ref(source)], checked.outputs);
  const submitted = candidate([...f.proof.applications, source, root]),
    rules = [...f.rules, metricDivisionLength];
  const replayed = replay(
    f.snapshot,
    submitted.candidate,
    submitted.store,
    rules,
    {},
    { validate: () => true },
    {
      context: f.proof.context,
    },
  );
  expect(replayed.ok).toBe(true);
  if (!replayed.ok) throw Error(replayed.error);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSemanticProof(f.snapshot, replayed.proof, buildRenderPlan(f.snapshot, replayed.proof, rules)).rendered;
    const step = rendered.steps.find((entry) => rendered.diagnostics[entry.id].includes(root.id))!;
    expect(step.title).toContain(locale === 'ru' ? 'длина' : 'length');
    expect(step.title).toContain(locale === 'ru' ? 'где' : 'where');
    expect(step.title).toContain(locale === 'ru' ? 'середин' : 'midpoint');
  }
});
