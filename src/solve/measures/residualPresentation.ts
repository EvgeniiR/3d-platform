/** Complete school stages for native centroid ratios and symmetry-plane triangles. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import { radDiv, radEq, radFromInt } from '../../math/rad';
import { quotientSubstitutionTex, substitutedTerm } from '../helpers';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import type { Application, Claim, LineRef, ReplayedProof } from '../claim/types';
import { createMathNames, type MathApplicationContext, type MathFragment } from '../templates/math';

type Kind = 'centroid-ratio' | 'hexagon-axis' | 'tetrahedron-medians';
interface Assembly {
  readonly kind: Kind;
  readonly stages: readonly (readonly Application[])[];
  readonly initialMedians: readonly Application[];
}
const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

/** Only the complete, independently replayed ancestry of the named consumers can share these stages. */
export function residualMeasureAssembly(proof: ReplayedProof): Assembly | null {
  const apps = proof.applications,
    archive = new Map(apps.map((app) => [app.id, app])),
    root = archive.get(proof.root.app);
  if (!root || apps.some((app) => app.rule !== app.binding.kind)) return null;
  const parents = (app: Application) => app.premises.map((ref) => archive.get(ref.app));
  if (
    apps.some((app) =>
      app.premises.some(
        (ref) => !archive.get(ref.app)?.outputs[ref.output] || factKey(archive.get(ref.app)!.outputs[ref.output]) !== ref.fact,
      ),
    )
  )
    return null;
  let kind: Kind;
  let consumers: readonly (readonly Application[])[];
  let allowed: readonly string[];
  let initialMedians: readonly Application[] = [];
  if (root.binding.kind === 'measure.ratio-scale') {
    const thales = parents(root)[0];
    if (thales?.binding.kind !== 'section.thales-converse') return null;
    const apex = thales.binding.apex,
      medians = parents(thales).filter((app) => app?.binding.kind === 'centre.triangle-median');
    if (
      root.premises.length !== 1 ||
      thales?.binding.kind !== 'section.thales-converse' ||
      medians?.length !== 2 ||
      !medians.every((app) => app?.binding.kind === 'centre.triangle-median' && app.binding.midpoint === apex) ||
      apps.filter((app) => app.binding.kind === 'construction.midpoint').length !== 1 ||
      apps.flatMap((app) => app.introduces).length !== 1
    )
      return null;
    const third = radDiv(radFromInt(1), radFromInt(3))!,
      scale = thales.outputs.find((claim) => claim.kind === 'directed-scale');
    if (!scale || !radEq(scale.scale, third)) return null;
    kind = 'centroid-ratio';
    consumers = [parents(thales).filter((app): app is Application => !!app), [thales], [root]];
    allowed = [
      'source.admit',
      'construction.midpoint',
      'centre.triangle-median',
      'incidence.definition',
      'incidence.affine',
      'position.native-outside',
      'incidence.noncollinear-plane',
      'section.thales-converse',
      'measure.ratio-scale',
    ];
    if (
      apps.some((app) => app.binding.kind === 'source.admit' && (app.outputs.length !== 1 || app.outputs[0].kind !== 'triangle-centroid'))
    )
      return null;
  } else if (root.binding.kind === 'area.base-altitude') {
    const rootBinding = root.binding,
      metric = parents(root).filter((app) => app?.outputs.some((claim) => claim.kind === 'length-sq')),
      pythagoras = metric.find((app) => app?.binding.kind === 'metric.pythagoras'),
      altitude = metric.find((app) => app?.binding.kind === 'metric.isosceles-altitude');
    if (pythagoras?.binding.kind === 'metric.pythagoras') {
      const chords = parents(pythagoras).filter((app) => app?.binding.kind === 'regular.side-altitude'),
        centres = apps.filter((app) => app.binding.kind === 'regular.centre');
      if (
        apps.filter((app) => app.binding.kind === 'metric.pythagoras').length !== 1 ||
        apps.filter((app) => app.binding.kind === 'regular.side-altitude').length !== 1 ||
        chords.length !== 2 ||
        chords[0] !== chords[1] ||
        chords[0]?.binding.kind !== 'regular.side-altitude' ||
        chords[0].binding.cycle.length !== 6 ||
        centres.length !== 1 ||
        centres[0].binding.kind !== 'regular.centre' ||
        centres[0].binding.centre !== rootBinding.foot ||
        apps.flatMap((app) => app.introduces).length !== 1
      )
        return null;
      kind = 'hexagon-axis';
      consumers = [parents(root).filter((app): app is Application => !!app), [root]];
      allowed = [
        'source.admit',
        'definition.regular-base',
        'construction.midpoint',
        'regular.centre',
        'pyramid.height-direction',
        'pyramid.stated-height',
        'incidence.definition',
        'incidence.affine',
        'incidence.line-in-plane',
        'perpendicular.plane-direction',
        'regular.side-altitude',
        'metric.pythagoras',
        'area.base-altitude',
      ];
    } else if (altitude?.binding.kind === 'metric.isosceles-altitude') {
      const altitudeVertex = altitude.binding.vertex;
      const pair = parents(altitude).filter((app) => app?.binding.kind === 'metric.isosceles-altitude');
      const [first, second] = pair;
      if (
        pair.length !== 2 ||
        !first ||
        !second ||
        first === second ||
        first.binding.kind !== 'metric.isosceles-altitude' ||
        second.binding.kind !== 'metric.isosceles-altitude' ||
        first.binding.midpoint !== altitudeVertex ||
        second.binding.midpoint !== altitudeVertex ||
        !same([first.binding.a, first.binding.b], [second.binding.a, second.binding.b]) ||
        !same([first.binding.vertex, second.binding.vertex], [altitude.binding.a, altitude.binding.b]) ||
        ![first, second].every((app) => parents(app).every((parent) => parent?.binding.kind === 'source.admit')) ||
        apps.filter((app) => app.binding.kind === 'metric.isosceles-altitude').length !== 3 ||
        apps.flatMap((app) => app.introduces).length !== 1
      )
        return null;
      kind = 'tetrahedron-medians';
      initialMedians = [first, second];
      consumers = [initialMedians, [altitude], [root]];
      allowed = [
        'source.admit',
        'construction.midpoint',
        'incidence.definition',
        'incidence.affine',
        'metric.isosceles-altitude',
        'area.base-altitude',
      ];
    } else return null;
  } else return null;
  if (apps.some((app) => !allowed.includes(app.rule))) return null;
  const owners = new Map<string, number>();
  const visit = (app: Application, stage: number) => {
    if (owners.has(app.id)) return;
    owners.set(app.id, stage);
    parents(app).forEach((parent) => parent && visit(parent, stage));
  };
  consumers.forEach((group, stage) => group.forEach((app) => visit(app, stage)));
  if (owners.size !== apps.length) return null;
  return { kind, initialMedians, stages: consumers.map((_, stage) => apps.filter((app) => owners.get(app.id) === stage)) };
}

export function residualMeasureRows(app: Application, proof: ReplayedProof): number | null {
  if (!proof.applications.includes(app)) throw Error('Residual measure application is outside its checked proof');
  const assembly = residualMeasureAssembly(proof);
  if (!assembly) return null;
  const b = app.binding;
  if (b.kind === 'source.admit') return null;
  if (assembly.kind === 'centroid-ratio') {
    if (b.kind === 'construction.midpoint' || b.kind === 'centre.triangle-median') return 1;
    if (b.kind === 'incidence.noncollinear-plane') return 3;
    if (['incidence.definition', 'incidence.affine', 'position.native-outside'].includes(b.kind)) return 0;
  }
  if (assembly.kind === 'hexagon-axis') {
    if (b.kind === 'construction.midpoint' || b.kind === 'pyramid.stated-height' || b.kind === 'perpendicular.plane-direction') return 1;
    if (b.kind === 'regular.side-altitude') return 2;
    if (b.kind === 'metric.pythagoras') return 3;
    if (
      [
        'definition.regular-base',
        'regular.centre',
        'pyramid.height-direction',
        'incidence.definition',
        'incidence.affine',
        'incidence.line-in-plane',
      ].includes(b.kind)
    )
      return 0;
  }
  if (assembly.kind === 'tetrahedron-medians' && b.kind === 'metric.isosceles-altitude')
    return assembly.initialMedians.includes(app) ? 4 : 5;
  return null;
}

export function compactResidualMeasureFragment(
  app: Application,
  context: MathApplicationContext,
  fragment: MathFragment,
  proof: ReplayedProof,
): MathFragment {
  if (!proof.applications.includes(app)) throw Error('Residual measure application is outside its checked proof');
  const assembly = residualMeasureAssembly(proof);
  if (!assembly) return fragment;
  const names = createMathNames(context.naming, context.onUse),
    b = app.binding,
    make = (lines: readonly string[], notes: readonly string[] = [], title = fragment.title): MathFragment => ({
      ...fragment,
      lines,
      notes,
      title,
    });
  if (assembly.kind === 'centroid-ratio') {
    if (b.kind === 'source.admit') return make([]);
    if (b.kind === 'construction.midpoint')
      return make(
        [`${names.line([b.a, b.point])}=${names.line([b.point, b.b])},\\quad ${names.tex(b.point)}\\in ${names.line([b.a, b.b])}`],
        fragment.notes,
      );
    if (b.kind === 'centre.triangle-median')
      return make(
        [
          `${names.tex(b.centre)}\\in ${names.line([b.triangle[0], b.midpoint])},\\quad ${names.line([b.triangle[0], b.centre])}:${names.line([b.centre, b.midpoint])}=2:1`,
        ],
        [tr('Даны центроиды граней. Каждый лежит на медиане к доказанной середине стороны и делит её в отношении 2:1 от вершины.')],
      );
    if (b.kind === 'incidence.noncollinear-plane')
      return make(fragment.lines, [
        tr(
          'Вершина выпуклого многогранника вне грани лежит вне её плоскости. Прямая через две точки этой плоскости не содержит такую вершину.',
        ),
      ]);
    if (['incidence.definition', 'incidence.affine', 'position.native-outside'].includes(b.kind)) return make([]);
  }
  if (assembly.kind === 'hexagon-axis') {
    if (b.kind === 'construction.midpoint')
      return make(
        [`${names.line([b.a, b.point])}=${names.line([b.point, b.b])}`],
        [
          tr(
            'Обозначим {{0}} середину большой диагонали — центр основания. Высота правильной пирамиды проходит через этот центр и перпендикулярна любой прямой основания.',
            [names.plain(b.point)],
          ),
        ],
      );
    if (b.kind === 'regular.side-altitude') {
      const side = app.premises
        .map((ref) => proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output])
        .find((claim) => claim.kind === 'length-sq')!;
      return make(
        [
          `${names.line([b.vertex, b.foot])}\\perp ${names.line(b.side)}`,
          `${names.line([b.vertex, b.foot])}^{2}=3\\cdot ${names.line(b.side)}^{2}=3\\cdot ${radToTex(side.value)}=${radToTex(app.outputs.find((claim) => claim.kind === 'length-sq')!.value)}`,
        ],
        [
          tr(
            'Разбиение шестиугольника на равносторонние треугольники даёт указанную перпендикулярность и квадрат короткой диагонали 3a². Далее применяем Пифагора.',
          ),
        ],
      );
    }
    if (b.kind === 'metric.pythagoras') {
      const lengths = app.premises
          .map((ref) => proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output])
          .filter((claim) => claim.kind === 'length-sq'),
        value = app.outputs.find((claim) => claim.kind === 'length-sq')!;
      return make([
        `${names.line([b.a, b.b])}^{2}=${names.line([b.at, b.a])}^{2}+${names.line([b.at, b.b])}^{2}`,
        `${names.line([b.a, b.b])}^{2}=${lengths.map((claim) => radToTex(claim.value)).join('+')}=${radToTex(value.value)}`,
        `${names.line([b.a, b.b])}=${rootValue(value.value).tex}`,
      ]);
    }
    if (b.kind === 'pyramid.stated-height') return make(fragment.lines);
    if (
      b.kind === 'perpendicular.plane-direction' ||
      [
        'definition.regular-base',
        'regular.centre',
        'pyramid.height-direction',
        'incidence.definition',
        'incidence.affine',
        'incidence.line-in-plane',
      ].includes(b.kind)
    )
      return make([]);
  }
  if (assembly.kind === 'tetrahedron-medians' && b.kind === 'metric.isosceles-altitude') {
    const archive = new Map(proof.applications.map((app) => [app.id, app])),
      lengths = app.premises
        .map((ref) => archive.get(ref.app)!.outputs[ref.output])
        .filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq'),
      arm = lengths.find((claim) => same(claim.segment, [b.vertex, b.a]))!,
      base = lengths.find((claim) => same(claim.segment, [b.a, b.b]))!,
      value = app.outputs.find((claim) => claim.kind === 'length-sq')!,
      altitude = names.line([b.vertex, b.midpoint]);
    return make(
      [
        ...(!assembly.initialMedians.includes(app)
          ? [`${names.line([b.vertex, b.a])}^{2}=${radToTex(arm.value)}=${names.line([b.vertex, b.b])}^{2}`]
          : []),
        `${names.line([b.a, b.midpoint])}=${names.line([b.midpoint, b.b])}=\\dfrac{${names.line([b.a, b.b])}}2`,
        `${altitude}\\perp ${names.line([b.a, b.b])}`,
        `${altitude}^{2}=${names.line([b.vertex, b.a])}^{2}-\\dfrac{${names.line([b.a, b.b])}^{2}}4`,
        `${altitude}=\\sqrt{${radToTex(arm.value)}-${quotientSubstitutionTex([substitutedTerm(base.value)], ['4'])}}=${rootValue(value.value).tex}`,
      ],
      fragment.notes,
      assembly.initialMedians.includes(app)
        ? tr('Высоты {{0}}', [
            assembly.initialMedians
              .map((median) =>
                median.binding.kind === 'metric.isosceles-altitude' ? names.plainLine(median.binding.vertex, median.binding.midpoint) : '',
              )
              .join(', '),
          ])
        : tr('Высота равнобедренного треугольника {{0}}', [[b.vertex, b.a, b.b].map(names.plain).join('')]),
    );
  }
  return fragment;
}
