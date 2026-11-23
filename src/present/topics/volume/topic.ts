import type { Topic } from '../../engine/topic';
import { diagramStage } from '../../stage/diagram';
import { volumeFrame } from './frame';
import { story } from './story';
import { WORKSPACE } from './workspace';

export const topic: Topic = {
  ...story,
  workspace: WORKSPACE,
  createStage: (mounts, theme, tier) => diagramStage(mounts, theme, tier, volumeFrame),
};
