import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import type { SolutionStep } from '../types';
import { consumedSlots } from '../templates/math';
import { stated } from './derivationEvidence';
import {
  computedLengths,
  soleComputedLengths,
  displayed,
  mapStage,
  published,
  computedStage,
  stageOf,
  verdict,
  violations,
  type Published,
} from './derivationContract.testSupport';

afterEach(() => setAppLocale('ru'));

/**
 * Real checked certificates of the enrolled families, taken from the solutions a teacher receives. Each mutation
 * edits only the printed stages (the checked proof and the stage-to-theorem map stay fixed), so a rejection can
 * only come from the contract reading the proof against the text.
 */
const CERTIFICATES = [
  { family: 'angle (line-plane)', task: 'school-box-diagonal-base' },
  { family: 'angle (dihedral)', task: 'cube-dihedral-abc1' },
  { family: 'point-line distance', task: 'cube-distance-point-line' },
  { family: 'point-plane distance', task: 'prism6-distance-plane' },
  { family: 'point-plane distance (volume)', task: 'cube-distance-point-plane', method: 'volume' as const },
  { family: 'skew distance', task: 'school-pyramid3-skew-opposite-edges' },
  { family: 'measure (triangle area)', task: 'triangle-area-section' },
  { family: 'measure (segment length)', task: 'supplement1-pyramid-sa-bc' },
  { family: 'solid (prism volume)', task: 'school-prism8-volume' },
  { family: 'selected body', task: 'supplement1-cube-polyhedron-volume-face-centres' },
] as const;

const certificates = new Map<string, Published>();
function certificate(entry: (typeof CERTIFICATES)[number], locale: 'ru' | 'en' = 'en'): Published {
  const key = `${entry.task}|${'method' in entry ? entry.method : 'synthetic'}|${locale}`;
  let found = certificates.get(key);
  if (!found) {
    found = published(entry.task, { method: 'method' in entry ? entry.method : 'synthetic', locale });
    certificates.set(key, found);
  }
  return found;
}
const clauses = (line: string) => line.split(/(,?\\q?quad\s*)/);

describe('the shared displayed-derivation contract accepts complete published arguments', () => {
  it.each(CERTIFICATES)('accepts $family ($task) in both locales and agrees with the offline verdict', (entry) => {
    for (const locale of ['en', 'ru'] as const) {
      const c = certificate(entry, locale);
      const v = verdict(c);
      expect(violations(v), `${entry.task} ${locale}`).toEqual([]);
      // The finalization boundary and the published output give one verdict.
      expect('record' in v && v.record).toEqual(c.diagnostics.derivation);
    }
  });

  it('reports what it examined, with the qualitative chains it does not validate', () => {
    for (const entry of CERTIFICATES) {
      const v = verdict(certificate(entry));
      if (!('record' in v)) throw Error(v.error);
      const { coverage } = v.record;
      expect(coverage.checked).toBeGreaterThan(0);
      expect(coverage.conclusions.stated).toBe(coverage.conclusions.consumed);
      expect(coverage.witnesses.drawn).toBe(coverage.witnesses.required);
      expect(coverage.equations.chains).toBeGreaterThanOrEqual(coverage.equations.verified + coverage.equations.unread);
    }
    // Incidence, parallelism and perpendicularity guards stay visible as unchecked applications until a qualitative validator exists.
    const point = verdict(certificate(CERTIFICATES[2]));
    if (!('record' in point)) throw Error(point.error);
    expect(point.record.coverage.qualitative.applications).toBeGreaterThan(0);
    expect(point.record.coverage.qualitative.rules.some((rule) => /^(incidence|parallel|perpendicular)\./.test(rule))).toBe(true);
  });

  it.each([
    ['the shared scale a', SYMBOL_SCALE],
    ['centimetres', unitScale('cm')],
  ])('keeps the verdict after scale restoration in %s', (_label, scale) => {
    for (const entry of [CERTIFICATES[0], CERTIFICATES[2], CERTIFICATES[5], CERTIFICATES[8]]) {
      const c = published(entry.task, { scale });
      expect(violations(verdict(c)), entry.task).toEqual([]);
      // Scale restoration adds a normalization stage that proves no theorem; the theorem stages are untouched.
      const plain = certificate(entry);
      const unscaled = new Map(plain.solution.steps.map((step) => [step.id, step.lines]));
      for (const step of c.solution.steps) if (unscaled.has(step.id)) expect(step.lines).toEqual(unscaled.get(step.id));
    }
  });
});

describe('the contract states what it accepts without changing the concise arguments of the library', () => {
  it('accepts equal computations printed once as one group, and rejects the group once none of its members is stated', () => {
    const c = certificate(CERTIFICATES[4]);
    const group = computedLengths(c).filter((one) => computedLengths(c).some((other) => other !== one && other.stage === one.stage));
    expect(group.length, 'a stage computes several equal lengths').toBeGreaterThanOrEqual(2);
    const stage = group[0].stage;
    const keepOneMember = mapStage(c.solution.steps, stage, (step) => ({
      ...step,
      lines: step.lines.filter((line) => !/^C_\{1\}D\^\{?2\}?=/.test(line)),
    }));
    expect(keepOneMember).not.toEqual(c.solution.steps);
    expect(violations(verdict(c, keepOneMember))).toEqual([]);
    const names = group.map((one) => one.claim.segment.map((point) => displayed(c, point)).join(''));
    const dropAll = mapStage(c.solution.steps, stage, (step) => ({
      ...step,
      lines: step.lines.filter((line) => !names.some((name) => line.startsWith(name))),
    }));
    expect(violations(verdict(c, dropAll)).length).toBeGreaterThan(0);
  });

  it.each([
    ['school-pyramid4-parallel-midsection', 2],
    ['school-pyramid6-parallel-section', 3],
    ['supplement1-tetrahedron-mnk', 9],
    ['supplement1-cube-parallel-a1bc1', 7],
  ])('does not defer the concise argument of %s behind a longer complete rival', (task, steps) => {
    // These arguments name a computed area by a local letter (`S_{0}`, `S_{1}`) or state it by its operands; a contract
    // that required point names there published an argument of 20 to 50 stages instead.
    const c = published(task);
    expect(c.solution.steps.length).toBeLessThanOrEqual(steps);
    expect(violations(verdict(c))).toEqual([]);
    expect(c.diagnostics.derivation?.gaps).toEqual([]);
  });
});

describe('mutations of the printed argument are rejected independently of the emitter', () => {
  it('rejects the formulas of a computing theorem replaced by 1=1 although every application still has its stage', () => {
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const changed = mapStage(c.solution.steps, computedStage(c), (step) => ({ ...step, lines: step.lines.map(() => '1=1') }));
      expect(violations(verdict(c, changed)).join('; '), entry.task).toMatch(/not stated|Operand/);
    }
  });

  it('rejects a wrong object carrying the right value', () => {
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const target = soleComputedLengths(c)[0];
      if (!target) continue;
      const ends = target.claim.segment.map((point) => displayed(c, point));
      const label = [ends.join(''), [...ends].reverse().join('')];
      const outside = Object.keys(c.diagnostics.names ?? {})
        .map((point) => displayed(c, point))
        .find((name) => !ends.includes(name) && !label.includes(ends[0] + name) && /^[A-Z]$/.test(name));
      if (!outside) continue;
      const wrong = ends[0] + outside;
      const rename = (term: string) => {
        const bare = term.trim().replace(/\^\{?2\}?$/, '');
        return label.includes(bare) ? term.replace(bare, wrong) : term;
      };
      const changed = mapStage(c.solution.steps, target.stage, (step) => ({
        ...step,
        lines: step.lines.map((line) =>
          clauses(line)
            .map((part) => {
              const terms = part.split('=');
              return terms.length > 1 ? [...terms.slice(0, -1).map(rename), terms.at(-1)].join('=') : part;
            })
            .join(''),
        ),
      }));
      if (changed.map((s) => s.lines.join()).join() === c.solution.steps.map((s) => s.lines.join()).join()) continue;
      mutated++;
      expect(violations(verdict(c, changed)).join('; '), `${entry.task}: ${ends.join('')} -> ${wrong}`).toMatch(
        /not stated|equation is false|do not consume/,
      );
    }
    expect(mutated).toBeGreaterThanOrEqual(6);
  });

  it('rejects an altered arithmetic relation whose operands stay right', () => {
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      let done = false;
      for (const step of c.solution.steps) {
        if (done) break;
        for (const [at, line] of step.lines.entries()) {
          const found = /=(\d+)(\+|\\cdot ?)(\d+)=/.exec(line);
          if (!found || !line.includes('=')) continue;
          const [, left, op, right] = found;
          const whole = `${left}${op}${right}`;
          const sum = BigInt(left) + BigInt(right),
            product = BigInt(left) * BigInt(right);
          if (sum === product) continue;
          const swapped = op === '+' ? `${left}\\cdot ${right}` : `${left}+${right}`;
          const lines = step.lines.map((l, i) => (i === at ? l.replace(whole, swapped) : l));
          const changed = mapStage(c.solution.steps, step.id, (s) => ({ ...s, lines }));
          mutated++;
          expect(violations(verdict(c, changed)).join('; '), `${entry.task}: ${line}`).toMatch(/equation is false/);
          done = true;
          break;
        }
      }
    }
    expect(mutated).toBeGreaterThanOrEqual(6);
  });

  it('rejects an altered symbolic relation over the right operands', () => {
    const c = certificate(CERTIFICATES[0]);
    // `AC_{1}^{2}=BA^{2}+BC_{1}^{2}` computed from 9 and 160: the same operands combined by a different relation.
    const step = c.solution.steps.find((s) =>
      s.lines.some((l) => /^[A-Z_{}0-9]+\^\{2\}=[A-Z_{}0-9]+\^\{2\}\+[A-Z_{}0-9]+\^\{2\}$/.test(l)),
    )!;
    const lines = step.lines.map((l) => (/\^\{2\}\+/.test(l) && !l.includes('=9') ? l.replace('}+', '}-') : l));
    expect(lines).not.toEqual(step.lines);
    const changed = mapStage(c.solution.steps, step.id, (s) => ({ ...s, lines }));
    expect(violations(verdict(c, changed)).join('; ')).toMatch(/equation is false/);
  });

  it('rejects a missing calculation: the conclusion is no longer stated by its derivation', () => {
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const target = soleComputedLengths(c)[0];
      if (!target) continue;
      const ends = target.claim.segment.map((point) => displayed(c, point));
      const label = [ends.join(''), [...ends].reverse().join('')];
      const names = (clause: string) =>
        clause
          .split('=')
          .slice(0, -1)
          .map((term) => term.trim().replace(/\^\{?2\}?$/, ''));
      const changed = mapStage(c.solution.steps, target.stage, (step) => ({
        ...step,
        lines: step.lines.filter((line) => !clauses(line).some((part) => names(part).some((term) => label.includes(term)))),
      }));
      const before = c.solution.steps.find((s) => s.id === target.stage)!.lines.length;
      if (changed.find((s) => s.id === target.stage)!.lines.length === before || !changed.find((s) => s.id === target.stage)!.lines.length)
        continue;
      mutated++;
      expect(violations(verdict(c, changed)).length, entry.task).toBeGreaterThan(0);
    }
    expect(mutated).toBeGreaterThanOrEqual(5);
  });

  it('accounts for each consumed co-output of one application separately', () => {
    let required = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const used = consumedSlots(c.diagnostics.proof);
      for (const app of c.diagnostics.proof.applications) {
        if (stated(app.rule)) continue;
        const claims = [...(used.get(app.id) ?? [])].map((slot) => app.outputs[slot]).filter((claim) => claim.kind === 'length-sq');
        if (claims.length < 2) continue;
        const stage = stageOf(c, app);
        for (const claim of claims) {
          if (claim.kind !== 'length-sq') continue;
          const ends = claim.segment.map((point) => displayed(c, point));
          const label = [ends.join(''), [...ends].reverse().join('')];
          const without = (line: string) => {
            const kept = line.split(',\\quad ').filter(
              (piece) =>
                !label.includes(
                  piece
                    .split('=')[0]
                    .trim()
                    .replace(/\^\{?2\}?$/, ''),
                ),
            );
            return kept.length ? [kept.join(',\\quad ')] : [];
          };
          const changed = mapStage(c.solution.steps, stage, (step) => ({ ...step, lines: step.lines.flatMap(without) }));
          const mine = changed.find((s) => s.id === stage)!;
          if (!mine.lines.length || mine.lines.length === c.solution.steps.find((s) => s.id === stage)!.lines.length) continue;
          const found = violations(verdict(c, changed));
          // Equal computations of one theorem inside one stage are printed once and a sibling carries the objects, so one
          // removal may be covered; when the contract refuses, it names this co-output.
          if (found.length) {
            required++;
            expect(found.join('; ')).toContain(ends.join(''));
          }
        }
      }
    }
    expect(required).toBeGreaterThan(0);
  });

  it('rejects a stage that no longer follows the stages it consumes (an unrelated prior result)', () => {
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const proof = c.diagnostics.proof;
      const index = new Map(c.solution.steps.map((step, at) => [step.id, at]));
      for (const app of proof.applications) {
        if (stated(app.rule)) continue;
        const stage = stageOf(c, app);
        const producers = app.premises
          .map((p) => proof.applications.find((a) => a.id === p.app)!)
          .filter((p) => !stated(p.rule))
          .map((p) => stageOf(c, p))
          .filter((id) => id !== stage);
        if (!producers.length) continue;
        const step = c.solution.steps[index.get(stage)!];
        if (!step.dependsOn?.length) continue;
        const changed = mapStage(c.solution.steps, stage, (s) => ({ ...s, dependsOn: [] }));
        mutated++;
        expect(violations(verdict(c, changed)).join('; '), entry.task).toMatch(/dependency order/);
        break;
      }
    }
    expect(mutated).toBeGreaterThanOrEqual(6);
  });

  it('rejects a drawing that no longer shows the witness of a perpendicular or a projection', () => {
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const app = c.diagnostics.proof.applications.find((a) => /^(perpendicular|projection)\./.test(a.rule));
      if (!app) continue;
      const stage = stageOf(c, app);
      // Neither an empty drawing nor the body alone shows the perpendicular.
      for (const keep of [() => false, (cue: SolutionStep['cues'][number]) => cue.kind === 'body']) {
        const changed = mapStage(c.solution.steps, stage, (s) => ({ ...s, cues: s.cues.filter(keep) }));
        expect(violations(verdict(c, changed)).join('; '), entry.task).toMatch(/witness/);
      }
      mutated++;
    }
    expect(mutated).toBeGreaterThanOrEqual(4);
  });

  it('refuses valid-looking text of another certificate in the same stage structure', () => {
    for (const [i, entry] of CERTIFICATES.entries()) {
      const c = certificate(entry);
      const other = certificate(CERTIFICATES[(i + 3) % CERTIFICATES.length]);
      const donors = other.solution.steps.map((step) => step.lines);
      const changed = c.solution.steps.map((step, at) =>
        c.diagnostics.blocks[step.id] ? { ...step, lines: donors[at % donors.length] } : step,
      );
      expect(
        violations(verdict(c, changed)).length,
        `${entry.task} with the text of ${CERTIFICATES[(i + 3) % CERTIFICATES.length].task}`,
      ).toBeGreaterThan(0);
    }
  });

  it('keeps number tokens exact: a value embedded in a longer number does not state the conclusion', () => {
    const c = certificate(CERTIFICATES[2]);
    const target = computedLengths(c).find((t) => t.claim.kind === 'length-sq')!;
    const ends = target.claim.segment.map((point) => displayed(c, point));
    const label = [ends.join(''), [...ends].reverse().join('')];
    const changed = mapStage(c.solution.steps, target.stage, (step) => ({
      ...step,
      lines: step.lines.map((line) =>
        clauses(line)
          .map((part) =>
            label.includes(
              part
                .split('=')[0]
                .trim()
                .replace(/\^\{?2\}?$/, ''),
            )
              ? part.replace(/=([0-9]+)(?=$|,)/, '=1$1')
              : part,
          )
          .join(''),
      ),
    }));
    expect(changed).not.toEqual(c.solution.steps);
    expect(violations(verdict(c, changed)).length).toBeGreaterThan(0);
  });
});
