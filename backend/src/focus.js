import { logger } from './lib/log.js';

const log = logger('focus');
export const SOURCE_LABELS = { spotify: 'Spotify', youtube: 'YouTube', airplay: 'AirPlay', bluetooth: 'Bluetooth' };
const TOAST_TIMEOUT_MS = 60000;

/**
 * The "cast never interrupts local files" rule.
 *
 * While local playback runs, a cast source that wants to play is muted (or,
 * for YouTube, held back) and a toast asks: Przełącz / Zignoruj.
 *  - Przełącz: stop the local file, let the cast play.
 *  - Zignoruj: the cast stays silent until local playback ends.
 * When no local file plays, casts just play.
 */
export class Focus {
  constructor({ store, audio, playback }) {
    this.store = store;
    this.audio = audio;
    this.playback = playback;
    this.pending = new Map(); // source -> { onAccept, onIgnore }
    this.ignored = new Set();
    this.toastId = 0;
    this.timer = null;

    playback.on('started', (s) => s.owner === 'local' && this.onLocalStarted());
    playback.on('ended', (s, info) => {
      // Another local file is starting right away: casts stay where they are.
      if (s.owner === 'local' && info?.replacedBy !== 'local') this.onLocalEnded();
    });
  }

  get localBusy() {
    return this.playback.isLocal;
  }

  /**
   * A cast source wants to be heard. Returns true if it may play now.
   * `onAccept` / `onIgnore` are called later if the user has to decide.
   */
  request(source, { onAccept, onIgnore } = {}) {
    if (!this.localBusy) {
      this.ignored.delete(source);
      this.audio.setMuted(source, false);
      return true;
    }
    this.audio.setMuted(source, true);
    if (this.ignored.has(source)) {
      onIgnore?.();
      return false;
    }
    const prev = this.pending.get(source);
    this.pending.set(source, { onAccept, onIgnore });
    if (prev && prev.onIgnore !== onIgnore) prev.onIgnore?.();
    if (this.store.get().toast?.source !== source) this.showToast(source);
    return false;
  }

  /** The source stopped on its own (phone disconnected, music stopped…). */
  release(source) {
    const p = this.pending.get(source);
    this.pending.delete(source);
    p?.onIgnore?.();
    if (this.store.get().toast?.source === source) this.closeToast();
    this.showNext();
  }

  showToast(source) {
    clearTimeout(this.timer);
    const toast = { id: ++this.toastId, source, label: SOURCE_LABELS[source] ?? source, selected: 0 };
    this.store.set('toast', toast);
    this.playback.showToastOsd(toast);
    this.timer = setTimeout(() => this.choose('ignore'), TOAST_TIMEOUT_MS);
    log.info(`asking whether to switch to ${source}`);
  }

  closeToast() {
    clearTimeout(this.timer);
    this.store.set('toast', null);
    this.playback.clearToastOsd();
  }

  showNext() {
    if (this.store.get().toast) return;
    const next = this.pending.keys().next();
    if (!next.done) this.showToast(next.value);
  }

  /** Remote keys while the toast is drawn over a video. */
  handleToastKey(key) {
    const toast = this.store.get().toast;
    if (!toast) return;
    if (key === 'left' || key === 'right') {
      const t = { ...toast, selected: key === 'left' ? 0 : 1 };
      this.store.set('toast', t);
      this.playback.showToastOsd(t);
    } else if (key === 'ok') {
      this.choose(toast.selected === 1 ? 'ignore' : 'switch');
    } else if (key === 'back') {
      this.choose('ignore');
    }
  }

  async choose(choice) {
    const toast = this.store.get().toast;
    if (!toast) return;
    const { source } = toast;
    const p = this.pending.get(source);
    this.pending.delete(source);
    this.closeToast();
    log.info(`user chose ${choice} for ${source}`);
    if (choice === 'switch') {
      this.ignored.delete(source);
      await this.playback.stop();
      this.audio.setMuted(source, false);
      p?.onAccept?.();
    } else {
      this.ignored.add(source);
      p?.onIgnore?.();
    }
    this.showNext();
  }

  /** User started a local file while a cast was playing: the cast goes quiet. */
  onLocalStarted() {
    const cast = this.store.get().cast;
    for (const source of ['spotify', 'airplay', 'bluetooth']) {
      if (cast[source].playing) {
        this.ignored.add(source);
        this.audio.setMuted(source, true);
      }
    }
  }

  /** Local playback ended: whatever was waiting or ignored may play now. */
  onLocalEnded() {
    for (const source of this.ignored) this.audio.setMuted(source, false);
    this.ignored.clear();
    const waiting = [...this.pending.entries()];
    this.pending.clear();
    if (this.store.get().toast) this.closeToast();
    for (const [source, p] of waiting) {
      this.audio.setMuted(source, false);
      p.onAccept?.();
    }
  }
}
