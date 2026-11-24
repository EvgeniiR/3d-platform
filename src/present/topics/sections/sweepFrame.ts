import { add, centroid, cross, dot, reject, scale, sub, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { mix } from '../../fx/geo';
import type { DiagramFace, DiagramFrame, DiagramLabel, DiagramLine, DiagramPoint, DiagramView, Tone } from '../../stage/diagram';
import {
  CENTRE,
  CUBE,
  DIAGONAL,
  EVENT_FACE,
  EVENT_LEVEL,
  EVENT_STOPS,
  EVENT_VERTEX,
  FACES,
  SWEEP_EXAMPLES,
  SWEEP_LEVELS,
  SWEEP_NORMAL,
  cubeFaceContact,
  cubeSection,
  cuttingSheet,
  sectionCentre,
} from './model';

const NAMES = ['Общих точек нет', 'Точка', 'Отрезок', 'Треугольник', 'Четырёхугольник', 'Пятиугольник', 'Шестиугольник'];
const COUNTS = ['3 стороны', '4 стороны', '5 сторон', '6 сторон'];
const CONTACTS = ['Общих точек нет', 'Точка D', 'Пятая сторона'];
const FRONT: Vec = [-4, 3.7, 3];
const UP: Vec = [0, 0, 1];
const SHOWN_FACE = EVENT_FACE.map((i) => CUBE[i]);
const FACE_CENTRE = centroid(SHOWN_FACE);

function surveyNormal(tilt: number, support: number): Vec {
  const tilted = mix(DIAGONAL, SWEEP_NORMAL, tilt);
  if (support <= 1) return mix(tilted, [0, 3, 4], support);
  return mix([0, 3, 4], [0, 0, 4], support - 1);
}

function snapShare(share: number): number {
  for (const level of SWEEP_LEVELS) if (Math.abs(share - level / 9) < 0.009) return level / 9;
  return share;
}

const heading = (at: Vec, text: string): DiagramLabel => ({ at, text, tone: 'ink', size: 22 });

function contourInk(points: readonly Vec[], tone: Tone = 'teal', opacity = 1) {
  const ring = points.length > 2 ? [...points, points[0]] : points;
  const faces: DiagramFace[] = points.length > 2 ? [{ points, tone, opacity: opacity * 0.43, outline: false }] : [];
  const lines: DiagramLine[] = ring.length > 1 ? [{ points: ring, tone, width: 4, opacity }] : [];
  return { faces, lines };
}

function contactInk(contact: readonly Vec[]) {
  const points: DiagramPoint[] = contact.map((at) => ({ at, tone: 'gold', radius: contact.length === 1 ? 8.5 : 5 }));
  const lines: DiagramLine[] = contact.length === 2 ? [{ points: contact, tone: 'gold', width: 6 }] : [];
  return { points, lines };
}

function faceView(level: number, contact: readonly Vec[]): DiagramView {
  // In y = 1 the plane equation is 2x + 4z = level − 3. The dashed line can
  // pass outside the square while the colored intersection stays on the face.
  const trace = [-0.14, 1.14].map((x): Vec => [x, 1, (level - EVENT_LEVEL - SWEEP_NORMAL[0] * x) / SWEEP_NORMAL[2]]);
  const ink = contactInk(contact);
  return {
    rect: [0.77, 0.06, 0.23, 0.88],
    radius: 0.72,
    minWidth: 1.48,
    target: FACE_CENTRE,
    eye: [0, 1, 0],
    up: UP,
    faces: [{ points: SHOWN_FACE, tone: 'gold', opacity: 0.18, outline: false }],
    lines: [
      { points: [...SHOWN_FACE, SHOWN_FACE[0]], tone: 'gold', width: 3 },
      { points: trace, tone: 'blue', width: 2.2, dashed: true },
      ...ink.lines,
    ],
    points: ink.points,
    labels: [heading(add(FACE_CENTRE, [0, 0, 0.83]), 'Выделенная грань'), { at: EVENT_VERTEX, text: 'D', tone: 'gold', offset: [11, 18] }],
  };
}

function galleryViews(share: number, opacity: number): DiagramView[] {
  const up: Vec = [0, 1, 0];
  const north = unit(reject(up, unit(SWEEP_NORMAL)!))!;
  return SWEEP_EXAMPLES.map((example, i) => {
    const points = cubeSection(SWEEP_NORMAL, example.share * 9);
    const target = centroid(points);
    const selected = share === example.share;
    const tone = selected ? 'gold' : 'teal';
    return {
      rect: [0.52 + (i % 2) * 0.24, 0.03 + Math.floor(i / 2) * 0.47, 0.24, 0.47],
      radius: 0.87,
      target,
      eye: SWEEP_NORMAL,
      up,
      ...contourInk(points, tone, opacity),
      labels: [{ at: sub(target, scale(north, 0.72)), text: COUNTS[i], size: 22, tone: selected ? 'gold' : 'ink', opacity }],
    };
  });
}

export function sweepFrame(s: State, step: string, branch?: string): DiagramFrame {
  const normal = surveyNormal(s.tilt, s.support);
  const extent = dot(normal, CUBE[7]);
  const level = extent * s.share;
  const contour = cubeSection(normal, level);
  const centre = sectionCentre(normal, level);
  const scrubbing = step === 'sweep';
  const event = step === 'vertex-event';
  const gallery = step === 'maximum' && !branch && s.gallery > 0;
  const contourTone = gallery ? 'gold' : 'teal';
  const ink = contourInk(contour, contourTone);
  const vertices: DiagramPoint[] = contour.map((at) => ({ at, tone: contourTone, radius: contour.length === 1 ? 7 : 4.2 }));
  const contact = event ? cubeFaceContact(contour, EVENT_FACE) : [];
  const active = contactInk(contact);
  const cubeUp = unit(reject(UP, unit(FRONT)!))!;
  const flatUp = unit(reject([0, 1, 0], unit(normal)!))!;
  const shift = scale(unit(cross(FRONT, normal))!, 0.45);
  const from = sectionCentre(normal, 0);
  const to = sectionCentre(normal, extent);
  const trackStart = add(from, shift);
  const trackEnd = add(to, shift);

  const cube: DiagramView = {
    rect: [0, 0, event ? 0.46 : 0.52, 1],
    radius: 1.08,
    target: CENTRE,
    eye: FRONT,
    solids: [{ vertices: CUBE, faces: FACES, tone: 'copper', opacity: 0.76, fillOpacity: 0.39 }],
    faces: [
      { points: cuttingSheet(normal, level), tone: 'blue', opacity: 0.115, outline: true },
      ...(event ? [{ points: SHOWN_FACE, tone: 'gold' as const, opacity: 0.24, outline: false }] : []),
      ...ink.faces,
    ],
    lines: [
      ...(event ? [{ points: [...SHOWN_FACE, SHOWN_FACE[0]], tone: 'gold' as const, width: 3, hiddenBySolid: true }] : []),
      ...ink.lines,
      ...active.lines,
      ...(scrubbing
        ? [
            { points: [trackStart, trackEnd], tone: 'blue' as const, width: 2, dashed: true, opacity: 0.79 },
            { points: [mix(trackStart, trackEnd, 0.8), trackEnd], tone: 'blue' as const, width: 2.9, arrow: true },
          ]
        : []),
    ],
    points: [...vertices, ...active.points, ...(event ? [{ at: EVENT_VERTEX, radius: 5.5, tone: 'gold' as const }] : [])],
    labels: [
      heading(add(CENTRE, scale(cubeUp, 0.92)), 'В кубе'),
      ...(event ? [{ at: EVENT_VERTEX, text: 'D', tone: 'gold' as const, offset: [-12, 17] as const }] : []),
    ],
    handles: scrubbing
      ? [
          {
            at: add(centre, shift),
            tone: 'blue',
            move: (hand, initial) => ({ share: Math.min(1.035, Math.max(-0.035, initial.share + hand.deltaAlong(from, to))) }),
            settle: (state) => ({ held: { ...state, share: snapShare(state.share) }, answer: null }),
          },
        ]
      : [],
  };
  const plate: DiagramView = {
    rect: event ? [0.46, 0.06, 0.31, 0.88] : [0.52, 0.04, 0.48, 0.92],
    radius: 0.88,
    target: centre,
    eye: normal,
    up: [0, 1, 0],
    faces: ink.faces,
    lines: [...ink.lines, ...active.lines],
    points: [...vertices, ...active.points],
    labels: [
      heading(add(centre, scale(flatUp, event ? 0.97 : 0.86)), event ? 'Вид на сечение' : 'Вид прямо на сечение'),
      ...(contour.length === 0 ? [{ at: centre, text: 'Общих точек нет', tone: 'muted' as const }] : []),
      ...(event && contact.includes(EVENT_VERTEX)
        ? [{ at: EVENT_VERTEX, text: 'D', tone: 'gold' as const, offset: [-10, -16] as const }]
        : []),
    ],
  };
  const choices: DiagramFrame['choices'] = event
    ? [
        {
          label: 'Положение плоскости',
          options: EVENT_STOPS.map(({ id, label, share }) => ({ id, label, set: { share }, selected: s.share === share })),
        },
      ]
    : scrubbing || gallery
      ? [
          {
            label: 'Примеры сечений куба',
            options: SWEEP_EXAMPLES.map(({ sides, share }, i) => ({
              id: String(sides),
              label: COUNTS[i],
              set: { share },
              selected: s.share === share,
            })),
          },
        ]
      : undefined;
  return {
    views: [cube, ...(gallery ? galleryViews(s.share, s.gallery) : [plate, ...(event ? [faceView(level, contact)] : [])])],
    rows: {
      shape: s.support === 2 && contour.length === 4 ? 'Квадрат' : NAMES[contour.length],
      ...(contour.length > 2 ? { sides: String(contour.length) } : {}),
      ...(event ? { faceContact: CONTACTS[contact.length] } : {}),
      ...(gallery && s.gallery === 1 ? { cubeCounts: '3, 4, 5, 6' } : {}),
    },
    choices,
    instruction: scrubbing ? 'Двигайте плоскость за кольцо вдоль пунктирной прямой.' : undefined,
  };
}
