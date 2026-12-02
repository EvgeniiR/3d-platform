import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { cubeScene } from '../../test/scenes';
import { solve } from '../solvers';
import type { SolutionStep } from '../types';
import { stated } from './derivationEvidence';
import {
  computedLengths,
  soleComputedLengths,
  displayed,
  mapStage,
  published,
  publishedResult,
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
  { family: 'angle (dihedral)', task: 'tetrahedron-dihedral' },
  { family: 'point-line distance', task: 'cube-distance-point-line' },
  { family: 'point-plane distance', task: 'prism6-distance-plane' },
  { family: 'skew distance (volume)', task: 'cube-distance-skew', method: 'volume' as const },
  { family: 'skew distance', task: 'cube-distance-skew' },
  { family: 'measure (triangle area)', task: 'triangle-area-section' },
  { family: 'measure (segment length)', task: 'supplement1-cube-km' },
  { family: 'solid (prism volume)', task: 'prism6-volume' },
  { family: 'selected body', task: 'supplement1-box-polyhedron-volume-face-centres' },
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
/** A line that begins with the length, as the printer writes it: `AC=…` or `\\left(AC\\right)^2=…`. */
const startsWithName = (line: string, name: string) => line.startsWith(name) || line.startsWith(`\\left(${name}\\right)`);
/** `(AC)^2=(AB)^2+(BC)^2` as the printer writes the relation before the numbers. */
const SUM_OF_SQUARES = /^\\left\([A-Z_{}0-9]+\\right\)\^2=\\left\([A-Z_{}0-9]+\\right\)\^2\+\\left\([A-Z_{}0-9]+\\right\)\^2/;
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
      // Equal computations printed once as one group state one conclusion for several consumed ones.
      expect(coverage.conclusions.stated).toBeLessThanOrEqual(coverage.conclusions.consumed);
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
  it('rejects the equal computations of a stage once none of its members is stated', () => {
    const c = certificate(CERTIFICATES[4]);
    const group = computedLengths(c).filter((one) => computedLengths(c).some((other) => other !== one && other.stage === one.stage));
    expect(group.length, 'a stage computes several equal lengths').toBeGreaterThanOrEqual(2);
    const stage = group[0].stage;
    const names = group.map((one) => one.claim.segment.map((point) => displayed(c, point)).join(''));
    const dropAll = mapStage(c.solution.steps, stage, (step) => ({
      ...step,
      lines: step.lines.filter((line) => !names.some((name) => startsWithName(line, name))),
    }));
    expect(violations(verdict(c, dropAll)).length).toBeGreaterThan(0);
  });
});

describe('mutations of the printed argument are rejected independently of the emitter', () => {
  it('rejects the formulas of a computing theorem replaced by 1=1 although every application still has its stage', () => {
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const changed = mapStage(c.solution.steps, computedStage(c), (step) => ({ ...step, lines: step.lines.map(() => '1=1') }));
      expect(violations(verdict(c, changed)).join('; '), entry.task).toMatch(/not stated|Operand|Semantic publication contains/);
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
        /not stated|equation is false|do not consume|Semantic publication contains/,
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
          expect(violations(verdict(c, changed)).join('; '), `${entry.task}: ${line}`).toMatch(
            /equation is false|Semantic publication contains/,
          );
          done = true;
          break;
        }
      }
    }
    expect(mutated).toBeGreaterThanOrEqual(6);
  });

  it('rejects an altered symbolic relation over the right operands', () => {
    // `AC_{1}^{2}=BA^{2}+BC_{1}^{2}` computed from 9 and 160: the same operands combined by a different relation.
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const step = c.solution.steps.find((s) => s.lines.some((l) => SUM_OF_SQUARES.test(l)));
      if (!step) continue;
      const lines = step.lines.map((l) => (SUM_OF_SQUARES.test(l) && !l.includes('=9') ? l.replace('\\right)^2+', '\\right)^2-') : l));
      if (lines.join() === step.lines.join()) continue;
      const changed = mapStage(c.solution.steps, step.id, (s) => ({ ...s, lines }));
      mutated++;
      expect(violations(verdict(c, changed)).join('; '), entry.task).toMatch(/equation is false|Semantic publication contains/);
    }
    expect(mutated).toBeGreaterThan(0);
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
    const { scene, id } = addPoint(cubeScene('5'), { name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '2/5' } });
    const taskKind = 'segment-ratio';
    const input = assembleSolveInput({ scene, taskKind, slots: { s1: ['A', id], s2: [id, 'B'] } });
    const c = publishedResult('ratio of unequal portions of one edge', solve(taskKind, { ...input, method: 'synthetic' }));
    expect(violations(verdict(c))).toEqual([]);

    const outputs = computedLengths(c);
    expect(outputs).toHaveLength(2);
    expect(outputs[0].app.id).toBe(outputs[1].app.id);
    const names = outputs.map(({ claim }) => claim.segment.map((point) => displayed(c, point)).join(''));
    expect([...names].sort()).toEqual(['AK', 'BK']);

    const stage = outputs[0].stage;
    const originalRows = c.solution.steps.find((step) => step.id === stage)!.lines;
    const [first, second] = names;
    for (const [name, sibling] of [
      [first, second],
      [second, first],
    ]) {
      const changed = mapStage(c.solution.steps, stage, (step) => ({
        ...step,
        lines: step.lines.filter((line) => !line.startsWith(name + '=')),
      }));
      const remainingRows = changed.find((step) => step.id === stage)!.lines;
      expect(remainingRows).toHaveLength(originalRows.length - 1);
      expect(remainingRows.some((row) => row.startsWith(sibling + '='))).toBe(true);
      expect(violations(verdict(c, changed)).join(' ')).toMatch(/Semantic explanation/);
    }
  });

  it('rejects a stage that loses a required dependency on a prior result', () => {
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const proof = c.diagnostics.proof;
      const applications = new Map(proof.applications.map((app) => [app.id, app]));
      const consumers = new Set<string>();
      for (const app of proof.applications) {
        if (stated(app.rule)) continue;
        const stage = stageOf(c, app);
        const usesPriorStage = app.premises.some((premise) => {
          const producer = applications.get(premise.app)!;
          return !stated(producer.rule) && stageOf(c, producer) !== stage;
        });
        if (usesPriorStage) consumers.add(stage);
      }
      for (const stage of consumers) {
        const step = c.solution.steps.find((s) => s.id === stage)!;
        expect(step.dependsOn?.length, `${entry.task} ${stage}`).toBeGreaterThan(0);
        const changed = mapStage(c.solution.steps, stage, (s) => ({ ...s, dependsOn: [] }));
        mutated++;
        expect(violations(verdict(c, changed)).join('; '), `${entry.task} ${stage}`).toMatch(/dependency order/);
      }
    }
    expect(mutated).toBeGreaterThan(0);
  });

  it('rejects a drawing that no longer shows the witness of a perpendicular or a projection', () => {
    let mutated = 0;
    for (const entry of CERTIFICATES) {
      const c = certificate(entry);
      const apps = c.diagnostics.proof.applications.filter((a) => /^(perpendicular|projection)\./.test(a.rule));
      if (!apps.length) continue;
      const examined = verdict(c);
      // Only a certificate whose contract requires a drawn witness can lose it.
      if (!('record' in examined) || examined.record.coverage.witnesses.required === 0) continue;
      // Neither an empty drawing nor the body alone shows the perpendicular: the stage that draws the witness is refused.
      let refused = false;
      for (const app of apps) {
        const stage = stageOf(c, app);
        for (const keep of [() => false, (cue: SolutionStep['cues'][number]) => cue.kind === 'body']) {
          const changed = mapStage(c.solution.steps, stage, (s) => ({ ...s, cues: s.cues.filter(keep) }));
          if (/witness/.test(violations(verdict(c, changed)).join('; '))) refused = true;
        }
      }
      expect(refused, entry.task).toBe(true);
      mutated++;
    }
    expect(mutated).toBeGreaterThan(0);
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
});
