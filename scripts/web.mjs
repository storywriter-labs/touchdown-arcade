// Puts the web version in dist/web, ready to publish on the gh-pages branch.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const out = 'dist/web';
const files = { './': 'index.html', 'game.js': 'game.js', 'icon.png': 'icon.png', 'manifest.webmanifest': 'manifest.webmanifest' };
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const prints = {};
for (const [path, file] of Object.entries(files)) {
  copyFileSync(`app/${file}`, `${out}/${file}`);
  prints[path] = createHash('sha256').update(readFileSync(`app/${file}`)).digest('hex');
}
const sw = readFileSync('app/sw.js', 'utf8');
if (!sw.includes('const FILES = {};')) throw new Error('app/sw.js has no file list to fill in');
writeFileSync(`${out}/sw.js`, sw.replace('const FILES = {};', `const FILES = ${JSON.stringify(prints, null, 2)};`));
writeFileSync(`${out}/.nojekyll`, '');
console.log('built', out);
