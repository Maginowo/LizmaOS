import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import readline from 'node:readline';
import { logger } from './lib/log.js';

const log = logger('cec');

/** CEC "User Control" codes → Liżma key names. */
export const UI_COMMANDS = {
  0x00: 'ok', 0x01: 'up', 0x02: 'down', 0x03: 'left', 0x04: 'right',
  0x09: 'menu', 0x0a: 'menu', 0x0b: 'menu', 0x0d: 'back',
  0x44: 'play', 0x45: 'stop', 0x46: 'pause', 0x48: 'rew', 0x49: 'ffwd',
  0x4b: 'next', 0x4c: 'prev', 0x61: 'playpause', 0x91: 'back',
};

/**
 * Parses one line of `cec-client -d 8` traffic output and returns a key name,
 * e.g. "TRAFFIC: [  3741]  >> 04:44:01" → 'up'. Only frames we receive (>>).
 */
export function parseCecLine(line) {
  const m = line.match(/>>\s*([0-9a-f])([0-9a-f]):([0-9a-f]{2})(?::([0-9a-f]{2}))?/i);
  if (!m) return null;
  const opcode = parseInt(m[3], 16);
  const arg = m[4] !== undefined ? parseInt(m[4], 16) : null;
  if (opcode === 0x44 && arg !== null) return UI_COMMANDS[arg] ?? null; // User Control Pressed
  if (opcode === 0x41 && arg !== null) {
    // Play (some TVs send this for ▶ / ⏸)
    if (arg === 0x24) return 'play';
    if (arg === 0x25) return 'pause';
  }
  if (opcode === 0x42 && arg === 0x03) return 'stop'; // Deck Control: stop
  return null;
}

/** Picks the CEC adapter of the HDMI port a TV is plugged into (Pi 4 has two). */
export function detectCecDevice() {
  try {
    const drm = fs.readdirSync('/sys/class/drm');
    for (const [i, port] of ['HDMI-A-1', 'HDMI-A-2'].entries()) {
      const entry = drm.find((d) => d.endsWith(`-${port}`));
      if (!entry) continue;
      const status = fs.readFileSync(`/sys/class/drm/${entry}/status`, 'utf8').trim();
      if (status === 'connected' && fs.existsSync(`/dev/cec${i}`)) return `/dev/cec${i}`;
    }
  } catch {
    /* not a Pi */
  }
  return fs.existsSync('/dev/cec0') ? '/dev/cec0' : null;
}

/**
 * Runs `cec-client` as a CEC playback device so the TV sends its remote
 * buttons to the Pi; emits 'key' for each button press.
 */
export class Cec extends EventEmitter {
  constructor({ cfg }) {
    super();
    this.cfg = cfg.cec ?? {};
    this.backoff = 2000;
  }

  start() {
    if (this.cfg.enabled === false) return;
    const device = this.cfg.device && this.cfg.device !== 'auto' ? this.cfg.device : detectCecDevice();
    const name = (this.cfg.osdName || 'Lizma OS').slice(0, 14);
    const args = ['-d', '8', '-t', 'p', '-o', name];
    if (device) args.push(device);
    log.info(`starting cec-client on ${device ?? 'auto'}`);
    const child = spawn('cec-client', args, { stdio: ['pipe', 'pipe', 'ignore'] });
    const startedAt = Date.now();
    readline.createInterface({ input: child.stdout }).on('line', (line) => {
      const key = parseCecLine(line);
      if (key) {
        log.debug(`key ${key}`);
        this.emit('key', key);
      }
    });
    let missing = false;
    child.on('error', (err) => {
      if (err.code === 'ENOENT') {
        missing = true;
        log.warn('cec-client not installed – TV remote disabled');
      }
    });
    child.on('close', (code) => {
      if (missing) return;
      if (Date.now() - startedAt > 60000) this.backoff = 2000;
      log.warn(`cec-client exited (${code}); restarting in ${this.backoff / 1000}s`);
      setTimeout(() => this.start(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, 60000);
    });
    // cec-client quits when stdin closes, so keep the pipe open.
    this.child = child;
  }
}
