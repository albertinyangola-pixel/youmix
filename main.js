const { app, BrowserWindow, ipcMain, session, desktopCapturer, dialog, shell, Menu } = require('electron');
const path = require('path');
const os = require('os');
const { startStream } = require('./stream');
const stats = require('./stats');
const ex = require('./extras');
let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (_) {}

let win = null, stream = null, vstream = null;

function ffmpegPath() {
  let p = require('ffmpeg-static');
  return p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep).replace('app.asar/', 'app.asar.unpacked/');
}

const lock = app.requestSingleInstanceLock();
if (!lock) { app.quit(); }
else app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

let splash = null;
function showSplash() {
  try {
    splash = new BrowserWindow({
      width: 640, height: 360, frame: false, transparent: false, backgroundColor: '#070a0a', resizable: false, movable: false, minimizable: false,
      maximizable: false, fullscreenable: false, center: true, alwaysOnTop: true, skipTaskbar: true, show: false, hasShadow: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
    });
    splash.once('ready-to-show', () => { if (splash) splash.show(); });
    splash.on('closed', () => { splash = null; });
    splash.loadFile(path.join(__dirname, 'splash.html'));
  } catch (_) { splash = null; }
}

function createWindow() {
  const t0 = Date.now();
  showSplash();
  win = new BrowserWindow({
    show: false,
    width: 1500, height: 900, minWidth: 1100, minHeight: 700,
    backgroundColor: '#0e1214', title: 'YouMix', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  let shown = false;
  const reveal = () => {
    if (shown || !win || win.isDestroyed()) return; shown = true;
    const wait = Math.max(0, 5700 - (Date.now() - t0));
    setTimeout(() => { if (splash) { splash.close(); splash = null; } if (win && !win.isDestroyed()) { win.show(); win.focus(); } }, wait);
  };
  win.once('ready-to-show', reveal);
  setTimeout(reveal, 15000);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#000000' } };
  });
  win.on('close', e => {
    if ((stream && stream.running) || (vstream && vstream.running)) {
      const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Continuar transmitindo', 'Fechar e encerrar'], defaultId: 0, cancelId: 0, title: 'YouMix', message: 'A transmissão está no ar.', detail: 'Se fechar agora, a transmissão será encerrada.' });
      if (r === 0) e.preventDefault();
    }
  });
  win.on('closed', () => { win = null; if (stream) { try { stream.stop(); } catch (_) {} stream = null; } if (vstream) { try { vstream.stop(); } catch (_) {} vstream = null; } });
}

function setupPermissions() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'display-capture', 'clipboard-sanitized-write', 'fullscreen', 'audioCapture', 'videoCapture', 'mediaKeySystem', 'midi', 'serial'].includes(perm)));
  ses.setPermissionCheckHandler(() => true);
  // Porta serial (controle PTZ): o Windows mostra uma caixa para escolher a porta COM
  ses.setDevicePermissionHandler((d) => d.deviceType === 'serial');
  ses.on('select-serial-port', async (event, portList, wc, cb) => {
    event.preventDefault();
    if (!portList || !portList.length) return cb('');
    const names = portList.map((p) => (p.displayName || p.portName || 'Porta') + ' (' + (p.portName || '') + ')');
    try {
      const r = await dialog.showMessageBox(win, { type: 'question', title: 'Porta serial', message: 'Qual porta serial é a da câmera?', buttons: [...names, 'Cancelar'], cancelId: names.length, defaultId: 0, noLink: true });
      cb(r.response < portList.length ? portList[r.response].portId : '');
    } catch (e) { cb(''); }
  });
  // Captura de tela / janela
  ses.setDisplayMediaRequestHandler(async (_req, cb) => {
    try {
      const screens = await desktopCapturer.getSources({ types: ['screen'] });
      const labels = screens.map((s, i) => s.name || ('Tela ' + (i + 1)));
      const r = await dialog.showMessageBox(win, { type: 'question', title: 'Captura de tela', message: 'O que você quer capturar?', buttons: [...labels, 'Uma janela…', 'Cancelar'], cancelId: labels.length + 1, defaultId: 0, noLink: true });
      if (r.response < screens.length) return cb({ video: screens[r.response], audio: 'loopback' });
      if (r.response === screens.length) {
        const wins = (await desktopCapturer.getSources({ types: ['window'] })).filter(w => w.name).slice(0, 15);
        if (!wins.length) return cb({});
        const r2 = await dialog.showMessageBox(win, { type: 'question', title: 'Captura de janela', message: 'Escolha a janela:', buttons: [...wins.map(w => w.name.slice(0, 60)), 'Cancelar'], cancelId: wins.length, noLink: true });
        if (r2.response < wins.length) return cb({ video: wins[r2.response] });
      }
      cb({});
    } catch (e) { cb({}); }
  });
}

function listNets() {
  const out = [];
  const all = os.networkInterfaces();
  for (const name of Object.keys(all)) {
    for (const a of all[name] || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || /^169\.254\./.test(a.address)) continue;
      out.push({ name, address: a.address });
    }
  }
  return out;
}

function setupIpc() {
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('stats:get', () => stats.get(app));
  ipcMain.handle('net:list', () => listNets());

  ipcMain.handle('stream:start', (_e, cfg) => {
    const vid = !!(cfg && cfg.id === 'v');
    if ((vid ? vstream : stream) && (vid ? vstream : stream).running) return { ok: false, error: vid ? 'Já existe uma live vertical no ar.' : 'Já existe uma transmissão no ar.' };
    try {
      cfg = Object.assign({}, cfg);
      if (cfg.netName) {
        const n = listNets().find(x => x.name === cfg.netName);
        if (!n) return { ok: false, error: 'A placa de rede "' + cfg.netName + '" não está conectada agora. Escolha outra ou use Automática.' };
        cfg.localAddr = n.address;
      }
      const tag = vid ? 'v' : 'main';
      const h = startStream(cfg, ffmpegPath(), s => send('stream:status', Object.assign({ id: tag }, s)), r => { if (vid) vstream = null; else stream = null; send('stream:ended', Object.assign({ id: tag }, r)); });
      if (vid) vstream = h; else stream = h;
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.on('stream:chunk', (_e, buf, id) => { const h = id === 'v' ? vstream : stream; if (h) h.write(Buffer.from(buf)); });
  ipcMain.handle('stream:stop', (_e, id) => { const h = id === 'v' ? vstream : stream; if (h) h.stop(); return true; });

  ipcMain.handle('ip:start', (_e, c) => { try { ex.ipStart(String(c.id), String(c.url), ffmpegPath(), b => send('ip:frame', { id: c.id, buf: b }), (code, msg) => send('ip:end', { id: c.id, code, msg })); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } });
  ipcMain.handle('ip:stop', (_e, id) => { ex.ipStop(String(id)); return true; });
  ipcMain.handle('ptz:move', async (_e, c) => { try { await ex.ptzMove(c); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } });
  ipcMain.handle('ptz:stop', async (_e, c) => { try { await ex.ptzStop(c); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } });
  ipcMain.handle('remote:start', () => ex.remoteStart(8088, c => send('remote:cmd', c)));
  ipcMain.handle('remote:stop', () => ex.remoteStop());
  ipcMain.on('remote:state', (_e, s) => ex.setState(s));
  ipcMain.handle('update:check', async () => {
    if (!autoUpdater || !app.isPackaged) return { ok: false, msg: 'A atualização automática só funciona no programa instalado.' };
    try { const r = await autoUpdater.checkForUpdates(); return { ok: true, version: r && r.updateInfo && r.updateInfo.version }; }
    catch (e) { return { ok: false, msg: String(e.message || e).slice(0, 200) }; }
  });
  ipcMain.handle('update:install', () => { if (autoUpdater) autoUpdater.quitAndInstall(false, true); });
}

function setupUpdater() {
  if (!autoUpdater || !app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => send('update:status', { state: 'checking' }));
  autoUpdater.on('update-available', i => send('update:status', { state: 'available', version: i.version }));
  autoUpdater.on('update-not-available', () => send('update:status', { state: 'none' }));
  autoUpdater.on('download-progress', p => send('update:status', { state: 'downloading', pct: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', i => {
    send('update:status', { state: 'ready', version: i.version });
    if ((stream && stream.running) || (vstream && vstream.running)) return; // nunca interrompe uma transmissão no ar
    const r = dialog.showMessageBoxSync(win, { type: 'info', buttons: ['Reiniciar agora', 'Depois'], defaultId: 0, cancelId: 1, title: 'YouMix', message: 'Nova versão ' + i.version + ' pronta.', detail: 'Reinicie para instalar. Se escolher "Depois", ela é instalada quando você fechar o programa.' });
    if (r === 0) autoUpdater.quitAndInstall(false, true);
  });
  autoUpdater.on('error', e => send('update:status', { state: 'error', msg: String(e.message || e).slice(0, 160) }));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 8000);
  setInterval(check, 3 * 60 * 60 * 1000);
}

app.whenReady().then(() => {
  setupPermissions(); setupIpc(); createWindow(); setupUpdater();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { ex.ipStopAll(); ex.remoteStop(); });
