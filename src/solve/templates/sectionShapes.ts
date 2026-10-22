/** Goal-independent fragments owned by checked polygon applications. */
import { polygonName } from '../../geometry/polygonKind';
import { tr } from '../../i18n/messages';
import { radToTex } from '../../math/format';
import { RAD_ONE, radAdd, radEq, radSign, type Rad } from '../../math/rad';
import { equalityChainTex } from '../helpers';
import type { Application, Claim, ProofSnapshot, ReplayedProof, SectionKindValue } from '../claim/types';
import { createMathNames } from './math';
import { directedEqualityTex, parallelRelationTex } from './parallelRelation';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';

/** Exact sums use at most two radical terms on each physical formula row. */
function valueFormula(symbol: string, value: Rad): string {
  if (value.terms.length <= 2) return `${symbol}=${radToTex(value)}`;
  const terms =
    value.terms[0].c.n < 0n && value.terms.some((term) => term.c.n > 0n)
      ? [...value.terms.filter((term) => term.c.n > 0n), ...value.terms.filter((term) => term.c.n < 0n)]
      : value.terms;
  const rows: string[] = [];
  for (let at = 0; at < terms.length; at += 2) {
    const chunk = radToTex({ terms: terms.slice(at, at + 2) });
    rows.push(at === 0 || chunk.startsWith('-') ? chunk : `+${chunk}`);
  }
  return `\\begin{aligned}${symbol}={}&${rows.join('\\\\&')}\\end{aligned}`;
}

const LABELS: Readonly<Record<SectionKindValue, string>> = {
  parallelogram: 'параллелограмм',
  rectangle: 'прямоугольник',
  rhombus: 'ромб',
  square: 'квадрат',
  'equilateral-triangle': 'равносторонний треугольник',
  'isosceles-triangle': 'равнобедренный треугольник',
  'isosceles-right-triangle': 'равнобедренный прямоугольный треугольник',
  trapezoid: 'трапеция',
  'right-trapezoid': 'прямоугольная трапеция',
  'isosceles-trapezoid': 'равнобедренная трапеция',
  'regular-polygon': 'правильный многоугольник',
  polygon: 'многоугольник',
};
/** Localized display name; proof snapshots retain the enum code. */
export const sectionKindLabel = (value: SectionKindValue, corners?: number): string =>
  value === 'polygon' && corners !== undefined ? polygonName(corners) : tr(LABELS[value]);

const REASONS = {
  parallelogram: 'Обе пары противоположных сторон выпуклого четырёхугольника параллельны.',
  rectangle: 'В параллелограмме достаточно одного прямого угла, чтобы все углы были прямыми.',
  rhombus: 'Параллелограмм с равными соседними сторонами или выпуклый четырёхугольник с четырьмя равными сторонами является ромбом.',
  'equilateral-triangle': 'Все три стороны треугольника равны.',
  'isosceles-triangle': 'Две стороны треугольника равны.',
  trapezoid:
    'Основания параллельны, а боковые стороны не параллельны: это доказано непосредственно либо следует из неравных оснований выпуклого четырёхугольника.',
  'right-trapezoid': 'В трапеции одна боковая сторона перпендикулярна основаниям.',
  'isosceles-trapezoid': 'Боковые стороны трапеции равны.',
} as const;
export function sectionShapesProfile(
  app: Application,
  _consumed: ReadonlyMap<string, ReadonlySet<number>>,
  proof?: ReplayedProof,
): number | null {
  switch (app.binding.kind) {
    case 'section.parallelogram':
    case 'section.diagonal-midpoints':
      return 2;
    case 'section.parallelogram-bimedian':
      return 3;
    case 'section.equal-length':
      return 9;
    case 'section.shape': {
      if (!proof) return 9;
      const premises = app.premises.map((ref) => proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output]);
      // Evidence prints at most one relation per premise; a measured sum occupies
      // one row per two radical terms. Equal-value grouping can only reduce this.
      return Math.max(
        1,
        // An unequal-bases trapezoid adds one row, the non-parallel legs.
        (app.binding.property === 'trapezoid' && !premises.some((claim) => claim.kind === 'not-parallel-directions') ? 1 : 0) +
          premises.reduce(
            (rows, claim) =>
              rows +
              (claim.kind === 'length-sq'
                ? Math.max(1, Math.ceil(claim.value.terms.length / 2))
                : [
                      'unequal-length',
                      'not-orthogonal-directions',
                      'equal-length',
                      'equal-directed-segments',
                      'parallel-directions',
                      'not-parallel-directions',
                      'orthogonal-directions',
                      'angle',
                    ].includes(claim.kind)
                  ? 1
                  : 0),
            0,
          ),
      );
    }
    case 'section.kind-goal': {
      if (app.binding.value === 'square') return 2;
      if (app.binding.value === 'equilateral-triangle') return 1;
      if (app.binding.value === 'regular-polygon') return 2;
      if (app.binding.value === 'trapezoid' && proof) {
        const claims = app.premises.map((ref) => proof.applications.find((a) => a.id === ref.app)!.outputs[ref.output]);
        if (claims.some((c) => c.kind === 'unequal-length') && claims.filter((c) => c.kind === 'not-orthogonal-directions').length === 2)
          return 4;
      }
      if (app.binding.value !== 'isosceles-triangle' || !proof) return 9;
      const groups = new Map<string, { value: Rad; count: number }>();
      let rows = 4;
      for (const ref of app.premises) {
        const claim = proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output];
        if (claim.kind === 'length-sq') {
          const key = radToTex(claim.value),
            previous = groups.get(key);
          groups.set(key, { value: claim.value, count: (previous?.count ?? 0) + 1 });
        } else if (claim.kind === 'angle') rows += Math.max(1, Math.ceil(claim.value.cosSquared.terms.length / 2));
        else if (
          [
            'unequal-length',
            'not-orthogonal-directions',
            'equal-length',
            'equal-directed-segments',
            'parallel-directions',
            'not-parallel-directions',
            'orthogonal-directions',
          ].includes(claim.kind)
        )
          rows++;
      }
      // The strict triangle tail prints the retained evidence, one unequal-side
      // relation and all three nonright exclusions. Match evidence()'s groups.
      for (const { value, count } of groups.values())
        for (let at = 0; at < count; at += 2)
          rows += value.terms.length <= 2 ? 1 : Math.ceil(value.terms.length / 2) + (at + 1 < count ? 1 : 0);
      return rows;
    }
    default:
      return null;
  }
}

export function createSectionShapesTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (sectionShapesProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw new Error('Section-shape fragment is outside its checked proof');
    const names = createMathNames(context.naming, context.onUse),
      { line, tex } = names;
    const b = app.binding,
      premises = math.premises(app);
    const segments: [string, string][] = [];
    const cycle = 'cycle' in b ? b.cycle : [];
    for (let i = 0; i < cycle.length; i++) {
      tex(cycle[i]);
      segments.push([cycle[i], cycle[(i + 1) % cycle.length]]);
    }
    const polygon = cycle.length <= 6 ? cycle.map(names.plain).join('') : `${names.plain(cycle[0])}…${names.plain(cycle.at(-1)!)}`;
    const lines: string[] = [],
      notes: string[] = [];
    const add = (value: string) => {
      if (!lines.includes(value)) lines.push(value);
    };
    const row = (value: string | null) => {
      if (value) add(value);
    };
    /** `rightAngles`: a perpendicularity of two lines through one point is stated as the right angle it makes, for the parallelogram that has it. */
    const evidence = (claims: readonly Claim[], rightAngles = false) => {
      const lengths = new Map<string, Extract<Claim, { kind: 'length-sq' }>[]>();
      for (const claim of claims) {
        if (claim.kind === 'length-sq') {
          const key = radToTex(claim.value);
          lengths.set(key, [...(lengths.get(key) ?? []), claim]);
        } else if (claim.kind === 'unequal-length') add(`${line(claim.first)}\\ne ${line(claim.second)}`);
        else if (claim.kind === 'not-orthogonal-directions') add(`${line(claim.first)}\\not\\perp ${line(claim.second)}`);
        else if (claim.kind === 'equal-length') add(`${line(claim.first)}=${line(claim.second)}`);
        else if (claim.kind === 'equal-directed-segments') row(directedEqualityTex(claim.first, claim.second, names, null));
        else if (claim.kind === 'parallel-directions') row(parallelRelationTex(claim.first, claim.second, names));
        else if (claim.kind === 'not-parallel-directions') add(`${line(claim.first)}\\nparallel ${line(claim.second)}`);
        else if (claim.kind === 'orthogonal-directions') {
          const corner = rightAngles ? claim.first.find((point) => claim.second.includes(point)) : undefined;
          if (corner === undefined) add(`${line(claim.first)}\\perp ${line(claim.second)}`);
          else {
            const first = claim.first.find((point) => point !== corner)!,
              second = claim.second.find((point) => point !== corner)!;
            add(`\\angle ${tex(first)}${tex(corner)}${tex(second)}=90^\\circ`);
          }
        } else if (claim.kind === 'angle') {
          const target = claim.target;
          if (target.kind === 'rays')
            add(valueFormula(`\\cos^2\\angle ${tex(target.first)}${tex(target.at)}${tex(target.second)}`, claim.value.cosSquared));
          else if (target.kind === 'lines')
            add(valueFormula(`\\cos^2\\angle(${line(target.first)},${line(target.second)})`, claim.value.cosSquared));
        }
      }
      for (const [value, group] of lengths)
        for (let i = 0; i < group.length; i += 2) {
          const symbols = group.slice(i, i + 2).map((claim) => `${line(claim.segment)}^2`);
          if (group[i].value.terms.length <= 2) add(equalityChainTex([...symbols, value]));
          else {
            if (symbols.length === 2) add(symbols.join('='));
            add(valueFormula(symbols[0], group[i].value));
          }
        }
    };
    const sameSegment = (a: readonly string[], b: readonly string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    const measured = (segment: readonly [string, string]) =>
      premises.find(
        (claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq' && sameSegment(claim.segment, segment),
      );
    const unequal = (first: readonly [string, string], second: readonly [string, string]) => {
      const a = measured(first),
        b = measured(second);
      if (!a || !b || radEq(a.value, b.value)) return false;
      add(`${line(first)}\\ne ${line(second)}`);
      return true;
    };
    const nonright = (at: number) => {
      const a = cycle[(at + cycle.length - 1) % cycle.length],
        b = cycle[at],
        c = cycle[(at + 1) % cycle.length];
      const x = measured([b, a]),
        y = measured([b, c]),
        z = measured([a, c]);
      if (x && y && z && !radEq(radAdd(x.value, y.value), z.value)) {
        add(`${line([b, a])}^2+${line([b, c])}^2\\ne ${line([a, c])}^2`);
        return true;
      }
      const angle = premises.find(
        (claim) =>
          claim.kind === 'angle' &&
          radSign(claim.value.cosSquared) > 0 &&
          ((claim.target.kind === 'rays' && claim.target.at === b && sameSegment([claim.target.first, claim.target.second], [a, c])) ||
            (claim.target.kind === 'lines' &&
              ((sameSegment(claim.target.first, [b, a]) && sameSegment(claim.target.second, [b, c])) ||
                (sameSegment(claim.target.second, [b, a]) && sameSegment(claim.target.first, [b, c]))))),
      );
      if (!angle) return false;
      add(`\\angle ${tex(a)}${tex(b)}${tex(c)}\\ne90^\\circ`);
      return true;
    };
    let title = tr('Свойства многоугольника');
    if (b.kind === 'section.parallelogram') {
      title = `${tr('Признак параллелограмма')}: ${polygon}`;
      const [a, b0, c, d] = b.cycle;
      if (
        premises.some(
          (claim) => claim.kind === 'equal-directed-segments' || (claim.kind === 'directed-scale' && radEq(claim.scale, RAD_ONE)),
        )
      ) {
        row(directedEqualityTex([a, b0], [d, c], names, null));
        row(directedEqualityTex([a, d], [b0, c], names, null));
        notes.push(
          tr(
            'Равные сонаправленные противоположные стороны невырожденного четырёхугольника определяют параллелограмм; обе пары его противоположных сторон равны и параллельны.',
          ),
        );
      } else {
        add(`${line([a, b0])}\\parallel ${line([c, d])}`);
        add(`${line([b0, c])}\\parallel ${line([d, a])}`);
        notes.push(tr(REASONS.parallelogram));
      }
    } else if (b.kind === 'section.equal-length') {
      title = `${tr('Равные отрезки')}: ${names.plainLine(...b.first)}, ${names.plainLine(...b.second)}`;
      evidence(premises);
      add(`${line(b.first)}=${line(b.second)}`);
      segments.push([...b.first], [...b.second]);
      notes.push(tr('Положительные длины равны, если равны их квадраты; равные направленные отрезки также имеют равные длины.'));
    } else if (b.kind === 'section.diagonal-midpoints') {
      title = `${tr('Диагонали параллелограмма')}: ${polygon}`;
      const [a, b0, c, d] = b.cycle;
      add(`${line([a, b.point])}=${line([b.point, c])}`);
      add(`${line([b0, b.point])}=${line([b.point, d])}`);
      segments.push([a, c], [b0, d]);
      notes.push(
        tr('Диагонали параллелограмма делятся точкой пересечения пополам. Середина одной диагонали поэтому является серединой другой.'),
      );
    } else if (b.kind === 'section.parallelogram-bimedian') {
      title = tr('Центр и середины противоположных сторон');
      const [a, b0, c, d] = b.cycle;
      add(`${line([a, b.first])}=${line([b.first, b0])},\\quad ${line([c, b.second])}=${line([b.second, d])}`);
      add(`${line([a, b.centre])}=${line([b.centre, c])}`);
      add(`${tex(b.centre)}\\in ${line([b.first, b.second])},\\quad ${line([b.first, b.centre])}=${line([b.centre, b.second])}`);
      segments.push([a, c], [b.first, b.second]);
      notes.push(
        tr(
          'Центральная симметрия параллелограмма переводит противоположные стороны и их середины друг в друга. Поэтому центр диагоналей является серединой отрезка между этими серединами.',
        ),
      );
    } else if (b.kind === 'section.shape') {
      title = `${tr(LABELS[b.property])}: ${polygon}`;
      evidence(premises, b.property === 'rectangle');
      if (b.property === 'trapezoid' && cycle.length === 4 && !premises.some((claim) => claim.kind === 'not-parallel-directions')) {
        // Unequal parallel bases of a convex quadrilateral leave the legs non-parallel; the row states that conclusion.
        const sides = cycle.map((point, i) => [point, cycle[(i + 1) % 4]] as const);
        for (const claim of premises) {
          if (claim.kind !== 'parallel-directions') continue;
          const at = sides.findIndex((side) => sameSegment(side, claim.first) || sameSegment(side, claim.second));
          if (
            at < 0 ||
            !(sameSegment(sides[at], claim.first)
              ? sameSegment(sides[(at + 2) % 4], claim.second)
              : sameSegment(sides[(at + 2) % 4], claim.first))
          )
            continue;
          add(`${line(sides[(at + 1) % 4])}\\nparallel ${line(sides[(at + 3) % 4])}`);
          break;
        }
      }
      notes.push(tr(REASONS[b.property]), tr('{{0}} — {{1}}.', [polygon, tr(LABELS[b.property])]));
    } else if (b.kind === 'section.kind-goal') {
      title = `${tr('Вид сечения')}: ${polygon}`;
      if (b.value === 'regular-polygon' && premises.some((claim) => claim.kind === 'regular-polygon')) {
        add(`s_i=s_1,\\quad 2\\le i\\le ${cycle.length}`);
        add(`\\alpha_i=\\alpha_1,\\quad 2\\le i\\le ${cycle.length}`);
        notes.push(
          tr('Здесь sᵢ — длина i-й стороны, αᵢ — внутренний угол. Доказанный контур сечения совпадает с этим правильным многоугольником.'),
        );
      } else if (b.value === 'regular-polygon') {
        add(`s_i=s_1,\\quad 2\\le i\\le ${cycle.length}`);
        const shortDiagonals = premises.some((claim) => claim.kind === 'length-sq' || claim.kind === 'equal-length');
        const hasAngles = premises.some((claim) => claim.kind === 'angle');
        if (hasAngles) add(`\\alpha_i=\\alpha_1,\\quad 2\\le i\\le ${cycle.length}`);
        else if (shortDiagonals) add(`d_i=d_1,\\quad 2\\le i\\le ${cycle.length}`);
        notes.push(
          tr(
            'Здесь sᵢ — длина i-й стороны, dᵢ — длина диагонали между вершинами i и i+2, αᵢ — внутренний угол. Равные стороны и равные короткие диагонали дают равные углы по теореме косинусов.',
          ),
        );
      } else evidence(premises);
      if (b.value === 'polygon') {
        const sides = cycle.map((point, i) => [point, cycle[(i + 1) % cycle.length]] as const);
        outer: for (let first = 0; first < sides.length; first++)
          for (let second = first + 1; second < sides.length; second++) if (unequal(sides[first], sides[second])) break outer;
        notes.push(tr('Неравные стороны исключают правильный многоугольник.'));
      }
      if (b.value === 'rectangle' || b.value === 'parallelogram') {
        for (let i = 0; i < cycle.length; i++)
          if (unequal([cycle[i], cycle[(i + 1) % cycle.length]], [cycle[(i + 1) % cycle.length], cycle[(i + 2) % cycle.length]])) break;
      }
      if (b.value === 'rhombus' || b.value === 'parallelogram') for (let at = 0; at < cycle.length; at++) if (nonright(at)) break;
      if (b.value === 'isosceles-triangle') {
        for (let i = 0; i < 3; i++) if (unequal([cycle[i], cycle[(i + 1) % 3]], [cycle[(i + 1) % 3], cycle[(i + 2) % 3]])) break;
        for (let at = 0; at < 3; at++) nonright(at);
      }
      if (b.value === 'trapezoid') {
        for (let base = 0; base < 2; base++) {
          const first: readonly [string, string] = [cycle[base], cycle[(base + 1) % 4]],
            second: readonly [string, string] = [cycle[base + 2], cycle[(base + 3) % 4]];
          if (
            !premises.some(
              (claim) =>
                claim.kind === 'parallel-directions' &&
                ((sameSegment(claim.first, first) && sameSegment(claim.second, second)) ||
                  (sameSegment(claim.second, first) && sameSegment(claim.first, second))),
            )
          )
            continue;
          unequal([cycle[(base + 1) % 4], cycle[(base + 2) % 4]], [cycle[(base + 3) % 4], cycle[base]]);
          nonright(base);
          nonright((base + 1) % 4);
          break;
        }
      }
      if (b.value === 'equilateral-triangle') add(equalityChainTex(cycle.map((p, i) => line([p, cycle[(i + 1) % cycle.length]]))));
      if (b.value === 'square') {
        add(`${line([cycle[0], cycle[1]])}=${line([cycle[1], cycle[2]])}`);
        add(`${line([cycle[0], cycle[1]])}\\perp ${line([cycle[1], cycle[2]])}`);
      }
      notes.push(tr('{{0}} — {{1}}.', [polygon, sectionKindLabel(b.value, cycle.length)]));
      if (b.value === 'rectangle') notes.push(tr('Неравные соседние стороны исключают квадрат.'));
      if (b.value === 'rhombus') notes.push(tr('Непрямой угол исключает квадрат.'));
      if (b.value === 'parallelogram') notes.push(tr('Неравные соседние стороны исключают ромб, а непрямой угол — прямоугольник.'));
      if (b.value === 'isosceles-triangle')
        notes.push(tr('Неравные стороны исключают равносторонний треугольник; проверка углов или квадратов сторон исключает прямой угол.'));
      if (b.value === 'isosceles-right-triangle') notes.push(tr('Две стороны равны и один угол прямой.'));
      if (b.value === 'trapezoid') notes.push(tr('Боковые стороны не равны и ни одна из них не перпендикулярна основаниям.'));
      if (b.value === 'right-trapezoid')
        notes.push(tr('У прямоугольной трапеции с непараллельными боковыми сторонами эти стороны не равны.'));
      if (b.value === 'isosceles-trapezoid') notes.push(tr('Равные непараллельные боковые стороны исключают прямой угол.'));
    }
    // Named evidence carriers also need cues even when a reference diagonal lies outside the outline.
    for (const claim of premises) {
      if (claim.kind === 'length-sq') segments.push([...claim.segment]);
      if (
        claim.kind === 'equal-length' ||
        claim.kind === 'equal-directed-segments' ||
        claim.kind === 'parallel-directions' ||
        claim.kind === 'not-parallel-directions' ||
        claim.kind === 'orthogonal-directions'
      )
        segments.push([...claim.first], [...claim.second]);
      if (claim.kind === 'angle' && claim.target.kind === 'rays')
        segments.push([claim.target.at, claim.target.first], [claim.target.at, claim.target.second]);
    }
    for (const segment of segments) segment.forEach(tex);
    const uniqueSegments = [...new Map(segments.map((segment) => [JSON.stringify([...segment].sort()), segment])).values()];
    return { title, lines, notes, segments: uniqueSegments, planes: [], uses: names.uses() };
  };
}
