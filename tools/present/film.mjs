// The main path of a presentation as one continuous film, through the real page: real clicks, and the page's
// own clock moved frame by frame, so that a slow machine films the same show as a fast one. A manual tool, not a check.
//
//   npm run build:assets          (or any build directory, with --dir)
//   nice -n 19 ionice -c3 node tools/present/film.mjs --out film.mp4 [--dir dist] [--id projection] [--fps 30] [--w 1920 --h 1080]
//                                                     [--only id,id] [--query low=1] [--theme light]
//
// With --only, the other steps are pressed through and not filmed. The rests after each answer are the prepared
// pauses a teacher would make: the very same picture, not a re-render. Frames go to ffmpeg through a pipe and never
// touch the disk. The film is heavy for a school laptop: run it alone and at a low priority.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? fallback : args[at + 1];
};
const fps = Number(option('fps', 30));
const width = Number(option('w', 1920));
const height = Number(option('h', 1080));
const out = resolve(option('out', 'film.mp4'));
const directory = option('dir', 'dist');
const only = option('only', '').split(',').filter(Boolean);
const query = option('query', 'low=0');
const theme = option('theme', 'dark');
const id = option('id', 'projection');
const port = option('port', '4191');
const REST = 3.5;
const LAST_REST = 5;

const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--outDir', directory, '--port', port, '--strictPort'], {
  stdio: 'ignore',
  detached: true,
});
const stopPreview = () => {
  try {
    process.kill(-preview.pid);
  } catch {
    // Already gone.
  }
};
process.on('exit', stopPreview);
const base = `http://127.0.0.1:${port}/`;
for (let tries = 0; ; tries++) {
  try {
    await fetch(base);
    break;
  } catch (error) {
    if (tries > 300) throw error;
    await new Promise((done) => setTimeout(done, 200));
  }
}

const browser = await chromium.launch({ args: ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height }, locale: 'ru-RU' });
page.on('pageerror', (error) => console.log('PAGEERROR', error.message));
await page.addInitScript((room) => localStorage.setItem('stereometry:present-theme', room), theme);
const START = new Date('2026-01-01T00:00:00Z');
await page.clock.install({ time: START });
await page.goto(`${base}?${query}#presentation=${id}`);
await page.locator('.present__view').waitFor();
await page.evaluate(() => document.fonts.ready);
// Installed, the clock still runs by itself. Paused, only `runFor` moves it, and a slow screenshot costs the show nothing.
await page.clock.pauseAt(new Date(START.getTime() + 3_600_000));

/** The page's words commit outside its frames: a message later they are on the screen. */
const settled = () =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = done;
        channel.port2.postMessage(0);
      }),
  );
// In whole milliseconds, as the clock counts them: a fraction would be rounded the same way on every frame, and the show would drift.
let ticks = 0;
const tick = async () => {
  ticks++;
  await page.clock.runFor(Math.round((ticks * 1000) / fps) - Math.round(((ticks - 1) * 1000) / fps));
  await settled();
};
const shell = () =>
  page
    .locator('.present__title')
    .evaluate((title) => ({ step: title.dataset.step, rest: title.dataset.rest === 'true', holding: title.dataset.holding === 'true' }));
// Next takes no press for a moment around another one, and those moments pass only by the clock of this film.
const next = async () => {
  const button = page.locator('.present__button--next');
  while ((await button.getAttribute('aria-disabled')) === 'true') await tick();
  await button.click();
};

mkdirSync(dirname(out), { recursive: true });
const ffmpeg = spawn(
  'ffmpeg',
  [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    String(fps),
    '-i',
    '-',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '17',
    '-movflags',
    '+faststart',
    out,
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] },
);
let frames = 0;
const write = async (image) => {
  frames++;
  if (!ffmpeg.stdin.write(image)) await new Promise((done) => ffmpeg.stdin.once('drain', done));
  if (frames % 300 === 0) console.log(`${frames} frames, ${(frames / fps).toFixed(0)} s of film`);
};
const shot = () => page.screenshot({ type: 'jpeg', quality: 93 });
const rest = async (seconds) => {
  const image = await shot();
  for (let k = Math.round(seconds * fps); k > 0; k--) await write(image);
};

await tick();
let last = false;
while (!last) {
  const { step } = await shell();
  const wanted = !only.length || only.includes(step);
  if (wanted) await rest(REST);
  last = !(await page.locator('.present__button--next').isVisible());
  if (last) {
    if (wanted) await rest(LAST_REST - REST);
    break;
  }
  await next();
  // The press reaches the shell with the next frame of the page, whose clock stands until it is moved.
  await tick();
  const { step: following } = await shell();
  if (only.length && !only.includes(following)) {
    await next();
    await tick();
    continue;
  }
  console.log(`${following} starts at frame ${frames}`);
  for (;;) {
    await write(await shot());
    const now = await shell();
    if (now.rest) break;
    // A hold is the same picture for as long as the class thinks: the film gives it the pause of a rest.
    if (now.holding) {
      await rest(REST);
      await next();
    }
    await tick();
  }
}

ffmpeg.stdin.end();
await new Promise((done) => ffmpeg.on('close', done));
console.log(out, frames, 'frames', (frames / fps).toFixed(1), 's');
await browser.close();
process.exit(0);
