/** Parallel-face similarity events keep all nontrivial signed scalar work beside their meeting. */
import { RAD_ONE, radAbs, radEq, radMul, radSub } from '../../math/rad';
import { radToTex, valueInContextTex } from '../../math/format';
import { factKey } from '../claim/identity';
import { localTeachingClosure } from '../claim/teachingGroups';
import type { Application, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';
import type { TeachingRow, TeachingStage } from './teachingModel';

export function parallelTraceTeachingStages(snapshot: ProofSnapshot, proof: ReplayedProof, assigned: Set<string>): TeachingStage[] {
  if (snapshot.id !== proof.snapshot) return [];
  const archive = new Map(proof.applications.map((a) => [a.id, a]));
  const output = (ref: ReplayedProof['root']) => {
    const c = archive.get(ref.app)?.outputs[ref.output];
    if (!c || factKey(c) !== ref.fact) throw Error('Parallel event has foreign evidence');
    return c;
  };
  const inputs = (app: Application) => app.premises.map(output);
  const ancestry = (app: Application, ids = new Set<string>()): Set<string> => {
    if (ids.has(app.id)) return ids;
    ids.add(app.id);
    app.premises.forEach((ref) => {
      output(ref);
      ancestry(archive.get(ref.app)!, ids);
    });
    return ids;
  };
  const consumed = (app: Application) =>
    app.outputs.filter((_c, i) => proof.applications.some((child) => child.premises.some((ref) => ref.app === app.id && ref.output === i)));
  const row = (app: Application, emit: TeachingRow['emit']): TeachingRow => ({ app: app.id, emit });
  const quotient = (n: Parameters<TeachingRow['emit']>[0], first: LineRef, second: LineRef) =>
    `\\dfrac{\\overline{${n.line(first)}}}{\\overline{${n.line(second)}}}`;
  const events = proof.applications
    .filter((a) => a.binding.kind === 'section.scale-as-division')
    .sort((a, b) => ancestry(a).size - ancestry(b).size || a.id.localeCompare(b.id));
  const stages: TeachingStage[] = [];
  for (const app of events) {
    const d = app.binding;
    if (d.kind !== 'section.scale-as-division' || assigned.has(app.id)) continue;
    const ancestors = ancestry(app),
      meet = [...ancestors].map((id) => archive.get(id)!).find((a) => a.introduces.includes(d.point));
    if (meet?.binding.kind !== 'construction.parallel-intersection' || assigned.has(meet.id)) continue;
    const allowed = (a: Application) =>
      !/^(metric|area|angle|position)\./.test(a.rule) &&
      !a.introduces.some((p) => p !== d.point) &&
      (/^(source|definition|incidence|parallel)\./.test(a.rule) ||
        /^section\.(noncollinear|nonparallel|direction|plane-direction|plane-definition|native-face|collinear-directions|parallel-membership)/.test(
          a.rule,
        ) ||
        [
          'construction.parallel-intersection',
          'section.division-scale',
          'section.scale-compose',
          'section.triangle-scale',
          'section.scale-as-division',
        ].includes(a.rule));
    const apps = localTeachingClosure(proof, app, assigned, allowed),
      ids = apps.map((a) => a.id);
    const similarities = apps.filter((a) => a.binding.kind === 'section.triangle-scale');
    if (similarities.length !== 1 || !ids.includes(meet.id)) continue;
    const similarity = similarities[0];
    if (similarity.binding.kind !== 'section.triangle-scale') continue;
    const ordered: Application[] = [],
      seen = new Set<string>();
    const visit = (a: Application) => {
      if (seen.has(a.id) || !ids.includes(a.id)) return;
      seen.add(a.id);
      a.premises.forEach((ref) => visit(archive.get(ref.app)!));
      ordered.push(a);
    };
    visit(app);
    const rows: TeachingRow[] = [];
    for (const a of ordered)
      if (a.binding.kind === 'section.division-scale') {
        const b = a.binding.division,
          c = inputs(a).find((c) => c.kind === 'division' && c.point === b.point);
        if (!c || c.kind !== 'division') throw Error('Missing division source');
        const t = c.a === b.a ? c.t : radSub(RAD_ONE, c.t);
        rows.push(
          row(a, (n) => `${quotient(n, [b.a, b.point], [b.a, b.b])}=${c.a === b.a ? radToTex(t) : `1-${radToTex(c.t)}=${radToTex(t)}`}`),
        );
      }
    const meeting = meet.binding;
    rows.push(
      row(
        meet,
        (n) =>
          `${n.tex(d.point)}\\in ${n.line(meeting.carrier)},\\quad ${n.line([meeting.through, d.point])}\\parallel ${n.line(meeting.direction)}`,
      ),
    );
    const triangle = similarity.binding;
    rows.push(
      row(similarity, (n) => `\\triangle ${triangle.first.map(n.tex).join('')}\\sim\\triangle ${triangle.second.map(n.tex).join('')}`),
    );
    // Coefficients involving only unit transfers are the same geometric comparison.
    // Every actual multiplication remains a symbolic, substituted and evaluated row.
    for (const a of ordered) {
      const b = a.binding;
      if (b.kind !== 'section.scale-compose') continue;
      const value = (first: LineRef, second: LineRef) => {
        for (const c of inputs(a))
          if (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') {
            const k = directedScaleValue(c, first, second);
            if (k) return k;
          }
        throw Error('Missing composed coefficient');
      };
      const first = value(b.first, b.via),
        second = value(b.via, b.second),
        product = radMul(first, second);
      if (radEq(radAbs(first), RAD_ONE) || radEq(radAbs(second), RAD_ONE) || radEq(radAbs(product), RAD_ONE)) continue;
      // The final conversion merely reads this same ratio as a division on its carrier.
      const final = b.first[0] === d.a && b.first[1] === d.point && b.second[0] === d.a && b.second[1] === d.b;
      rows.push(
        row(
          final ? app : a,
          (n) => `${quotient(n, b.first, b.second)}=${radToTex(first)}\\cdot ${valueInContextTex(second, 'factor')}=${radToTex(product)}`,
        ),
      );
    }
    const usedScales = consumed(similarity).filter((c) => c.kind === 'directed-scale' || c.kind === 'equal-directed-segments');
    for (const c of usedScales) {
      if (c.kind !== 'directed-scale' && c.kind !== 'equal-directed-segments') continue;
      const k = directedScaleValue(c, c.first, c.second)!;
      rows.splice(
        rows.findIndex((r) => r.app === similarity.id) + 1,
        0,
        row(similarity, (n) => `${quotient(n, c.first, c.second)}=${radToTex(k)}`),
      );
    }
    if (!rows.some((r) => r.app === app.id)) {
      const c = app.outputs.find((c) => c.kind === 'division' && c.point === d.point);
      if (!c || c.kind !== 'division') continue;
      rows.push(row(app, (n) => `${quotient(n, [d.a, d.point], [d.a, d.b])}=${radToTex(c.t)}`));
    }
    const knownAncestry = ancestry(similarity);
    const knownRows = rows.filter((r) => archive.get(r.app)?.binding.kind === 'section.scale-compose' && knownAncestry.has(r.app));
    if (knownRows.length) {
      const rest = rows.filter((r) => !knownRows.includes(r));
      const at = rest.findIndex((r) => r.app === similarity.id);
      rows.splice(0, rows.length, ...rest.slice(0, at), ...knownRows, ...rest.slice(at));
    }
    if (rows.length > 9) continue;
    ids.forEach((id) => assigned.add(id));
    stages.push({
      id: `parallel-face-event:${app.id}`,
      title: 'След и доля точки {{0}}',
      titlePoints: [d.point],
      note: 'Следы секущей плоскости на параллельных гранях параллельны. Проводим такой след через известную точку. Треугольники с соответственно параллельными сторонами подобны; заданные доли и равные направленные рёбра дают коэффициент подобия. Перемножаем направленные отношения и получаем долю новой вершины.',
      noteBound: 340,
      applications: ids,
      rows,
      witnesses: {
        segments: [
          ...triangle.first.map((p, i) => ({ line: [p, triangle.first[(i + 1) % 3]] as const, color: 'a' as const })),
          ...triangle.second.map((p, i) => ({ line: [p, triangle.second[(i + 1) % 3]] as const, color: 'b' as const })),
          { line: meeting.carrier, color: 'aux' },
        ],
      },
    });
  }
  return stages;
}
