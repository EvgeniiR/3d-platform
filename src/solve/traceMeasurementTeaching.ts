import { RAD_ONE, radDiv, radEq, radFromInt } from '../math/rad';
import { parallelCutRatioGroups } from './claim/parallelCutChainReading';
import type { Application, Claim, RenderPolicy, ReplayedProof } from './claim/types';
import { presentationView } from './planning/techniques/presentationView';
const division = (apps: readonly Application[], point: string) =>
  apps.flatMap((a) => a.outputs).find((c): c is Extract<Claim, { kind: 'division' }> => c.kind === 'division' && c.point === point);
/** Up to three retained intersections; an earlier similarity pair precedes the two-meeting reading when required. */
function traceMeasureAssembly(proof: ReplayedProof) {
  const apps = proof.applications,
    root = apps.find((a) => a.id === proof.root.app);
  if (root?.binding.kind !== 'measure.trace-meeting') return null;
  const K = root.binding.point;
  const meetK = apps.find((a) => a.introduces.includes(K));
  if (meetK?.binding.kind !== 'construction.line-intersection' && meetK?.binding.kind !== 'construction.parallel-intersection') return null;
  const before = meetK.binding.kind === 'construction.line-intersection' ? meetK.binding.first : [meetK.binding.through];
  const introduced = apps.flatMap((a) => a.introduces).length;
  const X = [...before].reverse().find((p) => p !== K && apps.some((a) => a.introduces.includes(p)));
  const prefix = introduced === 3 ? apps.flatMap((a) => a.introduces).find((p) => p !== K && p !== X) : undefined;
  if ((introduced !== 2 || !X) && (introduced !== 1 || X) && (introduced !== 3 || !X || !prefix)) return null;
  const meetX = X ? apps.find((a) => a.introduces.includes(X)) : undefined;
  const shareX = X ? apps.find((a) => a.outputs.some((c) => c.kind === 'division' && c.point === X)) : undefined;
  const shareK = apps.find((a) => a.outputs.some((c) => c.kind === 'division' && c.point === K));
  const dx = division(shareX ? [shareX] : [], X ?? ''),
    dk = division(shareK ? [shareK] : [], K);
  const archive = new Map(apps.map((app) => [app.id, app]));
  const similarityForShare = (point: string | undefined, share: Application | undefined) => {
    if (!point || !share) return undefined;
    const ancestors = new Set<string>();
    const visit = (app: Application) => {
      if (ancestors.has(app.id)) return;
      ancestors.add(app.id);
      app.premises.forEach((ref) => visit(archive.get(ref.app)!));
    };
    visit(share);
    return [...apps]
      .reverse()
      .find(
        (app) =>
          ancestors.has(app.id) && app.outputs.some((c) => c.kind === 'parallel-triangles' && [...c.first, ...c.second].includes(point)),
      );
  };
  const similar = similarityForShare(X, shareX);
  if (
    (X && (!meetX || !shareX || !dx || !similar)) ||
    !shareK ||
    !dk ||
    !['section.menelaus', 'section.thales', 'section.division-solve', 'section.scale-as-division'].includes(shareK.binding.kind)
  )
    return null;
  if (meetX && meetX.binding.kind !== 'construction.line-intersection' && meetX.binding.kind !== 'construction.parallel-intersection')
    return null;
  // The earlier point's share is the one read before the next meeting: a later theorem may restate it over that meeting.
  const precedesMeeting = (app: Application, seen = new Set<string>()): boolean =>
    seen.has(app.id) ||
    (app.id !== meetX?.id && !!seen.add(app.id) && app.premises.every((r) => precedesMeeting(archive.get(r.app)!, seen)));
  const prefixMeet = prefix ? apps.find((a) => a.introduces.includes(prefix)) : undefined,
    prefixShare = prefix
      ? apps.find((a) => a.outputs.some((c) => c.kind === 'division' && c.point === prefix) && precedesMeeting(a))
      : undefined,
    prefixDivision = division(prefixShare ? [prefixShare] : [], prefix ?? ''),
    prefixSimilar = similarityForShare(prefix, prefixShare);
  if (prefix && (!prefixMeet || !prefixShare || !prefixDivision)) return null;
  const owners = new Map<string, number>();
  const visit = (a: Application, stage: number) => {
    if (owners.has(a.id)) return;
    owners.set(a.id, stage);
    a.premises.forEach((r) => visit(archive.get(r.app)!, stage));
  };
  if (prefixMeet && prefixShare) {
    visit(prefixMeet, 5);
    visit(prefixShare, 6);
  }
  if (meetX && shareX) {
    visit(meetX, 0);
    visit(shareX, 1);
  }
  const memberK = apps.find((app) =>
    app.outputs.some(
      (c) =>
        c.kind === 'in-plane' &&
        c.point === K &&
        c.plane === (root.binding as Extract<typeof root.binding, { kind: 'measure.trace-meeting' }>).plane,
    ),
  );
  if (memberK) visit(memberK, 2);
  visit(meetK, 2);
  visit(shareK, 3);
  visit(root, 4);
  if (owners.size !== apps.length) return null;
  const roles = prefix ? [5, 6, 0, 1, 2, 3, 4] : X ? [0, 1, 2, 3, 4] : [2, 3, 4];
  const stages = roles.map((role) => ({ role, apps: apps.filter((a) => owners.get(a.id) === role) }));
  if (stages.some((s) => !s.apps.length)) return null;
  const at = (role: number) => stages.find((s) => s.role === role)!.apps;
  return {
    root,
    meetX,
    shareX,
    meetK,
    shareK,
    dx,
    dk,
    similar,
    X,
    K,
    stages,
    at,
    prefix,
    prefixMeet,
    prefixShare,
    prefixDivision,
    prefixSimilar,
  };
}
export const TRACE_MEASURE_RENDER_POLICY: RenderPolicy = {
  id: 'retained-trace-measure-v1',
  partition: (proof) => {
    const root = proof.applications.find(({ id }) => id === proof.root.app)?.binding;
    if (root?.kind === 'measure.trace-meeting' && root.measure === 'ratio') {
      const view = presentationView(proof);
      const chain = parallelCutRatioGroups(view);
      if (chain) return chain;
      const [median] = view.bound('centre.medians-cross');
      if (median) {
        const midpoints = view
          .bound('section.diagonal-midpoints')
          .filter(({ binding }) => binding.point === median.binding.first || binding.point === median.binding.second)
          .map(({ app }) => [app]);
        return view.stages(...midpoints, [median.app], [view.root]);
      }
      const introductions = proof.applications.filter(({ introduces }) => introduces.length > 0);
      const draw = introductions.length === 1 && introductions[0].binding;
      if (
        draw &&
        draw.kind === 'construction.parallel-intersection' &&
        draw.point === root.point &&
        proof.applications.some(({ binding }) => binding.kind === 'section.thales' && binding.second.includes(root.point))
      )
        return [proof.applications.map(({ id }) => id)];
      const [menelaus] = view.parentsOf(view.root, 'division');
      const [membership] = view.parentsOf(view.root, 'in-plane');
      if (introductions.length === 2 && menelaus?.binding.kind === 'section.menelaus' && membership) {
        const { first, second } = menelaus.binding;
        const initial = introductions.find(
          ({ binding }) => binding.kind === 'construction.parallel-intersection' && (binding.point === first || binding.point === second),
        );
        const meet = introductions.find(({ binding }) => binding.kind === 'construction.line-intersection' && binding.point === root.point);
        if (initial?.binding.kind === 'construction.parallel-intersection' && meet) {
          const point = initial.binding.point;
          const share = view
            .parentsOf(menelaus, 'division')
            .find(({ outputs }) => outputs.some((claim) => claim.kind === 'division' && claim.point === point));
          if (share) return view.stages([initial], [share], [meet, membership], [view.root]);
        }
      }
    }
    const assembly = traceMeasureAssembly(proof);
    if (!assembly) return null;
    const groups = assembly.stages.map((stage) => stage.apps.map((app) => app.id));
    const similarity = assembly.similar?.binding;
    const ids = (...roles: readonly number[]) => roles.flatMap((role) => assembly.at(role).map((app) => app.id));
    const crossed =
      assembly.meetK.binding.kind === 'construction.line-intersection' &&
      assembly
        .at(3)
        .some(
          ({ binding }) => binding.kind === 'section.triangle-scale' && binding.first[0] === assembly.K && binding.second[0] === assembly.K,
        );
    // A three-meeting proof with a reflected endpoint can keep its checked calculation with each construction.
    const reflected = assembly.dx && (radEq(assembly.dx.t, radFromInt(-1)) || radEq(assembly.dx.t, radFromInt(2)));
    if (
      assembly.prefixDivision &&
      radEq(assembly.prefixDivision.t, radDiv(RAD_ONE, radFromInt(2))!) &&
      assembly.prefixMeet?.binding.kind === 'construction.line-intersection' &&
      assembly.meetX?.binding.kind === 'construction.line-intersection' &&
      reflected &&
      (assembly.shareK.binding.kind === 'section.menelaus' || crossed) &&
      assembly.root.binding.kind === 'measure.trace-meeting' &&
      assembly.root.binding.measure === 'ratio'
    ) {
      return [ids(5, 6), ids(0, 1), ids(2, 3, 4)];
    }
    // The exterior intercept supplies a part ratio directly to Menelaus. State the requested ratio in that same paragraph.
    if (
      assembly.root.binding.kind === 'measure.trace-meeting' &&
      assembly.root.binding.measure === 'ratio' &&
      assembly.shareK.binding.kind === 'section.menelaus' &&
      similarity?.kind === 'section.triangle-scale' &&
      similarity.first[0] === similarity.second[2] &&
      similarity.first[2] === assembly.X &&
      assembly.at(3).length === 1
    )
      return [...groups.slice(0, -2), [...groups[groups.length - 2], ...groups[groups.length - 1]]];
    // A crossing and the similar triangles with that common vertex explain the same construction.
    if (crossed)
      return assembly.stages.flatMap(({ role, apps }) => (role === 3 ? [] : [role === 2 ? ids(2, 3) : apps.map((app) => app.id)]));
    return groups;
  },
  split: (block) => [block.applications.map((a) => a.id)],
};
