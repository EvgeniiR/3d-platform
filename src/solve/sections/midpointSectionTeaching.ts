import { structuralMidpointTeachingModel } from './structuralMidpointTeaching';
/** A checked repetition schema for the cube midpoint cut, with its actual median arguments retained. */
import { radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radDiv, radEq, radFromInt, radMul, radSquare, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { sectionCapability } from '../rules/sectionSources';
import type { SectionTeachingModel, TeachingRow, TeachingStage } from './teachingModel';

const sameLine = (a: LineRef, b: LineRef) =>
  factKey({ kind: 'length-sq', segment: a, value: RAD_ONE }) === factKey({ kind: 'length-sq', segment: b, value: RAD_ONE });
type Length = Extract<Claim, { kind: 'length-sq' }>;
const SUPPORTED = new Set([
  'source.admit',
  'definition.box',
  'construction.midpoint',
  'section.plane-definition',
  'section.native-face',
  'section.noncollinear',
  'section.thales-converse',
  'section.direction-contained',
  'section.direction-transfer',
  'section.parallel-membership',
  'section.parallelogram',
  'section.diagonal-midpoints',
  'parallel.midpoint-transfer',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.noncollinear-plane',
  'position.native-outside',
  'position.division-outside',
  'parallel.on-line',
  'parallel.perpendicular-transfer',
  'perpendicular.plane-direction',
  'metric.pythagoras',
  'metric.division-length',
  'metric.affine-length',
  'section.boundary',
  'section.kind-goal',
]);

export function midpointSectionTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const structural = structuralMidpointTeachingModel(snapshot, proof);
  if (structural) return structural;
  const cap = sectionCapability(snapshot),
    figure = snapshot.figure;
  if (
    cap?.family !== 'midpoint-section' ||
    cap.orbit !== 'cube-midpoint-hexagon' ||
    figure?.kind !== 'box' ||
    snapshot.section?.kind !== 'section-kind' ||
    snapshot.id !== proof.snapshot ||
    proof.applications.some((a) => !SUPPORTED.has(a.rule))
  )
    return null;
  try {
    const archive = new Map(proof.applications.map((a) => [a.id, a]));
    const output = (ref: ReplayedProof['root']) => {
      const claim = archive.get(ref.app)?.outputs[ref.output];
      if (!claim || factKey(claim) !== ref.fact) throw Error('Missing midpoint teaching evidence');
      return claim;
    };
    const root = archive.get(proof.root.app)!;
    const goal = output(proof.root);
    if (root.rule !== 'section.kind-goal' || goal.kind !== 'section-kind' || goal.value !== 'regular-polygon' || goal.cycle.length !== 6)
      return null;
    const apps = proof.applications;
    const one = (predicate: (app: Application) => boolean) => {
      const selected = apps.filter(predicate);
      if (selected.length !== 1) throw Error('Nonunique midpoint teaching application');
      return selected[0];
    };
    const midpoint = (a: string, b: string) =>
      one((app) => app.binding.kind === 'construction.midpoint' && sameLine([app.binding.a, app.binding.b], [a, b]));
    const point = (app: Application) => {
      if (app.binding.kind !== 'construction.midpoint') throw Error('Expected midpoint introduction');
      return app.binding.point;
    };
    const { A, B, C, A1, C1, D1, M, N, K } = cap.roles;
    const p = midpoint(C1, D1),
      q = midpoint(A1, D1),
      r = midpoint(A, A1),
      o = midpoint(A, C1);
    const P = point(p),
      Q = point(q),
      R = point(r),
      O = point(o);
    const boundary = one((app) => app.rule === 'section.boundary');
    const membership = (point: string) =>
      one(
        (app) =>
          app.binding.kind === 'section.parallel-membership' &&
          app.binding.point === point &&
          app.binding.plane === snapshot.section!.plane,
      );
    const pm = membership(P),
      om = membership(O),
      qm = membership(Q),
      rm = membership(R);
    const diagonal = one((app) => app.binding.kind === 'section.diagonal-midpoints' && app.binding.point === O);
    const half = radDiv(RAD_ONE, radFromInt(2))!;
    const edge = radSquare(figure.edges[0]);
    const value = (numerator: number, denominator = 1) => radDiv(radMul(edge, radFromInt(numerator)), radFromInt(denominator))!;
    const inputs = (app: Application) => app.premises.map(output);
    const lengths = (app: Application) => inputs(app).filter((c): c is Length => c.kind === 'length-sq');
    const emittedLengths = (app: Application) => app.outputs.filter((c): c is Length => c.kind === 'length-sq');
    const target = (app: Application) => {
      const c = emittedLengths(app);
      if (c.length !== 1) throw Error('Expected a single measured segment');
      return c[0];
    };
    const pair = (actual: readonly Rad[], expected: readonly Rad[]) =>
      actual.length === expected.length &&
      [...actual]
        .sort((a, b) => radToTex(a).localeCompare(radToTex(b)))
        .every((a, i) => radEq(a, [...expected].sort((a, b) => radToTex(a).localeCompare(radToTex(b)))[i]));
    const classes = new Map<string, Application[]>();
    for (const app of apps.filter((a) => a.rule.startsWith('metric.'))) {
      const b = app.binding,
        ls = lengths(app);
      let key: string | undefined;
      if (b.kind === 'metric.pythagoras') {
        if (
          pair(
            ls.map((c) => c.value),
            [edge, edge],
          ) &&
          radEq(target(app).value, value(2))
        )
          key = 'face';
        if (
          pair(
            ls.map((c) => c.value),
            [edge, value(2)],
          ) &&
          radEq(target(app).value, value(3))
        )
          key = 'body';
      } else if (b.kind === 'metric.division-length') {
        const division = inputs(app).find((c) => c.kind === 'division');
        if (
          division?.kind === 'division' &&
          radEq(division.t, half) &&
          ls.length === 1 &&
          radEq(ls[0].value, edge) &&
          emittedLengths(app).every((c) => radEq(c.value, value(1, 4)))
        )
          key = 'half';
      } else if (b.kind === 'metric.affine-length') {
        const division = inputs(app).find((c) => c.kind === 'division');
        const va = ls.find((c) => sameLine(c.segment, [b.vertex, b.a]));
        const vb = ls.find((c) => sameLine(c.segment, [b.vertex, b.b]));
        const ab = ls.find((c) => sameLine(c.segment, [b.a, b.b]));
        if (division?.kind !== 'division' || !radEq(division.t, half) || !va || !vb || !ab || !radEq(ab.value, edge))
          throw Error('Foreign midpoint median arguments');
        const choices = [
          ['near', [edge, value(2)], value(5, 4)],
          ['far', [value(2), value(3)], value(9, 4)],
          ['side', [value(1, 4), value(5, 4)], value(1, 2)],
          ['short', [value(5, 4), value(9, 4)], value(3, 2)],
        ] as const;
        key = choices.find(([, args, result]) => pair([va.value, vb.value], args) && radEq(target(app).value, result))?.[0];
      }
      if (!key) throw Error('Unshared midpoint calculation');
      classes.set(key, [...(classes.get(key) ?? []), app]);
    }
    for (const key of ['half', 'face', 'body', 'near', 'far', 'side', 'short'])
      if (!classes.get(key)?.length) throw Error('Missing midpoint metric class');
    for (const [offset, key] of [
      [1, 'side'],
      [2, 'short'],
    ] as const)
      for (let i = 0; i < 6; i++)
        if (!classes.get(key)!.some((app) => sameLine(target(app).segment, [goal.cycle[i], goal.cycle[(i + offset) % 6]])))
          throw Error('A section metric is omitted');
    const stages: TeachingStage[] = [],
      assigned = new Set<string>();
    const row = (app: Application, emit: TeachingRow['emit']): TeachingRow => ({ app: app.id, emit });
    const intro = (app: Application) =>
      row(app, (n) => {
        const b = app.binding;
        if (b.kind !== 'construction.midpoint') throw Error('Unknown midpoint construction');
        return `${n.line([b.a, b.point])}=${n.line([b.point, b.b])},\\quad ${n.tex(b.point)}\\in ${n.line([b.a, b.b])}`;
      });
    function stage(id: string, title: string, note: string, roots: readonly Application[], rows: readonly TeachingRow[]) {
      const ids = new Set<string>();
      function visit(app: Application) {
        if (assigned.has(app.id) || ids.has(app.id)) return;
        app.premises.forEach((ref) => {
          output(ref);
          visit(archive.get(ref.app)!);
        });
        ids.add(app.id);
      }
      roots.forEach(visit);
      if (rows.some((r) => !ids.has(r.app)) || rows.length > 9) throw Error('Incomplete midpoint teaching stage');
      ids.forEach((id) => assigned.add(id));
      stages.push({ id, title, note, noteBound: 340, applications: [...ids], rows });
    }
    stage(
      'opposite-midpoint',
      'Середина противоположного ребра',
      'Даны середины трёх рёбер куба. Средняя линия грани задаёт направление в секущей плоскости. Диагональные сечения куба — параллелограммы; отрезок между серединами их противоположных сторон параллелен двум другим сторонам.',
      [pm],
      [
        intro(p),
        row(pm, (n) => `${n.line([N, K])}\\parallel ${n.line([B, C1])}\\parallel ${n.line([A, D1])}`),
        row(pm, (n) => `${n.line([M, P])}\\parallel ${n.line([A, D1])},\\quad ${n.tex(P)}\\in (${n.plane(snapshot.section!.plane)})`),
      ],
    );
    stage(
      'midpoint-boundary',
      'Граница шестиугольного сечения',
      'Диагонали параллелограмма делятся пополам. Средние линии треугольников и перенос середин дают направления остальных отрезков. Через известную точку секущей плоскости прямая такого направления лежит в ней. На каждой из шести граней получаем полный отрезок сечения.',
      [boundary],
      [
        intro(o),
        intro(q),
        intro(r),
        row(diagonal, (n) => `${n.line([B, O])}=${n.line([O, D1])}`),
        row(om, (n) => `${n.line([M, O])}\\parallel ${n.line([B, C1])},\\quad ${n.tex(O)}\\in (${n.plane(snapshot.section!.plane)})`),
        row(rm, (n) => `${n.line([M, N])}\\parallel ${n.line([A, C])}\\parallel ${n.line([K, R])}`),
        row(qm, (n) => `${n.line([N, O])}\\parallel ${n.line([C, D1])}\\parallel ${n.line([B, A1])}\\parallel ${n.line([O, Q])}`),
        row(boundary, (n) => `${[M, N, K, P, Q, R].map(n.tex).join(',')}\\in (${n.plane(snapshot.section!.plane)})`),
      ],
    );
    const representative = (key: string) => classes.get(key)![0];
    const scalar: Record<string, Rad> = { e: edge, h: value(1, 4), d: value(2), D: value(3), u: value(5, 4), v: value(9, 4) };
    const median = (key: string, symbol: string, first: string, second: string) => {
      const app = representative(key),
        c = target(app);
      return row(
        app,
        (n) =>
          `${symbol}^{2}=${n.line(c.segment)}^{2}=\\dfrac{${first}^{2}+${second}^{2}}2-h^{2}=\\dfrac{${radToTex(scalar[first])}+${radToTex(scalar[second])}}2-${radToTex(scalar.h)}=${radToTex(c.value)}`,
      );
    };
    const face = representative('face'),
      body = representative('body'),
      halfApp = representative('half');
    const source = apps.find(
      (app) => app.rule === 'source.admit' && app.outputs.some((c) => c.kind === 'length-sq' && sameLine(c.segment, [A, B])),
    );
    if (!source) throw Error('Missing literal edge source');
    stage(
      'regularity',
      'Равные стороны и углы сечения',
      'Обозначаем ребро куба через e, половину ребра через h, диагонали грани и куба через d и D. По формуле медианы находим u и v, затем s для каждой из шести сторон и q для каждой из шести коротких диагоналей (индексы идут по контуру): во всех случаях слагаемые совпадают. По теореме косинусов все внутренние углы равны.',
      [root],
      [
        row(source, (n) => `e=${n.line([A, B])}=${rootValue(edge).tex}`),
        row(halfApp, () => `h^{2}=\\dfrac{e^{2}}4=\\dfrac{${radToTex(edge)}}4=${radToTex(value(1, 4))}`),
        row(face, (n) => `d^{2}=${n.line(target(face).segment)}^{2}=2\\cdot e^{2}=2\\cdot ${radToTex(edge)}=${radToTex(value(2))}`),
        row(
          body,
          (n) => `D^{2}=${n.line(target(body).segment)}^{2}=d^{2}+e^{2}=${radToTex(value(2))}+${radToTex(edge)}=${radToTex(value(3))}`,
        ),
        median('near', 'u', 'e', 'd'),
        median('far', 'v', 'd', 'D'),
        median('side', 's', 'h', 'u'),
        median('short', 'q', 'u', 'v'),
        row(root, () => `s_i=s,\\quad q_i=q,\\quad 1\\le i\\le 6`),
      ],
    );
    if (assigned.size !== apps.length) throw Error('Midpoint teaching omits an application');
    return { stages, stageOf: new Map(stages.flatMap((stage, i) => stage.applications.map((id) => [id, i] as const))) };
  } catch {
    return null;
  }
}
