/** Opposite edges of an equal-edge tetrahedron: checked medians, then a common perpendicular or independent volume. */
import { tr } from '../../i18n/messages';
import { planeFromPoints } from '../../geometry/section';
import type { Cue } from '../types';
import { rootValue, radToTex, valueInContextTex } from '../../math/format';
import { RAD_ZERO, radMul, radMulRat, radFromRat, radSign } from '../../math/rad';
import { rat } from '../../math/rational';
import { factKey, canonicalLine, stableKey } from '../claim/identity';
import { claimPoints } from '../claim/truth';
import { productSubstitutionTex, quotientSubstitutionTex } from '../helpers';
import type { Application, BlockTemplate, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { consumedSlots, createMathNames } from '../templates/math';
import { teachingGroups } from './teachingGroups';

const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
export function tetrahedronTeaching(proof: ReplayedProof) {
  const { archive, stage, remaining } = teachingGroups(proof);
  const root = archive.get(proof.root.app),
    binding = root?.binding;
  if (
    (binding?.kind !== 'distance.lines-volume' && binding?.kind !== 'distance.lines-common-perpendicular') ||
    proof.applications.some((app) => app.rule !== app.binding.kind)
  )
    return null;
  const [a, b] = binding.first,
    [c, d] = binding.second;
  const vertices = [a, b, c, d];
  if (new Set(vertices).size !== 4) return null;
  const midpoint = proof.applications.find(
    (app) => app.binding.kind === 'construction.midpoint' && same([app.binding.a, app.binding.b], binding.first),
  );
  if (midpoint?.binding.kind !== 'construction.midpoint') return null;
  const m = midpoint.binding.point;
  const medians = proof.applications.filter(
    (app) =>
      app.binding.kind === 'metric.isosceles-altitude' && app.binding.midpoint === m && same([app.binding.a, app.binding.b], binding.first),
  );
  const cm = medians.find((app) => app.binding.kind === 'metric.isosceles-altitude' && app.binding.vertex === c);
  const dm = medians.find((app) => app.binding.kind === 'metric.isosceles-altitude' && app.binding.vertex === d);
  const criterion = proof.applications.find(
    (app) => app.binding.kind === 'perpendicular.two-directions' && same(app.binding.line, binding.first) && app.binding.intersection === m,
  );
  if (!cm || !dm || criterion?.binding.kind !== 'perpendicular.two-directions') return null;
  const axial = criterion.binding.plane;
  const edge = proof.applications
    .flatMap((app) => (app.rule === 'source.admit' ? app.outputs : []))
    .find((claim) => claim.kind === 'length-sq' && same(claim.segment, binding.first));
  if (edge?.kind !== 'length-sq' || radSign(edge.value) <= 0) return null;
  const e = edge.value,
    median = radMulRat(e, rat(3, 4)),
    distance = radMulRat(e, rat(1, 2));
  const expected = new Set<string>();
  const cover = (claim: Claim) => expected.add(factKey(claim));
  const length = (segment: LineRef, value = e) => cover({ kind: 'length-sq', segment, value });
  const orthogonal = (first: LineRef, second: LineRef) => cover({ kind: 'orthogonal-directions', first, second });
  const inPlane = (point: string, plane: string) => cover({ kind: 'in-plane', point, plane });
  const inLine = (point: string, line: LineRef) => cover({ kind: 'on-line', point, line });
  const contained = (line: LineRef, plane: string) => cover({ kind: 'line-in-plane', line, plane });
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) length([vertices[i], vertices[j]]);
  cover({ kind: 'division', point: m, a, b, t: radFromRat(rat(1, 2)) });
  for (const v of [c, d]) {
    length([v, m], median);
    orthogonal([v, m], binding.first);
    inPlane(v, axial);
    contained([v, m], axial);
    inLine(m, [v, m]);
  }
  inPlane(m, axial);
  contained(binding.second, axial);
  cover({ kind: 'line-perp-plane', line: binding.first, plane: axial });
  for (const v of [a, b, m]) inLine(v, binding.first);
  for (const v of [c, d]) inLine(v, binding.second);
  cover({ kind: 'distance-between-lines-sq', first: binding.first, second: binding.second, value: distance });
  let o: string | undefined, n: string | undefined, basePlane: string | undefined;
  let secondAnchor: Application;
  const volume = binding.kind === 'distance.lines-volume';
  if (volume) {
    const measure = proof.applications.find((app) => app.binding.kind === 'volume.base-height' && app.binding.apex === d);
    if (measure?.binding.kind !== 'volume.base-height') return null;
    o = measure.binding.foot;
    basePlane = measure.binding.basePlane;
    secondAnchor = measure;
    if (stableKey([...measure.binding.base].sort()) !== stableKey([a, b, c].sort())) return null;
    const centre = proof.applications.find((app) => app.binding.kind === 'regular.centre' && app.binding.centre === o);
    if (centre?.binding.kind !== 'regular.centre' || centre.binding.medianMidpoint !== m) return null;
    const cycle = centre.binding.cycle;
    cover({ kind: 'regular-polygon', cycle });
    cover({ kind: 'polygon-centre', point: o, cycle });
    cover({ kind: 'division', point: o, a: c, b: m, t: radFromRat(rat(2, 3)) });
    length([c, o], radMulRat(e, rat(1, 3)));
    length([d, o], radMulRat(e, rat(2, 3)));
    cover({ kind: 'line-perp-plane', line: [d, o], plane: basePlane });
    orthogonal([d, o], [c, o]);
    for (const p of [a, b, c, m, o]) inPlane(p, basePlane);
    contained([c, o], basePlane);
    cover({ kind: 'triangle-area-sq', triangle: measure.binding.base, value: radMulRat(radMul(e, e), rat(3, 16)) });
    cover({ kind: 'tetra-volume-sq', tetra: measure.binding.tetra, value: radMulRat(radMul(radMul(e, e), e), rat(1, 72)) });
    orthogonal(binding.first, binding.second);
    cover({
      kind: 'angle',
      target: { kind: 'lines', first: binding.first, second: binding.second },
      value: { cosSquared: RAD_ZERO, cosSign: 0 },
    });
  } else {
    n = binding.q;
    if (binding.p !== m) return null;
    const nm = proof.applications.find(
      (app) =>
        app.binding.kind === 'metric.isosceles-altitude' &&
        app.binding.vertex === m &&
        app.binding.midpoint === n &&
        same([app.binding.a, app.binding.b], binding.second),
    );
    if (!nm) return null;
    secondAnchor = nm;
    cover({ kind: 'division', point: n, a: c, b: d, t: radFromRat(rat(1, 2)) });
    length([m, n], distance);
    orthogonal([m, n], binding.second);
    orthogonal(binding.first, [m, n]);
    inPlane(n, axial);
    contained([m, n], axial);
    inLine(n, binding.second);
  }
  const affineHeight =
    volume &&
    proof.applications.some((app) => app.binding.kind === 'metric.affine-length' && app.binding.point === o && app.binding.vertex === d);
  const consumed = consumedSlots(proof);
  // Every consumed output has a specific role in the printed equal-edge argument, including all incidence ancestry.
  if (
    proof.applications.some((app) =>
      app.outputs.some(
        (claim, i) =>
          (consumed.get(app.id)?.has(i) || (app.id === proof.root.app && i === proof.root.output)) && !expected.has(factKey(claim)),
      ),
    )
  )
    return null;
  const sources = proof.applications.filter((app) => app.rule === 'source.admit');
  const given = new Set(sources.flatMap((app) => app.outputs.map(factKey)));
  for (let i = 0; i < 4; i++)
    for (let j = i + 1; j < 4; j++)
      if (!given.has(factKey({ kind: 'length-sq', segment: [vertices[i], vertices[j]], value: e }))) return null;
  const angle = volume ? proof.applications.find((app) => app.binding.kind === 'angle.lines-directions') : undefined;
  if (volume && !angle) return null;
  const first = stage([cm, dm, ...sources, ...(angle ? [angle] : [])]);
  const second = stage([secondAnchor]);
  const last = remaining();
  if (first.flatMap((id) => archive.get(id)!.introduces).length !== 1 || second.flatMap((id) => archive.get(id)!.introduces).length !== 1)
    return null;
  return {
    groups: [first, second, last],
    first: new Set(first),
    second: new Set(second),
    a,
    b,
    c,
    d,
    m,
    n,
    o,
    axial,
    basePlane,
    e,
    median,
    distance,
    volume,
    affineHeight,
  };
}
export function tetrahedronBlock(applications: readonly Application[], proof: ReplayedProof) {
  const teaching = tetrahedronTeaching(proof);
  if (!teaching) return null;
  const matches = (ids: ReadonlySet<string>) => ids.size === applications.length && applications.every((app) => ids.has(app.id));
  return matches(teaching.first)
    ? { teaching, stage: 'first' as const }
    : matches(teaching.second)
      ? { teaching, stage: 'second' as const }
      : null;
}

export function createTetrahedronTeachingTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  return (block, naming) => {
    const selected = tetrahedronBlock(block.applications, proof);
    if (!selected) throw Error('No checked tetrahedron teaching stage');
    const { teaching: t, stage } = selected,
      used = new Set<string>();
    // Visit every actual producer in order and check its own introduction and point ancestry.
    for (const app of block.applications) {
      const context = block.grouped ? naming.forApplication(app.id) : naming;
      for (const id of new Set([...app.introduces, ...app.outputs.flatMap((claim) => claimPoints(snapshot, claim))])) {
        context.point(id);
        used.add(id);
      }
    }
    const names = createMathNames(naming, (point) => used.add(point)),
      { line, tex, plain } = names;
    const ab = line([t.a, t.b]),
      cd = line([t.c, t.d]),
      cm = line([t.c, t.m]),
      dm = line([t.d, t.m]);
    const sq = (value: typeof t.e) => valueInContextTex(value, 'factor'),
      root = (value: typeof t.e) => rootValue(value).tex;
    const quarterEdge = quotientSubstitutionTex([{ tex: sq(t.e) }], ['4']);
    const lines: string[] = [];
    let note: string, title: string;
    if (stage === 'first') {
      lines.push(
        `${ab}=${line([t.a, t.c])}=${line([t.a, t.d])}=${root(t.e)}`,
        `${line([t.b, t.c])}=${line([t.b, t.d])}=${cd}=${root(t.e)}`,
        `${line([t.a, t.m])}=${line([t.m, t.b])}=\\dfrac{${ab}}2`,
        `${cm},${dm}\\perp ${ab}`,
        `${cm}^{2}=${line([t.c, t.a])}^{2}-\\dfrac{${ab}^{2}}4`,
        `${cm}^{2}=${sq(t.e)}-${quarterEdge}=${radToTex(t.median)}`,
        `${cm}${t.volume && !t.affineHeight ? '' : `=${dm}`}=${root(t.median)}`,
      );
      if (t.volume) lines.push(`${ab}\\perp (${names.plane(t.axial)})`, `${ab}\\perp ${cd},\\quad\\varphi=90^\\circ`);
      title = tr('Высоты {{0}}', [`${plain(t.c)}${plain(t.m)}, ${plain(t.d)}${plain(t.m)}`]);
      note = tr(
        'Пусть {{0}} — середина {{1}}. Грани {{2}} и {{3}} равносторонние: их медианы к {{1}} являются высотами; вычисление по Пифагору общее. {{4}}',
        [
          plain(t.m),
          names.plainLine(t.a, t.b),
          [t.c, t.a, t.b].map(plain).join(''),
          [t.d, t.a, t.b].map(plain).join(''),
          t.volume
            ? tr('{{0}} перпендикулярна двум пересекающимся прямым {{1}}, {{2}} плоскости {{3}}, значит и лежащей в ней {{4}}.', [
                names.plainLine(t.a, t.b),
                names.plainLine(t.c, t.m),
                names.plainLine(t.d, t.m),
                names.plainPlane(t.axial),
                names.plainLine(t.c, t.d),
              ])
            : '',
        ],
      );
    } else if (!t.volume) {
      const n = t.n!,
        mn = line([t.m, n]);
      lines.push(
        `${line([t.c, n])}=${line([n, t.d])}=\\dfrac{${cd}}2`,
        `${mn}\\perp ${cd}`,
        `${mn}^{2}=${cm}^{2}-\\dfrac{${cd}^{2}}4`,
        `${mn}^{2}=${sq(t.median)}-${quarterEdge}=${radToTex(t.distance)}`,
        `${mn}=${root(t.distance)}`,
      );
      title = tr('Середина отрезка {{0}}', [names.plainLine(t.c, t.d)]);
      note = tr(
        'Пусть {{0}} — середина {{1}}. Доказано {{2}} = {{3}}, поэтому медиана {{4}} равнобедренного треугольника {{5}} является высотой. По Пифагору находим её длину.',
        [
          plain(n),
          names.plainLine(t.c, t.d),
          names.plainLine(t.c, t.m),
          names.plainLine(t.d, t.m),
          names.plainLine(t.m, n),
          [t.c, t.m, t.d].map(plain).join(''),
        ],
      );
    } else {
      const o = t.o!,
        co = line([t.c, o]),
        height = line([t.d, o]);
      const radius = radMulRat(t.e, rat(1, 3)),
        h = radMulRat(t.e, rat(2, 3)),
        area = radMulRat(radMul(t.e, t.e), rat(3, 16)),
        volume = radMulRat(radMul(radMul(t.e, t.e), t.e), rat(1, 72));
      const base = [t.a, t.b, t.c].map(tex).join(''),
        tetra = [t.d, t.a, t.b, t.c].map(tex).join('');
      lines.push(
        `${tex(t.c)}${tex(o)}:${tex(o)}${tex(t.m)}=2:1`,
        ...(t.affineHeight
          ? [
              `${height}\\perp (${names.plane(t.basePlane!)})`,
              `${height}^{2}=\\dfrac13 ${cd}^{2}+\\dfrac23 ${dm}^{2}-\\dfrac29 ${cm}^{2}`,
              `${height}^{2}=${productSubstitutionTex([radFromRat(rat(1, 3)), t.e])}+${productSubstitutionTex([radFromRat(rat(2, 3)), t.median])}-${productSubstitutionTex([radFromRat(rat(2, 9)), t.median])}`,
              `${height}^{2}=${radToTex(h)},\\quad ${height}=${root(h)}`,
            ]
          : [
              `${co}=\\dfrac23 ${cm}=${productSubstitutionTex([radFromRat(rat(2, 3)), rootValue(t.median)])}=${root(radius)}`,
              `${height}\\perp (${names.plane(t.basePlane!)})`,
              `${height}^{2}=${cd}^{2}-${co}^{2}`,
              `${height}^{2}=${sq(t.e)}-${sq(radius)}=${radToTex(h)},\\quad ${height}=${root(h)}`,
            ]),
        `S_{${base}}=\\dfrac{\\sqrt3}4 ${ab}^{2}`,
        `S_{${base}}=${quotientSubstitutionTex([{ tex: productSubstitutionTex(['\\sqrt3', t.e]) }], ['4'])}=${root(area)}`,
        `V_{${tetra}}=\\dfrac13 S_{${base}}\\cdot ${height}`,
        `V_{${tetra}}=${quotientSubstitutionTex([{ tex: productSubstitutionTex([rootValue(area), rootValue(h)]) }], ['3'])}=${root(volume)}`,
      );
      title = tr('Объём тетраэдра {{0}}', [[t.d, t.a, t.b, t.c].map(plain).join('')]);
      note = t.affineHeight
        ? tr('Применяем теорему косинусов в треугольниках {{0}} и {{1}}, затем исключаем общий косинус.', [
            [t.d, t.c, t.m].map(plain).join(''),
            [t.d, t.c, o].map(plain).join(''),
          ])
        : tr(
            '{{0}} — центр равностороннего {{1}}, делящий медиану {{2}} в отношении 2:1 от вершины. Равные рёбра из {{3}} дают высоту {{4}} к основанию. В прямоугольном {{5}} применяем Пифагора. Площадь равностороннего основания и высота дают V = Sh/3.',
            [
              plain(o),
              [t.a, t.b, t.c].map(plain).join(''),
              names.plainLine(t.c, t.m),
              plain(t.d),
              names.plainLine(t.d, o),
              [t.c, o, t.d].map(plain).join(''),
            ],
          );
    }
    const segments: LineRef[] = [
      [t.a, t.b],
      [t.a, t.c],
      [t.a, t.d],
      [t.b, t.c],
      [t.b, t.d],
      [t.c, t.d],
      [t.c, t.m],
      [t.d, t.m],
      [t.a, t.m],
      [t.m, t.b],
    ];
    if (stage === 'second')
      segments.push(
        ...((t.volume
          ? [
              [t.c, t.o!],
              [t.d, t.o!],
            ]
          : [
              [t.m, t.n!],
              [t.c, t.n!],
              [t.n!, t.d],
            ]) as LineRef[]),
      );
    const cues: Cue[] = segments.map((segment) => ({
      kind: 'segment' as const,
      from: naming.point(segment[0]).position,
      to: naming.point(segment[1]).position,
      label: names.plainLine(...segment),
      color: 'aux' as const,
    }));
    if (t.volume) {
      const carrier = stage === 'first' ? t.axial : t.basePlane!;
      const points = naming.plane(carrier);
      const plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
      if (!plane) throw Error('Checked tetrahedron teaching plane is degenerate');
      points.forEach((point) => used.add(point.id));
      cues.push({ kind: 'plane', plane, outline: points.map((point) => point.position), label: names.plainPlane(carrier), color: 'aux' });
    }
    return {
      title,
      lines,
      note,
      cues: [
        ...cues,
        ...[...used].map((id) => ({ kind: 'point' as const, at: naming.point(id).position, label: plain(id), color: 'aux' as const })),
      ],
      uses: [...used],
    };
  };
}
