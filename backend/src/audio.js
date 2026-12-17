import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import readline from 'node:readline';
import { run } from './lib/exec.js';
import { logger } from './lib/log.js';

const log = logger('audio');
const ENV = { ...process.env, LC_ALL: 'C' };

/** Which cast source a PipeWire/Pulse stream belongs to, from its properties. */
export function classifyStream(props = {}) {
  const text = [
    props['application.process.binary'],
    props['application.name'],
    props['node.name'],
    props['media.name'],
  ].filter(Boolean).join(' ').toLowerCase();
  if (props['device.api'] === 'bluez5' || props['api.bluez5.address'] || text.includes('bluez')) return 'bluetooth';
  if (text.includes('librespot')) return 'spotify';
  if (text.includes('shairport')) return 'airplay';
  if (text.includes('mpv')) return 'mpv';
  return null;
}

/**
 * Talks to PipeWire through `pactl` (pipewire-pulse):
 *  - keeps HDMI as the default output,
 *  - mutes cast streams (Spotify/AirPlay/Bluetooth) while local playback
 *    has priority, so a cast never talks over a film,
 *  - reports which cast sources currently have a live stream.
 * Emits 'streams' ({ spotify, airplay, bluetooth }) when that set changes.
 */
export class Audio extends EventEmitter {
  constructor({ cfg }) {
    super();
    this.cfg = cfg;
    this.available = false;
    this.muted = new Set();
    this.active = { spotify: false, airplay: false, bluetooth: false };
    this.refreshTimer = null;
  }

  async start() {
    const r = await run('pactl', ['info'], { timeout: 4000 });
    if (r.code !== 0) {
      if (!this.warned) log.warn('pactl not available yet (PipeWire not running?) – retrying');
      this.warned = true;
      setTimeout(() => this.start(), 10000);
      return;
    }
    this.available = true;
    log.info('connected to the sound server');
    await this.ensureSink();
    this.subscribe();
    this.refresh();
  }

  subscribe() {
    const child = spawn('pactl', ['subscribe'], { env: ENV, stdio: ['ignore', 'pipe', 'ignore'] });
    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      if (line.includes('sink-input')) this.scheduleRefresh(line.includes("'new'") ? 20 : 150);
      else if (/'new' on sink #|'change' on server/.test(line)) this.ensureSink();
    });
    child.on('error', () => {});
    child.on('exit', () => {
      log.warn('pactl subscribe ended – reconnecting');
      this.available = false;
      setTimeout(() => this.start(), 3000);
    });
  }

  scheduleRefresh(ms) {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh(), ms);
  }

  async listSinkInputs() {
    const r = await run('pactl', ['--format=json', 'list', 'sink-inputs'], { timeout: 4000 });
    if (r.code !== 0) return [];
    try {
      return JSON.parse(r.stdout);
    } catch {
      return [];
    }
  }

  async refresh() {
    if (!this.available) return;
    const inputs = await this.listSinkInputs();
    const active = { spotify: false, airplay: false, bluetooth: false };
    for (const si of inputs) {
      const source = classifyStream(si.properties);
      if (!source || source === 'mpv') continue;
      if (!si.corked) active[source] = true;
      const want = this.muted.has(source);
      if (!!si.mute !== want) {
        await run('pactl', ['set-sink-input-mute', String(si.index), want ? '1' : '0']);
        log.info(`${want ? 'muted' : 'unmuted'} ${source} stream #${si.index}`);
      }
    }
    if (Object.keys(active).some((k) => active[k] !== this.active[k])) {
      this.active = active;
      this.emit('streams', { ...active });
    }
  }

  setMuted(source, flag) {
    if (flag) this.muted.add(source);
    else this.muted.delete(source);
    this.scheduleRefresh(10);
  }

  /** Makes the HDMI output the default sink (unless config says otherwise). */
  async ensureSink() {
    const want = this.cfg.audio?.sink ?? 'hdmi';
    if (!want || want === 'none') return;
    const r = await run('pactl', ['--format=json', 'list', 'sinks'], { timeout: 4000 });
    let sinks = [];
    try {
      sinks = JSON.parse(r.stdout);
    } catch {
      return;
    }
    const matches = sinks.filter((s) => (want === 'hdmi' ? /hdmi/i.test(s.name) : s.name === want));
    if (!matches.length) return;
    const plugged = matches.find((s) => (s.ports ?? []).some((p) => p.availability !== 'not available')) ?? matches[0];
    const cur = (await run('pactl', ['get-default-sink'])).stdout.trim();
    if (cur !== plugged.name) {
      await run('pactl', ['set-default-sink', plugged.name]);
      log.info(`default output → ${plugged.name}`);
    }
  }
}
