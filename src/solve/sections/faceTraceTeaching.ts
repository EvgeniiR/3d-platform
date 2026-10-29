import { hexagonalPrismContourTeachingModel } from './hexagonalPrismTeaching';
import { metricTraceTeachingStages } from './metricTraceTeaching';
import { parallelTraceTeachingStages } from './parallelTraceTeaching';
/** A face meeting and its signed location form one complete checked teaching event. */
import { RAD_ONE, RAD_ZERO, radEq, radSub } from '../../math/rad';
import { radToTex } from '../../math/format';
import { factKey, stableKey } from '../claim/identity';
import { localTeachingClosure } from '../claim/teachingGroups';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import { parallelogramTraceCarriers } from '../rules/sectionParallelogramTrace';
import type { SectionTeachingModel, TeachingRow, TeachingStage } from './teachingModel';

const NOTE =
  'На грани противоположные стороны параллельны. Теорема Фалеса исключает параллельность пересекаемых прямых. Строим их пересечение; подобие указанных треугольников даёт его направленную долю. Знак сохраняет положение точки на продолжении стороны.';
export function faceTraceTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (snapshot.id !== proof.snapshot) return null;
  const archive = new Map(proof.applications.map((a) => [a.id, a])),
    assigned = new Set<string>(),
    stages: TeachingStage[] = [];
  const output = (ref: ReplayedProof['root']): Claim => {
    const claim = archive.get(ref.app)?.outputs[ref.output];
    if (!claim || factKey(claim) !== ref.fact) throw Error('Face event has foreign evidence');
    return claim;
  };
  const contour = hexagonalPrismContourTeachingModel(snapshot, proof);
  for (const stage of contour?.stages ?? []) {
    stages.push(stage);
    stage.applications.forEach((id) => assigned.add(id));
  }
  const events = proof.applications.filter((a) => a.binding.kind === 'section.parallelogram-trace-division');
  const ancestry = (a: Application, ids = new Set<string>()): Set<string> => {
    if (ids.has(a.id)) return ids;
    ids.add(a.id);
    a.premises.forEach((ref) => {
      output(ref);
      ancestry(archive.get(ref.app)!, ids);
    });
    return ids;
  };
  events.sort((a, b) => ancestry(a).size - ancestry(b).size || a.id.localeCompare(b.id));
  try {
    for (const app of events) {
      const d = app.binding;
      if (d.kind !== 'section.parallelogram-trace-division') continue;
      const ancestors = ancestry(app),
        meet = [...ancestors].map((id) => archive.get(id)!).find((a) => a.introduces.includes(d.point));
      if (meet?.binding.kind !== 'construction.line-intersection') continue;
      const direction = [...ancestors]
        .map((id) => archive.get(id)!)
        .find(
          (a) =>
            a.binding.kind === 'section.parallelogram-trace-direction' &&
            stableKey({ ...a.binding, kind: d.kind, point: d.point }) === stableKey(d),
        );
      if (!direction || assigned.has(meet.id) || assigned.has(direction.id)) continue;
      const apps = localTeachingClosure(
        proof,
        app,
        assigned,
        (a) => !/^(metric|area|angle|position)\./.test(a.rule) && !a.introduces.some((p) => p !== d.point),
      );
      const ids = apps.map((a) => a.id);
      if (!ids.includes(meet.id) || !ids.includes(direction.id)) continue;
      const inputs = app.premises.map(output),
        [u, v, target] = parallelogramTraceCarriers(d);
      const share = (edge: readonly [string, string], point: string) => {
        if (edge.includes(point)) return point === edge[0] ? RAD_ZERO : RAD_ONE;
        const c = inputs.find(
          (c) =>
            c.kind === 'division' &&
            c.point === point &&
            factKey({ kind: 'on-line', point, line: [c.a, c.b] }) === factKey({ kind: 'on-line', point, line: edge }),
        );
        if (!c || c.kind !== 'division') throw Error('Face event lacks its stated share');
        return c.a === edge[0] ? c.t : radSub(RAD_ONE, c.t);
      };
      const p = share(u, d.first),
        q = share(v, d.second),
        answer = app.outputs.find((c) => c.kind === 'division' && c.point === d.point);
      if (!answer || answer.kind !== 'division') continue;
      if (d.mode === 'adjacent' ? radEq(p, RAD_ZERO) : radEq(p, q)) continue;
      const row = (a: Application, emit: TeachingRow['emit']): TeachingRow => ({ app: a.id, emit });
      const fraction = (n: Parameters<TeachingRow['emit']>[0], edge: readonly [string, string], point: string) =>
        `\\dfrac{\\overline{${n.line([edge[0], point])}}}{\\overline{${n.line(edge)}}}`;
      const [a, c, , e] = d.cycle;
      const first = d.mode === 'adjacent' ? [d.first, c, d.point] : [d.point, a, d.first],
        second = d.mode === 'adjacent' ? [d.first, a, d.second] : [d.point, e, d.second];
      const rows: TeachingRow[] = [
        row(direction, (n) => `p=${fraction(n, u, d.first)}=${radToTex(p)}`),
        row(direction, (n) => `q=${fraction(n, v, d.second)}=${radToTex(q)}`),
        row(
          direction,
          (n) => `${d.mode === 'adjacent' ? 'p\\ne0' : 'p\\ne q'},\\quad ${n.line([d.first, d.second])}\\nparallel ${n.line(target)}`,
        ),
        row(meet, (n) => {
          const b = meet.binding;
          if (b.kind !== 'construction.line-intersection') throw Error('Missing meeting');
          return `${n.tex(d.point)}=${n.line(b.first)}\\cap ${n.line(b.second)}`;
        }),
        row(app, (n) => `\\triangle ${first.map(n.tex).join('')}\\sim\\triangle ${second.map(n.tex).join('')}`),
        row(app, (n) => `x=${fraction(n, target, d.point)}`),
        row(app, () => (d.mode === 'adjacent' ? '\\dfrac{x}{q}=\\dfrac{p-1}{p}' : '\\dfrac{x}{x-1}=\\dfrac{p}{q}')),
        row(app, () => (d.mode === 'adjacent' ? 'x=q\\cdot\\dfrac{p-1}{p}' : 'x=\\dfrac{p}{p-q}')),
        row(app, (n) => `${fraction(n, target, d.point)}=${radToTex(answer.t)}`),
      ];
      ids.forEach((id) => assigned.add(id));
      stages.push({
        id: `face-event:${app.id}`,
        title: 'След и доля точки {{0}}',
        titlePoints: [d.point],
        note: NOTE,
        noteBound: 300,
        applications: ids,
        rows,
        witnesses: {
          polygons: [{ cycle: d.cycle, color: 'aux' }],
          segments: [
            { line: target, color: 'aux' },
            ...first.map((p, i) => ({ line: [p, first[(i + 1) % 3]] as const, color: 'a' as const })),
            ...second.map((p, i) => ({ line: [p, second[(i + 1) % 3]] as const, color: 'b' as const })),
          ],
        },
      });
    }
    stages.push(...parallelTraceTeachingStages(snapshot, proof, assigned));
    const boundary = proof.applications.find((a) => a.binding.kind === 'section.boundary');
    if (boundary?.binding.kind === 'section.boundary' && boundary.binding.cycle.length <= 7) {
      const d = boundary.binding;
      const apps = localTeachingClosure(
        proof,
        boundary,
        assigned,
        (app) =>
          !app.introduces.length &&
          !/^(metric|area|angle|position)\./.test(app.rule) &&
          !/^section\.(division-|scale-|triangle-scale|thales|menelaus)/.test(app.rule),
      );
      const ids = apps.map((app) => app.id);
      if (ids.includes(boundary.id)) {
        ids.forEach((id) => assigned.add(id));
        stages.push({
          id: `contour-event:${boundary.id}`,
          title: 'Полный контур сечения',
          note: 'Все полученные вершины лежат в секущей плоскости и не лежат на одной прямой. На каждой пересечённой грани указан полный отрезок пересечения; их замкнутый контур охватывает всё сечение выпуклого многогранника.',
          noteBound: 260,
          applications: ids,
          rows: [
            ...d.cycle.map((point, i) => ({
              app: boundary.id,
              emit: (n: Parameters<TeachingRow['emit']>[0]) =>
                `${n.line([point, d.cycle[(i + 1) % d.cycle.length]])}\\subset (${d.faces[i].length > 6 ? `${n.tex(d.faces[i][0])}${n.tex(d.faces[i][1])}\\ldots ${n.tex(d.faces[i].at(-1)!)}` : d.faces[i].map(n.tex).join('')})`,
            })),
            { app: boundary.id, emit: (n) => `\\Sigma=${d.cycle.map(n.tex).join('')}` },
          ],
          witnesses: { polygons: [{ cycle: d.cycle, color: 'result', filled: true }] },
        });
      }
    }
    stages.push(...metricTraceTeachingStages(snapshot, proof, assigned));
    return stages.length ? { stages, stageOf: new Map(stages.flatMap((s, i) => s.applications.map((id) => [id, i] as const))) } : null;
  } catch {
    // An optional metric event cannot discard an independently checked contour.
    return contour;
  }
}
