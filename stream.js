// Envia o que o estúdio produz (webm vindo do navegador) para vários destinos RTMP usando o ffmpeg.
const { spawn, spawnSync } = require('child_process');

let nvencOk = null;
function detectNvenc(ffmpeg) {
  if (nvencOk !== null) return nvencOk;
  try {
    const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:d=0.2',
      '-frames:v', '2', '-c:v', 'h264_nvenc', '-f', 'null', '-'], { timeout: 8000, windowsHide: true });
    nvencOk = r.status === 0;
  } catch (_) { nvencOk = false; }
  return nvencOk;
}

function cleanDest(d) {
  const url = String(d.url || '').trim().replace(/\/+$/, '');
  const key = String(d.key || '').trim();
  if (!/^rtmps?:\/\//i.test(url)) throw new Error('O endereço do destino "' + (d.name || url) + '" precisa começar com rtmp:// ou rtmps://');
  if (!key) throw new Error('Falta a chave do destino "' + (d.name || url) + '".');
  if (/[|\[\]\s'"\\]/.test(url + key)) throw new Error('O destino "' + (d.name || url) + '" tem um caractere não permitido (espaço, aspas ou barra invertida).');
  return url + '/' + key;
}

function cleanAddr(a) {
  if (a === undefined || a === null || a === '') return '';
  const v = String(a).trim();
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  if (!m || m.slice(1).some(n => +n > 255)) throw new Error('Endereço da placa de rede inválido.');
  return v;
}

function buildArgs(cfg, ffmpeg) {
  const fps = Math.max(10, Math.min(60, +cfg.fps || 30));
  const vbr = Math.max(500, Math.min(30000, +cfg.vbr || 4500));
  const targets = (cfg.dests || []).map(cleanDest);
  if (!targets.length) throw new Error('Nenhum destino ativo.');
  const useNv = cfg.nvenc !== false && detectNvenc(ffmpeg);
  const vcodec = useNv
    ? ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'll', '-rc', 'cbr', '-b:v', vbr + 'k', '-maxrate', vbr + 'k', '-bufsize', 2 * vbr + 'k', '-bf', '0']
    : ['-c:v', 'libx264', '-preset', cfg.preset || 'veryfast', '-tune', 'zerolatency', '-b:v', vbr + 'k', '-maxrate', vbr + 'k', '-bufsize', 2 * vbr + 'k'];
  const local = cleanAddr(cfg.localAddr);
  const lo = local ? ':local_addr=' + local : '';
  const tee = targets.map(t => '[f=flv:onfail=ignore:flvflags=no_duration_filesize' + lo + ']' + t).join('|');
  const args = ['-hide_banner', '-loglevel', 'info', '-stats', '-fflags', '+genpts', '-i', 'pipe:0',
    '-map', '0:v:0', '-map', '0:a:0?',
    ...vcodec, '-pix_fmt', 'yuv420p', '-r', String(fps), '-g', String(fps * 2), '-keyint_min', String(fps * 2), '-sc_threshold', '0',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
    '-f', 'tee', tee];
  return { args, encoder: useNv ? 'NVENC (placa de vídeo)' : 'x264 (processador)', count: targets.length };
}

function startStream(cfg, ffmpeg, onStatus, onEnd) {
  const { args, encoder, count } = buildArgs(cfg, ffmpeg);
  const vbrTarget = Math.max(500, Math.min(30000, +cfg.vbr || 4500));
  const p = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let tail = [], last = 0, ended = false, buf = '';
  const statRe = /frame=\s*(\d+)\s+fps=\s*([\d.]+).*?speed=\s*([\d.]+)x/, brRe = /bitrate=\s*([\d.]+)kbits\/s/;
  p.stderr.on('data', d => {
    buf += d.toString();
    const parts = buf.split(/[\r\n]+/); buf = parts.pop();
    for (const line of parts) {
      if (!line.trim()) continue;
      const m = statRe.exec(line);
      if (m) {
        const now = Date.now();
        if (now - last >= 1000) { last = now; const b = brRe.exec(line); onStatus({ frames: +m[1], fps: +m[2], kbps: b ? +b[1] : null, alvo: vbrTarget, speed: +m[3], encoder, destinos: count }); }
      } else { tail.push(line); if (tail.length > 20) tail.shift(); }
    }
  });
  p.stdin.on('error', () => {});
  p.on('error', e => { if (!ended) { ended = true; onEnd({ code: -1, tail: [String(e.message || e)] }); } });
  p.on('close', code => { if (!ended) { ended = true; onEnd({ code, tail }); } });
  return {
    write(b) { if (!ended && p.stdin.writable) p.stdin.write(b); },
    stop() {
      try { p.stdin.end(); } catch (_) {}
      setTimeout(() => { try { p.kill(); } catch (_) {} }, 1500);
    },
    get running() { return !ended; }
  };
}

module.exports = { startStream, buildArgs, detectNvenc, cleanAddr };
