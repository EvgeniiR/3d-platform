import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCaptureArguments } from './capture.mjs';

const args = [
  'manifest',
  '--inputs',
  'original-inputs.json',
  '--task',
  'school-box-diagonal-section',
  '--method',
  'synthetic',
  '--file',
  'capture.bin',
];
test('capture CLI requires an explicit original request, output and bounded prefix', () => {
  assert.equal(parseCaptureArguments(args).maximum, 1);
  for (const extra of [
    ['--maximum', '0'],
    ['--maximum', '33'],
    ['--maximum', '1', '--maximum', '2'],
    ['--unknown', '1'],
  ])
    assert.throws(() => parseCaptureArguments([...args, ...extra]));
  assert.throws(() => parseCaptureArguments(args.map((value) => (value === 'synthetic' ? 'volume' : value))));
  assert.throws(() => parseCaptureArguments(['capture']));
});
