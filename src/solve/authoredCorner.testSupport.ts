/** Shared fixtures of the authored-corner-plane regressions: figures, equivalent authorings and independent geometry. */
import { radDiv, radFromInt, type Rad } from '../math/rad';
import { vLenSq, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve } from './solvers';
import type { SolveInput } from './types';

export type Def = NonNullable<LibraryTask['extras']>[number]['def'];
export interface Frame {
  readonly id: string;
  readonly template: LibraryTask['template'];
  readonly ring: readonly string[];
  readonly top?: readonly string[];
  readonly apex?: string;
}
export const FRAMES: readonly Frame[] = [
  { id: 'cube', template: { id: 'cube', params: { a: '6' } }, ring: ['A', 'B', 'C', 'D'], top: ['A1', 'B1', 'C1', 'D1'] },
  { id: 'box', template: { id: 'box', params: { a: '6', b: '4', c: '5' } }, ring: ['A', 'B', 'C', 'D'], top: ['A1', 'B1', 'C1', 'D1'] },
  {
    id: 'prism-3',
    template: { id: 'prism', params: { n: '3', a: '3', h: '5', origin: 'vertex' } },
    ring: ['A', 'B', 'C'],
    top: ['A1', 'B1', 'C1'],
  },
  {
    id: 'pyramid-4',
    template: { id: 'pyramid', params: { n: '4', a: '3', h: '5', origin: 'vertex' } },
    ring: ['A', 'B', 'C', 'D'],
    apex: 'S',
  },
  { id: 'tetrahedron', template: { id: 'tetrahedron', params: { a: '6' } }, ring: ['A', 'B', 'C'], apex: 'D' },
];
/** The point of `from → to` at share `p/q` from `from`, written in one of the equivalent authorings. */
export function authored(from: string, to: string, p: number, q: number, how: string): Def {
  switch (how) {
    case 'midpoint':
      return { kind: 'midpoint', a: from, b: to };
    case 'ratio':
      return { kind: 'ratio', a: from, b: to, m: String(p), n: String(q - p) };
    case 'on-line':
      return { kind: 'on-line', a: from, b: to, t: `${p}/${q}` };
    case 'reversed-ratio':
      return { kind: 'ratio', a: to, b: from, m: String(q - p), n: String(p) };
    default:
      return { kind: 'on-line', a: to, b: from, t: `${q - p}/${q}` };
  }
}
export const AUTHORINGS = ['ratio', 'on-line', 'reversed-ratio', 'reversed-on-line'] as const;

export function prepare(task: LibraryTask): { input: SolveInput; sceneLength: (a: string, b: string) => Rad } {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const resolved = resolveScene(loaded.loaded.scene);
  const position = (name: string) => resolved.byId.get(loaded.loaded.scene.points.find((p) => p.name === name)!.id)!.position!;
  return {
    input: { ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots }), method: 'synthetic' },
    sceneLength: (a, b) => vLenSq(vSub(position(a), position(b))),
  };
}
export function rootClaim(result: ReturnType<typeof solve>) {
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Missing certificate' : result.error);
  const proof = result.diagnostics.proof;
  return {
    proof,
    root: proof.applications.find((a) => a.id === proof.root.app)!,
    claim: proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output],
  };
}
export const frac = (p: number, q: number): Rad => radDiv(radFromInt(p), radFromInt(q))!;
