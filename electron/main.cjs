const { app, BrowserWindow, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// `--smoke=<file.png>` starts the game unseen, plays a snap, saves a picture and quits.
const smoke = app.commandLine.getSwitchValue('smoke');

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 900,
    minHeight: 560,
    title: 'Touchdown Arcade',
    icon: path.join(__dirname, '../app/icon.png'),
    backgroundColor: '#0a1424',
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !smoke },
  });
  if (smoke) runSmoke(win);
  else win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, '../app/index.html'));
});

function runSmoke(win) {
  const errors = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  setTimeout(() => app.exit(3), 60000);
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    win.webContents.setAudioMuted(true);
    const js = (code) => win.webContents.executeJavaScript(code, true);
    await js("document.getElementById('go').click()");
    await wait(500);
    await js("dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }))");
    await wait(1200);
    const prompt = await js("document.getElementById('prompt').textContent");
    fs.writeFileSync(smoke, (await win.webContents.capturePage()).toPNG());
    fs.writeFileSync(`${smoke}.txt`, JSON.stringify({ prompt, errors }));
    app.exit(errors.length ? 1 : 0);
  });
}

app.on('window-all-closed', () => app.quit());
