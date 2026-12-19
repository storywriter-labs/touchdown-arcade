// Wraps dist/win-unpacked into one Setup.exe. Works on Linux without Wine.
// Uses makensis from the PATH, or the copy electron-builder keeps in its cache.
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const cached = globSync(`${homedir()}/.cache/electron-builder/**/linux/makensis`)[0];
const bin = cached || 'makensis';
const env = cached ? { ...process.env, NSISDIR: dirname(dirname(cached)) } : process.env;
const out = resolve('dist/TouchdownArcade-Setup.exe');
if (!existsSync('dist/win-unpacked')) throw new Error('Build dist/win-unpacked first');
rmSync(out, { force: true });
try {
  execFileSync(bin, ['-V2', `-DVERSION=${version}`, `-DOUT=${out}`, `-DSRC=${resolve('dist/win-unpacked')}`, `-DICON=${resolve('build/icon.ico')}`, 'scripts/installer.nsi'], { stdio: 'inherit', env });
} catch (e) {
  if (e.code === 'ENOENT') throw new Error('makensis not found. Install it with: sudo apt install nsis');
  throw e;
}
console.log('built', out);
