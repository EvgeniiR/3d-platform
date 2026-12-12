import { cp, link, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { brotliDecompressSync } from 'node:zlib';
import { dirname, join } from 'node:path';

const [source = '/app/static', target = '/export'] = process.argv.slice(2);
const retentionMs = 30 * 24 * 60 * 60 * 1000;
const now = new Date();
const assetsPath = join(target, 'assets');
const shellFiles = ['index.html', 'index.ru.html', 'index.en.html', 'pages.xml', 'precache.json', 'version.json'];

async function files(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const paths = [];
  for (const entry of entries) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) paths.push(...(await files(join(directory, entry.name), name + '/')));
    else if (entry.isFile()) paths.push(name);
    else throw new Error(`Unexpected file type in the static build: ${name}`);
  }
  return paths;
}

async function manifest(directory) {
  const { assets } = JSON.parse(await readFile(join(directory, 'precache.json'), 'utf8'));
  if (
    !Array.isArray(assets) ||
    assets.length === 0 ||
    assets.some(
      (name) => typeof name !== 'string' || !/^assets\/(?:[\w.-]+\/)*[\w.-]+$/.test(name) || /(?:^|\/)\.{1,2}(?:\/|$)/.test(name),
    )
  ) {
    throw new Error('The static build has an invalid asset manifest');
  }
  return new Set(assets);
}

await mkdir(assetsPath, { recursive: true });
const stage = await mkdtemp(join(target, '.static-'));
try {
  await cp(source, stage, { recursive: true });
  const incoming = await files(stage);
  const assets = await manifest(stage);
  // The sitemap and HTML form one release. A truncated transfer must not retire live pages.
  const readingPage = /^(?:en\/)?(?:library|(?:topics|problems)\/[\w-]+)\/index\.html$/;
  const pages = new Set(incoming.filter((name) => readingPage.test(name)));
  const folders = ['topics', 'problems', 'en/topics', 'en/problems'];
  if (shellFiles.some((name) => !incoming.includes(name))) throw new Error('The static build is incomplete');
  const xml = await readFile(join(stage, 'pages.xml'), 'utf8');
  const listed = [...xml.matchAll(/<loc>https:\/\/mathplatform\.app\/stereometry\/([^<]+\/)<\/loc>/g)]
    .map(([, path]) => path + 'index.html');
  const incomingAssets = incoming.filter((name) => name.startsWith('assets/'));
  // A sidecar is another representation of a listed asset. Never let a stale or mismatched
  // representation reach browsers that negotiate Brotli.
  for (const name of incomingAssets.filter((item) => item.endsWith('.br'))) {
    const raw = name.slice(0, -3);
    if (!assets.has(raw) || !brotliDecompressSync(await readFile(join(stage, name))).equals(await readFile(join(stage, raw)))) {
      throw new Error('Invalid Brotli representation: ' + name);
    }
    assets.add(name);
  }
  if (
    folders.some((folder) => !listed.some((path) => path.startsWith(folder + '/'))) ||
    !pages.has('library/index.html') || !pages.has('en/library/index.html') ||
    pages.size !== listed.length || pages.size !== new Set(listed).size || listed.some((name) => !pages.has(name)) ||
    incomingAssets.length !== assets.size ||
    incomingAssets.some((name) => !assets.has(name))
  ) {
    throw new Error('The static build is incomplete');
  }

  let previous;
  try {
    previous = await manifest(target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // A volume without a manifest may still hold files published by an older deployment.
    previous = new Set((await files(assetsPath)).map((name) => 'assets/' + name));
  }

  for (const name of incomingAssets) {
    const destination = join(target, name);
    await mkdir(dirname(destination), { recursive: true });
    // Publish a complete file under its immutable URL without changing an existing hash.
    await link(join(stage, name), destination).catch((error) => {
      if (error.code !== 'EEXIST') throw error;
    });
  }

  // Retain both representations of a retired hash for open tabs.
  for (const name of Array.from(previous)) previous.add(name + '.br');
  for (const name of previous) {
    if (assets.has(name)) continue;
    // The retention window starts when the file leaves the live build.
    await utimes(join(target, name), now, now).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }

  const publicFiles = incoming.filter((name) => !name.startsWith('assets/') && !shellFiles.includes(name));
  // The HTML can now be served as all its imports are present. Announce the version last.
  for (const name of [...publicFiles, ...shellFiles]) {
    const destination = join(target, name);
    await mkdir(dirname(destination), { recursive: true });
    await rename(join(stage, name), destination);
  }

  // Unlike cached JS imports, a retired exercise should stop being discoverable immediately.
  for (const folder of folders) {
    for (const name of await files(join(target, folder), folder + '/')) {
      if (readingPage.test(name) && !pages.has(name)) await rm(join(target, name));
    }
  }

  for (const name of await files(assetsPath)) {
    if (assets.has('assets/' + name)) continue;
    const path = join(assetsPath, name);
    if ((await stat(path)).mtimeMs < now.getTime() - retentionMs) await rm(path);
  }
} finally {
  await rm(stage, { recursive: true, force: true });
}
