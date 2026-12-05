/** An octahedral boundary can be proved by two pyramids over a square. */
import { tr } from '../i18n/messages';
import { escapeName, radToTex, vecToTex, type CoordinateSymbols } from '../math/format';
import { RAD_ONE, radCmp, radEq, radIsZero, radSign } from '../math/rad';
import { vAdd, vCross, vDot, vEq, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import { affineCoefficients } from './affineCoordinates';
import { factorTex, type PolygonLabel } from './helpers';
import { segmentMeetsPlane } from './segmentPlane';
import type { Cue, SolutionStep } from './types';

const axes = ['x', 'y', 'z'] as const;

/** The hull supplies prospective opposite pairs. The displayed proof checks an equator from coordinates. */
export function squareBipyramidStep(
  vertices: readonly V3[],
  faces: readonly number[][],
  labels: readonly PolygonLabel[],
  positions: readonly V3[],
  meetingName: string,
  variables: CoordinateSymbols = ['x', 'y', 'z'],
): SolutionStep | undefined {
  const adjacent = (a: number, b: number) => faces.some((face) => face.includes(a) && face.includes(b));
  const indices = vertices.map((_, index) => index);
  const tex = (i: number) => labels[i].tex;
  const arrow = (a: number, b: number) => `\\overrightarrow{${tex(a)}${tex(b)}}`;
  for (const s of indices) {
    for (const t of indices.slice(s + 1)) {
      if (adjacent(s, t)) continue;
      const [a, ...rest] = indices.filter((i) => i !== s && i !== t);
      const opposite = rest.find((i) => !adjacent(a, i));
      if (opposite === undefined) continue;
      const [b, d] = rest.filter((i) => i !== opposite);
      const origin = positions[a];
      const e = vSub(positions[b], origin);
      const f = vSub(positions[d], origin);
      const square = vLenSq(e);
      if (
        radIsZero(square) ||
        !radEq(square, vLenSq(f)) ||
        !radIsZero(vDot(e, f)) ||
        !vEq(vAdd(positions[b], positions[d]), vAdd(origin, positions[opposite]))
      )
        continue;

      const normal = vCross(e, f);
      const meeting = segmentMeetsPlane(positions[s], positions[t], { point: origin, normal });
      if (!meeting.ok || meeting.where !== 'inside') continue;
      const shares = affineCoefficients([e, f], vSub(meeting.point, origin));
      if (!shares?.every((q) => radSign(q) === 1 && radCmp(q, RAD_ONE) < 0)) continue;
      const [alpha, beta] = shares;
      const k = escapeName(meetingName);
      const axis = axes.find((component) => axes.every((other) => other === component || radIsZero(normal[other])));
      const symbol = axis ? variables[axes.indexOf(axis)] : undefined;
      const ratio = symbol
        ? `\\frac{${symbol}_{${tex(a)}}-${symbol}_{${tex(s)}}}{${symbol}_{${tex(t)}}-${symbol}_{${tex(s)}}}`
        : `\\frac{\\vec n\\cdot${arrow(s, a)}}{\\vec n\\cdot${arrow(s, t)}}`;
      const cycle = [a, b, opposite, d];
      const baseName = cycle.map((i) => labels[i].display).join('');
      const mark = (i: number): Cue => ({ kind: 'point', at: vertices[i], label: labels[i].display, color: 'aux' });
      return {
        id: 'hull-faces',
        title: tr('Две пирамиды на общем квадрате'),
        defines: meetingName,
        lines: [
          `\\vec e=${arrow(a, b)},\\quad \\vec f=${arrow(a, d)}`,
          `${tex(opposite)}=${tex(a)}+\\vec e+\\vec f`,
          `|\\vec e|^2=|\\vec f|^2=${radToTex(square)},\\quad\\vec e\\cdot\\vec f=0`,
          axis ? `${symbol}=${radToTex(origin[axis])}` : '\\vec n=\\vec e\\times\\vec f',
          `r=${ratio}=${radToTex(meeting.t)},\\quad 0<r<1`,
          `${k}=${tex(s)}+r${arrow(s, t)}=${vecToTex(meeting.point)}`,
          `\\overrightarrow{${tex(a)}${k}}=${factorTex(alpha)}\\vec e+${factorTex(beta)}\\vec f`,
          `0<${radToTex(alpha)}<1,\\quad 0<${radToTex(beta)}<1`,
        ],
        note: tr(
          '{{0}} — квадрат по равным перпендикулярным сторонам. Точка пересечения {{1}} лежит внутри: обе доли между 0 и 1. В выпуклой комбинации сгруппируем две вершины вне основания в точку отрезка {{1}}. Она лежит в одной из пирамид вместе с общим основанием. Поэтому оболочка — две пирамиды с восемью боковыми гранями.',
          [baseName, labels[s].display + labels[t].display],
        ),
        cues: [
          { kind: 'polygon', points: cycle.map((i) => vertices[i]), label: baseName, filled: true, color: 'a' },
          ...indices.map(mark),
          { kind: 'segment', from: vertices[s], to: vertices[t], label: labels[s].display + labels[t].display, color: 'aux' },
          {
            kind: 'point',
            at: vAdd(vertices[s], vScale(vSub(vertices[t], vertices[s]), meeting.t)),
            label: meetingName,
            color: 'result',
          },
        ],
      };
    }
  }
}
