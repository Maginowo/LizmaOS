import { EventEmitter } from 'node:events';
import os from 'node:os';
import { run, splitTerse } from './lib/exec.js';
import { logger } from './lib/log.js';

const log = logger('network');

/** Parses `nmcli -t -f NAME,TYPE,DEVICE connection show --active`. */
export function parseActive(stdout) {
  const conns = stdout.split('\n').filter(Boolean).map((l) => {
    const [name, type, device] = splitTerse(l);
    return { name, type, device };
  });
  const wifi = conns.find((c) => c.type === '802-11-wireless' || c.type === 'wifi');
  const eth = conns.find((c) => c.type === '802-3-ethernet' || c.type === 'ethernet');
  if (wifi) return { kind: 'wifi', name: wifi.name, device: wifi.device };
  if (eth) return { kind: 'ethernet', name: 'Kabel', device: eth.device };
  return null;
}

function ipv4(device) {
  const list = os.networkInterfaces()[device] ?? [];
  return list.find((a) => a.family === 'IPv4' && !a.internal)?.address ?? null;
}

/**
 * Polls NetworkManager for the active Wi‑Fi (one of the saved hotspots) and
 * emits 'changed' when the network the Pi is on changes.
 */
export class Network extends EventEmitter {
  constructor({ store }) {
    super();
    this.store = store;
    this.current = undefined;
  }

  start() {
    this.poll();
    this.timer = setInterval(() => this.poll(), 4000);
    this.savedTimer = setInterval(() => this.pollSaved(), 30000);
    this.pollSaved();
  }

  async poll() {
    const r = await run('nmcli', ['-t', '-f', 'NAME,TYPE,DEVICE', 'connection', 'show', '--active']);
    if (r.code === -1) {
      if (!this.warned) {
        log.warn('nmcli not found – network status unavailable');
        this.emit('ready', null);
      }
      this.warned = true;
      return;
    }
    const act = r.code === 0 ? parseActive(r.stdout) : null;
    const ip = act ? ipv4(act.device) : null;
    const key = act ? `${act.kind}:${act.name}:${ip}` : null;
    this.store.update('network', { online: !!act, name: act?.name ?? null, kind: act?.kind ?? null, ip });
    if (key !== this.current) {
      const first = this.current === undefined;
      this.current = key;
      log.info(act ? `connected: ${act.name} (${ip})` : 'offline');
      if (first) this.emit('ready', act);
      else this.emit('changed', act);
    }
  }

  async pollSaved() {
    const r = await run('nmcli', ['-t', '-f', 'NAME,TYPE', 'connection', 'show']);
    if (r.code !== 0) return;
    const saved = r.stdout.split('\n').filter(Boolean).map(splitTerse)
      .filter(([, type]) => type === '802-11-wireless' || type === 'wifi')
      .map(([name]) => name);
    this.store.update('network', { saved });
  }
}
