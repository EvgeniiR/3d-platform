/** The contract between the shared inspector and the inspector of each kind of object. */

import type { ReactNode } from 'react';
import type { V3 } from '../../math/vec3';
import type { Measurement } from '../../model/measures';
import type { Scene } from '../../model/types';
import type { FigurePanelProps } from './types';

/** What one object kind's inspector body needs from the shared inspector (`ObjectInspector`). */
export interface InspectorContext {
  props: FigurePanelProps;
  scene: Scene;
  /** The grouped action buttons of the selected object. */
  main: ReactNode;
  /** The less frequent construction, task and view groups precede appearance. */
  furtherActions: ReactNode;
  /** The same groups with a control of the line's own — the direction of a vector — standing inside the group of lines. */
  furtherActionsWith: (lines: ReactNode) => ReactNode;
  /** The visible appearance block with the palette and optional line direction. */
  appearance: (style?: ReactNode, secondary?: ReactNode, lineStyle?: string | null) => ReactNode;
  /** The destructive actions, or nothing. */
  removals: ReactNode;
  title: string;
  nameOf: (id: string) => string;
  positionOf: (id: string) => V3 | null;
  /** The panel around a body: header, confirmation, the "?" and the guarded measurements after mathematical commands. */
  shell: (heading: string, body: ReactNode, measure?: readonly Measurement[], reserveMeasureSlot?: boolean) => ReactNode;
  /** What an object that vanished from the scene shows. */
  unavailable: ReactNode;
}
