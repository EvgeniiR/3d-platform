/** Fixed original source references exercise real public search, replay and the complete teaching output. */
import { afterEach, expect, it, vi } from 'vitest';
import { appendFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radFromInt } from '../../math/rad';
import { plainName } from '../../math/format';
import { TEACHER_REFERENCES } from '../bench/references';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { consumedSlots } from '../templates/math';
import { claimPoints } from '../claim/truth';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, Claim, ReplayedProof } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { stepDefinedLabels } from '../solutionLabels';
import { solve } from '../solvers';
import { NOTE_BUDGET } from '../types';
import { faceDiagonalTeaching } from './faceDiagonalTeaching';
import { tetrahedronTeaching } from './tetrahedronTeaching';
import { skewMethodPolicy } from './methodPolicy';
import { SKEW_RULES } from './registry';
import * as skew from './solve';

const gate = vi.hoisted(() => ({ production: true, enabled: false }));
vi.mock('./registry', async (original) => {
  const actual = await original<typeof import('./registry')>();
  gate.production = actual.SKEW_ACTIVATION_ENABLED;
  return {
    ...actual,
    get SKEW_ACTIVATION_ENABLED() {
      return gate.enabled;
    },
  };
});
afterEach(() => {
  gate.enabled = false;
  vi.restoreAllMocks();
  setAppLocale('ru');
});

/** A numeric fraction is never placed inside either argument of another fraction. */
function expectNoNestedFractions(line: string) {
  for (const match of line.matchAll(/\\(?:dfrac|frac)/g)) {
    let cursor = match.index! + match[0].length;
    for (let argument = 0; argument < 2; argument++) {
      while (/\s/.test(line[cursor] ?? '') && cursor < line.length) cursor++;
      if (line[cursor] !== '{') break;
      let depth = 1;
      const start = ++cursor;
      while (cursor < line.length && depth) {
        if (line[cursor] === '{') depth++;
        if (line[cursor] === '}') depth--;
        cursor++;
      }
      expect(line.slice(start, cursor - 1), line).not.toMatch(/\\(?:dfrac|frac)/);
    }
  }
}

function extraConsumed(proof: ReplayedProof, producer: Application, claim: Claim): ReplayedProof {
  const changed = { ...producer, outputs: [...producer.outputs, claim] };
  return {
    ...proof,
    applications: proof.applications.map((app) =>
      app === producer
        ? changed
        : app.id === proof.root.app
          ? { ...app, premises: [...app.premises, { app: producer.id, output: producer.outputs.length, fact: factKey(claim) }] }
          : app,
    ),
  };
}

for (const taskId of ['cube-distance-skew', 'school-tetrahedron-skew-distance'])
  for (const method of ['synthetic', 'volume'] as const)
    it(`${taskId}/${method}: retains the reviewed complete argument in Russian and English`, () => {
      gate.enabled = true;
      expect(gate.production).toBe(true);
      const source = findLibraryTask(taskId)!;
      const loaded = loadLibraryTask(source);
      if (!loaded.ok) throw Error(loaded.error);
      const reference = TEACHER_REFERENCES.find((entry) => entry.task === taskId && entry.method === method)!;
      // The retained cube alternatives include their independent volume/area work,
      // the transported line and the qualitative nonparallel witness as separate events.
      const ceiling = taskId === 'cube-distance-skew' ? 8 : 4;
      const sourceInput = assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots, taskKind: source.kind });
      const runner = vi.spyOn(skew, 'solvePreparedSkew'); // Call-through observation; search and selection remain real.
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        runner.mockClear();
        const input = { ...sourceInput, method, scale: null };
        const result = solve(source.kind, input);
        expect(result.ok, result.ok ? '' : result.error).toBe(true);
        if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing public semantic proof');
        expect(runner).toHaveBeenCalledOnce();
        const certificate = runner.mock.results[0].value as ReturnType<typeof skew.solvePreparedSkew>;
        if (certificate.status !== 'proved') throw Error(certificate.status);
        expect('squared' in reference.expected && radEq(reference.expected.squared, certificate.squared)).toBe(true);
        expect(certificate.proof.applications.flatMap((app) => app.introduces).length).toBeLessThanOrEqual(3);
        const copied = deserialize(
          serialize({ snapshot: certificate.snapshot, candidate: certificate.candidate, store: certificate.store }),
        );
        const checked = replay(copied.snapshot, copied.candidate, copied.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
          context: certificate.proof.context,
          goalPolicy: skewMethodPolicy(
            copied.snapshot,
            {
              kind: 'distance-skew-lines',
              first: input.slots.l1.map((p) => p.id) as [string, string],
              second: input.slots.l2.map((p) => p.id) as [string, string],
            },
            method === 'volume'
              ? 'volume'
              : certificate.proof.applications.some((app) => app.rule === 'distance.lines-volume')
                ? 'volume'
                : 'geometry',
          ),
        });
        expect(checked.ok).toBe(true);
        const solution = result.solution,
          diagnostics = result.diagnostics;
        expect(solution.steps.length).toBeLessThanOrEqual(ceiling);
        expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
        expect(Object.values(diagnostics.blocks).flat().sort()).toEqual(diagnostics.proof.applications.map((app) => app.id).sort());
        expect(
          inspectProofDiagnostics(serializeProofDiagnostics(diagnostics, solution.steps, method), solution.steps, method),
        ).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
        const seen = new Set(loaded.loaded.scene.points.map((point) => plainName(point.name)));
        for (const step of solution.steps) {
          stepDefinedLabels(step).forEach((name) => seen.add(plainName(name)));
          expect(step.note?.trim()).toBeTruthy();
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          for (const cue of step.cues) if (cue.kind === 'point' && cue.label) expect(seen.has(plainName(cue.label))).toBe(true);
          for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
        }
        const proof = certificate.proof;
        // Fresh replay rejects invented consumed work and changed source authority
        // for every selected alternative, including proofs outside the compact schemas.
        const metric = proof.applications.find((app) => app.outputs.some((claim) => claim.kind === 'length-sq'))!;
        const invented = extraConsumed(proof, metric, {
          kind: 'length-sq',
          segment: [input.slots.l1[0].id, input.slots.l2[0].id],
          value: radFromInt(123),
        });
        const falseSource = {
          ...proof,
          applications: proof.applications.map((app) =>
            app.rule === 'source.admit' ? { ...app, rule: 'metric.pythagoras' as const } : app,
          ),
        };
        for (const invalid of [invented, falseSource]) {
          const rejected = replay(
            copied.snapshot,
            { root: invalid.root, applications: invalid.applications.map((app) => app.id) },
            Object.fromEntries(invalid.applications.map((app) => [app.id, app])),
            SKEW_RULES,
            undefined,
            FIGURE_AUTHORITY,
            { context: proof.context },
          );
          expect(rejected.ok).toBe(false);
        }
        const teaching = taskId === 'cube-distance-skew' ? faceDiagonalTeaching(proof) : tetrahedronTeaching(proof);
        if (taskId === 'school-tetrahedron-skew-distance') expect(teaching).not.toBeNull();
        if (teaching) {
          const producer = proof.applications.find(
            (app) => app.rule === (taskId === 'cube-distance-skew' ? 'angle.cosine' : 'metric.isosceles-altitude'),
          )!;
          const unexpected = {
            kind: 'length-sq' as const,
            segment: [input.slots.l1[0].id, input.slots.l2[0].id] as [string, string],
            value: radFromInt(123),
          };
          expect(
            taskId === 'cube-distance-skew'
              ? faceDiagonalTeaching(extraConsumed(proof, producer, unexpected))
              : tetrahedronTeaching(extraConsumed(proof, producer, unexpected)),
          ).toBeNull();
          const sourceApp = proof.applications.find((app) => app.rule === 'source.admit')!;
          const unknownProducer = {
            ...proof,
            applications: proof.applications.map((app) => (app === sourceApp ? { ...app, rule: 'metric.pythagoras' as const } : app)),
          };
          expect(taskId === 'cube-distance-skew' ? faceDiagonalTeaching(unknownProducer) : tetrahedronTeaching(unknownProducer)).toBeNull();
        }
        if (process.env.SKEW_FOUNDATION_RECEIPT)
          appendFileSync(
            process.env.SKEW_FOUNDATION_RECEIPT,
            JSON.stringify({
              task: taskId,
              method,
              locale,
              ceiling,
              steps: solution.steps.map(({ title, lines, note, defines, definedPoints }) => ({
                title,
                lines,
                note,
                defines,
                definedPoints,
              })),
              cost: certificate.proof.cost,
              blocks: certificate.proofBlocks,
              search: certificate.stats,
            }) + '\n',
          );
      }
    });

it('keeps complete grouping and every consumed point across exact edge values and authored names', () => {
  gate.enabled = true;
  const runner = vi.spyOn(skew, 'solvePreparedSkew');
  for (const taskId of ['cube-distance-skew', 'school-tetrahedron-skew-distance']) {
    const source = findLibraryTask(taskId)!;
    for (const edge of ['1/3', '2', '5/2', 'sqrt(2)', 'sqrt(2)/3']) {
      const loaded = loadLibraryTask({ ...source, template: { ...source.template, params: { ...source.template.params, a: edge } } });
      if (!loaded.ok) throw Error(loaded.error);
      const scene = {
        ...loaded.loaded.scene,
        points: loaded.loaded.scene.points.map((point, i) => ({ ...point, name: String.fromCharCode(75 + i) })),
      };
      const input = assembleSolveInput({ scene, slots: loaded.loaded.slots, taskKind: source.kind });
      for (const method of ['synthetic', 'volume'] as const) {
        const outcome = solve(source.kind, { ...input, method, scale: null });
        expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
        if (!outcome.ok) throw Error(outcome.error);
        expect(outcome.solution.steps.length).toBeLessThanOrEqual(taskId === 'cube-distance-skew' ? 8 : 4);
        for (const step of outcome.solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          for (const line of step.lines) {
            expectNoNestedFractions(line);
            expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
          }
        }
        const certificate = runner.mock.results.at(-1)!.value as ReturnType<typeof skew.solvePreparedSkew>;
        if (certificate.status !== 'proved') throw Error(certificate.status);
        const consumed = consumedSlots(certificate.proof);
        const used = new Set(
          certificate.proof.applications.flatMap((app) =>
            app.outputs.flatMap((claim, at) => (consumed.get(app.id)?.has(at) ? claimPoints(certificate.snapshot, claim) : [])),
          ),
        );
        for (const point of scene.points.filter((point) => used.has(point.id)))
          expect(outcome.solution.steps.some((step) => step.cues.some((cue) => cue.kind === 'point' && cue.label === point.name))).toBe(
            true,
          );
      }
    }
  }
});
