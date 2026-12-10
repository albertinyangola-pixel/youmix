// Números reais do computador para o rodapé do estúdio (CPU, memória e placa de vídeo).
const os = require('os');
const { execFile } = require('child_process');

let prevCpu = null;
function cpuTotal() {
  const c = os.cpus();
  let idle = 0, total = 0;
  for (const x of c) { for (const k in x.times) total += x.times[k]; idle += x.times.idle; }
  const cur = { idle, total };
  let pct = 0;
  if (prevCpu) { const di = cur.idle - prevCpu.idle, dt = cur.total - prevCpu.total; pct = dt > 0 ? (1 - di / dt) * 100 : 0; }
  prevCpu = cur;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

let gpu = null, gpuBusy = false, gpuMode = null; // gpuMode: 'nvidia' | 'win' | 'none'
function run(cmd, args, timeout) {
  return new Promise(res => execFile(cmd, args, { timeout, windowsHide: true }, (e, out) => res(e ? null : String(out))));
}
async function pollGpu() {
  if (gpuBusy || gpuMode === 'none') return;
  gpuBusy = true;
  try {
    if (gpuMode !== 'win') {
      const o = await run('nvidia-smi', ['--query-gpu=name,memory.used,memory.total,utilization.gpu', '--format=csv,noheader,nounits'], 4000);
      if (o) {
        const l = o.trim().split(/\r?\n/)[0].split(',').map(s => s.trim());
        if (l.length >= 4 && !isNaN(+l[1])) { gpu = { name: l[0], usedMB: +l[1], totalMB: +l[2], util: +l[3] }; gpuMode = 'nvidia'; return; }
      }
    }
    if (process.platform === 'win32') {
      const ps = "(Get-Counter '\\GPU Adapter Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples | Measure-Object -Property CookedValue -Maximum | Select-Object -ExpandProperty Maximum";
      const o = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 8000);
      const v = o && parseFloat(o.trim().replace(',', '.'));
      if (v && isFinite(v)) { gpu = { name: 'GPU', usedMB: Math.round(v / 1048576), totalMB: 0, util: null }; gpuMode = 'win'; return; }
    }
    gpuMode = gpu ? gpuMode : 'none';
  } finally { gpuBusy = false; }
}

function get(app) {
  const total = os.totalmem(), free = os.freemem();
  let cpuApp = 0;
  try { cpuApp = app.getAppMetrics().reduce((s, m) => s + (m.cpu ? m.cpu.percentCPUUsage : 0), 0) / os.cpus().length; } catch (_) {}
  pollGpu();
  return {
    cpuTotal: cpuTotal(), cpuApp: Math.round(cpuApp),
    memUsedMB: Math.round((total - free) / 1048576), memTotalMB: Math.round(total / 1048576),
    memPct: Math.round((1 - free / total) * 100),
    gpu
  };
}
module.exports = { get };
