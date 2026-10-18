/** Bounded school stages retain the full checked boundary, metric and classification ancestry. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radAbs, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { consumedSlots } from '../templates/math';
import type { SectionTeachingModel, TeachingRow, TeachingStage } from './teachingModel';
import { sectionCapability } from '../rules/sectionSources';
import { directedScaleValue } from '../rules/sectionRatios';

const SUPPORTED = new Set([
  'source.admit',
  'definition.box',
  'definition.regular-base',
  'definition.general-base',
  'definition.general-extrusion',
  'definition.general-height',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'incidence.noncollinear-plane',
  'position.native-outside',
  'position.division-outside',
  'construction.parallel-intersection',
  'construction.midpoint',
  'section.native-face',
  'section.plane-definition',
  'section.direction-contained',
  'section.direction-transfer',
  'section.nonparallel',
  'section.nonparallel-transfer',
  'section.noncollinear',
  'section.noncollinear-transfer',
  'section.parallel-membership',
  'section.parallel-intercept',
  'section.parallel-division-transfer',
  'section.thales',
  'section.thales-converse',
  'section.scale-compose',
  'section.scale-length',
  'section.parallelogram',
  'section.boundary',
  'parallel.on-line',
  'parallel.transitive',
  'parallel.midpoint-transfer',
  'parallel.perpendicular-transfer',
  'regular.parallel-chords',
  'regular.centre',
  'pyramid.height-direction',
  'pyramid.stated-height',
  'section.diagonal-midpoints',
  'perpendicular.plane-direction',
  'perpendicular.parallel-normal',
  'perpendicular.two-directions',
  'metric.pythagoras',
  'metric.division-length',
  'metric.affine-length',
  'metric.equal-segment',
  'length.cosine',
  'angle.parallelogram-supplement',
  'section.pyramid-lateral-congruence',
  'section.congruent-cevians',
  'section.shape',
  'section.kind-goal',
]);
const NOTES = {
  boundary:
    'Теорема Фалеса и параллельные следы дают остальные вершины. Две точки грани и точка вне неё неколлинеарны. Полные пересечения на всех гранях замыкают контур сечения.',
  metric:
    'Используем заданные длины и прямые углы. Теорема Пифагора и теорема косинусов дают необходимые диагонали; формула медианы и её обобщение для направленной доли дают отрезки до точек деления. Одинаковые вычисления записываем общей цепочкой равенств.',
  lateral:
    'Центр правильного основания равноудалён от его вершин. Перпендикулярная основанию высота общая, поэтому прямоугольные треугольники с равными катетами имеют равные гипотенузы. Стороны правильного основания также равны.',
  equilateral: 'Все три стороны имеют равные положительные квадраты, поэтому их длины равны. Получаем равносторонний треугольник.',
  square:
    'У параллелограмма есть прямой угол и равные соседние стороны. Поэтому все его углы прямые, а все стороны равны. Получаем квадрат.',
  rhombus:
    'Обе пары противоположных сторон параллельны, а соседние стороны равны. Неравенство Пифагора исключает прямой угол, поэтому это ромб, который не является квадратом.',
  parallelogram:
    'Обе пары противоположных сторон параллельны. Соседние стороны не равны, поэтому это не ромб. Неравенство Пифагора исключает прямой угол и прямоугольник. Получаем параллелограмм.',
  right:
    'Параллельные основания не равны, поэтому это трапеция. Равенство Пифагора даёт прямой угол между основанием и боковой стороной. Получаем прямоугольную трапецию.',
  trap: 'Параллельные основания не равны. Боковые стороны различны, поэтому трапеция не равнобедренная. Неравенства Пифагора исключают прямые углы при обоих концах основания. Получаем трапецию общего вида.',
  equalLegs:
    'Параллельные основания не равны, а квадраты длин боковых сторон равны и положительны. Следовательно, боковые стороны равны и сечение является равнобедренной трапецией.',
  triangle:
    'Две стороны равны, третья отличается от них. Ни один квадрат стороны не равен сумме двух остальных квадратов, поэтому прямого угла нет. Получаем равнобедренный треугольник.',
  rectangle:
    'Обе пары противоположных сторон параллельны. Прямая, перпендикулярная двум пересекающимся прямым грани, перпендикулярна её плоскости и любой прямой в ней. Поэтому угол параллелограмма прямой. Неравные соседние стороны исключают квадрат.',
  iso: 'Треугольники равны по трём сторонам. Равные доли дают равные отрезки из соответствующих вершин; меньшие треугольники равны по двум сторонам и углу между ними. Боковые стороны сечения равны. Неравные параллельные основания задают равнобедренную трапецию.',
  general:
    'Параллельность противоположных сторон определяет параллелограмм или единственную пару оснований трапеции. Доказанные длины проверяют равенство соседних сторон или боковых сторон. Равенство Пифагора проверяет прямые углы; неравенства исключают более специальные виды.',
} as const;

export function kindTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const archive = new Map(proof.applications.map((a) => [a.id, a])),
    root = archive.get(proof.root.app),
    claim = root?.outputs[proof.root.output];
  if (
    root?.binding.kind !== 'section.kind-goal' ||
    claim?.kind !== 'section-kind' ||
    claim.value === 'regular-polygon' ||
    snapshot.id !== proof.snapshot
  )
    return null;
  const cap = sectionCapability(snapshot);
  if (!cap || !['native-section', 'parallel-face-section'].includes(cap.family) || proof.applications.some((a) => !SUPPORTED.has(a.rule)))
    return null;
  const nativeRectangle = cap.family === 'native-section' && ['box-diagonal-rectangle', 'box-opposite-edge-rectangle'].includes(cap.orbit);
  const boundaries = proof.applications.filter((a) => a.binding.kind === 'section.boundary');
  if (
    !boundaries.length ||
    boundaries.some(
      (a) =>
        a.binding.kind !== 'section.boundary' ||
        factKey({ kind: 'convex-polygon', cycle: a.binding.cycle }) !== factKey({ kind: 'convex-polygon', cycle: claim.cycle }),
    )
  )
    return null;
  const ancestors = new Set<string>();
  function visit(app: Application) {
    if (ancestors.has(app.id)) return;
    ancestors.add(app.id);
    for (const ref of app.premises) {
      const parent = archive.get(ref.app);
      if (!parent) throw Error('Missing classification parent');
      visit(parent);
    }
  }
  boundaries.forEach(visit);
  const boundaryChain = new Set(ancestors);
  ancestors.clear();
  for (const app of proof.applications)
    if (
      app.rule === 'section.pyramid-lateral-congruence' ||
      (nativeRectangle && app.rule === 'section.parallelogram') ||
      (app.outputs.some((c) => c.kind === 'length-sq') &&
        !(
          ['metric.affine-length', 'metric.division-length', 'section.scale-length'].includes(app.rule) &&
          app.outputs.some((c) => c.kind === 'length-sq' && c.segment.every((point) => claim.cycle.includes(point)))
        ))
    )
      visit(app);
  const metricChain = new Set(ancestors);
  const centrePyramid =
    snapshot.figure?.kind === 'general-pyramid' && snapshot.figure.vertical.foot.kind === 'parallelogram-centre' ? snapshot.figure : null;
  let baseChain = new Set<string>();
  if (centrePyramid) {
    ancestors.clear();
    const base = new Set(centrePyramid.base.cycle);
    const centres = new Set(
      proof.applications.flatMap((app) => (app.binding.kind === 'definition.general-height' ? [app.binding.foot] : [])),
    );
    for (const app of proof.applications)
      if (app.outputs.some((c) => c.kind === 'length-sq' && c.segment.every((p) => base.has(p) || centres.has(p)))) visit(app);
    baseChain = new Set(ancestors);
  }
  const groups: Application[][] = centrePyramid ? [[], [], [], []] : [[], [], []],
    last = groups.length - 1;
  for (const app of proof.applications)
    groups[
      boundaryChain.has(app.id) ||
      ((centrePyramid || snapshot.figure?.kind === 'general-prism' || snapshot.figure?.kind === 'general-pyramid') &&
        app.rule === 'source.admit')
        ? 0
        : centrePyramid && baseChain.has(app.id)
          ? 1
          : metricChain.has(app.id)
            ? centrePyramid
              ? 2
              : 1
            : last
    ].push(app);
  const consumed = consumedSlots(proof),
    input = (app: Application) => app.premises.map((r) => archive.get(r.app)!.outputs[r.output]);
  const literal = new Set<string>(),
    displayed = new Set<string>();
  const record = (app: Application, c: Claim) => literal.add(`${app.id}:${factKey(c)}`);
  const rows: TeachingRow[][] = groups.map(() => []),
    seen: Map<string, { row: TeachingRow; segments: LineRef[] }>[] = groups.map(() => new Map());
  const push = (phase: number, app: Application, emit: TeachingRow['emit']) => rows[phase].push({ app: app.id, emit });
  const introductions = new Map(proof.applications.flatMap((app) => app.introduces.map((point) => [point, app.id] as const))),
    known = new Map<string, Set<string>>();
  function ancestryOf(id: string): Set<string> {
    if (known.has(id)) return known.get(id)!;
    const result = new Set([id]);
    known.set(id, result);
    for (const parent of archive.get(id)!.premises) for (const prior of ancestryOf(parent.app)) result.add(prior);
    return result;
  }
  const canName = (id: string, points: readonly string[]) =>
    points.every((point) => !introductions.has(point) || ancestryOf(id).has(introductions.get(point)!));
  const normals = new Map<string, { phase: number; app: string; plane: string; lines: LineRef[] }>();
  const numeric = (
    phase: number,
    app: Application,
    segment: LineRef,
    signature: string,
    calculation: string,
    formula?: TeachingRow['emit'],
  ) => {
    const result = app.outputs.find((c) => c.kind === 'length-sq' && factKey({ ...c, segment }) === factKey(c));
    if (!result) throw Error('Missing displayed metric output');
    record(app, result);
    if (displayed.has(factKey(result))) return;
    displayed.add(factKey(result));
    let key = signature;
    const previous = seen[phase].get(key);
    if (previous) {
      const points = [...previous.segments.flat(), ...segment],
        owner = [previous.row.app, app.id].find((id) => canName(id, points));
      if (owner && previous.segments.length < 3) {
        if (owner !== previous.row.app) {
          const replacement = { ...previous.row, app: owner };
          rows[phase][rows[phase].indexOf(previous.row)] = replacement;
          previous.row = replacement;
        }
        previous.segments.push(segment);
        return;
      }
      key = `${signature}:${app.id}`;
    }
    if (formula) push(phase, app, formula);
    const segments = [segment],
      row: TeachingRow = { app: app.id, emit: (n) => `${segments.map((side) => `${n.line(side)}^{2}`).join('=')}=${calculation}` };
    seen[phase].set(key, { row, segments });
    rows[phase].push(row);
  };
  for (const [phase, apps] of groups.entries())
    for (const app of apps) {
      const b = app.binding,
        inputs = input(app),
        used = app.outputs.filter((_c, i) => consumed.get(app.id)?.has(i));
      for (const c of used)
        if (
          c.kind === 'orthogonal-directions' &&
          proof.applications.some(
            (child) =>
              ['section.shape', 'section.kind-goal'].includes(child.rule) &&
              child.premises.some((ref) => ref.app === app.id && factKey(app.outputs[ref.output]) === factKey(c)),
          )
        ) {
          record(app, c);
          push(phase, app, (n) => `${n.line(c.first)}\\perp ${n.line(c.second)}`);
        }
      const ls = (side: LineRef) => {
        const c = inputs.find((c) => c.kind === 'length-sq' && factKey({ ...c, segment: side }) === factKey(c));
        if (c?.kind !== 'length-sq') throw Error('Missing literal metric premise');
        return c.value;
      };
      if (b.kind === 'source.admit')
        for (const c of used) {
          if (c.kind === 'length-sq') numeric(phase, app, c.segment, `given:${stableKey(c.value)}`, radToTex(c.value));
          else if (c.kind === 'division') {
            record(app, c);
            if (displayed.has(factKey(c))) continue;
            displayed.add(factKey(c));
            push(phase, app, (n) => `\\dfrac{\\overline{${n.line([c.a, c.point])}}}{\\overline{${n.line([c.a, c.b])}}}=${radToTex(c.t)}`);
          } else if (c.kind === 'angle') {
            if (c.target.kind !== 'rays') return null;
            record(app, c);
            push(phase, app, (n) =>
              c.target.kind === 'rays'
                ? `\\cos\\angle ${[c.target.first, c.target.at, c.target.second].map(n.tex).join('')}=${c.value.cosSign === 0 ? '0' : `${c.value.cosSign < 0 ? '-' : ''}${rootValue(c.value.cosSquared).tex}`}`
                : '',
            );
          }
        }
      if (b.kind === 'construction.midpoint' || b.kind === 'section.diagonal-midpoints')
        for (const c of used) if (c.kind === 'division') record(app, c);
      if (b.kind === 'construction.midpoint')
        push(phase, app, (n) => `${n.tex(b.point)}\\in ${n.line([b.a, b.b])},\\quad ${n.line([b.a, b.point])}=${n.line([b.point, b.b])}`);
      if (b.kind === 'construction.parallel-intersection')
        push(
          phase,
          app,
          (n) => `${n.tex(b.point)}\\in ${n.line(b.carrier)},\\quad ${n.line([b.through, b.point])}\\parallel ${n.line(b.direction)}`,
        );
      if (b.kind === 'section.parallel-intercept' || b.kind === 'section.thales')
        for (const c of used)
          if (c.kind === 'division') {
            record(app, c);
            if (displayed.has(factKey(c))) continue;
            displayed.add(factKey(c));
            push(phase, app, (n) => `\\dfrac{\\overline{${n.line([c.a, c.point])}}}{\\overline{${n.line([c.a, c.b])}}}=${radToTex(c.t)}`);
          }
      if (nativeRectangle && b.kind === 'section.parallel-membership')
        push(
          phase,
          app,
          (n) => `${n.line([b.through, b.point])}\\parallel ${n.line(b.direction)},\\quad ${n.tex(b.point)}\\in (${n.plane(b.plane)})`,
        );
      if (b.kind === 'section.boundary' && app.id === boundaries[boundaries.length - 1].id) {
        if (nativeRectangle)
          b.faces.forEach((face, at) =>
            push(phase, app, (n) => `${n.line([b.cycle[at], b.cycle[(at + 1) % b.cycle.length]])}\\subset (${face.map(n.tex).join('')})`),
          );
        push(phase, app, (n) => `\\Sigma=${b.cycle.map(n.tex).join('')}`);
      }
      if (nativeRectangle && b.kind === 'section.parallelogram') {
        const [a, c, c1, a1] = b.cycle;
        push(phase, app, (n) => `${n.line([a, c])}\\parallel ${n.line([a1, c1])},\\quad ${n.line([a, c])}=${n.line([a1, c1])}`);
        push(phase, app, (n) => `${n.line([a, a1])}\\parallel ${n.line([c, c1])},\\quad ${n.line([a, a1])}=${n.line([c, c1])}`);
      }
      if (b.kind === 'metric.pythagoras') {
        const x = ls([b.at, b.a]),
          y = ls([b.at, b.b]),
          out = used.find((c) => c.kind === 'length-sq');
        if (out?.kind !== 'length-sq') return null;
        numeric(
          phase,
          app,
          out.segment,
          `pyth:${stableKey([x, y].sort((a, b) => stableKey(a).localeCompare(stableKey(b))))}`,
          `${radToTex(x)}+${radToTex(y)}=${radToTex(out.value)}`,
          (n) => `${n.line(out.segment)}^{2}=${n.line([b.at, b.a])}^{2}+${n.line([b.at, b.b])}^{2}`,
        );
      }
      if (b.kind === 'metric.affine-length') {
        const d = inputs.find((c) => c.kind === 'division'),
          out = used.find((c) => c.kind === 'length-sq');
        if (d?.kind !== 'division' || out?.kind !== 'length-sq') return null;
        const t = d.a === b.a ? d.t : radSub(RAD_ONE, d.t),
          u = radSub(RAD_ONE, t),
          x = ls([b.vertex, b.a]),
          y = ls([b.vertex, b.b]),
          z = ls([b.a, b.b]);
        const calc = `${radToTex(u)}\\cdot (${radToTex(x)}-${radToTex(t)}\\cdot ${radToTex(z)})+${radToTex(t)}\\cdot ${radToTex(y)}=${radToTex(out.value)}`;
        const pair = radEq(t, u) ? [x, y].sort((a, b) => stableKey(a).localeCompare(stableKey(b))) : [x, y];
        numeric(
          phase,
          app,
          out.segment,
          `affine:${stableKey([t, ...pair, z])}`,
          calc,
          (n) =>
            `${n.line(out.segment)}^{2}=(1-t)\\cdot (${n.line([b.vertex, b.a])}^{2}-t\\cdot ${n.line([b.a, b.b])}^{2})+t\\cdot ${n.line([b.vertex, b.b])}^{2},\\quad t=${radToTex(t)}`,
        );
      }
      if (b.kind === 'metric.division-length') {
        const d = inputs.find((c) => c.kind === 'division');
        if (d?.kind !== 'division') return null;
        for (const out of used)
          if (out.kind === 'length-sq') {
            const endpoint = out.segment.find((p) => p !== d.point)!;
            const t = endpoint === d.a ? d.t : radSub(RAD_ONE, d.t),
              x = ls([d.a, d.b]);
            numeric(
              phase,
              app,
              out.segment,
              `division:${stableKey([radSquare(t), x])}`,
              `${radToTex(radSquare(t))}\\cdot ${radToTex(x)}=${radToTex(out.value)}`,
              (n) => `${n.line(out.segment)}^{2}=(${radToTex(t)})^{2}\\cdot ${n.line([d.a, d.b])}^{2}`,
            );
          }
      }
      if (b.kind === 'metric.equal-segment')
        for (const out of used)
          if (out.kind === 'length-sq') numeric(phase, app, out.segment, `equal:${stableKey(out.value)}`, radToTex(out.value));
      if (b.kind === 'section.scale-length') {
        const out = used.find((c) => c.kind === 'length-sq'),
          scale = inputs.find((c) => c.kind === 'directed-scale' || c.kind === 'equal-directed-segments');
        if (out?.kind !== 'length-sq') return null;
        record(app, out);
        if (!scale) return null;
        const factor = directedScaleValue(scale, b.first, b.second);
        if (!factor) return null;
        push(
          phase,
          app,
          (n) =>
            `${n.line(b.first)}=${radToTex(radAbs(factor))}\\cdot ${n.line(b.second)}=${radToTex(radAbs(factor))}\\cdot ${rootValue(ls(b.second)).tex}=${rootValue(out.value).tex}`,
        );
      }
      if (b.kind === 'pyramid.height-direction' || b.kind === 'definition.general-height' || b.kind === 'pyramid.stated-height') {
        const foot = b.kind === 'definition.general-height' ? b.foot : b.centre;
        const height = used.find((c) => c.kind === 'length-sq'),
          normal = app.outputs.find((c) => c.kind === 'line-perp-plane');
        if (height) record(app, height);
        const newHeight = height && !displayed.has(factKey(height)),
          newNormal = normal && !displayed.has(factKey(normal));
        if (newHeight) displayed.add(factKey(height));
        if (newNormal) displayed.add(factKey(normal));
        if (newHeight || newNormal)
          push(phase, app, (n) =>
            [
              ...(newNormal ? [`${n.line([b.apex, foot])}\\perp (${n.plane(b.base)})`] : []),
              ...(newHeight && height.kind === 'length-sq' ? [`${n.line(height.segment)}=${rootValue(height.value).tex}`] : []),
            ].join(',\\quad '),
          );
      }
      if (b.kind === 'section.pyramid-lateral-congruence') {
        for (const c of used) if (c.kind === 'equal-length') record(app, c);
        push(phase, app, (n) =>
          app.outputs.flatMap((c) => (c.kind === 'equal-length' ? [`${n.line(c.first)}=${n.line(c.second)}`] : [])).join(',\\quad '),
        );
      }
      if (b.kind === 'section.congruent-cevians') {
        for (const c of used) if (c.kind === 'equal-length') record(app, c);
        push(
          phase,
          app,
          (n) => `\\triangle ${b.firstTriangle.map(n.tex).join('')}\\cong\\triangle ${b.secondTriangle.map(n.tex).join('')}`,
        );
        push(phase, app, (n) => `${n.line([b.firstTriangle[2], b.first])}=${n.line([b.secondTriangle[2], b.second])}`);
      }
      if (
        b.kind === 'perpendicular.plane-direction' &&
        !inputs.some((c) => c.kind === 'line-perp-plane' && c.plane === b.plane && factKey({ ...c, line: b.normal }) === factKey(c))
      ) {
        const key = `${phase}:${b.plane}`,
          group = normals.get(key);
        if (group) {
          if (
            !group.lines.some(
              (side) =>
                factKey({ kind: 'length-sq', segment: side, value: RAD_ONE }) ===
                factKey({ kind: 'length-sq', segment: b.normal, value: RAD_ONE }),
            )
          )
            group.lines.push(b.normal);
        } else {
          const lines = [b.normal];
          normals.set(key, { phase, app: app.id, plane: b.plane, lines });
          push(phase, app, (n) => `${lines.map(n.line).join(',')}\\perp (${n.plane(b.plane)})`);
        }
      }
      if (b.kind === 'length.cosine') {
        const x = ls([b.at, b.first]),
          y = ls([b.at, b.second]),
          angle = inputs.find((c) => c.kind === 'angle'),
          out = used.find((c) => c.kind === 'length-sq');
        if (angle?.kind !== 'angle' || out?.kind !== 'length-sq') return null;
        const cos = angle.value.cosSign === 0 ? '0' : `${angle.value.cosSign < 0 ? '-' : ''}${rootValue(angle.value.cosSquared).tex}`;
        numeric(
          phase,
          app,
          out.segment,
          `cosine:${stableKey([x, y, angle.value])}`,
          `${radToTex(x)}+(${radToTex(y)}-2\\cdot ${rootValue(radMul(x, y)).tex}\\cdot (${cos}))=${radToTex(out.value)}`,
          (n) =>
            `${n.line(out.segment)}^{2}=${n.line([b.at, b.first])}^{2}+(${n.line([b.at, b.second])}^{2}-2\\cdot ${n.line([b.at, b.first])}\\cdot ${n.line([b.at, b.second])}\\cdot \\cos\\angle ${[b.first, b.at, b.second].map(n.tex).join('')})`,
        );
      }
      if (b.kind === 'angle.parallelogram-supplement')
        for (const c of used)
          if (c.kind === 'angle' && c.target.kind === 'rays') {
            const target = c.target;
            record(app, c);
            push(
              phase,
              app,
              (n) =>
                `\\cos\\angle ${[target.first, target.at, target.second].map(n.tex).join('')}=${c.value.cosSign === 0 ? '0' : `${c.value.cosSign < 0 ? '-' : ''}${rootValue(c.value.cosSquared).tex}`}`,
            );
          }
    }
  // Numeric, angle, ratio and equality outputs require an actual displayed value/relation.
  // The remaining finite kinds are the incidence, parallelism and polygon guards
  // subsumed by the displayed construction, complete boundary and named school reasons.
  record(root, claim);
  const structural = new Set([
    'on-line',
    'in-plane',
    'not-in-plane',
    'line-in-plane',
    'line-perp-plane',
    'orthogonal-directions',
    'parallel-directions',
    'nonparallel-directions',
    'not-parallel-directions',
    'direction-in-plane',
    'noncollinear',
    'convex-polygon',
    'shape',
    'square',
    'regular-polygon',
    'polygon-centre',
    'equal-directed-segments',
    'directed-scale',
    'section-boundary',
  ]);
  for (const app of proof.applications)
    for (const i of consumed.get(app.id) ?? []) {
      const c = app.outputs[i];
      const classificationRightAngle =
        c.kind === 'orthogonal-directions' &&
        proof.applications.some(
          (child) =>
            ['section.shape', 'section.kind-goal'].includes(child.rule) &&
            child.premises.some((ref) => ref.app === app.id && ref.output === i),
        );
      if (!literal.has(`${app.id}:${factKey(c)}`) && (classificationRightAngle || !structural.has(c.kind))) return null;
    }
  if (nativeRectangle)
    push(
      last,
      root,
      (n) =>
        `${n.line([claim.cycle[0], claim.cycle[1]])}${claim.value === 'square' ? '=' : '\\ne '}${n.line([claim.cycle[0], claim.cycle[3]])}`,
    );
  // The name of the figure is the closing sentence of the stage's note; a formula holds no words.
  const rootRow: TeachingRow = { app: root.id, emit: () => '', silent: true };
  rows[last].push(rootRow);
  const finalNotes =
    claim.value === 'equilateral-triangle'
      ? NOTES.equilateral
      : claim.value === 'square'
        ? NOTES.square
        : claim.value === 'rhombus'
          ? NOTES.rhombus
          : claim.value === 'parallelogram'
            ? NOTES.parallelogram
            : claim.value === 'right-trapezoid'
              ? NOTES.right
              : claim.value === 'trapezoid'
                ? NOTES.trap
                : claim.value === 'isosceles-triangle'
                  ? NOTES.triangle
                  : claim.value === 'rectangle'
                    ? NOTES.rectangle
                    : claim.value === 'isosceles-trapezoid'
                      ? groups[last].some((a) => a.rule === 'section.congruent-cevians')
                        ? NOTES.iso
                        : NOTES.equalLegs
                      : NOTES.general;
  if (rows.some((r) => !r.length) || groups.some((g) => !g.length)) return null;
  // Partition the displayed school derivation rather than pricing a metric subgraph as one row.
  // Every premise stays in the same or an earlier stage; displayed constructions keep row order.
  const printed = (part: readonly TeachingRow[]) => part.filter((row) => !row.silent).length;
  if (rows.some((r) => printed(r) > 9)) {
    const ownerStage = new Map<string, number>(),
      atoms = new Map<string, TeachingRow[]>();
    for (const row of rows.flat()) atoms.set(row.app, [...(atoms.get(row.app) ?? []), row]);
    const orderedRows: TeachingRow[] = [];
    const cornerPoints = new Set(snapshot.section!.goalCorners.map((c) => c.point));
    let stageIndex = 0,
      rowCount = 0,
      stageIntroduction: string | undefined;
    const introductionKind = (owner: string) =>
      archive.get(owner)!.introduces.length
        ? archive.get(owner)!.introduces.some((p) => cornerPoints.has(p))
          ? 'corner'
          : 'ordinary'
        : undefined;
    while (atoms.size) {
      const next = [...atoms].find(
        ([owner, part]) =>
          printed(part) + rowCount <= 9 &&
          (!introductionKind(owner) || !stageIntroduction || introductionKind(owner) === stageIntroduction) &&
          [...ancestryOf(owner)].every((parent) => parent === owner || !atoms.has(parent)),
      );
      if (!next) {
        if (rowCount === 0) return null;
        stageIndex++;
        rowCount = 0;
        stageIntroduction = undefined;
        if (stageIndex >= 4) return null;
        continue;
      }
      const [owner, part] = next;
      ownerStage.set(owner, stageIndex);
      stageIntroduction ??= introductionKind(owner);
      rowCount += printed(part);
      orderedRows.push(...part);
      atoms.delete(owner);
    }
    const assignments = new Map<string, number>();
    for (const app of [...proof.applications].reverse()) {
      const children = proof.applications.filter((a) => a.premises.some((p) => p.app === app.id)).map((a) => assignments.get(a.id)!);
      const earliest = children.length ? Math.min(...children) : stageIndex;
      const own = ownerStage.get(app.id);
      if (own !== undefined && own > earliest) return null;
      assignments.set(app.id, own ?? earliest);
    }
    const packedRows = Array.from({ length: stageIndex + 1 }, () => [] as TeachingRow[]),
      packedApps = Array.from({ length: stageIndex + 1 }, () => [] as Application[]);
    for (const row of orderedRows) packedRows[ownerStage.get(row.app)!].push(row);
    for (const app of proof.applications) packedApps[assignments.get(app.id)!].push(app);
    groups.splice(0, groups.length, ...packedApps);
    rows.splice(0, rows.length, ...packedRows);
  }
  // A closing stage that prints no formula (the name of the figure is a sentence of its note) joins the stage before it.
  if (groups.length > 1 && rows[rows.length - 1].every((row) => row.silent)) {
    groups[groups.length - 2] = [...groups[groups.length - 2], ...groups[groups.length - 1]];
    rows[rows.length - 2].push(...rows[rows.length - 1]);
    groups.pop();
    rows.pop();
  }
  const boundaryNote = nativeRectangle
    ? 'Секущая плоскость содержит три заданные вершины. Параллель через её вершину направлению лежащей в ней прямой также лежит в этой плоскости: получаем четвёртую вершину. Четыре полных отрезка на пересечённых гранях замыкают всё сечение выпуклого тела.'
    : proof.applications.some((a) => a.rule === 'construction.parallel-intersection')
      ? NOTES.boundary
      : 'Заданные доли определяют точки на рёбрах. Две точки грани и точка вне её плоскости неколлинеарны. Полные отрезки на всех пересечённых гранях замыкают весь контур сечения.';
  const explained = new Set<string>();
  const explanation = (apps: Application[]) => {
    const rules = new Set<string>(apps.map((a) => a.rule)),
      parts: string[] = [];
    const has = (...ids: string[]) => ids.some((id) => rules.has(id));
    const explain = (key: string, text: string) => {
      if (!explained.has(key)) {
        parts.push(text);
        explained.add(key);
      }
    };
    if (has('section.boundary')) explain('boundary', boundaryNote);
    if (has('section.pyramid-lateral-congruence')) explain('lateral', NOTES.lateral);
    if (has('section.diagonal-midpoints')) explain('midpoints', 'Диагонали параллелограмма делятся пополам.');
    if (has('angle.parallelogram-supplement'))
      explain('supplement', 'Соседние углы параллелограмма в сумме дают 180°; их косинусы противоположны.');
    if (has('definition.general-height', 'pyramid.stated-height') && !has('section.pyramid-lateral-congruence'))
      explain('height', 'Высота перпендикулярна всем прямым основания.');
    if (has('metric.equal-segment')) {
      explain('opposites', 'Противоположные стороны параллелограмма равны.');
      if (snapshot.figure?.kind === 'general-prism') explain('translation', 'Перенос сохраняет длины.');
    }
    if (has('metric.pythagoras')) explain('pythagoras', 'По теореме Пифагора находим гипотенузы.');
    if (has('length.cosine')) explain('cosine', 'По теореме косинусов учитываем угол между сторонами.');
    if (has('metric.affine-length')) explain('affine', 'В обобщённой формуле медианы t — направленная доля точки деления.');
    if (has('metric.division-length')) explain('division', 'Длины частей пропорциональны их долям.');
    if (nativeRectangle && has('section.parallelogram') && !has('section.kind-goal'))
      explain(
        'native-parallelogram',
        'Равные параллельные противоположные рёбра задают параллелограмм; его противоположные стороны равны и параллельны.',
      );
    if (has('section.kind-goal')) {
      if (nativeRectangle)
        parts.push(
          claim.value === 'square'
            ? 'Ребро, перпендикулярное двум пересекающимся рёбрам грани, перпендикулярно её плоскости и диагонали: угол прямой. Доказанные длины дают равные смежные стороны прямоугольника, поэтому сечение — квадрат.'
            : 'Ребро, перпендикулярное двум пересекающимся рёбрам грани, перпендикулярно её плоскости и диагонали: угол прямой. Доказанные смежные стороны не равны, поэтому сечение — прямоугольник, не квадрат.',
        );
      else parts.push(finalNotes);
    }
    if (!parts.length) parts.push('Продолжаем применять доказанные равенства и те же формулы к указанным отрезкам.');
    return parts.map((part) => tr(part)).join(' ');
  };
  const stages: TeachingStage[] = groups.map((apps, i) => ({
    id: `classification-${i}`,
    title:
      i === groups.length - 1
        ? 'Наиболее точный вид сечения'
        : i === 0
          ? 'Контур сечения'
          : i === 1
            ? 'Длины и равенства для сечения'
            : 'Продолжаем вычисление длин',
    note: explanation(apps),
    noteBound: 340,
    applications: apps.map((a) => a.id),
    rows: rows[i],
  }));
  if (stages.some((s) => s.note.length > 340)) return null;
  return { stages, stageOf: new Map(stages.flatMap((stage, i) => stage.applications.map((a) => [a, i] as const))) };
}
