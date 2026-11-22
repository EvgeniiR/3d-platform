import { useLayoutEffect, useMemo, useState } from 'react';
import type { Cue } from '../../solve/types';
import { tr } from '../../i18n/messages';
import { measuredLabel } from '../../math/dimension';
import { canonicalExpression } from '../../math/parse';
import { vEq } from '../../math/vec3';
import { COORDINATE_PLANES, coordinatePlaneLabel, type CoordinatePlane } from '../../model/coordinateFrame';
import { canonicalTriangleFace } from '../../model/definitions';
import { canonicalEdgeKey, canonicalFaceKey } from '../../model/sceneObjects';
import { faceName, lineEndsForDisplay, lineNameForDisplay, pointName } from '../../model/sceneNames';
import { describeSection } from '../../model/sceneWording';
import type { OffsetLength, TriangleSupportPlane } from '../../model/types';
import { planRayLength, previewLengthPoints, type RayLength, type TriangleLengths } from '../../app/lengthConstructions';
import { edgeLine } from '../../app/segmentNames';
import type { SceneObjectSelection } from '../../app/selection';
import { Button, Field } from '../atoms';
import { AddSubmit } from './addSubmit';
import { OperandSelect } from './OperandSelect';
import type { FigurePanelProps } from './types';

export type LengthFormKind = 'ray-length-form' | 'ray-length-source-form' | 'triangle-lengths-form';

type Choice = { value: string; label: string };
type LengthDraft = { mode: 'expr' | 'segment'; value: string; segment: string };
const EMPTY_LENGTH: LengthDraft = { mode: 'expr', value: '', segment: '' };
const NO_PREVIEW: readonly Cue[] = [];
const SIDES = [1, -1] as const;

function lengthDefinition(length: LengthDraft, lineChoices: readonly Choice[]): OffsetLength | null {
  if (length.mode === 'expr') {
    const value = canonicalExpression(length.value);
    return value.trim() ? { kind: 'expr', value } : null;
  }
  if (!lineChoices.some((option) => option.value === length.segment)) return null;
  const [from, to] = length.segment.split('|');
  return { kind: 'to-point', from, to };
}

function planeDefinition(value: string, choices: readonly (Choice & { refs?: readonly string[] })[]): TriangleSupportPlane | null {
  const choice = choices.find((option) => option.value === value);
  if (!choice) return null;
  if (choice.refs) return { kind: 'face', refs: canonicalTriangleFace(choice.refs).refs };
  if (value.startsWith('section:')) return { kind: 'section', id: value.slice('section:'.length) };
  return { kind: 'coordinate', plane: value as CoordinatePlane };
}

function LengthField({
  label,
  draft,
  onChange,
  lines,
  retainSource,
}: {
  label: string;
  retainSource?: true;
  draft: LengthDraft;
  onChange: (draft: LengthDraft) => void;
  lines: readonly Choice[];
}) {
  return (
    <fieldset className="length-construction__distance">
      <legend>{label}</legend>
      <div className="length-construction__choices">
        <Button active={draft.mode === 'expr'} onClick={() => onChange({ ...draft, mode: 'expr' })}>
          {tr('Значение')}
        </Button>
        <Button active={draft.mode === 'segment'} onClick={() => onChange({ ...draft, mode: 'segment' })}>
          {tr('Длина отрезка')}
        </Button>
      </div>
      {draft.mode === 'expr' ? (
        <input
          className="text-input"
          aria-label={label}
          value={draft.value}
          onChange={(event) => onChange({ ...draft, value: event.target.value })}
          placeholder="3, 5/2, √2"
        />
      ) : (
        <OperandSelect
          operand="line"
          retainSource={retainSource}
          ariaLabel={label}
          value={draft.segment}
          options={[{ value: '', label: tr('— отрезок —') }, ...lines]}
          onChange={(segment) => onChange({ ...draft, segment })}
        />
      )}
    </fieldset>
  );
}

function formStart(props: FigurePanelProps, kind: LengthFormKind, selection?: SceneObjectSelection) {
  const { scene } = props.state;
  if (selection?.kind === 'point') return { a: selection.id, b: '', plane: '', length: EMPTY_LENGTH };
  if (selection?.kind === 'face') return { a: '', b: '', plane: `face:${canonicalFaceKey(selection.ids)}`, length: EMPTY_LENGTH };
  if (selection?.kind === 'section') return { a: '', b: '', plane: `section:${selection.id}`, length: EMPTY_LENGTH };
  if (selection?.kind === 'edge' || selection?.kind === 'segment') {
    if (kind === 'ray-length-source-form') {
      return { a: '', b: '', plane: '', length: { mode: 'segment', value: '', segment: canonicalEdgeKey(...selection.pointIds) } as const };
    }
    const line =
      selection.kind === 'edge'
        ? edgeLine(
            selection.pointIds,
            scene.edgeStyles.find((style) => style.key === selection.key),
          )
        : scene.segments.find((item) => item.id === selection.id);
    const [a, b] = line?.arrow ? [line.a, line.b] : lineEndsForDisplay(scene, ...selection.pointIds);
    return { a, b, plane: '', length: EMPTY_LENGTH };
  }
  return { a: '', b: '', plane: '', length: EMPTY_LENGTH };
}

export function LengthConstructionForm(props: FigurePanelProps & { kind: LengthFormKind; active: boolean; source?: SceneObjectSelection }) {
  const {
    state: { scene },
    resolved,
    edges,
    faces,
    active,
    kind,
    dispatch,
    onLengthPreview,
    onCancelFormOperand,
  } = props;
  const [initial] = useState(() => formStart(props, kind, props.source));
  const [a, setA] = useState(initial.a);
  const [b, setB] = useState(initial.b);
  const [plane, setPlane] = useState(initial.plane);
  const [left, setLeft] = useState<LengthDraft>(initial.length);
  const [right, setRight] = useState<LengthDraft>(EMPTY_LENGTH);
  const [previewShown, setPreviewShown] = useState(true);
  const [side, setSide] = useState<(typeof SIDES)[number] | null>(null);
  const triangle = kind === 'triangle-lengths-form';
  const retainSource = props.source ? true : undefined;

  const lines = useMemo(
    () =>
      [...new Set([...edges, ...scene.segments.map((line) => canonicalEdgeKey(line.a, line.b))])].map((value) => {
        const [start, end] = value.split('|');
        return { value, label: lineNameForDisplay(scene, start, end) };
      }),
    [edges, scene],
  );
  const planes = useMemo(
    () => [
      ...COORDINATE_PLANES.map((value) => ({ value, label: coordinatePlaneLabel(value) })),
      ...faces.map((face) => ({ value: `face:${canonicalFaceKey(face.ids)}`, label: faceName(scene, face.ids), refs: face.ids })),
      ...scene.sections.map((section) => ({ value: `section:${section.id}`, label: describeSection(scene, section) })),
    ],
    [faces, scene],
  );
  const pointOptions = [
    { value: '', label: tr('— точка —') },
    ...scene.points.map((point) => ({ value: point.id, label: pointName(scene, point.id) })),
  ];
  const definition = useMemo<RayLength | TriangleLengths | null>(() => {
    if (!active || !a || !b) return null;
    const fromA = lengthDefinition(left, lines);
    if (fromA === null) return null;
    if (!triangle) return { kind: 'ray-length', a, b, length: fromA };
    const support = planeDefinition(plane, planes);
    const fromB = lengthDefinition(right, lines);
    return support && fromB ? { kind: 'sss-point', a, b, plane: support, fromA, fromB } : null;
  }, [active, a, b, left, right, triangle, plane, lines, planes]);
  const preview = useMemo(
    () =>
      definition &&
      previewLengthPoints(scene, definition.kind === 'ray-length' ? [definition] : SIDES.map((side) => ({ ...definition, side }))),
    [scene, definition],
  );
  const start = resolved.byId.get(a)?.position;
  const end = resolved.byId.get(b)?.position;
  const atStart = !triangle && Boolean(start && preview && 'points' in preview && vEq(start, preview.points[0]));
  const cues = useMemo<readonly Cue[]>(() => {
    if (!previewShown || !preview || !('points' in preview)) return NO_PREVIEW;
    if (!start || !end) return NO_PREVIEW;
    if (!triangle) {
      const point = { kind: 'point', at: preview.points[0], color: 'result' } as const;
      return atStart ? [point] : [{ kind: 'segment', from: start, to: point.at, color: 'result', dashed: true }, point];
    }
    return preview.points.flatMap<Cue>((at, index) => {
      const color = side === SIDES[index] ? 'result' : 'aux';
      return [
        { kind: 'segment', from: start, to: at, color, dashed: true },
        { kind: 'segment', from: end, to: at, color, dashed: true },
        { kind: 'point', at, color, label: String(index + 1) },
      ];
    });
  }, [start, end, atStart, preview, previewShown, triangle, side]);
  useLayoutEffect(() => {
    if (!active || !onLengthPreview) return;
    onLengthPreview(cues);
    return () => onLengthPreview(NO_PREVIEW);
  }, [active, cues, onLengthPreview]);

  const resetSide = () => {
    setSide(null);
    setPreviewShown(true);
  };
  const distanceLabel = (label: string, draft: LengthDraft): string =>
    draft.mode === 'expr' ? measuredLabel(label, props.state.scale) : label;
  const firstLabel = triangle ? tr('Первая точка основания') : tr('Начало луча');
  const secondLabel = triangle ? tr('Вторая точка основания') : tr('Точка направления луча');
  const ready = preview && 'points' in preview && (!triangle || side !== null);
  return (
    <div className="derived-form">
      <Field label={firstLabel}>
        <OperandSelect
          operand="point"
          retainSource={retainSource}
          ariaLabel={firstLabel}
          value={a}
          options={pointOptions}
          onChange={(value) => {
            setA(value);
            resetSide();
          }}
        />
      </Field>
      <Field label={secondLabel}>
        <OperandSelect
          operand="point"
          retainSource={retainSource}
          ariaLabel={secondLabel}
          value={b}
          options={pointOptions}
          onChange={(value) => {
            setB(value);
            resetSide();
          }}
        />
      </Field>
      {a && b ? (
        <p className="hint hint--tight">
          {triangle
            ? tr('Основание {{0}}{{1}}', [pointName(scene, a), pointName(scene, b)])
            : tr('Луч {{0}} → {{1}}', [pointName(scene, a), pointName(scene, b)])}
        </p>
      ) : null}
      {!triangle ? (
        <Button
          disabled={!a || !b || a === b}
          onClick={() => {
            onCancelFormOperand?.();
            setA(b);
            setB(a);
            resetSide();
          }}
        >
          {tr('Поменять точки луча местами')}
        </Button>
      ) : (
        <Field label={tr('Плоскость треугольника')}>
          <OperandSelect
            operand="plane"
            retainSource={retainSource}
            ariaLabel={tr('Плоскость треугольника')}
            value={plane}
            options={[{ value: '', label: tr('— выберите плоскость —') }, ...planes]}
            onChange={(value) => {
              setPlane(value);
              resetSide();
            }}
          />
        </Field>
      )}
      <LengthField
        label={distanceLabel(triangle ? tr('Расстояние от первой точки') : tr('Длина от начала луча'), left)}
        draft={left}
        onChange={(value) => {
          onCancelFormOperand?.();
          setLeft(value);
          resetSide();
        }}
        lines={lines}
        retainSource={retainSource}
      />
      {triangle ? (
        <LengthField
          label={distanceLabel(tr('Расстояние от второй точки'), right)}
          draft={right}
          onChange={(value) => {
            onCancelFormOperand?.();
            setRight(value);
            resetSide();
          }}
          lines={lines}
          retainSource={retainSource}
        />
      ) : null}
      {preview && 'reason' in preview ? (
        <p className="hint" role="status">
          {preview.reason}
        </p>
      ) : null}
      {triangle && preview && 'points' in preview ? (
        <fieldset className="length-construction__distance">
          <legend>{tr('Сторона от основания')}</legend>
          <div className="length-construction__choices">
            {SIDES.map((value, index) => (
              <Button
                key={value}
                active={side === value}
                onClick={() => {
                  onCancelFormOperand?.();
                  setSide(value);
                  setPreviewShown(true);
                }}
              >
                {tr('Сторона {{0}}', [index + 1])}
              </Button>
            ))}
          </div>
        </fieldset>
      ) : null}
      <AddSubmit>
        <Button
          variant="primary"
          disabled={!ready}
          onClick={() => {
            if (!ready || !definition) return;
            setPreviewShown(false);
            if (definition.kind === 'ray-length') {
              const plan = planRayLength(scene, edges, definition);
              dispatch({ type: 'transfer-length', def: definition });
              if (plan.ok && plan.select && (plan.done || atStart)) props.onSelect(plan.select);
            } else if (side !== null) dispatch({ type: 'add-triangle-by-lengths', def: { ...definition, side } });
          }}
        >
          {triangle ? tr('Построить треугольник') : tr('Отложить длину на луче')}
        </Button>
      </AddSubmit>
    </div>
  );
}
