import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';

it('keeps the outgoing build available, expires retired hashes, and rejects incomplete builds', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'publish-static-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, 'build');
  const target = join(directory, 'served');
  const publish = () => spawnSync(process.execPath, ['infra/publish-static.mjs', source, target], { encoding: 'utf8' });
  const read = (name: string) => readFile(join(target, name), 'utf8');
  const build = async (version: string, includeEntry = true) => {
    await rm(source, { recursive: true, force: true });
    await mkdir(join(source, 'assets'), { recursive: true });
    const reading = ['', 'en/'].flatMap((prefix) =>
      ['library/', 'topics/sample/', 'problems/' + version + '/'].map((path) => prefix + path),
    );
    for (const path of reading) {
      await mkdir(join(source, path), { recursive: true });
      await writeFile(join(source, path, 'index.html'), version);
    }
    await writeFile(
      join(source, 'pages.xml'),
      '<urlset>' + reading.map((path) => `<url><loc>https://mathplatform.app/stereometry/${path}</loc></url>`).join('') + '</urlset>',
    );
    const entry = `assets/entry-${version}.js`;
    if (includeEntry) {
      await writeFile(join(source, entry), version);
      await writeFile(join(source, entry + '.br'), brotliCompressSync(version));
    }
    await writeFile(join(source, 'assets', 'shared.js'), 'shared');
    await writeFile(join(source, 'precache.json'), JSON.stringify({ assets: [entry, 'assets/shared.js'] }));
    await writeFile(join(source, 'version.json'), JSON.stringify({ buildId: version }));
    for (const html of ['index.html', 'index.ru.html', 'index.en.html']) await writeFile(join(source, html), entry);
  };
  const expired = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);

  await build('old');
  expect(publish()).toMatchObject({ status: 0, stderr: '' });
  // The current build has been live for a long time. Its grace period starts at replacement.
  await utimes(join(target, 'assets/entry-old.js'), expired, expired);
  await build('new');
  expect(publish()).toMatchObject({ status: 0, stderr: '' });
  await expect(read('index.html')).resolves.toBe('assets/entry-new.js');
  await expect(read('assets/entry-old.js')).resolves.toBe('old');
  await expect(read('assets/entry-new.js')).resolves.toBe('new');
  await expect(read('en/problems/old/index.html')).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(read('problems/new/index.html')).resolves.toBe('new');
  const encoded = await readFile(join(target, 'assets/entry-new.js.br'));
  expect(brotliDecompressSync(encoded).toString()).toBe('new');
  await build('stale');
  await writeFile(join(source, 'assets/entry-stale.js.br'), encoded);
  expect(publish()).toMatchObject({ status: 1, stderr: expect.stringContaining('Invalid Brotli representation') });
  await expect(read('index.html')).resolves.toBe('assets/entry-new.js');
  await build('partial');
  await rm(join(source, 'en/problems/partial/index.html'));
  expect(publish()).toMatchObject({ status: 1, stderr: expect.stringContaining('The static build is incomplete') });
  await expect(read('problems/new/index.html')).resolves.toBe('new');

  await utimes(join(target, 'assets/entry-old.js'), expired, expired);
  await build('broken', false);
  expect(publish()).toMatchObject({ status: 1, stderr: expect.stringContaining('The static build is incomplete') });
  await expect(read('index.html')).resolves.toBe('assets/entry-new.js');
  await expect(read('version.json')).resolves.toBe(JSON.stringify({ buildId: 'new' }));
  await expect(read('assets/entry-old.js')).resolves.toBe('old');

  await build('new');
  expect(publish()).toMatchObject({ status: 0, stderr: '' });
  await expect(read('assets/entry-old.js')).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(read('assets/entry-new.js')).resolves.toBe('new');
  await expect(read('assets/shared.js')).resolves.toBe('shared');
});
