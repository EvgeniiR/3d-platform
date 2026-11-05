import { afterEach, describe, expect, it } from 'vitest';
import { localesFor } from '../../test/deep.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import type { Application, RenderedProof } from '../claim/types';
import { canonicalFaces } from '../solveInputFaces';
import { consumedSlots } from '../templates/math';
import { escapeName } from '../../math/format';
import { assertDerivationEvidence, shown } from '../claim/derivationEvidence';
import { assertSectionPresentation } from './presentationContract';
import { prepareOrdinarySection as prepareSection } from './ordinary';

import { solvePreparedSection } from './solve';

afterEach(() => setAppLocale('ru'));

/** The independently replayed certificate and the text that explains it, before any view or scale decoration. */
function certificate(task: string, locale: 'ru' | 'en' = 'en') {
  setAppLocale(locale);
  const input = canonicalFaces({ ...libraryInput(findLibraryTask(task)!).input, method: 'synthetic' as const });
  const prepared = prepareSection(input, 'section');
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved') throw Error(outcome.status);
  return { proof: outcome.proof, rendered: outcome.rendered, snapshot: outcome.snapshot };
}
type Certificate = ReturnType<typeof certificate>;
const ownerOf = (c: Certificate, app: Application) => Object.entries(c.rendered.diagnostics).find(([, ids]) => ids.includes(app.id))![0];
const withSteps = (c: Certificate, change: (step: RenderedProof['steps'][number]) => RenderedProof['steps'][number]): RenderedProof => ({
  ...c.rendered,
  steps: c.rendered.steps.map(change),
});
const check = (c: Certificate, rendered: RenderedProof) => () => assertSectionPresentation(c.proof, rendered, c.snapshot);
const first = (c: Certificate, rule: string) => c.proof.applications.find((app) => app.rule === rule)!;

describe('displayed derivation evidence over real replayed certificates', () => {
  // The default tier renders the first task in both languages and each other in one (`localesFor`).
  it.each(
    ['school-box-diagonal-section', 'school-pyramid4-trapezoid-section', 'supplement1-box-a1d1k'].map((task, at) => [task, at] as const),
  )('accepts the complete explanation of %s in both languages', (task, at) => {
    for (const locale of localesFor(at)) {
      const c = certificate(task, locale);
      expect(check(c, c.rendered)).not.toThrow();
    }
  });

  it('rejects the formulas of a theorem replaced by 1=1 although every application still has its stage', () => {
    const c = certificate('school-box-diagonal-section');
    const owner = ownerOf(c, first(c, 'metric.pythagoras'));
    expect(
      check(
        c,
        withSteps(c, (step) => (step.id === owner ? { ...step, lines: step.lines.map(() => '1=1') } : step)),
      ),
    ).toThrow(/not stated/);
    expect(
      check(
        c,
        withSteps(c, (step) => ({ ...step, lines: step.lines.map(() => '1=1') })),
      ),
    ).toThrow(/not stated|Operand/);
  });

  it('keeps the number tokens exact', () => {
    const at = (form: string, line: string) => shown([line], [form]);
    expect(at('4', 'x=4')).toBe(true);
    expect(at('4', 'x=14')).toBe(false);
    expect(at('4', 'x=4.5')).toBe(false);
    expect(at('4', 'x=4.')).toBe(true);
    expect(at('2', 'BC^2=9')).toBe(false);
    expect(at('2', 'x=2\\sqrt{13}')).toBe(false);
    expect(at('2', 'x=2\\cdot 3')).toBe(true);
    expect(at('3', 'x=\\sqrt{3}')).toBe(false);
    expect(at('\\dfrac{1}{2}', 'k=\\dfrac{1}{2}')).toBe(true);
  });

  it('rejects the removal of the Pythagorean computation while its bare result stays', () => {
    const c = certificate('school-box-diagonal-section');
    const app = first(c, 'metric.pythagoras');
    const owner = ownerOf(c, app);
    const lines = c.rendered.steps.find((step) => step.id === owner)!.lines;
    expect(lines.some((line) => line.includes('+'))).toBe(true);
    // Only the computation goes: each line keeps the clause that states its result, so the stage stays displayed.
    const changed = withSteps(c, (step) =>
      step.id === owner
        ? { ...step, lines: step.lines.map((line) => (line.includes('+') ? line.split(/\\q?quad/).at(-1)!.trim() : line)) }
        : step,
    );
    // Removing the computation leaves its bare result: the check names it as a missing operand or as a conclusion that nothing states.
    expect(check(c, changed)).toThrow(/Operand is not displayed|Conclusion is not stated/);
  });

  it('rejects a perpendicular whose stage no longer draws its witness', () => {
    const c = certificate('school-box-diagonal-section');
    const app = first(c, 'perpendicular.plane-direction');
    const owner = ownerOf(c, app);
    expect(
      check(
        c,
        withSteps(c, (step) => (step.id === owner ? { ...step, cues: [] } : step)),
      ),
    ).toThrow('Missing finite displayed witness');
  });

  it('accounts for each consumed co-output of one application separately', () => {
    // Division lengths split one segment into two quantities; both are consumed and each has its own statement.
    const c = certificate('supplement1-cube-parallel-a1bc1');
    const used = consumedSlots(c.proof);
    const pair = c.proof.applications
      .map((app) => ({
        app,
        claims: [...(used.get(app.id) ?? [])].map((slot) => app.outputs[slot]).filter((claim) => claim.kind === 'length-sq'),
      }))
      .find(({ claims }) => claims.length >= 2)!;
    expect(pair).toBeDefined();
    const stage = ownerOf(c, pair.app);
    let required = 0;
    for (const claim of pair.claims) {
      if (claim.kind !== 'length-sq') throw Error('Expected lengths');
      const label = claim.segment.map((point) => escapeName(c.rendered.names[point])).join('');
      // Only this co-output's statement disappears from its stage; the other one stays. Both pieces of a division may share one
      // row (`AP=…,\quad BP=…`), so the statement is cut out of its row and the row is dropped only when nothing else is left.
      const without = (line: string) => {
        const kept = line.split(',\\quad ').filter((piece) => !piece.startsWith(label + '='));
        return kept.length ? [kept.join(',\\quad ')] : [];
      };
      const changed = withSteps(c, (step) => (step.id === stage ? { ...step, lines: step.lines.flatMap(without) } : step));
      const before = c.rendered.steps.find((step) => step.id === stage)!.lines.join('\n'),
        after = changed.steps.find((step) => step.id === stage)!.lines.join('\n');
      expect(after.length).toBeLessThan(before.length);
      expect(after).not.toContain(label + '=');
      // Equal computations of one theorem inside one stage are printed once and a sibling carries the objects (S), so the
      // removal of one co-output may be covered by an equal sibling; whenever the contract refuses it, it names this co-output
      // and never the other one, and it must refuse at least one co-output of the pair.
      let refusal: unknown;
      try {
        assertDerivationEvidence({ proof: c.proof, rendered: changed, snapshot: c.snapshot });
      } catch (error) {
        refusal = error;
      }
      if (refusal) {
        expect(String(refusal)).toContain(label);
        required++;
      }
    }
    expect(required).toBeGreaterThan(0);
  });

  it('refuses the text of another certificate: its stages own none of these applications', () => {
    const box = certificate('school-box-diagonal-section');
    const other = certificate('cube-section-triangle');
    expect(() => assertSectionPresentation(box.proof, other.rendered, box.snapshot)).toThrow(/owner|stage|name/i);
  });
});
