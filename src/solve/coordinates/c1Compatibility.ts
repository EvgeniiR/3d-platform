/** The retained native C1 consumer stays closed alongside the explicit C2 consumer. */
import type { CheckedCoordinateProof, CoordinateApplication, CoordinateBinding, CoordinateOutput, CoordinateSource } from './types';

const COORDINATE_C1_BINDINGS = [
  'source.length',
  'length.from-source',
  'frame',
  'template.vertex',
  'vector.difference',
  'plane.normal',
  'plane.equation',
  'plane.value',
  'edge.meet',
  'section.boundary',
  'area.fan-cross',
  'vector.sum',
  'area.from-cross',
] as const;
export type CoordinateC1BindingKind = (typeof COORDINATE_C1_BINDINGS)[number];
type CoordinateC1Output =
  | Exclude<CoordinateOutput, { kind: 'division' | 'parallelogram' | 'dimension' | 'regular-base' | 'frame' } | { definition: unknown }>
  | (Extract<CoordinateOutput, { kind: 'frame' }> & { origin: string; ends: readonly [string, string, string] });
export type CoordinateC1Application = CoordinateApplication & {
  binding: Extract<CoordinateBinding, { kind: CoordinateC1BindingKind }>;
  output: CoordinateC1Output;
};
export type CoordinateC1Source = CoordinateSource & { target: Extract<CoordinateSource['target'], { kind: 'section' }> };
export function isCoordinateC1Binding(kind: string): kind is CoordinateC1BindingKind {
  return COORDINATE_C1_BINDINGS.some((allowed) => allowed === kind);
}
export function requireCoordinateC1Source(source: CoordinateSource): asserts source is CoordinateC1Source {
  if (source.target.kind !== 'section' || source.regular || Object.keys(source.divisions ?? {}).length)
    throw new Error('C1 consumer does not support authored or semantic-plane sources');
}
export function requireCoordinateC1Application(app: CoordinateApplication): asserts app is CoordinateC1Application {
  if (
    !isCoordinateC1Binding(app.binding.kind) ||
    (app.binding.kind === 'area.fan-cross' && app.binding.origin !== undefined) ||
    (app.output.kind === 'frame' && (app.output.origin === null || app.output.ends === null)) ||
    app.output.kind === 'division' ||
    app.output.kind === 'parallelogram' ||
    (app.output.kind === 'plane' && !('through' in app.output)) ||
    (app.output.kind === 'vector' && app.output.role === 'parallelogram')
  )
    throw new Error('C1 consumer does not support this coordinate operation');
}
export function requireCoordinateC1Proof(proof: CheckedCoordinateProof): asserts proof is CheckedCoordinateProof & {
  source: CoordinateC1Source;
  applications: readonly CoordinateC1Application[];
} {
  requireCoordinateC1Source(proof.source);
  for (const app of proof.applications) requireCoordinateC1Application(app);
}
