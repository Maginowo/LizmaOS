import { run } from './lib/exec.js';

const UNITS = { spotify: 'lizmaos-spotify.service', airplay: 'lizmaos-airplay.service' };

/** Checks that the Spotify (librespot) and AirPlay (shairport-sync) user services run. */
export class Services {
  constructor({ store }) {
    this.store = store;
  }

  start() {
    this.poll();
    setInterval(() => this.poll(), 15000);
  }

  async poll() {
    const online = this.store.get().network.online;
    for (const [source, unit] of Object.entries(UNITS)) {
      const r = await run('systemctl', ['--user', 'is-active', unit], { timeout: 4000 });
      this.store.update(`cast.${source}`, { available: online && r.stdout.trim() === 'active' });
    }
  }

  async restart() {
    await run('systemctl', ['--user', 'restart', ...Object.values(UNITS)], { timeout: 20000 });
    setTimeout(() => this.poll(), 3000);
  }
}
