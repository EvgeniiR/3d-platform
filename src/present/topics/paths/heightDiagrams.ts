import type { Vec } from '../../../geometry/vec';
import type { DiagramFace, DiagramLabel, DiagramLine, DiagramText, DiagramView, Tone } from '../../stage/diagram';
import { FIRST_TIE, SECOND_TIE, SIX_FACE_LOWER_SQUARE, SIX_FACE_MIN_SPAN } from './model';
import { FAMILY_TONES, fit } from './roomDiagram';

const at = (x: number, y: number): Vec => [x, y, 0];
const eye: Vec = [0, 0, 1];
const up: Vec = [0, 1, 0];

/** The two marks are exact comparisons of squared lengths, on the same height scale as the handle. */
export function heightBand(height: number): DiagramView {
  const x = (h: number) => (h - 1) * 10;
  const bands = [1, FIRST_TIE, SECOND_TIE, 6];
  const lines: DiagramLine[] = [
    { points: [at(-1, 0), at(52, 0)], tone: 'muted', width: 1.25, arrow: true },
    ...bands.map((h): DiagramLine => ({ points: [at(x(h), -1), at(x(h), 1)], tone: 'ink', width: 1.7 })),
  ];
  const labels: DiagramLabel[] = [
    ...['1', '78/49', '78/25', '6'].map((text, i): DiagramLabel => ({ at: at(x(bands[i]), -2.65), text, tone: 'ink', size: 21 })),
    { at: at(53, -0.5), text: 'h', tone: 'ink', size: 23 },
  ];
  const familyLabels = ['5', '4', '3'];
  const faces: DiagramFace[] = familyLabels.map((text, i) => {
    const lo = x(bands[i]);
    const hi = x(bands[i + 1]);
    const tone = FAMILY_TONES[2 - i];
    labels.push({ at: at((lo + hi) / 2, 2.55), text, tone, size: 24 });
    return { points: [at(lo, 0), at(hi, 0), at(hi, 1.25), at(lo, 1.25)], tone, opacity: 0.25, outline: true };
  });
  return {
    ...fit([at(-4, -4.4), at(54, 4.6)], eye, up, 1.04),
    faces,
    lines,
    labels,
    points: [{ at: at(x(height), 0), tone: 'gold', radius: 6.2 }],
  };
}

type ProofRow = readonly [DiagramText, string, string, string];
interface FamilyProof {
  rows: readonly ProofRow[];
  rule: string;
  crossings?: readonly [string, string];
}

// Reflection swaps the two side walls, so each displayed row represents either one or two strips.
const PROOFS: readonly FamilyProof[] = [
  {
    rows: [
      ['потолок', '43 − h', '0', '0'],
      ['пол', '41 + h', '0', '≥ 0'],
      ['боковая стена', '42', '11 − h', '≥ 0'],
    ],
    rule: '43 − h ≤ 42 ≤ 41 + h',
    crossings: ['v(0) = 6', 'v(30) = 6'],
  },
  {
    rows: [
      ['потолок → стена', '37', '18 − h', '0'],
      ['стена → потолок', '48 − h', '7', '660 − 60h ≥ 0'],
      ['стена → пол', '36 + h', '17', '108(h − 1) ≥ 0'],
      ['пол → стена', '47', '6 + h', '≥ 47² − 1658 > 0'],
    ],
    rule: 'L₄² = 37² + (18 − h)² ≤ 1658',
    crossings: ['6 ≤ v(0) ≤ 7', '16 ≤ v(30) ≤ 21'],
  },
  {
    rows: [
      ['потолок → стена → пол', '31 + h', '24', '0'],
      ['пол → стена → потолок', '53 − h', '24', '> 0'],
      ['стена → пол → стена', '42', '23 + h', '≥ 180'],
      ['стена → потолок → стена', '42', '25 − h', '≥ 180'],
    ],
    rule: '53 − h > 31 + h;   42² + 19² − (37² + 24²) = 180',
    crossings: ['6 ≤ v(0) ≤ 7', '26 ≤ v(30) ≤ 30'],
  },
  {
    rows: [
      ['потолок → стена', '37', '30 + h', '18 − h'],
      ['стена → потолок', '48 − h', '41', '7'],
      ['стена → пол', '36 + h', '31', '17'],
      ['пол → стена', '47', '42 − h', '6 + h'],
    ],
    rule: `|Δu| ≥ ${SIX_FACE_MIN_SPAN[0]}, |Δv| ≥ ${SIX_FACE_MIN_SPAN[1]}   ⇒   AB² ≥ ${SIX_FACE_LOWER_SQUARE} > 42²`,
  },
];

export function familyProofView(family: number): DiagramView {
  const { rows, rule, crossings } = PROOFS[family];
  const labels: DiagramLabel[] = [{ at: at(0, 18.7), text: '1 ≤ h ≤ 6 · u вдоль комнаты · v вокруг пояса', tone: 'ink', size: 23 }];
  const lines: DiagramLine[] = [];
  const faces: DiagramFace[] = [];
  const row = (items: readonly DiagramText[], height: number, tone: Tone, size: number) => {
    const columns = [-26, -5, 7, 25];
    items.forEach((text, i) => labels.push({ at: at(columns[i], height), text, tone, size }));
  };
  row(['Грани пояса', '|Δu|', '|Δv|', family === 3 ? 'Короткий обход d' : 'AB² − L²'], 13.5, 'muted', 21);
  rows.forEach((values, i) => {
    const y = 8 - i * 4.8;
    if (i === 0 && family !== 3) {
      faces.push({
        points: [at(-43, y - 2.2), at(41, y - 2.2), at(41, y + 2.2), at(-43, y + 2.2)],
        tone: FAMILY_TONES[family],
        opacity: 0.12,
        outline: false,
      });
    }
    lines.push({ points: [at(-42, y - 2.4), at(40, y - 2.4)], tone: 'muted', width: 1, opacity: 0.55 });
    row(values, y, i === 0 && family !== 3 ? FAMILY_TONES[family] : 'ink', 24);
  });
  labels.push({ at: at(0, -11), text: rule, tone: 'ink', size: 24 });
  if (crossings) {
    labels.push(
      { at: at(0, -16.8), text: 'На выделенной полосе оба торцевых сгиба пересечены', tone: 'muted', size: 21 },
      { at: at(-15, -21.4), text: crossings[0], tone: 'copper', size: 23 },
      { at: at(15, -21.4), text: crossings[1], tone: 'teal', size: 23 },
    );
  } else {
    labels.push({ at: at(0, -17.2), text: '|Δv| + d = 48 — периметр пояса', tone: 'muted', size: 23 });
  }
  return { ...fit([at(-44, -23.8), at(44, 21.5)], eye, up, 1.03), labels, lines, faces };
}
