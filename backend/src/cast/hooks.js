import { logger } from '../lib/log.js';

const log = logger('cast');

/**
 * Spotify (librespot --onevent) and AirPlay (shairport-sync session hooks)
 * report through small HTTP hooks; Bluetooth is seen as an audio stream.
 */
export class CastHooks {
  constructor({ store, focus, audio }) {
    this.store = store;
    this.focus = focus;
    audio.on('streams', (s) => this.onStreams(s));
  }

  spotify(ev) {
    const type = ev.PLAYER_EVENT;
    log.debug('spotify event', type);
    switch (type) {
      case 'session_connected':
        this.store.update('cast.spotify', { active: true });
        break;
      case 'session_disconnected':
        this.store.update('cast.spotify', { active: false, playing: false, track: null });
        this.focus.release('spotify');
        break;
      case 'playing':
      case 'started':
        this.store.update('cast.spotify', { active: true, playing: true });
        this.focus.request('spotify');
        break;
      case 'paused':
        this.store.update('cast.spotify', { playing: false });
        break;
      case 'stopped':
        this.store.update('cast.spotify', { playing: false });
        this.focus.release('spotify');
        break;
      case 'track_changed':
        this.store.update('cast.spotify', {
          track: {
            title: ev.NAME || null,
            artists: (ev.ARTISTS || '').split('\n').filter(Boolean).join(', ') || null,
            album: ev.ALBUM || null,
            cover: (ev.COVERS || '').split('\n').filter(Boolean)[0] || null,
          },
        });
        break;
      default:
        break;
    }
  }

  airplay(event) {
    if (event === 'start') {
      this.store.update('cast.airplay', { playing: true });
      this.focus.request('airplay');
    } else if (event === 'stop') {
      this.store.update('cast.airplay', { playing: false });
      this.focus.release('airplay');
    }
  }

  /** Live audio streams: the only signal for Bluetooth, a safety net for the others. */
  onStreams(active) {
    const bt = this.store.get().cast.bluetooth;
    if (active.bluetooth !== bt.playing) {
      this.store.update('cast.bluetooth', { playing: active.bluetooth });
      if (active.bluetooth) this.focus.request('bluetooth');
      else this.focus.release('bluetooth');
    }
    for (const source of ['spotify', 'airplay']) {
      if (active[source] && !this.store.get().cast[source].playing) {
        this.store.update(`cast.${source}`, { playing: true });
        this.focus.request(source);
      }
    }
  }
}
