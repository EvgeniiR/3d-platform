import { centroid, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { mix } from '../../fx/geo';
import { drawn } from '../../fx/read';
import {
  reading,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
} from '../../stage/diagram';
import { A, B, C, D, TETRA, TETRA_P, tetraSection } from './model';

// Looking across BC separates R from C and leaves the extension through B in clear space.
const TETRA_EYE: Vec = [-0.7, -1, 0.85];

function fraction(value: number): string {
  if (value === 0.25) return '1/4';
  if (value === 0.5) return '1/2';
  if (value === 0.75) return '3/4';
  if (value === 0.9) return '9/10';
  return reading(value, 2);
}

export function tetraFrame(s: State, step: string): DiagramFrame {
  if (s.corner > 0) {
    const base = [A, B, C];
    const cut = base.map((p) => mix(p, D, s.cornerHeight));
    const centre = centroid(cut);
    const hasCut = s.cornerHeight > 0;
    return {
      views: [
        {
          target: [0.14, -0.11, 0.44],
          eye: [-1, -2, 3],
          radius: 1.01,
          minWidth: 2.18,
          solids: [{ ...TETRA, tone: 'copper', opacity: 0.85, fillOpacity: 0.54 }],
          faces: [
            { points: base, tone: 'blue', opacity: 0.13 },
            ...(hasCut
              ? [
                  { points: cut.map((p) => mix(centre, p, 1.48)), tone: 'blue' as const, opacity: 0.09 },
                  { points: cut, tone: 'teal' as const, opacity: 0.44 },
                ]
              : []),
          ],
          lines: [
            { points: [...base, A], tone: 'blue', width: 2.7, hiddenBySolid: true },
            ...(hasCut
              ? [
                  ...cut.map((at) => ({ points: [D, at], tone: 'gold' as const, width: 2.9, hiddenBySolid: true })),
                  { points: [...cut, cut[0]], tone: 'teal' as const, width: 4.5 },
                ]
              : []),
          ],
          points: hasCut ? cut.map((at) => ({ at, tone: 'teal', radius: 6 })) : [],
          labels: [
            { at: A, text: 'A', offset: [-15, 7] },
            { at: B, text: 'B', offset: [7, 16] },
            { at: C, text: 'C', offset: [-14, -10] },
            { at: D, text: 'D', offset: [0, -17] },
          ],
        },
      ],
      rows: hasCut ? { shape: 'Треугольник', sides: '3' } : {},
    };
  }
  const p = TETRA_P;
  const marks = tetraSection(s.r, s.q);
  const { q, r, t, x } = marks;
  const gold = 'gold' as const,
    teal = 'teal' as const;
  const lines: DiagramLine[] = [],
    faces: DiagramFace[] = [];
  const points: DiagramPoint[] = [p, q, r].map((at) => ({ at, tone: gold, radius: 5 }));
  const labels: DiagramLabel[] = [
    { at: A, text: 'A', offset: [-15, 10] },
    { at: B, text: 'B', offset: [4, 18] },
    { at: C, text: 'C', offset: [-14, -10] },
    { at: D, text: 'D', offset: [0, -17] },
    { at: p, text: 'P', tone: gold, offset: [0, 17] },
    { at: q, text: 'Q', tone: gold, offset: [-15, 8] },
    { at: r, text: 'R', tone: gold, offset: [17, -4] },
  ];
  const rows: Record<string, string> = { given: 'P, Q, R' };
  const handles: DiagramHandle[] = [];
  if (s.tetraLines > 0) {
    lines.push({ points: drawn([q, p, r], s.tetraLines), tone: teal, width: 3.8 });
  }
  if (x && s.tetraExtension > 0) {
    lines.push(
      { points: [p, mix(p, x, s.tetraExtension)], tone: 'teal', dashed: true },
      { points: [B, mix(B, x, s.tetraExtension)], tone: 'copper', dashed: true },
    );
    if (s.tetraExtension > 0.98) {
      points.push({ at: x, tone: 'blue', radius: 5 });
      labels.push({ at: x, text: 'X', tone: 'blue', offset: [13, 12] });
      rows.point = 'PQ ∩ BC';
    }
  }
  if (x && s.tetraAcross > 0) {
    lines.push({ points: [mix(r, x, s.tetraAcross), r, mix(r, t, s.tetraAcross)], tone: 'blue', dashed: true });
    if (s.tetraAcross > 0.98) rows.meet = 'XR';
  }
  if (s.parallel > 0) {
    lines.push(
      { points: [r, mix(r, t, s.parallel)], tone: 'blue', width: 3.6 },
      { points: [B, C], tone: 'blue', width: 2, opacity: s.parallel },
    );
  }
  if (s.tetraFill > 0) {
    faces.push({ points: [p, r, t, q], tone: teal, opacity: 0.36 * s.tetraFill, outline: false });
    lines.push({ points: [r, t, q, p, r], tone: teal, width: 3.8, opacity: s.tetraFill });
    points.push({ at: t, tone: teal, radius: 5, opacity: s.tetraFill });
    labels.push({ at: t, text: 'T', tone: teal, offset: [-14, -8], opacity: s.tetraFill });
    rows.sides = '4';
    rows.br = fraction(s.r);
    rows.ct = fraction(marks.fraction);
    if (s.parallel > 0) rows.meet = 'RT ∥ BC';
  }
  if (step === 'fourth') {
    handles.push({
      at: r,
      tone: 'gold',
      move: (hand, initial) => ({ r: Math.max(0.18, Math.min(0.82, initial.r + hand.deltaAlong(B, D))) }),
      settle: (state) => {
        const r = [0.25, 0.5, 0.75].find((x) => Math.abs(x - state.r) < 0.013) ?? state.r;
        return { held: { ...state, r }, answer: 'Точка T движется по ребру CD. На каждом шаге X, R и T лежат на одной прямой.' };
      },
    });
  }
  const target: Vec = mix([0.14, -0.11, 0.44], [0.5, -0.37, 0.4], s.tetraExtension);
  return {
    views: [
      {
        target,
        eye: TETRA_EYE,
        radius: 1.01 + 0.025 * s.tetraExtension,
        minWidth: 2.18 + 0.77 * s.tetraExtension,
        solids: [{ ...TETRA, tone: 'copper', opacity: 0.51 }],
        points,
        lines,
        faces,
        labels,
        handles,
      },
    ],
    rows: step === 'finish' ? { cubeCounts: '3, 4, 5, 6', tetraCounts: '3, 4' } : rows,
    instruction: 'Передвиньте точку R по ребру BD.',
  };
}
