/**
 * The 26 reviewed tasks of the geometric review (fresh tasks, none from the task book) as the fixed `review`
 * input group of the grid. `mine` is the answer derived on paper before the platform was run; `ref` is the number
 * of board lines a teacher writes and replaces the class estimate of these inputs.
 */
import type { LibraryExtraPoint, LibraryTask } from '../../tasks/library';

export interface ReviewTask {
  readonly task: LibraryTask;
  readonly mine: string;
  readonly ref: number;
}
const T = (
  id: string,
  template: string,
  params: Record<string, string>,
  kind: LibraryTask['kind'],
  slots: LibraryTask['slots'],
  mine: string,
  ref: number,
  extras?: LibraryExtraPoint[],
): ReviewTask => ({
  task: {
    id: `rv-${id}`,
    title: id,
    statement: `${id} {figure}`,
    template: { id: template, params },
    kind,
    slots,
    ...(extras ? { extras } : {}),
    methods: ['synthetic'],
    method: 'synthetic',
  },
  mine,
  ref,
});
const mid = (name: string, a: string, b: string): LibraryExtraPoint => ({ name, def: { kind: 'midpoint', a, b } });
const ratio = (name: string, a: string, b: string, m: string, n: string): LibraryExtraPoint => ({
  name,
  def: { kind: 'ratio', a, b, m, n },
});
const cube = { a: '6' };
const box = (a: number, b: number, c: number) => ({ a: String(a), b: String(b), c: String(c) });
const pyr = (n: number, a: number, h: number) => ({ n: String(n), a: String(a), h: String(h), origin: 'center' });
const pri = (n: number, a: number, h: number) => ({ n: String(n), a: String(a), h: String(h), origin: 'vertex' });

export const REVIEW_TASKS: readonly ReviewTask[] = [
  T('01-cube-C1-to-A1BD', 'cube', cube, 'distance-point-plane', { point: ['C1'], plane: ['A1', 'B', 'D'] }, '4√3', 5),
  T('02-cube-planes-AMC-ABC', 'cube', cube, 'angle-planes', { plane1: ['A', 'M', 'C'], plane2: ['A', 'B', 'C'] }, 'arctg(√2/2)', 4, [
    mid('M', 'D', 'D1'),
  ]),
  T('03-box-skew-BB1-AC', 'box', box(4, 3, 5), 'distance-skew-lines', { l1: ['B', 'B1'], l2: ['A', 'C'] }, '12/5', 3),
  T('04-box-B1-to-AC', 'box', box(4, 3, 5), 'distance-point-line', { point: ['B1'], line: ['A', 'C'] }, '√769/5', 4),
  T(
    '05-pyr4-opposite-faces',
    'pyramid',
    pyr(4, 6, 4),
    'angle-planes',
    { plane1: ['S', 'A', 'B'], plane2: ['S', 'C', 'D'] },
    'arccos(7/25)',
    5,
  ),
  T('06-pyr3-A-to-SBC', 'pyramid', pyr(3, 6, 4), 'distance-point-plane', { point: ['A'], plane: ['S', 'B', 'C'] }, '12√57/19', 6),
  T('07-tetra-AK-DC', 'tetrahedron', { a: '6' }, 'angle-lines', { l1: ['A', 'K'], l2: ['D', 'C'] }, 'arccos(√3/6)', 5, [
    mid('K', 'B', 'C'),
  ]),
  T('08-cube-pentagon-section', 'cube', cube, 'section', { plane: ['K', 'L', 'P'] }, '21√11/2', 8, [
    mid('K', 'A', 'B'),
    mid('L', 'A', 'D'),
    mid('P', 'C', 'C1'),
  ]),
  T('09-pyr4-section-ACM', 'pyramid', pyr(4, 6, 4), 'section', { plane: ['A', 'C', 'M'] }, '3√17', 5, [mid('M', 'S', 'B')]),
  T('10-hex-AE1-base', 'prism', pri(6, 2, 3), 'angle-line-plane', { line: ['A', 'E1'], plane: ['A', 'B', 'C'] }, 'arctg(√3/2)', 3),
  T('11-prism3-AB1-BC1', 'prism', pri(3, 6, 3), 'angle-lines', { l1: ['A', 'B1'], l2: ['B', 'C1'] }, 'arccos(1/5)', 4),
  T(
    '12-pyr4-plane-ABM-SD',
    'pyramid',
    pyr(4, 6, 4),
    'segment-plane-ratio',
    { plane: ['A', 'B', 'M'], from: ['S'], to: ['D'] },
    'SN:ND = 2:1',
    4,
    [ratio('M', 'S', 'C', '2', '1')],
  ),
  T('13-box-area-BDC1', 'box', box(4, 3, 12), 'triangle-area', { tri: ['B', 'D', 'C1'] }, '6√26', 4),
  T('14-hexpyr-vol-SACE', 'pyramid', pyr(6, 2, 3), 'tetrahedron-volume', { tetra: ['S', 'A', 'C', 'E'] }, '3√3', 4),
  T('15-hexprism-surface', 'prism', pri(6, 2, 3), 'solid-surface-area', {}, '12√3+36', 3),
  T(
    '16-pyr4-AC-perp-SBD',
    'pyramid',
    pyr(4, 6, 4),
    'prove-line-plane-perpendicular',
    { line: ['A', 'C'], plane: ['S', 'B', 'D'] },
    'true',
    3,
  ),
  T('17-cube-planes-parallel', 'cube', cube, 'prove-planes-parallel', { plane1: ['A1', 'B', 'D'], plane2: ['B1', 'C', 'D1'] }, 'true', 3),
  T('18-cube-dihedral-BD', 'cube', cube, 'dihedral-edge', { edge: ['B', 'D'], p1: ['A1'], p2: ['C1'] }, 'arccos(-1/3) obtuse', 5),
  T('19-cube-skew-BD-AC1', 'cube', cube, 'distance-skew-lines', { l1: ['B', 'D'], l2: ['A', 'C1'] }, '√6', 4),
  T('20-cube-C-to-BD1', 'cube', cube, 'distance-point-line', { point: ['C'], line: ['B', 'D1'] }, '2√6', 3),
  T(
    '21-gentetra-A-to-BCD',
    'general-tetrahedron',
    { a: '3', b: '4', angle: '90', h: '6', foot: 'A' },
    'distance-point-plane',
    { point: ['A'], plane: ['B', 'C', 'D'] },
    '12√29/29',
    4,
  ),
  T('22-cube-vol-A1BDC1', 'cube', cube, 'tetrahedron-volume', { tetra: ['A1', 'B', 'D', 'C1'] }, '72', 3),
  T(
    '23-tetra-DA-base',
    'tetrahedron',
    { a: '6' },
    'angle-line-plane',
    { line: ['D', 'A'], plane: ['A', 'B', 'C'] },
    'arccos(√3/3)=arctg√2',
    3,
  ),
  T('24-box-AC1-base', 'box', box(4, 3, 5), 'angle-line-plane', { line: ['A', 'C1'], plane: ['A', 'B', 'C'] }, '45°', 2),
  T('25-cube-lines-position', 'cube', cube, 'lines-position', { l1: ['A', 'B1'], l2: ['C', 'D1'] }, 'skew', 3),
  T('26-cube-section-BDK', 'cube', cube, 'section', { plane: ['B', 'D', 'K'] }, '6√11', 4, [ratio('K', 'A', 'A1', '1', '2')]),
];
