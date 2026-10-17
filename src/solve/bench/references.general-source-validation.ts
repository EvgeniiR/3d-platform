/** Bench truth only: model definitions and independent vectors, never production proof rules. */
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { vCentroid, vEq, vScale, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import type { GeneralSourceReference } from './references.general-source';
import { need, q } from './references.geometry';
import { validateSectionMigrationReference } from './references.section-validation';
import { validateReference, type ReferenceCheck } from './references.validation';

export function validateGeneralSourceReference(
  reference: GeneralSourceReference,
  source: LibraryTask = reference.fixture,
): ReferenceCheck[] {
  if (source.id !== reference.task) throw new Error('Reference validation: task identity mismatch');
  const params = source.template.params;
  const checks: ReferenceCheck[] = [];
  const check = (claim: string, holds: boolean): void => {
    checks.push({ claim, holds, role: 'construction' });
  };
  check('The native template identity agrees with the authored reference', source.template.id === reference.fixture.template.id);
  for (const [key, value] of Object.entries(reference.premises)) {
    const actual = params[key] ?? (key === 'baseMode' ? 'sas' : key === 'verticalMode' ? 'height' : undefined);
    const choice = ['baseMode', 'verticalMode', 'foot', 'angle'].includes(key);
    check(
      `Original active premise ${key} agrees; derived values are not givens`,
      actual !== undefined && (choice ? actual === value : radEq(parseExact(actual), parseExact(value))),
    );
  }
  check(
    'The method context preserves the original task offer',
    reference.context === 'synthetic-migration-probe'
      ? reference.method === 'synthetic' && !source.methods?.includes('synthetic')
      : !!source.methods?.includes(reference.method),
  );
  if (reference.section) {
    checks.push(...validateSectionMigrationReference({ ...reference, ...reference.section }, source));
  } else checks.push(...validateReference(reference, source));
  if (reference.centroidHomothety) {
    const loaded = loadLibraryTask(source);
    if (!loaded.ok) throw new Error(`Reference validation: ${loaded.error}`);
    const resolved = resolveScene(loaded.loaded.scene);
    if (resolved.errors.length) throw new Error('Reference validation: unresolved centroid source');
    const points = new Map(resolved.valid.map((p) => [p.name, p.position]));
    const p = (name: string) => need(points.get(name), `missing centroid witness ${name}`);
    const vertices = ['A', 'B', 'C', 'D'];
    const centres = ['K', 'L', 'M', 'N'];
    const g = vCentroid(vertices.map(p));
    vertices.forEach((vertex, i) => {
      const face = vertices.filter((v) => v !== vertex);
      const name = centres[i];
      const def = source.extras?.find((extra) => extra.name === name)?.def;
      check(
        `${name} retains its actual opposite-face median-intersection definition`,
        def?.kind === 'face-center' && def.refs.length === 3 && new Set(def.refs).size === 3 && def.refs.every((ref) => face.includes(ref)),
      );
      check(`${name} is the mean of its three named face vertices`, vEq(p(name), vCentroid(face.map(p))));
      check(`The signed homothety sends ${vertex} to ${name}`, vEq(vSub(p(name), g), vScale(vSub(p(vertex), g), q(-1, 3))));
    });
  }
  if (!checks.some((c) => c.role === 'answer')) throw new Error('Reference validation: missing answer check');
  return checks;
}
