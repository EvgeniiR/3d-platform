import { validateResourceClosureProblem, createResourceClosureOracle, resourceClosureWitnessView } from './resourceClosure';
import { describe, expect, it } from 'vitest';
import {
  QUALIFIED_DEMAND_LIMITS,
  QUALIFIED_DEMAND_METRIC,
  compileQualifiedDemand,
  qualifiedDemandResourceInput,
  inspectQualifiedDemandCompilation,
  inspectQualifiedDemandTable,
  type QualifiedDemand,
  type QualifiedDemandCompilation,
  type QualifiedDemandContext,
  type QualifiedDemandInput,
  type QualifiedExplanationTemplate,
  type QualifiedRawRule,
} from './qualifiedDemand';
import {
  QUALIFIED_WITNESS_LIMITS,
  eraseQualifiedDemandWitness,
  monitorQualifiedDemandWitness,
  type QualifiedConcreteOccurrence,
  type QualifiedConcretePort,
  type QualifiedConcreteWitness,
  type QualifiedTypedWitness,
} from './qualifiedDemandWitness';

const frame: QualifiedDemandContext = {
  source: 'original source',
  world: 'exact world',
  proof: 'original checker context',
  declarations: 'exact definitions',
};
const rawPort = (instance: string, output = 0) => ({ instance, output });
const pinPort = (occurrence: string, output = 0) => ({ occurrence, output });
const math = (role: number, occurrence: string, output = 0) => ({
  kind: 'math' as const,
  role,
  port: pinPort(occurrence, output),
});
const explanation = (role: string, occurrence: string, output = 0) => ({
  kind: 'explanation' as const,
  role,
  port: pinPort(occurrence, output),
});
const definition = (object: string, occurrence: string, output = 0) => ({
  kind: 'definition' as const,
  object,
  port: pinPort(occurrence, output),
});
function rule(id: string, hypotheses: readonly string[], outputs: readonly string[], free = false): QualifiedRawRule {
  return {
    id,
    rule: free && hypotheses.length === 0 ? 'source.admit' : `fixture.${id}`,
    revision: 1,
    binding: JSON.stringify({ id }),
    metadata: '{}',
    hypotheses,
    outputs: outputs.map((fact) => ({
      fact,
      resources: free ? [] : [`work:${id}`],
    })),
    introduces: [],
  };
}
function fixture(
  rules: readonly QualifiedRawRule[],
  goal: QualifiedDemandInput['goal'],
  demands: readonly QualifiedDemand[] = [],
  options: Partial<
    Pick<QualifiedDemandInput, 'depth' | 'prefix' | 'explanations' | 'profile' | 'context' | 'mandatoryPins' | 'definitions'>
  > & {
    readonly extraFacts?: readonly string[];
  } = {},
): QualifiedDemandInput {
  const context = options.context ?? frame;
  return {
    label: 'tiny consumed-port fixture',
    profile: options.profile ?? (options.explanations?.length ? 'explicit-explanation-v1' : 'math-only-v1'),
    metric: QUALIFIED_DEMAND_METRIC,
    context,
    facts: [
      ...new Set([
        ...rules.flatMap((item) => [...item.hypotheses, ...item.outputs.map((output) => output.fact)]),
        ...(options.extraFacts ?? []),
      ]),
    ],
    rules,
    resources: [...new Set(rules.flatMap((item) => item.outputs.flatMap((output) => output.resources)))].map((id) => ({ id, weight: 1 })),
    demands,
    explanations: options.explanations ?? [],
    ...(options.mandatoryPins ? { mandatoryPins: options.mandatoryPins } : {}),
    ...(options.definitions ? { definitions: options.definitions } : {}),
    prefix: options.prefix ?? { context, occurrences: [], performed: [] },
    goal,
    depth: options.depth ?? 4,
  };
}
function compile(input: QualifiedDemandInput): QualifiedDemandCompilation {
  const result = compileQualifiedDemand(input);
  if (result.status !== 'complete') throw Error(`${result.status}: ${result.reason}`);
  return result.compilation;
}
function concrete(
  compilation: QualifiedDemandCompilation,
  root: QualifiedConcretePort,
  occurrences: readonly QualifiedConcreteOccurrence[],
): QualifiedConcreteWitness {
  return { identity: compilation.grammar.identity, root, occurrences };
}
function typed(
  compilation: QualifiedDemandCompilation,
  affordable: readonly string[] = compilation.grammar.resources.map((item) => item.id),
): QualifiedTypedWitness | undefined {
  const grammar = compilation.grammar,
    paid = new Set(affordable),
    known = new Map<string, { transition: string; children: readonly string[] }>();
  for (let height = 1; height <= grammar.depth; height++) {
    const before = new Set(known.keys());
    for (const transition of grammar.transitions)
      if (
        !known.has(transition.output) &&
        transition.resources.every((id) => paid.has(id)) &&
        transition.dependencies.every((child) => before.has(child.atom))
      )
        known.set(transition.output, {
          transition: transition.id,
          children: transition.dependencies.map((child) => child.atom),
        });
  }
  if (!grammar.roots.every((root) => known.has(root))) return undefined;
  const reachable = new Set<string>(),
    visit = (atom: string) => {
      if (reachable.has(atom)) return;
      reachable.add(atom);
      known.get(atom)!.children.forEach(visit);
    };
  grammar.roots.forEach(visit);
  return {
    identity: grammar.identity,
    roots: grammar.roots,
    occurrences: [...reachable].sort().map((id) => ({
      id,
      transition: known.get(id)!.transition,
      dependencies: known.get(id)!.children,
    })),
  };
}
function erased(compilation: QualifiedDemandCompilation, paid?: readonly string[]) {
  const witness = typed(compilation, paid);
  if (!witness) throw Error('Expected a typed proof');
  const result = eraseQualifiedDemandWitness(compilation, witness, {
    affordableResources: paid,
  });
  if (result.status !== 'accepted') throw Error(`${result.status}: ${result.reason}`);
  return result;
}
function template(instance: string, id: string, dependencies: QualifiedExplanationTemplate['dependencies'], output = 0) {
  return {
    port: rawPort(instance, output),
    alternatives: [{ id, port: rawPort(instance, output), dependencies }],
  };
}

describe('finite consumed-port compilation', () => {
  it('qualifies the actual root producer, not unused paid or performed method work', () => {
    const rules = [rule('heron', [], ['area']), rule('equilateral', [], ['area'])];
    const input = fixture(rules, { fact: 'area', demands: ['by-heron'] }, [
      { id: 'by-heron', kind: 'producer', ports: [rawPort('heron')] },
    ]);
    const compilation = compile(input);
    expect(erased(compilation).applications.map((node) => node.instance)).toEqual(['heron']);
    const wrong = concrete(compilation, pinPort('root'), [{ id: 'root', instance: 'equilateral', dependencies: [] }]);
    expect(
      monitorQualifiedDemandWitness(compilation.table, wrong, {
        affordableResources: ['work:equilateral', 'work:heron'],
      }).status,
    ).toBe('rejected');
    const prefixed = compile({
      ...input,
      prefix: {
        context: frame,
        occurrences: [
          {
            id: 'performed-heron',
            instance: 'heron',
            fullOutputs: ['area'],
            dependencies: [],
          },
        ],
        performed: [pinPort('performed-heron')],
      },
    });
    const detached = concrete(prefixed, pinPort('root'), [
      { id: 'root', instance: 'equilateral', dependencies: [] },
      {
        id: 'history',
        instance: 'heron',
        dependencies: [],
        prefix: 'performed-heron',
      },
    ]);
    expect(monitorQualifiedDemandWitness(prefixed.table, detached).status).toBe('rejected');
  });

  it('follows exact nested mathematical roles and objects for common-height commitments', () => {
    const rules = [
      rule('host-heron', [], ['ABC-area']),
      rule('host-equilateral', [], ['ABC-area']),
      rule('other-heron', [], ['other-area']),
      rule('division', [], ['ratio'], true),
      rule('inner', ['ratio', 'ABC-area'], ['ABQ-area']),
      rule('outer', ['ratio', 'ABQ-area'], ['APQ-area']),
      rule('root-heron', [], ['APQ-area']),
    ];
    const demands: QualifiedDemand[] = [
      { id: 'host', kind: 'producer', ports: [rawPort('host-heron')] },
      {
        id: 'inner-path',
        kind: 'path',
        alternatives: [{ port: rawPort('inner'), roles: [{ role: 1, demands: ['host'] }] }],
      },
      {
        id: 'common-heights',
        kind: 'path',
        alternatives: [
          {
            port: rawPort('outer'),
            roles: [{ role: 1, demands: ['inner-path'] }],
          },
        ],
      },
    ];
    const compilation = compile(fixture(rules, { fact: 'APQ-area', demands: ['common-heights'] }, demands));
    expect(new Set(erased(compilation).applications.map((node) => node.instance))).toEqual(
      new Set(['host-heron', 'division', 'inner', 'outer']),
    );
    const wrong = concrete(compilation, pinPort('outer'), [
      { id: 'ratio', instance: 'division', dependencies: [] },
      { id: 'host', instance: 'host-equilateral', dependencies: [] },
      {
        id: 'inner',
        instance: 'inner',
        dependencies: [math(0, 'ratio'), math(1, 'host')],
      },
      {
        id: 'outer',
        instance: 'outer',
        dependencies: [math(0, 'ratio'), math(1, 'inner')],
      },
    ]);
    expect(monitorQualifiedDemandWitness(compilation.table, wrong).status).toBe('rejected');
    const reversed = {
      ...wrong,
      occurrences: wrong.occurrences.map((node) =>
        node.id === 'inner' ? { ...node, dependencies: [math(0, 'host'), math(1, 'ratio')] } : node,
      ),
    };
    expect(monitorQualifiedDemandWitness(compilation.table, reversed).status).toBe('rejected');
  });

  it('conjoins demands on one actual child instead of combining separate same-raw proofs', () => {
    const input = fixture(
      [rule('left', [], ['x']), rule('right', [], ['x']), rule('root', ['x'], ['g'])],
      { fact: 'g', demands: ['path'] },
      [
        { id: 'q1', kind: 'producer', ports: [rawPort('left')] },
        { id: 'q2', kind: 'producer', ports: [rawPort('right')] },
        {
          id: 'path',
          kind: 'path',
          alternatives: [
            {
              port: rawPort('root'),
              roles: [
                { role: 0, demands: ['q1'] },
                { role: 0, demands: ['q2'] },
              ],
            },
          ],
        },
      ],
    );
    const compilation = compile(input);
    expect(typed(compilation)).toBeUndefined();
    expect(compilation.grammar.atoms.some((atom) => atom.raw === 'x' && atom.demands.join() === 'q1,q2')).toBe(true);
  });

  it('enumerates different Contains witnesses across roles but keeps a single role conjunctive', () => {
    const rules = [rule('M', [], ['x']), rule('N', [], ['x']), rule('unary', ['x'], ['g']), rule('binary', ['x', 'x'], ['g'])];
    const demands: QualifiedDemand[] = [
      { id: 'M', kind: 'contains', ports: [rawPort('M')], channels: ['math'] },
      { id: 'N', kind: 'contains', ports: [rawPort('N')], channels: ['math'] },
    ];
    const both = compile(fixture(rules, { fact: 'g', demands: ['M', 'N'] }, demands, { depth: 2 }));
    expect(erased(both).applications.some((node) => node.instance === 'binary')).toBe(true);
    expect(both.grammar.atoms.some((atom) => atom.raw === 'x' && atom.demands.join() === 'M,N')).toBe(true);
    const unary = compile(
      fixture(
        rules.filter((item) => item.id !== 'binary'),
        { fact: 'g', demands: ['M', 'N'] },
        demands,
        { depth: 2 },
      ),
    );
    expect(typed(unary)).toBeUndefined();
  });

  it('allows recursive finite Path states and normalizes caller table order deterministically', () => {
    const rules = [rule('source', [], ['s'], true), rule('again', ['s'], ['s'])];
    const demands: QualifiedDemand[] = [
      {
        id: 'recursive',
        kind: 'path',
        alternatives: [
          { port: rawPort('source'), roles: [] },
          { port: rawPort('again'), roles: [{ role: 0, demands: ['recursive'] }] },
        ],
      },
    ];
    const input = fixture(rules, { fact: 's', demands: ['recursive'] }, demands, { depth: 3 });
    const first = compile(input);
    const reversed = compile({
      ...input,
      rules: [...input.rules].reverse(),
      facts: [...input.facts].reverse(),
      demands: demands.map((demand) => (demand.kind === 'path' ? { ...demand, alternatives: [...demand.alternatives].reverse() } : demand)),
    });
    expect(reversed.grammar).toEqual(first.grammar);
    expect(erased(first).analysis.total.depth).toBe(1);
  });

  it('requires the anchor on the consumed boundary branch and the exact direct producer', () => {
    const rules = [
      rule('anchor', [], ['anchor'], true),
      rule('boundary', ['anchor'], ['boundary']),
      rule('unanchored', [], ['boundary']),
      rule('area', ['anchor'], ['area']),
      rule('goal', ['boundary', 'area'], ['g']),
    ];
    const demands: QualifiedDemand[] = [
      {
        id: 'anchor',
        kind: 'contains',
        ports: [rawPort('anchor')],
        channels: ['math'],
      },
      { id: 'direct', kind: 'producer', ports: [rawPort('boundary')] },
      {
        id: 'grounded',
        kind: 'path',
        alternatives: [
          {
            port: rawPort('goal'),
            roles: [{ role: 0, demands: ['anchor', 'direct'] }],
          },
        ],
      },
    ];
    const compilation = compile(fixture(rules, { fact: 'g', demands: ['grounded'] }, demands));
    const wrong = concrete(compilation, pinPort('goal'), [
      { id: 'anchor', instance: 'anchor', dependencies: [] },
      { id: 'boundary', instance: 'unanchored', dependencies: [] },
      { id: 'area', instance: 'area', dependencies: [math(0, 'anchor')] },
      {
        id: 'goal',
        instance: 'goal',
        dependencies: [math(0, 'boundary'), math(1, 'area')],
      },
    ]);
    expect(monitorQualifiedDemandWitness(compilation.table, wrong).status).toBe('rejected');
    expect(erased(compilation).analysis.total.cost).toBe(3);
  });

  it('keeps repeated differently qualified raw rules and uses full D with shared unit work', () => {
    const input = fixture(
      [rule('source', [], ['s'], true), rule('e', ['s'], ['f']), rule('d', ['f'], ['s'])],
      { fact: 'f', demands: ['M', 'N'] },
      [
        {
          id: 'M',
          kind: 'contains',
          ports: [rawPort('e')],
          channels: ['math'],
        },
        {
          id: 'N',
          kind: 'contains',
          ports: [rawPort('d')],
          channels: ['math'],
        },
      ],
    );
    expect(typed(compile({ ...input, depth: 3 }))).toBeUndefined();
    const result = erased(compile({ ...input, depth: 4 }));
    expect(result.analysis.total).toEqual({
      resources: ['work:d', 'work:e'],
      cost: 2,
      depth: 4,
    });
    const e = result.applications.filter((node) => node.instance === 'e');
    expect(e).toHaveLength(2);
    expect(new Set(e.map((node) => node.occurrence)).size).toBe(2);
    expect(result.uses.filter((use) => use.raw.instance === 'e').map((use) => use.demands)).toEqual(
      expect.arrayContaining([[], ['M', 'N']]),
    );
    // Paying each erased copy or applying the raw K+1=3 shortcut changes this language.
    expect(result.applications.filter((node) => node.instance !== 'source')).toHaveLength(3);
  });

  it('ignores unused cooutputs in Avoid but follows every actual required explanation', () => {
    const rules = [rule('source', [], ['s'], true), rule('good', ['s'], ['g', 'target']), rule('target', [], ['target'], true)];
    const demands: QualifiedDemand[] = [
      {
        id: 'independent',
        kind: 'avoid',
        facts: ['target'],
        channels: ['math', 'explanation'],
      },
    ];
    const ordinary = compile(fixture(rules, { fact: 'g', demands: ['independent'] }, demands));
    expect(erased(ordinary).applications.find((node) => node.instance === 'good')!.fullOutputs).toEqual(['g', 'target']);
    const supported = compile(
      fixture(rules, { fact: 'g', demands: ['independent'] }, demands, {
        explanations: [
          template('good', 'support', [
            {
              kind: 'explanation',
              role: 'reason',
              fact: 'target',
              demands: [],
            },
          ]),
        ],
      }),
    );
    expect(typed(supported)).toBeUndefined();
    const wrong = concrete(supported, pinPort('good'), [
      { id: 's', instance: 'source', dependencies: [] },
      { id: 't', instance: 'target', dependencies: [] },
      {
        id: 'good',
        instance: 'good',
        dependencies: [math(0, 's'), explanation('reason', 't')],
      },
    ]);
    expect(monitorQualifiedDemandWitness(supported.table, wrong).status).toBe('rejected');
  });

  it('rejects own-cooutput and descendant support cycles while accepting separate support', () => {
    const rules = [
      rule('parallelogram', [], ['g', 'noncollinear']),
      rule('descendant', ['g'], ['noncollinear']),
      rule('independent', [], ['noncollinear'], true),
    ];
    const compilation = compile(
      fixture(rules, { fact: 'g', demands: [] }, [], {
        explanations: [
          template('parallelogram', 'noncollinearity', [
            {
              kind: 'explanation',
              role: 'noncollinear',
              fact: 'noncollinear',
              demands: [],
            },
          ]),
        ],
      }),
    );
    const self = concrete(compilation, pinPort('p'), [
      {
        id: 'p',
        instance: 'parallelogram',
        dependencies: [explanation('noncollinear', 'p', 1)],
      },
    ]);
    expect(monitorQualifiedDemandWitness(compilation.table, self).status).toBe('rejected');
    const descendant = concrete(compilation, pinPort('p'), [
      {
        id: 'p',
        instance: 'parallelogram',
        dependencies: [explanation('noncollinear', 'd')],
      },
      { id: 'd', instance: 'descendant', dependencies: [math(0, 'p')] },
    ]);
    expect(monitorQualifiedDemandWitness(compilation.table, descendant).status).toBe('rejected');
    const good = concrete(compilation, pinPort('p'), [
      {
        id: 'p',
        instance: 'parallelogram',
        dependencies: [explanation('noncollinear', 'i')],
      },
      { id: 'i', instance: 'independent', dependencies: [] },
    ]);
    expect(monitorQualifiedDemandWitness(compilation.table, good).status).toBe('accepted');
  });

  it('requires actual axis and box-equality support, not an equal value or an unrelated paid rule', () => {
    const rules = [
      rule('edge', [], ['edge-length'], true),
      rule('axis', [], ['axis-length'], true),
      rule('equal', [], ['exact-edge-axis-equality']),
      rule('numeric', [], ['same-numeric-value'], true),
    ];
    const compilation = compile(
      fixture(rules, { fact: 'edge-length', demands: [] }, [], {
        explanations: [
          template('edge', 'box-support', [
            {
              kind: 'explanation',
              role: 'axis',
              fact: 'axis-length',
              demands: [],
            },
            {
              kind: 'explanation',
              role: 'equality',
              fact: 'exact-edge-axis-equality',
              demands: [],
            },
          ]),
        ],
      }),
    );
    expect(typed(compilation, [])).toBeUndefined();
    expect(erased(compilation).analysis.total.cost).toBe(1);
    const detached = concrete(compilation, pinPort('edge'), [{ id: 'edge', instance: 'edge', dependencies: [] }]);
    expect(
      monitorQualifiedDemandWitness(compilation.table, detached, {
        affordableResources: ['work:equal'],
      }).status,
    ).toBe('rejected');
    const wrong = concrete(compilation, pinPort('edge'), [
      {
        id: 'edge',
        instance: 'edge',
        dependencies: [explanation('axis', 'numeric'), explanation('equality', 'equal')],
      },
      { id: 'numeric', instance: 'numeric', dependencies: [] },
      { id: 'equal', instance: 'equal', dependencies: [] },
    ]);
    expect(monitorQualifiedDemandWitness(compilation.table, wrong).status).toBe('rejected');
  });

  it('preserves logical sidecars when native mathematical payloads happen to coincide', () => {
    const demands: QualifiedDemand[] = [
      { id: 'producer', kind: 'producer', ports: [rawPort('e')] },
      { id: 'anchor', kind: 'producer', ports: [rawPort('e')] },
      {
        id: 'path',
        kind: 'path',
        alternatives: [
          {
            port: rawPort('join'),
            roles: [
              { role: 0, demands: ['producer'] },
              { role: 1, demands: ['anchor'] },
            ],
          },
        ],
      },
    ];
    const result = erased(
      compile(
        fixture(
          [rule('source', [], ['s'], true), rule('e', ['s'], ['x']), rule('join', ['x', 'x'], ['g'])],
          { fact: 'g', demands: ['path'] },
          demands,
        ),
      ),
    );
    const copies = result.applications.filter((application) => application.instance === 'e');
    expect(copies).toHaveLength(2);
    const payloads = copies.map((application) => JSON.stringify([application.instance, application.mathematical]));
    expect(new Set(payloads).size).toBe(1);
    expect(new Set(copies.map((application) => application.occurrence)).size).toBe(2);
    expect(result.uses.filter((use) => use.raw.instance === 'e').map((use) => use.demands)).toEqual(
      expect.arrayContaining([['anchor'], ['producer']]),
    );
  });
});

describe('exact performed-prefix forest', () => {
  it('counts unused performed work in total while preserving the consumed proof cost', () => {
    const rules = [rule('source', [], ['s'], true), rule('a', ['s'], ['x']), rule('b', ['s'], ['g'])];
    const compilation = compile(
      fixture(rules, { fact: 'g', demands: [] }, [], {
        prefix: {
          context: frame,
          occurrences: [
            {
              id: 's',
              instance: 'source',
              fullOutputs: ['s'],
              dependencies: [],
            },
            {
              id: 'a',
              instance: 'a',
              fullOutputs: ['x'],
              dependencies: [math(0, 's')],
            },
          ],
          performed: [pinPort('a')],
        },
      }),
    );
    expect(compilation.grammar.roots).toHaveLength(2);
    const result = erased(compilation);
    expect(result.analysis.finalProof.cost).toBe(1);
    expect(result.analysis.performedPrefix.cost).toBe(1);
    expect(result.analysis.total.cost).toBe(2);
    expect(result.analysis.additionalCost).toBe(1);
    expect(typed(compilation, ['work:b'])).toBeUndefined();
  });

  it('retains every performed output footprint and one underlying prefix occurrence', () => {
    const pair = {
      ...rule('pair', ['s'], ['x', 'y']),
      outputs: [
        { fact: 'x', resources: ['X'] },
        { fact: 'y', resources: ['Y'] },
      ],
    };
    const rules = [rule('source', [], ['s'], true), pair, rule('join', ['x', 'y'], ['g'])];
    const prefix: QualifiedDemandInput['prefix'] = {
      context: frame,
      occurrences: [
        { id: 's', instance: 'source', fullOutputs: ['s'], dependencies: [] },
        {
          id: 'pair',
          instance: 'pair',
          fullOutputs: ['x', 'y'],
          dependencies: [math(0, 's')],
        },
      ],
      performed: [pinPort('pair'), pinPort('pair', 1)],
    };
    const demands: QualifiedDemand[] = [
      { id: 'x', kind: 'pin', port: pinPort('pair') },
      { id: 'y', kind: 'pin', port: pinPort('pair', 1) },
      {
        id: 'path',
        kind: 'path',
        alternatives: [
          {
            port: rawPort('join'),
            roles: [
              { role: 0, demands: ['x'] },
              { role: 1, demands: ['y'] },
            ],
          },
        ],
      },
    ];
    const compilation = compile(fixture(rules, { fact: 'g', demands: ['path'] }, demands, { prefix }));
    const result = erased(compilation);
    expect(compilation.grammar.roots).toHaveLength(3);
    expect(result.analysis.performedPrefix.resources).toEqual(['X', 'Y']);
    expect(result.applications.filter((node) => node.prefix === 'pair')).toHaveLength(1);
    const join = result.applications.find((node) => node.instance === 'join')!;
    expect(join.mathematical[0].occurrence).toBe(join.mathematical[1].occurrence);
    expect(join.mathematical.map((port) => port.output)).toEqual([0, 1]);
    const detachedGoal = compile(fixture([...rules, rule('other', [], ['other'], true)], { fact: 'other', demands: [] }, [], { prefix }));
    expect(erased(detachedGoal).analysis.total.resources).toEqual(['X', 'Y']);
  });

  it('checks different qualifications on the same fixed pin graph and retains real prefix depth', () => {
    const rules = [
      rule('source', [], ['s'], true),
      rule('a', ['s'], ['a']),
      rule('b', ['a'], ['x']),
      rule('cheap', [], ['x'], true),
      rule('join', ['x', 'x'], ['g']),
    ];
    const prefix: QualifiedDemandInput['prefix'] = {
      context: frame,
      occurrences: [
        { id: 's', instance: 'source', fullOutputs: ['s'], dependencies: [] },
        {
          id: 'a',
          instance: 'a',
          fullOutputs: ['a'],
          dependencies: [math(0, 's')],
        },
        {
          id: 'b',
          instance: 'b',
          fullOutputs: ['x'],
          dependencies: [math(0, 'a')],
        },
      ],
      performed: [pinPort('b')],
    };
    const demands: QualifiedDemand[] = [
      { id: 'pin', kind: 'pin', port: pinPort('b') },
      { id: 'producer', kind: 'producer', ports: [rawPort('b')] },
      {
        id: 'anchor',
        kind: 'contains',
        ports: [rawPort('source')],
        channels: ['math'],
      },
      {
        id: 'path',
        kind: 'path',
        alternatives: [
          {
            port: rawPort('join'),
            roles: [
              { role: 0, demands: ['pin', 'producer'] },
              { role: 1, demands: ['pin', 'anchor'] },
            ],
          },
        ],
      },
    ];
    const input = fixture(rules, { fact: 'g', demands: ['path'] }, demands, {
      prefix,
      depth: 4,
    });
    const result = erased(compile(input));
    expect(result.analysis.total.cost).toBe(3);
    expect(result.analysis.total.depth).toBe(4);
    expect(result.applications.filter((node) => node.prefix === 'b')).toHaveLength(1);
    const pinUses = result.uses.filter((use) => use.pin?.occurrence === 'b');
    expect(new Set(pinUses.map((use) => use.concrete.occurrence)).size).toBe(1);
    expect(pinUses.length).toBeGreaterThan(1);
    expect(typed(compile({ ...input, depth: 3 }))).toBeUndefined();
    const finalPin = fixture(rules, { fact: 'x', demands: ['pin'] }, demands, {
      prefix,
      depth: 2,
    });
    expect(typed(compile(finalPin))).toBeUndefined();
    const conditional = erased(compile({ ...finalPin, depth: 3 }));
    expect(conditional.analysis.total.cost).toBe(2);
    expect(conditional.analysis.total.depth).toBe(3);
    const unconstrained = erased(compile(fixture(rules, { fact: 'x', demands: [] }, [], { depth: 3 })));
    expect(unconstrained.analysis.total.cost).toBe(0);
  });

  it('rejects conflicting prefix bundles, new completion backreferences and changed wires', () => {
    const rules = [rule('source', [], ['s'], true), rule('a', ['s'], ['x'])];
    const prefix: QualifiedDemandInput['prefix'] = {
      context: frame,
      occurrences: [
        { id: 's', instance: 'source', fullOutputs: ['s'], dependencies: [] },
        {
          id: 'a',
          instance: 'a',
          fullOutputs: ['x'],
          dependencies: [math(0, 's')],
        },
      ],
      performed: [pinPort('a')],
    };
    const input = fixture(rules, { fact: 'x', demands: [], pin: pinPort('a') }, [], { prefix });
    const compilation = compile(input),
      result = erased(compilation);
    const changed = {
      ...result.witness,
      occurrences: result.witness.occurrences.map((node) => (node.prefix === 'a' ? { ...node, dependencies: [math(0, 'future')] } : node)),
    };
    expect(monitorQualifiedDemandWitness(compilation.table, changed).status).toBe('rejected');
    expect(
      compileQualifiedDemand({
        ...input,
        prefix: {
          ...prefix,
          occurrences: prefix.occurrences.map((node) => (node.id === 'a' ? { ...node, fullOutputs: ['s'] } : node)),
        },
      }).status,
    ).toBe('unsupported');
    expect(
      compileQualifiedDemand({
        ...input,
        prefix: {
          ...prefix,
          occurrences: prefix.occurrences.map((node) => (node.id === 'a' ? { ...node, dependencies: [math(0, 'completion')] } : node)),
        },
      }).status,
    ).toBe('unsupported');
    const copied = { ...compilation } as QualifiedDemandCompilation;
    expect(inspectQualifiedDemandCompilation(copied)).toBeUndefined();
    expect(eraseQualifiedDemandWitness(copied, typed(compilation)!).status).toBe('unsupported');
  });
});

function ownerFixture(goal: QualifiedDemandInput['goal'], options: Partial<QualifiedDemandInput> = {}): QualifiedDemandInput {
  const owner = { ...rule('owner', ['s'], ['owned', 'owned-cooutput']), introduces: ['P'] };
  return fixture(
    [rule('source', [], ['s'], true), owner, rule('client', ['s'], ['g', 'mentions-P']), rule('unrelated', [], ['u'], true)],
    goal,
    [],
    {
      profile: 'pinned-definition-v1',
      mandatoryPins: [{ instance: 'owner', occurrence: 'owner' }],
      definitions: [
        { instance: 'client', dependencies: [{ kind: 'definition', object: 'P', fact: 'owned', pin: pinPort('owner'), demands: [] }] },
      ],
      prefix: {
        context: frame,
        occurrences: [
          { id: 'source', instance: 'source', fullOutputs: ['s'], dependencies: [] },
          { id: 'owner', instance: 'owner', fullOutputs: ['owned', 'owned-cooutput'], dependencies: [math(0, 'source')] },
        ],
        performed: [],
      },
      ...options,
    },
  );
}

describe('fixed owner definition profile', () => {
  it('leaves unused reserved owners unmaterialized and uncharged even above the query D', () => {
    const compilation = compile(ownerFixture({ fact: 'u', demands: [] }, { depth: 1 }));
    expect(compilation.grammar.roots).toHaveLength(1);
    const result = erased(compilation);
    expect(result.analysis.total.cost).toBe(0);
    expect(result.analysis.total.depth).toBe(1);
    expect(result.applications.map((application) => application.instance)).toEqual(['unrelated']);
    expect(result.applications.some((application) => application.prefix !== undefined)).toBe(false);
  });

  it('activates an exact definition owner at its real depth without adding mathematical premises', () => {
    const compilation = compile(ownerFixture({ fact: 'g', demands: [] }));
    const result = erased(compilation);
    expect(result.analysis.finalProof.cost).toBe(2);
    expect(result.analysis.performedPrefix.cost).toBe(0);
    expect(result.analysis.total.depth).toBe(3);
    const client = result.applications.find((application) => application.instance === 'client')!;
    expect(client.mathematical).toHaveLength(1);
    expect(client.explanations).toEqual([]);
    expect(client.definitions.map((dependency) => dependency.object)).toEqual(['P']);
    expect(result.applications.filter((application) => application.prefix === 'owner')).toHaveLength(1);
    expect(typed(compile(ownerFixture({ fact: 'g', demands: [] }, { depth: 2 })))).toBeUndefined();
    const missing = {
      ...result.witness,
      occurrences: result.witness.occurrences.map((node) =>
        node.instance === 'client' ? { ...node, dependencies: node.dependencies.filter((child) => child.kind !== 'definition') } : node,
      ),
    };
    expect(monitorQualifiedDemandWitness(compilation.table, missing).status).toBe('rejected');
  });

  it('reconciles the owned shared-backend witness with definition sidecars and selected owners', () => {
    const result = sharedRoundtrip(compile(ownerFixture({ fact: 'g', demands: [] })));
    expect(result.decision.status).toBe('feasible');
    expect(result.erased!.analysis.total.cost).toBe(2);
    expect(result.erased!.analysis.total.depth).toBe(3);
    expect(result.erased!.applications.filter((application) => application.instance === 'owner')).toHaveLength(1);
    expect(result.erased!.applications.find((application) => application.instance === 'client')!.definitions).toHaveLength(1);
    expect(result.input.instances.every((instance) => instance.introduces.length === 0)).toBe(true);
  });

  it('forces every constructor output and empty-demand use to one underlying sealed owner', () => {
    const base = ownerFixture({ fact: 'owned', demands: [] });
    for (const fact of ['owned', 'owned-cooutput']) {
      const compilation = compile({ ...base, goal: { fact, demands: [] } });
      for (const transition of compilation.grammar.transitions.filter((item) => item.raw.instance === 'owner')) {
        expect(transition.pin).toEqual(pinPort('owner', transition.raw.output));
        expect(Object.isFrozen(transition.pin)).toBe(true);
        expect(() => {
          (transition.pin as { output: number }).output = 99;
        }).toThrow(TypeError);
      }
      expect(erased(compilation).applications.find((item) => item.instance === 'owner')!.prefix).toBe('owner');
      const wrong = concrete(compilation, pinPort('owner-use', fact === 'owned' ? 0 : 1), [
        { id: 's', instance: 'source', dependencies: [] },
        { id: 'owner-use', instance: 'owner', dependencies: [math(0, 's')] },
      ]);
      expect(monitorQualifiedDemandWitness(compilation.table, wrong).status).toBe('rejected');
    }
    const withDemand = compile({
      ...base,
      demands: [{ id: 'method', kind: 'producer', ports: [rawPort('owner', 1)] }],
      goal: { fact: 'owned-cooutput', demands: ['method'] },
    });
    expect(erased(withDemand).uses.some((use) => use.pin?.occurrence === 'owner' && use.raw.output === 1)).toBe(true);
    const qualified = fixture(
      [...base.rules, rule('two-clients', ['owned', 'owned'], ['both'])],
      { fact: 'both', demands: ['path'] },
      [
        { id: 'producer', kind: 'producer', ports: [rawPort('owner')] },
        { id: 'source-chain', kind: 'contains', ports: [rawPort('source')], channels: ['math'] },
        {
          id: 'path',
          kind: 'path',
          alternatives: [
            {
              port: rawPort('two-clients'),
              roles: [
                { role: 0, demands: ['producer'] },
                { role: 1, demands: ['source-chain'] },
              ],
            },
          ],
        },
      ],
      { profile: 'pinned-definition-v1', prefix: base.prefix, mandatoryPins: base.mandatoryPins, definitions: base.definitions },
    );
    const shared = erased(compile(qualified));
    expect(shared.applications.filter((application) => application.instance === 'owner')).toHaveLength(1);
    expect(shared.uses.filter((use) => use.raw.instance === 'owner')).toHaveLength(2);
    expect(shared.analysis.total.cost).toBe(2);
  });

  it('shares two constructor output ports and retains their selected resource footprints', () => {
    const input = ownerFixture({ fact: 'joined', demands: [] });
    const shared = compile(
      fixture([...input.rules, rule('join', ['owned', 'owned-cooutput'], ['joined'])], input.goal, [], {
        profile: 'pinned-definition-v1',
        prefix: input.prefix,
        mandatoryPins: input.mandatoryPins,
        definitions: input.definitions,
      }),
    );
    expect(erased(shared).analysis.total.resources).toEqual(['work:join', 'work:owner']);
    const rules = input.rules.map((item) =>
      item.id === 'owner'
        ? {
            ...item,
            outputs: [
              { fact: 'owned', resources: ['first'] },
              { fact: 'owned-cooutput', resources: ['second'] },
            ],
          }
        : item,
    );
    const compilation = compile(
      fixture([...rules, rule('join', ['owned', 'owned-cooutput'], ['joined'])], input.goal, [], {
        profile: 'pinned-definition-v1',
        prefix: input.prefix,
        mandatoryPins: input.mandatoryPins,
        definitions: input.definitions,
      }),
    );
    const result = erased(compilation),
      join = result.applications.find((application) => application.instance === 'join')!;
    expect(result.applications.filter((application) => application.instance === 'owner')).toHaveLength(1);
    expect(join.mathematical[0].occurrence).toBe(join.mathematical[1].occurrence);
    expect(join.mathematical.map((port) => port.output)).toEqual([0, 1]);
    expect(result.analysis.total.resources).toEqual(['first', 'second', 'work:join']);
  });

  it('keeps reserved, performed and actual goal use distinct', () => {
    const base = ownerFixture({ fact: 'u', demands: [] });
    const performed = { ...base.prefix, performed: [pinPort('owner')] };
    const history = erased(compile({ ...base, prefix: performed }));
    expect(history.analysis.finalProof.cost).toBe(0);
    expect(history.analysis.performedPrefix.cost).toBe(1);
    expect(history.analysis.total.cost).toBe(1);
    expect(history.analysis.additionalCost).toBe(0);
    const use: QualifiedDemand = { id: 'use-P', kind: 'contains', ports: [rawPort('owner'), rawPort('client', 1)], channels: ['math'] };
    expect(typed(compile({ ...base, prefix: performed, demands: [use], goal: { fact: 'u', demands: ['use-P'] } }))).toBeUndefined();
    // This cooutput mentions P only in the registered availability inventory. The selected g port does not fulfill Use(P).
    expect(typed(compile({ ...base, demands: [use], goal: { fact: 'g', demands: ['use-P'] } }))).toBeUndefined();
    const used = erased(compile({ ...base, demands: [use], goal: { fact: 'mentions-P', demands: ['use-P'] } }));
    expect(used.analysis.total.cost).toBe(2);
    expect(used.applications.find((node) => node.instance === 'client')!.definitions).toHaveLength(1);
  });

  it('propagates independence through required definition edges and every cooutput state', () => {
    const base = ownerFixture({ fact: 'g', demands: ['independent'] });
    const input = {
      ...base,
      demands: [{ id: 'independent', kind: 'avoid' as const, facts: ['owned'], channels: ['math', 'explanation', 'definition'] as const }],
    };
    expect(typed(compile(input))).toBeUndefined();
    for (const fact of ['g', 'mentions-P']) {
      const compilation = compile({ ...base, goal: { fact, demands: [] } });
      expect(
        compilation.grammar.transitions
          .filter((item) => item.raw.instance === 'client')
          .every((transition) =>
            transition.dependencies.some((dependency) => dependency.kind === 'definition' && dependency.object === 'P'),
          ),
      ).toBe(true);
    }
  });

  it('rejects alternate constructors, wrong owner tokens, duplicate objects and reserved padding', () => {
    const base = ownerFixture({ fact: 'u', demands: [] });
    expect(compileQualifiedDemand({ ...base, mandatoryPins: [] }).status).toBe('unsupported');
    expect(compileQualifiedDemand({ ...base, mandatoryPins: [{ instance: 'owner', occurrence: 'source' }] }).status).toBe('unsupported');
    const alternate = { ...base.rules.find((item) => item.id === 'owner')!, id: 'alternate' };
    expect(compileQualifiedDemand({ ...base, rules: [...base.rules, alternate] }).status).toBe('unsupported');
    const otherOccurrence = { ...base.prefix.occurrences.find((node) => node.id === 'owner')!, id: 'alternate-owner' };
    expect(
      compileQualifiedDemand({ ...base, prefix: { ...base.prefix, occurrences: [...base.prefix.occurrences, otherOccurrence] } }).status,
    ).toBe('unsupported');
    const wrongToken = {
      instance: 'client',
      dependencies: [{ kind: 'definition' as const, object: 'P', fact: 's', pin: pinPort('source'), demands: [] }],
    };
    expect(compileQualifiedDemand({ ...base, definitions: [wrongToken] }).status).toBe('unsupported');
    const compilation = compile(base),
      result = erased(compilation);
    const padded = {
      ...result.witness,
      occurrences: [
        ...result.witness.occurrences,
        { id: 'reserved-s', instance: 'source', prefix: 'source', dependencies: [] },
        { id: 'reserved-owner', instance: 'owner', prefix: 'owner', dependencies: [math(0, 'reserved-s')] },
      ],
    };
    expect(monitorQualifiedDemandWitness(compilation.table, padded).status).toBe('rejected');
    expect(compileQualifiedDemand({ ...base, profile: 'math-only-v1' }).status).toBe('unsupported');
    expect(compileQualifiedDemand({ ...base, profile: 'explicit-explanation-v1' }).status).toBe('unsupported');
  });

  it('retains parent-owner requirements and rejects missing or cyclic fixed plans', () => {
    const base = ownerFixture({ fact: 'q-goal', demands: [] });
    const q = { ...rule('q-owner', ['s'], ['q-goal']), introduces: ['Q'] };
    const qDefinition = {
      instance: 'q-owner',
      dependencies: [{ kind: 'definition' as const, object: 'P', fact: 'owned', pin: pinPort('owner'), demands: [] }],
    };
    const qNode = {
      id: 'q-owner',
      instance: 'q-owner',
      fullOutputs: ['q-goal'],
      dependencies: [math(0, 'source'), definition('P', 'owner')],
    };
    const input = fixture([...base.rules, q], base.goal, [], {
      profile: 'pinned-definition-v1',
      prefix: { ...base.prefix, occurrences: [...base.prefix.occurrences, qNode] },
      mandatoryPins: [...base.mandatoryPins!, { instance: 'q-owner', occurrence: 'q-owner' }],
      definitions: [...base.definitions!, qDefinition],
    });
    expect(erased(compile(input)).analysis.total.cost).toBe(2);
    expect(
      compileQualifiedDemand({
        ...input,
        prefix: {
          ...input.prefix,
          occurrences: input.prefix.occurrences.map((node) =>
            node.id === 'q-owner' ? { ...node, dependencies: [math(0, 'source')] } : node,
          ),
        },
      }).status,
    ).toBe('unsupported');
    const cycleDefinition = {
      instance: 'owner',
      dependencies: [{ kind: 'definition' as const, object: 'Q', fact: 'q-goal', pin: pinPort('q-owner'), demands: [] }],
    };
    const cycle = {
      ...input,
      definitions: [...input.definitions!, cycleDefinition],
      prefix: {
        ...input.prefix,
        occurrences: input.prefix.occurrences.map((node) =>
          node.id === 'owner' ? { ...node, dependencies: [...node.dependencies, definition('Q', 'q-owner')] } : node,
        ),
      },
    };
    expect(compileQualifiedDemand(cycle).status).toBe('unsupported');
    const selected = erased(compile(ownerFixture({ fact: 'g', demands: [] }))),
      original = compile(ownerFixture({ fact: 'g', demands: [] }));
    const extra = {
      ...selected.witness,
      occurrences: selected.witness.occurrences.map((node) =>
        node.instance === 'client'
          ? {
              ...node,
              dependencies: [
                ...node.dependencies,
                definition(
                  'different-definition-at-equal-coordinates',
                  node.dependencies.find((child) => child.kind === 'definition')!.port.occurrence,
                ),
              ],
            }
          : node,
      ),
    };
    expect(monitorQualifiedDemandWitness(original.table, extra).status).toBe('rejected');
  });
});

describe('explicit finite boundaries', () => {
  it('preserves all-affordable-subsets meaning after a rejected concrete wiring', () => {
    const input = fixture(
      [rule('a', [], ['g']), rule('target', [], ['target'], true), rule('b', ['target'], ['g'])],
      { fact: 'g', demands: ['independent'] },
      [
        {
          id: 'independent',
          kind: 'avoid',
          facts: ['target'],
          channels: ['math'],
        },
      ],
    );
    const compilation = compile(input),
      P = ['work:a', 'work:b'];
    const bad = concrete(compilation, pinPort('b'), [
      { id: 't', instance: 'target', dependencies: [] },
      { id: 'b', instance: 'b', dependencies: [math(0, 't')] },
    ]);
    expect(
      monitorQualifiedDemandWitness(compilation.table, bad, {
        affordableResources: P,
      }).status,
    ).toBe('rejected');
    const good = erased(compilation, P);
    expect(good.analysis.total.resources).toEqual(['work:a']);
    expect(good.analysis.total.cost).toBe(1);
    expect(typed(compilation, ['work:b'])).toBeUndefined();
  });

  it('keeps equal-coordinate definition worlds separate and rejects unregistered constructor profiles', () => {
    const input = fixture([rule('source', [], ['g'], true)], {
      fact: 'g',
      demands: [],
    });
    const first = compile(input),
      result = erased(first);
    const second = compile({
      ...input,
      context: {
        ...frame,
        world: 'different plane definition at equal coordinates',
      },
      prefix: {
        ...input.prefix,
        context: {
          ...frame,
          world: 'different plane definition at equal coordinates',
        },
      },
    });
    expect(monitorQualifiedDemandWitness(second.table, result.witness).status).toBe('rejected');
    expect(
      compileQualifiedDemand({
        ...input,
        prefix: { ...input.prefix, context: { ...frame, world: 'foreign' } },
      }).status,
    ).toBe('unsupported');
    expect(compileQualifiedDemand({ ...input, profile: 'unrestricted-definition-v1' as QualifiedDemandInput['profile'] }).status).toBe(
      'unsupported',
    );
    expect(
      compileQualifiedDemand({
        ...input,
        rules: [{ ...input.rules[0], introduces: ['constructed-exact-definition'] }],
      }).status,
    ).toBe('unsupported');
    expect(monitorQualifiedDemandWitness({ ...first.table }, result.witness).status).toBe('unsupported');
  });

  it('reports interruption and finite state, variant, byte and depth caps as incomplete', () => {
    const input = fixture([rule('source', [], ['g'], true)], {
      fact: 'g',
      demands: [],
    });
    for (const options of [
      { checkpoint: () => false },
      { limits: { atoms: 0 } },
      { limits: { transitions: 0 } },
      { limits: { bytes: 0 } },
      { limits: { work: 0 } },
    ]) {
      const result = compileQualifiedDemand(input, options);
      expect(result.status).toBe('incomplete');
      expect('compilation' in result).toBe(false);
    }
    const variants = fixture(input.rules, { fact: 'g', demands: ['p'] }, [{ id: 'p', kind: 'producer', ports: [rawPort('source')] }]);
    expect(compileQualifiedDemand(variants, { limits: { variants: 0 } }).status).toBe('incomplete');
    expect(
      compileQualifiedDemand({
        ...input,
        depth: QUALIFIED_DEMAND_LIMITS.depth + 1,
      }).status,
    ).toBe('incomplete');
    const compiled = compile(input),
      result = erased(compiled);
    expect(
      monitorQualifiedDemandWitness(compiled.table, result.witness, {
        checkpoint: () => false,
      }).status,
    ).toBe('incomplete');
    expect(
      monitorQualifiedDemandWitness(compiled.table, result.witness, {
        limits: { occurrences: 0 },
      }).status,
    ).toBe('incomplete');
    expect(
      eraseQualifiedDemandWitness(compiled, typed(compiled)!, {
        limits: { work: 0 },
      }).status,
    ).toBe('incomplete');
    expect(Object.isFrozen(QUALIFIED_DEMAND_LIMITS)).toBe(true);
    expect(Object.isFrozen(QUALIFIED_WITNESS_LIMITS)).toBe(true);
  });

  it('owns immutable tables, validates exact indexes, and never invokes semantic accessors', () => {
    const input = fixture([rule('source', [], ['g'], true)], {
      fact: 'g',
      demands: [],
    });
    const compilation = compile(input),
      snapshot = inspectQualifiedDemandTable(compilation.table)!;
    expect(Object.isFrozen(snapshot.rules[0].outputs[0].resources)).toBe(true);
    expect(
      compileQualifiedDemand({
        ...input,
        demands: [{ id: 'p', kind: 'producer', ports: [rawPort('source', 1)] }],
      }).status,
    ).toBe('unsupported');
    expect(
      compileQualifiedDemand({
        ...input,
        demands: [
          {
            id: 'p',
            kind: 'path',
            alternatives: [{ port: rawPort('source'), roles: [{ role: 0, demands: [] }] }],
          },
        ],
      }).status,
    ).toBe('unsupported');
    expect(
      compileQualifiedDemand({
        ...input,
        goal: { fact: 'g', demands: ['unknown'] },
      }).status,
    ).toBe('unsupported');
    let invoked = false;
    const accessor = { ...input };
    Object.defineProperty(accessor, 'rules', {
      get: () => {
        invoked = true;
        return input.rules;
      },
    });
    expect(compileQualifiedDemand(accessor).status).toBe('unsupported');
    expect(invoked).toBe(false);
    const empty = compile(fixture([], { fact: 'g', demands: [] }, [], { extraFacts: ['g'] }));
    expect(empty.grammar.transitions).toEqual([]);
    expect(typed(empty)).toBeUndefined();
  });
});

type Tree = {
  readonly instance: string;
  readonly output: number;
  readonly children: readonly Tree[];
};
/** Deliberately tiny independent raw occurrence-tree enumeration: no typed atoms or transitions. */
function trees(input: QualifiedDemandInput, fact: string, depth: number, paid: ReadonlySet<string>): readonly Tree[] {
  if (depth === 0) return [];
  const result: Tree[] = [];
  for (const rule of input.rules)
    for (let output = 0; output < rule.outputs.length; output++) {
      if (rule.outputs[output].fact !== fact || !rule.outputs[output].resources.every((id) => paid.has(id))) continue;
      let choices: readonly (readonly Tree[])[] = [[]];
      for (const child of rule.hypotheses)
        choices = choices.flatMap((prefix) => trees(input, child, depth - 1, paid).map((tree) => [...prefix, tree]));
      for (const children of choices) result.push({ instance: rule.id, output, children });
    }
  return result;
}
function treeWitness(compilation: QualifiedDemandCompilation, tree: Tree): QualifiedConcreteWitness {
  const nodes: QualifiedConcreteOccurrence[] = [];
  const build = (tree: Tree): QualifiedConcretePort => {
    const children = tree.children.map(build),
      id = `n${nodes.length}`;
    nodes.push({
      id,
      instance: tree.instance,
      dependencies: children.map((port, role) => ({
        kind: 'math',
        role,
        port,
      })),
    });
    return { occurrence: id, output: tree.output };
  };
  return concrete(compilation, build(tree), nodes);
}

it('matches independent tiny raw-tree acceptance and minimum union cost for every affordable mask', () => {
  // Envelope: two raw facts; free []->a; two unit rules; arity <=1; D<=3; all 4 masks.
  const hypotheses = [[], ['a'], ['b']] as const,
    outputs = ['a', 'b'] as const;
  const shapes = hypotheses.flatMap((hypothesis) => outputs.map((output) => ({ hypothesis, output })));
  for (const first of shapes)
    for (const second of shapes)
      for (const depth of [1, 2, 3]) {
        const rules = [
          rule('source', [], ['a'], true),
          rule('r0', first.hypothesis, [first.output]),
          rule('r1', second.hypothesis, [second.output]),
        ];
        const demands: QualifiedDemand[] = [
          {
            id: 'M',
            kind: 'contains',
            ports: [rawPort('r0')],
            channels: ['math'],
          },
          {
            id: 'N',
            kind: 'contains',
            ports: [rawPort('r1')],
            channels: ['math'],
          },
          { id: 'avoid-b', kind: 'avoid', facts: ['b'], channels: ['math'] },
          { id: 'producer', kind: 'producer', ports: [rawPort('r1')] },
        ];
        for (const goalDemands of [[], ['M', 'N'], ['avoid-b'], ['producer']]) {
          const input = fixture(rules, { fact: 'a', demands: goalDemands }, demands, { depth, extraFacts: ['a', 'b'] }),
            compilation = compile(input);
          let rawMinimum = Infinity,
            typedMinimum = Infinity;
          for (let mask = 0; mask < 4; mask++) {
            const paid = ['work:r0', 'work:r1'].filter((_, index) => mask & (1 << index));
            const accepted = trees(input, 'a', depth, new Set(paid))
              .map((tree) =>
                monitorQualifiedDemandWitness(compilation.table, treeWitness(compilation, tree), { affordableResources: paid }),
              )
              .filter((result) => result.status === 'accepted');
            const candidate = typed(compilation, paid);
            expect(Boolean(candidate), JSON.stringify([first, second, depth, goalDemands, paid])).toBe(accepted.length > 0);
            for (const result of accepted) if (result.status === 'accepted') rawMinimum = Math.min(rawMinimum, result.analysis.total.cost);
            if (candidate) {
              const erased = eraseQualifiedDemandWitness(compilation, candidate, { affordableResources: paid });
              expect(erased.status).toBe('accepted');
              if (erased.status === 'accepted') typedMinimum = Math.min(typedMinimum, erased.analysis.total.cost);
            }
          }
          expect(typedMinimum).toBe(rawMinimum);
        }
      }
});

function sharedRoundtrip(compilation: QualifiedDemandCompilation) {
  const converted = qualifiedDemandResourceInput(compilation);
  if (converted.status !== 'complete') throw Error(`${converted.status}: ${converted.reason}`);
  const admitted = validateResourceClosureProblem(converted.input);
  if (admitted.status !== 'validated') throw Error(`${admitted.status}: ${admitted.reason}`);
  const created = createResourceClosureOracle(admitted.problem, Object.keys(converted.input.weights));
  if (created.status !== 'running') throw Error(created.reason);
  let result = created.oracle.advance(256),
    turns = 0;
  while (result.status === 'running') {
    if (++turns > 100) throw Error('The tiny shared roundtrip did not finish');
    result = created.oracle.advance(256);
  }
  if (result.status !== 'feasible') return { input: converted.input, decision: result, erased: undefined };
  const wire = resourceClosureWitnessView(admitted.problem, result.witness).wire;
  const ref = (reference: { readonly node: number; readonly output: number }) => {
    expect(reference.output).toBe(0);
    return `backend:${reference.node}`;
  };
  const typedWitness: QualifiedTypedWitness = {
    identity: compilation.grammar.identity,
    roots: wire.roots.map(ref),
    occurrences: wire.nodes.map((node, index) => ({
      id: `backend:${index}`,
      transition: node.instance,
      dependencies: node.premises.map(ref),
    })),
  };
  const erased = eraseQualifiedDemandWitness(compilation, typedWitness, { affordableResources: wire.availableResources });
  if (erased.status !== 'accepted') throw Error(`${erased.status}: ${erased.reason}`);
  expect(erased.analysis.total.resources).toEqual(result.witness.usedResources);
  expect(erased.analysis.total.cost).toBe(result.witness.cost);
  expect(erased.analysis.total.depth).toBe(result.witness.height);
  return { input: converted.input, decision: result, erased };
}

describe('qualified shared-backend conversion', () => {
  it('preserves full D, shared prices and repeated qualified raw occurrences through the owned backend', () => {
    const input = fixture(
      [rule('source', [], ['s'], true), rule('e', ['s'], ['f']), rule('d', ['f'], ['s'])],
      { fact: 'f', demands: ['M', 'N'] },
      [
        { id: 'M', kind: 'contains', ports: [rawPort('e')], channels: ['math'] },
        { id: 'N', kind: 'contains', ports: [rawPort('d')], channels: ['math'] },
      ],
    );
    expect(sharedRoundtrip(compile({ ...input, depth: 3 })).decision.status).toBe('infeasible');
    const result = sharedRoundtrip(compile({ ...input, depth: 4 }));
    expect(result.decision.status).toBe('feasible');
    expect(result.input.profile).toBe('shared-unit-full-depth-v1');
    expect(result.input.metric).toBe(QUALIFIED_DEMAND_METRIC);
    expect(result.input.goalContract).toBe('finite-typed-roots');
    expect(result.input.depth).toBe(4);
    expect(result.erased!.analysis.total.cost).toBe(2);
    expect(result.erased!.applications.filter((application) => application.instance === 'e')).toHaveLength(2);
  });

  it('retains free nonleaf depth, duplicate AND roots and all performed history work', () => {
    const rules = [rule('source', [], ['s'], true), rule('free-a', ['s'], ['a'], true), rule('free-b', ['a'], ['g'], true)];
    const free = sharedRoundtrip(compile(fixture(rules, { fact: 'g', demands: [] }, [], { depth: 3 })));
    expect(free.decision.status).toBe('feasible');
    expect(free.erased!.analysis.total).toEqual({ resources: [], cost: 0, depth: 3 });
    expect(sharedRoundtrip(compile(fixture(rules, { fact: 'g', demands: [] }, [], { depth: 2 }))).decision.status).toBe('infeasible');
    const paidRules = [rule('source', [], ['s'], true), rule('a', ['s'], ['x']), rule('b', ['s'], ['g'])];
    const prefix: QualifiedDemandInput['prefix'] = {
      context: frame,
      occurrences: [
        { id: 's', instance: 'source', fullOutputs: ['s'], dependencies: [] },
        { id: 'a', instance: 'a', fullOutputs: ['x'], dependencies: [math(0, 's')] },
      ],
      performed: [pinPort('a')],
    };
    const history = sharedRoundtrip(compile(fixture(paidRules, { fact: 'g', demands: [] }, [], { prefix })));
    expect(history.input.roots).toHaveLength(2);
    expect(history.erased!.analysis.finalProof.cost).toBe(1);
    expect(history.erased!.analysis.total.cost).toBe(2);
    const duplicate = sharedRoundtrip(compile(fixture(paidRules, { fact: 'x', demands: [], pin: pinPort('a') }, [], { prefix })));
    expect(duplicate.input.roots).toHaveLength(2);
    expect(duplicate.input.roots[0]).toBe(duplicate.input.roots[1]);
    expect(duplicate.erased!.analysis.total.cost).toBe(1);
  });

  it('retains complete world and role identity and reports conversion cutoffs without a partial input', () => {
    const compilation = compile(fixture([rule('source', [], ['g'], true)], { fact: 'g', demands: [] }));
    const converted = qualifiedDemandResourceInput(compilation);
    if (converted.status !== 'complete') throw Error(converted.reason);
    expect(JSON.parse(converted.input.context.source)).toEqual({ source: frame.source, world: frame.world });
    expect(JSON.parse(converted.input.context.proof).qualifiedGrammar).toBe(compilation.grammar.identity);
    expect(converted.input.context.generationCoverage).toBe('unknown');
    expect(
      converted.input.instances.every(
        (instance) =>
          instance.outputs.length === 1 &&
          instance.ports.length === 1 &&
          instance.ports[0].length === 0 &&
          instance.introduces.length === 0,
      ),
    ).toBe(true);
    expect(Object.isFrozen(converted.input.instances[0].core)).toBe(true);
    const interrupted = qualifiedDemandResourceInput(compilation, { checkpoint: () => false });
    expect(interrupted.status).toBe('incomplete');
    expect('input' in interrupted).toBe(false);
    expect(qualifiedDemandResourceInput(compilation, { limits: { transitions: 0 } }).status).toBe('incomplete');
    expect(qualifiedDemandResourceInput({ ...compilation }).status).toBe('unsupported');
  });
});
