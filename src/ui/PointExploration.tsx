import { tr } from '../i18n/messages';
import type { MeasureScale } from '../math/dimension';
import { displayName } from '../math/format';
import type { PlaybackSession } from '../app/pointPlayback';
import type { PointPlayback } from '../app/usePointPlayback';
import type { HiddenObjects } from '../app/visibility';
import { distanceReading, sectionAreaReading } from '../model/explorationMeasures';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { describeSection } from '../model/sceneWording';
import { resolveSections } from '../model/sections';
import { SPACE_TARGET } from '../model/types';
import { ExplorationSamples } from './ExplorationSamples';

export function PointExploration({
  playback,
  session,
  position,
  scale,
  hidden,
}: {
  playback: PointPlayback;
  session: PlaybackSession;
  position: string;
  scale: MeasureScale;
  hidden: Pick<HiddenObjects, 'points' | 'sections'>;
}) {
  const { scene, plan } = session;
  const point = scene.points.find((candidate) => candidate.id === plan.pointId);
  if (!point) return null;
  const choices = [
    ...scene.points
      .filter((other) => other.id !== point.id && !hidden.points.has(other.id))
      .map((other) => ({
        id: `point:${other.id}`,
        label: tr('Расстояние между {{0}} и {{1}}', [displayName(point.name), displayName(other.name)]),
      })),
    ...scene.sections
      .filter((section) => section.target !== SPACE_TARGET && !hidden.sections.has(section.id))
      .map((section) => ({
        id: `section:${section.id}`,
        label: tr('Площадь · {{0}}', [describeSection(scene, section)]),
      })),
  ];

  return (
    <ExplorationSamples
      key={JSON.stringify([scale, choices.map((choice) => choice.id)])}
      choices={choices}
      share={session.share}
      position={position}
      measure={(choice) => {
        playback.pause();
        const drawn = playback.scene;
        const resolved = resolveScene(drawn);
        if (choice.startsWith('point:')) {
          return distanceReading(
            resolved.byId.get(point.id)?.position ?? null,
            resolved.byId.get(choice.slice('point:'.length))?.position ?? null,
            scale,
          );
        }
        const { faces } = computeFigure(drawn, resolved);
        const cut = resolveSections(drawn, resolved, faces).find((section) => `section:${section.id}` === choice);
        return sectionAreaReading(cut, scale);
      }}
    />
  );
}
