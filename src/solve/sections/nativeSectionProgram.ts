/** Constructor-free native program entry; the shared implementation keeps its private capability distinct. */
export {
  checkNativeSectionProgram,
  nativeSectionProgramView,
  nativeSectionProgramStats,
  NativeSectionProgramInterruption,
  type CheckedSectionProgram,
  type NativeSectionProgramView,
  type NativeSectionProgramStats,
  type NativeSectionProgramRequest,
} from './sectionProgram';

/** @public Result of the constructor-free native program entry. */
export type { NativeSectionProgramResult } from './sectionProgram';
