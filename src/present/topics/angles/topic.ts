import type { Topic } from '../../engine/topic';
import { diagramStage } from '../../stage/diagram';
import { anglesFrame } from './frame';
import { BASE, BRANCHES, PARTS, STEPS, TABLE, TITLE } from './story';
import { WORKSPACE } from './workspace';

export const topic: Topic = {
  title: TITLE,
  parts: PARTS,
  steps: STEPS,
  base: BASE,
  table: TABLE,
  branches: BRANCHES,
  workspace: WORKSPACE,
  createStage: (mounts, theme, tier) => diagramStage(mounts, theme, tier, anglesFrame),
};
