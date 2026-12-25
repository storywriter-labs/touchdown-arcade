// Plays the real game in a browser with a simple bot and saves pictures of it.
// Usage: node scripts/screenshots.mjs <output folder> [wr|rb|cb]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = resolve(process.argv[2] || 'docs');
const only = process.argv[3]; // leave out to do every position
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${pathToFileURL(resolve('app/index.html'))}#test`);
await page.waitForFunction(() => window.__game, null, { timeout: 60000 });

const shot = async (name) => {
  // Draw and capture in the same breath so the canvas is never blank.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => { window.__game.tick(1 / 60); r(); })));
  // Let sliding banners reach their final spot.
  await page.evaluate(() => document.getAnimations().forEach((x) => x.finish()));
  await page.screenshot({ path: join(out, `${name}.png`), timeout: 120000 });
  console.log('saved', name);
};
const run = (cond, max = 400) => page.evaluate(([c, n]) => {
  const test = new Function('g', `return ${c}`);
  const w = window.__game;
  for (let i = 0; i < n; i++) { if (test(w.g)) return true; w.tick(1 / 30, false); }
  return test(w.g);
}, [cond, max]);

const release = () => page.evaluate(() => { window.__game.hold = false; });
const hold = () => page.evaluate(() => { window.__game.hold = true; });

if (!only || only === 'wr') {
  await page.evaluate(() => { for (let i = 0; i < 5; i++) window.__game.tick(); });
  await shot('title');
  await page.evaluate(() => { window.__game.setTeam('buffalo'); for (let i = 0; i < 5; i++) window.__game.tick(); });
  await shot('title-buffalo');
  await page.evaluate(() => window.__game.setTeam('philadelphia'));
  await page.evaluate(() => {
    const w = window.__game;
    w.hold = false;
    w.startGame();
    w.bot = (g) => {
      const to = (x, y) => { const a = x - g.wr.x, b = y - g.wr.y, d = Math.hypot(a, b); return d < 0.3 ? { x: 0, y: 0 } : { x: a / d, y: b / d }; };
      if (g.phase === 'presnap') return { x: 0, y: 0, action: !w.hold };
      if (g.phase === 'route') {
        const cut = g.t > 1.2;
        return { x: cut ? (g.wr.x < 26.6 ? 1 : -1) : 0, y: cut ? 0.15 : 1, action: cut && g.t > 1.5 && w.separation(g) > 2 };
      }
      if (g.phase === 'air') return { ...to(g.pass.tx, g.pass.ty), action: g.pass.T - g.pass.t < 0.25 };
      if (g.phase === 'run') return { x: 0, y: 1, action: Math.hypot(g.wr.x - g.cb.x, g.wr.y - g.cb.y) < 1.7 };
      return { x: 0, y: 0, action: !w.hold };
    };
    w.hold = true;
  });
  await run('false', 4);
  await page.evaluate(() => window.__game.setTeam('buffalo'));
  await run('false', 4);
  await shot('buffalo');
  await page.evaluate(() => window.__game.setTeam('philadelphia'));
  await run('false', 4);
  await shot('presnap');
  await release();
  await run("g.phase==='route' && g.t>1.5");
  await hold();
  await shot('route');
  await run("g.phase==='air' && g.pass.T-g.pass.t<0.45");
  await shot('ball-in-air');
  await run("g.wr.leap>0 && g.wr.leap<0.33 || g.phase==='dead'");
  await shot('leap');
  await run("g.phase==='run' && g.runT>0.5 || g.phase==='dead'");
  await shot('run');
  await run("g.phase==='dead' && g.deadT>0.6");
  await shot('result');
  await run("g.phase==='dead' && g.deadT>4.2");
  await shot('replay');
  // Play on until there is a touchdown, then finish the game.
  for (let i = 0; i < 10; i++) {
    await release();
    await run("g.phase!=='dead'", 60);
    if (await run("g.phase==='gameover' || g.phase==='dead' && g.deadT>0.6 && g.result.kind==='touchdown'", 900)) {
      if (await page.evaluate(() => window.__game.g.phase === 'dead')) { await hold(); await shot('touchdown'); }
      break;
    }
  }
  await release();
  await run("g.phase==='gameover'", 6000);
  await run('false', 10);
  await shot('final');
}
if (!only || only === 'rb') {
  // One running back game
  await page.evaluate(() => {
    const w = window.__game;
    document.getElementById('change').click();
    w.setMode('rb');
    for (let i = 0; i < 5; i++) w.tick();
  });
  await shot('rb-title');
  await page.evaluate(() => {
    const w = window.__game;
    w.hold = true;
    w.startGame();
    w.bot = (g) => {
      if (g.phase === 'handoff') return { x: Math.sign(g.hole - g.wr.x) * 0.2, y: 1, action: false };
      if (g.phase !== 'run') return { x: 0, y: 0, action: !w.hold };
      const near = g.defs.filter((d) => !d.eng && d.stun <= 0 && d.y > g.wr.y - 1)
        .map((d) => ({ d, m: Math.hypot(d.x - g.wr.x, d.y - g.wr.y) })).sort((a, b) => a.m - b.m)[0];
      const action = !!near && near.m < 1.7;
      if (g.wr.y < g.los + 1.5) {
        const a = g.hole - g.wr.x, b = g.los + 2.5 - g.wr.y, m = Math.hypot(a, b) || 1;
        return { x: a / m, y: b / m, action };
      }
      let x = near && near.m < 7 ? (near.d.x > g.wr.x ? -0.7 : 0.7) : 0;
      if (g.wr.x < 4) x = 0.4;
      if (g.wr.x > 49.3) x = -0.4;
      return { x, y: 1, action };
    };
  });
  await run('false', 4);
  await shot('rb-presnap');
  await release();
  await run("g.phase==='handoff'");
  await hold();
  await run("g.phase==='run'");
  await shot('rb-handoff');
  await run("g.wr.y > g.los - 1.5 || g.phase==='dead'");
  await shot('rb-gap');
  // Keep going until a tackle gets broken.
  for (let i = 0; i < 9; i++) {
    if (await run("g.brokenNow > 0 && g.phase==='run' || g.phase==='dead'") && await page.evaluate(() => window.__game.g.phase === 'run')) break;
    await release();
    await run("g.phase!=='dead'", 60);
  }
  await hold();
  await run('false', 3);
  await shot('rb-juke');
  await run("g.phase==='dead' && g.deadT>0.6");
  await shot('rb-result');
  await run("g.phase==='dead' && g.deadT>3.2");
  await shot('rb-replay');
  await release();
  await run("g.phase==='gameover'", 6000);
  await run('false', 10);
  await shot('rb-final');
}
if (!only || only === 'cb') {
  // One cornerback game
  await page.evaluate(() => {
    const w = window.__game;
    document.getElementById('change').click();
    w.setMode('cb');
    for (let i = 0; i < 5; i++) w.tick();
  });
  await shot('cb-title');
  await page.evaluate(() => {
    const w = window.__game;
    w.hold = true;
    w.startGame();
    w.bot = (g) => {
      const to = (x, y) => { const a = x - g.cb.x, b = y - g.cb.y, d = Math.max(1, Math.hypot(a, b)); return { x: a / d, y: b / d }; };
      if (g.phase === 'route') return { ...to(g.wr.x + g.wr.vx * 0.1, g.wr.y + g.wr.vy * 0.1 + 1), action: false };
      if (g.phase === 'air') return { ...to(g.pass.tx, g.pass.ty), action: g.pass.T - g.pass.t < 0.25 };
      if (g.phase === 'run') return { ...to(g.wr.x + g.wr.vx * 0.3, g.wr.y + g.wr.vy * 0.3), action: Math.hypot(g.wr.x - g.cb.x, g.wr.y - g.cb.y) < 1.9 };
      if (g.phase === 'return') {
        const near = [g.wr, ...g.chasers].filter((p) => p.stun <= 0 && p.y < g.cb.y + 1)
          .map((p) => ({ p, m: Math.hypot(p.x - g.cb.x, p.y - g.cb.y) })).sort((a, b) => a.m - b.m)[0];
        let x = near && near.m < 8 ? (near.p.x > g.cb.x ? -0.7 : 0.7) : 0;
        if (g.cb.x < 4) x = 0.4;
        if (g.cb.x > 49.3) x = -0.4;
        return { x, y: -1, action: !!near && near.m < 1.7 };
      }
      return { x: 0, y: 0, action: !w.hold };
    };
  });
  await run('false', 4);
  await shot('cb-presnap');
  await release();
  await run("g.phase==='route' && g.t>0.4");
  await hold();
  await shot('cb-backpedal');
  await run("g.phase==='route' && g.t>1.2");
  await shot('cb-cover');
  await run("g.phase==='air' && g.pass.T-g.pass.t<0.12");
  await shot('cb-leap');
  await run("g.phase==='dead' && g.deadT>0.6");
  await shot('cb-result');
  // Play until there is a pick to run back, starting over if a game goes by without one.
  for (let i = 0; i < 60; i++) {
    await release();
    await run("g.phase!=='dead' && g.phase!=='gameover'", 60);
    if (await run("g.phase==='return' && g.runT>1 || g.phase==='dead' || g.phase==='gameover'", 900)
      && await page.evaluate(() => window.__game.g.phase === 'return')) break;
  }
  await hold();
  await shot('cb-return');
  await run("g.phase==='dead' && g.deadT>0.6");
  await shot('cb-pick');
  await run("g.phase==='dead' && g.deadT>3.2");
  await shot('cb-replay');
  await release();
  await run("g.phase==='gameover'", 6000);
  await run('false', 10);
  await shot('cb-final');
}
console.log('log', await page.evaluate(() => JSON.stringify([window.__game.g.log, window.__game.g.score])));
console.log('errors', errors);
await browser.close();
process.exit(errors.length ? 1 : 0);
