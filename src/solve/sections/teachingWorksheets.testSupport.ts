/** Fixed native-source theorem worksheets. Each row names exact prior output slots.
 * No proposer, closure, search, or cached claim output is used by these fixtures. */
import type { RuleBinding } from '../claim/types';
export type TeachingWorksheet = readonly (readonly [RuleBinding, readonly (readonly [number, number])[]])[];
export const pyramidPerpendicularDiagonals: TeachingWorksheet = [
  [{ kind: 'construction.midpoint', point: '@E', a: 'S', b: 'A' }, []],
  [{ kind: 'construction.midpoint', point: '@O', a: 'A', b: 'C' }, []],
  [{ kind: 'section.division-solve', equations: [{ point: '@O', a: 'A', b: 'C' }], target: { point: 'C', a: '@O', b: 'A' } }, [[1, 0]]],
  [{ kind: 'incidence.definition', point: 'D', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } }, []],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['B', 'D'], plane: 'plane:["B","D","S"]' },
    [
      [4, 0],
      [3, 0],
    ],
  ],
  [{ kind: 'section.direction-contained', line: ['B', 'D'], plane: 'plane:["B","D","S"]' }, [[5, 0]]],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } }, []],
  [{ kind: 'source.admit', source: 'definition.M' }, []],
  [
    { kind: 'incidence.affine', point: 'M', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } },
    [
      [8, 0],
      [7, 0],
      [4, 0],
    ],
  ],
  [{ kind: 'position.native-outside', point: 'S', plane: 'plane:["A","B","C"]', face: ['A', 'B', 'C', 'D'] }, []],
  [{ kind: 'source.admit', source: 'template.base.3' }, []],
  [{ kind: 'source.admit', source: 'template.base.1' }, []],
  [
    { kind: 'incidence.noncollinear-plane', triangle: ['B', 'D', 'S'], plane: 'plane:["A","B","C"]' },
    [
      [12, 0],
      [11, 0],
      [10, 0],
    ],
  ],
  [{ kind: 'section.nonparallel', first: ['B', 'D'], second: ['D', 'S'], triangle: ['B', 'D', 'S'] }, [[13, 0]]],
  [
    { kind: 'incidence.line-in-plane', line: ['D', 'S'], plane: 'plane:["B","D","S"]' },
    [
      [3, 0],
      [7, 0],
    ],
  ],
  [
    {
      kind: 'construction.parallel-intersection',
      point: '@N',
      through: 'M',
      direction: ['B', 'D'],
      carrier: ['S', 'D'],
      plane: 'plane:["B","D","S"]',
    },
    [
      [9, 0],
      [6, 0],
      [15, 0],
      [14, 0],
    ],
  ],
  [{ kind: 'construction.midpoint', point: '@T', a: 'M', b: '@N' }, [[16, 0]]],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'line', line: ['B', 'S'] } }, []],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['B', 'S'] } }, []],
  [
    { kind: 'incidence.affine', point: 'M', carrier: { kind: 'line', line: ['B', 'S'] } },
    [
      [8, 0],
      [18, 0],
      [19, 0],
    ],
  ],
  [
    { kind: 'section.thales', apex: 'S', first: ['B', 'D'], second: ['M', '@N'] },
    [
      [13, 0],
      [20, 0],
      [16, 0],
      [16, 1],
      [8, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'template.square' }, []],
  [
    { kind: 'section.diagonal-midpoints', cycle: ['A', 'B', 'C', 'D'], point: '@O' },
    [
      [22, 0],
      [1, 0],
    ],
  ],
  [
    { kind: 'section.midline-median', apex: 'S', outer: ['B', 'D'], inner: ['M', '@N'], outerPoint: '@O', innerPoint: '@T' },
    [
      [21, 1],
      [23, 0],
      [17, 0],
    ],
  ],
  [{ kind: 'section.division-scale', division: { point: '@O', a: 'A', b: 'C' } }, [[1, 0]]],
  [{ kind: 'source.admit', source: 'template.base.0' }, []],
  [{ kind: 'source.admit', source: 'template.base.2' }, []],
  [
    { kind: 'incidence.noncollinear-plane', triangle: ['A', 'C', 'S'], plane: 'plane:["A","B","C"]' },
    [
      [26, 0],
      [27, 0],
      [10, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'line', line: ['A', 'S'] } }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'S'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['A', 'S'], second: ['A', 'S'] },
    [
      [30, 0],
      [29, 0],
    ],
  ],
  [
    { kind: 'section.noncollinear-transfer', triangle: ['A', '@O', 'S'], reference: ['A', 'C', 'S'] },
    [
      [28, 0],
      [25, 0],
      [31, 0],
    ],
  ],
  [
    { kind: 'section.thales-nonparallel', apex: '@O', first: ['A', 'S'], second: ['C', '@T'] },
    [
      [32, 0],
      [2, 0],
      [24, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } }, []],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } }, []],
  [
    { kind: 'incidence.affine', point: '@O', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } },
    [
      [1, 0],
      [35, 0],
      [36, 0],
    ],
  ],
  [
    { kind: 'incidence.affine', point: '@T', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } },
    [
      [24, 0],
      [34, 0],
      [37, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', '@T'], plane: 'plane:["A","C","S"]' },
    [
      [36, 0],
      [38, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'S'], plane: 'plane:["A","C","S"]' },
    [
      [35, 0],
      [34, 0],
    ],
  ],
  [
    { kind: 'construction.line-intersection', point: '@P', first: ['C', '@T'], second: ['S', 'A'], plane: 'plane:["A","C","S"]' },
    [
      [39, 0],
      [40, 0],
      [33, 0],
    ],
  ],
  [
    { kind: 'incidence.affine', point: '@E', carrier: { kind: 'line', line: ['A', 'S'] } },
    [
      [0, 0],
      [29, 0],
      [30, 0],
    ],
  ],
  [
    { kind: 'section.collinear-directions', first: ['@P', 'A'], second: ['@E', '@P'], carrier: ['A', 'S'] },
    [
      [41, 1],
      [30, 0],
      [42, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: '@T', carrier: { kind: 'line', line: ['C', '@T'] } }, [[17, 0]]],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['C', '@T'] } }, [[17, 0]]],
  [
    { kind: 'section.collinear-directions', first: ['@P', 'C'], second: ['@P', '@T'], carrier: ['C', '@T'] },
    [
      [41, 0],
      [45, 0],
      [44, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['A', 'C'] } }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['A', 'C'], second: ['A', 'C'] },
    [
      [48, 0],
      [47, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['A', '@P'], second: ['A', 'S'] },
    [
      [30, 0],
      [41, 1],
    ],
  ],
  [
    { kind: 'section.noncollinear-transfer', triangle: ['A', 'C', '@P'], reference: ['A', 'C', 'S'] },
    [
      [28, 0],
      [49, 0],
      [50, 0],
    ],
  ],
  [
    { kind: 'section.thales-converse', apex: 'S', first: ['A', '@O'], second: ['@E', '@T'] },
    [
      [32, 0],
      [0, 0],
      [24, 0],
    ],
  ],
  [
    { kind: 'section.scale-compose', first: ['@E', '@T'], via: ['A', '@O'], second: ['A', 'C'] },
    [
      [52, 2],
      [25, 0],
    ],
  ],
  [
    {
      kind: 'section.triangle-scale',
      first: ['@E', '@T', '@P'],
      second: ['A', 'C', '@P'],
      knownFirst: ['@E', '@T'],
      knownSecond: ['A', 'C'],
    },
    [
      [51, 0],
      [53, 0],
      [43, 0],
      [46, 0],
    ],
  ],
  [{ kind: 'section.scale-as-division', point: '@E', a: '@P', b: 'A' }, [[54, 2]]],
  [
    {
      kind: 'section.division-solve',
      equations: [
        { point: '@E', a: 'S', b: 'A' },
        { point: '@E', a: '@P', b: 'A' },
      ],
      target: { point: '@P', a: 'S', b: 'A' },
    },
    [
      [0, 0],
      [55, 0],
    ],
  ],
  [{ kind: 'section.plane-definition', plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}' }, []],
  [
    {
      kind: 'section.parallel-membership',
      point: '@N',
      through: 'M',
      direction: ['B', 'D'],
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
    },
    [
      [57, 0],
      [16, 1],
      [57, 2],
    ],
  ],
  [
    {
      kind: 'incidence.affine',
      point: '@T',
      carrier: { kind: 'plane', plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}' },
    },
    [
      [17, 0],
      [57, 0],
      [58, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', '@T'], plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}' },
    [
      [57, 1],
      [59, 0],
    ],
  ],
  [
    {
      kind: 'incidence.point-on-contained-line',
      point: '@P',
      line: ['C', '@T'],
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
    },
    [
      [41, 0],
      [60, 0],
    ],
  ],
  [{ kind: 'position.native-outside', point: 'C', plane: 'plane:["A","B","S"]', face: ['A', 'B', 'S'] }, []],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } }, []],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } }, []],
  [
    { kind: 'incidence.affine', point: 'M', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } },
    [
      [8, 0],
      [64, 0],
      [63, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } }, []],
  [
    { kind: 'incidence.affine', point: '@P', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } },
    [
      [56, 0],
      [64, 0],
      [66, 0],
    ],
  ],
  [
    { kind: 'incidence.noncollinear-plane', triangle: ['M', '@P', 'C'], plane: 'plane:["A","B","S"]' },
    [
      [65, 0],
      [67, 0],
      [62, 0],
    ],
  ],
  [
    {
      kind: 'section.boundary',
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
      cycle: ['C', 'M', '@P', '@N'],
      placements: [
        { point: 'C', edge: ['C', 'D'] },
        { point: '@N', edge: ['S', 'D'] },
        { point: '@P', edge: ['S', 'A'] },
        { point: 'M', edge: ['S', 'B'] },
      ],
      faces: [
        ['B', 'C', 'S'],
        ['A', 'B', 'S'],
        ['D', 'A', 'S'],
        ['C', 'D', 'S'],
      ],
    },
    [
      [57, 1],
      [57, 0],
      [61, 0],
      [58, 0],
      [8, 0],
      [56, 0],
      [21, 0],
      [68, 0],
    ],
  ],
  [{ kind: 'section.scale-as-division', point: '@T', a: '@P', b: 'C' }, [[54, 3]]],
  [{ kind: 'section.division-scale', division: { point: '@T', a: '@P', b: 'C' } }, [[70, 0]]],
  [{ kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D'] }, []],
  [
    { kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D'], centre: '@O' },
    [
      [72, 0],
      [1, 0],
    ],
  ],
  [{ kind: 'pyramid.stated-height', apex: 'S', centre: '@O', base: 'plane:["A","B","C"]' }, [[73, 0]]],
  [
    { kind: 'metric.division-length', point: '@T', a: 'S', b: '@O' },
    [
      [24, 0],
      [74, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'template.side.1' }, []],
  [{ kind: 'source.admit', source: 'template.side.0' }, []],
  [
    { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' },
    [
      [72, 1],
      [77, 0],
      [76, 0],
    ],
  ],
  [
    { kind: 'metric.division-length', point: '@O', a: 'A', b: 'C' },
    [
      [1, 0],
      [78, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: '@O', carrier: { kind: 'line', line: ['S', '@O'] } }, [[1, 0]]],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'line', line: ['S', '@O'] } }, [[1, 0]]],
  [
    { kind: 'incidence.affine', point: '@T', carrier: { kind: 'line', line: ['S', '@O'] } },
    [
      [24, 0],
      [81, 0],
      [80, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['@O', '@T'], second: ['S', '@O'] },
    [
      [80, 0],
      [82, 0],
    ],
  ],
  [
    { kind: 'incidence.affine', point: '@O', carrier: { kind: 'line', line: ['A', 'C'] } },
    [
      [1, 0],
      [48, 0],
      [47, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['C', '@O'], second: ['A', 'C'] },
    [
      [47, 0],
      [84, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'plane:["A","B","C"]' },
    [
      [26, 0],
      [27, 0],
    ],
  ],
  [{ kind: 'pyramid.height-direction', apex: 'S', centre: '@O', base: 'plane:["A","B","C"]' }, [[73, 0]]],
  [
    { kind: 'perpendicular.plane-direction', normal: ['S', '@O'], line: ['A', 'C'], plane: 'plane:["A","B","C"]' },
    [
      [87, 0],
      [86, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['A', 'C'], second: ['C', '@O'], normal: ['S', '@O'] },
    [
      [85, 0],
      [88, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['S', '@O'], second: ['@O', '@T'], normal: ['C', '@O'] },
    [
      [83, 0],
      [89, 0],
    ],
  ],
  [
    { kind: 'metric.pythagoras', at: '@O', a: '@T', b: 'C' },
    [
      [90, 0],
      [75, 1],
      [79, 1],
    ],
  ],
  [
    { kind: 'section.scale-length', first: ['@P', 'C'], second: ['@T', 'C'] },
    [
      [71, 1],
      [91, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'template.side.3' }, []],
  [
    { kind: 'metric.pythagoras', at: 'A', a: 'D', b: 'B' },
    [
      [72, 4],
      [93, 0],
      [77, 0],
    ],
  ],
  [
    { kind: 'section.scale-length', first: ['M', '@N'], second: ['B', 'D'] },
    [
      [21, 2],
      [94, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', '@P'], plane: 'plane:["A","C","S"]' },
    [
      [36, 0],
      [41, 2],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['B', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [12, 0],
      [11, 0],
    ],
  ],
  [
    { kind: 'perpendicular.plane-direction', normal: ['S', '@O'], line: ['B', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [87, 0],
      [97, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['S', '@O'], plane: 'plane:["A","C","S"]' },
    [
      [34, 0],
      [37, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['B', 'D'] } }, []],
  [{ kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['B', 'D'] } }, []],
  [
    { kind: 'incidence.affine', point: '@O', carrier: { kind: 'line', line: ['B', 'D'] } },
    [
      [23, 0],
      [100, 0],
      [101, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['B', '@O'], second: ['B', 'D'] },
    [
      [100, 0],
      [102, 0],
    ],
  ],
  [
    { kind: 'metric.isosceles-altitude', vertex: 'B', a: 'A', b: 'C', midpoint: '@O' },
    [
      [1, 0],
      [77, 0],
      [76, 0],
      [78, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['B', '@O'], second: ['B', 'D'], normal: ['A', 'C'] },
    [
      [103, 0],
      [104, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'plane:["A","C","S"]' },
    [
      [35, 0],
      [36, 0],
    ],
  ],
  [
    {
      kind: 'perpendicular.two-directions',
      line: ['B', 'D'],
      first: ['A', 'C'],
      second: ['S', '@O'],
      plane: 'plane:["A","C","S"]',
      intersection: '@O',
    },
    [
      [105, 0],
      [98, 0],
      [106, 0],
      [99, 0],
      [84, 0],
      [80, 0],
    ],
  ],
  [
    { kind: 'perpendicular.plane-direction', normal: ['B', 'D'], line: ['C', '@P'], plane: 'plane:["A","C","S"]' },
    [
      [107, 0],
      [96, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['B', 'D'], second: ['M', '@N'], normal: ['C', '@P'] },
    [
      [16, 1],
      [108, 0],
    ],
  ],
  [
    { kind: 'section.area-perpendicular-diagonals', cycle: ['C', 'M', '@P', '@N'] },
    [
      [69, 1],
      [109, 0],
      [92, 0],
      [95, 0],
    ],
  ],
  [
    {
      kind: 'section.area-goal',
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
      cycle: ['C', 'M', '@P', '@N'],
    },
    [
      [69, 0],
      [110, 0],
    ],
  ],
];
export const pyramidFan: TeachingWorksheet = [
  [{ kind: 'source.admit', source: 'definition.M' }, []],
  [{ kind: 'source.admit', source: 'template.base.3' }, []],
  [{ kind: 'source.admit', source: 'template.base.1' }, []],
  [{ kind: 'position.native-outside', point: 'S', plane: 'plane:["A","B","C"]', face: ['A', 'B', 'C', 'D'] }, []],
  [
    { kind: 'incidence.noncollinear-plane', triangle: ['B', 'D', 'S'], plane: 'plane:["A","B","C"]' },
    [
      [2, 0],
      [1, 0],
      [3, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } }, []],
  [{ kind: 'incidence.definition', point: 'D', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['B', 'D'], plane: 'plane:["B","D","S"]' },
    [
      [5, 0],
      [6, 0],
    ],
  ],
  [{ kind: 'section.direction-contained', line: ['B', 'D'], plane: 'plane:["B","D","S"]' }, [[7, 0]]],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['D', 'S'], plane: 'plane:["B","D","S"]' },
    [
      [6, 0],
      [9, 0],
    ],
  ],
  [{ kind: 'section.nonparallel', first: ['B', 'D'], second: ['D', 'S'], triangle: ['B', 'D', 'S'] }, [[4, 0]]],
  [
    { kind: 'incidence.affine', point: 'M', carrier: { kind: 'plane', plane: 'plane:["B","D","S"]' } },
    [
      [0, 0],
      [9, 0],
      [5, 0],
    ],
  ],
  [
    {
      kind: 'construction.parallel-intersection',
      point: '@N',
      through: 'M',
      direction: ['B', 'D'],
      carrier: ['S', 'D'],
      plane: 'plane:["B","D","S"]',
    },
    [
      [12, 0],
      [8, 0],
      [10, 0],
      [11, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'line', line: ['B', 'S'] } }, []],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['B', 'S'] } }, []],
  [
    { kind: 'incidence.affine', point: 'M', carrier: { kind: 'line', line: ['B', 'S'] } },
    [
      [0, 0],
      [14, 0],
      [15, 0],
    ],
  ],
  [
    { kind: 'section.thales', apex: 'S', first: ['B', 'D'], second: ['M', '@N'] },
    [
      [4, 0],
      [16, 0],
      [13, 0],
      [13, 1],
      [0, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } }, []],
  [{ kind: 'construction.midpoint', point: '@O', a: 'A', b: 'C' }, []],
  [{ kind: 'source.admit', source: 'template.square' }, []],
  [
    { kind: 'section.diagonal-midpoints', cycle: ['A', 'B', 'C', 'D'], point: '@O' },
    [
      [20, 0],
      [19, 0],
    ],
  ],
  [{ kind: 'construction.midpoint', point: '@T', a: 'M', b: '@N' }, [[13, 0]]],
  [
    { kind: 'section.midline-median', apex: 'S', outer: ['B', 'D'], inner: ['M', '@N'], outerPoint: '@O', innerPoint: '@T' },
    [
      [17, 1],
      [21, 0],
      [22, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } }, []],
  [
    { kind: 'incidence.affine', point: '@O', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } },
    [
      [19, 0],
      [25, 0],
      [24, 0],
    ],
  ],
  [
    { kind: 'incidence.affine', point: '@T', carrier: { kind: 'plane', plane: 'plane:["A","C","S"]' } },
    [
      [23, 0],
      [18, 0],
      [26, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', '@T'], plane: 'plane:["A","C","S"]' },
    [
      [24, 0],
      [27, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'S'], plane: 'plane:["A","C","S"]' },
    [
      [25, 0],
      [18, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'S'] } }, []],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'line', line: ['A', 'S'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['A', 'S'], second: ['A', 'S'] },
    [
      [30, 0],
      [31, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'template.base.0' }, []],
  [{ kind: 'source.admit', source: 'template.base.2' }, []],
  [
    { kind: 'incidence.noncollinear-plane', triangle: ['A', 'C', 'S'], plane: 'plane:["A","B","C"]' },
    [
      [33, 0],
      [34, 0],
      [3, 0],
    ],
  ],
  [{ kind: 'section.division-scale', division: { point: '@O', a: 'A', b: 'C' } }, [[19, 0]]],
  [
    { kind: 'section.noncollinear-transfer', triangle: ['A', '@O', 'S'], reference: ['A', 'C', 'S'] },
    [
      [35, 0],
      [36, 0],
      [32, 0],
    ],
  ],
  [{ kind: 'section.division-solve', equations: [{ point: '@O', a: 'A', b: 'C' }], target: { point: 'C', a: '@O', b: 'A' } }, [[19, 0]]],
  [
    { kind: 'section.thales-nonparallel', apex: '@O', first: ['A', 'S'], second: ['C', '@T'] },
    [
      [37, 0],
      [38, 0],
      [23, 0],
    ],
  ],
  [
    { kind: 'construction.line-intersection', point: '@P', first: ['C', '@T'], second: ['S', 'A'], plane: 'plane:["A","C","S"]' },
    [
      [28, 0],
      [29, 0],
      [39, 0],
    ],
  ],
  [{ kind: 'construction.midpoint', point: '@E', a: 'S', b: 'A' }, []],
  [
    { kind: 'incidence.affine', point: '@E', carrier: { kind: 'line', line: ['A', 'S'] } },
    [
      [41, 0],
      [31, 0],
      [30, 0],
    ],
  ],
  [
    { kind: 'section.collinear-directions', first: ['@P', 'A'], second: ['@E', '@P'], carrier: ['A', 'S'] },
    [
      [40, 1],
      [30, 0],
      [42, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['C', '@T'] } }, [[22, 0]]],
  [{ kind: 'incidence.definition', point: '@T', carrier: { kind: 'line', line: ['C', '@T'] } }, [[22, 0]]],
  [
    { kind: 'section.collinear-directions', first: ['@P', 'C'], second: ['@P', '@T'], carrier: ['C', '@T'] },
    [
      [40, 0],
      [44, 0],
      [45, 0],
    ],
  ],
  [
    { kind: 'section.thales-converse', apex: 'S', first: ['A', '@O'], second: ['@E', '@T'] },
    [
      [37, 0],
      [41, 0],
      [23, 0],
    ],
  ],
  [
    { kind: 'section.scale-compose', first: ['@E', '@T'], via: ['A', '@O'], second: ['A', 'C'] },
    [
      [47, 2],
      [36, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['A', 'C'] } }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['A', 'C'], second: ['A', 'C'] },
    [
      [50, 0],
      [49, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['A', '@P'], second: ['A', 'S'] },
    [
      [30, 0],
      [40, 1],
    ],
  ],
  [
    { kind: 'section.noncollinear-transfer', triangle: ['A', 'C', '@P'], reference: ['A', 'C', 'S'] },
    [
      [35, 0],
      [51, 0],
      [52, 0],
    ],
  ],
  [
    {
      kind: 'section.triangle-scale',
      first: ['@E', '@T', '@P'],
      second: ['A', 'C', '@P'],
      knownFirst: ['@E', '@T'],
      knownSecond: ['A', 'C'],
    },
    [
      [53, 0],
      [48, 0],
      [43, 0],
      [46, 0],
    ],
  ],
  [{ kind: 'section.scale-as-division', point: '@E', a: '@P', b: 'A' }, [[54, 2]]],
  [
    {
      kind: 'section.division-solve',
      equations: [
        { point: '@E', a: 'S', b: 'A' },
        { point: '@E', a: '@P', b: 'A' },
      ],
      target: { point: '@P', a: 'S', b: 'A' },
    },
    [
      [41, 0],
      [55, 0],
    ],
  ],
  [{ kind: 'section.plane-definition', plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}' }, []],
  [
    {
      kind: 'section.parallel-membership',
      point: '@N',
      through: 'M',
      direction: ['B', 'D'],
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
    },
    [
      [57, 0],
      [13, 1],
      [57, 2],
    ],
  ],
  [
    {
      kind: 'incidence.affine',
      point: '@T',
      carrier: { kind: 'plane', plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}' },
    },
    [
      [22, 0],
      [57, 0],
      [58, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', '@T'], plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}' },
    [
      [57, 1],
      [59, 0],
    ],
  ],
  [
    {
      kind: 'incidence.point-on-contained-line',
      point: '@P',
      line: ['C', '@T'],
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
    },
    [
      [40, 0],
      [60, 0],
    ],
  ],
  [{ kind: 'position.native-outside', point: 'C', plane: 'plane:["A","B","S"]', face: ['A', 'B', 'S'] }, []],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } }, []],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } }, []],
  [
    { kind: 'incidence.affine', point: 'M', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } },
    [
      [0, 0],
      [64, 0],
      [63, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } }, []],
  [
    { kind: 'incidence.affine', point: '@P', carrier: { kind: 'plane', plane: 'plane:["A","B","S"]' } },
    [
      [56, 0],
      [64, 0],
      [66, 0],
    ],
  ],
  [
    { kind: 'incidence.noncollinear-plane', triangle: ['M', '@P', 'C'], plane: 'plane:["A","B","S"]' },
    [
      [65, 0],
      [67, 0],
      [62, 0],
    ],
  ],
  [
    {
      kind: 'section.boundary',
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
      cycle: ['C', 'M', '@P', '@N'],
      placements: [
        { point: 'C', edge: ['C', 'D'] },
        { point: '@N', edge: ['S', 'D'] },
        { point: '@P', edge: ['S', 'A'] },
        { point: 'M', edge: ['S', 'B'] },
      ],
      faces: [
        ['B', 'C', 'S'],
        ['A', 'B', 'S'],
        ['D', 'A', 'S'],
        ['C', 'D', 'S'],
      ],
    },
    [
      [57, 1],
      [57, 0],
      [61, 0],
      [58, 0],
      [0, 0],
      [56, 0],
      [17, 0],
      [68, 0],
    ],
  ],
  [
    { kind: 'incidence.affine', point: '@O', carrier: { kind: 'line', line: ['A', 'C'] } },
    [
      [19, 0],
      [50, 0],
      [49, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'plane:["A","C","S"]' },
    [
      [25, 0],
      [24, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['B', 'D'] } }, []],
  [{ kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['B', 'D'] } }, []],
  [
    { kind: 'incidence.affine', point: '@O', carrier: { kind: 'line', line: ['B', 'D'] } },
    [
      [21, 0],
      [72, 0],
      [73, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['B', '@O'], second: ['B', 'D'] },
    [
      [72, 0],
      [74, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'template.side.1' }, []],
  [{ kind: 'source.admit', source: 'template.side.0' }, []],
  [{ kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D'] }, []],
  [
    { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' },
    [
      [78, 1],
      [77, 0],
      [76, 0],
    ],
  ],
  [
    { kind: 'metric.isosceles-altitude', vertex: 'B', a: 'A', b: 'C', midpoint: '@O' },
    [
      [19, 0],
      [77, 0],
      [76, 0],
      [79, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['B', '@O'], second: ['B', 'D'], normal: ['A', 'C'] },
    [
      [75, 0],
      [80, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['S', '@O'], plane: 'plane:["A","C","S"]' },
    [
      [18, 0],
      [26, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: '@O', carrier: { kind: 'line', line: ['S', '@O'] } }, [[19, 0]]],
  [
    { kind: 'incidence.line-in-plane', line: ['B', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [2, 0],
      [1, 0],
    ],
  ],
  [
    { kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D'], centre: '@O' },
    [
      [78, 0],
      [19, 0],
    ],
  ],
  [{ kind: 'pyramid.height-direction', apex: 'S', centre: '@O', base: 'plane:["A","B","C"]' }, [[85, 0]]],
  [
    { kind: 'perpendicular.plane-direction', normal: ['S', '@O'], line: ['B', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [86, 0],
      [84, 0],
    ],
  ],
  [
    {
      kind: 'perpendicular.two-directions',
      line: ['B', 'D'],
      first: ['A', 'C'],
      second: ['S', '@O'],
      plane: 'plane:["A","C","S"]',
      intersection: '@O',
    },
    [
      [81, 0],
      [87, 0],
      [71, 0],
      [82, 0],
      [70, 0],
      [83, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', '@P'], plane: 'plane:["A","C","S"]' },
    [
      [24, 0],
      [40, 2],
    ],
  ],
  [
    { kind: 'perpendicular.plane-direction', normal: ['B', 'D'], line: ['C', '@P'], plane: 'plane:["A","C","S"]' },
    [
      [88, 0],
      [89, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['B', 'D'], second: ['M', '@N'], normal: ['C', '@P'] },
    [
      [13, 1],
      [90, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'M', carrier: { kind: 'line', line: ['M', '@N'] } }, [[13, 0]]],
  [{ kind: 'incidence.definition', point: '@N', carrier: { kind: 'line', line: ['M', '@N'] } }, [[13, 0]]],
  [
    { kind: 'incidence.affine', point: '@T', carrier: { kind: 'line', line: ['M', '@N'] } },
    [
      [22, 0],
      [92, 0],
      [93, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['@N', '@T'], second: ['M', '@N'] },
    [
      [93, 0],
      [94, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['M', '@N'], second: ['@N', '@T'], normal: ['C', '@P'] },
    [
      [95, 0],
      [91, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['C', '@O'], second: ['A', 'C'] },
    [
      [49, 0],
      [70, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'plane:["A","B","C"]' },
    [
      [33, 0],
      [34, 0],
    ],
  ],
  [
    { kind: 'perpendicular.plane-direction', normal: ['S', '@O'], line: ['A', 'C'], plane: 'plane:["A","B","C"]' },
    [
      [86, 0],
      [98, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['A', 'C'], second: ['C', '@O'], normal: ['S', '@O'] },
    [
      [97, 0],
      [99, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'S', carrier: { kind: 'line', line: ['S', '@O'] } }, [[19, 0]]],
  [
    { kind: 'incidence.affine', point: '@T', carrier: { kind: 'line', line: ['S', '@O'] } },
    [
      [23, 0],
      [101, 0],
      [83, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['@O', '@T'], second: ['S', '@O'] },
    [
      [83, 0],
      [102, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['S', '@O'], second: ['@O', '@T'], normal: ['C', '@O'] },
    [
      [103, 0],
      [100, 0],
    ],
  ],
  [{ kind: 'pyramid.stated-height', apex: 'S', centre: '@O', base: 'plane:["A","B","C"]' }, [[85, 0]]],
  [
    { kind: 'metric.division-length', point: '@T', a: 'S', b: '@O' },
    [
      [23, 0],
      [105, 0],
    ],
  ],
  [
    { kind: 'metric.division-length', point: '@O', a: 'A', b: 'C' },
    [
      [19, 0],
      [79, 0],
    ],
  ],
  [
    { kind: 'metric.pythagoras', at: '@O', a: '@T', b: 'C' },
    [
      [104, 0],
      [106, 1],
      [107, 1],
    ],
  ],
  [{ kind: 'section.scale-as-division', point: '@T', a: '@P', b: 'C' }, [[54, 3]]],
  [{ kind: 'section.division-scale', division: { point: '@T', a: '@P', b: 'C' } }, [[109, 0]]],
  [
    { kind: 'section.scale-length', first: ['@P', 'C'], second: ['@T', 'C'] },
    [
      [110, 1],
      [108, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'template.side.3' }, []],
  [
    { kind: 'metric.pythagoras', at: 'A', a: 'D', b: 'B' },
    [
      [78, 4],
      [112, 0],
      [77, 0],
    ],
  ],
  [
    { kind: 'section.scale-length', first: ['M', '@N'], second: ['B', 'D'] },
    [
      [17, 2],
      [113, 0],
    ],
  ],
  [
    { kind: 'metric.division-length', point: '@T', a: 'M', b: '@N' },
    [
      [22, 0],
      [114, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: '@P', carrier: { kind: 'line', line: ['C', '@P'] } }, [[40, 0]]],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['C', '@P'] } }, [[40, 0]]],
  [
    { kind: 'incidence.affine', point: '@T', carrier: { kind: 'line', line: ['C', '@P'] } },
    [
      [109, 0],
      [116, 0],
      [117, 0],
    ],
  ],
  [
    { kind: 'area.base-altitude', triangle: ['@P', '@N', 'C'], vertex: '@N', foot: '@T' },
    [
      [118, 0],
      [96, 0],
      [111, 0],
      [115, 1],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['M', '@T'], second: ['M', '@N'] },
    [
      [92, 0],
      [94, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['M', '@N'], second: ['M', '@T'], normal: ['C', '@P'] },
    [
      [120, 0],
      [91, 0],
    ],
  ],
  [
    { kind: 'area.base-altitude', triangle: ['@P', 'M', 'C'], vertex: 'M', foot: '@T' },
    [
      [118, 0],
      [121, 0],
      [111, 0],
      [115, 0],
    ],
  ],
  [
    {
      kind: 'section.area-fan',
      cycle: ['C', 'M', '@P', '@N'],
      triangles: [
        ['@P', '@N', 'C'],
        ['@P', 'C', 'M'],
      ],
    },
    [
      [69, 1],
      [119, 0],
      [122, 0],
    ],
  ],
  [
    {
      kind: 'section.area-goal',
      plane: 'plane:{"form":"parallel-line","line":["B","D"],"points":["C","M"]}',
      cycle: ['C', 'M', '@P', '@N'],
    },
    [
      [69, 0],
      [123, 0],
    ],
  ],
];
export const cubeProjection: TeachingWorksheet = [
  [{ kind: 'source.admit', source: 'figure.edge.["A","D"]' }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' } }, []],
  [{ kind: 'definition.box', source: 'figure' }, []],
  [
    { kind: 'projection.foot-plane', point: 'A1', foot: 'A', plane: 'plane:["A","B","C"]' },
    [
      [1, 0],
      [2, 61],
    ],
  ],
  [{ kind: 'section.native-face', cycle: ['D', 'A', 'A1', 'D1'], plane: 'plane:["A","A1","D"]' }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['D', 'D1'], plane: 'plane:["A","A1","D"]' },
    [
      [4, 1],
      [2, 85],
    ],
  ],
  [
    { kind: 'perpendicular.planes', first: 'plane:["A","A1","D"]', second: 'plane:["A","B","C"]', line: ['D', 'D1'] },
    [
      [5, 0],
      [2, 64],
    ],
  ],
  [{ kind: 'section.native-face', cycle: ['A1', 'B1', 'C1', 'D1'], plane: 'plane:["A1","B1","C1"]' }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['A1', 'C1'], plane: 'plane:["A1","B1","C1"]' },
    [
      [7, 1],
      [7, 3],
    ],
  ],
  [{ kind: 'section.direction-contained', line: ['A1', 'C1'], plane: 'plane:["A1","B1","C1"]' }, [[8, 0]]],
  [
    { kind: 'incidence.line-in-plane', line: ['A1', 'D1'], plane: 'plane:["A1","B1","C1"]' },
    [
      [7, 1],
      [2, 65],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C1', 'D1'], plane: 'plane:["A1","B1","C1"]' },
    [
      [7, 3],
      [2, 65],
    ],
  ],
  [{ kind: 'section.native-face', cycle: ['C', 'D', 'D1', 'C1'], plane: 'plane:["C","D","D1"]' }, []],
  [{ kind: 'section.noncollinear', cycle: ['C', 'D', 'D1', 'C1'], triangle: ['C', 'D1', 'C1'] }, [[12, 0]]],
  [{ kind: 'section.nonparallel', first: ['C', 'D1'], second: ['D1', 'C1'], triangle: ['C', 'D1', 'C1'] }, [[13, 0]]],
  [
    { kind: 'incidence.line-in-plane', line: ['C1', 'D1'], plane: 'plane:["C","D","D1"]' },
    [
      [2, 80],
      [12, 3],
    ],
  ],
  [{ kind: 'section.native-face', cycle: ['B', 'C', 'C1', 'B1'], plane: 'plane:["B","C","C1"]' }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['B', 'C'], plane: 'plane:["B","C","C1"]' },
    [
      [16, 1],
      [16, 2],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' } }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'plane:["A","B","C"]' },
    [
      [1, 0],
      [18, 0],
    ],
  ],
  [{ kind: 'section.direction-contained', line: ['A', 'C'], plane: 'plane:["A","B","C"]' }, [[19, 0]]],
  [{ kind: 'section.native-face', cycle: ['A', 'B', 'C', 'D'], plane: 'plane:["A","B","C"]' }, []],
  [{ kind: 'section.noncollinear', cycle: ['A', 'B', 'C', 'D'], triangle: ['A', 'B', 'C'] }, [[21, 0]]],
  [{ kind: 'section.nonparallel', first: ['A', 'C'], second: ['B', 'C'], triangle: ['A', 'B', 'C'] }, [[22, 0]]],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' } }, []],
  [{ kind: 'section.native-face', cycle: ['A', 'B', 'B1', 'A1'], plane: 'plane:["A","B","B1"]' }, []],
  [{ kind: 'source.admit', source: 'definition.K' }, []],
  [
    { kind: 'incidence.affine', point: 'K', carrier: { kind: 'plane', plane: 'plane:["A","B","B1"]' } },
    [
      [26, 0],
      [25, 1],
      [2, 70],
    ],
  ],
  [{ kind: 'section.noncollinear', cycle: ['A', 'B', 'B1', 'A1'], triangle: ['A', 'B', 'A1'] }, [[25, 0]]],
  [{ kind: 'section.nonparallel', first: ['A', 'B'], second: ['B', 'A1'], triangle: ['A', 'B', 'A1'] }, [[28, 0]]],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'plane:["A","B","B1"]' },
    [
      [25, 1],
      [25, 2],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A1', 'B'], plane: 'plane:["A","B","B1"]' },
    [
      [2, 70],
      [25, 2],
    ],
  ],
  [{ kind: 'section.direction-contained', line: ['A1', 'B'], plane: 'plane:["A","B","B1"]' }, [[31, 0]]],
  [
    {
      kind: 'construction.parallel-intersection',
      point: '@P',
      through: 'K',
      direction: ['A1', 'B'],
      carrier: ['A', 'B'],
      plane: 'plane:["A","B","B1"]',
    },
    [
      [27, 0],
      [32, 0],
      [30, 0],
      [29, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'A1', carrier: { kind: 'line', line: ['A', 'A1'] } }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'A1'] } }, []],
  [
    { kind: 'incidence.affine', point: 'K', carrier: { kind: 'line', line: ['A', 'A1'] } },
    [
      [26, 0],
      [35, 0],
      [34, 0],
    ],
  ],
  [
    { kind: 'section.thales', apex: 'A', first: ['A1', 'B'], second: ['K', '@P'] },
    [
      [28, 0],
      [36, 0],
      [33, 0],
      [33, 1],
      [26, 0],
    ],
  ],
  [
    { kind: 'incidence.affine', point: '@P', carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' } },
    [
      [37, 0],
      [1, 0],
      [24, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['B', 'C'], plane: 'plane:["A","B","C"]' },
    [
      [24, 0],
      [18, 0],
    ],
  ],
  [
    {
      kind: 'construction.parallel-intersection',
      point: '@Q',
      through: '@P',
      direction: ['A', 'C'],
      carrier: ['B', 'C'],
      plane: 'plane:["A","B","C"]',
    },
    [
      [38, 0],
      [20, 0],
      [39, 0],
      [23, 0],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@Q', line: ['B', 'C'], plane: 'plane:["B","C","C1"]' },
    [
      [40, 0],
      [17, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['B', 'C1'], plane: 'plane:["B","C","C1"]' },
    [
      [16, 1],
      [16, 3],
    ],
  ],
  [{ kind: 'section.direction-contained', line: ['B', 'C1'], plane: 'plane:["B","C","C1"]' }, [[42, 0]]],
  [{ kind: 'section.noncollinear', cycle: ['B', 'C', 'C1', 'B1'], triangle: ['B', 'C', 'C1'] }, [[16, 0]]],
  [{ kind: 'section.nonparallel', first: ['B', 'C1'], second: ['C', 'C1'], triangle: ['B', 'C', 'C1'] }, [[44, 0]]],
  [
    { kind: 'incidence.line-in-plane', line: ['C', 'C1'], plane: 'plane:["B","C","C1"]' },
    [
      [16, 2],
      [16, 3],
    ],
  ],
  [
    {
      kind: 'construction.parallel-intersection',
      point: '@R',
      through: '@Q',
      direction: ['B', 'C1'],
      carrier: ['C', 'C1'],
      plane: 'plane:["B","C","C1"]',
    },
    [
      [41, 0],
      [43, 0],
      [46, 0],
      [45, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', 'C1'], plane: 'plane:["C","D","D1"]' },
    [
      [12, 1],
      [2, 80],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@R', line: ['C', 'C1'], plane: 'plane:["C","D","D1"]' },
    [
      [47, 0],
      [48, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', 'D1'], plane: 'plane:["C","D","D1"]' },
    [
      [12, 1],
      [12, 3],
    ],
  ],
  [{ kind: 'section.direction-contained', line: ['C', 'D1'], plane: 'plane:["C","D","D1"]' }, [[50, 0]]],
  [
    {
      kind: 'construction.parallel-intersection',
      point: '@U',
      through: '@R',
      direction: ['C', 'D1'],
      carrier: ['D1', 'C1'],
      plane: 'plane:["C","D","D1"]',
    },
    [
      [49, 0],
      [51, 0],
      [15, 0],
      [14, 0],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@U', line: ['D1', 'C1'], plane: 'plane:["A1","B1","C1"]' },
    [
      [52, 0],
      [11, 0],
    ],
  ],
  [{ kind: 'section.noncollinear', cycle: ['A1', 'B1', 'C1', 'D1'], triangle: ['A1', 'C1', 'D1'] }, [[7, 0]]],
  [{ kind: 'section.nonparallel', first: ['A1', 'C1'], second: ['A1', 'D1'], triangle: ['A1', 'C1', 'D1'] }, [[54, 0]]],
  [
    {
      kind: 'construction.parallel-intersection',
      point: '@V',
      through: '@U',
      direction: ['A1', 'C1'],
      carrier: ['A1', 'D1'],
      plane: 'plane:["A1","B1","C1"]',
    },
    [
      [53, 0],
      [9, 0],
      [10, 0],
      [55, 0],
    ],
  ],
  [{ kind: 'construction.foot-line', point: '@V', line: ['A', 'D'], foot: '@V0' }, [[56, 0]]],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'D'], plane: 'plane:["A","A1","D"]' },
    [
      [4, 2],
      [4, 1],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@V0', line: ['A', 'D'], plane: 'plane:["A","A1","D"]' },
    [
      [57, 1],
      [58, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A1', 'D1'], plane: 'plane:["A","A1","D"]' },
    [
      [4, 3],
      [2, 85],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@V', line: ['A1', 'D1'], plane: 'plane:["A","A1","D"]' },
    [
      [56, 0],
      [60, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['@V', '@V0'], plane: 'plane:["A","A1","D"]' },
    [
      [61, 0],
      [59, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [1, 0],
      [2, 60],
    ],
  ],
  [
    { kind: 'incidence.definition', point: '@V0', carrier: { kind: 'line', line: ['@V', '@V0'] } },
    [
      [56, 0],
      [57, 0],
    ],
  ],
  [
    {
      kind: 'perpendicular.plane-section',
      first: 'plane:["A","A1","D"]',
      second: 'plane:["A","B","C"]',
      edge: ['A', 'D'],
      line: ['@V', '@V0'],
      at: '@V0',
    },
    [
      [6, 0],
      [58, 0],
      [63, 0],
      [62, 0],
      [57, 2],
      [57, 1],
      [64, 0],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@V0', line: ['A', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [57, 1],
      [63, 0],
    ],
  ],
  [
    { kind: 'projection.foot-plane', point: '@V', foot: '@V0', plane: 'plane:["A","B","C"]' },
    [
      [66, 0],
      [65, 0],
    ],
  ],
  [
    { kind: 'projection.foot-plane', point: 'D1', foot: 'D', plane: 'plane:["A","B","C"]' },
    [
      [2, 60],
      [2, 64],
    ],
  ],
  [
    { kind: 'section.thales', apex: 'B', first: ['A', 'C'], second: ['@P', '@Q'] },
    [
      [22, 0],
      [33, 0],
      [40, 0],
      [40, 1],
      [37, 0],
    ],
  ],
  [
    { kind: 'section.thales', apex: 'C', first: ['B', 'C1'], second: ['@Q', '@R'] },
    [
      [44, 0],
      [40, 0],
      [47, 0],
      [47, 1],
      [69, 0],
    ],
  ],
  [
    { kind: 'section.thales', apex: 'C1', first: ['C', 'D1'], second: ['@R', '@U'] },
    [
      [13, 0],
      [47, 0],
      [52, 0],
      [52, 1],
      [70, 0],
    ],
  ],
  [
    { kind: 'section.thales', apex: 'D1', first: ['C1', 'A1'], second: ['@U', '@V'] },
    [
      [54, 0],
      [52, 0],
      [56, 0],
      [56, 1],
      [71, 0],
    ],
  ],
  [
    {
      kind: 'projection.division',
      point: '@V',
      a: 'D1',
      b: 'A1',
      foot: '@V0',
      firstFoot: 'D',
      secondFoot: 'A',
      plane: 'plane:["A","B","C"]',
    },
    [
      [72, 0],
      [68, 0],
      [3, 0],
      [67, 0],
    ],
  ],
  [
    { kind: 'metric.division-length', point: '@V0', a: 'D', b: 'A' },
    [
      [73, 0],
      [0, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['A', 'D'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['D', '@V0'], second: ['A', 'D'] },
    [
      [75, 0],
      [57, 1],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['C', 'D'] } }, []],
  [{ kind: 'construction.foot-line', point: '@U', line: ['C', 'D'], foot: '@U0' }, [[52, 0]]],
  [
    { kind: 'parallel.on-line', first: ['D', '@U0'], second: ['C', 'D'] },
    [
      [77, 0],
      [78, 1],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['C', 'D'], second: ['D', '@U0'], normal: ['A', 'D'] },
    [
      [79, 0],
      [2, 45],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['A', 'D'], second: ['D', '@V0'], normal: ['D', '@U0'] },
    [
      [76, 0],
      [80, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'figure.edge.["C","D"]' }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['C', 'D'], plane: 'plane:["C","D","D1"]' },
    [
      [12, 1],
      [12, 2],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@U0', line: ['C', 'D'], plane: 'plane:["C","D","D1"]' },
    [
      [78, 1],
      [83, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['@U', '@U0'], plane: 'plane:["C","D","D1"]' },
    [
      [52, 2],
      [84, 0],
    ],
  ],
  [
    { kind: 'incidence.definition', point: '@U0', carrier: { kind: 'line', line: ['@U', '@U0'] } },
    [
      [52, 0],
      [78, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['C', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [18, 0],
      [2, 60],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['D', 'D1'], plane: 'plane:["C","D","D1"]' },
    [
      [12, 2],
      [12, 3],
    ],
  ],
  [
    { kind: 'perpendicular.planes', first: 'plane:["C","D","D1"]', second: 'plane:["A","B","C"]', line: ['D', 'D1'] },
    [
      [88, 0],
      [2, 64],
    ],
  ],
  [
    {
      kind: 'perpendicular.plane-section',
      first: 'plane:["C","D","D1"]',
      second: 'plane:["A","B","C"]',
      edge: ['C', 'D'],
      line: ['@U', '@U0'],
      at: '@U0',
    },
    [
      [89, 0],
      [83, 0],
      [87, 0],
      [85, 0],
      [78, 2],
      [78, 1],
      [86, 0],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@U0', line: ['C', 'D'], plane: 'plane:["A","B","C"]' },
    [
      [78, 1],
      [87, 0],
    ],
  ],
  [
    { kind: 'projection.foot-plane', point: '@U', foot: '@U0', plane: 'plane:["A","B","C"]' },
    [
      [91, 0],
      [90, 0],
    ],
  ],
  [
    { kind: 'projection.foot-plane', point: 'C1', foot: 'C', plane: 'plane:["A","B","C"]' },
    [
      [18, 0],
      [2, 63],
    ],
  ],
  [
    {
      kind: 'projection.division',
      point: '@U',
      a: 'C1',
      b: 'D1',
      foot: '@U0',
      firstFoot: 'C',
      secondFoot: 'D',
      plane: 'plane:["A","B","C"]',
    },
    [
      [71, 0],
      [93, 0],
      [68, 0],
      [92, 0],
    ],
  ],
  [
    { kind: 'metric.division-length', point: '@U0', a: 'C', b: 'D' },
    [
      [94, 0],
      [82, 0],
    ],
  ],
  [
    { kind: 'area.right-triangle', triangle: ['@U0', 'D', '@V0'], rightVertex: 'D' },
    [
      [81, 0],
      [95, 1],
      [74, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'figure.edge.["B","C"]' }, []],
  [
    { kind: 'metric.division-length', point: '@Q', a: 'B', b: 'C' },
    [
      [69, 0],
      [97, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['B', 'C'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['B', '@Q'], second: ['B', 'C'] },
    [
      [99, 0],
      [40, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['A', 'B'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['B', '@P'], second: ['A', 'B'] },
    [
      [101, 0],
      [33, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['A', 'B'], second: ['B', '@P'], normal: ['B', 'C'] },
    [
      [102, 0],
      [2, 39],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['B', 'C'], second: ['B', '@Q'], normal: ['B', '@P'] },
    [
      [100, 0],
      [103, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'figure.edge.["A","B"]' }, []],
  [
    { kind: 'metric.division-length', point: '@P', a: 'A', b: 'B' },
    [
      [37, 0],
      [105, 0],
    ],
  ],
  [
    { kind: 'area.right-triangle', triangle: ['@P', 'B', '@Q'], rightVertex: 'B' },
    [
      [104, 0],
      [106, 1],
      [98, 0],
    ],
  ],
  [
    { kind: 'section.shape', cycle: ['A', 'B', 'C', 'D'], property: 'parallelogram' },
    [
      [21, 0],
      [2, 1],
      [2, 13],
    ],
  ],
  [
    { kind: 'section.shape', cycle: ['A', 'B', 'C', 'D'], property: 'rectangle' },
    [
      [21, 0],
      [108, 0],
      [2, 36],
    ],
  ],
  [
    { kind: 'section.area-rectangle', cycle: ['A', 'B', 'C', 'D'] },
    [
      [109, 0],
      [105, 0],
      [97, 0],
    ],
  ],
  [
    {
      kind: 'section.area-corner-cuts',
      rectangle: ['A', 'B', 'C', 'D'],
      outline: ['A', '@P', '@Q', 'C', '@U0', '@V0'],
      cuts: [
        { corner: 1, incoming: '@P', outgoing: '@Q' },
        { corner: 3, incoming: '@U0', outgoing: '@V0' },
      ],
    },
    [
      [109, 0],
      [110, 0],
      [37, 0],
      [69, 0],
      [94, 0],
      [73, 0],
      [107, 0],
      [96, 0],
    ],
  ],
  [{ kind: 'section.plane-definition', plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}' }, []],
  [
    {
      kind: 'section.parallel-membership',
      point: '@P',
      through: 'K',
      direction: ['A1', 'B'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [112, 0],
      [33, 1],
      [112, 1],
    ],
  ],
  [{ kind: 'section.parallelogram', cycle: ['A', 'A1', 'C1', 'C'] }, [[2, 26]]],
  [
    {
      kind: 'section.direction-transfer',
      line: ['A', 'C'],
      reference: ['A1', 'C1'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [114, 3],
      [112, 2],
    ],
  ],
  [
    {
      kind: 'section.parallel-membership',
      point: '@Q',
      through: '@P',
      direction: ['A', 'C'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [113, 0],
      [40, 1],
      [115, 0],
    ],
  ],
  [
    {
      kind: 'section.parallel-membership',
      point: '@R',
      through: '@Q',
      direction: ['B', 'C1'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [116, 0],
      [47, 1],
      [112, 3],
    ],
  ],
  [{ kind: 'section.parallelogram', cycle: ['A', 'B', 'C1', 'D1'] }, [[2, 4]]],
  [
    {
      kind: 'section.direction-transfer',
      line: ['A', 'D1'],
      reference: ['B', 'C1'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [118, 3],
      [112, 3],
    ],
  ],
  [{ kind: 'section.noncollinear', cycle: ['D', 'A', 'A1', 'D1'], triangle: ['A', 'A1', 'D1'] }, [[4, 0]]],
  [
    { kind: 'section.thales-converse', apex: 'A1', first: ['A', 'D1'], second: ['K', '@V'] },
    [
      [120, 0],
      [26, 0],
      [72, 0],
    ],
  ],
  [
    {
      kind: 'section.parallel-membership',
      point: '@V',
      through: 'K',
      direction: ['A', 'D1'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [112, 0],
      [121, 0],
      [119, 0],
    ],
  ],
  [{ kind: 'section.parallelogram', cycle: ['A1', 'D1', 'C', 'B'] }, [[2, 18]]],
  [
    {
      kind: 'section.direction-transfer',
      line: ['D1', 'C'],
      reference: ['A1', 'B'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [123, 3],
      [112, 1],
    ],
  ],
  [
    {
      kind: 'section.parallel-membership',
      point: '@U',
      through: '@R',
      direction: ['C', 'D1'],
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
    },
    [
      [117, 0],
      [52, 1],
      [124, 0],
    ],
  ],
  [
    { kind: 'parallel.on-line', first: ['A', 'K'], second: ['A', 'A1'] },
    [
      [35, 0],
      [36, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['A', 'A1'], second: ['A', 'K'], normal: ['A', 'D'] },
    [
      [126, 0],
      [2, 38],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'D'] } }, []],
  [{ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'B'] } }, []],
  [
    { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'plane:["A","B","C"]' },
    [
      [1, 0],
      [24, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['A', 'A1'], second: ['A', 'K'], normal: ['A', 'B'] },
    [
      [126, 0],
      [2, 37],
    ],
  ],
  [
    {
      kind: 'perpendicular.two-directions',
      line: ['A', 'K'],
      first: ['A', 'B'],
      second: ['A', 'D'],
      plane: 'plane:["A","B","C"]',
      intersection: 'A',
    },
    [
      [131, 0],
      [127, 0],
      [130, 0],
      [63, 0],
      [129, 0],
      [128, 0],
    ],
  ],
  [
    { kind: 'projection.foot-plane', point: 'K', foot: 'A', plane: 'plane:["A","B","C"]' },
    [
      [1, 0],
      [132, 0],
    ],
  ],
  [{ kind: 'position.native-outside', point: 'A1', plane: 'plane:["A","B","C"]', face: ['A', 'B', 'C', 'D'] }, []],
  [
    { kind: 'position.division-outside', point: 'K', a: 'A', b: 'A1', plane: 'plane:["A","B","C"]' },
    [
      [26, 0],
      [1, 0],
      [134, 0],
    ],
  ],
  [
    { kind: 'incidence.noncollinear-plane', triangle: ['@P', '@Q', 'K'], plane: 'plane:["A","B","C"]' },
    [
      [38, 0],
      [40, 2],
      [135, 0],
    ],
  ],
  [
    {
      kind: 'section.boundary',
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
      cycle: ['K', '@P', '@Q', '@R', '@U', '@V'],
      placements: [
        { point: '@V', edge: ['A1', 'D1'] },
        { point: '@P', edge: ['A', 'B'] },
        { point: '@Q', edge: ['B', 'C'] },
        { point: '@U', edge: ['D1', 'C1'] },
        { point: '@R', edge: ['C', 'C1'] },
        { point: 'K', edge: ['A', 'A1'] },
      ],
      faces: [
        ['A', 'B', 'B1', 'A1'],
        ['A', 'B', 'C', 'D'],
        ['B', 'C', 'C1', 'B1'],
        ['C', 'D', 'D1', 'C1'],
        ['A1', 'B1', 'C1', 'D1'],
        ['D', 'A', 'A1', 'D1'],
      ],
    },
    [
      [112, 0],
      [113, 0],
      [116, 0],
      [117, 0],
      [125, 0],
      [122, 0],
      [26, 0],
      [37, 0],
      [69, 0],
      [70, 0],
      [71, 0],
      [72, 0],
      [136, 0],
    ],
  ],
  [
    { kind: 'construction.foot-line', point: 'A', line: ['@P', '@Q'], foot: '@H' },
    [
      [33, 0],
      [40, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['@P', '@Q'], plane: 'plane:["A","B","C"]' },
    [
      [38, 0],
      [40, 2],
    ],
  ],
  [
    { kind: 'perpendicular.three', point: 'K', projection: 'A', foot: '@H', plane: 'plane:["A","B","C"]', line: ['@P', '@Q'] },
    [
      [133, 0],
      [1, 0],
      [139, 0],
      [138, 0],
    ],
  ],
  [
    { kind: 'metric.pythagoras', at: 'B', a: '@Q', b: '@P' },
    [
      [104, 0],
      [98, 0],
      [106, 1],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['B', 'C'], second: ['B', '@Q'], normal: ['A', 'B'] },
    [
      [100, 0],
      [2, 39],
    ],
  ],
  [
    { kind: 'metric.pythagoras', at: 'B', a: '@Q', b: 'A' },
    [
      [142, 0],
      [98, 0],
      [105, 0],
    ],
  ],
  [
    { kind: 'metric.foot-line-lengths', point: 'A', a: '@P', b: '@Q', foot: '@H' },
    [
      [138, 0],
      [141, 0],
      [106, 0],
      [143, 0],
    ],
  ],
  [{ kind: 'source.admit', source: 'figure.edge.["A","A1"]' }, []],
  [
    { kind: 'metric.division-length', point: 'K', a: 'A', b: 'A1' },
    [
      [26, 0],
      [145, 0],
    ],
  ],
  [
    { kind: 'incidence.point-on-contained-line', point: '@H', line: ['@P', '@Q'], plane: 'plane:["A","B","C"]' },
    [
      [138, 1],
      [139, 0],
    ],
  ],
  [
    { kind: 'incidence.line-in-plane', line: ['A', '@H'], plane: 'plane:["A","B","C"]' },
    [
      [1, 0],
      [147, 0],
    ],
  ],
  [
    { kind: 'perpendicular.plane-direction', normal: ['A', 'K'], line: ['A', '@H'], plane: 'plane:["A","B","C"]' },
    [
      [132, 0],
      [148, 0],
    ],
  ],
  [
    { kind: 'angle.right-ratio', at: '@H', a: 'A', b: 'K', right: 'A' },
    [
      [149, 0],
      [146, 0],
      [144, 1],
    ],
  ],
  [
    { kind: 'angle.linear-dihedral', edge: ['@P', '@Q'], first: 'K', second: 'A', firstFoot: '@H', secondFoot: '@H', translated: 'A' },
    [
      [138, 1],
      [140, 1],
      [138, 1],
      [138, 2],
      [150, 0],
    ],
  ],
  [
    {
      kind: 'angle.planes',
      first: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
      second: 'plane:["A","B","C"]',
      edge: ['@P', '@Q'],
      firstSide: 'K',
      secondSide: 'A',
    },
    [
      [113, 0],
      [116, 0],
      [38, 0],
      [40, 2],
      [112, 0],
      [1, 0],
      [151, 0],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['C', 'D'] } }, []],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['C', 'C1'] } }, []],
  [
    { kind: 'parallel.on-line', first: ['C', '@R'], second: ['C', 'C1'] },
    [
      [154, 0],
      [47, 0],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['C', 'C1'], second: ['C', '@R'], normal: ['B', 'C'] },
    [
      [155, 0],
      [2, 44],
    ],
  ],
  [
    { kind: 'parallel.perpendicular-transfer', first: ['C', 'C1'], second: ['C', '@R'], normal: ['C', 'D'] },
    [
      [155, 0],
      [2, 43],
    ],
  ],
  [{ kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['B', 'C'] } }, []],
  [
    {
      kind: 'perpendicular.two-directions',
      line: ['C', '@R'],
      first: ['B', 'C'],
      second: ['C', 'D'],
      plane: 'plane:["A","B","C"]',
      intersection: 'C',
    },
    [
      [156, 0],
      [157, 0],
      [39, 0],
      [87, 0],
      [158, 0],
      [153, 0],
    ],
  ],
  [
    { kind: 'projection.foot-plane', point: '@R', foot: 'C', plane: 'plane:["A","B","C"]' },
    [
      [18, 0],
      [159, 0],
    ],
  ],
  [
    {
      kind: 'section.area-projection',
      cycle: ['K', '@P', '@Q', '@R', '@U', '@V'],
      projected: ['A', '@P', '@Q', 'C', '@U0', '@V0'],
      first: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
      second: 'plane:["A","B","C"]',
    },
    [
      [137, 1],
      [111, 0],
      [112, 0],
      [1, 0],
      [113, 0],
      [38, 0],
      [116, 0],
      [40, 2],
      [117, 0],
      [18, 0],
      [125, 0],
      [91, 0],
      [122, 0],
      [66, 0],
      [133, 0],
      [160, 0],
      [92, 0],
      [67, 0],
      [111, 1],
      [152, 0],
    ],
  ],
  [
    {
      kind: 'section.area-goal',
      plane: 'plane:{"form":"parallel-plane","point":"K","reference":["A1","B","C1"]}',
      cycle: ['K', '@P', '@Q', '@R', '@U', '@V'],
    },
    [
      [137, 0],
      [161, 0],
    ],
  ],
];
