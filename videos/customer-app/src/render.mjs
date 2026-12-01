// Renders every episode to docs/videos/customer-app/NN-slug.mp4 (+ one full-series file).
// Usage: node src/render.mjs [episodeNumber…]
// LAYOUT=landscape renders episodes-landscape/ (from LAYOUT=landscape build.mjs) to docs/videos/customer-app-landscape/.
import { copyFileSync, mkdirSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { EPISODES } from './episodes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND = process.env.LAYOUT === 'landscape';
const EP_DIR = LAND ? 'episodes-landscape' : 'episodes';
const OUT = join(ROOT, '..', '..', 'docs', 'videos', LAND ? 'customer-app-landscape' : 'customer-app');
const TMP = join(tmpdir(), LAND ? 'zenaa-render-land' : 'zenaa-render');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const HF = process.env.HYPERFRAMES ?? 'hyperframes';
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });
const pad2 = (n) => String(n).padStart(2, '0');
const want = process.argv.slice(2).map(Number).filter(Boolean);
const done = [];
for (let i = 0; i < EPISODES.length; i++) {
  const n = i + 1;
  const name = `${pad2(n)}-${EPISODES[i].slug}.mp4`;
  done.push(name);
  if (want.length && !want.includes(n)) continue;
  const t0 = Date.now();
  copyFileSync(join(ROOT, EP_DIR, `ep${pad2(n)}.html`), join(ROOT, 'index.html'));
  const raw = join(TMP, name);
  execFileSync(HF, ['render', '.', '-o', raw, '--quiet'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], shell: true });
  // Even loudness for every part (voice-over at about -16 LUFS); video copied as is.
  execFileSync(FFMPEG, ['-loglevel', 'error', '-y', '-i', raw, '-c:v', 'copy', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', join(OUT, name)]);
  rmSync(raw, { force: true });
  console.log(`✓ ${name}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
// One long video with every part, in order.
if (!want.length || process.env.FULL) {
  const list = join(TMP, 'list.txt');
  writeFileSync(list, done.filter((f) => existsSync(join(OUT, f))).map((f) => `file '${join(OUT, f).split(sep).join('/')}'`).join('\n'));
  execFileSync(FFMPEG, ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', join(OUT, '00-full-series.mp4')]);
  console.log('✓ 00-full-series.mp4');
}
