const { contextBridge, ipcRenderer } = require('electron');
const on = (ch, cb) => ipcRenderer.on(ch, (_e, d) => cb(d));
contextBridge.exposeInMainWorld('youmixDesktop', {
  isDesktop: true,
  getVersion: () => ipcRenderer.invoke('app:version'),
  stats: () => ipcRenderer.invoke('stats:get'),
  netList: () => ipcRenderer.invoke('net:list'),
  streamStart: cfg => ipcRenderer.invoke('stream:start', cfg),
  streamChunk: (buf, id) => ipcRenderer.send('stream:chunk', buf, id),
  streamStop: id => ipcRenderer.invoke('stream:stop', id),
  onStreamStatus: cb => on('stream:status', cb),
  onStreamEnded: cb => on('stream:ended', cb),
  ipStart: c => ipcRenderer.invoke('ip:start', c),
  ipStop: id => ipcRenderer.invoke('ip:stop', id),
  onIpFrame: cb => on('ip:frame', cb),
  onIpEnd: cb => on('ip:end', cb),
  ptzMove: c => ipcRenderer.invoke('ptz:move', c),
  ptzStop: c => ipcRenderer.invoke('ptz:stop', c),
  remoteStart: () => ipcRenderer.invoke('remote:start'),
  remoteStop: () => ipcRenderer.invoke('remote:stop'),
  remoteState: s => ipcRenderer.send('remote:state', s),
  onRemoteCmd: cb => on('remote:cmd', cb),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdate: cb => on('update:status', cb)
});
