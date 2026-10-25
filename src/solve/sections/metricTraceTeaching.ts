/** Checked length events absorb their incidence and perpendicularity support, never another computation. */
import { RAD_ONE, radAbs, radEq, radSub } from '../../math/rad';
import { radToTex, rootValue } from '../../math/format';
import { factKey } from '../claim/identity';
import { relatedTeachingGroups } from '../claim/teachingMotifs';
import { contractibleTeachingGroup, localTeachingClosure } from '../claim/teachingGroups';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';
import type { TeachingRow, TeachingStage } from './teachingModel';

export function metricTraceTeachingStages(snapshot: ProofSnapshot, proof: ReplayedProof, assigned: Set<string>): TeachingStage[] {
  if (snapshot.id !== proof.snapshot) return [];
  const archive = new Map(proof.applications.map((a) => [a.id, a]));
  const output = (ref: ReplayedProof['root']) => {
    const c = archive.get(ref.app)?.outputs[ref.output];
    if (!c || factKey(c) !== ref.fact) throw Error('Length event has foreign evidence');
    return c;
  };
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
  const inputs = (app: Application) => app.premises.map(output);
  const same = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));
  const length = (claims: readonly Claim[], line: LineRef) => {
    const c = claims.find((c) => c.kind === 'length-sq' && same(c.segment, line));
    if (!c || c.kind !== 'length-sq') throw Error('Missing checked length');
    return c.value;
  };
  const row = (app: Application, emit: TeachingRow['emit']): TeachingRow => ({ app: app.id, emit });
  const supported = new Set(['metric.pythagoras', 'metric.division-length', 'section.scale-length', 'metric.equal-segment']);
  const stages: TeachingStage[] = [];
  const roots = proof.applications
    .filter((a) => supported.has(a.rule))
    .sort((a, b) => ancestry(a).size - ancestry(b).size || a.id.localeCompare(b.id));
  for (const app of roots) {
    if (assigned.has(app.id)) continue;
    const apps = localTeachingClosure(
      proof,
      app,
      assigned,
      (a) =>
        a.id === app.id ||
        (!a.introduces.length &&
          (a.rule === 'metric.congruent-right-triangles' ||
            /^(source|definition|incidence|parallel|perpendicular)\./.test(a.rule) ||
            /^section\.(noncollinear|nonparallel|direction|plane-direction|plane-definition|native-face|collinear-directions|parallel-membership)/.test(
              a.rule,
            ))),
    );
    const ids = apps.map((a) => a.id);
    const d = app.binding,
      rows: TeachingRow[] = [],
      segments: { line: LineRef; color: 'a' | 'b' }[] = [];
    let title: string, note: string;
    if (d.kind === 'metric.pythagoras') {
      const u = length(inputs(app), [d.at, d.a]),
        v = length(inputs(app), [d.at, d.b]),
        value = length(app.outputs, [d.a, d.b]);
      rows.push(
        row(app, (n) => `${n.line([d.a, d.b])}^2=${n.line([d.at, d.a])}^2+${n.line([d.at, d.b])}^2`),
        row(app, (n) => `${n.line([d.a, d.b])}^2=${radToTex(u)}+${radToTex(v)}=${radToTex(value)}`),
        row(app, (n) => `${n.line([d.a, d.b])}=${rootValue(value).tex}`),
      );
      segments.push({ line: [d.at, d.a], color: 'a' }, { line: [d.at, d.b], color: 'a' }, { line: [d.a, d.b], color: 'b' });
      title = 'Теорема Пифагора';
      note =
        'Прямые углы следуют из перпендикулярности рёбер и плоскостей граней; принадлежность прямых и параллельный перенос сохраняют эту перпендикулярность. В указанных прямоугольных треугольниках применяем теорему Пифагора, подставляя длины катетов.';
    } else if (d.kind === 'metric.division-length') {
      const c = inputs(app).find((c) => c.kind === 'division' && c.point === d.point);
      if (!c || c.kind !== 'division') continue;
      const t = c.a === d.a ? c.t : radSub(RAD_ONE, c.t),
        source = length(inputs(app), [d.a, d.b]);
      for (const out of consumed(app))
        if (out.kind === 'length-sq') {
          const factor = radAbs(same(out.segment, [d.a, d.point]) ? t : radSub(RAD_ONE, t));
          rows.push(
            row(
              app,
              (n) =>
                `${n.line(out.segment)}=${radToTex(factor)}\\cdot ${n.line([d.a, d.b])}=${radToTex(factor)}\\cdot ${rootValue(source).tex}=${rootValue(out.value).tex}`,
            ),
          );
          segments.push({ line: out.segment, color: 'b' });
        }
      segments.push({ line: [d.a, d.b], color: 'a' });
      title = 'Длины по долям';
      note =
        'Каждая длина равна длине всего отрезка, умноженной на долю; для оставшейся части берём дополнительную долю. Длины положительны, поэтому для направленного коэффициента используем его абсолютное значение.';
    } else if (d.kind === 'section.scale-length') {
      const relation = inputs(app).find(
        (c) => (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') && directedScaleValue(c, d.first, d.second),
      );
      if (!relation || (relation.kind !== 'directed-scale' && relation.kind !== 'equal-directed-segments')) continue;
      const k = radAbs(directedScaleValue(relation, d.first, d.second)!),
        source = length(inputs(app), d.second),
        value = length(app.outputs, d.first);
      // Equal lengths (a shift keeps them) are not multiplied by one.
      rows.push(
        row(app, (n) =>
          radEq(k, RAD_ONE)
            ? `${n.line(d.first)}=${n.line(d.second)}=${rootValue(value).tex}`
            : `${n.line(d.first)}=${radToTex(k)}\\cdot ${n.line(d.second)}=${radToTex(k)}\\cdot ${rootValue(source).tex}=${rootValue(value).tex}`,
        ),
      );
      segments.push({ line: d.first, color: 'b' }, { line: d.second, color: 'a' });
      title = 'Длины по подобию';
      note =
        'Равные доли или подобие задают отношение соответствующих сторон. Умножаем известную длину на абсолютное значение направленного коэффициента; параллельный перенос сохраняет длину.';
    } else if (d.kind === 'metric.equal-segment') {
      const congruences = apps.filter((a) => a.binding.kind === 'metric.congruent-right-triangles');
      if (congruences.length !== 1 || apps.some((a) => a.id !== app.id && a.rule.startsWith('metric.') && a !== congruences[0])) continue;
      const congruence = congruences[0],
        b = congruence.binding;
      if (b.kind !== 'metric.congruent-right-triangles') continue;
      const [o, a, c] = b.first,
        [p, u, v] = b.second,
        out = length(app.outputs, d.second);
      // A leg the triangles share is one segment: its length is stated once, not as an equality with itself.
      const legEquality = (n: Parameters<TeachingRow['emit']>[0], x: LineRef, y: LineRef) => {
        const value = rootValue(length(inputs(congruence), x)).tex;
        return same(x, y) ? `${n.line(x)}=${value}` : `${n.line(x)}=${n.line(y)}=${value}`;
      };
      rows.push(
        row(congruence, (n) => `${n.line([o, a])}\\perp ${n.line([o, c])},\\quad ${n.line([p, u])}\\perp ${n.line([p, v])}`),
        row(congruence, (n) => legEquality(n, [o, a], [p, u])),
        row(congruence, (n) => legEquality(n, [o, c], [p, v])),
        row(congruence, (n) => `\\triangle ${[o, a, c].map(n.tex).join('')}=\\triangle ${[p, u, v].map(n.tex).join('')}`),
        row(app, (n) => `${n.line(d.second)}=${n.line(d.first)}=${rootValue(out).tex}`),
      );
      for (const triangle of [b.first, b.second])
        for (let i = 0; i < 3; i++) segments.push({ line: [triangle[i], triangle[(i + 1) % 3]], color: triangle === b.first ? 'a' : 'b' });
      title = 'Равные прямоугольные треугольники';
      note =
        'В двух прямоугольных треугольниках соответствующие катеты равны. Треугольники равны по двум катетам, поэтому их гипотенузы равны; переносим уже вычисленную длину.';
    } else continue;
    if (!rows.length || rows.length > 9) continue;
    ids.forEach((id) => assigned.add(id));
    const priorIndex = stages.findIndex(
      (stage) =>
        stage.title === title &&
        stage.rows.length + rows.length <= 9 &&
        relatedTeachingGroups(
          proof,
          stage.applications.map((id) => archive.get(id)!),
          apps,
        ) &&
        contractibleTeachingGroup(proof, new Set([...stage.applications, ...ids])),
    );
    if (priorIndex >= 0) {
      const prior = stages[priorIndex];
      stages[priorIndex] = {
        ...prior,
        applications: [...prior.applications, ...ids],
        rows: [...prior.rows, ...rows],
        witnesses: { segments: [...(prior.witnesses?.segments ?? []), ...segments] },
      };
    } else stages.push({ id: `length-event:${app.id}`, title, note, noteBound: 320, applications: ids, rows, witnesses: { segments } });
  }
  return stages;
}
