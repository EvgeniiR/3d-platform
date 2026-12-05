import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { stableKey, immutable } from '../claim/identity';
import { NOTE_BUDGET } from '../types';
import { faceView } from '../stepViews';
import { v3int } from '../../math/vec3';
import { traceTeachingSamples } from './traceFixtures.testSupport';
import { fixture, input, triples } from '../traces.testSupport';
import { traceConstruction } from '../traces';
import { crossSection, planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import * as drawings from './traceDrawings';
import * as relations from './traceRelations';

const hash = (value: unknown) => createHash('sha256').update(stableKey(value)).digest('hex');
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});
// Complete construction routes, provenance, views, cue order, definitions,
// target-plane traces and downstream planar-ratio arguments share one digest per locale.
// Refrozen when equal-cost walks began to prefer the one that leaves fewer corners underived: two of the 80 samples
// changed (supplement1-parallelepiped-a1d1-midpoint and supplement1-box-construct-section-hexagon, first route).
// Refrozen after the proofreading of the product text: of the 80 samples only the `note`, `error` and `title` strings differ.
// Refrozen for supporting-line notation at exterior intersections and concise side descriptions.
// Refrozen for explicit face and trace witnesses and supporting-line intersections.
const BEFORE = {
  ru: '838a666bc88d6193c85be2119cccdcc0298b4785646a1303c6010945ad2f1d6b',
  en: '433168cfee143f393dcbea003f52852cb8da86cc2100b6fdfd8dd12521694aa7',
};
describe('trace teaching events preserve the construction contract', () => {
  it.each(['ru', 'en'] as const)('keeps complete %s source arguments byte-identical', (locale) => {
    setAppLocale(locale);
    const entries = traceTeachingSamples();
    const digests = Object.fromEntries(entries.map((sample) => [`${locale}/${sample.id}`, hash(sample.output)]));
    const digest = createHash('sha256').update(JSON.stringify(digests)).digest('hex');
    expect(digest).toBe(BEFORE[locale]);
    for (const sample of entries)
      for (const step of sample.steps) {
        expect(step.note!.length, sample.id).toBeGreaterThan(0);
        expect(step.note!.length, sample.id).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.cues.length, sample.id).toBeGreaterThan(0);
      }
  });
  it.each(['ru', 'en'] as const)('renders selected %s teaching events without live construction state or mutation', (locale) => {
    setAppLocale(locale);
    const face = drawings.renderTraceFace,
      section = drawings.renderTraceSection,
      cross = drawings.renderTraceCrossing,
      premise = relations.renderTracePremise;
    const beforeFolds: unknown[] = [],
      beforeSectionFolds: unknown[] = [];
    const faces = vi.spyOn(drawings, 'renderTraceFace').mockImplementation((event) => {
        const step = face(event);
        beforeFolds.push(immutable(step));
        return step;
      }),
      sections = vi.spyOn(drawings, 'renderTraceSection').mockImplementation((event) => {
        const result = section(event);
        beforeSectionFolds.push(immutable(result));
        return result;
      }),
      crosses = vi.spyOn(drawings, 'renderTraceCrossing'),
      premises = vi.spyOn(relations, 'renderTracePremise');
    traceTeachingSamples();
    for (const [kind, params] of [
      ['cube', { a: '4' }],
      ['box', { a: '3', b: '4', c: '6' }],
    ] as [string, Record<string, string>][]) {
      const source = fixture(kind, params);
      for (const plane of triples(source, 80)) {
        const given = planeFromPoints(plane[0].position, plane[1].position, plane[2].position);
        if (!given) continue;
        const result = traceConstruction(input(source, plane));
        if (!result.ok) continue;
        const exact = crossSection(source.faces, given);
        expect(exact.ok && exact.section.kind === 'polygon').toBe(true);
        if (!exact.ok || exact.section.kind !== 'polygon') throw Error('A trace needs an exact polygon');
        expect(result.polygon.length).toBe(exact.section.polygon.length);
        expect(result.polygon.every((p) => exact.section.kind === 'polygon' && exact.section.polygon.some((q) => vEq(p, q)))).toBe(true);
      }
    }

    expect(new Set(faces.mock.calls.map(([event]) => event.reason.kind))).toEqual(
      new Set(['shared-edge', 'join', 'premise', 'parallel-line', 'parallel-faces']),
    );
    expect(new Set(sections.mock.calls.map(([event]) => event.reason.kind))).toEqual(new Set(['join', 'parallel']));
    for (const [index, [event]] of faces.mock.calls.entries()) {
      const frozen = immutable(event),
        before = stableKey(frozen);
      expect(face(frozen)).toEqual(beforeFolds[index]);
      expect(stableKey(frozen)).toBe(before);
    }
    for (const [index, [event]] of sections.mock.calls.entries()) expect(section(immutable(event))).toEqual(beforeSectionFolds[index]);
    for (const [index, [event]] of crosses.mock.calls.entries()) expect(cross(immutable(event))).toEqual(crosses.mock.results[index].value);
    for (const [index, [event]] of premises.mock.calls.entries())
      expect(premise(immutable(event))).toEqual(premises.mock.results[index].value);
  });
  it.each(['ru', 'en'] as const)('renders standalone %s crossings from selected carriers', (locale) => {
    setAppLocale(locale);
    const source = fixture('cube', { a: '4' });
    const at = (name: string) => source.points.find((p) => p.name === name)!.position;
    const label = (name: string) => ({ tex: name, display: name });
    // On the base face, AC crosses the edge BC at C, which also belongs to BCC₁B₁.
    const common = {
      id: 'crossing',
      trace: label('AC'),
      source: { name: label('ABCD'), section: false },
      edge: { point: label('C'), edge: label('BC'), diagonal: false, beyond: null },
      point: label('C'),
      contextCues: [],
      contentCues: [{ kind: 'segment' as const, from: at('A'), to: at('C'), color: 'a' as const }],
      view: faceView(v3int(0, 0, 1), 'ABCD', at('A')),
      defines: 'C',
    };
    const events: drawings.TraceCrossingEvent[] = [
      { ...common, kind: 'through-vertex' },
      {
        ...common,
        kind: 'continue-edge',
        trace: label('BD'),
        edge: { point: label('O'), edge: label('AC'), diagonal: true, beyond: null },
        point: label('O'),
        other: { name: label('ACC_1A_1'), section: true },
        inside: true,
        nearer: label('A'),
        defines: 'O',
        contentCues: [{ kind: 'segment', from: at('B'), to: at('D'), color: 'a' }],
      },
    ];
    for (const event of events) {
      const frozen = immutable(event),
        before = stableKey(frozen);
      const step = drawings.renderTraceCrossing(frozen);
      const carrier =
        event.kind === 'continue-edge' && !event.inside ? `\\overleftrightarrow{${event.edge.edge.tex}}` : event.edge.edge.tex;
      const trace = event.kind === 'continue-edge' && !event.inside ? `\\overleftrightarrow{${event.trace.tex}}` : event.trace.tex;
      expect(step.lines[0]).toBe(`${trace}\\cap ${carrier}=${event.point.tex}`);
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      expect(step.cues).toEqual(event.contentCues);
      expect(step.defines).toBe(event.point.display);
      expect(stableKey(frozen)).toBe(before);
    }
  });
  it('fits folded edge crossings before the board is changed', () => {
    const event = {
      kind: 'fold-crossing' as const,
      trace: { tex: 'MN', display: 'MN' },
      edge: { tex: 'AB', display: 'AB' },
      point: { tex: 'X', display: 'X' },
      inside: false,
    };
    expect(drawings.foldTraceText(event, 'x'.repeat(NOTE_BUDGET))).toBeNull();
    const accepted = drawings.foldTraceText(immutable(event), 'Known trace.');
    expect(accepted?.line).toBe('\\overleftrightarrow{MN}\\cap \\overleftrightarrow{AB}=X');
    expect(accepted!.note.length).toBeLessThanOrEqual(NOTE_BUDGET);
  });
});
