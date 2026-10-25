/** Localized fragments for checked strict-position theorems; directions retain their weaker meaning. */
import { tr } from '../../i18n/messages';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

const PRESENTATION = {
  'position.parallel-carrier-outside': {
    title: 'Точка прямой вне плоскости',
    note: 'Прямая параллельна плоскости и не имеет с ней общих точек. Каждая точка этой прямой лежит вне плоскости.',
    rows: 3,
    noteBound: 135,
  },
  'position.native-outside': {
    title: 'Вершина вне плоскости грани',
    note: 'У выпуклого многогранника вершина, не принадлежащая грани, лежит вне плоскости этой грани.',
    rows: 1,
    noteBound: 90,
  },
  'position.outside-spanned': {
    title: 'Точка вне плоскости',
    note: 'Три неколлинеарные точки плоскости определяют её. Плоскость через две из них и точку вне первой плоскости — другая, поэтому третья точка ей не принадлежит.',
    rows: 6,
    noteBound: 160,
  },
  'position.division-outside': {
    title: 'Точка деления вне плоскости',
    note: 'Прямая через точку плоскости и внешнюю точку пересекает плоскость только в первой точке. Ненулевая доля исключает эту точку.',
    rows: 4,
    noteBound: 141,
  },
  'position.parallel-lines': {
    title: 'Параллельные прямые',
    note: 'Направления прямых параллельны, а указанная точка первой прямой не лежит на второй. Значит, прямые различны и параллельны.',
    // A retained nonzero scale can need its exact coefficient on continuation rows.
    rows: 9,
    noteBound: 141,
  },
  'position.parallel-line-plane': {
    title: 'Параллельность прямой и плоскости',
    note: 'Направление прямой параллельно плоскости, а точка прямой лежит вне неё. Поэтому прямая и плоскость не пересекаются.',
    rows: 4,
    noteBound: 117,
  },
  'position.plane-directions': {
    title: 'Направления двух плоскостей',
    note: 'В обеих плоскостях есть два непараллельных направления. Поэтому плоскости параллельны или совпадают.',
    rows: 5,
    noteBound: 104,
  },
  'position.parallel-planes': {
    title: 'Параллельность плоскостей',
    note: 'Плоскости имеют параллельные направления. Точка первой плоскости вне второй исключает совпадение, поэтому плоскости параллельны.',
    rows: 4,
    noteBound: 132,
  },
  'position.parallel-apart': {
    title: 'Точка параллельной прямой вне данной',
    note: 'Параллельные прямые, одна из которых имеет точку вне плоскости другой, различны и не имеют общих точек. Поэтому точка первой не лежит на второй.',
    rows: 6,
    noteBound: 150,
  },
  'position.intersection': {
    title: 'Пересечение прямых',
    note: 'Непараллельные прямые имеют указанную общую точку. Это их единственная точка пересечения.',
    rows: 4,
    noteBound: 93,
  },
  'position.coincident': {
    title: 'Совпадение прямых',
    note: 'Две различные точки первой прямой лежат на второй. Через две различные точки проходит единственная прямая, поэтому прямые совпадают.',
    rows: 3,
    noteBound: 132,
  },
  'position.skew': {
    title: 'Скрещивающиеся прямые',
    note: 'Первая прямая пересекает плоскость второй в точке вне второй прямой и имеет точку вне плоскости. Прямые не пересекаются и не параллельны, значит, они скрещиваются.',
    rows: 8,
    noteBound: 178,
  },
} as const;

export function positionProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  return app.rule === app.binding.kind && app.rule in PRESENTATION ? PRESENTATION[app.rule as keyof typeof PRESENTATION].rows : null;
}
export function positionNoteProfile(app: Application): number | null {
  return app.rule === app.binding.kind && app.rule in PRESENTATION ? PRESENTATION[app.rule as keyof typeof PRESENTATION].noteBound : null;
}

export function createPositionTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (positionProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Position fragment is outside its checked proof');
    const g = createSectionGeometry(context),
      b = app.binding;
    const presentation = PRESENTATION[b.kind as keyof typeof PRESENTATION];
    const renderClaim = (c: Claim) => {
      switch (c.kind) {
        case 'noncollinear': {
          const witness =
            b.kind === 'position.skew'
              ? b.intersection
              : b.kind === 'position.parallel-lines'
                ? b.witness.point
                : b.kind === 'position.parallel-apart'
                  ? b.point
                  : null;
          if (witness && (b.kind === 'position.skew' || b.kind === 'position.parallel-lines' || b.kind === 'position.parallel-apart'))
            g.add(`${g.names.tex(witness)}\\notin ${g.segment(b.second)}`);
          else g.claim(c);
          break;
        }
        case 'not-in-plane':
          g.add(`${g.names.tex(c.point)}\\notin (${g.plane(c.plane)})`);
          break;
        case 'parallel-directions':
        case 'not-parallel-directions':
          g.add(
            `\\overrightarrow{${g.segment(c.first)}}${c.kind === 'parallel-directions' ? '\\parallel' : '\\nparallel'}\\overrightarrow{${g.segment(c.second)}}`,
          );
          break;
        case 'parallel-plane-directions':
          // The note states this weaker premise; only exclusion permits the strict formula below.
          g.plane(c.first);
          g.plane(c.second);
          break;
        case 'division':
          if (b.kind !== 'position.division-outside') throw Error('Unexpected division premise in position fragment');
          // The nonzero share is measured from the binding's in-plane endpoint, even for reversed evidence.
          g.add(`\\dfrac{\\overline{${g.segment([b.a, c.point])}}}{\\overline{${g.segment([b.a, b.b])}}}\\ne 0`);
          break;
        case 'line-plane-parallel':
          g.add(`${g.segment(c.line)}\\parallel (${g.plane(c.plane)})`);
          break;
        case 'planes-parallel':
          g.add(`(${g.plane(c.first)})\\parallel (${g.plane(c.second)})`);
          break;
        case 'line-position': {
          const first = g.segment(c.first),
            second = g.segment(c.second);
          if (c.value === 'parallel') g.add(`${first}\\parallel ${second}`);
          if (c.value === 'coincident') g.add(`(${first})=(${second})`);
          if (c.value === 'intersecting') g.add(`${first}\\cap ${second}=\\{${g.names.tex(c.point)}\\}`);
          if (c.value === 'skew') {
            g.add(`${first}\\cap ${second}=\\varnothing`);
            g.add(`${first}\\nparallel ${second}`);
          }
          break;
        }
        default:
          g.claim(c);
      }
    };
    math.premises(app).forEach(renderClaim);
    // The five direction premises and the explanatory sentence are already complete.
    if (b.kind !== 'position.plane-directions') app.outputs.forEach(renderClaim);
    if (b.kind === 'position.native-outside') g.contour(b.face);
    g.notes.push(tr(presentation.note));
    // Which vertex lies outside the plane is the difference between two such steps of one solution.
    const outside =
      b.kind === 'position.native-outside' ? app.outputs.flatMap((c) => (c.kind === 'not-in-plane' ? [g.names.plain(c.point)] : [])) : [];
    return g.finish(context.title || [tr(presentation.title), outside.join(', ')].filter(Boolean).join(': '));
  };
}
