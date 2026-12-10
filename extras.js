// YouMix · extras do programa de Windows: câmeras IP (RTSP), PTZ (ONVIF) e controle remoto pelo celular.
const { spawn } = require('child_process');
const http = require('http');
const crypto = require('crypto');
const os = require('os');

/* ---------- câmeras IP (RTSP) via ffmpeg -> quadros JPEG ---------- */
const cams = new Map();
function ipStart(id, url, ffmpeg, onFrame, onEnd) {
  ipStop(id);
  if (!/^(rtsp|rtsps|http|https|rtmp):\/\//i.test(url)) throw new Error('O endereço precisa começar com rtsp:// (ou http://).');
  const args = ['-nostdin', '-hide_banner', '-loglevel', 'error'];
  if (/^rtsps?:/i.test(url)) args.push('-rtsp_transport', 'tcp', '-fflags', 'nobuffer', '-flags', 'low_delay');
  args.push('-i', url, '-an', '-vf', 'fps=15,scale=960:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '6', 'pipe:1');
  const p = spawn(ffmpeg, args, { windowsHide: true });
  let buf = Buffer.alloc(0), err = '';
  p.stdout.on('data', d => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      const s = buf.indexOf(Buffer.from([0xff, 0xd8]));
      if (s < 0) { buf = Buffer.alloc(0); break; }
      const e = buf.indexOf(Buffer.from([0xff, 0xd9]), s + 2);
      if (e < 0) { if (s > 0) buf = buf.slice(s); break; }
      onFrame(buf.slice(s, e + 2));
      buf = buf.slice(e + 2);
    }
    if (buf.length > 8e6) buf = Buffer.alloc(0);
  });
  p.stderr.on('data', d => { err = (err + d).slice(-400); });
  p.on('close', code => { if (cams.get(id) === p) cams.delete(id); onEnd(code, err.trim()); });
  p.on('error', e => onEnd(-1, e.message));
  cams.set(id, p);
}
function ipStop(id) { const p = cams.get(id); if (p) { cams.delete(id); try { p.kill('SIGKILL'); } catch (_) {} } }
function ipStopAll() { for (const id of [...cams.keys()]) ipStop(id); }

/* ---------- ONVIF PTZ ---------- */
const NS = 'xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl" xmlns:trt="http://www.onvif.org/ver10/media/wsdl" xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema"';
function secHeader(user, pass) {
  if (!user) return '';
  const nonce = crypto.randomBytes(16), created = new Date().toISOString();
  const dig = crypto.createHash('sha1').update(Buffer.concat([nonce, Buffer.from(created), Buffer.from(pass || '')])).digest('base64');
  return `<s:Header><Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd"><UsernameToken><Username>${esc(user)}</Username><Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${dig}</Password><Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonce.toString('base64')}</Nonce><Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created></UsernameToken></Security></s:Header>`;
}
const esc = v => String(v == null ? '' : v).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
function soap(url, user, pass, body) {
  const u = new URL(url);
  const xml = `<?xml version="1.0" encoding="utf-8"?><s:Envelope ${NS}>${secHeader(user, pass)}<s:Body>${body}</s:Body></s:Envelope>`;
  return new Promise((ok, no) => {
    const r = http.request({ host: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: 'POST', timeout: 6000, headers: { 'Content-Type': 'application/soap+xml; charset=utf-8', 'Content-Length': Buffer.byteLength(xml) } }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => (res.statusCode < 300 ? ok(d) : no(new Error('A câmera respondeu ' + res.statusCode + (res.statusCode === 400 || res.statusCode === 401 ? ' (confira usuário e senha)' : '')))));
    });
    r.on('timeout', () => r.destroy(new Error('A câmera não respondeu.'))); r.on('error', no); r.end(xml);
  });
}
const ptzState = new Map();
async function ptzInit(host, user, pass) {
  const key = host + '|' + user;
  if (ptzState.has(key)) return ptzState.get(key);
  const base = 'http://' + host;
  let ptzUrl = base + '/onvif/ptz_service', mediaUrl = base + '/onvif/media_service';
  try {
    const c = await soap(base + '/onvif/device_service', user, pass, '<tds:GetCapabilities><tds:Category>All</tds:Category></tds:GetCapabilities>');
    const grab = tag => { const m = c.match(new RegExp('<[^>]*' + tag + '[^>]*>[\\s\\S]*?<[^>]*XAddr[^>]*>([^<]+)<', 'i')); return m && m[1]; };
    const fix = a => { if (!a) return null; try { const x = new URL(a); x.hostname = host.split(':')[0]; if (host.includes(':') ) x.port = host.split(':')[1]; return x.toString(); } catch (_) { return a; } };
    ptzUrl = fix(grab('PTZ')) || ptzUrl; mediaUrl = fix(grab('Media')) || mediaUrl;
  } catch (e) { if (/usuário|401|400/.test(e.message)) throw e; }
  const pr = await soap(mediaUrl, user, pass, '<trt:GetProfiles/>');
  const m = pr.match(/<[^>]*Profiles[^>]*\stoken="([^"]+)"/i);
  if (!m) throw new Error('Não achei um perfil de vídeo na câmera (ONVIF).');
  const st = { ptzUrl, token: m[1] }; ptzState.set(key, st); return st;
}
const moveXml = (token, x, y, z) => `<tptz:ContinuousMove><tptz:ProfileToken>${esc(token)}</tptz:ProfileToken><tptz:Velocity><tt:PanTilt x="${+x || 0}" y="${+y || 0}"/><tt:Zoom x="${+z || 0}"/></tptz:Velocity></tptz:ContinuousMove>`;
const stopXml = token => `<tptz:Stop><tptz:ProfileToken>${esc(token)}</tptz:ProfileToken><tptz:PanTilt>true</tptz:PanTilt><tptz:Zoom>true</tptz:Zoom></tptz:Stop>`;
async function ptzMove(c) { const s = await ptzInit(c.host, c.user, c.pass); await soap(s.ptzUrl, c.user, c.pass, moveXml(s.token, c.x, c.y, c.z)); return true; }
async function ptzStop(c) { const s = await ptzInit(c.host, c.user, c.pass); await soap(s.ptzUrl, c.user, c.pass, stopXml(s.token)); return true; }

/* ---------- controle remoto pelo celular (servidor local) ---------- */
let srv = null, pin = '', remoteState = { sources: [], pv: 0, pg: 0, title: false, macros: [] }, onCmd = () => {};
const PAGE = pinv => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><title>YouMix Controle</title><style>
*{box-sizing:border-box}body{margin:0;background:#0e1214;color:#eef3f1;font:16px system-ui,sans-serif;padding:12px}h2{margin:14px 0 6px;font-size:13px;color:#8fa39b;font-weight:600}
.g{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}button{font:inherit;font-weight:700;padding:16px 8px;border-radius:10px;border:1px solid #2b3a36;background:#18211f;color:#eef3f1}
button:active{transform:scale(.97)}.pre{border-color:#f08a1c;color:#f08a1c}.pg{border-color:#27b97c;color:#27b97c;background:#0f2a21}.cut{background:#c0392b;border-color:#c0392b}.fd{background:#1e8f5f;border-color:#1e8f5f}
#st{font-size:12px;color:#8fa39b;margin-bottom:8px}</style></head><body><div id="st">Conectando...</div>
<div class="g"><button class="cut" onclick="c('cut')">CORTAR</button><button class="fd" onclick="c('trans',0)">FADE</button></div>
<div class="g" style="margin-top:8px"><button onclick="c('trans',1)">Transição 2</button><button onclick="c('trans',2)">Transição 3</button><button onclick="c('title')" id="tt">Título</button><button onclick="c('replay')">Replay</button></div>
<h2>ENTRADAS (toque para pôr no Preview)</h2><div class="g" id="src"></div><h2>MACROS</h2><div class="g" id="mac"></div>
<script>const P=${JSON.stringify(pinv)};async function c(cmd,arg){try{await fetch('/api/cmd?pin='+P,{method:'POST',body:JSON.stringify({cmd,arg})})}catch(e){}}
async function t(){try{const s=await(await fetch('/api/state?pin='+P)).json();document.getElementById('st').textContent='Conectado ao YouMix';
document.getElementById('tt').textContent=s.title?'Esconder título':'Mostrar título';
document.getElementById('src').innerHTML=s.sources.map((x,i)=>'<button class="'+(x.id===s.pg?'pg':x.id===s.pv?'pre':'')+'" onclick="c(\\'src\\','+(i+1)+')">'+(i+1)+' · '+x.name.replace(/[<>&]/g,'')+'</button>').join('');
document.getElementById('mac').innerHTML=s.macros.map((x,i)=>'<button onclick="c(\\'macro\\','+i+')">'+x.replace(/[<>&]/g,'')+'</button>').join('')||'<div style="color:#8fa39b;font-size:13px">Nenhuma macro criada.</div>'}catch(e){document.getElementById('st').textContent='Sem conexão...'}setTimeout(t,900)}t()</script></body></html>`;
function ips() { const o = []; for (const [n, l] of Object.entries(os.networkInterfaces())) for (const a of l || []) if (a.family === 'IPv4' && !a.internal) o.push(a.address); return o; }
function remoteStart(port, cb) {
  onCmd = cb; if (srv) return remoteInfo();
  pin = String(crypto.randomInt(1000, 9999));
  srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), ok = u.searchParams.get('pin') === pin;
    if (u.pathname === '/') { if (!ok) { r.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return r.end('Use o endereço completo mostrado no YouMix (com o código).'); } r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return r.end(PAGE(pin)); }
    if (!ok) { r.writeHead(403); return r.end(); }
    if (u.pathname === '/api/state') { r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return r.end(JSON.stringify(remoteState)); }
    if (u.pathname === '/api/cmd' && q.method === 'POST') {
      let d = ''; q.on('data', c => { d += c; if (d.length > 2000) q.destroy(); });
      q.on('end', () => { try { const j = JSON.parse(d); if (typeof j.cmd === 'string' && /^[a-z]{2,10}$/.test(j.cmd)) onCmd({ cmd: j.cmd, arg: j.arg == null ? '' : String(j.arg).slice(0, 40) }); } catch (_) {} r.writeHead(200); r.end('ok'); });
      return;
    }
    r.writeHead(404); r.end();
  });
  srv.on('error', e => { srv = null; });
  srv.listen(port || 8088, '0.0.0.0');
  return remoteInfo(port || 8088);
}
let curPort = 8088;
function remoteInfo(port) { if (port) curPort = port; return { on: !!srv, pin, urls: ips().map(a => `http://${a}:${curPort}/?pin=${pin}`) }; }
function remoteStop() { if (srv) { try { srv.close(); } catch (_) {} srv = null; } return true; }
function setState(s) { remoteState = s; }

module.exports = { ipStart, ipStop, ipStopAll, ptzMove, ptzStop, remoteStart, remoteStop, setState, remoteInfo, _t: { moveXml, stopXml, secHeader, soap } };
