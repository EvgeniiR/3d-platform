import { tr } from '../i18n/messages';
import { displayName, escapeName, plainName } from '../math/format';
import type { SchoolProof } from './schoolProof';
import type { SolutionStep } from './types';

/**
 * The finishing pipeline of a school argument: the steps a proof built, in the order and wording the class
 * reads them. One pipeline serves both the output (`finishSchoolSteps`) and the cost of a candidate
 * (`printedShape`), so a route is never judged by steps that would not be printed.
 */

/*
 * A finished solution states each homogeneous dimension computation once.
 *
 * Seeded lengths enter the proof lazily, each where the reasoning first needs it, so the
 * base sides, the lateral edges and the height of one pyramid arrive at four different
 * points of the same argument. Steps that share a group code and computation are the same measurement of
 * the same figure for different segments. Safe groups collapse into the first step,
 * with prerequisite identities preserved for the final topological ordering, its id, and — once it holds more than one segment —
 * takes the plural title.
 */
export function compactSchoolSteps(steps: SolutionStep[]): SolutionStep[] {
  const order: SolutionStep[][] = [],
    groups = new Map<string, SolutionStep[][]>();
  const byId = new Map(steps.map((step) => [step.id, step]));
  const reaches = (from: string, target: Set<string>, seen = new Set<string>()): boolean => {
    if (target.has(from)) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (byId.get(from)?.dependsOn ?? []).some((id) => reaches(id, target, seen));
  };
  const contractionIsAcyclic = (candidate: SolutionStep[], added: SolutionStep): boolean => {
    const representative = new Map(steps.map((step) => [step.id, step.id]));
    for (const group of order) for (const step of group) representative.set(step.id, group[0].id);
    representative.set(added.id, candidate[0].id);
    const graph = new Map<string, Set<string>>();
    for (const step of steps) {
      const id = representative.get(step.id)!;
      const edges = graph.get(id) ?? new Set<string>();
      for (const dependency of step.dependsOn ?? []) {
        const target = representative.get(dependency) ?? dependency;
        if (target !== id) edges.add(target);
      }
      graph.set(id, edges);
    }
    const active = new Set<string>(),
      done = new Set<string>();
    const visit = (id: string): boolean => {
      if (active.has(id)) return false;
      if (done.has(id)) return true;
      active.add(id);
      for (const target of graph.get(id) ?? []) if (!visit(target)) return false;
      active.delete(id);
      done.add(id);
      return true;
    };
    return [...graph.keys()].every(visit);
  };
  for (const step of steps) {
    const key = step.group && `${step.group.code}|${step.group.computation ?? step.lines.at(-1)?.split('=').at(-1)}`;
    const candidates = key ? (groups.get(key) ?? []) : [];
    // Contracting a dependency path into one step would make its premises circular.
    const group = candidates.find(
      (candidate) =>
        !candidate.some((member) => reaches(step.id, new Set([member.id])) || reaches(member.id, new Set([step.id]))) &&
        contractionIsAcyclic(candidate, step),
    );
    if (group) {
      group.push(step);
      continue;
    }
    const created = [step];
    order.push(created);
    if (key) groups.set(key, [...candidates, created]);
  }
  const remapped = new Map(order.flatMap((group) => group.map((step) => [step.id, group[0].id] as const)));
  return order.map((group) => {
    const merged = group.length === 1 ? group[0] : mergeDimensionSteps(group);
    const dependsOn = [...new Set(group.flatMap((step) => step.dependsOn ?? []).map((id) => remapped.get(id) ?? id))].filter(
      (id) => id !== merged.id,
    );
    return { ...merged, ...(dependsOn.length ? { dependsOn } : {}) };
  });
}
/*
 * The same claim is not made twice.
 *
 * Two independent branches of one argument can both derive the base area — the volume
 * method computes a volume for each of its two bases — and each derivation builds its own
 * step, so identity by step id does not catch it. A step whose title, formulas and
 * explanation repeat an earlier one adds nothing to read.
 */
function dropRepeatedSteps(steps: SolutionStep[]): SolutionStep[] {
  const seen = new Map<string, string>(),
    answered = new Map<string, string>(),
    aliases = new Map<string, string>();
  const kept = steps.filter((step) => {
    const said = [step.title, ...step.lines, step.note ?? ''].join('\n');
    const result = `${step.title}\n${step.lines.at(-1) ?? ''}`;
    const existing = seen.get(said) ?? answered.get(result);
    if (existing) {
      aliases.set(step.id, existing);
      return false;
    }
    seen.set(said, step.id);
    answered.set(result, step.id);
    return true;
  });
  return kept.map((step) => {
    const dependsOn = [...new Set((step.dependsOn ?? []).map((id) => aliases.get(id) ?? id))].filter((id) => id !== step.id);
    return { ...step, ...(step.dependsOn ? { dependsOn } : {}) };
  });
}
/*
 * A step whose every formula is already written is read twice for nothing.
 *
 * «Длина CM на отрезке CC₁» followed the Pythagorean step that had just written
 * `CM=½CC₁=2` on its first line, and a fraction of a perpendicular repeated the length the
 * triangle had used. Unlike `dropRepeatedSteps` the step may say something else in its title
 * and note: with nothing new in its formulas, what it adds is a name for what was written.
 * The step that states the result of the whole argument and the step that defines a point
 * stay, and whoever depended on the dropped step depends on the step that first wrote it.
 */
function dropRestatedSteps(steps: SolutionStep[]): SolutionStep[] {
  const written = new Map<string, string>(),
    aliases = new Map<string, string>();
  const kept = steps.filter((step, index) => {
    const first = step.lines.map((line) => written.get(line));
    if (index < steps.length - 1 && !step.defines && step.lines.length > 0 && first.every((id) => id !== undefined)) {
      aliases.set(step.id, first[0]!);
      return false;
    }
    for (const line of step.lines) if (!written.has(line)) written.set(line, step.id);
    return true;
  });
  return kept.map((step) => {
    const dependsOn = [...new Set((step.dependsOn ?? []).map((id) => aliases.get(id) ?? id))].filter((id) => id !== step.id);
    return { ...step, ...(step.dependsOn ? { dependsOn } : {}) };
  });
}
/*
 * A point is defined before the class first reads its name.
 *
 * Premises enter a school proof lazily: the step that says where a point lies is written
 * when the point is built and then pulled into the solution by the first length or
 * membership that happens to need it. That is not where the class first meets the name.
 * In the hexagonal section of a cube the opposite vertices were named three times over —
 * «KO = OP», «NO = OP₁», «(MNK) ∩ 𝒫 = NMPP₁P₂K» — and only after the polygon was closed
 * did the solution say that P is the midpoint of AA₁.
 *
 * The rule is over the finished list rather than at any one construction: every step
 * declares the point it builds (`SolutionStep.defines`) and every step draws the points it
 * is about, so the order follows from the steps themselves. Emitting a step means emitting
 * the definitions of the points it names first, recursively; `seen` guards the walk, since
 * a definition names the ends of the segment it divides and those are defined before it.
 */
/**
 * The auxiliary points are numbered by the ones the class actually sees.
 *
 * A name is reserved when a point is built, and a construction the proof tries and then
 * abandons keeps its reservation: a solution that introduces a single auxiliary point
 * called it `H₃`, and one showing `M`, `M₂` and `M₃` never showed an `M₁`. In the walkthrough
 * the step counter is the class's only navigation, and a gap in the numbering reads
 * as a step somebody skipped.
 *
 * The finished steps are renumbered rather than the allocator being asked to guess which
 * branch will survive. Only an indexed name is ever searched for — `M₂`, `M_{2}` — so a
 * bare letter of the figure and a TeX command that happens to contain one are never
 * touched; a bare survivor keeps its name, the indexed ones close up behind it in the
 * order they were allocated, and an index the scene itself uses is skipped.
 */
function closeNameGaps(steps: SolutionStep[], allocated: readonly string[], scene: ReadonlySet<string>): SolutionStep[] {
  const written = (step: SolutionStep): string =>
    [
      step.title,
      ...step.lines,
      step.note ?? '',
      step.defines ?? '',
      ...step.cues.map((cue) => ('label' in cue && cue.label ? cue.label : '')),
    ].join('\u0001');
  const text = steps.map(written).join('\u0001');
  // A whole name, not a prefix of one: `H` is a substring of every `H₃` on the page, and
  // reading it as an occurrence would keep a name alive that no step ever writes.
  const whole = (token: string, after: string) => new RegExp(`${token.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}(?![${after}])`);
  const shown = (name: string) => whole(displayName(name), '\u2080-\u2089').test(text) || whole(escapeName(name), '_0-9').test(text);
  const base = (name: string) => name.replace(/\d+$/, '');
  const index = (name: string) => Number(/\d+$/.exec(name)?.[0] ?? '0');
  const groups = new Map<string, string[]>();
  for (const name of allocated) {
    if (!shown(name)) continue;
    const list = groups.get(base(name)) ?? [];
    if (!list.includes(name)) list.push(name);
    groups.set(base(name), list);
  }
  const renames: [string, string][] = [];
  for (const [letter, names] of groups) {
    // A bare name stays put — renaming it would mean searching for a lone letter, which is
    // also the first letter of half the TeX commands a formula is made of.
    const ordered = [...names].sort((one, other) => index(one) - index(other));
    let next = 0;
    for (const name of ordered) {
      let candidate = next === 0 ? letter : `${letter}${next}`;
      while (scene.has(candidate)) {
        next += 1;
        candidate = `${letter}${next}`;
      }
      next += 1;
      if (candidate !== name && index(name) > 0) renames.push([name, candidate]);
    }
  }
  if (renames.length === 0) return steps;
  // Longest first, then through placeholders: `M₂` must not be found again as the `M` of
  // a name that has just become `M₂`.
  const pairs = renames
    .flatMap(([from, to], at) => [
      [displayName(from), `\u0000${at}d\u0000`, displayName(to)] as const,
      [escapeName(from), `\u0000${at}t\u0000`, escapeName(to)] as const,
    ])
    .sort((one, other) => other[0].length - one[0].length);
  const rewrite = (value: string): string => {
    let out = value;
    for (const [from, hole] of pairs) out = out.split(from).join(hole);
    for (const [, hole, to] of pairs) out = out.split(hole).join(to);
    return out;
  };
  return steps.map((step) => ({
    ...step,
    title: rewrite(step.title),
    lines: step.lines.map(rewrite),
    ...(step.note === undefined ? {} : { note: rewrite(step.note) }),
    ...(step.defines === undefined ? {} : { defines: rewrite(step.defines) }),
    cues: step.cues.map((cue) => ('label' in cue && cue.label !== undefined ? { ...cue, label: rewrite(cue.label) } : cue)),
  }));
}

function defineBeforeUse(steps: SolutionStep[]): SolutionStep[] {
  const definition = new Map<string, number>();
  steps.forEach((step, index) => {
    if (step.defines !== undefined && !definition.has(step.defines)) definition.set(step.defines, index);
  });
  const byId = new Map(steps.map((step, index) => [step.id, index]));
  const ordered: SolutionStep[] = [],
    placed = new Set<number>();
  const emit = (index: number, seen: Set<number>): void => {
    if (placed.has(index) || seen.has(index)) return;
    seen.add(index);
    for (const id of steps[index].dependsOn ?? []) {
      const at = byId.get(id);
      if (at !== undefined) emit(at, seen);
    }
    for (const cue of steps[index].cues) {
      if (cue.kind !== 'point' || cue.label === undefined || cue.label === steps[index].defines) continue;
      const at = definition.get(cue.label);
      if (at !== undefined && at !== index) emit(at, seen);
    }
    if (placed.has(index)) return;
    placed.add(index);
    ordered.push(steps[index]);
  };
  steps.forEach((_, index) => emit(index, new Set()));
  return ordered;
}
/*
 * No two steps of one solution carry the same title.
 *
 * In the walkthrough the counter is the class's only navigation, and «шаг 10 из 14»
 * under a title that already stood at step 7 says nothing about where the argument is. Most
 * steps name the object they are about; a step that repeats a title is about a second
 * triangle, perpendicular or section, and what tells the two apart is the object each one
 * produces — the result its own drawing cue highlights beside it.
 */
function distinguishRepeatedTitles(steps: SolutionStep[]): SolutionStep[] {
  const seen = new Map<string, number>();
  for (const step of steps) seen.set(step.title, (seen.get(step.title) ?? 0) + 1);
  // The labels a step's own drawing names, the result's first; a sibling of the same title takes the first it has not taken.
  const labels = (step: SolutionStep): string[] => [
    ...new Set(
      step.cues
        .flatMap((cue) => ('label' in cue && cue.label ? [{ color: cue.color, label: cue.label }] : []))
        .sort((one, other) => Number(other.color === 'result') - Number(one.color === 'result'))
        .map((cue) => cue.label),
    ),
  ];
  const taken = new Map<string, Set<string>>();
  return steps.map((step) => {
    if ((seen.get(step.title) ?? 0) < 2) return step;
    const used = taken.get(step.title) ?? new Set<string>();
    taken.set(step.title, used);
    const label = labels(step).find((candidate) => !used.has(candidate));
    if (!label) return step;
    used.add(label);
    return { ...step, title: `${step.title} — ${label}` };
  });
}
/** One step out of several statements of the same dimension, in the order they were made. */
function mergeDimensionSteps(group: SolutionStep[]): SolutionStep {
  // The altitudes were measured in congruent triangles with the same sides; the one derivation shown stands for all of them.
  // The diagonals of one class are equal for the same reason: the regular polygon turns into itself about its centre.
  const note =
    group[0].group!.code === 'isosceles-altitude' && group[0].note
      ? `${group[0].note} ${tr('Остальные треугольники имеют те же стороны, поэтому вычисления и результат те же.')}`
      : group.length > 1 && group[0].group!.code.startsWith('base-diagonal') && group[0].note
        ? `${group[0].note} ${tr('Остальные диагонали того же вида равны ей: правильный многоугольник переходит в себя при повороте вокруг центра.')}`
        : group[0].note;
  const merged = {
    ...group[0],
    title: group[0].group!.plural,
    cues: group.flatMap((s) => s.cues),
    ...(note === undefined ? {} : { note }),
  };
  // Equal lengths are written out as one chain — AB=BC=CD=DA=a — four names to a line.
  const stated = group.map((s) => {
    const line = s.lines.at(-1)!,
      at = line.indexOf('=');
    return { name: line.slice(0, at), value: line.slice(at + 1) };
  });
  const values: string[] = [],
    named = new Map<string, string[]>();
  for (const { name, value } of stated) {
    if (!named.has(value)) {
      values.push(value);
      named.set(value, []);
    }
    if (!named.get(value)!.includes(name)) named.get(value)!.push(name);
  }
  const chains = (value: string): string[] => {
    const names = named.get(value)!;
    return Array.from({ length: Math.ceil(names.length / 4) }, (_, index) => `${names.slice(index * 4, index * 4 + 4).join('=')}=${value}`);
  };
  // A one-line statement carries nothing but the length, so unequal lengths still chain.
  if (group.every((s) => s.lines.length === 1)) return { ...merged, lines: values.flatMap(chains) };
  // With a derivation above it, the chain holds only while the derivation is the one shown.
  if (values.length === 1) return { ...merged, lines: [...group[0].lines.slice(0, -1), ...chains(values[0])] };
  return { ...merged, lines: [...new Set(group.flatMap((s) => s.lines))] };
}

/**
 * The steps that only restate the statement are not printed.
 *
 * `SchoolProof` keeps them in the graph so that every premise stays derived or given
 * (D-091), and a step that relies on such a fact says it itself. A step that depended on
 * an omitted one takes over that step's own prerequisites, so the order the finished list
 * is sorted by still follows the mathematics.
 */
function omitStatedSteps(steps: SolutionStep[], stated: ReadonlySet<string> | undefined): SolutionStep[] {
  if (!stated || !steps.some((step) => stated.has(step.id))) return steps;
  const byId = new Map(steps.map((step) => [step.id, step]));
  const resolve = (id: string, seen = new Set<string>()): string[] => {
    if (!stated.has(id)) return [id];
    if (seen.has(id)) return [];
    seen.add(id);
    return (byId.get(id)?.dependsOn ?? []).flatMap((dependency) => resolve(dependency, seen));
  };
  return steps
    .filter((step) => !stated.has(step.id))
    .map((step) => {
      if (!step.dependsOn) return step;
      const dependsOn = [...new Set(step.dependsOn.flatMap((id) => resolve(id)))];
      const { dependsOn: _, ...rest } = step;
      void _;
      return dependsOn.length ? { ...rest, dependsOn } : rest;
    });
}

/*
 * A share is said once.
 *
 * A step that needs `CP₁ = ⅓·BC` says it in its own lines when the sentence fits (`SchoolProof.foldShares`), which is
 * right for the first step to need it and a repeat for the next: three right triangles on the same segment each
 * restated the same line. In the finished order a step drops the share an earlier step has already stated, whether it
 * stated it in its own lines or as a step of its own, and the internal `folded` field goes.
 */
function sayEachShareOnce(steps: SolutionStep[]): SolutionStep[] {
  const stated = new Set<string>();
  return steps.map((step) => {
    stated.add(step.id);
    const { folded, ...rest } = step;
    if (!folded) return rest;
    let lines = rest.lines,
      note = rest.note;
    for (const fold of folded) {
      if (stated.has(fold.id)) {
        const at = lines.indexOf(fold.line);
        if (at >= 0) lines = [...lines.slice(0, at), ...lines.slice(at + 1)];
        if (fold.sentence && note?.includes(fold.sentence)) note = note.replace(`${fold.sentence} `, '').replace(fold.sentence, '');
      }
      stated.add(fold.id);
    }
    return { ...rest, lines, ...(note === undefined ? {} : { note }) };
  });
}

/*
 * The steps of a section solution that only say again what the statement or the definition of the figure gives:
 * «all edges of the cube equal the given edge», «the sides of the regular base are equal», «the bases of a prism are equal».
 * The step that measures with such a length writes the number itself, so the restatement is not a step of its own.
 */
const GIVEN_GROUPS = new Set(['edge', 'base-side']);
function restatedGivens(steps: readonly SolutionStep[]): string[] {
  const bases = tr('Равные основания призмы');
  return steps
    .filter(
      (step) =>
        (step.group !== undefined && GIVEN_GROUPS.has(step.group.code) && (step.dependsOn ?? []).length === 0) || step.title === bases,
    )
    .map((step) => step.id);
}

/** What a candidate costs once printed: its step count and the points it constructs (`routes.ts`). */
export function printedShape(
  proof: SchoolProof,
  steps: SolutionStep[],
  options: { foldGivens?: boolean } = {},
): { steps: number; constructed: number } {
  const stated = options.foldGivens ? new Set([...proof.statedIds, ...restatedGivens(steps)]) : proof.statedIds;
  const printed = dropRestatedSteps(dropRepeatedSteps(compactSchoolSteps(omitStatedSteps(steps, stated))));
  return { steps: printed.length, constructed: printed.filter((step) => step.defines !== undefined).length };
}

/**
 * A point is defined by one step. Two arguments that reach the same point (the midpoint of a base edge is the foot of the
 * altitude of both lateral faces on it) each build it; the class meets its letter once, where it first stands, and every
 * later step uses it.
 */
function definePointOnce(steps: SolutionStep[]): SolutionStep[] {
  const defined = new Set<string>();
  return steps.map((step) => {
    if (step.defines === undefined) return step;
    if (!defined.has(step.defines)) {
      defined.add(step.defines);
      return step;
    }
    const { defines: _again, ...rest } = step;
    return rest;
  });
}

/**
 * The steps of a school argument as the class reads them: the statement's restatements dropped,
 * repeats merged, every point defined before its use, titles told apart, auxiliary letters
 * numbered without gaps. `reserved` are letters another part of the solution already uses (the
 * trace method's construction before a measurement): the renumbering skips them.
 */
export function finishSchoolSteps(
  proof: SchoolProof | null,
  steps: SolutionStep[],
  reserved: ReadonlySet<string> = new Set(),
  options: { foldGivens?: boolean } = {},
): SolutionStep[] {
  const stated = options.foldGivens ? new Set([...(proof?.statedIds ?? []), ...restatedGivens(steps)]) : proof?.statedIds;
  const ordered = distinguishRepeatedTitles(
    sayEachShareOnce(
      definePointOnce(defineBeforeUse(dropRestatedSteps(dropRepeatedSteps(compactSchoolSteps(omitStatedSteps(steps, stated)))))),
    ),
  );
  return proof ? closeNameGaps(ordered, proof.allocatedNames, new Set([...proof.sceneNames, ...reserved])) : ordered;
}

/*
 * A letter is introduced before the class reads it.
 *
 * A point the construction adds is written into a formula only after a step has said where it comes from:
 * its step `defines` it, a line meets two lines in it (`KX\\cap AD=P_{1}`), or it is the free end of a trace
 * the step names (`\\alpha\\cap(F)=KX`) and a line of the step puts it on a line (`X\\in DD_{1}`, `D_{1}\\in DX`).
 * The points of the statement and the figure need none. A derivation that prints a letter nothing introduced
 * (the auxiliary point of a trace the route's own step had replaced) is rejected by the tiers that search
 * (`sectionVertexRatios.ts`), and the same rule is a test over every solution.
 */

/** `S_{MP_{1}K}` is the name of an area, not of a point: it is cut out before the letters are read. */
function withoutAreas(line: string): string {
  let out = line;
  for (let at = out.search(/S_\{/); at >= 0; at = out.search(/S_\{/)) {
    let depth = 0,
      end = at + 2;
    for (; end < out.length; end += 1) {
      if (out[end] === '{') depth += 1;
      else if (out[end] === '}' && (depth -= 1) === 0) break;
    }
    out = out.slice(0, at) + ' ' + out.slice(end + 1);
  }
  return out;
}

/** The names of the points a formula writes, `P_{1}` as `P1` and a prime kept: `C'`. */
export function pointNamesIn(line: string): string[] {
  const bare = withoutAreas(line).replace(/\\[a-zA-Z]+/g, ' ');
  return [...bare.matchAll(/(?<![a-z])([A-Z])(?:_\{(\d+)\})?('?)/g)].map((match) => `${match[1]}${match[2] ?? ''}${match[3]}`);
}

/** The letters a step introduces. */
function introducedBy(step: SolutionStep): Set<string> {
  const found = new Set<string>();
  if (step.defines !== undefined) found.add(plainName(step.defines));
  for (const line of step.lines) {
    const parts = line.split('=');
    if (parts.length >= 2 && parts.some((part) => part.includes('\\cap'))) {
      for (const part of parts) {
        const names = pointNamesIn(part);
        if (!part.includes('\\cap') && names.length === 1) found.add(names[0]);
      }
    }
    const trace = /^\\alpha\\cap\([^=]*\)=([^\\]*)/.exec(line);
    if (trace) {
      for (const letter of pointNamesIn(trace[1])) {
        const tex = letter.replace(/^([A-Z])(\d+)(.*)$/, '$1_{$2}$3').replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
        const placed = new RegExp(`(?<![A-Za-z])${tex}\\\\in|\\\\in [^,\\\\]*${tex}(?![_{0-9'])`);
        if (step.lines.some((other) => other !== line && placed.test(other))) found.add(letter);
      }
    }
  }
  return found;
}

/** The letters the steps write before any step has introduced them, in the order they first appear. */
export function lettersBeforeIntroduction(
  steps: readonly SolutionStep[],
  scene: ReadonlySet<string>,
  introduced: ReadonlySet<string> = new Set(),
): string[] {
  const known = new Set([...scene, ...introduced]);
  const early: string[] = [];
  for (const step of steps) {
    for (const letter of introducedBy(step)) known.add(letter);
    for (const line of step.lines) {
      for (const letter of pointNamesIn(line)) {
        if (!known.has(letter) && !early.includes(letter)) early.push(letter);
      }
    }
  }
  return early;
}
