import { useMemo } from 'react';
import { tr } from '../../i18n/messages';
import type { MeasureScale } from '../../math/dimension';
import { ratNeg, type Rat } from '../../math/rational';
import { shareText } from '../../app/pointPlayback';
import { sectionAreaReading, sectionVolumeReading } from '../../model/explorationMeasures';
import type { FigureFace } from '../../model/figure';
import { sectionBasePlane, sectionTarget, type ResolvedSection } from '../../model/sections';
import type { ResolvedScene, Scene, SceneSection } from '../../model/types';
import { ExplorationSamples } from '../ExplorationSamples';

export function SectionExploration({
  scene,
  resolved,
  faces,
  section,
  cut,
  scale,
  share,
  reversed,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  section: SceneSection;
  cut: ResolvedSection | undefined;
  scale: MeasureScale;
  share: Rat;
  reversed: boolean;
}) {
  const base = useMemo(() => sectionBasePlane(scene, resolved, section), [scene, resolved, section]);
  const sourceKey = useMemo(() => {
    const target = sectionTarget(scene, resolved, faces, section.target);
    // Invalidate readings if the starting plane, target geometry or scale changes. A shift
    // moves only the cutting plane, so it keeps the readings from previous stops.
    const source =
      typeof target === 'string'
        ? target
        : target.kind === 'polyhedron'
          ? faces.map((face) => face.positions)
          : target.kind === 'body'
            ? target.geometry
            : null;
    return JSON.stringify([section.id, base, source, scale], (_key, value) => (typeof value === 'bigint' ? String(value) : value));
  }, [scene, resolved, faces, section.id, section.target, base, scale]);
  const choices = [{ id: 'area', label: tr('Площадь сечения') }];
  if (section.target === undefined) {
    choices.push(
      { id: 'start', label: tr('Объём части в сторону левого края шкалы') },
      { id: 'end', label: tr('Объём части в сторону правого края шкалы') },
    );
  }

  const position = reversed ? ratNeg(share) : share;
  const startSide = reversed ? 1 : 0;
  const endSide = reversed ? 0 : 1;

  return (
    <>
      <p className="hint hint--tight">
        {tr('Положение — доля ширины тела от исходной плоскости. Знак «+» соответствует движению вправо по шкале.')}
      </p>
      <ExplorationSamples
        key={sourceKey}
        choices={choices}
        share={position}
        position={shareText(position)}
        measure={(id) =>
          id === 'area'
            ? sectionAreaReading(cut, scale)
            : sectionVolumeReading(cut, base, faces, id === 'start' ? startSide : endSide, scale)
        }
      />
    </>
  );
}
