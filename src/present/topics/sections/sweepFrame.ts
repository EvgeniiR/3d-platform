import { add, cross, dot, reject, scale, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { mix } from '../../fx/geo';
import type { DiagramFace, DiagramFrame, DiagramLine, DiagramPoint, DiagramView } from '../../stage/diagram';
import { CENTRE, CUBE, DIAGONAL, FACES, SWEEP_LEVELS, SWEEP_NORMAL, cubeSection, cuttingSheet, sectionCentre } from './model';

const NAMES = ['Общих точек нет', 'Точка', 'Отрезок', 'Треугольник', 'Четырёхугольник', 'Пятиугольник', 'Шестиугольник'];
const ANSWERS = [
  'Плоскость проходит мимо куба.',
  'Плоскость касается одной вершины. Пересечение состоит из одной точки.',
  'Общая часть плоскости и куба — одно ребро.',
  'Плоскость пересекает три грани по сторонам треугольника.',
  'Четыре стороны лежат на четырёх разных гранях куба.',
  'Теперь стороны сечения лежат на пяти гранях куба.',
  'Все шесть граней дают по одной стороне сечения.',
];

function surveyNormal(tilt: number, support: number): Vec {
  const tilted = mix(DIAGONAL, SWEEP_NORMAL, tilt);
  if (support <= 1) return mix(tilted, [0, 3, 4], support);
  return mix([0, 3, 4], [0, 0, 4], support - 1);
}

function snapShare(share: number): number {
  for (const level of SWEEP_LEVELS) if (Math.abs(share - level / 9) < 0.009) return level / 9;
  return share;
}

export function sweepFrame(s: State, step: string): DiagramFrame {
  const normal = surveyNormal(s.tilt, s.support);
  const extent = dot(normal, CUBE[7]);
  const level = extent * s.share;
  const contour = cubeSection(normal, level);
  const centre = sectionCentre(normal, level);
  const ring = contour.length > 2 ? [...contour, contour[0]] : contour;
  const from = sectionCentre(normal, 0),
    to = sectionCentre(normal, extent);
  const faces: DiagramFace[] = contour.length > 2 ? [{ points: contour, tone: 'teal', opacity: 0.48, outline: false }] : [];
  const lines: DiagramLine[] = ring.length > 1 ? [{ points: ring, tone: 'teal', width: 4 }] : [];
  const points: DiagramPoint[] = contour.map((at) => ({ at, tone: 'gold', radius: contour.length === 1 ? 7 : 4.2 }));
  const lab = step === 'sweep' || step === 'vertex-event';
  const eye: Vec = [3.9, -4.6, 2.7];
  const shift = scale(unit(cross(eye, normal))!, 0.41);
  const trackStart = add(from, shift),
    trackEnd = add(to, shift);
  const track: DiagramLine[] = lab
    ? [
        { points: [trackStart, trackEnd], tone: 'blue', width: 2, dashed: true, opacity: 0.79 },
        { points: [mix(trackStart, trackEnd, 0.77), mix(trackStart, trackEnd, 0.88)], tone: 'blue', width: 2.9, arrow: true },
      ]
    : [];
  const event = step === 'vertex-event';
  const arrives = event && Math.abs(level - 3) < 1e-9;
  const vertex = CUBE[2];
  const cubeLines: DiagramLine[] = [];
  if (event) {
    for (const next of [0, 3, 6]) cubeLines.push({ points: [vertex, CUBE[next]], tone: 'copper', width: 3.4, hiddenBySolid: true });
    if (arrives) points.push({ at: vertex, radius: 8.5, tone: 'blue' });
    if (level > 3 && level < 5)
      lines.push({
        points: [
          [0, 1, (level - 3) / 4],
          [(level - 3) / 2, 1, 0],
        ],
        tone: 'gold',
        width: 5,
      });
  }
  const viewNames = step === 'tilt';
  const cubeUp = unit(reject([0, 0, 1], unit(eye)!))!;
  const flatUp = unit(reject([0, 1, 0], unit(normal)!))!;
  const cube: DiagramView = {
    rect: [0, 0, 0.61, 1],
    radius: 1.08,
    target: CENTRE,
    eye,
    solids: [{ vertices: CUBE, faces: FACES, tone: 'copper', opacity: 0.84, fillOpacity: 0.57 }],
    faces: [{ points: cuttingSheet(normal, level), tone: 'blue', opacity: 0.12, outline: true }, ...faces],
    lines: [...cubeLines, ...lines, ...track],
    points,
    labels: viewNames ? [{ at: add(CENTRE, scale(cubeUp, 0.98)), text: 'В кубе', size: 23, tone: 'ink' }] : [],
    handles: lab
      ? [
          {
            at: add(centre, shift),
            tone: 'gold',
            move: (hand, initial) => ({ share: Math.min(1.035, Math.max(-0.035, initial.share + hand.deltaAlong(from, to))) }),
            settle: (state) => {
              const share = snapShare(state.share);
              return { held: { ...state, share }, answer: ANSWERS[cubeSection(normal, share * extent).length] };
            },
          },
        ]
      : [],
  };
  const plate: DiagramView = {
    rect: [0.625, 0.06, 0.365, 0.88],
    radius: 0.87,
    target: centre,
    eye: normal,
    up: [0, 1, 0],
    faces,
    lines,
    points,
    labels: viewNames
      ? [{ at: add(centre, scale(flatUp, 0.78)), text: 'Вид прямо на сечение', size: 23, tone: 'ink' }]
      : contour.length === 0
        ? [{ at: centre, text: 'Общих точек нет', tone: 'muted' }]
        : [],
  };
  return {
    views: [cube, plate],
    rows: {
      shape: s.support === 2 && contour.length === 4 ? 'Квадрат' : NAMES[contour.length],
      ...(contour.length > 2 ? { sides: String(contour.length) } : {}),
    },
    instruction: 'Двигайте плоскость за кольцо вдоль пунктирной прямой.',
  };
}
