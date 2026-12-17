import { fork } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { logger } from '../lib/log.js';

const log = logger('youtube');
const WORKER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'youtube-worker.js');

/** Is YouTube reachable? The receiver needs YouTube's servers even for local casting. */
async function youtubeReachable() {
  try {
    const res = await fetch('https://www.youtube.com/generate_204', { signal: AbortSignal.timeout(6000) });
    return res.status < 500;
  } catch {
    return false;
  }
}

/**
 * YouTube cast receiver (DIAL + "Link with TV code"). The receiver itself
 * runs in youtube-worker.js; videos play in mpv through Playback (yt-dlp,
 * H.264 forced – see config/mpv/mpv.conf).
 */
export class YouTube {
  constructor({ cfg, store, playback, focus }) {
    this.cfg = cfg;
    this.store = store;
    this.playback = playback;
    this.focus = focus;
    this.child = null;
    this.stopping = false;
    this.vol = { level: 100, muted: false };

    playback.youtubeControl = (action, value) => this.control(action, value);
    playback.on('mpv-event', (s, ev) => {
      if (s.owner === 'youtube' && ev.event === 'end-file' && ev.reason === 'eof') this.child?.send({ type: 'ended' });
    });
    playback.on('ended', (s) => {
      if (s.owner !== 'youtube') return;
      this.store.update('cast.youtube', { playing: false, title: null });
      if (!this.stopping) this.child?.send({ type: 'external' });
    });
    playback.on('started', (s) => {
      if (s.owner === 'local') this.child?.send({ type: 'external' });
    });
  }

  session() {
    return this.playback.owner === 'youtube' ? this.playback.session : null;
  }

  raw(action, value) {
    if (this.playback.owner !== 'youtube') return Promise.resolve(false);
    return this.playback.control(action, value, { raw: true });
  }

  async start() {
    if (!this.cfg.youtube?.enabled || this.child || this.starting) return;
    if (!this.store.get().network.online) {
      this.store.update('cast.youtube', { available: false });
      this.scheduleRetry();
      return;
    }
    this.starting = true;
    try {
      if (!(await youtubeReachable())) {
        log.warn('YouTube not reachable (no internet on this network?) – will retry');
        this.store.update('cast.youtube', { available: false });
        this.scheduleRetry();
        return;
      }
      this.spawn();
    } finally {
      this.starting = false;
    }
  }

  spawn() {
    const options = {
      name: this.cfg.deviceName,
      port: this.cfg.youtube.port ?? 8099,
      dataFile: path.join(this.cfg.dataDir, 'youtube-receiver.json'),
      debug: this.cfg.logLevel === 'debug',
    };
    const child = fork(WORKER, [], {
      env: { ...process.env, LIZMAOS_YT_OPTIONS: JSON.stringify(options) },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    this.child = child;
    child.on('message', (msg) => this.onMessage(child, msg));
    child.on('exit', (code) => {
      if (this.child !== child) return;
      this.child = null;
      this.store.update('cast.youtube', { available: false, senders: [], pairingCode: null });
      log.warn(`receiver process exited (${code})`);
      this.scheduleRetry();
    });
  }

  async onMessage(child, msg) {
    switch (msg.type) {
      case 'started':
        log.info(`receiver running (DIAL port ${this.cfg.youtube.port ?? 8099})`);
        this.store.update('cast.youtube', { available: true, senders: [] });
        break;
      case 'failed':
        log.error(`cannot start receiver: ${msg.message}`);
        break;
      case 'unhealthy':
        if (this.child === child) {
          log.warn('receiver is failing repeatedly – restarting it later');
          this.kill();
        }
        break;
      case 'senders':
        this.store.update('cast.youtube', { senders: msg.senders });
        break;
      case 'pairingCode':
        this.store.update('cast.youtube', {
          pairingCode: msg.code ? msg.code.replace(/(\d{3})(?=\d)/g, '$1 ') : null,
        });
        break;
      case 'call': {
        let value;
        try {
          value = await this.handleCall(msg.method, msg.args);
        } catch (err) {
          log.warn(`${msg.method} failed: ${err.message}`);
          value = false;
        }
        if (child.connected) child.send({ type: 'result', id: msg.id, value });
        break;
      }
      default:
        break;
    }
  }

  async handleCall(method, args) {
    switch (method) {
      case 'play': return this.play(args[0], args[1]);
      case 'pause': return this.raw('pause');
      case 'resume': return this.raw('resume');
      case 'seek': return this.raw('seek-to', args[0]);
      case 'stop':
        await this.stopVideo();
        return true;
      case 'setVolume':
        this.vol = { level: args[0].level, muted: args[0].muted };
        await this.raw('volume', this.vol.level);
        await this.raw('mute', this.vol.muted);
        return true;
      case 'getVolume': return this.vol;
      case 'getPosition': return this.session()?.position ?? 0;
      case 'getDuration': return this.session()?.duration ?? 0;
      default: return false;
    }
  }

  async play(video, position) {
    const allowed = await new Promise((resolve) => {
      const now = this.focus.request('youtube', { onAccept: () => resolve(true), onIgnore: () => resolve(false) });
      if (now) resolve(true);
    });
    if (!allowed) return false;
    this.store.update('cast.youtube', { playing: true });
    let ok = false;
    try {
      ok = await this.playback.ytLoad(video.id, position);
    } catch (err) {
      log.warn(`cannot open player: ${err.message}`);
    }
    this.store.update('cast.youtube', { playing: ok, title: ok ? this.playback.session?.title ?? null : null });
    if (ok && this.vol.level !== 100) await this.raw('volume', this.vol.level);
    if (!ok) log.warn(`could not play video ${video.id} (yt-dlp failed?)`);
    return ok;
  }

  async stopVideo() {
    if (this.playback.owner !== 'youtube') return;
    this.stopping = true;
    try {
      await this.playback.stop();
    } finally {
      this.stopping = false;
    }
  }

  /** TV remote / UI controls during a YouTube cast, kept in sync with the phone. */
  async control(action, value) {
    if (action === 'seek') {
      action = 'seek-to';
      value = (this.session()?.position ?? 0) + Number(value);
    }
    if (['toggle', 'pause', 'resume', 'seek-to', 'next', 'prev', 'stop'].includes(action)) {
      if (this.child?.connected) {
        this.child.send({ type: 'control', action, value });
        return true;
      }
      if (action === 'stop') {
        await this.stopVideo();
        return true;
      }
    }
    return this.raw(action === 'seek-to' ? 'seek-to' : action, value);
  }

  scheduleRetry() {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.start(), 60000);
  }

  kill() {
    const child = this.child;
    this.child = null;
    this.store.update('cast.youtube', { available: false, senders: [], pairingCode: null });
    if (child) {
      if (child.connected) child.send({ type: 'shutdown' });
      setTimeout(() => child.kill('SIGKILL'), 3000);
    }
    this.scheduleRetry();
  }

  /** Re-announces the receiver after a network change. */
  async restart() {
    clearTimeout(this.retryTimer);
    if (this.child) {
      const child = this.child;
      this.child = null;
      const exited = new Promise((r) => child.once('exit', r));
      if (child.connected) child.send({ type: 'shutdown' });
      const t = setTimeout(() => child.kill('SIGKILL'), 4000);
      await exited;
      clearTimeout(t);
    }
    this.store.update('cast.youtube', { available: false, senders: [], pairingCode: null });
    await this.start();
  }

  /** "Link with TV code": for phones that are not on the Pi's Wi‑Fi (e.g. the hotspot owner). */
  startPairing() {
    if (!this.child?.connected) return;
    this.child.send({ type: 'pairing', on: true });
    clearTimeout(this.pairingTimer);
    this.pairingTimer = setTimeout(() => this.stopPairing(), 10 * 60 * 1000);
  }

  stopPairing() {
    clearTimeout(this.pairingTimer);
    if (this.child?.connected) this.child.send({ type: 'pairing', on: false });
    this.store.update('cast.youtube', { pairingCode: null });
  }
}
