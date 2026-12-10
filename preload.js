const { contextBridge, ipcRenderer } = require('electron');
const on = (ch, cb) => ipcRenderer.on(ch, (_e, d) => cb(d));
contextBridge.exposeInMainWorld('youmixDesktop', {
  isDesktop: true,
  getVersion: () => ipcRenderer.invoke('app:version'),
  stats: () => ipcRenderer.invoke('stats:get'),
  netList: () => ipcRenderer.invoke('net:list'),
  streamStart: cfg => ipcRenderer.invoke('stream:start', cfg),
  streamChunk: buf => ipcRenderer.send('stream:chunk', buf),
  streamStop: () => ipcRenderer.invoke('stream:stop'),
  onStreamStatus: cb => on('stream:status', cb),
  onStreamEnded: cb => on('stream:ended', cb),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdate: cb => on('update:status', cb)
});
