import { tr } from '../i18n/messages';
import { useMemo } from 'react';
import type { CatalogBackend } from './catalog';
import { HttpCatalogBackend } from '../cloud/httpCatalog';
import { cloudConfigured } from '../cloud/config';
import { cloudE2eEnabled } from '../testing/cloudE2e';
import { emptyMemoryCatalog, MemoryCatalogBackend, type MemoryCatalogState } from '../testing/memoryCatalog';

let testState: MemoryCatalogState | null = null;
const TEST_STORAGE_KEY = 'stereometry:test-catalog:v1';
function testBackend(uid: string | null): CatalogBackend {
  if (!testState) {
    try {
      testState = JSON.parse(localStorage.getItem(TEST_STORAGE_KEY) ?? 'null') as MemoryCatalogState | null;
    } catch {
      /* A test can disable browser storage. */
    }
    testState ??= emptyMemoryCatalog();
  }
  return new MemoryCatalogBackend(
    testState,
    uid,
    () => {
      try {
        localStorage.setItem(TEST_STORAGE_KEY, JSON.stringify(testState));
      } catch {
        /* Keep the test service available in memory. */
      }
    },
    () => {
      if (navigator.onLine === false) throw new Error(tr('Нет сети. Подключитесь и повторите попытку.'));
    },
  );
}

/** Profile and public interactions do not recreate the account document session. */
export function useCatalogBackend(uid: string | null): CatalogBackend | null {
  return useMemo(() => (cloudE2eEnabled ? testBackend(uid) : cloudConfigured ? new HttpCatalogBackend() : null), [uid]);
}
