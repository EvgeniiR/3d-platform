/** Local, checked consumer paragraphs over the ordinary measure argument. */
import { appLocale } from '../../i18n/locale';
import { escapeName } from '../../math/format';
import { activeCompetitionScope } from '../claim/competitionScope';
import { stableKey } from '../claim/identity';
import { inspectPrintedProof } from '../claim/presentationFinalize';
import { buildRenderPlan, proofRenderSource, renderPlanIssuance, renderProof } from '../claim/render';
import { claimPoints } from '../claim/truth';
import type { Application, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { approximateWidth } from '../helpers';
import { createMeasureTemplate } from './fragments';

type Stages = readonly (readonly string[])[];
const supporting = (app: Application) => /^(source\.|definition\.|incidence\.)/.test(app.rule);
const ownedPolicies = new WeakMap<
  RenderPolicy,
  { readonly snapshot: ProofSnapshot; readonly rules: RuleRegistry; readonly names: string }
>();
const frozen = new WeakSet<object>();
function deeplyFrozen(value: unknown, visiting = new WeakSet<object>()): boolean {
  if (!value || typeof value !== 'object') return true;
  if (frozen.has(value) || visiting.has(value)) return true;
  if (!Object.isFrozen(value)) return false;
  visiting.add(value);
  if (!Object.values(value).every((child) => deeplyFrozen(child, visiting))) return false;
  frozen.add(value);
  return true;
}

/** Only plans actually issued with this owner's policy may be rebuilt; an external partition remains explicit. */
export function staleMeasureComposition(
  plan: RenderPlan,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  fixedNames: Readonly<Record<string, string>>,
): boolean {
  const issued = renderPlanIssuance(plan);
  if (!issued) return false;
  const owner = ownedPolicies.get(issued.policy);
  if (!owner) return false;
  return (
    owner.snapshot !== snapshot ||
    issued.snapshot !== snapshot ||
    issued.proof !== proof ||
    owner.rules !== rules ||
    !deeplyFrozen(snapshot) ||
    !deeplyFrozen(proof) ||
    owner.names !== stableKey(fixedNames) ||
    issued.context !== stableKey({ locale: appLocale(), pins: activeCompetitionScope()?.renderNames })
  );
}

/** The policy and final template use the same source, names, language and exact original applications. */
export function composedMeasurePolicy(
  snapshot: ProofSnapshot,
  rules: RuleRegistry,
  ordinary: RenderPolicy,
  fixedNames: Readonly<Record<string, string>>,
): RenderPolicy {
  const names = Object.freeze({ ...fixedNames });
  // One last context per immutable proof: exploring aliases cannot retain an unbounded sequence of name books.
  const cache = new WeakMap<ReplayedProof, { readonly context: string; readonly stages: Stages | null }>();
  const policy: RenderPolicy = {
    ...ordinary,
    id: `${ordinary.id}:checked-consumer-stages`,
    partition(proof) {
      if (proof.snapshot !== snapshot.id) return ordinary.partition?.(proof) ?? null;
      const root = proof.applications.find((app) => app.id === proof.root.app)!;
      if (!['area.base-altitude', 'area.right-triangle', 'volume.base-height'].includes(root.binding.kind))
        return ordinary.partition?.(proof) ?? null;
      const context = stableKey({ locale: appLocale(), fixedNames: names, pins: activeCompetitionScope()?.renderNames });
      const cacheable = deeplyFrozen(snapshot) && deeplyFrozen(proof),
        retained = cacheable && cache.get(proof);
      if (retained && retained.context === context) return retained.stages;
      const archive = new Map(proof.applications.map((app) => [app.id, app]));
      // A certificate is a DAG, not a supplied array order. Existing technique readings receive its stable dependency order.
      const graph = proofRenderSource(snapshot, proof).graph;
      const orderedProof = { ...proof, applications: graph.order.map((id) => archive.get(id)!) };
      const ordinaryPartition = () => ordinary.partition?.(orderedProof) ?? null;
      const orderedOrdinary = { ...ordinary, partition: ordinaryPartition };
      const original = buildRenderPlan(snapshot, proof, rules, { policy: orderedOrdinary });
      let stages: Stages = original.blocks.map((block) => block.applications.map((app) => app.id));
      let changed = false;
      const parentOf = (app: Application, kind: string) =>
        app.premises.filter((ref) => archive.get(ref.app)!.outputs[ref.output].kind === kind).map((ref) => archive.get(ref.app)!);
      const members = (ids: readonly string[]) => ids.map((id) => archive.get(id)!);
      const stageOf = (app: Application) => stages.find((stage) => stage.includes(app.id))!;
      const tryJoin = (targets: readonly Application[]) => {
        const selected = new Set(targets.flatMap((app) => stageOf(app)));
        const owners = stages.filter((stage) => stage.some((id) => selected.has(id)));
        if (owners.length < 2) return false;
        const group = proof.applications.filter((app) => selected.has(app.id));
        if (group.reduce((sum, app) => sum + app.introduces.length, 0) > 1) return false;
        const proposed = stages.flatMap((stage) =>
          stage === owners[0] ? [group.map((app) => app.id)] : owners.includes(stage) ? [] : [stage],
        );
        try {
          // The kernel checks complete whole-application ownership and the quotient DAG, including naming dependencies.
          const plan = buildRenderPlan(snapshot, proof, rules, { policy: { ...ordinary, partition: () => proposed } });
          const rendered = renderProof(snapshot, proof, plan, createMeasureTemplate(snapshot, proof), names);
          const joined = plan.blocks.find((block) => block.applications.some((app) => selected.has(app.id)))!;
          const printed = rendered.steps.find((step) => step.id === joined.id)!;
          if (printed.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0) > 9) return false;
          // Long teacher-authored or pinned names keep the ordinary paragraphs; no compact label is invented.
          const used = group.flatMap((app) => [
            ...app.introduces,
            ...[...app.outputs, ...app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output])].flatMap((claim) =>
              claimPoints(snapshot, claim),
            ),
          ]);
          if (used.some((point) => approximateWidth(escapeName(rendered.names[point])) > 6)) return false;
          if (inspectPrintedProof(proof, { solution: { steps: [...rendered.steps] }, rendered }, snapshot).gaps.length) return false;
          stages = plan.blocks.map((block) => block.applications.map((app) => app.id));
          changed = true;
          return true;
        } catch {
          // A note, introduction or cross-stage dependency that does not fit keeps its original explanation.
          return false;
        }
      };
      const area =
        root.binding.kind === 'volume.base-height'
          ? parentOf(root, 'triangle-area-sq')[0]
          : root.binding.kind === 'area.base-altitude' || root.binding.kind === 'area.right-triangle'
            ? root
            : undefined;
      if (!area) {
        if (cacheable) cache.set(proof, { context, stages });
        return stages;
      }
      // A midpoint is explained with the isosceles altitude that consumes its exact division, not as an isolated opening fact.
      for (const altitude of proof.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude')) {
        const midpoint = parentOf(altitude, 'division').find((app) => app.binding.kind === 'construction.midpoint');
        if (midpoint && members(stageOf(midpoint)).every((app) => supporting(app) || app === midpoint))
          tryJoin([midpoint, altitude, ...(area.premises.some((ref) => ref.app === altitude.id) ? [area] : [])]);
      }
      // A transferred or computed height and its immediate area formula are one connected calculation when both fit in full.
      if (area.binding.kind === 'area.base-altitude') {
        const binding = area.binding;
        const heightRef = area.premises.find((ref) => {
          const claim = archive.get(ref.app)!.outputs[ref.output];
          return claim.kind === 'length-sq' && claim.segment.includes(binding.vertex) && claim.segment.includes(binding.foot);
        });
        const height = heightRef && archive.get(heightRef.app)!;
        if (height?.binding.kind === 'section.scale-length') {
          // A scaled altitude can first measure its source segment; keep the connected calculation only if it fits in full.
          const measured = parentOf(height, 'length-sq')[0];
          const computed = measured && ['metric.pythagoras', 'metric.pythagoras-leg'].includes(measured.binding.kind);
          if (!computed || !tryJoin([measured, height, area])) tryJoin([height, area]);
        } else if (height?.binding.kind === 'metric.isosceles-altitude') tryJoin([height, area]);
        else if (height?.binding.kind === 'metric.pythagoras') {
          const metric = height.binding;
          const three = parentOf(area, 'orthogonal-directions').find((app) => app.binding.kind === 'perpendicular.three');
          if (
            three?.binding.kind === 'perpendicular.three' &&
            three.binding.point === binding.vertex &&
            three.binding.foot === binding.foot &&
            metric.at === three.binding.projection &&
            [metric.a, metric.b].every((point) => point === binding.vertex || point === binding.foot) &&
            stageOf(height).includes(three.id)
          )
            tryJoin([height, area]);
        }
      }
      // A checked right inscribed angle and the Pythagorean calculation that
      // consumes it form one planar triangle; the complete compact form keeps its root.
      for (const metric of proof.applications.filter((app) => app.binding.kind === 'metric.pythagoras')) {
        const angle = parentOf(metric, 'orthogonal-directions').find((app) => app.binding.kind === 'regular.inscribed-right-angle');
        if (angle) tryJoin([angle, metric]);
      }
      // A computed base and the area that consumes it form one checked calculation when every row and reason fits.
      if (area.binding.kind === 'area.base-altitude') {
        const binding = area.binding,
          base = binding.triangle.filter((point) => point !== binding.vertex);
        const measured = area.premises.find((ref) => {
          const claim = archive.get(ref.app)!.outputs[ref.output];
          return claim.kind === 'length-sq' && claim.segment.every((point) => base.includes(point));
        });
        const metric = measured && archive.get(measured.app)!;
        if (metric && ['metric.pythagoras', 'metric.pythagoras-leg'].includes(metric.binding.kind)) tryJoin([metric, area]);
      }
      // The given length and the normal direction name the same checked height used by a later right-triangle calculation.
      for (const direction of proof.applications) {
        if (direction.binding.kind !== 'pyramid.height-direction') continue;
        const d = direction.binding;
        if (!members(stageOf(direction)).every((app) => supporting(app) || app === direction)) continue;
        const stated = proof.applications.find(
          (app) =>
            app.binding.kind === 'pyramid.stated-height' &&
            app.binding.apex === d.apex &&
            app.binding.centre === d.centre &&
            app.binding.base === d.base,
        );
        if (!stated) continue;
        const consumer = proof.applications.find(
          (app) =>
            app.binding.kind === 'metric.pythagoras' &&
            app.premises.some((ref) => ref.app === stated.id && archive.get(ref.app)!.outputs[ref.output].kind === 'length-sq') &&
            graph.ancestry.get(app.id)!.has(direction.id),
        );
        if (consumer) tryJoin([direction, stated]);
      }
      for (const normal of proof.applications.filter((app) => app.binding.kind === 'perpendicular.plane-direction')) {
        if (!members(stageOf(normal)).every((app) => supporting(app) || app === normal)) continue;
        const metric = proof.applications.find(
          (app) => app.rule === 'metric.pythagoras' && app.premises.some((ref) => ref.app === normal.id),
        );
        if (metric && tryJoin([normal, metric])) continue;
        // The planar foot and the plane-normal direction are the two checked preparations of the same three-perpendiculars argument.
        for (const three of proof.applications) {
          if (three.binding.kind !== 'perpendicular.three' || normal.binding.kind !== 'perpendicular.plane-direction') continue;
          const b = three.binding;
          if (!normal.binding.normal.includes(b.projection) || !normal.binding.normal.includes(b.point)) continue;
          const foot = proof.applications.find(
            (app) => app.binding.kind === 'construction.foot-line' && app.binding.foot === b.foot && app.binding.point === b.projection,
          );
          if (foot) tryJoin([normal, foot]);
        }
        if (metric && area.binding.kind === 'area.base-altitude') {
          const binding = area.binding;
          const three = parentOf(area, 'orthogonal-directions').find((app) => app.binding.kind === 'perpendicular.three');
          if (
            three?.binding.kind !== 'perpendicular.three' ||
            three.binding.point !== binding.vertex ||
            three.binding.foot !== binding.foot
          )
            continue;
          const planar = three.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'projection.foot-line');
          // Both facts prepare the same checked altitude: its right-triangle length and its perpendicular to the base.
          if (planar && area.premises.some((ref) => ref.app === metric.id)) tryJoin([normal, planar]);
        }
      }
      if (root.binding.kind === 'volume.base-height') tryJoin([area, root]);
      const selected = changed ? stages : ordinaryPartition();
      if (cacheable) cache.set(proof, { context, stages: selected });
      return selected;
    },
  };
  ownedPolicies.set(policy, { snapshot, rules, names: stableKey(names) });
  return Object.freeze(policy);
}
