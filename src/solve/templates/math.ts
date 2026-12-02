import { createPyramidAltitudeTemplate } from './pyramidAltitude';
import { needsLengthEvaluation } from '../claim/compoundWork';
import { directedScaleValue } from '../rules/sectionRatios';
import { tetrahedronEdges } from '../claim/sectionTruth';
import { inverseBoxFragment, inverseBoxRows } from './inverseDimensions';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
/** Goal-independent mathematical fragments from independently checked applications. */
import { tr } from '../../i18n/messages';
import { displayName, escapeName, exactValue, radToPlain, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radAsRat, radDiv, radEq, radFromInt, radMul, radSign, radSub, type Rad } from '../../math/rad';
import type {
  Application,
  Claim,
  LineRef,
  NamingContext,
  PointId,
  ProofSnapshot,
  RenderPlan,
  ReplayedProof,
  Triple,
  Tetra,
} from '../claim/types';
import { equalityChainTex, productSubstitutionTex, ratioSubstitutionTex } from '../helpers';
import { planeWritingOrder, writtenOrderOf } from '../claim/planes';
import { consumedSlots } from '../claim/replay';
import { boxEdgesNote, boxFacesNote, isCubeFigure } from '../boxWording';
import { perpendicularPlaneReason } from '../claim/schoolProofNames';

export { consumedSlots };

type RenderBlock = RenderPlan['blocks'][number];

export interface MathFragment {
  /** Resulting block title; an existing title retains precedence for optional application titles. */
  readonly title: string;
  readonly lines: readonly string[];
  readonly notes: readonly string[];
  readonly segments: readonly LineRef[];
  readonly planes: readonly string[];
  readonly uses: readonly PointId[];
}
export interface MathTemplateOptions {
  /** A family can use a concise symbol for its actual semantic distance goal. */
  readonly distanceLabel?: (point: PointId, plane: string, names: { tex(id: PointId): string; plane(id: string): string }) => string;
}
export interface MathApplicationContext {
  readonly block: RenderBlock;
  readonly naming: NamingContext;
  readonly title?: string;
  /** Lets assembly preserve the order of names also used by its narrative overrides. */
  readonly onUse?: (point: PointId) => void;
  /** Optional foot-construction title and right-triangle-altitude explanation. */
  readonly presentation?: {
    readonly title?: () => string;
    readonly note?: () => string;
    /** Each calculation takes one row fewer (the root rides on the substitution, the half side on the letters): the step would not fit otherwise. */
    readonly compactCalculations?: boolean;
    /** A preceding checked paragraph establishes this triangle's altitude and its foot on the base line. */
    readonly establishedAltitude?: boolean;
    /** The same paragraph already prints the checked equal side lengths used by this theorem. */
    readonly establishedEqualSides?: boolean;
    /** Checked radii with the same value share the concluding length equality. */
    readonly equalRadiusSegments?: readonly LineRef[];
  };
}

/** Physical row envelopes of the mathematical forms, independent of metric values and labels. */
export function formulaProfile(app: Application, needed: ReadonlyMap<string, ReadonlySet<number>>): number {
  const binding = app.binding;
  if (binding.kind === 'regular.radius') {
    const outputs = app.outputs.filter((_, index) => needed.get(app.id)?.has(index));
    const radius = outputs.some((claim) => claim.kind === 'length-sq' && claim.segment.includes(binding.vertex));
    // Without a consumed radius the renderer prints the side-midpoint rows, whichever of its outputs is used.
    if (!radius && binding.sideMidpoint) return binding.cycle.length === 4 ? 3 : 4;
    const inradius =
      !!binding.sideMidpoint && outputs.some((claim) => claim.kind === 'length-sq' && claim.segment.includes(binding.sideMidpoint!));
    return (radius ? (binding.cycle.length === 6 ? 1 : 3) : 0) + (inradius ? 4 : 0);
  }
  switch (binding.kind) {
    case 'relation.hypotenuse-comparison':
      return 4;
    case 'relation.isosceles-nonorthogonal':
      return 3;
    case 'relation.scaled-lengths-unequal':
      return 3;
    case 'relation.pythagoras-exclusion':
      return 2;
    case 'relation.equidistant-axis':
      return 3;
    case 'relation.plane-nonorthogonal':
      return 5;
    case 'relation.nonorthogonal-transfer':
      return 3;
    case 'relation.divided-chords-unequal':
      return 7;
    case 'recognition.regular-tetrahedron':
      return 1;
    case 'construction.midpoint':
    case 'construction.division':
    case 'pyramid.height-direction':
    case 'pyramid.stated-apothem':
    case 'pyramid.stated-height':
    case 'perpendicular.two-directions':
    case 'distance.perpendicular':
    case 'distance.from-foot':
    case 'distance.zero':
    case 'incidence.normal-projection':
      return 1;
    case 'construction.foot-line':
    case 'construction.foot-plane':
    case 'projection.foot-plane':
      return 2;
    case 'regular.side-altitude':
      return app.outputs.some((claim, index) => claim.kind === 'length-sq' && needed.get(app.id)?.has(index)) ? 4 : 1;
    case 'inverse.box-edge':
      return inverseBoxRows(app);
    case 'metric.pythagoras':
    case 'metric.pythagoras-leg':
      return 3;
    case 'metric.right-triangle-altitude':
      return 4;
    case 'pyramid.apothem-height':
      return 9;
    case 'area.heron':
      return 7;
    case 'area.right-triangle':
    case 'area.equilateral':
      return 3;
    case 'area.base-altitude':
      return 4;
    case 'square.diagonal-directions':
    case 'square.diagonals':
      return app.outputs.filter((_, index) => needed.get(app.id)?.has(index)).length;
    case 'area.edge-scale':
      return app.outputs.filter((_, index) => needed.get(app.id)?.has(index)).length * 3;
    case 'area.common-angle':
      return 3;
    case 'volume.base-height':
    case 'distance.from-volume':
      return 4;
    case 'volume.trirectangular':
      return 5;
    case 'volume.affine-scale':
    case 'distance.affine-scale':
    case 'distance.share-scale':
      return 3;
    case 'parallel.midpoint-transfer':
      return 2;
    case 'parallel.perpendicular-transfer':
    case 'distance.parallel-line':
      return 2;
    case 'metric.equal-segment':
      return 2;
    case 'distance.central-symmetry':
      return 3;
    case 'distance.equal-transfer':
      return 2;
    default:
      return 0;
  }
}

/** `p : q` for the two parts of a segment when a rational share cuts it strictly inside. */
export function partsRatio(part: Rad): string | null {
  const share = radAsRat(part);
  return share && share.n > 0n && share.n < share.d ? `${share.n} : ${share.d - share.n}` : null;
}
/** Where the point at share `t` of the segment from `a` to `b` stands on its line, in words. */
export function divisionPlace(t: Rad, a: string, b: string): string {
  if (radSign(t) < 0) return tr('за точкой {{0}}', [a]);
  if (radSign(radSub(RAD_ONE, t)) < 0) return tr('за точкой {{0}}', [b]);
  return tr('между {{0}} и {{1}}', [a, b]);
}
/** A given division point stated by the ratio of segments, never by a signed share. */
function divisionGivenNote(
  claim: Extract<Claim, { kind: 'division' }>,
  plain: (id: PointId) => string,
  plainLine: (a: PointId, b: PointId) => string,
): string {
  const { point, a, b, t } = claim;
  if (radEq(t, radDiv(radFromInt(1), radFromInt(2))!)) return tr('{{0}} — середина {{1}} по условию.', [plain(point), plainLine(a, b)]);
  if (radSign(t) === 0 || radEq(t, RAD_ONE))
    return tr('Точка {{0}} совпадает с концом {{1}} по условию.', [plain(point), plain(radSign(t) === 0 ? a : b)]);
  const ratio = partsRatio(t);
  if (ratio)
    return tr('Точка {{0}} делит {{1}} в отношении {{2}} : {{3}} = {{4}} по условию.', [
      plain(point),
      plainLine(a, b),
      plainLine(a, point),
      plainLine(point, b),
      ratio,
    ]);
  return tr('Точка {{0}} лежит на прямой {{1}} {{2}}, и {{3}} : {{1}} = {{4}} по условию.', [
    plain(point),
    plainLine(a, b),
    divisionPlace(t, plain(a), plain(b)),
    plainLine(a, point),
    radToPlain(radAbs(t)),
  ]);
}

/** The share of a step's note one reason may take before it stops naming its objects. */
const REASON_BUDGET = 100;

/** One naming collector for ordinary fragments and extension-rule fragments. */
export function createMathNames(naming: NamingContext, onUse?: (point: PointId) => void) {
  const used = new Set<PointId>();
  const use = (id: PointId) => {
    used.add(id);
    onUse?.(id);
  };
  const plain = (id: PointId) => {
    use(id);
    return displayName(naming.point(id).name);
  };
  const tex = (id: PointId) => {
    use(id);
    return escapeName(naming.point(id).name);
  };
  const line = (ids: LineRef) => ids.map(tex).join('');
  const plainLine = (a: PointId, b: PointId) => plain(a) + plain(b);
  const label = (id: string, point: (id: PointId) => string, parallel: string) => {
    const ref = naming.planeRef(id),
      def = readPlaneRef(ref);
    if (typeof def === 'string') throw new Error('Invalid semantic plane');
    const text = formatPlane(
      def,
      { point, line: (a, b) => point(a) + point(b), plane: (ids) => ids.map(point).join('') },
      'field',
      parallel,
    );
    // A plane given by a parallel brings its own parentheses; every caller puts the plane in parentheses itself.
    return def.form === 'points' ? text : text.replace(/^\((.*)\)$/s, '$1');
  };
  const plane = (id: string) => label(id, tex, '\\parallel');
  const plainPlane = (id: string) => label(id, plain, '∥');
  return { plain, tex, line, plainLine, plane, plainPlane, uses: () => [...used] };
}

/**
 * A substituted formula ends with its value: the class reads `OD^{2}=36-12=24` and checks the
 * subtraction on the board instead of trusting the root that follows.
 */
function closedOn(substituted: string, value: string): string {
  return substituted.endsWith(`=${value}`) ? substituted : `${substituted}=${value}`;
}

/**
 * The squared radius of a square from its side: `\\dfrac{a^{2}}2` with the squared side put in. When that quotient is
 * the value itself (`\\dfrac92`) nothing would be calculated on the line, so a whole side is written under its square.
 */
function squareRadiusSubstitution(radius: string, sideSquared: Rad, value: string): string {
  const substituted = ratioSubstitutionTex([exactValue(sideSquared)], exactValue(radFromInt(2)));
  const side = rootValue(sideSquared).tex;
  return substituted === value && /^\d+$/.test(side) ? `${radius}^{2}=\\dfrac{${side}^{2}}2` : `${radius}^{2}=${substituted}`;
}

/** All values come from the checked proof; no scene metric is admitted by presentation. */
export function createMathTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, options: MathTemplateOptions = {}) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const consumed = consumedSlots(proof);
  const pyramidAltitude = createPyramidAltitudeTemplate(snapshot, proof, {
    premises: (app) => app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
  });
  const neededOutputs = (app: ReplayedProof['applications'][number]) => app.outputs.filter((_, index) => consumed.get(app.id)?.has(index));
  const lengths = proof.applications
    .flatMap((app) => app.outputs)
    .filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
  function squared(a: PointId, b: PointId): Rad {
    const found = lengths.find((claim) => claim.segment.includes(a) && claim.segment.includes(b));
    if (!found) throw new Error('Math template needs checked squared-length evidence');
    return found.value;
  }
  const sameVertices = (first: readonly string[], second: readonly string[]) =>
    first.length === second.length && first.every((id) => second.includes(id));
  const areaValue = (ids: Triple): Rad => {
    const claim = proof.applications
      .flatMap((app) => app.outputs)
      .find(
        (claim): claim is Extract<Claim, { kind: 'triangle-area-sq' }> =>
          claim.kind === 'triangle-area-sq' && sameVertices(claim.triangle, ids),
      );
    if (!claim) throw new Error('Template needs checked triangle area');
    return claim.value;
  };
  const volumeValue = (ids: Tetra): Rad => {
    const claim = proof.applications
      .flatMap((app) => app.outputs)
      .find(
        (claim): claim is Extract<Claim, { kind: 'tetra-volume-sq' }> => claim.kind === 'tetra-volume-sq' && sameVertices(claim.tetra, ids),
      );
    if (!claim) throw new Error('Template needs checked tetrahedron volume');
    return claim.value;
  };
  function cueOutputs(app: Application, block: RenderBlock) {
    const localSlots = new Map<string, Set<number>>();
    for (const ref of [
      ...block.applications.flatMap((app) => app.premises),
      ...(block.applications.some((app) => app.id === proof.root.app) ? [proof.root] : []),
    ]) {
      const slots = localSlots.get(ref.app) ?? new Set<number>();
      slots.add(ref.output);
      localSlots.set(ref.app, slots);
    }
    return app.rule === 'source.admit' || app.rule.startsWith('definition.') || app.rule.startsWith('incidence.')
      ? app.outputs.filter((_, index) => localSlots.get(app.id)?.has(index))
      : neededOutputs(app);
  }
  function semanticCues(app: Application, block: RenderBlock) {
    const segments = new Map<string, LineRef>();
    const retain = (segment: LineRef) => segments.set([...segment].sort().join('\0'), segment);
    for (const claim of cueOutputs(app, block)) {
      if (claim.kind === 'length-sq') retain(claim.segment);
      if (claim.kind === 'line-perp-plane') retain(claim.line);
      if (
        claim.kind === 'orthogonal-directions' ||
        claim.kind === 'not-orthogonal-directions' ||
        claim.kind === 'unequal-length' ||
        claim.kind === 'length-less'
      ) {
        retain(claim.first);
        retain(claim.second);
      }
      if (claim.kind === 'foot-plane') retain([claim.point, claim.foot]);
      if (claim.kind === 'triangle-area-sq') {
        const [a, b, c] = claim.triangle;
        retain([a, b]);
        retain([b, c]);
        retain([c, a]);
      }
    }
    if (app.binding.kind === 'recognition.regular-tetrahedron') tetrahedronEdges(app.binding.vertices).forEach(retain);
    if (app.binding.kind === 'volume.base-height') retain([app.binding.apex, app.binding.foot]);
    if (
      app.binding.kind === 'metric.pythagoras' ||
      app.binding.kind === 'metric.pythagoras-leg' ||
      app.binding.kind === 'metric.right-triangle-altitude'
    ) {
      const { at, a, b } = app.binding;
      retain([at, a]);
      retain([at, b]);
      retain([a, b]);
      if (app.binding.kind === 'metric.right-triangle-altitude') retain([at, app.binding.foot]);
    }
    if (app.binding.kind === 'distance.affine-scale' || app.binding.kind === 'distance.share-scale') {
      const { a, b, point } = app.binding;
      retain([a, b]);
      retain([a, point]);
      retain([point, b]);
    }
    const tetra =
      app.binding.kind === 'volume.base-height'
        ? app.binding.tetra
        : app.binding.kind === 'volume.trirectangular'
          ? [app.binding.vertex, ...app.binding.ends]
          : app.binding.kind === 'distance.from-volume'
            ? [app.binding.point, ...app.binding.base]
            : null;
    if (tetra) for (let i = 0; i < tetra.length; i++) for (let j = i + 1; j < tetra.length; j++) retain([tetra[i], tetra[j]]);
    if (app.binding.kind === 'volume.affine-scale') {
      const binding = app.binding;
      for (const tetra of [
        [...binding.fixed, binding.point],
        [...binding.fixed, binding.b],
      ]) {
        for (let i = 0; i < tetra.length; i++) for (let j = i + 1; j < tetra.length; j++) retain([tetra[i], tetra[j]]);
      }
    }
    if (app.binding.kind === 'construction.midpoint' || app.binding.kind === 'construction.division') {
      const { a, b, point } = app.binding;
      retain([a, b]);
      retain([a, point]);
      retain([point, b]);
    }
    if (app.binding.kind === 'construction.foot-line') {
      retain(app.binding.line);
      retain([app.binding.point, app.binding.foot]);
    }
    if (app.binding.kind === 'construction.foot-plane') retain([app.binding.point, app.binding.foot]);

    return {
      segments: [...segments.values()],
      planes: [...new Set(cueOutputs(app, block).flatMap((claim) => ('plane' in claim ? [claim.plane] : [])))],
    };
  }
  function renderApplication(
    app: Application,
    { block, naming, title: initialTitle = '', onUse, presentation = {} }: MathApplicationContext,
  ): MathFragment | null {
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Math fragment application is outside its checked proof');
    if (app.binding.kind === 'pyramid.apothem-height')
      return pyramidAltitude(app, { block, naming, title: initialTitle, onUse, presentation });
    const names = createMathNames(naming, onUse);
    const { plain, tex, line, plainLine, plane, plainPlane } = names;
    const distanceName = (id: PointId, carrier: string) => {
      const label = options.distanceLabel?.(id, carrier, { tex, plane });
      if (label === undefined) return `d(${tex(id)},(${plane(carrier)}))`;
      tex(id); // a family label that replaces the point's name still reads the point
      return label;
    };
    const areaName = (ids: Triple) => `S_{${ids.map(tex).join('')}}`;
    const volumeName = (ids: Tetra) => `V_{${ids.map(tex).join('')}}`;
    const lines: string[] = [],
      notes: string[] = [];
    let title = initialTitle;
    const add = (...formulas: string[]) => lines.push(...formulas);
    const has = (kind: string) => block.applications.some((app) => app.rule === kind);
    // Keep exact squares through the calculation; the final distance reading evaluates its own root.
    const needsLengthRoot = () => needsLengthEvaluation(app, proof);
    const criterionNote = (binding: Extract<Application['binding'], { kind: 'perpendicular.two-directions' }>) =>
      perpendicularPlaneReason(
        binding.line.map(plain).join(''),
        binding.first.map(plain).join(''),
        binding.second.map(plain).join(''),
        plain(binding.intersection),
        plainPlane(binding.plane),
      );
    const premises = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]);
    const binding = app.binding;
    switch (binding.kind) {
      case 'relation.hypotenuse-comparison': {
        title = tr('Гипотенуза больше катета');
        add(`\\angle ${tex(binding.first)}${tex(binding.at)}${tex(binding.second)}=90^\\circ`);
        add(`${line([binding.at, binding.first])}\\ge ${line(binding.reference)}`);
        add(`${line([binding.first, binding.second])}>${line([binding.at, binding.first])}\\ge ${line(binding.reference)}`);
        add(`${line([binding.first, binding.second])}\\ne ${line(binding.reference)}`);
        notes.push(
          tr(
            'В невырожденном прямоугольном треугольнике гипотенуза больше каждого катета. Сравнение заданных длин переносит строгое неравенство на указанный отрезок.',
          ),
        );
        break;
      }
      case 'relation.isosceles-nonorthogonal': {
        title = tr('Непрямой угол равнобедренного треугольника');
        const [o, a, b] = binding.triangle,
          [p, q] = binding.triangle.filter((id) => id !== binding.vertex);
        add(`${line([o, a])}=${line([o, b])}`);
        if (binding.vertex === o) add(`${line([a, b])}<${line([o, a])}`);
        add(`${line([binding.vertex, p])}\\not\\perp ${line([binding.vertex, q])}`);
        notes.push(
          tr(
            binding.vertex === o
              ? 'Сторона, лежащая против прямого угла, была бы гипотенузой и превышала бы боковую сторону. Неравенство это исключает.'
              : 'Прямой угол при основании сделал бы одну из равных боковых сторон гипотенузой, а другую — катетом. Гипотенуза строго больше катета, поэтому это невозможно.',
          ),
        );
        break;
      }
      case 'relation.scaled-lengths-unequal': {
        title = tr('Неравные пропорциональные отрезки');
        const coefficients = [binding.first, binding.second].map((l) => {
          const c = premises.find(
            (q): q is Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }> =>
              (q.kind === 'directed-scale' || q.kind === 'equal-directed-segments') && directedScaleValue(q, l, binding.reference) !== null,
          )!;
          return radAbs(directedScaleValue(c, l, binding.reference)!);
        });
        add(
          `\\frac{${line(binding.first)}}{${line(binding.reference)}}=${radToTex(coefficients[0])},\\quad \\frac{${line(binding.second)}}{${line(binding.reference)}}=${radToTex(coefficients[1])}`,
        );
        add(`${radToTex(coefficients[0])}\\ne ${radToTex(coefficients[1])}`);
        add(`${line(binding.first)}\\ne ${line(binding.second)}`);
        notes.push(
          tr('Длины пропорциональных ненулевых отрезков относятся как модули коэффициентов. Различные модули означают неравные длины.'),
        );
        break;
      }
      case 'relation.pythagoras-exclusion': {
        title = tr('Исключение прямого угла');
        add(`${line([binding.at, binding.a])}^2+${line([binding.at, binding.b])}^2\\ne ${line([binding.a, binding.b])}^2`);
        add(`${line([binding.at, binding.a])}\\not\\perp ${line([binding.at, binding.b])}`);
        notes.push(tr('Для прямого угла необходимо равенство Пифагора. Квадраты сторон этому равенству не удовлетворяют.'));
        break;
      }
      case 'relation.equidistant-axis': {
        title = tr('Перпендикуляр к отрезку');
        for (const p of binding.axis) add(`${line([p, binding.ends[0]])}=${line([p, binding.ends[1]])}`);
        add(`${line(binding.axis)}\\perp ${line(binding.ends)}`);
        notes.push(
          tr(
            'Обе точки равноудалены от концов отрезка, поэтому прямая через них лежит в плоскости, проходящей через середину отрезка перпендикулярно ему.',
          ),
        );
        break;
      }
      case 'relation.plane-nonorthogonal': {
        title = tr('Исключение перпендикулярности в плоскости');
        add(
          `${line(binding.normal)}\\perp ${line(binding.reference)},\\quad ${line(binding.reference)}\\nparallel ${line(binding.target)}`,
        );
        add(`${line(binding.reference)},${line(binding.target)},${line(binding.witness)}\\subset (${plane(binding.plane)})`);
        add(`${line(binding.normal)}\\not\\perp ${line(binding.witness)}`);
        add(`${line(binding.normal)}\\perp ${line(binding.target)}\\Rightarrow ${line(binding.normal)}\\perp (${plane(binding.plane)})`);
        add(`${line(binding.normal)}\\not\\perp ${line(binding.target)}`);
        notes.push(
          tr(
            'Перпендикулярность двум непараллельным направлениям плоскости означала бы перпендикулярность каждой её прямой. Указанная прямая исключает это.',
          ),
        );
        break;
      }
      case 'relation.nonorthogonal-transfer': {
        title = tr('Непрямой угол при параллельных прямых');
        add(`${line(binding.first)}\\parallel ${line(binding.reference)}`);
        add(`${line(binding.reference)}\\not\\perp ${line(binding.second)}`);
        add(`${line(binding.first)}\\not\\perp ${line(binding.second)}`);
        notes.push(tr('Замена прямой параллельной ей сохраняет перпендикулярность и её отсутствие.'));
        break;
      }
      case 'relation.divided-chords-unequal': {
        title = tr('Сравнение сторон по теореме косинусов');
        const [o, a, b] = binding.first,
          [v, c, d] = binding.second;
        const division = (p: string, at: string) => {
          const q = premises.find((q): q is Extract<Claim, { kind: 'division' }> => q.kind === 'division' && q.point === p)!;
          return radToTex(q.a === at ? q.t : radSub(RAD_ONE, q.t));
        };
        add(
          `\\frac{${line([o, binding.firstChord[0]])}}{${line([o, a])}}=\\frac{${line([v, binding.secondChord[0]])}}{${line([v, c])}}=t=${division(binding.firstChord[0], o)}`,
        );
        add(
          `\\frac{${line([o, binding.firstChord[1]])}}{${line([o, b])}}=\\frac{${line([v, binding.secondChord[1]])}}{${line([v, d])}}=u=${division(binding.firstChord[1], o)},\\quad t\\ne u`,
        );
        add(
          `${line([o, a])}=${line([o, b])},\\quad ${line([v, c])}=${line([v, d])}${sameVertices([a, b], [c, d]) ? '' : `,\\quad ${line([a, b])}=${line([c, d])}`}`,
        );
        add(`${line(binding.firstChord)}^2=(t-u)^2${line([o, a])}^2+tu\\,${line([a, b])}^2`);
        add(`${line(binding.secondChord)}^2=(t-u)^2${line([v, c])}^2+tu\\,${line([c, d])}^2`);
        add(`${line(binding.firstChord)}^2-${line(binding.secondChord)}^2=(t-u)^2(${line([o, a])}^2-${line([v, c])}^2)\\ne0`);
        add(`${line(binding.firstChord)}\\ne ${line(binding.secondChord)}`);
        notes.push(
          tr(
            'В каждом равнобедренном треугольнике применяем теорему косинусов к исходным сторонам и к их долям. Общий член сокращается; оставшаяся разность ненулевая.',
          ),
        );
        break;
      }
      case 'recognition.regular-tetrahedron': {
        title = tr('Правильный тетраэдр {{0}}', [binding.vertices.map(plain).join('')]);
        add(tetrahedronEdges(binding.vertices).map(line).join('='));
        notes.push(tr('Все шесть рёбер тетраэдра равны, поэтому тетраэдр правильный.'));
        break;
      }
      case 'inverse.box-edge':
        return inverseBoxFragment(snapshot, app, premises, names);
      case 'definition.box':
      case 'definition.prism':
      case 'definition.regular-base':
        if (binding.kind === 'definition.box')
          notes.push(
            neededOutputs(app).some((claim) => claim.kind === 'line-perp-plane')
              ? boxFacesNote(isCubeFigure(snapshot.figure))
              : boxEdgesNote(isCubeFigure(snapshot.figure)),
          );
        if (binding.kind === 'definition.prism')
          notes.push(tr('Прямая призма: боковые рёбра ⟂ основаниям; основания совмещаются переносом.'));
        break;
      case 'construction.division': {
        const given = snapshot.points[binding.point]?.origin === 'given';
        title =
          given && initialTitle ? initialTitle : tr('Точка {{0}} на прямой {{1}}', [plain(binding.point), plainLine(binding.a, binding.b)]);
        const share = radAsRat(binding.t);
        if (share && share.n > 0n && share.n < share.d) {
          // A point inside the segment is written by the ratio of its two parts, as a class reads it: AO : OH = 2 : 1.
          const parts = `${line([binding.a, binding.point])} : ${line([binding.point, binding.b])}`;
          const ratio = `${share.n} : ${share.d - share.n}`;
          add(`${parts}=${ratio}`);
          notes.push(
            given
              ? divisionGivenNote({ kind: 'division', point: binding.point, a: binding.a, b: binding.b, t: binding.t }, plain, plainLine)
              : tr('Построим {{0}} на отрезке {{1}} так, что {{2}} : {{3}} = {{4}}.', [
                  plain(binding.point),
                  plainLine(binding.a, binding.b),
                  plainLine(binding.a, binding.point),
                  plainLine(binding.point, binding.b),
                  ratio,
                ]),
          );
          break;
        }
        add(`\\dfrac{\\overline{${line([binding.a, binding.point])}}}{\\overline{${line([binding.a, binding.b])}}}=${radToTex(binding.t)}`);
        notes.push(
          given
            ? divisionGivenNote({ kind: 'division', point: binding.point, a: binding.a, b: binding.b, t: binding.t }, plain, plainLine)
            : tr('Построим {{0}} на направленной прямой {{1}} с долей {{2}} от {{3}}.', [
                plain(binding.point),
                plainLine(binding.a, binding.b),
                radToPlain(binding.t),
                plain(binding.a),
              ]),
        );
        break;
      }
      case 'regular.centre':
        title ||= tr('Центр основания {{0}}', [plain(binding.centre)]);
        if (!block.applications.some((app) => app.rule.startsWith('metric.') || app.rule === 'regular.radius')) {
          const d = premises.find(
            (claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === binding.centre,
          )!;
          // The step that constructs the point writes its ratio itself.
          const stated = block.applications.some(
            (entry) => entry.binding.kind === 'construction.division' && entry.binding.point === d.point,
          );
          if (!stated)
            add(
              radEq(d.t, radDiv(RAD_ONE, radFromInt(2))!)
                ? `${line([d.a, d.point])}=${line([d.point, d.b])}`
                : `\\dfrac{\\overline{${line([d.a, d.point])}}}{\\overline{${line([d.a, d.b])}}}=${radToTex(d.t)}`,
            );
        }
        notes.push(
          binding.cycle.length === 3
            ? tr('Центр равностороннего треугольника делит медиану в отношении 2 : 1 от вершины.')
            : tr('Середина диагонали между противоположными вершинами — центр правильного многоугольника.'),
        );
        break;
      case 'regular.radius': {
        const triangleRadii =
          binding.cycle.length === 3 &&
          !!binding.sideMidpoint &&
          neededOutputs(app).some((claim) => claim.kind === 'length-sq' && claim.segment.includes(binding.vertex)) &&
          neededOutputs(app).some((claim) => claim.kind === 'length-sq' && claim.segment.includes(binding.sideMidpoint!));
        const side = premises.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq')!;
        const radius = line([binding.centre, binding.vertex]);
        const a = line(side.segment),
          value = radToTex(side.value),
          quarter = ratioSubstitutionTex([exactValue(side.value)], exactValue(radFromInt(4)));
        const radiusUsed = neededOutputs(app).some((claim) => claim.kind === 'length-sq' && claim.segment.includes(binding.vertex));
        if (binding.sideMidpoint && !radiusUsed) {
          const r = line([binding.centre, binding.sideMidpoint]);
          const division = premises.find((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division')!;
          add(`${r}\\perp ${line([division.a, division.b])}`);
          if (binding.cycle.length === 4) {
            const half = `\\dfrac{${a}}2`;
            const substituted = ratioSubstitutionTex([rootValue(side.value)], exactValue(radFromInt(2)));
            const result = rootValue(squared(binding.centre, binding.sideMidpoint)).tex;
            if (presentation.compactCalculations) add(equalityChainTex([r, half, substituted, result]));
            else add(`${r}=${half}`, equalityChainTex([r, substituted, result]));
            notes.push(tr('Отрезок от центра квадрата к середине стороны перпендикулярен этой стороне и равен её половине.'));
          } else {
            const factor = binding.cycle.length === 3 ? '\\dfrac19\\cdot' : '';
            add(
              `${r}^{2}=${factor}\\left(${a}^{2}-\\dfrac{${a}^{2}}4\\right)`,
              `${r}^{2}=${factor}\\left(${value}-${quarter}\\right)=${radToTex(squared(binding.centre, binding.sideMidpoint))}`,
              `${r}=${rootValue(squared(binding.centre, binding.sideMidpoint)).tex}`,
            );
            notes.push(
              binding.cycle.length === 3
                ? tr(
                    'Медиана равностороннего треугольника — высота; центр отсекает 2/3 медианы от вершины. До стороны остаётся 1/3 медианы; применяем теорему Пифагора.',
                  )
                : tr(
                    'Правильный шестиугольник состоит из шести равносторонних треугольников. Апофема — высота одного из них; применяем теорему Пифагора.',
                  ),
            );
          }
          break;
        }
        title ||= tr('Радиусы правильного основания');
        if (binding.cycle.length === 3) {
          add(
            `${radius}^{2}=\\dfrac49\\cdot\\left(${a}^{2}-\\dfrac{${a}^{2}}4\\right)`,
            `${radius}^{2}=\\dfrac49\\cdot\\left(${value}-${quarter}\\right)=${radToTex(squared(binding.centre, binding.vertex))}`,
          );
          notes.push(
            tr(
              triangleRadii
                ? 'Медиана равностороннего треугольника — высота; центр делит её в отношении 2 : 1 от вершины. Радиусы равны, поэтому медиана центрального треугольника к стороне — высота. Оба радиуса находим по теореме Пифагора.'
                : 'Медиана равностороннего треугольника — высота; центр отсекает 2/3 медианы от вершины. Применяем теорему Пифагора.',
            ),
          );
        } else if (binding.cycle.length === 4) {
          add(
            `${radius}^{2}=\\dfrac{${a}^{2}}2`,
            closedOn(
              squareRadiusSubstitution(radius, side.value, radToTex(squared(binding.centre, binding.vertex))),
              radToTex(squared(binding.centre, binding.vertex)),
            ),
          );
          notes.push(tr('Диагональ квадрата находим по теореме Пифагора; радиус к вершине равен половине диагонали.'));
        } else {
          add(`${radius}=${a}=${rootValue(side.value).tex}`);
          notes.push(
            tr('Радиусы к соседним вершинам делят правильный шестиугольник на шесть равносторонних треугольников. Радиус равен стороне.'),
          );
        }
        if (binding.cycle.length !== 6)
          add(
            `${presentation.equalRadiusSegments?.map(line).join('=') ?? radius}=${rootValue(squared(binding.centre, binding.vertex)).tex}`,
          );
        if (
          binding.sideMidpoint &&
          neededOutputs(app).some((claim) => claim.kind === 'length-sq' && claim.segment.includes(binding.sideMidpoint!))
        ) {
          const division = premises.find((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division')!;
          const r = line([binding.centre, binding.sideMidpoint]);
          add(
            `${r}\\perp ${line([division.a, division.b])}`,
            `${r}^{2}=${radius}^{2}-\\dfrac{${a}^{2}}4`,
            `${r}^{2}=${radToTex(squared(binding.centre, binding.vertex))}-${quarter}`,
            `${r}=${rootValue(squared(binding.centre, binding.sideMidpoint)).tex}`,
          );
          if (!triangleRadii)
            notes.push(tr('Высота центрального равнобедренного треугольника делит сторону пополам; её длину находим по теореме Пифагора.'));
        }
        break;
      }
      case 'regular.side-altitude': {
        const side = premises.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq')!;
        const altitude = line([binding.vertex, binding.foot]);
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq')!;
        const measuredAltitude = neededOutputs(app).some((claim) => claim.kind === 'length-sq');
        title ||= measuredAltitude
          ? tr('Высота к стороне {{0}}', [binding.side.map(plain).join('')])
          : tr('Перпендикуляр к прямой {{0}}', [binding.side.map(plain).join('')]);
        add(`${altitude}\\perp ${line(binding.side)}`);
        if (premises[0]?.kind === 'square')
          notes.push(
            tr('Стороны треугольника {{0}} — диагонали равных квадратов. В равностороннем треугольнике медиана {{1}} служит высотой.', [
              binding.cycle.map(plain).join(''),
              plainLine(binding.vertex, binding.foot),
            ]),
          );
        if (!measuredAltitude) {
          notes.push(
            binding.cycle.length === 4
              ? tr('Соседние стороны квадрата перпендикулярны.')
              : binding.cycle.length === 3
                ? tr('Медиана равностороннего треугольника является высотой.')
                : tr('Высоты равносторонних треугольников правильного шестиугольника задают указанный перпендикуляр.'),
          );
          break;
        }
        const factor = radDiv(output.value, side.value)!;
        add(
          `${altitude}^{2}=${valueInContextTex(factor, 'factor')}\\cdot ${line(binding.side)}^{2}`,
          `${altitude}^{2}=${productSubstitutionTex([factor, side.value])}=${radToTex(output.value)}`,
          `${altitude}=${rootValue(output.value).tex}`,
        );
        notes.push(
          binding.cycle.length === 4
            ? tr('Соседние стороны квадрата перпендикулярны и равны; поэтому искомая высота равна его стороне.')
            : binding.cycle.length === 3
              ? tr('Медиана равностороннего треугольника — высота; по теореме Пифагора её квадрат равен 3/4 квадрата стороны.')
              : tr(
                  'Разбиваем правильный шестиугольник на равносторонние треугольники. Их высоты находятся по теореме Пифагора; складываем их по линии перпендикуляра.',
                ),
        );
        break;
      }
      case 'pyramid.height-direction':
        title ||= tr('Высота {{0}} к плоскости ({{1}})', [plainLine(binding.apex, binding.centre), plainPlane(binding.base)]);
        add(`${line([binding.apex, binding.centre])}\\perp (${plane(binding.base)})`);
        notes.push(tr('Высота правильной пирамиды проходит через центр основания.'));
        break;
      case 'parallel.midpoint-transfer':
        title ||= `${tr('Параллельные прямые')}: ${plainLine(binding.h, binding.m)}, ${plainLine(binding.a, binding.p)}`;
        add(
          `${line([binding.a, binding.h])}\\parallel ${line([binding.p, binding.m])},\\quad ${line([binding.a, binding.h])}=${line([binding.p, binding.m])}`,
          `${line([binding.h, binding.m])}\\parallel ${line([binding.a, binding.p])},\\quad ${line([binding.h, binding.m])}=${line([binding.a, binding.p])}`,
        );
        notes.push(
          tr('Равные направленные половины параллельных отрезков задают параллелограмм; его противоположные стороны равны и параллельны.'),
        );
        break;
      case 'parallel.perpendicular-transfer': {
        // The checked relation concerns directions. If both carriers contain the
        // same named point, uniqueness of a parallel through it makes one line.
        const common = binding.first.some((point) => binding.second.includes(point));
        if (common) {
          const other = binding.second.find((point) => !binding.first.includes(point));
          if (other) add(`${tex(other)}\\in ${line(binding.first)}`);
          // The note speaks of the points the row shows; a second segment that is the first shows none.
          notes.push(
            other
              ? tr('Указанные точки лежат на одной прямой, поэтому прямой угол с её направлением сохраняется.')
              : tr('Отрезки совпадают, поэтому прямой угол с их направлением сохраняется.'),
          );
        } else {
          add(`\\overrightarrow{${line(binding.first)}}\\parallel \\overrightarrow{${line(binding.second)}}`);
          notes.push(tr('Направления отрезков параллельны, поэтому перпендикулярность к одному направлению переносится на другое.'));
        }
        add(`${line(binding.normal)}\\perp ${line(binding.second)}`);
        break;
      }
      case 'metric.equal-segment': {
        // Several transfers of one step print as one chain per length: `A₁D=A₁B=BD=6√2`.
        const batch = snapshot.section ? [] : block.applications.filter((member) => member.binding.kind === 'metric.equal-segment');
        if (batch.length > 1) {
          if (batch[0] !== app) break;
          const chains: { names: string[]; value: string }[] = [];
          for (const member of batch) {
            if (member.binding.kind !== 'metric.equal-segment') continue;
            const value = rootValue(squared(...member.binding.second)).tex,
              pair = [line(member.binding.second), line(member.binding.first)];
            const chain = chains.find((entry) => entry.value === value && pair.some((name) => entry.names.includes(name)));
            if (chain) chain.names.push(...pair.filter((name) => !chain.names.includes(name)));
            else chains.push({ names: pair, value });
          }
          for (const chain of chains) add(`${chain.names.join('=')}=${chain.value}`);
        } else add(equalityChainTex([line(binding.second), line(binding.first), rootValue(squared(...binding.second)).tex]));
        // Beside another length argument of the step the sentence repeats what that argument already says.
        if (!block.applications.some((other) => other !== app && other.rule.startsWith('metric.') && other.rule !== app.rule))
          notes.push(tr('Отрезки равны, поэтому их длины совпадают.'));
        break;
      }
      case 'distance.parallel-line':
        add(
          `${line(binding.line)}\\parallel ${line(binding.carrier)}\\subset (${plane(binding.plane)})`,
          `${distanceName(binding.point, binding.plane)}=${distanceName(binding.other, binding.plane)}`,
        );
        notes.push(
          tr(
            'Направление прямой параллельно прямой заданной плоскости. Все точки этой прямой одинаково удалены от плоскости; это верно и для прямой в самой плоскости.',
          ),
        );
        break;
      case 'distance.central-symmetry': {
        add(`${line([binding.first, binding.centre])}=${line([binding.centre, binding.second])}`);
        const incidence = app.premises
          .map((ref) => archive.get(ref.app)!)
          .find((parent) =>
            parent.outputs.some((claim) => claim.kind === 'in-plane' && claim.point === binding.centre && claim.plane === binding.plane),
          );
        const division =
          incidence?.binding.kind === 'incidence.affine' &&
          incidence.binding.carrier.kind === 'plane' &&
          incidence.binding.carrier.plane === binding.plane
            ? incidence.premises
                .map((ref) => archive.get(ref.app)!.outputs[ref.output])
                .find((claim) => claim.kind === 'division' && claim.point === binding.centre)
            : undefined;
        const containsDivisionLine =
          division?.kind === 'division' &&
          [division.a, division.b].every((point) =>
            incidence!.premises.some((ref) => {
              const claim = archive.get(ref.app)!.outputs[ref.output];
              return claim.kind === 'in-plane' && claim.point === point && claim.plane === binding.plane;
            }),
          );
        add(
          containsDivisionLine && division?.kind === 'division'
            ? `${tex(binding.centre)}\\in ${line([division.a, division.b])}\\subset (${plane(binding.plane)})`
            : `${tex(binding.centre)}\\in (${plane(binding.plane)})`,
        );
        add(`${distanceName(binding.first, binding.plane)}=${distanceName(binding.second, binding.plane)}`);
        notes.push(tr('Центральная симметрия относительно точки плоскости сохраняет эту плоскость и расстояния до неё.'));
        title ||= tr('Симметрия относительно точки {{0}}', [plain(binding.centre)]);
        break;
      }
      case 'distance.equal-transfer': {
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'distance-sq' }> => claim.kind === 'distance-sq')!;
        title ||= tr('Равные расстояния до плоскости ({{0}})', [plainPlane(binding.plane)]);
        add(
          equalityChainTex([
            distanceName(binding.point, binding.plane),
            distanceName(binding.other, binding.plane),
            rootValue(output.value).tex,
          ]),
        );
        notes.push(tr('Используем равенство расстояний до одной и той же плоскости.'));
        break;
      }
      case 'construction.foot-plane':
      case 'projection.foot-plane':
        add(`${tex(binding.foot)}\\in (${plane(binding.plane)})`, `${line([binding.point, binding.foot])}\\perp (${plane(binding.plane)})`);
        notes.push(
          binding.kind === 'construction.foot-plane' && snapshot.points[binding.foot]?.origin === 'given'
            ? `${tr('По условию')}: ${tr('точка {{0}} — основание перпендикуляра из точки {{1}} на плоскость {{2}}', [plain(binding.foot), plain(binding.point), plainPlane(binding.plane)])}.`
            : tr('Основание перпендикуляра к плоскости является ортогональной проекцией исходной точки.'),
        );
        break;
      case 'distance.from-foot': {
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'distance-sq' }> => claim.kind === 'distance-sq')!;
        add(
          equalityChainTex([distanceName(binding.point, binding.plane), line([binding.point, binding.foot]), rootValue(output.value).tex]),
        );
        notes.push(tr('Расстояние до плоскости равно длине перпендикуляра с основанием в этой плоскости.'));
        break;
      }
      case 'area.right-triangle': {
        const ends = binding.triangle.filter((point) => point !== binding.rightVertex);
        const first = line([binding.rightVertex, ends[0]]),
          second = line([binding.rightVertex, ends[1]]);
        const name = areaName(binding.triangle),
          value = areaValue(binding.triangle);
        title = tr('Площадь треугольника {{0}}', [binding.triangle.map(plain).join('')]);
        add(
          `${name}=\\dfrac{${first}\\cdot ${second}}2`,
          equalityChainTex([
            name,
            ratioSubstitutionTex(
              [rootValue(squared(binding.rightVertex, ends[0])), rootValue(squared(binding.rightVertex, ends[1]))],
              rootValue(radFromInt(4)),
            ),
            rootValue(value).tex,
          ]),
        );
        notes.push(tr('Катеты перпендикулярны, поэтому площадь треугольника равна половине их произведения.'));
        break;
      }
      case 'area.base-altitude': {
        const base = binding.triangle.filter((point) => point !== binding.vertex) as unknown as LineRef;
        const height = line([binding.vertex, binding.foot]),
          name = areaName(binding.triangle);
        title = tr('Площадь треугольника {{0}}', [binding.triangle.map(plain).join('')]);
        if (!presentation.establishedAltitude)
          add(
            binding.triangle.includes(binding.foot)
              ? `${height}\\perp ${line(base)}`
              : `${height}\\perp ${line(base)},\\quad ${tex(binding.foot)}\\in ${line(base)}`,
          );
        add(
          `${name}=\\dfrac{${line(base)}\\cdot ${height}}2`,
          equalityChainTex([
            name,
            ratioSubstitutionTex(
              [rootValue(squared(...base)), rootValue(squared(binding.vertex, binding.foot))],
              exactValue(radFromInt(2)),
            ),
            rootValue(areaValue(binding.triangle)).tex,
          ]),
        );
        notes.push(
          binding.triangle.includes(binding.foot)
            ? tr('Катеты перпендикулярны, поэтому площадь треугольника равна половине их произведения.')
            : tr('Площадь треугольника равна половине произведения основания на высоту к прямой основания.'),
        );
        break;
      }
      case 'area.equilateral': {
        const [a, b, c] = binding.triangle,
          name = areaName(binding.triangle),
          value = squared(a, b);
        title = tr('Площадь равностороннего треугольника {{0}}', [binding.triangle.map(plain).join('')]);
        if (!presentation.establishedEqualSides)
          // The square of the side is substituted below, so the line of the equal sides carries it.
          add(`${line([a, b])}=${line([b, c])}=${line([c, a])}=${rootValue(value).tex},\\quad ${line([a, b])}^{2}=${radToTex(value)}`);
        add(
          `${name}=\\dfrac{\\sqrt3}{4}${line([a, b])}^{2}`,
          equalityChainTex([
            name,
            ratioSubstitutionTex([rootValue(radFromInt(3)), exactValue(value)], exactValue(radFromInt(4))),
            rootValue(areaValue(binding.triangle)).tex,
          ]),
        );
        notes.push(
          tr(
            'Длины сторон {{0}} равны, поэтому треугольник равносторонний. Его высота находится по теореме Пифагора; площадь равна √3/4 квадрата стороны.',
            [binding.triangle.map(plain).join('')],
          ),
        );
        break;
      }
      case 'area.heron': {
        const [a, b, c] = binding.triangle;
        const name = areaName(binding.triangle);
        const values = [squared(a, b), squared(b, c), squared(c, a)];
        const [x, y, z] = values.map((value) => valueInContextTex(value, 'factor'));
        const powers = values.map((value) => `${valueInContextTex(value, 'power-base')}^{2}`);
        title = tr('Площадь треугольника {{0}} по Герону', [binding.triangle.map(plain).join('')]);
        add(
          `\\begin{aligned}16${name}^{2}&=2xy+2yz\\\\&\\quad+2zx-x^{2}\\\\&\\quad-y^{2}-z^{2}\\end{aligned}`,
          `\\begin{aligned}16${name}^{2}&=2\\cdot ${x}\\cdot ${y}+2\\cdot ${y}\\cdot ${z}\\\\&\\quad+2\\cdot ${z}\\cdot ${x}-${powers[0]}\\\\&\\quad-${powers[1]}-${powers[2]}=${radToTex(radMul(radFromInt(16), areaValue(binding.triangle)))}\\end{aligned}`,
          `${name}^{2}=${radToTex(areaValue(binding.triangle))}`,
        );
        // A triangle whose area is the answer is not left at the square.
        if (app.id === proof.root.app) add(`${name}=${rootValue(areaValue(binding.triangle)).tex}`);
        notes.push(
          tr(
            'Обозначим x={{0}}², y={{1}}², z={{2}}². Записываем формулу Герона через квадраты длин сторон и подставляем найденные значения.',
            [plainLine(a, b), plainLine(b, c), plainLine(c, a)],
          ),
        );
        break;
      }
      case 'area.common-angle': {
        const divisions = premises.filter((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division');
        const original = premises.find(
          (claim): claim is Extract<Claim, { kind: 'triangle-area-sq' }> => claim.kind === 'triangle-area-sq',
        )!;
        const output = neededOutputs(app).find(
          (claim): claim is Extract<Claim, { kind: 'triangle-area-sq' }> => claim.kind === 'triangle-area-sq',
        )!;
        const factors = [binding.first, binding.second].map((point) => {
          const d = divisions.find((claim) => claim.point === point)!;
          return radAbs(d.a === binding.at ? d.t : radSub(RAD_ONE, d.t));
        });
        title ||= tr('Площади треугольников с общим углом');
        add(
          `${areaName(output.triangle)}=${radToTex(factors[0])}\\cdot ${radToTex(factors[1])}\\cdot ${areaName(original.triangle)}`,
          equalityChainTex([
            areaName(output.triangle),
            productSubstitutionTex([factors[0], factors[1], rootValue(original.value)]),
            rootValue(output.value).tex,
          ]),
        );
        notes.push(tr('Площади треугольников с равным углом относятся как произведения сторон этого угла.'));
        break;
      }
      case 'area.edge-scale': {
        const d = premises.find((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division')!;
        const original = premises.find(
          (claim): claim is Extract<Claim, { kind: 'triangle-area-sq' }> => claim.kind === 'triangle-area-sq',
        )!;
        title ||= tr('Площади треугольников с общей высотой');
        for (const output of neededOutputs(app))
          if (output.kind === 'triangle-area-sq') {
            const share = d.a === binding.a ? d.t : radSub(RAD_ONE, d.t);
            const factor = output.triangle.includes(binding.a) ? radAbs(share) : radAbs(radSub(RAD_ONE, share));
            add(
              `${areaName(output.triangle)}=${radToTex(factor)}\\cdot ${areaName(original.triangle)}`,
              equalityChainTex([
                areaName(output.triangle),
                productSubstitutionTex([factor, rootValue(original.value)]),
                rootValue(output.value).tex,
              ]),
            );
          }
        notes.push(tr('Треугольники имеют общую высоту к одной прямой, поэтому их площади относятся как длины оснований.'));
        break;
      }
      case 'volume.base-height': {
        const name = volumeName(binding.tetra),
          height = line([binding.apex, binding.foot]);
        title = tr('Объём тетраэдра {{0}}', [binding.tetra.map(plain).join('')]);
        add(
          `${height}\\perp (${plane(binding.basePlane)}),\\quad ${tex(binding.foot)}\\in (${plane(binding.basePlane)})`,
          `${name}=\\dfrac13 ${areaName(binding.base)}\\cdot ${height}`,
          equalityChainTex([
            name,
            ratioSubstitutionTex(
              [rootValue(areaValue(binding.base)), rootValue(squared(binding.apex, binding.foot))],
              rootValue(radFromInt(9)),
            ),
            rootValue(volumeValue(binding.tetra)).tex,
          ]),
        );
        notes.push(
          tr(
            'К плоскости основания {{0}} проведена высота {{1}}. Объём пирамиды равен трети произведения площади основания на эту высоту.',
            [binding.base.map(plain).join(''), plainLine(binding.apex, binding.foot)],
          ),
        );
        break;
      }
      case 'volume.trirectangular': {
        const segments = binding.ends.map((end) => line([binding.vertex, end]));
        const tetra: Tetra = [binding.vertex, ...binding.ends];
        const name = volumeName(tetra);
        title = tr('Объём прямоугольного тетраэдра {{0}}', [tetra.map(plain).join('')]);
        add(
          `${segments[0]}\\perp ${segments[1]},\\quad ${segments[0]}\\perp ${segments[2]}`,
          `${segments[1]}\\perp ${segments[2]}`,
          `${name}=\\dfrac16 ${segments.join('\\cdot ')}`,
          equalityChainTex([
            name,
            ratioSubstitutionTex(
              binding.ends.map((end) => rootValue(squared(binding.vertex, end))),
              rootValue(radFromInt(36)),
            ),
            rootValue(volumeValue(tetra)).tex,
          ]),
        );
        notes.push(
          tr(
            'Три ребра при вершине попарно перпендикулярны. Основание — прямоугольный треугольник, третье ребро — высота; объём равен шестой части произведения этих рёбер.',
          ),
        );
        break;
      }
      case 'volume.affine-scale': {
        const d = premises.find((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division')!;
        const original = premises.find((claim): claim is Extract<Claim, { kind: 'tetra-volume-sq' }> => claim.kind === 'tetra-volume-sq')!;
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'tetra-volume-sq' }> => claim.kind === 'tetra-volume-sq')!;
        const share = d.a === binding.a ? d.t : radSub(RAD_ONE, d.t);
        const factor = original.tetra.includes(binding.point) ? radDiv(RAD_ONE, radAbs(share))! : radAbs(share);
        // The shared base is written as its plane is named, and the tetrahedra after it.
        const fixed = writtenOrderOf(snapshot, binding.fixed);
        const written = (tetra: Tetra): Tetra => {
          const rest = tetra.filter((id) => !binding.fixed.includes(id));
          return rest.length === 1 ? ([...fixed, rest[0]] as unknown as Tetra) : tetra;
        };
        title = tr('Объём {{0}} с общим основанием {{1}}', [written(output.tetra).map(plain).join(''), fixed.map(plain).join('')]);
        add(
          `${volumeName(written(output.tetra))}=${radToTex(factor)}\\cdot ${volumeName(written(original.tetra))}`,
          equalityChainTex([
            volumeName(written(output.tetra)),
            productSubstitutionTex([factor, rootValue(original.value)]),
            rootValue(output.value).tex,
          ]),
        );
        notes.push(
          tr(
            'При общем основании высоты относятся как отрезки от точки плоскости основания до вершин, лежащих с ней на одной прямой. Объёмы относятся как высоты.',
          ),
        );
        break;
      }
      case 'distance.from-volume': {
        const tetra: Tetra = [binding.point, ...binding.base];
        // The base is written in the order its plane is named everywhere else in the solution.
        const written = planeWritingOrder(snapshot, binding.plane, binding.base);
        const name = distanceName(binding.point, binding.plane),
          area = areaName(written),
          volume = volumeName([binding.point, ...written] as Tetra);
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'distance-sq' }> => claim.kind === 'distance-sq')!;
        title = tr('Тот же объём с основанием {{0}}', [written.map(plain).join('')]);
        add(
          `${volume}=\\dfrac13 ${area}\\cdot ${name}`,
          `${name}^{2}=\\dfrac{9${volume}^{2}}{${area}^{2}}`,
          equalityChainTex([
            ratioSubstitutionTex([exactValue(radFromInt(9)), exactValue(volumeValue(tetra))], exactValue(areaValue(binding.base))),
            radToTex(output.value),
          ]),
          `${name}=${rootValue(output.value).tex}`,
        );
        notes.push(
          tr(
            'Берём основание в заданной плоскости. Объём того же тетраэдра и площадь основания найдены; выражаем искомую высоту из формулы объёма.',
          ),
        );
        break;
      }
      case 'source.admit':
        for (const claim of app.outputs) {
          if (claim.kind === 'division') notes.push(divisionGivenNote(claim, plain, plainLine));
        }
        break;
      case 'construction.midpoint':
        add(`${line([binding.a, binding.point])}=${line([binding.point, binding.b])}`);
        title =
          snapshot.points[binding.point]?.origin === 'given' && initialTitle
            ? initialTitle
            : tr('Середина отрезка {{0}}', [plainLine(binding.a, binding.b)]);
        notes.push(
          snapshot.points[binding.point]?.origin === 'given'
            ? divisionGivenNote(
                { kind: 'division', point: binding.point, a: binding.a, b: binding.b, t: radDiv(RAD_ONE, radFromInt(2))! },
                plain,
                plainLine,
              )
            : tr('Обозначим {{0}} середину отрезка {{1}}.', [plain(binding.point), plainLine(binding.a, binding.b)]),
        );
        break;
      case 'square.centre':
        notes.push(
          tr('Диагонали квадрата {{1}} делятся точкой пересечения пополам, поэтому середина диагонали {{0}} — центр квадрата.', [
            plain(binding.centre),
            binding.square.map(plain).join(''),
          ]),
        );
        break;
      case 'square.midpoint-radius': {
        const radius = line([binding.centre, binding.midpoint]);
        const side = line([binding.square[0], binding.square[1]]);
        const half = `${radius}=\\dfrac{${side}}{2}`;
        const substituted = `${ratioSubstitutionTex([rootValue(squared(binding.square[0], binding.square[1]))], rootValue(radFromInt(4)))}=${rootValue(squared(binding.centre, binding.midpoint)).tex}`;
        add(
          `${radius}\\perp ${side}`,
          ...(presentation.compactCalculations ? [`${half}=${substituted}`] : [half, `${radius}=${substituted}`]),
        );
        notes.push(tr('Отрезок от центра квадрата к середине стороны перпендикулярен этой стороне и равен её половине.', []));
        break;
      }
      case 'square.diagonal-directions':
      case 'square.diagonals':
        if (binding.kind === 'square.diagonal-directions') notes.push(tr('{{0}} — квадрат', [binding.square.map(plain).join('')]) + '.');
        for (const claim of neededOutputs(app))
          if (claim.kind === 'orthogonal-directions') add(`${line(claim.first)}\\perp ${line(claim.second)}`);
        notes.push(tr('Диагонали квадрата взаимно перпендикулярны.'));
        break;
      case 'pyramid.stated-apothem':
        add(`${line([binding.apex, binding.midpoint])}=${rootValue(squared(binding.apex, binding.midpoint)).tex}`);
        notes.push(tr('Длина апофемы задана.'));
        break;
      case 'pyramid.stated-height':
        add(`${line([binding.apex, binding.centre])}=${rootValue(squared(binding.apex, binding.centre)).tex}`);
        notes.push(tr('Длина высоты задана.'));
        break;
      case 'incidence.normal-projection':
        add(`${tex(binding.foot)}\\in (${plane(binding.plane)})`);
        notes.push(tr('Проекция точки плоскости на перпендикулярную ей прямую лежит в этой плоскости.'));
        break;
      case 'incidence.definition':
      case 'incidence.affine':
      case 'incidence.line-in-plane':
      case 'incidence.point-on-contained-line':
        // The named construction and block explanation state these memberships together.
        // Every checked incidence application remains in the plan and diagnostic sidecar.
        break;
      case 'perpendicular.plane-direction': {
        notes.push(
          tr('{{0}} ⟂ {{1}}: перпендикуляр к плоскости перпендикулярен её прямым.', [
            plainLine(...binding.normal),
            plainLine(...binding.line),
          ]),
        );
        break;
      }
      case 'perpendicular.two-directions': {
        const reason = criterionNote(binding);
        if (reason.length > REASON_BUDGET) {
          add(
            `${line(binding.line)}\\perp ${line(binding.first)},\\quad ${line(binding.line)}\\perp ${line(binding.second)}`,
            `${tex(binding.intersection)}\\in ${line(binding.first)}\\cap ${line(binding.second)}\\subset (${plane(binding.plane)})`,
          );
          notes.push(tr('Прямая перпендикулярна двум пересекающимся прямым плоскости, поэтому перпендикулярна этой плоскости.'));
        } else notes.push(reason);
        add(`${line(binding.line)}\\perp (${plane(binding.plane)})`);
        break;
      }
      case 'construction.foot-line':
        title = presentation.title?.() ?? tr('Перпендикуляр к прямой {{0}}', [binding.line.map(plain).join('')]);
        add(`${tex(binding.foot)}\\in ${line(binding.line)}`, `${line([binding.point, binding.foot])}\\perp ${line(binding.line)}`);
        notes.push(
          snapshot.points[binding.foot]?.origin === 'given'
            ? `${tr('По условию')}: ${tr('точка {{0}} — основание перпендикуляра из точки {{1}} на прямую {{2}}', [plain(binding.foot), plain(binding.point), binding.line.map(plain).join('')])}.`
            : tr('Опускаем перпендикуляр из {{0}} на прямую {{1}}; {{2}} — его основание.', [
                plain(binding.point),
                binding.line.map(plain).join(''),
                plain(binding.foot),
              ]),
        );
        break;
      case 'metric.pythagoras-leg': {
        const hypotenuse = line([binding.a, binding.b]),
          known = line([binding.at, binding.a]),
          leg = line([binding.at, binding.b]);
        title ||= tr('Катет прямоугольного треугольника {{0}}', [[binding.a, binding.at, binding.b].map(plain).join('')]);
        add(
          `${leg}^{2}=${hypotenuse}^{2}-${known}^{2}`,
          closedOn(
            `${leg}^{2}=${radToTex(squared(binding.a, binding.b))}-${valueInContextTex(squared(binding.at, binding.a), 'factor')}`,
            radToTex(squared(binding.at, binding.b)),
          ),
        );
        if (needsLengthRoot()) add(`${leg}=${rootValue(squared(binding.at, binding.b)).tex}`);
        notes.push(tr('Треугольник прямоугольный; по теореме Пифагора вычитаем квадрат известного катета из квадрата гипотенузы.'));
        break;
      }
      case 'metric.pythagoras': {
        const hypotenuse = line([binding.a, binding.b]),
          first = line([binding.at, binding.a]),
          second = line([binding.at, binding.b]);
        const letters = `${hypotenuse}^{2}=${first}^{2}+${second}^{2}`;
        const numbers = `${radToTex(squared(binding.at, binding.a))}+${radToTex(squared(binding.at, binding.b))}`;
        const root = `${hypotenuse}=${rootValue(squared(binding.a, binding.b)).tex}`;
        const substituted = closedOn(`${hypotenuse}^{2}=${numbers}`, radToTex(squared(binding.a, binding.b)));
        // A row holds one sum: the root follows the substitution on its line, the letters keep theirs.
        if (!needsLengthRoot()) add(letters, substituted);
        else if (presentation.compactCalculations) add(letters, `${substituted},\\quad ${root}`);
        else add(letters, substituted, root);
        title ||= tr('Гипотенуза прямоугольного треугольника {{0}}', [[binding.a, binding.at, binding.b].map(plain).join('')]);
        if (!has('metric.right-triangle-altitude')) notes.push(tr('Треугольник прямоугольный; по теореме Пифагора.'));
        break;
      }
      case 'metric.right-triangle-altitude': {
        const triangle = [binding.a, binding.at, binding.b].map(tex).join('');
        const first = line([binding.at, binding.a]),
          second = line([binding.at, binding.b]);
        const hypotenuse = line([binding.a, binding.b]),
          altitude = line([binding.at, binding.foot]);

        title = tr('Высота прямоугольного треугольника {{0}}', [[binding.a, binding.at, binding.b].map(plain).join('')]);
        add(
          `2S_{${triangle}}=${first}\\cdot ${second}`,
          `2S_{${triangle}}=${hypotenuse}\\cdot ${altitude}`,
          `${altitude}^{2}=\\dfrac{${first}^{2}\\cdot ${second}^{2}}{${hypotenuse}^{2}}`,
          `${altitude}^{2}=${ratioSubstitutionTex([exactValue(squared(binding.at, binding.a)), exactValue(squared(binding.at, binding.b))], exactValue(squared(binding.a, binding.b)))}=${radToTex(squared(binding.at, binding.foot))}${needsLengthRoot() ? `,\\quad ${altitude}=${rootValue(squared(binding.at, binding.foot)).tex}` : ''}`,
        );
        notes.push(
          presentation.note?.() ??
            (app.premises.some((ref) => {
              const parent = archive.get(ref.app),
                claim = parent?.outputs[ref.output];
              return (
                parent?.rule === 'pyramid.stated-apothem' &&
                claim?.kind === 'length-sq' &&
                sameVertices(claim.segment, [binding.a, binding.b])
              );
            })
              ? tr('Приравниваем половину произведения катетов и половину произведения заданной гипотенузы на её высоту.')
              : tr(
                  'По теореме Пифагора находим гипотенузу прямоугольного треугольника. Приравниваем половину произведения катетов и половину произведения гипотенузы на её высоту.',
                )),
        );
        break;
      }
      case 'distance.perpendicular': {
        const name = distanceName(binding.point, binding.plane);
        add(`${name}=${line([binding.point, binding.foot])}=${rootValue(squared(binding.point, binding.foot)).tex}`);
        break;
      }
      case 'distance.affine-scale':
      case 'distance.share-scale': {
        const inverse = binding.kind === 'distance.affine-scale';
        const division = premises.find((claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division')!;
        const known = premises.find((claim): claim is Extract<Claim, { kind: 'distance-sq' }> => claim.kind === 'distance-sq')!;
        const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'distance-sq' }> => claim.kind === 'distance-sq')!;
        const t = division.a === binding.a ? division.t : radSub(RAD_ONE, division.t);
        const factor = inverse ? radDiv(RAD_ONE, radAbs(t))! : radAbs(t);
        title = tr('Расстояние от точки {{0}}', [plain(output.point)]);
        add(`${distanceName(binding.point, binding.plane)}=${radToTex(radAbs(t))}\\cdot ${distanceName(binding.b, binding.plane)}`);
        if (inverse)
          add(`${distanceName(binding.b, binding.plane)}=${radToTex(factor)}\\cdot ${distanceName(binding.point, binding.plane)}`);
        add(
          equalityChainTex([
            distanceName(output.point, binding.plane),
            productSubstitutionTex([factor, rootValue(known.value)]),
            rootValue(output.value).tex,
          ]),
        );
        notes.push(
          tr(
            '{{0}} лежит в ({{1}}). Ортогональная проекция сохраняет отношение отрезков на прямой {{2}}; расстояния до плоскости относятся как эти отрезки.',
            [plain(binding.a), plainPlane(binding.plane), plainLine(binding.a, binding.b)],
          ),
        );
        break;
      }
      case 'distance.zero':
        add(`${distanceName(binding.point, binding.plane)}=0`);
        notes.push(tr('Точка принадлежит плоскости, поэтому расстояние равно нулю.', []));
        break;
      default:
        return null;
    }
    return { title, lines, notes, uses: names.uses(), ...semanticCues(app, block) };
  }
  return {
    renderApplication,
    squared,
    areaValue,
    volumeValue,
    neededOutputs,
    semanticCues,
    premises: (app: Application) => app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
  };
}
