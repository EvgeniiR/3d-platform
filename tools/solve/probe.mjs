// Diagnostic probe: solves 31 task-book problems and their one-step neighbours (another ratio, another face,
// a plane through an authored point, a non-canonical foot) with the synthetic and coordinate methods.
// A second group derives perturbed copies of those cases mechanically (renamed and reordered points, an
// irrelevant authored point, another ratio or a ratio endpoint, an equivalent pyramid given) and compares each
// outcome with its original's. One line per case, with the refusal reason; not a gate and never a baseline.
// Takes about two minutes.
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const usage = 'Usage: npm run solve:probe';
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log(usage);
} else if (args.length) {
  console.error(usage);
  process.exitCode = 2;
} else {
  const mid = (name, a, b) => ({ name, def: { kind: 'midpoint', a, b } });
  const ratio = (name, a, b, m, n) => ({ name, def: { kind: 'ratio', a, b, m, n } });
  const box = { id: 'box', params: { a: '3', b: '4', c: '12' } };
  const cube = { id: 'cube', params: { a: '6' } };
  const prism3 = { id: 'prism', params: { n: '3', a: '6', h: '8', origin: 'vertex' } };
  const prism6 = { id: 'prism', params: { n: '6', a: '4', h: '3', origin: 'vertex' } };
  const pyr4 = { id: 'pyramid', params: { n: '4', a: '6', h: '4', origin: 'center' } };
  const pyr4edge = { id: 'pyramid', params: { n: '4', a: '6', heightMode: 'lateral-edge', lateralEdge: '√34', origin: 'center' } };
  const T = (id, template, kind, slots, extras = []) => ({ id, title: id, statement: id, template, kind, slots, extras });
  const CASES = [
    // a cube with three authored midpoints and its neighbours
    T('user-cube-KN-MDD1', cube, 'angle-line-plane', { line: ['K', 'N'], plane: ['M', 'D', 'D1'] }, [
      mid('K', 'B', 'B1'),
      mid('N', 'A', 'A1'),
      mid('M', 'B', 'C'),
    ]),
    T('user-var-M-ratio-1-2', cube, 'angle-line-plane', { line: ['K', 'N'], plane: ['M', 'D', 'D1'] }, [
      mid('K', 'B', 'B1'),
      mid('N', 'A', 'A1'),
      ratio('M', 'B', 'C', '1', '2'),
    ]),
    T('user-var-AB-MDD1', cube, 'angle-line-plane', { line: ['A', 'B'], plane: ['M', 'D', 'D1'] }, [mid('M', 'B', 'C')]),
    T('user-var-DC-MDD1', cube, 'angle-line-plane', { line: ['D', 'C'], plane: ['M', 'D', 'D1'] }, [mid('M', 'B', 'C')]),
    T('user-var-KN-ABC', cube, 'angle-line-plane', { line: ['K', 'N'], plane: ['A', 'B', 'C'] }, [
      mid('K', 'B', 'B1'),
      mid('N', 'A', 'A1'),
    ]),
    // controls from the task book
    T('ctl-box-midpoint-base', box, 'angle-line-plane', { line: ['A', 'M'], plane: ['A', 'B', 'C'] }, [mid('M', 'B', 'B1')]),
    T('ctl-box-A-to-BDA1', box, 'distance-point-plane', { point: ['A'], plane: ['B', 'D', 'A1'] }),
    T('ctl-pyr4-dihedral-base', pyr4, 'dihedral-edge', { edge: ['A', 'B'], p1: ['S'], p2: ['C'] }),
    T('ctl-prism3-quarter-edge', prism3, 'angle-line-plane', { line: ['A', 'M'], plane: ['A', 'B', 'C'] }, [
      ratio('M', 'C', 'C1', '1', '3'),
    ]),
    // one step left
    T('p1-box-ratio-2-5-base', box, 'angle-line-plane', { line: ['A', 'M'], plane: ['A', 'B', 'C'] }, [ratio('M', 'B', 'B1', '2', '5')]),
    T('p2-box-midpoint-lateral-face', box, 'angle-line-plane', { line: ['A', 'M'], plane: ['B', 'C', 'C1'] }, [mid('M', 'B', 'B1')]),
    T('p3-box-midpoint-diagonal-plane', box, 'angle-line-plane', { line: ['A', 'M'], plane: ['B', 'D', 'D1'] }, [mid('M', 'B', 'B1')]),
    T('p4-box-A-to-BDK', box, 'distance-point-plane', { point: ['A'], plane: ['B', 'D', 'K'] }, [ratio('K', 'A', 'A1', '1', '2')]),
    T('p5-box-M-to-BDA1', box, 'distance-point-plane', { point: ['M'], plane: ['B', 'D', 'A1'] }, [mid('M', 'C', 'C1')]),
    T('p6-cube-AC-BDA1', cube, 'angle-line-plane', { line: ['A', 'C'], plane: ['B', 'D', 'A1'] }),
    T('p7-cube-AC-BA1C1-zero', cube, 'angle-line-plane', { line: ['A', 'C'], plane: ['B', 'A1', 'C1'] }),
    T('p8-cube-skew-AC-BD1', cube, 'distance-skew-lines', { l1: ['A', 'C'], l2: ['B', 'D1'] }),
    T('p9-pyr4-lateral-vs-lateral', pyr4, 'angle-planes', { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'C'] }),
    T('p10-pyr4-opposite-faces', pyr4, 'angle-planes', { plane1: ['S', 'A', 'B'], plane2: ['S', 'C', 'D'] }),
    T('p11-pyr4-BM-base', pyr4, 'angle-line-plane', { line: ['B', 'M'], plane: ['A', 'B', 'C'] }, [mid('M', 'S', 'C')]),
    T('p12-pyr4-K-to-SAB', pyr4, 'distance-point-plane', { point: ['K'], plane: ['S', 'A', 'B'] }, [ratio('K', 'S', 'C', '1', '2')]),
    T('p13-pyr4-dihedral-edge-mode', pyr4edge, 'dihedral-edge', { edge: ['A', 'B'], p1: ['S'], p2: ['C'] }),
    T('p14-pyr4-M-to-base', pyr4, 'distance-point-plane', { point: ['M'], plane: ['A', 'B', 'C'] }, [ratio('M', 'S', 'A', '1', '2')]),
    T('p15-prism3-section-vs-base', prism3, 'angle-planes', { plane1: ['A', 'B1', 'C1'], plane2: ['A', 'B', 'C'] }),
    T('p16-prism3-AM-lateral', prism3, 'angle-line-plane', { line: ['A', 'M'], plane: ['B', 'C', 'C1'] }, [
      ratio('M', 'C', 'C1', '1', '3'),
    ]),
    T('p17-prism6-AC1-base', prism6, 'angle-line-plane', { line: ['A', 'C1'], plane: ['A', 'B', 'C'] }),
    T('p18-prism6-ACC1-vs-base', prism6, 'angle-planes', { plane1: ['A', 'C', 'C1'], plane2: ['A', 'B', 'C'] }),
    T('p19-prism6-AB1-vs-CD1', prism6, 'angle-lines', { l1: ['A', 'B1'], l2: ['C', 'D1'] }),
    T('p20-cube-MN-vs-base', cube, 'angle-line-plane', { line: ['M', 'N'], plane: ['A', 'B', 'C'] }, [
      mid('M', 'A', 'B1'),
      mid('N', 'C', 'D1'),
    ]),
    T('p21-box-two-ratios-skew', box, 'distance-skew-lines', { l1: ['A', 'M'], l2: ['B', 'N'] }, [
      ratio('M', 'C', 'C1', '1', '1'),
      ratio('N', 'D', 'D1', '1', '2'),
    ]),
    T('p22-parallelepiped-default', { id: 'parallelepiped', params: {} }, 'angle-lines', { l1: ['A', 'C'], l2: ['B', 'D'] }),
  ];

  // Perturbations, derived from the cases above. Each keeps the question; `sameAnswer` says the answer must not change.
  const EDGES = {
    box: ['A-B', 'B-C', 'C-D', 'D-A', 'A1-B1', 'B1-C1', 'C1-D1', 'D1-A1', 'A-A1', 'B-B1', 'C-C1', 'D-D1'],
    cube: ['A-B', 'B-C', 'C-D', 'D-A', 'A1-B1', 'B1-C1', 'C1-D1', 'D1-A1', 'A-A1', 'B-B1', 'C-C1', 'D-D1'],
    pyramid: ['A-B', 'B-C', 'C-D', 'D-A', 'S-A', 'S-B', 'S-C', 'S-D'],
    prism3: ['A-B', 'B-C', 'C-A', 'A1-B1', 'B1-C1', 'C1-A1', 'A-A1', 'B-B1', 'C-C1'],
    prism6: [
      'A-B',
      'B-C',
      'C-D',
      'D-E',
      'E-F',
      'F-A',
      'A1-B1',
      'B1-C1',
      'C1-D1',
      'D1-E1',
      'E1-F1',
      'F1-A1',
      'A-A1',
      'B-B1',
      'C-C1',
      'D-D1',
      'E-E1',
      'F-F1',
    ],
  };
  const edgesOf = (task) => {
    const { id, params } = task.template;
    if (id === 'prism') return EDGES[params.n === '6' ? 'prism6' : 'prism3'];
    return EDGES[id] ?? null;
  };
  const authored = (task) => task.extras.map((x) => x.name);
  const renameMap = (task, pool) => Object.fromEntries(authored(task).map((name, i) => [name, pool[i % pool.length]]));
  const rename = (task, pool) => {
    const map = renameMap(task, pool);
    const re = (n) => map[n] ?? n;
    return {
      ...task,
      slots: Object.fromEntries(Object.entries(task.slots).map(([k, v]) => [k, v.map(re)])),
      extras: task.extras.map((x) => ({ ...x, name: re(x.name), def: { ...x.def } })),
    };
  };
  // [M, D, D1] -> [D1, M, D]; a pair swaps; a one-point slot is unchanged
  const reorder = (task) => ({
    ...task,
    slots: Object.fromEntries(Object.entries(task.slots).map(([k, v]) => [k, v.length > 1 ? [v[v.length - 1], ...v.slice(0, -1)] : v])),
  });
  const addPoints = (task, count) => {
    const edges = edgesOf(task);
    const used = new Set([...Object.values(task.slots).flat(), ...task.extras.flatMap((x) => [x.def.a, x.def.b])]);
    const free = edges.filter((e) => e.split('-').every((v) => !used.has(v)));
    const pick = [...free, ...edges.filter((e) => !free.includes(e))].slice(0, count);
    const extras = pick.map((e, i) => {
      const [a, b] = e.split('-');
      return i === 0 ? mid('P', a, b) : ratio('Q', a, b, '1', '3');
    });
    return { ...task, extras: [...task.extras, ...extras] };
  };
  const mapDivision = (task, change) => {
    const index = task.extras.findIndex((x) => x.def.kind === 'ratio' || x.def.kind === 'midpoint');
    if (index < 0) return null;
    const extras = task.extras.map((x, i) => (i === index ? change(x) : x));
    return { ...task, extras };
  };
  // another ratio: a midpoint becomes the ratio 1 : 1, a ratio m : n becomes (m+1) : (n+1) with the sum kept different
  const otherRatio = (task) =>
    mapDivision(task, (x) =>
      x.def.kind === 'midpoint'
        ? ratio(x.name, x.def.a, x.def.b, '1', '1')
        : ratio(x.name, x.def.a, x.def.b, String(Number(x.def.m) + 1), String(Number(x.def.n) + 1)),
    );
  // the division point coincides with the first end of its segment
  const endpoint = (task) => mapDivision(task, (x) => ratio(x.name, x.def.a, x.def.b, '0', '1'));
  const pyramidGiven = (task, mode) => {
    const { id, params } = task.template;
    if (id !== 'pyramid') return null;
    const base = { n: params.n, a: params.a, origin: params.origin };
    if (mode === 'lateral-edge')
      return params.heightMode === 'lateral-edge'
        ? null
        : { ...task, template: { id, params: { ...base, heightMode: 'lateral-edge', lateralEdge: '√34' } } };
    if (mode === 'apothem')
      return params.heightMode === 'apothem'
        ? null
        : { ...task, template: { id, params: { ...base, heightMode: 'apothem', apothem: '5' } } };
    return params.heightMode ? { ...task, template: { id, params: { ...base, h: '4' } } } : null;
  };
  // [label, sameAnswer, derive]; the schedule below gives each original one rotating perturbation plus its pyramid givens
  const KINDS = [
    ['rename', true, (t) => (t.extras.length ? rename(t, ['P', 'Q', 'R']) : null)],
    ['reorder', true, reorder],
    ['extra-point', true, (t) => (edgesOf(t) ? addPoints(t, 1) : null)],
    ['other-ratio', false, otherRatio],
    ['rename-solver-letters', true, (t) => (t.extras.length ? rename(t, ['H', 'O', 'T']) : null)],
    ['two-extra-points', true, (t) => (edgesOf(t) ? addPoints(t, 2) : null)],
    ['ratio-endpoint', false, endpoint],
  ];
  const PYRAMID_MODES = [
    ['height-to-lateral-edge', 'lateral-edge'],
    ['height-to-apothem', 'apothem'],
  ];
  const perturbations = [];
  CASES.forEach((task, index) => {
    for (let k = 0; k < KINDS.length; k += 1) {
      const [label, sameAnswer, derive] = KINDS[(index + k) % KINDS.length];
      const derived = derive(task);
      if (!derived) continue;
      perturbations.push({ original: task, label, sameAnswer, task: { ...derived, id: `${task.id}~${label}` } });
      break;
    }
    if (task.template.id === 'pyramid' && task.kind !== 'angle-lines') {
      const [label, mode] = PYRAMID_MODES[index % PYRAMID_MODES.length];
      const derived = pyramidGiven(task, mode) ?? pyramidGiven(task, 'height');
      if (derived) perturbations.push({ original: task, label, sameAnswer: true, task: { ...derived, id: `${task.id}~${label}` } });
    }
  });

  let server;
  try {
    server = await createServer({
      configFile: false,
      root: fileURLToPath(new URL('../../', import.meta.url)),
      server: { middlewareMode: true, watch: null, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      appType: 'custom',
      logLevel: 'silent',
    });
    const { collectCorpus } = await server.ssrLoadModule('/src/solve/bench/corpus.ts');
    const run = (task) => {
      const t0 = performance.now();
      let snap;
      try {
        snap = collectCorpus([task], undefined, ['synthetic', 'coordinate']);
      } catch (e) {
        return { error: e.message };
      }
      const ms = Math.round(performance.now() - t0);
      const syn = snap.records.find((r) => r.method === 'synthetic');
      const coo = snap.records.find((r) => r.method === 'coordinate');
      return { ms, syn, coo, ok: syn?.status === 'ok' };
    };
    const reasonOf = (syn) =>
      String(syn?.reason ?? 'no synthetic record')
        .replace(/\s+/g, ' ')
        .slice(0, 160);
    const answerOf = (coo) => (coo && coo.status === 'ok' ? (coo.answer.text ?? coo.answer.tex) : `${coo?.status} ${coo?.reason ?? ''}`);
    const results = new Map();
    let solved = 0;
    for (const task of CASES) {
      const r = run(task);
      results.set(task.id, r);
      if (r.error) {
        console.log(`${task.id} | ERROR ${r.error}`);
        continue;
      }
      if (r.ok) {
        solved += 1;
        console.log(
          `${task.id} | OK ${r.syn.steps.length} steps ${r.ms}ms | ${r.syn.answer.tex} | ${r.syn.steps.map((s) => s.title).join(' / ')}`,
        );
      } else {
        console.log(`${task.id} | REFUSED ${r.ms}ms | answer(coordinate)=${answerOf(r.coo)} | ${reasonOf(r.syn)}`);
      }
    }
    console.log(`solved ${solved} of ${CASES.length} by the synthetic method`);

    // second group, counted separately: a perturbed copy is consistent when it ends as its original does
    // (solved or refused) and, for a perturbation that keeps the answer, with the same answer
    console.log('--- perturbations');
    let perturbedSolved = 0;
    let consistent = 0;
    for (const { original, label, sameAnswer, task } of perturbations) {
      const base = results.get(original.id);
      const r = run(task);
      if (r.error) {
        console.log(`${task.id} | ERROR ${r.error}`);
        continue;
      }
      if (r.ok) perturbedSolved += 1;
      const sameStatus = !base?.error && base.ok === r.ok;
      const answerChanged = sameAnswer && r.ok && base?.ok && r.syn.answer.tex !== base.syn.answer.tex;
      const wrong = r.ok && r.coo?.status === 'ok' && r.syn.answer.tex !== r.coo.answer.tex;
      const same = sameStatus && !answerChanged;
      if (same) consistent += 1;
      const flags = `${same ? 'consistent' : 'INCONSISTENT'}${answerChanged ? ' (answer changed)' : ''}${wrong ? ' (differs from coordinate)' : ''}`;
      const was = base?.ok ? 'OK' : 'refused';
      if (r.ok) console.log(`${task.id} | OK ${r.syn.steps.length} steps ${r.ms}ms | original ${was} | ${flags} | ${r.syn.answer.tex}`);
      else console.log(`${task.id} | REFUSED ${r.ms}ms | original ${was} | ${flags} | ${reasonOf(r.syn)}`);
    }
    console.log(
      `perturbations: solved ${perturbedSolved} of ${perturbations.length}; consistent with original ${consistent} of ${perturbations.length}`,
    );
  } finally {
    if (server) await server.close();
  }
}
