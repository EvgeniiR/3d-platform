import type { Topic } from '../../engine/topic';
import { diagramStage } from '../../stage/diagram';
import { sectionFrame } from './frame';
import { BASE, BRANCHES, GUIDE, PARTS, STEPS, TABLE, TITLE } from './story';
import { WORKSPACE } from './workspace';

export const topic: Topic = {
  title: TITLE,
  parts: PARTS,
  guide: GUIDE,
  base: BASE,
  steps: STEPS,
  branches: BRANCHES,
  table: TABLE,
  workspace: WORKSPACE,
  createStage: (mounts, theme, tier) => diagramStage(mounts, theme, tier, sectionFrame),
};
