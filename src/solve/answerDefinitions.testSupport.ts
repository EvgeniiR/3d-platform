import { packAnswerDefinitions, type AnswerDefinitions } from './answerDefinitions';

/** Display-only fixture: no solver, admission, search or replay. */
export function definitionFixture(value = '20', count = 12): AnswerDefinitions {
  return packAnswerDefinitions({
    unscaledAnswerTex: `S=\\sqrt{q_{${count - 1}}}`,
    roots: [`q${count - 1}`],
    rows: Array.from({ length: count }, (_, i) => ({
      id: `row-${i}`,
      symbol: `q${i}`,
      uses: i ? [`q${i - 1}`] : [],
      tex: i ? `q_{${i}}=q_{${i - 1}}+1` : `q_0=${value}`,
      profile: { physicalRows: 1, maxSummands: i ? 2 : 1 },
    })),
  });
}
