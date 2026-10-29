/** Checked-DAG vocabulary and exact row helpers for the retained trace teaching schemas. */
import { radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radAbs, radEq, radSub, type Rad } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import type { SectionTeachingModel, TeachingRow, TeachingStage } from './teachingModel';

export type Of<K extends Claim['kind']> = Extract<Claim, { kind: K }>;
export type AppOf<K extends RuleBinding['kind']> = Application & { readonly binding: Extract<RuleBinding, { kind: K }> };
export const sameLine = (a: LineRef, b: LineRef) =>
  factKey({ kind: 'length-sq', segment: a, value: RAD_ONE }) === factKey({ kind: 'length-sq', segment: b, value: RAD_ONE });
const CORNER_RULES = new Set([
  'source.admit',
  'definition.box',
  'definition.prism',
  'definition.regular-base',
  'definition.general-base',
  'definition.general-height',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'position.native-outside',
  'position.division-outside',
  'position.parallel-line-plane',
  'position.parallel-carrier-outside',
  'incidence.noncollinear-plane',
  'construction.division',
  'construction.midpoint',
  'construction.parallel-intersection',
  'construction.line-intersection',
  'section.plane-definition',
  'section.native-face',
  'section.noncollinear',
  'section.noncollinear-transfer',
  'section.nonparallel',
  'section.nonparallel-transfer',
  'section.direction-contained',
  'section.direction-transfer',
  'section.plane-direction-transfer',
  'section.parallel-membership',
  'section.collinear-directions',
  'section.boundary',
  'position.plane-directions',
  'parallel.on-line',
  'parallel.transitive',
  'parallel.midpoint-transfer',
  'angle.parallelogram-supplement',
  'section.parallelogram',
  'section.diagonal-midpoints',
  'section.triangle-scale',
  'section.thales',
  'section.thales-converse',
  'section.thales-nonparallel',
  'section.division-scale',
  'section.scale-compose',
  'section.scale-as-division',
  'section.division-solve',
  'section.parallel-division-transfer',
  'section.parallel-intercept',
  'section.menelaus',
]);
const METRIC_RULES = new Set([
  'metric.congruent-right-triangles',
  'parallel.perpendicular-transfer',
  'perpendicular.parallel-normal',
  'perpendicular.three',
  'projection.foot-plane',
  'metric.right-triangle-offset-altitude',
  'metric.perpendicular-offset-length',
  'perpendicular.plane-direction',
  'perpendicular.two-directions',
  'projection.foot-line',
  'metric.pythagoras-converse',
  'metric.division-length',
  'metric.pythagoras',
  'metric.pythagoras-leg',
  'metric.isosceles-altitude',
  'construction.foot-line',
  'metric.foot-line-lengths',
  'metric.division-pair',
  'metric.affine-length',
  'metric.equal-segment',
  'length.cosine',
  'definition.general-extrusion',
  'section.scale-length',
  'section.equal-length',
  'section.shape',
  'section.rhombus-diagonals',
  'section.area-perpendicular-diagonals',
  'section.area-parallel-bases',
  'section.area-parallelogram',
  'area.heron',
  'area.right-triangle',
  'section.area-fan',
  'section.area-goal',
]);
/** A family may review extra producers and grouped two-term scalars; computed outputs retain exact coverage. */
export function checkedTraceTeaching(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  reviewedProducers: readonly RuleBinding['kind'][] = [],
  maximumScalarTerms: 1 | 2 = 1,
  admission: 'complete' | 'phases' = 'complete',
) {
  const reviewed = new Set<string>(reviewedProducers);
  if (
    snapshot.id !== proof.snapshot ||
    (admission === 'complete' &&
      proof.applications.some((a) => !CORNER_RULES.has(a.rule) && !METRIC_RULES.has(a.rule) && !reviewed.has(a.rule)))
  )
    throw Error(
      'Unexpected retained trace producer: ' +
        proof.applications
          .filter((a) => !CORNER_RULES.has(a.rule) && !METRIC_RULES.has(a.rule) && !reviewed.has(a.rule))
          .map((a) => a.rule)
          .join(', '),
    );
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  if (archive.size !== proof.applications.length) throw Error('Duplicate teaching application');
  const output = (ref: ReplayedProof['root']) => {
    const claim = archive.get(ref.app)?.outputs[ref.output];
    if (!claim || factKey(claim) !== ref.fact) throw Error('Foreign teaching evidence');
    return claim;
  };
  const inputs = (app: Application) => app.premises.map(output);
  const one = <K extends RuleBinding['kind']>(kind: K, predicate: (a: AppOf<K>) => boolean = () => true): AppOf<K> => {
    const found = proof.applications.filter((a): a is AppOf<K> => a.binding.kind === kind && predicate(a as AppOf<K>));
    if (found.length !== 1) throw Error('Unexpected trace theorem role');
    return found[0];
  };
  const claim = <K extends Claim['kind']>(app: Application, kind: K, predicate: (c: Of<K>) => boolean = () => true): Of<K> => {
    const found = app.outputs.filter((c): c is Of<K> => c.kind === kind && predicate(c as Of<K>));
    if (found.length !== 1) throw Error('Unexpected trace conclusion role');
    return found[0];
  };
  const input = <K extends Claim['kind']>(app: Application, kind: K, predicate: (c: Of<K>) => boolean = () => true): Of<K> => {
    const found = inputs(app).filter((c): c is Of<K> => c.kind === kind && predicate(c as Of<K>));
    if (found.length !== 1) throw Error('Unexpected trace premise role');
    return found[0];
  };
  const literal = (value: Rad) => {
    if (value.terms.length > maximumScalarTerms) throw Error('A compact trace scalar needs ordinary rendering');
    return radToTex(value);
  };
  const root = (value: Rad) => {
    literal(value);
    return rootValue(value).tex;
  };
  const length = (app: Application, line: LineRef) => claim(app, 'length-sq', (c) => sameLine(c.segment, line)).value;
  const inputLength = (app: Application, line: LineRef) => input(app, 'length-sq', (c) => sameLine(c.segment, line)).value;
  const division = (point: string, carrier: LineRef) => {
    const found = proof.applications
      .flatMap((a) => a.outputs)
      .filter((c): c is Of<'division'> => c.kind === 'division' && c.point === point && sameLine([c.a, c.b], carrier));
    if (!found.length) throw Error('Missing retained trace share');
    const d = found[0];
    return { ...d, a: carrier[0], b: carrier[1], t: d.a === carrier[0] ? d.t : radSub(RAD_ONE, d.t) };
  };
  const topological = () => {
    const ordered: Application[] = [],
      seen = new Set<string>();
    const visit = (app: Application) => {
      if (seen.has(app.id)) return;
      seen.add(app.id);
      app.premises.forEach((ref) => {
        output(ref);
        visit(archive.get(ref.app)!);
      });
      ordered.push(app);
    };
    visit(archive.get(proof.root.app)!);
    return ordered;
  };
  const stages: TeachingStage[] = [],
    assigned = new Set<string>();
  const consumed = (app: Application) =>
    app.outputs.filter(
      (claim, index) =>
        (proof.root.app === app.id && proof.root.output === index) ||
        proof.applications.some((child) =>
          child.premises.some((ref) => ref.app === app.id && ref.output === index && ref.fact === factKey(claim)),
        ),
    );
  const coverage = new Map<TeachingRow, readonly Claim[]>();
  const row = (app: Application, emit: TeachingRow['emit'], coveredOutputs?: readonly Claim[]): TeachingRow => {
    const used = consumed(app);
    const claims = coveredOutputs ?? (used.length === 1 ? used : []);
    if (claims.some((claim) => !app.outputs.some((out) => factKey(out) === factKey(claim))))
      throw Error('Foreign teaching conclusion coverage');
    const item = { app: app.id, emit, conclusions: claims };
    coverage.set(item, claims);
    return item;
  };
  function stage(id: string, title: string, note: string, noteBound: number, roots: readonly Application[], rows: readonly TeachingRow[]) {
    const ids = new Set<string>();
    const visit = (app: Application) => {
      if (assigned.has(app.id) || ids.has(app.id)) return;
      ids.add(app.id);
      for (const ref of app.premises) {
        output(ref);
        visit(archive.get(ref.app)!);
      }
    };
    roots.forEach(visit);
    if (!rows.length || rows.length > 9 || rows.some((r) => !ids.has(r.app)))
      throw Error(`Incomplete trace teaching stage ${id}: ${rows.length} rows`);
    ids.forEach((id) => assigned.add(id));
    stages.push({ id, title, note, noteBound, applications: [...ids], rows });
  }
  function finish(maximum: number, partial = false): SectionTeachingModel {
    if ((!partial && assigned.size !== archive.size) || stages.length > maximum) throw Error('Incomplete retained trace teaching model');
    const owned = new Set(stages.flatMap((stage) => stage.applications));
    const applications = proof.applications.filter((app) => owned.has(app.id));
    if (applications.some((app) => !CORNER_RULES.has(app.rule) && !METRIC_RULES.has(app.rule) && !reviewed.has(app.rule)))
      throw Error('A compact phase contains an unreviewed producer');
    const shown = new Set(
      stages.flatMap((stage) => stage.rows.flatMap((row) => (coverage.get(row) ?? []).map((claim) => `${row.app}:${factKey(claim)}`))),
    );
    // Identity readings retain certificate coverage inside the event that computes
    // their area. They may not borrow a value from another teaching stage.
    const stageOf = new Map(stages.flatMap((stage, i) => stage.applications.map((id) => [id, i] as const)));
    const identityCovered = (app: Application, claim: Claim): boolean => {
      if (shown.has(`${app.id}:${factKey(claim)}`)) return true;
      if (claim.kind !== 'polygon-area-sq' && claim.kind !== 'section-area-sq') return false;
      if (app.binding.kind !== 'section.area-goal' && !(app.binding.kind === 'section.area-fan' && app.binding.triangles.length === 1))
        return false;
      return app.premises.some((ref) => {
        const parent = archive.get(ref.app)!,
          value = output(ref);
        return (
          stageOf.get(parent.id) === stageOf.get(app.id) &&
          (value.kind === 'triangle-area-sq' || value.kind === 'polygon-area-sq') &&
          radEq(value.value, claim.value) &&
          identityCovered(parent, value)
        );
      });
    };
    for (const app of applications) {
      if (!(
        app.rule.startsWith('metric.') ||
        app.rule.startsWith('area.') ||
        app.rule.startsWith('section.area-') ||
        app.rule.startsWith('angle.') ||
        app.rule === 'length.cosine' ||
        app.rule === 'section.scale-length' ||
        (reviewed.has(app.rule) && app.outputs.some((c) => ['length-sq', 'triangle-area-sq', 'polygon-area-sq', 'angle'].includes(c.kind)))
      ))
        continue;
      const hidden = consumed(app).find((claim) => !identityCovered(app, claim));
      if (hidden) throw Error(`A trace stage would hide ${app.rule}:${hidden.kind}`);
    }
    for (const app of applications)
      for (const out of app.outputs) {
        if (out.kind === 'length-sq' || out.kind === 'triangle-area-sq' || out.kind === 'polygon-area-sq') root(out.value);
        if (out.kind === 'division') literal(out.t);
        if (out.kind === 'directed-scale') literal(out.scale);
      }
    const point = (id: string) => {
      if (!snapshot.points[id]) throw Error('Foreign trace row point');
      return 'P';
    };
    const plane = (id: string) => {
      if (!snapshot.planes[id]) throw Error('Foreign trace row plane');
      return 'alpha';
    };
    const names = {
      plain: point,
      tex: point,
      line: (ids: LineRef) => ids.map(point).join(''),
      plainLine: (a: string, c: string) => point(a) + point(c),
      plane,
      plainPlane: plane,
      uses: () => [],
    };
    for (const stage of stages) {
      if (stage.note.length > stage.noteBound) throw Error('Trace note exceeds its fixed envelope');
      for (const row of stage.rows) row.emit(names);
    }
    return { stages, stageOf: new Map(stages.flatMap((stage, i) => stage.applications.map((id) => [id, i] as const))) };
  }
  /** Failed compact phases retain their actual producers as ordinary checked imports. */
  const reserve = (roots: readonly Application[]) => {
    const before = new Set(assigned);
    const visit = (app: Application) => {
      if (assigned.has(app.id)) return;
      assigned.add(app.id);
      app.premises.forEach((ref) => {
        output(ref);
        visit(archive.get(ref.app)!);
      });
    };
    roots.forEach(visit);
    return [...assigned].filter((id) => !before.has(id));
  };
  const phase = (roots: readonly Application[], build: () => void, maximum: number) => {
    const before = new Set(assigned),
      count = stages.length;
    try {
      build();
      finish(maximum, true);
      return { admitted: true, applications: [...assigned].filter((id) => !before.has(id)), stages: stages.slice(count) };
    } catch {
      stages.splice(count);
      assigned.clear();
      before.forEach((id) => assigned.add(id));
      return { admitted: false, applications: reserve(roots), stages: [] };
    }
  };
  const intro = (app: Application) =>
    row(app, (n) => {
      const d = app.binding;
      if (d.kind === 'construction.parallel-intersection')
        return `${n.tex(d.point)}\\in ${n.line(d.carrier)},\\quad ${n.line([d.through, d.point])}\\parallel ${n.line(d.direction)}`;
      if (d.kind === 'construction.line-intersection') return `${n.tex(d.point)}=${n.line(d.first)}\\cap ${n.line(d.second)}`;
      if (d.kind === 'construction.midpoint')
        return `${n.line([d.a, d.point])}=${n.line([d.point, d.b])},\\quad ${n.tex(d.point)}\\in ${n.line([d.a, d.b])}`;
      if (d.kind === 'construction.foot-line')
        return `${n.tex(d.foot)}\\in (${n.line(d.line)}),\\quad ${n.line([d.point, d.foot])}\\perp ${n.line(d.line)}`;
      throw Error('Unexpected trace introduction');
    });
  const share = (n: Parameters<TeachingRow['emit']>[0], point: string, carrier: LineRef) => {
    const d = division(point, carrier);
    return `\\dfrac{\\overline{${n.line([carrier[0], point])}}}{\\overline{${n.line(carrier)}}}=${literal(d.t)}`;
  };
  const divisionRows = (app: AppOf<'metric.division-length'>) => {
    const d = app.binding,
      source = inputLength(app, [d.a, d.b]),
      t = input(app, 'division', (c) => c.point === d.point),
      along = t.a === d.a ? t.t : radSub(RAD_ONE, t.t);
    return app.outputs
      .filter(
        (c): c is Of<'length-sq'> =>
          c.kind === 'length-sq' &&
          proof.applications.some((child) => child.premises.some((ref) => ref.app === app.id && factKey(c) === ref.fact)),
      )
      .map((out) =>
        row(
          app,
          (n) => {
            const first = sameLine(out.segment, [d.a, d.point]),
              factor = radAbs(first ? along : radSub(RAD_ONE, along));
            return `${n.line(out.segment)}=${literal(factor)}\\cdot ${n.line([d.a, d.b])}=${literal(factor)}\\cdot ${root(source)}=${root(out.value)}`;
          },
          [out],
        ),
      );
  };
  const pythagorasRow = (app: AppOf<'metric.pythagoras'>) =>
    row(app, (n) => {
      const d = app.binding,
        u = inputLength(app, [d.at, d.a]),
        v = inputLength(app, [d.at, d.b]),
        out = length(app, [d.a, d.b]);
      return `${n.line([d.a, d.b])}^{2}=${n.line([d.at, d.a])}^{2}+${n.line([d.at, d.b])}^{2}=${literal(u)}+${literal(v)}=${literal(out)}`;
    });
  return {
    snapshot,
    archive,
    assigned: (id: string) => assigned.has(id),
    reserve,
    phase,
    topological,
    consumed,
    output,
    inputs,
    one,
    claim,
    input,
    literal,
    root,
    length,
    inputLength,
    division,
    row,
    stage,
    finish,
    intro,
    share,
    divisionRows,
    pythagorasRow,
  };
}
export type TraceTeaching = ReturnType<typeof checkedTraceTeaching>;
