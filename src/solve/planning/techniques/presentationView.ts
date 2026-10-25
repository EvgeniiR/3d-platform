/**
 * What a technique presentation sees of a proof and the tools it writes stages with. A presentation owns the stages of one
 * argument: it names, in teacher order, the application each step is about; the ancestors that application needs and no earlier
 * step claimed (a side fact, a construction, a length) fold into that step, so a fact is stated where it is first used and never
 * as a step of its own. Recognition is structural: roles are found in rule bindings and premises, never in a plan id or a figure.
 */
import { teachingGroups } from '../../claim/teachingGroups';
import type { AppId, Application, ReplayedProof, RuleBinding } from '../../claim/types';

/** What the family that renders the proof knows about its own steps. */
export interface PresentationEnv {
  /** Printed rows of a step holding exactly these applications; absent where a family has no such measure (such a presentation then declines). */
  readonly rows?: (applications: readonly Application[]) => number;
  /** Printed length of the note of a step holding exactly these applications, when the family can measure it (else the shared estimate stands in). */
  readonly note?: (applications: readonly Application[]) => number;
}

type BindingOf<K extends RuleBinding['kind']> = Extract<RuleBinding, { kind: K }>;
/** An application with its binding narrowed to the kind that was asked for. */
interface Bound<K extends RuleBinding['kind']> {
  readonly app: Application;
  readonly binding: BindingOf<K>;
}

export interface PresentationView {
  readonly proof: ReplayedProof;
  /** The application that concludes the proof. */
  readonly root: Application;
  readonly rows: PresentationEnv['rows'];
  readonly note: PresentationEnv['note'];
  readonly archive: ReadonlyMap<AppId, Application>;
  /** Applications of these binding kinds, in proof order. */
  apps(...kinds: readonly RuleBinding['kind'][]): Application[];
  /** Applications of one binding kind with the binding narrowed, in proof order. */
  bound<K extends RuleBinding['kind']>(kind: K): Bound<K>[];
  /** The applications that produced the premises of `app`, in premise order. */
  parents(app: Application): Application[];
  /** The premise applications whose used output is of this claim kind (or satisfies the test), in premise order. */
  parentsOf(app: Application, claim: string | ((kind: string) => boolean)): Application[];
  /** How many points the applications introduce together. */
  introductions(ids: readonly AppId[]): number;
  /**
   * Claims the target applications with all their unclaimed ancestors, one step per target group in the order given (a call
   * claims afresh). Side facts
   * fold into the first step that uses them; empty steps are dropped; whatever no step claimed closes the proof as the last step.
   */
  stages(...targets: readonly (readonly Application[])[]): string[][];
  /**
   * Joins adjacent steps while `accept` allows it. `accept` sees the joined step in proof order and the step it would extend.
   * A step that is not joined keeps its own order.
   */
  join(steps: readonly (readonly AppId[])[], accept: (joined: readonly AppId[], last: readonly AppId[]) => boolean): string[][];
}

export function presentationView(proof: ReplayedProof, env: PresentationEnv = {}): PresentationView {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const root = archive.get(proof.root.app);
  if (!root) throw new Error('A proof root names an application outside the proof');
  const apps = (...kinds: readonly RuleBinding['kind'][]) => proof.applications.filter((app) => kinds.includes(app.binding.kind));
  const parents = (app: Application) => app.premises.map((ref) => archive.get(ref.app)!);
  return {
    proof,
    root,
    rows: env.rows,
    note: env.note,
    archive,
    apps,
    bound: <K extends RuleBinding['kind']>(kind: K) => apps(kind).map((app) => ({ app, binding: app.binding as BindingOf<K> })),
    parents,
    parentsOf: (app, claim) =>
      app.premises.flatMap((ref) => {
        const parent = archive.get(ref.app)!;
        const kind = parent.outputs[ref.output].kind;
        return (typeof claim === 'string' ? kind === claim : claim(kind)) ? [parent] : [];
      }),
    introductions: (ids) => ids.reduce((sum, id) => sum + archive.get(id)!.introduces.length, 0),
    stages(...targets) {
      // Each call claims afresh, so a presentation may try several stagings of one proof.
      const owner = teachingGroups(proof);
      return [...targets.map((target) => owner.stage(target)), owner.remaining()].filter((group) => group.length);
    },
    join(steps, accept) {
      const groups: string[][] = [];
      for (const step of steps) {
        const last = groups.at(-1);
        const merged = last ? [...last, ...step] : step;
        const ordered = proof.applications.filter((app) => merged.includes(app.id)).map((app) => app.id);
        if (last && accept(ordered, last)) groups[groups.length - 1] = ordered;
        else groups.push([...step]);
      }
      return groups;
    },
  };
}

/** A technique's presentation: the stages of its argument, found by structure. */
export interface TechniquePresentation {
  /** The id of the technique whose argument this presents. */
  readonly id: string;
  /** Binding kinds of the proof's root application this presentation can start from; any other root skips it unread. */
  readonly roots: readonly RuleBinding['kind'][];
  /** The stages in teacher order (each a set of application ids), or null when the proof is not this argument. */
  match(view: PresentationView): readonly (readonly AppId[])[] | null;
}
export function definePresentation(presentation: TechniquePresentation): TechniquePresentation {
  return Object.freeze(presentation);
}
