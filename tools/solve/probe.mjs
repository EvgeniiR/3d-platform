// Diagnostic probe: solves 31 task-book problems and their one-step neighbours (another ratio, another face,
// a plane through an authored point, a non-canonical foot) with the synthetic and coordinate methods.
// One line per case, with the refusal reason; not a gate and never a baseline. Takes about a minute.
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
    let solved = 0;
    for (const task of CASES) {
      const t0 = performance.now();
      let snap;
      try {
        snap = collectCorpus([task], undefined, ['synthetic', 'coordinate']);
      } catch (e) {
        console.log(`${task.id} | ERROR ${e.message}`);
        continue;
      }
      const ms = Math.round(performance.now() - t0);
      const syn = snap.records.find((r) => r.method === 'synthetic');
      const coo = snap.records.find((r) => r.method === 'coordinate');
      const ans = coo && coo.status === 'ok' ? (coo.answer.text ?? coo.answer.tex) : `${coo?.status} ${coo?.reason ?? ''}`;
      if (syn?.status === 'ok') {
        solved += 1;
        console.log(`${task.id} | OK ${syn.steps.length} steps ${ms}ms | ${syn.answer.tex} | ${syn.steps.map((s) => s.title).join(' / ')}`);
      } else {
        const reason = String(syn?.reason ?? 'no synthetic record')
          .replace(/\s+/g, ' ')
          .slice(0, 160);
        console.log(`${task.id} | REFUSED ${ms}ms | answer(coordinate)=${ans} | ${reason}`);
      }
    }
    console.log(`solved ${solved} of ${CASES.length} by the synthetic method`);
  } finally {
    if (server) await server.close();
  }
}
