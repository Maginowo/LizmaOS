import { run } from './lib/exec.js';

/** Parses `bluetoothctl devices Connected` → device names. */
export function parseDevices(stdout) {
  return stdout.split('\n')
    .map((l) => l.match(/^Device\s+([0-9A-F:]{17})\s+(.*)$/i))
    .filter(Boolean)
    .map((m) => m[2].trim() || m[1]);
}

/** Reports whether Bluetooth is up and which phones are connected to the Pi speaker. */
export class Bluetooth {
  constructor({ store }) {
    this.store = store;
  }

  start() {
    this.poll();
    setInterval(() => this.poll(), 5000);
  }

  async poll() {
    const show = await run('bluetoothctl', ['show'], { timeout: 4000 });
    const powered = show.code === 0 && /Powered:\s*yes/i.test(show.stdout);
    let devices = [];
    if (powered) {
      const r = await run('bluetoothctl', ['devices', 'Connected'], { timeout: 4000 });
      if (r.code === 0) devices = parseDevices(r.stdout);
    }
    this.store.update('cast.bluetooth', { available: powered, devices });
  }
}
