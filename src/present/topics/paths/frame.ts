import { drawn } from '../../fx/read';
import { reading, type DiagramAuthor, type DiagramFrame, type DiagramText } from '../../stage/diagram';
import {
  CEILING,
  FOUR,
  FIVE,
  SIX,
  MIRROR,
  FIRST_TIE,
  SECOND_TIE,
  cubeLeg,
  develop,
  families,
  roomCorners,
  stripFor,
  winningFaceCounts,
} from './model';
import { familyProofView, heightBand } from './heightDiagrams';
import { auditCandidate, auditPaperView, auditView, STRIP_HEADERS, thresholdView, WALL_NAMES } from './proofDiagrams';
import { FAMILY_TONES, foldControl, roomView, stripView } from './roomDiagram';
import { beltView, cubeView, revisitView, vertexView } from './teachingDiagrams';

const rowIds = ['three', 'four', 'five', 'six'];
const originalLengths = { three: '42', four: '√1658', five: '40' };
const familyNames = ['три грани', 'четыре грани', 'пять граней', 'шесть граней'];
function routeLengths(height: number): Record<string, DiagramText> {
  if (height === 1) return { ...originalLengths, six: 'нет отрезка' };
  const values: Record<string, DiagramText> = {};
  const choices = families(height);
  choices.forEach((choice, i) => {
    values[rowIds[i]] = choice ? reading(Math.sqrt(choice.length2), 2) : 'нет отрезка';
  });
  return values;
}

function heightReading(h: number): string {
  if (h === FIRST_TIE) return '78/49';
  if (h === SECOND_TIE) return '78/25';
  return reading(h, 2);
}

export const frame: DiagramAuthor = (s, step, branch): DiagramFrame => {
  if (branch === 'diagonal') {
    const vertices = roomCorners();
    const normal = roomView({ ...s, trace: 0 }, 'chord');
    return {
      views: [
        {
          ...normal,
          lines: [...(normal.lines ?? []), { points: drawn([vertices[3], vertices[5]], s.trace), tone: 'red', dashed: true, width: 3.6 }],
        },
      ],
    };
  }
  if (branch === 'mirror')
    return {
      views: [roomView(s, 'mirror', [develop(stripFor(FIVE), 1), develop(stripFor(MIRROR), 1)])],
      rows: { five: '40' },
    };
  if (branch === 'vertex' || step === 'vertex-rule') return { views: [vertexView(s)] };
  if (branch === 'count') {
    const first = Math.round(s.firstWall);
    const continuation = Math.round(s.continuation);
    const selected = auditCandidate(first, continuation);
    const room = roomView({ ...s, trace: s.reveal }, 'count', selected.valid ? [selected] : [], selected);
    const [a, b] = [selected.points[0], selected.points.at(-1)!];
    return {
      views: [
        { ...room, rect: [0.017, 0.025, 0.477, 0.73] },
        { ...auditPaperView(selected, s.reveal, { leaders: true }), rect: [0.498, 0.025, 0.485, 0.73] },
        { ...auditView(s.reveal, [first, continuation]), rect: [0.015, 0.773, 0.97, 0.21] },
      ],
      instruction:
        s.reveal < 1
          ? undefined
          : selected.valid
            ? 'Найдите на комнате и развёртке те же точки A, B и переходы через рёбра.'
            : 'Найдите X на комнате и развёртке. До X путь идёт по граням. Красный штриховой участок выходит за край полосы.',
      choices: [
        {
          label: 'Первая грань',
          options: WALL_NAMES.map((label, firstWall) => ({
            id: `wall-${firstWall}`,
            label,
            set: { firstWall },
            selected: first === firstWall,
          })),
        },
        {
          label: 'Грани и направление',
          options: STRIP_HEADERS.map((label, i) => ({
            id: `strip-${i}`,
            label,
            set: { continuation: i },
            selected: continuation === i,
          })),
        },
      ],
      rows:
        s.reveal < 1
          ? {}
          : {
              status: selected.valid ? 'Переходы по порядку' : 'Выход за край',
              deltaU: String(b[0] - a[0]),
              deltaV: String(Math.abs(b[1] - a[1])),
              square: String(selected.length2),
            },
    };
  }
  if (branch === 'thresholds')
    return {
      views: [thresholdView(s.height, s.proof)],
      rows: {
        ...(s.proof >= 1 ? { height: heightReading(s.height) } : {}),
        ...(s.proof >= 2 ? { sq3: '(43 − h)²' } : {}),
        sq4: '37² + (18 − h)²',
        sq5: '(31 + h)² + 24²',
      },
    };
  if (step === 'room' || step === 'chord') return { views: [roomView(s, step)] };
  if (['two-faces', 'crossing', 'straighten', 'turning'].includes(step))
    return {
      views: [cubeView(s, step)],
      rows: s.trace === 1 ? { strand: s.seam === 3 ? '3√5' : reading(cubeLeg(s.seam), 2) } : {},
      instruction: 'Перемещайте C вдоль общего ребра.',
    };
  if (step === 'simple-chains') return { views: [revisitView(s)] };
  if (step === 'bad-net') return { views: [stripView(s, step, SIX)] };
  if (step === 'compare')
    return {
      views: [s.reveal > 0 ? auditView(s.reveal) : beltView()],
      rows: s.reveal === 1 ? { ...routeLengths(1), winner: '40' } : {},
    };
  if (step === 'move-fly') {
    if (s.reveal === 0) return { views: [roomView(s, step, [develop(stripFor(FIVE), 1)])], rows: { height: '1', five: '40' } };
    const winning = winningFaceCounts(s.height);
    // From the viewing side, show the symmetric representative on the near long wall.
    const routes = winning.map((n) => develop(stripFor({ first: 0, turn: n === 3 ? 1 : -1, count: n - 2 }), s.height));
    const summaries: Record<string, string> = {
      '3': '3 грани',
      '4': '4 грани',
      '5': '5 граней',
      '4,5': '4 и 5 граней',
      '3,4': '3 и 4 грани',
    };
    return {
      views: [
        { ...roomView(s, step, routes), rect: [0, 0, 0.49, 0.76] },
        ...routes.map((route, i) => ({
          ...auditPaperView(route, 1, { tone: FAMILY_TONES[route.strip.chain.count - 1] }),
          rect: [0.49, (0.76 * i) / routes.length, 0.51, 0.76 / routes.length] as const,
        })),
        { ...heightBand(s.height), rect: [0.03, 0.76, 0.94, 0.24] },
      ],
      rows: { height: heightReading(s.height), ...routeLengths(s.height), winner: summaries[winning.join(',')] },
      instruction: 'Тяните муху вверх или вниз вдоль торцевой стены.',
      choices: [
        {
          label: 'Высота h',
          options: [1, FIRST_TIE, SECOND_TIE, 6].map((height, i) => ({
            id: `height-${i}`,
            label: heightReading(height),
            set: { height },
            selected: s.height === height,
          })),
        },
      ],
    };
  }
  if (step === 'height-bounds') {
    if (s.reveal === 0) return { views: [stripView(s, 'four-faces', FOUR)] };
    const family = Math.round(s.proofFamily);
    return {
      views: [familyProofView(family)],
      choices: [
        {
          label: 'Число граней',
          options: familyNames.map((label, proofFamily) => ({
            id: `family-${proofFamily}`,
            label,
            set: { proofFamily },
            selected: family === proofFamily,
          })),
        },
      ],
    };
  }
  if (step === 'workspace')
    return {
      views: [stripView(s, step, FIVE)],
      rows: { five: '40', ...(branch === 'dimensions' && s.proof >= 1 ? { ceilingLength: '35/4' } : {}) },
    };
  const strips = { ceiling: CEILING, 'four-faces': FOUR, 'five-faces': FIVE, 'fold-back': FIVE, finish: FIVE };
  const chain = strips[step as keyof typeof strips];
  if (!chain) return { views: [] };
  const lengths: Record<string, DiagramText> = {};
  if (step === 'ceiling' && s.legs === 1) lengths.three = '42';
  if (step === 'four-faces') {
    lengths.three = '42';
    if (s.legs === 1) lengths.four = '√1658';
  }
  if (step === 'five-faces' || step === 'fold-back' || step === 'finish') {
    lengths.three = '42';
    lengths.four = '√1658';
    if (s.legs === 1 || step !== 'five-faces') lengths.five = '40';
  }
  return {
    views:
      step === 'fold-back' ? [{ ...stripView(s, step, chain), rect: [0, 0, 1, 0.84] }, foldControl(s.open)] : [stripView(s, step, chain)],
    rows: lengths,
    instruction: 'Тяните ползунок к развёртке или обратно к комнате.',
  };
};
