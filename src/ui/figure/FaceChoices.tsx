/** Explicit owner choices keep coincident faces reachable without changing the lesson. */
import { tr } from '../../i18n/messages';
import { hiddenObjects } from '../../app/visibility';
import type { FigureFace } from '../../model/figure';
import { coplanarFaceChoices, polyhedronFaceName } from '../../app/polyhedronFaces';
import { sameSelection, selectionKey, type SceneObjectSelection } from '../../app/selection';
import { Button } from '../atoms';
import { PanelDisclosure } from './panelParts';
import type { FigurePanelProps } from './types';

export function CoplanarFaceChoices({
  props,
  face,
  selection,
}: {
  props: FigurePanelProps;
  face: FigureFace;
  selection: SceneObjectSelection;
}) {
  const choices = coplanarFaceChoices(props.state.scene, props.faces, props.polyhedra, face, hiddenObjects(props.state).polyhedra);
  if (!choices.some((choice) => !sameSelection(choice.selection, selection))) return null;
  return (
    <PanelDisclosure title={tr('Грани в этой плоскости')}>
      <div className="action-group">
        {choices.map((choice) => (
          <span
            key={selectionKey(choice.selection)}
            className="object-action-entry"
            onFocus={() => props.onHover(choice.selection)}
            onBlur={() => props.onHover(null)}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') props.onHover(choice.selection);
            }}
            onPointerLeave={() => props.onHover(null)}
          >
            <Button variant="ghost" active={sameSelection(choice.selection, selection)} onClick={() => props.onSelect(choice.selection)}>
              {choice.label}
            </Button>
          </span>
        ))}
      </div>
    </PanelDisclosure>
  );
}

export function PolyhedronFaceChoices({ props, id }: { props: FigurePanelProps; id: string }) {
  const owner = props.state.scene.polyhedra.find((body) => body.id === id);
  const body = props.polyhedra.find((body) => body.id === id);
  if (!owner || hiddenObjects(props.state).polyhedra.has(id) || !body || body.error !== null) return null;
  return (
    <PanelDisclosure title={tr('Грани многогранника')}>
      <div className="action-group">
        {body.faces.map((face) => {
          const selection = { kind: 'polyhedron-face' as const, polyhedronId: id, ids: [...face.ids] };
          return (
            <span
              key={selectionKey(selection)}
              className="object-action-entry"
              onFocus={() => props.onHover(selection)}
              onBlur={() => props.onHover(null)}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') props.onHover(selection);
              }}
              onPointerLeave={() => props.onHover(null)}
            >
              <Button variant="ghost" onClick={() => props.onSelect(selection)}>
                {polyhedronFaceName(props.state.scene, selection)}
              </Button>
            </span>
          );
        })}
      </div>
    </PanelDisclosure>
  );
}
