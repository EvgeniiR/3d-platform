import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radMul, radSquare } from '../../math/rad';
import { rootValue } from '../../math/format';
import { v3 } from '../../math/vec3';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { inspectPrintedProof } from '../claim/presentationFinalize';
import type { Claim, LineRef } from '../claim/types';
import type { SolutionStep } from '../types';
import { sectionScaleLength } from '../rules/sectionRatios';
import { consumedSlots } from './math';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { shortLengthTransfer } from './lengthTransfer';
import { createSectionRatiosTemplate, sectionRatiosProfile } from './sectionRatios';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));
function fixture(factor: string, source: string, reverse: 'none' | 'target' | 'source' | 'both' = 'none', wide = false) {
  const k = q(factor),
    length = q(source),
    z = q('0');
  const positions = { A: v3(z, z, z), B: v3(length, z, z), C: v3(z, q('1'), z), D: v3(radMul(k, length), q('1'), z) };
  const base = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries(positions).map(([id, position]) => [
        id,
        {
          origin: 'given' as const,
          name: wide ? `TeacherPoint${id}` : id,
          definition: { kind: 'fixed' as const, position },
        },
      ]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const first: LineRef = reverse === 'target' || reverse === 'both' ? ['D', 'C'] : ['C', 'D'];
  const second: LineRef = reverse === 'source' || reverse === 'both' ? ['B', 'A'] : ['A', 'B'];
  const inputs: Claim[] = [
    { kind: 'directed-scale', first: ['C', 'D'], second: ['A', 'B'], scale: k },
    { kind: 'length-sq', segment: ['A', 'B'], value: radSquare(length) },
  ];
  const f = fragmentFixture(base, inputs, { kind: 'section.scale-length', first, second }, sectionScaleLength);
  const names = Object.fromEntries(Object.entries(f.snapshot.points).map(([id, p]) => [id, p.name ?? id]));
  return {
    ...f,
    inputs,
    names,
    context: {
      ...f.context,
      naming: { ...f.context.naming, names, point: (id: string) => ({ id, name: names[id], position: f.proof.points[id] }) },
    },
  };
}

it.each([
  ['1/2', '6', 'none'],
  ['-1/2', '6', 'none'],
  ['-1/2', '6', 'target'],
  ['-1/2', '6', 'source'],
  ['-1/2', '6', 'both'],
  ['-123/127', '127', 'none'],
  ['1', '6', 'none'],
  ['-1', '6', 'none'],
  ['sqrt(2)', '3*sqrt(2)', 'none'],
  ['-2/3', '5/2', 'both'],
  ['2/3', 'sqrt(3)', 'target'],
] as const)('prints a checked positive length from factor %s and source %s with %s reversed', (factor, source, reverse) => {
  const f = fixture(factor, source, reverse),
    before = stableKey([f.snapshot, f.proof]);
  const short = shortLengthTransfer(f.snapshot, f.root, f.inputs);
  expect(short).not.toBeNull();
  if (factor === '-123/127') expect(short!.rows).toBe(3);
  const render = createSectionRatiosTemplate(f.snapshot, f.proof, f.math);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const fragment = render(f.root, f.context)!;
    expect(fragment.lines.join('\n')).not.toContain('k^2');
    expect(fragment.lines.join('\n')).not.toMatch(/^k=/m);
    expect(fragment.lines.at(-1)).toContain(`=${rootValue(f.root.outputs[0].kind === 'length-sq' ? f.root.outputs[0].value : q('0')).tex}`);
    expect(fragment.lines.length).toBeLessThanOrEqual(sectionRatiosProfile(f.root, consumedSlots(f.proof), f.snapshot, f.proof)!);
    expect(fragment.lines.length).toBeLessThanOrEqual(4);
    fragment.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
    if (locale === 'en') expect(fragment.title + fragment.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    const step: SolutionStep = {
      id: 'transfer',
      title: fragment.title,
      lines: [...fragment.lines],
      note: fragment.notes.join(' '),
      cues: fragment.segments.map(([a, b]) => ({ kind: 'segment', from: f.proof.points[a], to: f.proof.points[b], color: 'a' })),
    };
    expect(
      inspectPrintedProof(
        f.proof,
        { solution: { steps: [step] }, rendered: { names: f.names, diagnostics: { transfer: f.proof.applications.map((app) => app.id) } } },
        f.snapshot,
      ).gaps,
    ).toEqual([]);
  }
  expect(stableKey([f.snapshot, f.proof])).toBe(before);
});

it.each([
  ['sqrt(2)+1', '6', false],
  ['1/2', '1+sqrt(2)', false],
  ['1/123456789', '6', false],
  ['1/2', '6', true],
] as const)('keeps the full derivation for factor=%s source=%s wide=%s', (factor, source, wide) => {
  const f = fixture(factor, source, 'none', wide);
  expect(shortLengthTransfer(f.snapshot, f.root, f.inputs)).toBeNull();
  const fragment = createSectionRatiosTemplate(f.snapshot, f.proof, f.math)(f.root, f.context)!;
  expect(fragment.lines.join('\n')).toContain('k^2');
  expect(sectionRatiosProfile(f.root, consumedSlots(f.proof), f.snapshot, f.proof)).toBe(9);
  expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
});
