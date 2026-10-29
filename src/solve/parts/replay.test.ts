import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { RAD_ZERO, radEq, radSquare } from '../../math/rad';
import { PART_REFERENCES } from '../bench/references.parts';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { partSourceAuthority } from './authority';
import { PART_RULES } from './registry';
import { createPartRenderPolicy, partBlockProfile } from './renderPolicy';
import { partGoalPolicy, requestedPartValue } from './solve';
import { renderPartSolution } from './templates';
import { ordinaryPartProof, referencePartInput } from './testSupport';

afterEach(() => setAppLocale('ru'));
describe('ordinary requested volume-part certificates', () => {
  it.each(
    PART_REFERENCES.flatMap((reference) =>
      reference.cost.contexts.map((manifest) => ({ reference, manifest, name: `${reference.task}/${manifest.context.chapter}` })),
    ),
  )('replays and renders the independent reference $name', ({ reference, manifest }) => {
    const cache = process.env.P4V_UNIT_CACHE;
    if (cache) {
      if (!cache.startsWith('/tmp/')) throw Error('Volume-part unit certificates belong outside the repository');
      mkdirSync(cache, { recursive: true });
    }
    const input = referencePartInput(reference.fixture, reference.question),
      f = ordinaryPartProof(input, reference.question.kind, manifest.context);
    const save = (extra: object = {}) => {
      if (cache)
        writeFileSync(
          join(cache, `${reference.task}-${manifest.context.chapter}.json`),
          JSON.stringify({ reference: reference.task, ...f, ...extra }, (_key, value) =>
            typeof value === 'bigint' ? { bigint: String(value) } : value,
          ),
        );
    };
    save();
    const root = f.proof.applications.find((app) => app.id === f.proof.root.app)!.outputs[f.proof.root.output];
    const value = requestedPartValue(f.task.question, root);
    if (!value) throw Error('Missing requested reference value');
    expect(
      radEq('squared' in value ? value.squared : 'ratio' in value ? radSquare(value.ratio) : RAD_ZERO, reference.expected.squared),
      reference.task,
    ).toBe(true);
    expect(f.proof.cost, reference.task).toBeLessThanOrEqual(manifest.ceiling);
    expect(f.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
    expect(f.visits).toBeGreaterThan(0);
    const policy = createPartRenderPolicy([f.snapshot]),
      plan = buildRenderPlan(f.snapshot, f.proof, PART_RULES, { policy });
    expect(plan.blocks.length, reference.task).toBeLessThanOrEqual(reference.cost.visibleBlockEnvelope);
    const emitted = [];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderPartSolution(f.snapshot, f.proof, PART_RULES, f.task.question, policy, plan);
      emitted.push({ locale, rendered });
      expect(rendered.rendered.steps.length).toBe(plan.blocks.length);
      for (let i = 0; i < plan.blocks.length; i++) {
        const step = rendered.rendered.steps[i],
          profile = partBlockProfile(plan.blocks[i], f.snapshot, f.proof);
        const rows = step.lines.flatMap((line) => line.split('\\\\'));
        expect(rows.length).toBeLessThanOrEqual(profile.rows);
        expect(rows.length).toBeLessThanOrEqual(9);
        expect(rows.every((row) => row.split(/[+-]/).length <= 2)).toBe(true);
        expect(step.note?.length ?? 0).toBeLessThanOrEqual(profile.notes);
        expect(step.note?.length ?? 0).toBeLessThanOrEqual(340);
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(`${step.title} ${step.note ?? ''}`).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
    save({ plan, emitted });
  });
  it('rejects each missing producer, the swapped requested ratio, removed selections and a forged complement root', () => {
    const f = ordinaryPartProof(referencePartInput('parts-box', { kind: 'solid-volume', body: 'H' }), 'solid-volume');
    const options = { context: f.task.context, goalPolicy: partGoalPolicy(f.snapshot, f.task.question) },
      authority = partSourceAuthority(f.task.question);
    for (const app of f.proof.applications) {
      const store = { ...f.store };
      delete store[app.id];
      expect(replay(f.snapshot, f.candidate, store, PART_RULES, undefined, authority, options).ok).toBe(false);
    }
    // Missing theorem producers are rejected by replay above; the goal policy checks
    // the requested body and value independently of the chosen partition argument.
    const stale = structuredClone(f.snapshot);
    stale.admission!.scene.polyhedra = [];
    expect(authority.validate(stale)).toBe(false);
    const ratio = ordinaryPartProof(
      referencePartInput('parts-box', { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'H' }),
      'solid-volume-ratio',
    );
    if (ratio.task.question.kind !== 'solid-volume-ratio') throw Error('Missing ratio question');
    const swapped = { ...ratio.task.question, numerator: ratio.task.question.denominator, denominator: ratio.task.question.numerator };
    expect(partGoalPolicy(ratio.snapshot, swapped).accept(ratio.snapshot, ratio.proof)).toBe(false);
  });
  it('uses the same actual wrapping profile for long authored labels and the emitted partition', () => {
    const input = referencePartInput('parts-box', { kind: 'solid-volume', body: 'W' });
    input.scene!.points.forEach((point) => {
      point.name = `${point.name}LongAuthoredLabel`;
    });
    const f = ordinaryPartProof(input, 'solid-volume'),
      policy = createPartRenderPolicy([f.snapshot]);
    const plan = buildRenderPlan(f.snapshot, f.proof, PART_RULES, { policy });
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = renderPartSolution(f.snapshot, f.proof, PART_RULES, f.task.question, policy, plan);
      result.rendered.steps.forEach((step, i) =>
        expect(step.lines.reduce((n, line) => n + line.split('\\\\').length, 0)).toBeLessThanOrEqual(
          partBlockProfile(plan.blocks[i], f.snapshot, f.proof).rows,
        ),
      );
      expect(result.solution.answerTex).toContain('LongAuthoredLabel');
    }
  });
});
