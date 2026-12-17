import { EventEmitter } from 'node:events';
import { MpvProcess } from './mpv.js';
import { logger } from './lib/log.js';

const log = logger('playback');
const TOAST_OVERLAY = 7;

/** '#rrggbb' → ASS '&HBBGGRR&'. */
function assColor(hex) {
  const h = hex.replace('#', '');
  return `&H${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}&`.toUpperCase();
}

function assEscape(text) {
  return String(text).replace(/[{}\\]/g, '');
}

/**
 * Owns the single mpv instance. `owner` is 'local' (files from SD/USB) or
 * 'youtube' (cast); `kind` is 'video' (fullscreen window over the UI) or
 * 'audio' (no window, the UI stays visible).
 *
 * Emits 'started' / 'ended' (session), 'mpv-event' (session, ev), 'key' (name).
 */
export class Playback extends EventEmitter {
  constructor({ cfg, store }) {
    super();
    this.cfg = cfg;
    this.store = store;
    this.mpv = null;
    this.session = null;
    this.lastPush = 0;
    this.youtubeControl = null;
    // Extra mpv options for development (e.g. "--vo=null --ao=null").
    this.extraArgs = (process.env.LIZMAOS_MPV_EXTRA || '').split(/\s+/).filter(Boolean);
  }

  get owner() {
    return this.session?.owner ?? null;
  }

  get isLocal() {
    return this.owner === 'local';
  }

  get videoOnScreen() {
    return this.session?.kind === 'video' && !!this.mpv?.alive;
  }

  async open(owner, kind, options, files = [], meta = {}) {
    this.replacing = owner;
    try {
      await this.stop();
    } finally {
      this.replacing = null;
    }
    const mpv = new MpvProcess({ runtimeDir: this.cfg.runtimeDir, configDir: this.cfg.mpvConfigDir });
    const session = { owner, kind, title: null, artist: null, paused: false, position: 0, duration: 0, index: 0, count: files.length || 1, ...meta };
    this.mpv = mpv;
    this.session = session;
    mpv.on('prop', (name, value) => this.onProp(session, name, value));
    mpv.on('event', (ev) => {
      if (ev.event === 'client-message' && ev.args?.[0] === 'lizma') this.emit('key', ev.args[1]);
      else this.emit('mpv-event', session, ev);
    });
    mpv.on('exit', () => {
      if (this.mpv !== mpv) return;
      this.mpv = null;
      this.session = null;
      this.store.set('playback', null);
      // `replacedBy`: owner of the session that is about to start, if any.
      this.emit('ended', session, { replacedBy: this.replacing });
    });
    this.publish(true);
    const args = [...options, ...this.extraArgs];
    if (files.length) args.push('--', ...files);
    await mpv.start(args);
    this.emit('started', session);
    if (this.store.get().toast) this.showToastOsd(this.store.get().toast);
  }

  onProp(session, name, value) {
    if (session !== this.session) return;
    switch (name) {
      case 'pause': session.paused = !!value; break;
      case 'time-pos': session.position = value ?? 0; this.publish(false); return;
      case 'duration': session.duration = value ?? 0; break;
      case 'media-title': if (value) session.title = value; break;
      case 'playlist-pos': session.index = value ?? 0; break;
      case 'playlist-count': session.count = value ?? 1; break;
      case 'metadata': {
        const m = Object.fromEntries(Object.entries(value ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
        session.artist = m.artist ?? m.album_artist ?? null;
        if (m.title) session.title = m.title;
        break;
      }
      default: return;
    }
    this.publish(true);
  }

  /** Pushes playback info to the UI; position updates are throttled to 1/s. */
  publish(force) {
    const now = Date.now();
    if (!force && now - this.lastPush < 1000) return;
    this.lastPush = now;
    const s = this.session;
    if (!s) return;
    this.store.set('playback', {
      owner: s.owner,
      kind: s.kind,
      title: s.title,
      artist: s.artist,
      paused: s.paused,
      position: Math.round(s.position),
      duration: Math.round(s.duration),
      index: s.index,
      count: s.count,
    });
  }

  /** Plays local files; `index` is where to start in `files` (the rest of the folder follows). */
  async playLocal(files, index, kind) {
    const opts = kind === 'video'
      ? ['--idle=no', '--force-window=immediate', '--fs', `--playlist-start=${index}`]
      : ['--idle=no', '--force-window=no', '--vid=no', `--playlist-start=${index}`];
    await this.open('local', kind, opts, files);
  }

  async stop() {
    if (this.mpv) await this.mpv.quit();
  }

  /**
   * Playback controls. For YouTube they go through the cast receiver first
   * (so the phone stays in sync) unless `raw` is set.
   */
  async control(action, value, { raw = false } = {}) {
    if (!raw && this.owner === 'youtube' && this.youtubeControl) return this.youtubeControl(action, value);
    const mpv = this.mpv;
    if (!mpv?.alive) return false;
    try {
      switch (action) {
        case 'toggle': await mpv.set('pause', !this.session.paused); break;
        case 'pause': await mpv.set('pause', true); break;
        case 'resume': await mpv.set('pause', false); break;
        case 'seek': await mpv.command('seek', Number(value) || 0, 'relative'); break;
        case 'seek-to': await mpv.command('seek', Number(value) || 0, 'absolute'); break;
        case 'next': await mpv.command('playlist-next'); await mpv.set('pause', false); break;
        case 'prev': await mpv.command('playlist-prev'); await mpv.set('pause', false); break;
        case 'volume': await mpv.set('volume', Number(value)); break;
        case 'mute': await mpv.set('mute', !!value); break;
        case 'stop': await this.stop(); break;
        default: return false;
      }
      return true;
    } catch (err) {
      log.debug(`control ${action} failed: ${err.message}`);
      return false;
    }
  }

  /** Remote keys while a video covers the screen (no toast open). */
  async handleVideoKey(key) {
    const map = {
      ok: ['toggle'], playpause: ['toggle'], play: ['resume'], pause: ['pause'],
      left: ['seek', -10], rew: ['seek', -10], right: ['seek', 10], ffwd: ['seek', 10],
      up: ['seek', 60], down: ['seek', -60],
      next: ['next'], prev: ['prev'], back: ['stop'], stop: ['stop'],
    };
    if (key === 'menu') {
      this.mpv?.command('show-progress').catch(() => {});
      return;
    }
    const m = map[key];
    if (!m) return;
    await this.control(...m);
    if (m[0] !== 'stop') this.mpv?.command('show-progress').catch(() => {});
  }

  // ---- YouTube ----------------------------------------------------------

  /** Loads a YouTube video into a (persistent) mpv window. Resolves true once it plays. */
  async ytLoad(videoId, position = 0) {
    if (this.owner !== 'youtube' || !this.mpv?.alive) {
      await this.open('youtube', 'video', ['--idle=yes', '--force-window=immediate', '--fs'], [], { title: 'YouTube' });
    }
    const mpv = this.mpv;
    const session = this.session;
    await mpv.set('start', position > 1 ? String(Math.floor(position)) : 'none').catch(() => {});
    mpv.command('show-text', 'Ładowanie z YouTube…', 60000).catch(() => {});
    const loaded = new Promise((resolve) => {
      const done = (ok) => {
        clearTimeout(timer);
        this.off('mpv-event', onEvent);
        this.off('ended', onEnded);
        resolve(ok);
      };
      const onEvent = (s, ev) => {
        if (s !== session) return;
        if (ev.event === 'file-loaded') done(true);
        else if (ev.event === 'end-file' && ev.reason === 'error') done(false);
      };
      const onEnded = (s) => s === session && done(false);
      const timer = setTimeout(() => done(false), 90000);
      this.on('mpv-event', onEvent);
      this.on('ended', onEnded);
    });
    try {
      await mpv.command('loadfile', `https://www.youtube.com/watch?v=${videoId}`, 'replace');
    } catch (err) {
      log.warn(`loadfile failed: ${err.message}`);
      return false;
    }
    const ok = await loaded;
    if (mpv.alive) {
      mpv.command('show-text', ok ? '' : 'Nie udało się odtworzyć tego filmu', ok ? 1 : 4000).catch(() => {});
      mpv.set('start', 'none').catch(() => {});
    }
    return ok;
  }

  // ---- Cast toast drawn on top of a playing video ------------------------

  showToastOsd(toast) {
    if (!this.videoOnScreen || !toast) return;
    const accent = assColor(this.cfg.ui.accent || '#ffb86b');
    const W = 1040;
    const H = 128;
    const X = (1920 - W) / 2;
    const Y = 48;
    const bw = 190;
    const bh = 64;
    const by = Y + (H - bh) / 2;
    const buttons = [['Przełącz', X + W - 2 * bw - 44], ['Zignoruj', X + W - bw - 28]];
    const ev = [];
    const rect = (x, y, w, h, color, alpha) =>
      `{\\an7\\pos(${x},${y})\\bord0\\shad0\\1c${color}\\1a${alpha}\\p1}m 0 0 l ${w} 0 ${w} ${h} 0 ${h}{\\p0}`;
    ev.push(rect(X, Y, W, H, '&H2C1812&', '&H10&'));
    ev.push(`{\\an7\\pos(${X + 36},${Y + 26})\\fnInter\\fs34\\b1\\bord0\\shad0\\1c&HFFF2EE&}Ktoś chce castować: ${assEscape(toast.label)}`);
    ev.push(`{\\an7\\pos(${X + 36},${Y + 74})\\fnInter\\fs24\\b0\\bord0\\shad0\\1c&HD0B4A9&}← → wybierz · OK zatwierdź · Wstecz = zignoruj`);
    buttons.forEach(([label, bx], i) => {
      const sel = (toast.selected ?? 0) === i;
      ev.push(rect(bx, by, bw, bh, sel ? accent : '&H4A3A33&', '&H00&'));
      ev.push(`{\\an5\\pos(${bx + bw / 2},${by + bh / 2})\\fnInter\\fs28\\b1\\bord0\\shad0\\1c${sel ? '&H1A0E0A&' : '&HFFF2EE&'}}${label}`);
    });
    this.mpv.overlay(TOAST_OVERLAY, ev.join('\n'));
  }

  clearToastOsd() {
    if (this.mpv?.alive) this.mpv.overlay(TOAST_OVERLAY, null);
  }
}
