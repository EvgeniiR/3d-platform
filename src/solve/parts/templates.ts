import { renderSemanticProof } from '../claim/semanticPublication';
import { volumeComparisonWitnesses } from '../templates/focusedWitnesses';
import { witnessCues } from '../templates/witnesses';
/** Shared checked fragments pass through the common proof renderer exactly once. */
import { tr } from '../../i18n/messages';
import { displayName, escapeName, radToTex, rootSumValue, rootValue } from '../../math/format';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { abbreviatedName, relationChain } from '../helpers';
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import type { Cue, Solution } from '../types';
import { createSolidMathTemplate } from '../solids/templates';
import { createPartFragments, nativePartMetricBlock } from './fragments';
import { requestedPartValue } from './value';
import type { PartBody, PartQuestion } from './types';

function createPartBlockTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  const renderFragments = createPartFragments(snapshot, proof),
    native = createSolidMathTemplate(snapshot, proof);
  if (proof.applications.some((app) => app.rule === 'volume.bipyramid-sum')) return native;
  return (block, naming) => {
    if (nativePartMetricBlock(block.applications)) {
      const applications = block.applications.filter((app) => !['volume.pyramid-whole', 'volume.selected-tetrahedron'].includes(app.rule));
      const packaging = block.applications.filter((app) => ['volume.pyramid-whole', 'volume.selected-tetrahedron'].includes(app.rule));
      let visited = 0,
        completed = false;
      const finish = () => {
        if (!completed && block.grouped && visited === applications.length) {
          completed = true;
          packaging.forEach((app) => naming.forApplication(app.id));
        }
      };
      // Native fragments visit the real theorem applications; its zero-text selected-body
      // bridge is visited only after those fragments finish, before aggregate cue reads.
      const delegated = {
        get names() {
          finish();
          return naming.names;
        },
        point(id: string) {
          finish();
          return naming.point(id);
        },
        plane(id: string) {
          finish();
          return naming.plane(id);
        },
        planeRef(id: string) {
          finish();
          return naming.planeRef(id);
        },
        forApplication(id: string) {
          visited++;
          return naming.forApplication(id);
        },
      };
      const rendered = native({ ...block, applications }, delegated);
      finish();
      return rendered;
    }
    const fragments = renderFragments(block, naming),
      lines = fragments.flatMap((fragment) => fragment.lines),
      notes = [...new Set(fragments.flatMap((fragment) => fragment.notes))];
    const used = new Set(fragments.flatMap((fragment) => fragment.uses)),
      segments = new Map<string, LineRef>(),
      cues: Cue[] = [];
    for (const fragment of fragments) {
      if (fragment.planes.length) throw Error('Unexpected part plane carrier');
      for (const line of fragment.segments) segments.set(stableKey(canonicalLine(line)), line);
    }
    for (const line of segments.values()) {
      const a = naming.point(line[0]),
        b = naming.point(line[1]);
      used.add(a.id);
      used.add(b.id);
      cues.push({ kind: 'segment', from: a.position, to: b.position, label: displayName(a.name) + displayName(b.name), color: 'a' });
    }
    for (const id of used) {
      const point = naming.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    const focused = volumeComparisonWitnesses(block.applications, proof);
    const drawing = focused
      ? witnessCues(
          snapshot,
          {
            ...naming,
            point(id) {
              used.add(id);
              return naming.point(id);
            },
          },
          focused,
        )
      : cues;
    if (lines.reduce((n, line) => n + line.split('\\\\').length, 0) > 9 || notes.join(' ').length > 340)
      throw Error('Part block exceeds its physical envelope');
    return {
      title:
        fragments
          .map((fragment) => fragment.title)
          .filter(Boolean)
          .at(-1) ?? tr('Свойства заданной фигуры'),
      lines,
      note: notes.join(' '),
      cues: drawing,
      uses: [...used],
    };
  };
}
export function renderPartSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: PartQuestion,
  policy: RenderPolicy,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || proof.root.fact !== factKey(root) || !requestedPartValue(question, root))
    throw Error('Part root differs from its ordered request');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, createPartBlockTemplate(snapshot, proof));
  const volume = (body: PartBody) =>
    `V_{${abbreviatedName(body.displayOrder.map((id) => escapeName(rendered.names[id] ?? snapshot.points[id].name ?? id)))}}`;
  const value = requestedPartValue(question, root)!;
  if (question.kind === 'polyhedron-kind') {
    if (!('family' in value)) throw Error('Missing checked body class');
    const text = (id: string) => rendered.names[id] ?? snapshot.points[id].name ?? id;
    const name = question.body.displayOrder.map((id) => displayName(text(id))).join('');
    const label = polyhedronKindLabel({
      code:
        value.family === 'prism'
          ? 'right-prism'
          : value.family === 'regular-tetrahedron'
            ? 'regular-tetrahedron'
            : value.n === 3
              ? 'tetrahedron'
              : 'pyramid',
      vertices: question.body.vertices.length,
      faces: 0,
      n: value.n,
      base: [],
      top: [],
      apex: null,
    });
    const tex = (ids: readonly string[]) => ids.map((id) => escapeName(text(id))).join('');
    const arrow = (a: string, c: string) => `\\overrightarrow{${tex([a, c])}}`;
    const answerTex =
      root.kind === 'prism-body'
        ? `${relationChain(
            root.base.map((id, at) => arrow(id, root.top[at])),
            '=',
          )},\\ ${arrow(root.base[0], root.top[0])}\\perp(${tex(root.base)})`
        : root.kind === 'polyhedron-kind'
          ? relationChain(
              root.vertices.flatMap((id, at) => root.vertices.slice(at + 1).map((other) => tex([id, other]))),
              '=',
            )
          : tex(question.body.displayOrder);
    return {
      solution: {
        method: proof.context.method,
        question: tr('Вид многогранника'),
        steps: [...rendered.steps],
        answerTex,
        answerText: tr('Многогранник {{0}} — {{1}}', [name, label]),
        cues: [...rendered.steps.at(-1)!.cues],
        warnings: [],
      } satisfies Solution,
      plan,
      rendered,
    };
  }
  const solution: Solution = {
    method: proof.context.method,
    question:
      question.kind === 'solid-volume'
        ? tr('Объём')
        : question.kind === 'solid-surface-area'
          ? tr('Площадь поверхности')
          : tr('Отношение объёмов частей'),
    steps: [...rendered.steps],
    answerTex:
      question.kind === 'solid-volume' && 'squared' in value
        ? `${volume(question.body)}=${rootValue(value.squared).tex}`
        : question.kind === 'solid-surface-area' && 'terms' in value
          ? `S_{${abbreviatedName(question.body.displayOrder.map((id) => escapeName(rendered.names[id] ?? snapshot.points[id].name ?? id)))}}=${rootSumValue(value.terms).tex}`
          : question.kind === 'solid-volume-ratio' && 'ratio' in value
            ? `\\dfrac{${volume(question.numerator)}}{${volume(question.denominator)}}=${radToTex(value.ratio)}`
            : '',
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
