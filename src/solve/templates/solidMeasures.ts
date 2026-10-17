/** Native total fragments retain the checked partition, congruence provenance and exact roots. */
import { tr } from '../../i18n/messages';
import { exactValue, radToTex, rootSumValue, rootValue, type RootSumTerm } from '../../math/format';
import { radAdd, radFromInt, radFromRat, radMulRat, radSqrt } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Application, Claim, Cycle, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import {
  abbreviatedLabel,
  abbreviatedName,
  productSubstitutionTex,
  ratioSubstitutionTex,
  signedSumTex,
  sumLines,
  type SignedTerm,
} from '../helpers';
import { createMathNames, type createMathTemplate, type MathApplicationContext, type MathFragment } from './math';

/** An identity can share its producer's printed result only inside the same ordered block. */
export function solidIdentityFold(app: Application, proof: ReplayedProof, block: readonly Application[]): boolean {
  const at = block.indexOf(app),
    ref = app.premises[0];
  if (at < 0 || !ref) return false;
  const parent = proof.applications.find((entry) => entry.id === ref.app);
  if (!parent || !block.slice(0, at).includes(parent)) return false;
  const input = parent.outputs[ref.output],
    output = app.outputs[0];
  if (!input || factKey(input) !== ref.fact) return false;
  if (app.binding.kind === 'area.triangle-polygon')
    return (
      ['area.equilateral', 'area.right-triangle', 'area.base-altitude', 'area.heron'].includes(parent.rule) &&
      input.kind === 'triangle-area-sq' &&
      output?.kind === 'polygon-area-sq' &&
      factKey({ kind: 'polygon-area-sq', cycle: input.triangle, value: input.value }) === factKey(output)
    );
  return (
    app.binding.kind === 'solid.tetrahedron-volume' &&
    parent.binding.kind === 'volume.base-height' &&
    input.kind === 'tetra-volume-sq' &&
    output?.kind === 'solid-volume-sq' &&
    factKey({ kind: 'solid-volume-sq', vertices: input.tetra, value: input.value }) === factKey(output)
  );
}

/** Retain the actual separate criteria or the checked common-axis lemma; infer no symmetry. */
export function solidEstablishedOctahedronHeights(app: Application, proof?: ReplayedProof): boolean {
  const b = app.binding;
  if (b.kind !== 'solid.octahedron-volume' || !proof || app.premises.length !== 10) return false;
  const archive = new Map(proof.applications.map((entry) => [entry.id, entry]));
  if (
    !app.premises.every((ref) => {
      const claim = archive.get(ref.app)?.outputs[ref.output];
      return claim && factKey(claim) === ref.fact;
    })
  )
    return false;
  return [6, 8].every((slot, index) => {
    const parent = archive.get(app.premises[slot].app)!,
      claim = parent.outputs[app.premises[slot].output];
    const established =
      parent.binding.kind === 'perpendicular.two-directions'
        ? parent.binding.intersection === b.centre && parent.binding.plane === b.plane
        : parent.binding.kind === 'octahedron.central-axes' &&
          parent.binding.centre === b.centre &&
          parent.binding.plane === b.plane &&
          factKey({ kind: 'square', cycle: parent.binding.equator }) === factKey({ kind: 'square', cycle: b.equator }) &&
          parent.binding.poles.every((pole) => b.poles.includes(pole));
    return (
      established &&
      claim.kind === 'line-perp-plane' &&
      factKey(claim) === factKey({ kind: 'line-perp-plane', line: [b.poles[index], b.centre], plane: b.plane })
    );
  });
}

export function solidMeasuresProfile(
  app: Application,
  _consumed: ReadonlyMap<string, ReadonlySet<number>>,
  proof?: ReplayedProof,
  block: readonly Application[] = [],
): number | null {
  if (proof && solidIdentityFold(app, proof, block)) return 0;
  switch (app.binding.kind) {
    case 'area.triangle-polygon':
    case 'solid.tetrahedron-volume':
      return 1;
    case 'area.regular-fan':
      return 3;
    case 'solid.octahedron-volume':
      return solidEstablishedOctahedronHeights(app, proof) ? 5 : 8;
    case 'area.native-congruent-faces':
      return app.premises.length === 1 ? 2 : 4;
    case 'solid.surface-sum':
      return proof ? surfaceRowEnvelope(app, proof) : 9;
    default:
      return null;
  }
}
/** Maximum RU/EN lengths of the actual prose branches. Labels occur only in formulas/titles. */
export function solidMeasuresNoteProfile(
  app: Application,
  snapshot: ProofSnapshot,
  proof?: ReplayedProof,
  block: readonly Application[] = [],
): number | null {
  if (app.binding.kind === 'area.triangle-polygon' && proof && solidIdentityFold(app, proof, block)) return 0;
  switch (app.binding.kind) {
    case 'area.triangle-polygon':
      return 61;
    case 'area.regular-fan':
      return 165;
    case 'solid.tetrahedron-volume':
      return 72;
    case 'solid.octahedron-volume':
      return 205;
    case 'solid.surface-sum':
      return 156;
    case 'area.native-congruent-faces': {
      const figure = snapshot.figure,
        representative = app.binding.representative;
      if (!figure) throw Error('Native congruence profile requires its checked figure');
      if (figure.kind === 'box')
        return app.premises.length === 1 ? (app.binding.faces.length === 2 ? singleFaceNoteBound('box') : 126) : 160;
      if (figure.kind === 'regular-prism')
        return [figure.bottom, figure.top].some((cycle) => cycleKey(cycle) === cycleKey(representative))
          ? app.binding.faces.length === 2
            ? singleFaceNoteBound('prism')
            : 99
          : 159;
      return figure.kind === 'regular-pyramid' ? 146 : 156;
    }
    default:
      return null;
  }
}
const SINGLE_FACE_NOTES = {
  box: 'Противоположные грани прямоугольного параллелепипеда — равные прямоугольники.',
  prism: 'Основания призмы — равные многоугольники.',
} as const;
function singleFaceNoteBound(kind: keyof typeof SINGLE_FACE_NOTES) {
  return Math.max(...(['ru', 'en'] as const).map((locale) => tr(SINGLE_FACE_NOTES[kind], [], locale).length));
}
/** Printing limits never invalidate or narrow the mathematical certificate. */
export class SolidMeasureRenderingLimit extends Error {
  readonly code = 'solid-measure-rendering-limit';
  constructor(
    readonly rule: Application['rule'],
    readonly detail: string,
    readonly requiredRows: number,
    readonly summands: number,
  ) {
    super(`${rule}: ${detail}; ${summands} summands, arithmetic envelope ${requiredRows} physical rows (fragment limit 9)`);
    this.name = 'SolidMeasureRenderingLimit';
  }
}
function numericSurfaceLines(
  app: Application,
  terms: readonly Readonly<RootSumTerm>[],
  substitution: boolean,
): string[] & { readonly summands: number } {
  const parts: SignedTerm[] = [];
  const appendRad = (value: ReturnType<typeof radFromInt>, coefficient = radFromInt(1)) => {
    for (const term of value.terms) {
      const magnitude = { terms: [{ ...term, c: { n: term.c.n < 0n ? -term.c.n : term.c.n, d: term.c.d } }] };
      parts.push({
        tex:
          coefficient.terms.length === 1 && coefficient.terms[0].r === 1n && coefficient.terms[0].c.n === coefficient.terms[0].c.d
            ? radToTex(magnitude)
            : productSubstitutionTex([exactValue(coefficient), exactValue(magnitude)]),
        negative: term.c.n < 0n,
      });
    }
  };
  const total = rootSumValue([...terms]);
  if (!substitution && total.exact) appendRad(total.exact);
  else
    for (const term of terms) {
      const root = rootValue(term.radicand);
      if (root.exact) {
        if (substitution) appendRad(root.exact, radFromRat(term.coefficient));
        else appendRad(radMulRat(root.exact, term.coefficient));
      } else {
        if (term.radicand.terms.length > 2)
          throw new SolidMeasureRenderingLimit(
            app.rule,
            'an exact root radicand needs a separate arithmetic presentation',
            1 + Math.ceil(term.radicand.terms.length / 2),
            term.radicand.terms.length,
          );
        parts.push({ tex: productSubstitutionTex([exactValue(radFromRat(term.coefficient)), root]) });
      }
    }
  const rows: string[] = [];
  for (let at = 0; at < parts.length; at += 2) {
    const chunk = parts.slice(at, at + 2);
    rows.push(`${at === 0 ? 'S=' : chunk[0].negative ? '\\qquad{}' : '\\qquad{}+'}${signedSumTex(chunk)}`);
  }
  return Object.assign(rows, { summands: parts.length });
}
const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
type Area = Extract<Claim, { kind: 'polygon-area-sq' }>;

/** Merge symbolic face terms only through actual reachable congruence applications. */
function surfaceGroups(app: Application, archive: ReadonlyMap<string, Application>, areas: readonly Area[]) {
  const parent = new Map(areas.map((area) => [cycleKey(area.cycle), cycleKey(area.cycle)]));
  const root = (key: string): string => (parent.get(key) === key ? key : root(parent.get(key)!));
  const seen = new Set<string>();
  const visit = (current: Application) => {
    if (seen.has(current.id)) return;
    seen.add(current.id);
    current.premises.forEach((edge) => visit(archive.get(edge.app)!));
    if (current.binding.kind !== 'area.native-congruent-faces') return;
    const keys = current.binding.faces.map(cycleKey).filter((key) => parent.has(key));
    for (const key of keys.slice(1)) parent.set(root(key), root(keys[0]));
  };
  visit(app);
  const groups = new Map<string, Area[]>();
  for (const area of areas) {
    const key = root(cycleKey(area.cycle));
    groups.set(key, [...(groups.get(key) ?? []), area]);
  }
  return [...groups.values()];
}

/** The symbolic partition follows actual congruence ancestry; arithmetic counts retain every exact summand. */
function surfaceRowEnvelope(app: Application, proof: ReplayedProof): number {
  const archive = new Map(proof.applications.map((parent) => [parent.id, parent])),
    areas = app.premises.map((ref) => archive.get(ref.app)?.outputs[ref.output]).filter((c): c is Area => c?.kind === 'polygon-area-sq'),
    output = app.outputs.find((c) => c.kind === 'solid-surface-area');
  if (!output || !areas.length) return 9;
  const groups = surfaceGroups(app, archive, areas),
    terms = output.terms,
    total = rootSumValue(terms),
    substitutionParts = terms.reduce((sum, term) => sum + (rootValue(term.radicand).exact?.terms.length ?? 1), 0),
    numericParts = total.exact?.terms.length ?? substitutionParts,
    numericRows = Math.ceil(numericParts / 2),
    substitutionRows = Math.ceil(substitutionParts / 2),
    symbolicRows = groups.length <= 3 ? Math.ceil(groups.length / 2) : 1,
    head = symbolicRows + numericRows > 9 ? 1 : symbolicRows;
  // Unprintable arithmetic keeps the ordinary leaf envelope during proof ranking.
  // Rendering reports SolidMeasureRenderingLimit and the adapter retains the certificate.
  if (head + numericRows > 9) return 9;
  // The renderer may omit an identical substitution, but never prints more rows than this envelope.
  return head + numericRows + (head + numericRows + substitutionRows <= 9 ? substitutionRows : 0);
}
export function createSolidMeasuresTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: ReturnType<typeof createMathTemplate>) {
  if (proof.snapshot !== snapshot.id) throw new Error('Solid measure fragment needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app: Application, context: MathApplicationContext): MathFragment | null => {
    if (solidMeasuresProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Solid measure fragment application is outside its checked proof');
    const binding = app.binding,
      inputs = math.premises(app),
      names = createMathNames(context.naming, context.onUse);
    const { plain, tex, line, plane } = names;
    const label = (cycle: Cycle) => abbreviatedName(cycle.map(tex));
    const areaName = (cycle: Cycle) => `S_{${label(cycle)}}`;
    const segments: LineRef[] = [],
      planes: string[] = [],
      lines: string[] = [],
      notes: string[] = [];
    let title = context.title ?? '';
    const cue = (cycle: Cycle) => {
      cycle.forEach(plain);
      cycle.forEach((p, i) => segments.push([p, cycle[(i + 1) % cycle.length]]));
    };
    const outputArea = () => {
      const output = app.outputs.find((c): c is Area => c.kind === 'polygon-area-sq');
      if (!output) throw new Error('Missing checked polygon area');
      return output;
    };
    const volume = () => {
      const output = app.outputs.find((c): c is Extract<Claim, { kind: 'solid-volume-sq' }> => c.kind === 'solid-volume-sq');
      if (!output) throw new Error('Missing checked whole volume');
      return rootValue(output.value);
    };
    switch (binding.kind) {
      case 'area.triangle-polygon':
        title ||= tr('Площадь треугольника {{0}}', [abbreviatedLabel(binding.cycle.map(plain))]);
        if (!solidIdentityFold(app, proof, context.block.applications)) {
          lines.push(`${areaName(binding.cycle)}=${rootValue(outputArea().value).tex}`);
          notes.push(tr('Контур является этим треугольником; его площадь уже доказана.'));
        }
        cue(binding.cycle);
        break;
      case 'area.regular-fan': {
        const triangle = inputs[2];
        if (triangle.kind !== 'triangle-area-sq') throw new Error('Missing measured central triangle');
        const name = areaName(binding.cycle),
          part = areaName([binding.centre, binding.cycle[0], binding.cycle[1]]);
        title ||= tr('Площадь правильного многоугольника {{0}}', [abbreviatedLabel(binding.cycle.map(plain))]);
        lines.push(
          `${name}=${binding.cycle.length}\\cdot ${part}`,
          `${name}=${productSubstitutionTex([exactValue(radFromInt(binding.cycle.length)), rootValue(triangle.value)])}`,
          `${name}=${rootValue(outputArea().value).tex}`,
        );
        notes.push(
          tr(
            'Доказанный центр разбивает правильный многоугольник на равные треугольники. Умножаем доказанную площадь одного из них на число сторон.',
          ),
        );
        cue(binding.cycle);
        binding.cycle.forEach((p) => segments.push([binding.centre, p]));
        plain(binding.centre);
        break;
      }
      case 'solid.tetrahedron-volume':
        title ||= tr('Объём тетраэдра {{0}}', [abbreviatedLabel(binding.vertices.map(plain))]);
        if (!solidIdentityFold(app, proof, context.block.applications)) lines.push(`V=${volume().tex}`);
        notes.push(tr('Этот тетраэдр составляет всё тело; его объём уже доказан.'));
        binding.vertices.forEach((p, i) => binding.vertices.slice(i + 1).forEach((q) => segments.push([p, q])));
        break;
      case 'solid.octahedron-volume': {
        const area = inputs[0],
          first = inputs.at(-3),
          second = inputs.at(-1);
        if (area.kind !== 'polygon-area-sq' || first?.kind !== 'length-sq' || second?.kind !== 'length-sq')
          throw new Error('Missing checked octahedral heights or equator area');
        const h = radAdd(radSqrt(first.value)!, radSqrt(second.value)!);
        const firstName = line([binding.poles[0], binding.centre]),
          secondName = line([binding.poles[1], binding.centre]);
        title ||= tr('Объём октаэдра');
        if (!solidEstablishedOctahedronHeights(app, proof))
          lines.push(
            `${firstName}\\perp (${plane(binding.plane)})`,
            `${secondName}\\perp (${plane(binding.plane)})`,
            `${tex(binding.centre)}\\in (${plane(binding.plane)})`,
          );
        // The consumed geometric outputs already establish the two perpendiculars and their common foot.
        // Still visit the semantic plane and retain its cues even when its equations are not restated.
        plane(binding.plane);
        plain(binding.centre);
        lines.push(
          `h=${firstName}+${secondName}`,
          `h=${rootValue(first.value).tex}+${rootValue(second.value).tex}`,
          `V=\\dfrac13 ${areaName(binding.equator)}\\cdot h`,
          `V=${ratioSubstitutionTex([rootValue(area.value), exactValue(h)], exactValue(radFromInt(3)))}`,
          `V=${volume().tex}`,
        );
        notes.push(
          tr(
            'Сечение по экватору делит октаэдр на две пирамиды по разные стороны общей плоскости. Складываем их объёмы: площадь основания умножаем на сумму доказанных высот и делим на три.',
          ),
        );
        cue(binding.equator);
        binding.poles.forEach((pole) => {
          plain(pole);
          segments.push([pole, binding.centre]);
          binding.equator.forEach((p) => segments.push([pole, p]));
        });
        planes.push(binding.plane);
        break;
      }
      case 'area.native-congruent-faces': {
        const measured = inputs[0];
        if (measured.kind !== 'polygon-area-sq') throw new Error('Missing representative area');
        title ||= tr('Площади равных граней');
        if (inputs.length === 4) {
          const edges = inputs.slice(1);
          if (!edges.every((c) => c.kind === 'length-sq')) throw new Error('Missing three equal cube edge metrics');
          lines.push(`${line(edges[0].segment)}=${line(edges[1].segment)}`, `${line(edges[1].segment)}=${line(edges[2].segment)}`);
        }
        const count = binding.faces.length - 1;
        const index = count === 1 ? '' : count === 2 ? ',\\quad i=1,2' : `,\\quad i=1,\\ldots,${count}`;
        const other = binding.faces.find((face) => cycleKey(face) !== cycleKey(binding.representative));
        const symbol = count === 1 && other ? areaName(other) : 'S_i';
        lines.push(`${symbol}=${areaName(binding.representative)}${index}`, `${symbol}=${rootValue(measured.value).tex}${index}`);
        const figure = snapshot.figure;
        if (!figure) throw new Error('Native congruence requires its checked figure');
        if (
          count === 1 &&
          inputs.length === 1 &&
          (figure.kind === 'box' ||
            (figure.kind === 'regular-prism' &&
              [figure.bottom, figure.top].some((face) => cycleKey(face) === cycleKey(binding.representative))))
        )
          notes.push(tr(SINGLE_FACE_NOTES[figure.kind === 'box' ? 'box' : 'prism']));
        else if (figure.kind === 'box')
          notes.push(
            inputs.length === 4
              ? tr(
                  'Три смежных ребра прямоугольного параллелепипеда доказанно равны, поэтому его грани — равные квадраты. Здесь S_i — площади остальных выделенных граней.',
                )
              : tr(
                  'Противоположные грани прямоугольного параллелепипеда — равные прямоугольники. Здесь S_i — площади остальных выделенных граней.',
                ),
          );
        else if (figure.kind === 'regular-prism')
          notes.push(
            cycleKey(binding.representative) === cycleKey(figure.bottom) || cycleKey(binding.representative) === cycleKey(figure.top)
              ? tr('Основания призмы — равные многоугольники. Здесь S_i — площади остальных выделенных граней.')
              : tr(
                  'Боковые грани правильной призмы — прямоугольники с общей высотой и равными сторонами основания. Здесь S_i — площади остальных выделенных граней.',
                ),
          );
        else if (figure.kind === 'regular-pyramid')
          notes.push(
            tr('Повороты вокруг высоты правильной пирамиды совмещают её боковые грани. Здесь S_i — площади остальных выделенных граней.'),
          );
        else
          notes.push(
            tr(
              'Грани правильного тетраэдра или октаэдра — равносторонние треугольники с одинаковой длиной стороны. Здесь S_i — площади остальных выделенных граней.',
            ),
          );
        binding.faces.forEach(cue);
        break;
      }
      case 'solid.surface-sum': {
        const areas = inputs.filter((c): c is Area => c.kind === 'polygon-area-sq');
        const output = app.outputs.find((c): c is Extract<Claim, { kind: 'solid-surface-area' }> => c.kind === 'solid-surface-area');
        if (!output || areas.length !== binding.faces.length) throw new Error('Missing checked complete face partition');
        const groups = surfaceGroups(app, archive, areas);
        const symbolic = groups.map((group) =>
          group.length === 1 ? areaName(group[0].cycle) : `${group.length}\\cdot ${areaName(group[0].cycle)}`,
        );
        title ||= tr('Площадь полной поверхности');
        const numeric = numericSurfaceLines(app, output.terms, false);
        const substitution = numericSurfaceLines(app, output.terms, true);
        const symbolicRows = groups.length <= 3 ? sumLines('S', symbolic, null) : [`S=\\sum_{i=1}^{${binding.faces.length}}S_i`];
        if (symbolicRows.length + numeric.length > 9) {
          if (1 + numeric.length > 9)
            throw new SolidMeasureRenderingLimit(
              app.rule,
              'the exact surface sum needs multiple arithmetic blocks',
              1 + numeric.length,
              numeric.summands,
            );
          lines.push(`S=\\sum_{i=1}^{${binding.faces.length}}S_i`);
        } else lines.push(...symbolicRows);
        if (substitution.join('') !== numeric.join('') && lines.length + substitution.length + numeric.length <= 9)
          lines.push(...substitution);
        lines.push(...numeric);
        notes.push(
          groups.length <= 3
            ? tr(
                'Каждая грань учтена ровно один раз. Множители в буквенной сумме получены из доказанного равенства граней; числовая сумма использует все доказанные площади.',
              )
            : tr(
                'Здесь S_i — доказанная площадь каждой грани. Все грани учтены ровно один раз; в числовой сумме собраны только одинаковые доказанные слагаемые.',
              ),
        );
        binding.faces.forEach(cue);
        break;
      }
    }
    return { title, lines, notes, segments, planes, uses: names.uses() };
  };
}
