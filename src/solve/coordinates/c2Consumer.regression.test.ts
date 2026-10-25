import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crossSection } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { plainName } from '../../math/format';
import { planeOfSlot } from '../givenPlane';
import { sectionLabels } from '../helpers';
import { sectionInNamedOrder } from '../planeNames';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { NOTE_BUDGET } from '../types';
import { serializeCoordinateProofDiagnostics } from '../bench/coordinateProofDiagnostics';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { COORDINATE_C2_FIXTURES } from '../bench/references.coordinate-c2-fixtures';
import { COORDINATE_C2_REFERENCES } from '../bench/references.coordinate-c2';
import { COORDINATE_C2_PRESENTATION_REFERENCES } from '../bench/references.coordinate-c2-acceptance';
import { coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { solve } from '../solvers';
import { SYMBOL_SCALE } from '../../math/dimension';
import { solveCoordinateSection } from './sections';
import { replayCoordinate } from './replay';
import { CoordinateBudget } from './budget';
import { coordinatePhysicalRows } from './templates';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const publicOutputs: { id: string; locale: string; solution: unknown; evidence: unknown; acceptance: unknown }[] = [];
afterAll(() => {
  const directory = process.env.COORDINATE_ALIAS_ACCEPTANCE_DIR;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  for (const locale of ['ru', 'en'])
    writeFileSync(
      join(directory, `full39-${locale}.json`),
      JSON.stringify(
        publicOutputs.filter((output) => output.locale === locale),
        (_key, value) => (typeof value === 'bigint' ? String(value) : value),
        2,
      ),
    );
});
afterEach(() => setAppLocale('ru'));
describe('C2 checked public section consumer', () => {
  it.each(COORDINATE_C2_FIXTURES)('$id retains the independent area, ledger, and bounded final output', (f) => {
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const out = solveCoordinateSection(coordinateFixtureInput(f), undefined, true);
      expect(
        out.status,
        JSON.stringify(out, (_k, v) => (typeof v === 'bigint' ? String(v) : v)),
      ).toBe('proved');
      if (out.status !== 'proved') return;
      const publicOutcome = solve('section', { ...coordinateFixtureInput(f), method: 'coordinate' });
      expect(publicOutcome.ok).toBe(true);
      if (!publicOutcome.ok || publicOutcome.diagnostics?.kind !== 'coordinate-proof') throw Error('Missing public C2 proof');
      const input = coordinateFixtureInput(f),
        given = planeOfSlot(input, 'plane');
      if (typeof given === 'string') throw Error(given);
      const exact = crossSection(input.faces!, given.plane);
      if (!exact.ok || exact.section.kind !== 'polygon') throw Error('Expected source polygon');
      const polygon = sectionInNamedOrder(exact.section.polygon, input.planeNames),
        labels = sectionLabels(polygon, input.allPoints);
      const defined = publicOutcome.solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
      const authored = new Set(input.allPoints!.map((point) => plainName(point.name)));
      expect(defined.every((name) => !authored.has(plainName(name)))).toBe(true);
      for (const [i, at] of polygon.entries()) {
        const shown = publicOutcome.solution.steps
          .flatMap((step) => step.cues)
          .flatMap((cue) => (cue.kind === 'point' && cue.label && vEq(at, cue.at) ? [cue.label] : []));
        expect(shown).toContain(labels[i].display);
        const coincidentNames = new Set(input.allPoints!.filter((point) => vEq(at, point.position)).map((point) => plainName(point.name)));
        expect(shown.every((name) => plainName(name) === plainName(labels[i].display) || coincidentNames.has(plainName(name)))).toBe(true);
      }
      const yardstick = COORDINATE_C2_PRESENTATION_REFERENCES.find((r) => r.fixture === f.id);
      if (!yardstick) throw Error(`Missing independent full-output reference: ${f.id}`);
      // Reconstruct and verify the actual public winner without sharing its source objects,
      // producer session or request accounting. Serialized structural checks stay separate.
      const fresh = replayCoordinate(
        structuredClone(publicOutcome.diagnostics.proof.source),
        structuredClone(publicOutcome.diagnostics.proof.candidate),
        { budget: new CoordinateBudget() },
      );
      expect(fresh.status).toBe('ok');
      if (fresh.status !== 'ok') throw Error(`Fresh public replay failed: ${f.id}/${locale}`);
      expect(fresh.proof.value).toEqual(publicOutcome.diagnostics.proof.value);
      publicOutputs.push({
        id: f.id,
        locale,
        acceptance: {
          source: yardstick.source,
          referenceSteps: yardstick.teacherSteps.length,
          maxSteps: yardstick.maxSteps,
          finalSteps: publicOutcome.solution.steps.length,
          freshReplay: fresh.status,
          review: yardstick.review,
        },
        solution: publicOutcome.solution,
        evidence: serializeCoordinateProofDiagnostics(
          publicOutcome.diagnostics,
          publicOutcome.solution.steps,
          'coordinate',
          publicOutcome.solution,
        ),
      });
      const numbered: number[] = [];
      for (const step of publicOutcome.solution.steps)
        for (const match of [step.title, ...step.lines, step.note ?? ''].join('\n').matchAll(/P_\{(\d+)\}|P([₁-₉])/g)) {
          const index = match[1] ? Number(match[1]) : '₀₁₂₃₄₅₆₇₈₉'.indexOf(match[2]);
          if (!numbered.includes(index)) numbered.push(index);
        }
      expect(numbered).toEqual([...numbered].sort((a, b) => a - b));
      expect(publicOutcome.diagnostics.proof.value).toEqual(out.proof.value);
      expect(publicOutcome.solution.steps.length).toBe(out.solution.steps.length);
      expect(
        serializeCoordinateProofDiagnostics(publicOutcome.diagnostics, publicOutcome.solution.steps, 'coordinate', publicOutcome.solution)
          .structuralIssues,
      ).toEqual([]);
      const reference = COORDINATE_C2_REFERENCES.find((r) => r.fixture === f.id)!;
      expect(out.proof.value.squared).toEqual(reference.expected.squared);
      expect(out.proof.cost).toBe(Math.min(...reference.costs.map((c) => c.total)));
      expect(out.proof.applications.filter((a) => a.output.kind === 'edge')).toHaveLength(reference.ledger.length);
      const costReference = reference.costs.find((c) => c.total === out.proof.cost)!;
      const vectorArea = out.proof.candidate.recipe === 'polygon-vector-area';
      const operations = vectorArea
        ? [
            ...costReference.operations.filter(
              (operation) => !['area.fan-cross', 'vector.sum', 'area.from-cross'].includes(operation.operation),
            ),
            { operation: 'area.edge-cross', count: reference.boundary.length, unitCost: 3 },
            { operation: 'vector.sum', count: reference.boundary.length - 1, unitCost: 1 },
            { operation: 'area.from-cross', count: 1, unitCost: 2 },
          ]
        : costReference.operations;
      expect(operations.reduce((total, operation) => total + operation.count * operation.unitCost, 2 * costReference.newCorners)).toBe(
        out.proof.cost,
      );
      for (const operation of operations)
        expect(out.proof.applications.filter((a) => a.binding.kind === operation.operation)).toHaveLength(operation.count);

      for (const step of out.solution.steps) {
        expect(coordinatePhysicalRows(step.lines)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.note!.length).toBeGreaterThan(0);
        expect(step.cues.length).toBeGreaterThan(0);
        for (const line of step.lines) {
          expect(line).not.toMatch(/(?<!\\)\b(?:quad|ni|perp|parallel|dfrac|mathbf)\b/);
          expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
        }
        if (locale === 'en') expect(step.note + step.title).not.toMatch(/[А-Яа-яЁё]/);
      }
      expect(new Set(out.solution.steps.map((s) => s.title)).size).toBe(out.solution.steps.length);
      expect(serializeCoordinateProofDiagnostics(out.diagnostics, out.solution.steps, 'coordinate', out.solution).structuralIssues).toEqual(
        [],
      );
      expect(publicOutcome.solution.steps.length, `${f.id}/${locale}: ${yardstick.source}`).toBeLessThanOrEqual(yardstick.maxSteps);
    }
  });
});

it.each(COORDINATE_C2_FIXTURES.filter((f) => ['prism', 'pyramid'].includes(f.template.id)).filter((f) => f.id.includes('-6-')))(
  '$id retains a non-monomial regular frame through scalar phases',
  (original) => {
    const fixture = { ...original, template: { ...original.template, params: { ...original.template.params, a: '1+sqrt(2)', h: '3' } } };
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const out = solveCoordinateSection(coordinateFixtureInput(fixture), undefined, true);
      expect(out.status, out.status === 'render-error' ? out.error : out.status).toBe('proved');
      if (out.status !== 'proved') return;
      expect(
        out.solution.steps.some(
          (step) =>
            step.note?.includes('ℓ') &&
            (locale === 'en' ? step.note.includes('given base side') : step.note.includes('заданная сторона основания')),
        ),
      ).toBe(true);
      const frame = out.proof.applications.find((a) => a.binding.kind === 'regular.frame')!.output;
      expect(frame.kind).toBe('frame');
      if (frame.kind !== 'frame') throw Error('Missing regular frame');
      expect(frame.origin).toBe(original.template.params.origin === 'center' ? null : out.proof.source.vertices[0]);
      expect(frame.ends).toBeNull();
      expect(out.presentation.nodes.some((n) => n.payload.kind === 'operation' && n.payload.phase !== 'whole')).toBe(true);
      const areaFormula = out.solution.steps.flatMap((s) => s.lines).filter((l) => l.startsWith('S=') && l.includes('\\left\\|'));
      expect(areaFormula.length).toBeGreaterThan(0);
      for (const line of areaFormula) expect(line.includes('\\dfrac12')).toBe(out.proof.candidate.recipe !== 'box-parallelogram');

      for (const step of out.solution.steps) {
        expect(coordinatePhysicalRows(step.lines)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        for (const line of step.lines) {
          expect(line).not.toMatch(/(?<!\\)\b(?:quad|ni|perp|parallel|dfrac|mathbf)\b/);
          expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
        }
      }
      expect(serializeCoordinateProofDiagnostics(out.diagnostics, out.solution.steps, 'coordinate', out.solution).structuralIssues).toEqual(
        [],
      );
    }
  },
);

it('preserves the shared positive scale in public regular coordinate notation', () => {
  const fixture = COORDINATE_C2_FIXTURES.find((f) => f.id === 'c2-pyramid4-6-4-center')!;
  for (const locale of localesFor(localeTurn++)) {
    setAppLocale(locale);
    const out = solve('section', { ...coordinateFixtureInput(fixture), method: 'coordinate', scale: SYMBOL_SCALE });
    expect(out.ok).toBe(true);
    if (!out.ok) throw Error(out.error);
    expect(out.solution.steps.filter((s) => s.id === 'scale-normalization')).toHaveLength(1);
    expect(out.solution.steps.filter((s) => s.id === 'scale-restore')).toHaveLength(1);
    const lines = out.solution.steps.filter((s) => !s.id.startsWith('scale-')).flatMap((s) => s.lines);
    expect(lines.some((l) => l.includes('\\ell=6'))).toBe(true);
    expect(lines.join(' ')).not.toMatch(/(?:^|[\s,])a=/);
    expect(out.solution.answerTex).toContain('a^{2}');
  }
});
