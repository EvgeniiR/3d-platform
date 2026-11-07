import { length, sub, type Vec } from '../../geometry/vec';
import { tr } from '../../i18n/messages';
import type { AppLocale } from '../../i18n/locale';
import { angleAt, measured, mix, shadow } from './geo';

/** A polyline cut to a fraction of its length: strokes are drawn on, never faded in. */
export function drawn(points: readonly Vec[], fraction: number): readonly Vec[] {
  if (fraction >= 1) return points;
  const lengths = points.slice(1).map((point, i) => length(sub(point, points[i])));
  let left = lengths.reduce((sum, l) => sum + l, 0) * fraction;
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    if (left < lengths[i - 1]) {
      out.push(mix(points[i - 1], points[i], left / lengths[i - 1]));
      break;
    }
    out.push(points[i]);
    left -= lengths[i - 1];
  }
  return out;
}

/** What a mark is about: the objects of the scene that its numbers are read from. */
export interface MarkedAngle {
  readonly v: Vec;
  readonly a: Vec;
  readonly b: Vec;
}
export interface MarkedSegment {
  readonly a: Vec;
  readonly b: Vec;
}
export interface Marked {
  readonly ang?: MarkedAngle;
  readonly len?: MarkedSegment;
  readonly mid?: MarkedSegment;
}

export interface Readings {
  trueAngle?: number | null;
  shadowAngle?: number | null;
  edge?: number;
  shade?: number;
  halves?: readonly [number, number];
  shadeHalves?: readonly [number, number];
}

/** The numbers of a frame: the whole of what the marks print, computed here and nowhere else. `unit` is the length printed as 1. */
export function readings(marked: Marked, u: number, v: number, unit: number): Readings {
  const onSheet = (p: Vec) => shadow(p, u, v);
  const out: Readings = {};
  if (marked.ang) {
    const { v: o, a, b } = marked.ang;
    out.trueAngle = angleAt(o, a, b);
    out.shadowAngle = angleAt(onSheet(o), onSheet(a), onSheet(b));
  }
  if (marked.len) {
    const { a, b } = marked.len;
    out.edge = length(sub(a, b)) / unit;
    out.shade = length(sub(onSheet(a), onSheet(b))) / unit;
  }
  if (marked.mid) {
    const { a, b } = marked.mid;
    const m = mix(a, b, 0.5);
    out.halves = [length(sub(a, m)) / unit, length(sub(m, b)) / unit];
    out.shadeHalves = [length(sub(onSheet(a), onSheet(m))) / unit, length(sub(onSheet(m), onSheet(b))) / unit];
  }
  return out;
}

export interface Printed {
  trueAngle?: string;
  shadowAngle?: string;
  edge?: string;
  shade?: string;
  edgeTag?: string;
  shadeTag?: string;
  half?: string;
  shadeHalf?: string;
}

const POINT_LIMIT = 1e-6;

/** What the page prints for a frame, as text, for the marks and for the table alike. */
export function printed(r: Readings, locale: AppLocale): Printed {
  const out: Printed = {};
  const degrees = (x: number | null) => {
    if (x === null) return tr('угла нет', [], locale);
    const m = measured(x, 0, locale);
    return `${m.prefix}${m.text}°`;
  };
  const number = (x: number) => {
    const m = measured(x, 1, locale);
    return `${m.prefix}${m.text}`;
  };
  if (r.trueAngle !== undefined && r.shadowAngle !== undefined) {
    out.trueAngle = degrees(r.trueAngle);
    out.shadowAngle = degrees(r.shadowAngle);
  }
  if (r.edge !== undefined && r.shade !== undefined) {
    const point = r.shade < POINT_LIMIT;
    out.edge = number(r.edge);
    out.shade = point ? tr('точка', [], locale) : number(r.shade);
    out.edgeTag = tr('ребро {{0}}', [out.edge], locale);
    out.shadeTag = point ? out.shade : tr('тень {{0}}', [out.shade], locale);
  }
  if (r.halves && r.shadeHalves) {
    // One number, for each half to carry: «≈7,1 : 7,1» would put the sign of rounding on the one thing here that is exact.
    out.half = number(r.halves[0]);
    out.shadeHalf = r.shadeHalves[0] < POINT_LIMIT ? tr('точка', [], locale) : number(r.shadeHalves[0]);
  }
  return out;
}
