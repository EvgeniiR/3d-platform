/** Untrusted construction definitions and original theorem requests; the shared agenda checks every application. */
import { auxiliaryId, compare, immutable, planeId, stableKey } from '../claim/identity';
import { figureVertices, tetrahedronEdges } from '../claim/sectionTruth';
import type { ClaimPattern, PlaneRecord, PointDefinition, PointRecord, ProofSnapshot, RuleBinding, Triple } from '../claim/types';
import {
  definitionDeclarations,
  definitionPlanes,
  definitionWitnesses,
  generatedDefinitionEligible,
  sameDefinition,
} from '../definitions/declarations';
import { tetrahedronRegularityPremises } from '../rules/figureCapabilities';
import { sourceDeclarationBindings } from './structure/metricSourceCapabilities';
import type { RuleDemand } from './demandTypes';

type Division = Extract<ClaimPattern, { kind: 'division' }>;
export class ConstructionProgram {
  readonly auxiliaries: Record<string, PointRecord & { readonly origin: 'auxiliary' }> = {};
  readonly planes: Record<string, PlaneRecord>;
  readonly demands: RuleDemand[] = [];
  private readonly requests = new Map<string, number>();
  private readonly divisions = new Map<string, Division>();
  private readonly constructed = new Set<string>();
  private readonly native: ReadonlySet<string>;

  constructor(readonly base: ProofSnapshot) {
    this.planes = { ...base.planes };
    this.native = new Set(base.figure ? figureVertices(base.figure) : []);
    for (const binding of sourceDeclarationBindings(base)) this.add(binding);
  }
  /** A proposal view only; it becomes an authenticated snapshot in one constructor transaction. */
  get snapshot(): ProofSnapshot {
    return { ...this.base, points: { ...this.base.points, ...this.auxiliaries }, planes: this.planes };
  }
  add(binding: RuleBinding, facts: readonly ClaimPattern[] = []): void {
    if (binding.kind === 'recognition.regular-tetrahedron')
      facts = tetrahedronEdges(binding.vertices).map((segment) => ({ kind: 'length-sq', segment }));
    if (binding.kind === 'definition.regular-base' || binding.kind === 'pyramid.height-direction')
      facts = [...facts, ...tetrahedronRegularityPremises(this.base)];
    const key = stableKey(binding),
      at = this.requests.get(key);
    if (at === undefined) {
      this.requests.set(key, this.demands.length);
      this.demands.push(immutable({ binding, facts }));
    } else {
      const previous = this.demands[at];
      this.demands[at] = immutable({
        binding: previous.binding,
        facts: [...new Map([...previous.facts, ...facts].map((claim) => [stableKey(claim), claim])).values()],
      });
    }
  }
  addAux(definition: PointDefinition, preferredName = 'H'): string {
    const existing = Object.entries(this.snapshot.points)
      .sort(([a], [b]) => compare(a, b))
      .find(([, record]) => sameDefinition(record.definition, definition));
    if (existing) return existing[0];
    if (!generatedDefinitionEligible(definition)) throw Error('Unsupported auxiliary definition');
    const point = auxiliaryId(definition);
    this.auxiliaries[point] ??= { origin: 'auxiliary', definition, preferredName };
    Object.assign(this.planes, definitionPlanes(definition));
    return point;
  }
  carrier(triple: Triple): string {
    const id = planeId(triple);
    this.planes[id] ??= { triple };
    return id;
  }
  registerDivision(point: string, a: string, b: string, t: Division['t']): void {
    this.divisions.set(point, { kind: 'division', point, a, b, t });
  }
  division(point: string): Division | null {
    const registered = this.divisions.get(point);
    if (registered) return registered;
    const definition = this.snapshot.points[point]?.definition;
    return definition
      ? (definitionWitnesses(point, definition).find((claim): claim is Division => claim.kind === 'division') ?? null)
      : null;
  }
  evidence(points: readonly string[]): ClaimPattern[] {
    return [...new Set(points)].flatMap((point) => {
      const record = this.snapshot.points[point];
      return !record || record.origin === 'given' ? [] : definitionWitnesses(point, record.definition).slice(0, 1);
    });
  }
  construct(point: string, active = new Set<string>()): boolean {
    if (this.constructed.has(point)) return true;
    const record = this.snapshot.points[point];
    if (!record || active.has(point)) return false;
    if ((record.origin === 'auxiliary' && this.divisions.has(point)) || (record.origin === 'given' && this.native.has(point))) {
      this.constructed.add(point);
      return true;
    }
    if (record.origin === 'given') {
      const source = Object.entries(this.base.sources).find(
        ([, source]) => source.origin.kind === 'point-definition' && source.origin.point === point,
      );
      if (source) {
        this.add({ kind: 'source.admit', source: source[0] });
        this.constructed.add(point);
        return true;
      }
    }
    const declaration = [...definitionDeclarations(this.snapshot, point)].find((entry) => !entry.prerequisites.length);
    active.add(point);
    const parents = declaration?.parents.every((parent) => this.construct(parent, active));
    active.delete(point);
    if (!declaration || !parents) return false;
    this.add(declaration.binding, this.evidence(declaration.existenceParents));
    this.constructed.add(point);
    return true;
  }
}
