import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { sleep } from './lib/exec.js';
import { logger } from './lib/log.js';

const log = logger('mpv');

const OBSERVED = ['pause', 'time-pos', 'duration', 'media-title', 'playlist-pos', 'playlist-count', 'volume', 'mute', 'metadata'];

/**
 * One mpv process controlled over its JSON IPC socket.
 * Emits: 'prop' (name, value), 'event' (mpv event object), 'exit' (code).
 */
export class MpvProcess extends EventEmitter {
  constructor({ runtimeDir, configDir }) {
    super();
    this.runtimeDir = runtimeDir;
    this.configDir = configDir;
    this.socketPath = path.join(runtimeDir, `mpv-${process.pid}-${Date.now()}.sock`);
    this.reqId = 0;
    this.waiting = new Map();
    this.alive = false;
    this.props = {};
  }

  /** Wayland socket that the kiosk session (cage) wrote at startup. */
  waylandDisplay() {
    try {
      return fs.readFileSync(path.join(this.runtimeDir, 'wayland-display'), 'utf8').trim() || 'wayland-0';
    } catch {
      return process.env.WAYLAND_DISPLAY || 'wayland-0';
    }
  }

  async start(args) {
    fs.mkdirSync(this.runtimeDir, { recursive: true });
    fs.rmSync(this.socketPath, { force: true });
    const env = { ...process.env, WAYLAND_DISPLAY: this.waylandDisplay() };
    const fullArgs = [
      `--config-dir=${this.configDir}`,
      `--input-ipc-server=${this.socketPath}`,
      '--no-terminal',
      ...args,
    ];
    log.debug('spawn mpv', fullArgs.join(' '));
    this.proc = spawn('mpv', fullArgs, { env, stdio: ['ignore', 'ignore', 'pipe'] });
    this.alive = true;
    let errTail = '';
    this.proc.stderr.on('data', (d) => { errTail = (errTail + d).slice(-2000); });
    const onExit = (code) => {
      if (!this.alive) return;
      this.alive = false;
      if (code) log.warn(`mpv exited with ${code}: ${errTail.trim().split('\n').slice(-3).join(' | ')}`);
      this.sock?.destroy();
      for (const { reject } of this.waiting.values()) reject(new Error('mpv exited'));
      this.waiting.clear();
      fs.rmSync(this.socketPath, { force: true });
      this.emit('exit', code);
    };
    this.proc.on('error', (err) => {
      log.error(`cannot start mpv: ${err.message}`);
      onExit(-1);
    });
    this.proc.on('exit', (code) => onExit(code ?? -1));

    for (let i = 0; i < 100 && this.alive; i++) {
      if (await this.connect()) break;
      await sleep(50);
    }
    if (!this.sock) {
      this.kill();
      throw new Error('mpv IPC socket did not come up');
    }
    OBSERVED.forEach((name, i) => this.send(['observe_property', i + 1, name]).catch(() => {}));
  }

  connect() {
    return new Promise((resolve) => {
      const sock = net.createConnection(this.socketPath);
      sock.once('error', () => resolve(false));
      sock.once('connect', () => {
        sock.removeAllListeners('error');
        sock.on('error', () => {});
        this.sock = sock;
        let buf = '';
        sock.on('data', (d) => {
          buf += d;
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            if (line.trim()) this.onLine(line);
          }
        });
        resolve(true);
      });
    });
  }

  onLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.request_id !== undefined && this.waiting.has(msg.request_id)) {
      const { resolve, reject } = this.waiting.get(msg.request_id);
      this.waiting.delete(msg.request_id);
      if (msg.error === 'success') resolve(msg.data);
      else reject(new Error(msg.error));
      return;
    }
    if (msg.event === 'property-change') {
      this.props[msg.name] = msg.data;
      this.emit('prop', msg.name, msg.data);
    } else if (msg.event) {
      this.emit('event', msg);
    }
  }

  send(command) {
    if (!this.sock || !this.alive) return Promise.reject(new Error('mpv not running'));
    const id = ++this.reqId;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.sock.write(JSON.stringify({ command, request_id: id }) + '\n');
      setTimeout(() => {
        if (this.waiting.delete(id)) reject(new Error('mpv IPC timeout'));
      }, 5000);
    });
  }

  command(...args) {
    return this.send(args);
  }

  set(name, value) {
    return this.send(['set_property', name, value]);
  }

  get(name) {
    return this.send(['get_property', name]);
  }

  /** Draws (or clears, with data=null) an ASS overlay in 1920×1080 coordinates. */
  overlay(id, data) {
    if (!data) return this.send({ name: 'osd-overlay', id, format: 'none', data: '' }).catch(() => {});
    return this.send({ name: 'osd-overlay', id, format: 'ass-events', data, res_x: 1920, res_y: 1080, z: 10 }).catch(() => {});
  }

  /** Asks mpv to quit and waits; kills it if it does not exit in time. */
  async quit(timeout = 2500) {
    if (!this.alive) return;
    const exited = new Promise((r) => this.once('exit', r));
    this.command('quit').catch(() => {});
    const t = setTimeout(() => this.kill(), timeout);
    await exited;
    clearTimeout(t);
  }

  kill() {
    try {
      this.proc?.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }
}
