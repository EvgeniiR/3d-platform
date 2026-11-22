import { useMemo, useState } from 'react';
import { tr } from '../../i18n/messages';
import { dihedralSubmit, dihedralWitnessLabel, planDihedral, type DihedralRequest } from '../../app/dihedralConstruction';
import type { Action } from '../../app/store';
import { displayName } from '../../math/format';
import { lineNameForDisplay } from '../../model/sceneNames';
import { canonicalEdgeKey } from '../../model/sceneObjects';
import type { ResolvedScene, Scene } from '../../model/types';
import { Button, Field } from '../atoms';
import { AddSubmit } from './addSubmit';
import { OperandSelect } from './OperandSelect';

export function DihedralForm({
  scene,
  resolved,
  edges,
  dispatch,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  edges: ReadonlySet<string>;
  dispatch: (action: Action) => void;
}) {
  const [line, setLine] = useState('');
  const [vertex, setVertex] = useState('');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const lines = new Set([...edges, ...scene.segments.map(({ a, b }) => canonicalEdgeKey(a, b))]);
  const lineLabel = tr('Ребро двугранного угла');
  const vertexLabel = tr('Вершина линейного угла');
  const points = scene.points.map(({ id, name }) => ({ value: id, label: displayName(name) }));
  const request: DihedralRequest | null = useMemo(() => {
    if (!line || !first || !second) return null;
    const [a, b] = line.split('|');
    return { edge: [a, b], vertex: vertex || null, witnesses: [first, second] };
  }, [line, vertex, first, second]);
  const plan = useMemo(() => request && planDihedral(scene, resolved, edges, request), [scene, resolved, edges, request]);
  return (
    <>
      <Field label={lineLabel}>
        <OperandSelect
          operand="line"
          ariaLabel={lineLabel}
          value={line}
          options={[
            { value: '', label: tr('— прямая —') },
            ...Array.from(lines, (value) => {
              const [a, b] = value.split('|');
              return { value, label: lineNameForDisplay(scene, a, b) };
            }),
          ]}
          onChange={setLine}
        />
      </Field>
      <Field label={vertexLabel}>
        <OperandSelect
          operand="point"
          ariaLabel={vertexLabel}
          value={vertex}
          options={[{ value: '', label: tr('Середина ребра') }, ...points]}
          onChange={setVertex}
        />
      </Field>
      <p className="hint hint--tight">{tr('Выберите по одной точке в каждой полуплоскости, вне прямой ребра.')}</p>
      {([first, second] as const).map((value, index) => {
        const label = dihedralWitnessLabel(index);
        return (
          <Field key={label} label={label}>
            <OperandSelect
              operand="point"
              ariaLabel={label}
              value={value}
              options={[{ value: '', label: tr('— точка —') }, ...points]}
              onChange={index === 0 ? setFirst : setSecond}
            />
          </Field>
        );
      })}
      {plan && (!plan.ok || plan.done) ? (
        <p className="hint" role="status">
          {plan.ok ? plan.message : plan.reason}
        </p>
      ) : null}
      <AddSubmit>
        <Button
          variant="primary"
          disabled={!plan?.ok || plan.done}
          onClick={() => {
            if (request && plan?.ok && !plan.done) dispatch({ type: 'add-dihedral-angle', request });
          }}
        >
          {dihedralSubmit}
        </Button>
      </AddSubmit>
    </>
  );
}
