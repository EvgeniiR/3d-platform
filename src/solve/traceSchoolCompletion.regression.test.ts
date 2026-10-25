/** Frozen source-first public trace acceptance; reference drafts do not imply human review. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE } from '../math/dimension';
import { plainName } from '../math/format';
import { radEq } from '../math/rad';
import { vEq } from '../math/vec3';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import * as dimensions from './dimensions';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { SECTION_MIGRATION_REFERENCES } from './bench/references.section-migration';
import { GENERAL_SOURCE_REFERENCES } from './bench/references.general-source';
import { routeKey } from './routes';
import { solve } from './solvers';
import { traceConstruction } from './traces';
import { localesFor } from '../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

// Full construction and measurement ceilings inherited from the independently drafted references.
// The arithmetic follows max(referenceSteps+1, referenceSteps*1.25), rounded down for whole steps; the traces method
// also prints the face-by-face walk of its section (one step per face trace, one to close), which the references fold into
// one paragraph, so a section source adds that walk to its ceiling.
const sources = [
  { task: 'supplement1-cube-klm', paragraphs: 4, ceiling: 10, general: false },
  { task: 'supplement1-cube-parallel-bc1', paragraphs: 4, ceiling: 12, general: false },
  { task: 'supplement1-prism-parallel-a1n-mb', paragraphs: 4, ceiling: 9, general: false },
  { task: 'supplement1-cube-parallel-d1cek', paragraphs: 5, ceiling: 12, general: false },
  { task: 'supplement1-parallelogram-pyramid-abk', paragraphs: 4, ceiling: 5, general: true },
  { task: 'supplement1-parallelepiped-a1d1-midpoint', paragraphs: 3, ceiling: 4, general: true },
  { task: 'supplement1-prism-kb1c1-oblique-base', paragraphs: 4, ceiling: 5, general: true },
  { task: 'supplement1-tetrahedron-mnk', paragraphs: 5, ceiling: 9, general: true },
] as const;

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('retained section source proofs through public traces', () => {
  it.each(sources)(
    '$task prints its complete searched school argument within $ceiling paragraphs',
    (source) => {
      const reference = source.general
        ? GENERAL_SOURCE_REFERENCES.find((ref) => ref.task === source.task && ref.method === 'traces')!
        : SECTION_MIGRATION_REFERENCES.find((ref) => ref.task === source.task && ref.method === 'traces')!;
      expect(reference.teacherSteps).toHaveLength(source.paragraphs);
      expect(reference.expected.quantity).toBe('area');
      if (reference.expected.quantity !== 'area') throw Error('Reference must carry an independent squared area');
      const task = LIBRARY.find((entry) => entry.id === source.task)!;
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const input = { ...libraryInput(task).input, method: 'traces' as const };
        const result = solve('section', input);
        expect(result.ok, result.ok ? '' : result.error).toBe(true);
        if (!result.ok) return;
        expect(result.diagnostics?.kind).toBe('semantic-proof');
        if (result.diagnostics?.kind !== 'semantic-proof') return;
        const proof = result.diagnostics.proof;
        const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
        expect(root.kind).toBe('section-area-sq');
        if (root.kind !== 'section-area-sq') return;
        expect(radEq(root.value, reference.expected.squared)).toBe(true);
        expect(result.solution.steps.length).toBeLessThanOrEqual(source.ceiling);
        const assigned = Object.values(result.diagnostics.blocks).flat();
        expect(assigned).toHaveLength(proof.applications.length);
        expect(new Set(assigned)).toEqual(new Set(proof.applications.map((app) => app.id)));
        expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\vec|\\times|\\begin\{vmatrix\}/);
        const known = new Set(input.allPoints!.map((point) => plainName(point.name)));
        const definitions: string[] = [];
        for (const step of result.solution.steps) {
          for (const label of step.definedPoints ?? (step.defines ? [step.defines] : [])) {
            definitions.push(plainName(label));
            known.add(plainName(label));
          }
          expect(step.note?.trim()).toBeTruthy();
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          for (const line of step.lines) {
            expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
            const holder = new Window().document.createElement('div');
            holder.innerHTML = renderToString(line, { output: 'mathml', throwOnError: true });
            expect(holder.querySelector('mfrac mfrac')).toBeNull();
          }
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
          for (const cue of step.cues) if (cue.kind === 'point' && cue.label) expect(known.has(plainName(cue.label)), cue.label).toBe(true);
        }
        expect(new Set(definitions).size).toBe(definitions.length);
        const construction = traceConstruction(input);
        if (construction.ok)
          for (const [i, at] of construction.polygon.entries()) {
            expect(
              result.solution.steps
                .flatMap((step) => step.cues)
                .some((cue) => cue.kind === 'point' && vEq(cue.at, at) && cue.label === construction.labels[i].display),
            ).toBe(true);
          }
        expect(result.solution.route?.kind).toBe('traces');
        if (result.solution.routes) {
          expect(result.solution.route).toEqual(result.solution.routes[0].code);
          const repeated = solve('section', { ...input, route: result.solution.route });
          if (!repeated.ok) throw Error(repeated.error);
          expect(routeKey(repeated.solution.route!)).toBe(routeKey(result.solution.route!));
          expect(repeated.solution.answerTex).toBe(result.solution.answerTex);
          expect(repeated.diagnostics?.kind).toBe('semantic-proof');
        }
      }
    },
    120_000,
  );
});

describe('symbolic public trace section finish', () => {
  it.each([
    ['supplement1-parallelogram-pyramid-abk', 5],
    ['supplement1-tetrahedron-mnk', 9],
  ] as const)(
    '%s normalizes and restores area once while retaining authored names',
    (id, ceiling) => {
      const loaded = loadLibraryTask(LIBRARY.find((t) => t.id === id)!);
      if (!loaded.ok) throw Error(loaded.error);
      const scene = structuredClone(loaded.loaded.scene),
        given = scene.points.find((p) => p.name === 'K');
      if (!given) throw Error('Expected authored division point');
      given.name = 'TeacherK';
      const source = {
        ...assembleSolveInput({ scene, taskKind: 'section', slots: loaded.loaded.slots, scale: SYMBOL_SCALE }),
        method: 'traces' as const,
        scale: SYMBOL_SCALE,
      };
      const finish = vi.spyOn(dimensions, 'applyMeasureScale');
      const outcome = solve('section', source);
      if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof')
        throw Error(outcome.ok ? 'Expected checked semantic trace finish' : outcome.error);
      expect(finish).toHaveBeenCalledTimes(1);
      expect(outcome.solution.answerTex).toContain('a^{2}');
      expect(outcome.solution.question).toContain('TeacherK');
      const normalization = outcome.solution.steps.filter((s) => s.id === 'scale-normalization'),
        restore = outcome.solution.steps.filter((s) => s.id === 'scale-restore');
      expect(normalization).toHaveLength(1);
      expect(restore).toHaveLength(1);
      const blocks = outcome.diagnostics.blocks,
        core = outcome.solution.steps.filter((s) => blocks[s.id]);
      expect(core.length).toBeLessThanOrEqual(ceiling);
      expect(outcome.solution.steps).toHaveLength(core.length + 2);
      expect(blocks).not.toHaveProperty('scale-normalization');
      expect(blocks).not.toHaveProperty('scale-restore');
      expect(Object.values(blocks).flat()).toHaveLength(outcome.diagnostics.proof.applications.length);
      const defined = new Set(core.flatMap((s) => s.definedPoints ?? (s.defines ? [s.defines] : [])).map(plainName));
      expect(defined.size).toBeGreaterThan(0);
      expect(defined.has('TeacherK')).toBe(false);
      expect(normalization[0].cues.length).toBeGreaterThan(0);
      for (const cue of normalization[0].cues) {
        expect(['point', 'body']).toContain(cue.kind);
        if (cue.kind === 'point' && cue.label) expect(defined.has(plainName(cue.label))).toBe(false);
      }
      expect(core.flatMap((s) => s.cues).some((c) => c.kind === 'point' && c.label === 'TeacherK')).toBe(true);
      expect(restore[0].cues).toEqual(outcome.solution.cues);
      expect(outcome.solution.steps.every((s) => s.cues.length > 0)).toBe(true);
    },
    120_000,
  );
});
