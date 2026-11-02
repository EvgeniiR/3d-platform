/** School presentation fixtures come from the same ordinary proof owner as the product. */
import { SECTION_RULES } from './registry';
import { sectionArgumentFrame } from './argumentSource';
import { sectionInput } from './prepare.testSupport';
import { solveSection } from './solve';

export function teachingFixture(family: 'cube' | 'pyramid' = 'pyramid', fan = false, authored = false, size = '6', share = '1/3') {
  const input = { ...sectionInput(family, share, size), method: 'synthetic' as const, chapter: 'perpendicularity' as const };
  if (authored) input.scene!.points.find((point) => point.id === (family === 'pyramid' ? 'M' : 'K'))!.name = 'Authored midpoint';
  const rules = fan ? SECTION_RULES.filter((rule) => rule.id !== 'section.area-perpendicular-diagonals') : SECTION_RULES;
  const result = solveSection(input, 'section', { rules });
  if (result.status !== 'proved') throw Error(`Teaching fixture: ${result.status}`);
  return { ...result, recipe: sectionArgumentFrame(result.snapshot, result.proof) };
}
