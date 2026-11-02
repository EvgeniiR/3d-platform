/** Structural teaching hints only; semantic publication checks actual bilingual paragraph bounds. */
import { techniquePartition } from '../planning/techniques/presentation';
import type { RenderPolicy } from './types';

export const SCHOOL_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'checked-school-arguments-v1',
  partition: (proof) => techniquePartition(proof),
  group: (blocks) => blocks.map((block) => block.applications.map((application) => application.id)),
  split: (block) => block.applications.map((application) => [application.id]),
});
