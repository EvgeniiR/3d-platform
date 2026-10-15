/**
 * Where the line of a segment meets a plane, and which of the two questions may be asked
 * about it. The verdict lives in the configuration — which vertices and constructed points
 * the plane and the two ends pass through — so it is checked over a spread of the whole
 * space of planes (three points, and every plane given by parallelism) and ordered pairs of
 * ends, against plain float algebra written here, without the solver's exact arithmetic.
 */
import { describe, expect, it } from 'vitest';
import type { Plane } from '../geometry/section';
import { displayName } from '../math/format';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vIsZero, vSub, type V3 } from '../math/vec3';
import { NOTE_BUDGET, getTaskSpec, type GivenPlane, type Pt } from './types';
import { segmentMeetsPlane, segmentPlaneRefusal, whereIs, type SegmentPlaneKind } from './segmentPlane';
import { solve } from './solvers';
import { at, dot, len, planesOf, spread, sub, world, type Vec, type World } from './worlds.testSupport';
import { boundFor, budgetFor } from '../test/tier';

const FIGURES = (): World[] => [
  world('cube', { a: '6' }, [
    { name: 'M', a: 'A', b: 'B' },
    { name: 'N', a: 'C', b: 'C1' },
    { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' },
  ]),
  world('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [
    { name: 'M', a: 'S', b: 'C' },
    { name: 'T', a: 'A', b: 'S', m: '1', n: '2' },
  ]),
  world('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }, [
    { name: 'M', a: 'A', b: 'C' },
    { name: 'T', a: 'C', b: 'C1', m: '1', n: '2' },
  ]),
  world('tetrahedron', { a: '6' }, [
    { name: 'M', a: 'A', b: 'B' },
    { name: 'T', a: 'C', b: 'D', m: '1', n: '2' },
  ]),
];

/** The fast tier takes a quarter of the ends of every plane. */
const DIVISOR = 4;
const KINDS: SegmentPlaneKind[] = ['segment-plane-ratio', 'segment-plane-length'];

interface Configuration {
  label: string;
  given: GivenPlane;
  slots: Record<string, Pt[]>;
  planes?: Record<string, GivenPlane>;
}

function configurations(w: World): Configuration[] {
  const out: Configuration[] = [];
  for (const { label, given } of planesOf(w)) {
    const ends = w.points.flatMap((from) => w.points.map((to) => [from, to] as const));
    for (const [from, to] of spread(ends, budgetFor(40, DIVISOR))) {
      out.push({
        label: `${label} ${from.name}→${to.name}`,
        given,
        slots: { plane: given.through, from: [from], to: [to] },
        planes: { plane: given },
      });
    }
  }
  return out;
}

type Truth = { cause: 'degenerate' | 'parallel' | 'contained' } | { cause: 'meets'; t: number };

function coordinates(v: V3): Vec {
  return at({ id: '', name: '', position: v });
}

/** The float verdict from the coordinates alone. */
function truthOf(from: Vec, to: Vec, plane: Plane): Truth {
  const u = sub(to, from);
  if (len(u) < 1e-9) return { cause: 'degenerate' };
  const n = coordinates(plane.normal);
  const p0 = coordinates(plane.point);
  const slope = dot(n, u);
  const off = dot(n, sub(p0, from));
  if (Math.abs(slope) < 1e-9 * len(n) * len(u)) return { cause: Math.abs(off) < 1e-9 * len(n) ? 'contained' : 'parallel' };
  return { cause: 'meets', t: off / slope };
}

const EPS = 1e-9;

/** What the table of refusals says for this truth, as a fragment of the sentence, or null for «answer». */
function expectedRefusal(kind: SegmentPlaneKind, truth: Truth): string | null {
  const ratio = kind === 'segment-plane-ratio';
  switch (truth.cause) {
    case 'degenerate':
      return 'совпадают';
    case 'parallel':
      return 'параллельна плоскости';
    case 'contained':
      return ratio ? 'лежит в плоскости' : 'точка пересечения не одна';
    case 'meets':
      if (!ratio) return null;
      if (Math.abs(truth.t) < EPS || Math.abs(truth.t - 1) < EPS) return 'проходит через конец отрезка';
      return truth.t < 0 || truth.t > 1 ? 'вне отрезка' : null;
  }
}

describe('where a segment meets a plane, over a spread of planes and ends', () => {
  const failures: string[] = [];
  const seen = { degenerate: 0, parallel: 0, contained: 0, inside: 0, from: 0, to: 0, before: 0, beyond: 0 };
  let answered = 0;

  for (const w of FIGURES()) {
    for (const c of configurations(w)) {
      const [from] = c.slots.from;
      const [to] = c.slots.to;
      const truth = truthOf(at(from), at(to), c.given.plane);
      const meeting = segmentMeetsPlane(from.position, to.position, c.given.plane);
      if (truth.cause !== 'meets') {
        seen[truth.cause] += 1;
        if (meeting.ok || meeting.cause !== truth.cause)
          failures.push(`${c.label}: ${truth.cause} but ${JSON.stringify(meeting.ok ? 'meets' : meeting.cause)}`);
      } else {
        if (!meeting.ok) {
          failures.push(`${c.label}: meets but ${meeting.cause}`);
          continue;
        }
        // The parameter, the position class, and exactness of the point on the plane and on the line.
        if (Math.abs(coordinates(meeting.point)[0] - (at(from)[0] + truth.t * (at(to)[0] - at(from)[0]))) > 1e-7)
          failures.push(`${c.label}: t off`);
        if (!radIsZero(vDot(c.given.plane.normal, vSub(meeting.point, c.given.plane.point)))) failures.push(`${c.label}: K off the plane`);
        if (!vIsZero(vCross(vSub(meeting.point, from.position), vSub(to.position, from.position))))
          failures.push(`${c.label}: K off the line`);
        const where =
          Math.abs(truth.t) < EPS
            ? 'from'
            : Math.abs(truth.t - 1) < EPS
              ? 'to'
              : truth.t < 0
                ? 'before'
                : truth.t > 1
                  ? 'beyond'
                  : 'inside';
        if (meeting.where !== where || whereIs(meeting.t) !== where) failures.push(`${c.label}: where ${meeting.where}, truth ${where}`);
        seen[where] += 1;
      }

      for (const kind of KINDS) {
        const names = { from: displayName(from.name), to: displayName(to.name), plane: c.given.name.display };
        const refusal = segmentPlaneRefusal(kind, meeting, names);
        const fragment = expectedRefusal(kind, truth);
        if ((refusal === null) !== (fragment === null)) {
          failures.push(`${c.label} ${kind}: refusal ${refusal ?? 'none'}, table says ${fragment ?? 'answer'}`);
          continue;
        }
        if (refusal !== null && !refusal.includes(fragment!)) failures.push(`${c.label} ${kind}: «${refusal}» lacks «${fragment}»`);
        // The same decision at the front door of `solve`, for every method.
        const outcome = solve(kind, { ...w.input, slots: c.slots, planes: c.planes });
        if (refusal !== null) {
          if (outcome.ok || outcome.error !== refusal) failures.push(`${c.label} ${kind}: solve said ${outcome.ok ? 'ok' : outcome.error}`);
          continue;
        }
        if (!outcome.ok) {
          failures.push(`${c.label} ${kind}: refused «${outcome.error}»`);
          continue;
        }
        answered += 1;
        const { solution } = outcome;
        if (solution.steps.some((step) => step.cues.length === 0)) failures.push(`${c.label} ${kind}: an empty step`);
        if (solution.steps.some((step) => (step.note ?? '').length > NOTE_BUDGET)) failures.push(`${c.label} ${kind}: a long note`);
        if (solution.warnings.length > 0) failures.push(`${c.label} ${kind}: a warning`);
        if (/[а-яё]/i.test(solution.answerTex) || solution.steps.some((step) => step.lines.some((line) => /[а-яё]/i.test(line))))
          failures.push(`${c.label} ${kind}: Cyrillic in a formula`);
      }
    }
  }

  it('agrees with plain float algebra on where, and puts the point on the plane and on the line', () => {
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it('refuses exactly what the table says and answers everything else', () => {
    // The grid reaches 25 303 answers today.
    expect(answered).toBeGreaterThan(boundFor(16000, DIVISOR));
  });

  it('meets every kind of position, often', () => {
    // Floors a third below what the grid reaches today (4402 / 4197 / 3165 / 3143 / 6533 / 6352 / 3173 / 2959).
    for (const [kind, floor] of Object.entries({
      degenerate: 2900,
      parallel: 2800,
      contained: 2100,
      inside: 2000,
      from: 4300,
      to: 4200,
      before: 2100,
      beyond: 1900,
    })) {
      expect(seen[kind as keyof typeof seen], kind).toBeGreaterThan(boundFor(floor, DIVISOR));
    }
  });
});

describe('the refusal sentences', () => {
  const names = { from: 'A', to: 'B₁', plane: 'ABC' };
  const meets = (where: 'inside' | 'from' | 'to' | 'before' | 'beyond') => ({
    ok: true as const,
    t: undefined as never,
    point: undefined as never,
    where,
  });

  it('names the length question when the ratio has no answer', () => {
    const beyond = segmentPlaneRefusal('segment-plane-ratio', meets('beyond'), names);
    expect(beyond).toBe(
      'Плоскость ABC пересекает прямую AB₁ вне отрезка — на продолжении за точкой B₁: отрезок она не делит. ' +
        `Расстояние до этой точки находит задача «${getTaskSpec('segment-plane-length').title}».`,
    );
    expect(segmentPlaneRefusal('segment-plane-ratio', meets('before'), names)).toContain('за точкой A:');
    expect(segmentPlaneRefusal('segment-plane-length', meets('beyond'), names)).toBeNull();
  });

  it('refuses an end for the ratio and answers it for the length', () => {
    expect(segmentPlaneRefusal('segment-plane-ratio', meets('from'), names)).toBe(
      'Плоскость ABC проходит через конец отрезка A: отрезок она не делит.',
    );
    expect(segmentPlaneRefusal('segment-plane-ratio', meets('to'), names)).toBe(
      'Плоскость ABC проходит через конец отрезка B₁: отрезок она не делит.',
    );
    expect(segmentPlaneRefusal('segment-plane-length', meets('from'), names)).toBeNull();
  });

  it('says why there is no single point', () => {
    const parallel = { ok: false as const, cause: 'parallel' as const };
    expect(segmentPlaneRefusal('segment-plane-ratio', parallel, names)).toBe(
      'Прямая AB₁ параллельна плоскости ABC: общих точек у них нет.',
    );
    const contained = { ok: false as const, cause: 'contained' as const };
    expect(segmentPlaneRefusal('segment-plane-ratio', contained, names)).toBe('Отрезок AB₁ лежит в плоскости ABC: плоскость его не делит.');
    expect(segmentPlaneRefusal('segment-plane-length', contained, names)).toBe(
      'Прямая AB₁ лежит в плоскости ABC: точка пересечения не одна.',
    );
    expect(segmentPlaneRefusal('segment-plane-length', { ok: false, cause: 'degenerate' }, names)).toBe(
      'Начало и конец отрезка совпадают.',
    );
    expect(segmentPlaneRefusal('segment-plane-length', { ok: false, cause: 'inexpressible' }, names)).toBe(
      'Точку пересечения прямой AB₁ с плоскостью ABC не удаётся записать точно.',
    );
  });
});
