import { setAppLocale } from '../i18n/locale';
import type { ClassVariantsCommand, ClassVariantsResponse } from './classVariantsProtocol';
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ClassVariantsCommand>) => void) | null;
  postMessage: (response: ClassVariantsResponse) => void;
};
// A worker owns one job and one locale. Termination interrupts even synchronous math.
scope.onmessage = async ({ data }) => {
  scope.onmessage = null;
  const { id, taskToken, selectionKey, locale } = data;
  try {
    setAppLocale(locale);
    const { executeClassVariantsCommand } = await import('./classVariantsExecution');
    await executeClassVariantsCommand(data, (response) => scope.postMessage(response));
  } catch (error) {
    scope.postMessage({
      id,
      taskToken,
      selectionKey,
      locale,
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
