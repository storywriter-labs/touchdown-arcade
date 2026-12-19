// Draws the app icon. Usage: node scripts/icon.mjs
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
await p.setContent(`<body style="margin:0;background:transparent"><svg width="512" height="512" viewBox="0 0 512 512">
<rect width="512" height="512" rx="96" fill="#004c54"/>
<path d="M0 400H512M0 300H512" stroke="#fff" stroke-opacity=".16" stroke-width="12"/>
<g transform="rotate(-38 256 256)"><path d="M46 256C120 120 392 120 466 256C392 392 120 392 46 256Z" fill="#8f4b22" stroke="#101820" stroke-width="14"/>
<path d="M122 176Q150 256 122 336M390 176Q362 256 390 336" fill="none" stroke="#fff" stroke-width="20"/>
<path d="M186 256H326M206 230V282M239 230V282M273 230V282M306 230V282" stroke="#fff" stroke-width="15" stroke-linecap="round"/></g></svg>`);
for (const path of ['build/icon.png', 'app/icon.png']) await p.screenshot({ path, omitBackground: true });
// Windows .ico: a small header around one 256px PNG
const small = await b.newPage({ viewport: { width: 256, height: 256 } });
await small.setContent((await p.content()).replace('width="512" height="512" viewBox', 'width="256" height="256" viewBox'));
const png = await small.screenshot({ omitBackground: true });
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(1, 4);
head.writeUInt16LE(1, 10);
head.writeUInt16LE(32, 12);
head.writeUInt32LE(png.length, 14);
head.writeUInt32LE(22, 18);
writeFileSync('build/icon.ico', Buffer.concat([head, png]));
await b.close();
