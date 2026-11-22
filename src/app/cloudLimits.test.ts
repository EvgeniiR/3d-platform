import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { parseDocument } from './persist';
import { heavySupportedDocument } from './cloudLimits.testSupport';
import {
  checkedCloudPayload,
  checkedCloudRevision,
  checkedCloudTimestamp,
  CLOUD_PAYLOAD_MAX_BYTES,
  CLOUD_REVISION_MAX,
  CLOUD_TIMESTAMP_MAX_BYTES,
  isCloudRevision,
  isCloudTimestamp,
  utf8ByteSize,
} from './cloudLimits';

describe('Cloud payload budget', () => {
  it('leaves a measured margin above the heavy supported scene', () => {
    const document = heavySupportedDocument();
    const parsed = parseDocument(document);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(computeFigure(parsed.document.scene, resolveScene(parsed.document.scene)).analysis.status).toBe('valid');
    const bytes = utf8ByteSize(JSON.stringify(document));
    // The exact fixture size exposes format changes, including the saved method code and
    // the way solution steps open and the projection.
    expect(bytes).toBe(147_549);
    // The 1 MiB limit holds such a scene seven times over: a heavy document within the product
    // scope is no longer close to the boundary, and only work outside it can now run into it.
    expect(CLOUD_PAYLOAD_MAX_BYTES / bytes).toBeGreaterThan(7.1);
    expect(CLOUD_PAYLOAD_MAX_BYTES / bytes).toBeLessThan(7.15);
    expect(checkedCloudPayload(document)).toBe(JSON.stringify(document));
  });

  it('stops an oversized UTF-8 payload before the network call', () => {
    expect(() => checkedCloudPayload({ text: 'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES) })).toThrow(/облачный предел/);
  });

  it('holds the revision bounds that the server and the database must repeat', () => {
    expect(checkedCloudRevision(1)).toBe(1);
    expect(checkedCloudRevision(CLOUD_REVISION_MAX)).toBe(CLOUD_REVISION_MAX);
    expect(isCloudRevision(0)).toBe(false);
    expect(isCloudRevision(CLOUD_REVISION_MAX + 1)).toBe(false);
    expect(isCloudRevision(1.5)).toBe(false);
    expect(() => checkedCloudRevision(CLOUD_REVISION_MAX + 1)).toThrow(/Номер версии задачи/);
  });

  it('limits a timestamp by length only: a string up to 64 UTF-8 bytes with no date parsing', () => {
    expect(checkedCloudTimestamp('', 'createdAt')).toBe('');
    expect(checkedCloudTimestamp('я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES / 2), 'updatedAt')).toBe('я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES / 2));
    expect(isCloudTimestamp('не дата, но предел это разрешает')).toBe(true);
    expect(isCloudTimestamp(`${'я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES / 2)}я`)).toBe(false);
    expect(isCloudTimestamp(123)).toBe(false);
    expect(() => checkedCloudTimestamp('я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES), 'createdAt')).toThrow(
      /Дата сохранения в облаке повреждена \(createdAt\)/,
    );
  });
});
