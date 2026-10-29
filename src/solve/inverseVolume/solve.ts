/** One original inverse question, one bounded algebra proof, and a fresh replay before presentation. */
import { tr } from '../../i18n/messages';
import { displayName, escapeName, lengthAnswer, radToTex, rootValue } from '../../math/format';
import { radEq, RAD_ZERO, type Rad } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { compete, ordinaryRenderPlan } from '../claim/competition';
import { factKey, immutable } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { claimPoints, resolvePoint } from '../claim/truth';
import { renderProof } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import { finalizePresentation } from '../claim/presentationFinalize';
import type { Claim, GoalProofPolicy, LineRef, ProofSnapshot, RenderPolicy, SearchLimits } from '../claim/types';
import { inverseVolumeDimensionStep } from '../inverseVolumeDimensions';
import type { Cue, Solution, SolveInput } from '../types';
import { INVERSE_VOLUME_RULES } from './rules';
import { INVERSE_VOLUME_AUTHORITY, inverseSource, prepareInverseSnapshot, recoveredInverseLength } from './source';

const INVERSE_VOLUME_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'inverse-volume-original-data-and-algebra-v1',
  partition(proof) {
    return [proof.applications.filter((app) => app.rule === 'inverse.volume-source').map((app) => app.id), [proof.root.app]];
  },
  split: (block) => [block.applications.map((app) => app.id)],
});
export function prepareInverseVolume(input: SolveInput) {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework' as const, reason: 'method' };
  const points = input.slots.segment;
  if (input.route || input.surfaceError || !input.scene || points?.length !== 2 || Object.keys(input.unresolved ?? {}).length)
    return { status: 'outside-framework' as const, reason: 'fields' };
  const segment = points.map((p) => p.id) as unknown as LineRef;
  if (segment[0] === segment[1] || vEq(points[0].position, points[1].position))
    return { status: 'outside-framework' as const, reason: 'geometry' };
  const prepared = prepareInverseSnapshot(input.scene, segment);
  if (!prepared) return { status: 'outside-framework' as const, reason: 'source-or-target' };
  if (
    points.some((p) => {
      const actual = resolvePoint(prepared.snapshot, p.id);
      return prepared.snapshot.points[p.id]?.name !== p.name || !actual || !vEq(p.position, actual);
    })
  )
    return { status: 'outside-framework' as const, reason: 'point-mismatch' };
  return immutable({
    status: 'ready' as const,
    ...prepared,
    context: proofContext({
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'volumes',
      method: 'synthetic',
      allowBeyondSyllabus: false,
    }),
  });
}
export function inverseVolumeGoalPolicy(snapshot: ProofSnapshot): GoalProofPolicy {
  const source = inverseSource(snapshot);
  return Object.freeze<GoalProofPolicy>({
    id: 'inverse-volume-canonical-length',
    accept(candidate, proof) {
      if (
        !source ||
        candidate.id !== snapshot.id ||
        proof.context.method !== 'synthetic' ||
        proof.context.allowBeyondSyllabus !== false ||
        !INVERSE_VOLUME_AUTHORITY.validate(candidate)
      )
        return false;
      const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
      return (
        proof.applications.find((app) => app.id === proof.root.app)?.rule === 'inverse.volume-length' &&
        !!root &&
        root.kind === 'length-sq' &&
        factKey({ ...root, value: RAD_ZERO }) === factKey({ kind: 'length-sq', segment: source.segment, value: RAD_ZERO })
      );
    },
  });
}
export function solveInverseVolume(input: SolveInput, limits?: Partial<SearchLimits>) {
  const task = prepareInverseVolume(input);
  if (task.status !== 'ready') return task;
  const goal = (claim: Claim) =>
    claim.kind === 'length-sq' &&
    factKey({ ...claim, value: RAD_ZERO }) === factKey({ kind: 'length-sq', segment: task.source.segment, value: RAD_ZERO });
  const finalize = (proof: Parameters<typeof renderProof>[1], plan: Parameters<typeof renderProof>[2], value: Rad) => {
    const recovered = recoveredInverseLength(task.source)!;
    const volumeSymbol = input.scale?.kind === 'symbol' ? 'V_0' : 'V';
    const semantic = renderSemanticProof(task.snapshot, proof, plan, (block, naming) => {
      const uses = new Set<string>();
      if (block.grouped)
        for (const app of block.applications) {
          const local = naming.forApplication(app.id);
          for (const claim of [
            ...app.outputs,
            ...app.premises.map((ref) => proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output]),
          ])
            for (const id of claimPoints(task.snapshot, claim)) local.point(id);
        }
      const point = (id: string) => {
        uses.add(id);
        return naming.point(id);
      };
      const tex = (id: string) => escapeName(point(id).name);
      const target = task.source.segment.map(tex).join('');
      const cues: Cue[] = task.source.native.map((id) => {
        const p = point(id);
        return { kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' };
      });
      cues.push({
        kind: 'segment',
        from: point(task.source.segment[0]).position,
        to: point(task.source.segment[1]).position,
        label: task.source.segment.map((id) => displayName(point(id).name)).join(''),
        color: 'result',
      });
      if (block.applications.some((app) => app.rule === 'inverse.volume-length')) {
        const printed = inverseVolumeDimensionStep(
          input.scene!.template!,
          { ...task.source.known, [task.source.unknown]: recovered },
          cues,
          input.scale,
          { lengthNames: { [task.source.unknown]: target } },
        );
        if (!printed) throw Error('Missing inverse formula presentation');
        const baseFormula =
          task.source.template === 'prism' || task.source.template === 'pyramid'
            ? [
                `B=\\dfrac{${input.scene!.template!.params.n ?? '4'}\\ell^2}{4\\tan(180^\\circ/${input.scene!.template!.params.n ?? '4'})}`,
                task.source.template === 'pyramid' ? `${volumeSymbol}=\\dfrac{Bh}{3}` : `${volumeSymbol}=Bh`,
              ]
            : ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(
                  task.source.template,
                )
              ? [
                  `B=${['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'].includes(task.source.template) ? '\\dfrac12\\cdot ' : ''}\\ell\\cdot b\\cdot\\sin\\theta`,
                  ['parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(task.source.template)
                    ? `${volumeSymbol}=\\dfrac{Bh}{3}`
                    : `${volumeSymbol}=Bh`,
                ]
              : [];
        const lines = [...baseFormula, ...printed.lines];
        let note = printed.note!;
        if (task.source.template === 'pyramid' && task.source.heightFoot)
          note += ' ' + tr('Высота правильной пирамиды проходит через центр основания.');
        if (lines.reduce((n, row) => n + row.split('\\\\').length, 0) > 9 || note.length > 340)
          throw Error('Inverse formula exceeds its presentation envelope');
        return { title: printed.title, lines, note, cues, uses: [...uses] };
      }
      const sourceLines = [
        `${volumeSymbol}=${radToTex(task.source.volume)}`,
        ...Object.entries(task.source.known).map(([key, value]) => {
          const claim = task.snapshot.sources[key].claim;
          const name = claim.kind === 'length-sq' ? claim.segment.map(tex).join('') : '';
          return `${key === 'a' ? '\\ell' : key === 'k' ? 't' : key}=${name ? name + '=' : ''}${radToTex(value)}`;
        }),
      ];
      let note = tr('Указанные свойства заданы условием.');
      if (task.source.heightFoot) {
        const record = task.snapshot.points[task.source.heightFoot];
        const d = record.definition;
        if (d.kind === 'face-center')
          note += ' ' + tr('{{0}} — центр основания по условию.', [displayName(point(task.source.heightFoot).name)]);
        if (d.kind === 'division' || d.kind === 'midpoint')
          sourceLines.push(`${tex(d.a)}${tex(task.source.heightFoot)}=${tex(task.source.heightFoot)}${tex(d.b)}`);
        if (task.source.template === 'pyramid' && (d.kind === 'division' || d.kind === 'midpoint'))
          note += ' ' + tr('Середина диагонали между противоположными вершинами — центр правильного многоугольника.');
      }
      if (Object.hasOwn(task.snapshot.sources, 'angle')) sourceLines.push(`\\theta=${input.scene!.template!.params.angle ?? '60'}^\\circ`);
      return { title: tr('По условию'), lines: sourceLines, note, cues, uses: [...uses] };
    });
    const rendered = semantic.rendered;
    const target = task.source.segment.map((id) => escapeName(rendered.names[id] ?? task.snapshot.points[id].name!)).join('');
    const solution: Solution = {
      method: 'synthetic',
      question: tr('Длина отрезка'),
      steps: [...rendered.steps],
      answerTex: `${target}=${lengthAnswer(rootValue(value))}`,
      cues: [...rendered.steps.at(-1)!.cues],
      warnings: [],
    };
    return finalizePresentation({ solution, rendered, plan: semantic.plan }, proof, task.snapshot);
  };
  const outcome = compete({
    plans: [
      {
        id: 'inverse-volume-canonical-length',
        requiredChapters: ['volumes'],
        snapshot: task.snapshot,
        rules: INVERSE_VOLUME_RULES,
        goal,
        goalPolicy: inverseVolumeGoalPolicy(task.snapshot),
      },
    ],
    teaching: { domain: 'inverse-volume' },
    registry: INVERSE_VOLUME_RULES,
    authority: INVERSE_VOLUME_AUTHORITY,
    context: task.context,
    renderPolicy: INVERSE_VOLUME_RENDER_POLICY,
    limits,
    readValue: (_plan, claim) => (claim.kind === 'length-sq' && goal(claim) ? claim.value : null),
    equalValues: radEq,
    finalize: (_plan, proof, renderPlan) => {
      const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
      if (root.kind !== 'length-sq') throw Error('Wrong inverse length target');
      return finalize(proof, ordinaryRenderPlan(renderPlan), root.value);
    },
  });
  if (outcome.status !== 'proved') return outcome;
  return { ...outcome, ...(outcome.finalized as ReturnType<typeof finalize>), status: 'proved' as const };
}
