import type { State } from '../../engine/timeline';
import { drawn } from '../../fx/read';
import { reading, type DiagramFrame, type DiagramText } from '../../stage/diagram';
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
import { auditView, thresholdView } from './proofDiagrams';
import { foldControl, roomView, stripView } from './roomDiagram';
import { beltView, comparisonView, cubeView, revisitView, vertexView } from './teachingDiagrams';

const rowIds = ['three', 'four', 'five', 'six'];
function routeLengths(height: number, all: boolean): Record<string, DiagramText> {
  const values: Record<string, DiagramText> = {};
  const choices = families(height);
  choices.forEach((choice, i) => {
    if (choice) values[rowIds[i]] = reading(Math.sqrt(choice.length2), 2);
    else if (all) values[rowIds[i]] = 'нет отрезка';
  });
  return values;
}

function heightReading(h: number): string {
  if (h === FIRST_TIE) return '78/49';
  if (h === SECOND_TIE) return '78/25';
  return reading(h, 2);
}

export const frame = (s: State, step: string): DiagramFrame => {
  if (s.alternate === 1 && step === 'chord') {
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
  if (s.alternate === 2 && step === 'fold-back')
    return {
      views: [roomView(s, step, [develop(stripFor(FIVE), 1), develop(stripFor(MIRROR), 1)])],
      rows: { five: '40' },
    };
  if (s.alternate === 3 && step === 'simple-chains') return { views: [vertexView(s)] };
  if (s.alternate === 4 && step === 'compare') return { views: [s.reveal > 0 ? auditView(s.reveal) : beltView()] };
  if (s.alternate === 5 && step === 'move-fly')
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
  if (['two-faces', 'crossing', 'straighten'].includes(step))
    return {
      views: [cubeView(s, step)],
      rows: s.trace === 1 ? { strand: s.seam === 3 ? '3√5' : reading(cubeLeg(s.seam), 2) } : {},
      instruction: 'Перемещайте C вдоль общего ребра.',
    };
  if (step === 'simple-chains') return { views: [revisitView(s)] };
  if (step === 'bad-net') return { views: [stripView(s, step, SIX)] };
  if (step === 'compare') return { views: [comparisonView(s)], rows: s.reveal === 1 ? { ...routeLengths(1, true), winner: '40' } : {} };
  if (step === 'move-fly') {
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
      views: [roomView(s, step, routes)],
      rows: { height: heightReading(s.height), ...routeLengths(s.height, true), winner: summaries[winning.join(',')] },
      instruction: 'Тяните муху вверх или вниз вдоль торцевой стены.',
    };
  }
  if (step === 'workspace') return { views: [stripView(s, step, FIVE)], rows: { five: '40' } };
  const strips = { ceiling: CEILING, 'four-faces': FOUR, 'five-faces': FIVE, 'fold-back': FIVE, finish: FIVE };
  const chain = strips[step as keyof typeof strips];
  if (!chain) return { views: [] };
  // The fly returns from a held height while the final strip starts opening.
  if (step === 'finish' && s.height !== 1) {
    const { three, four, five } = routeLengths(s.height, false);
    return { views: [stripView(s, step, chain)], rows: { height: heightReading(s.height), three, four, five } };
  }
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
