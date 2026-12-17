import { EventEmitter } from 'node:events';

/**
 * Single source of truth pushed to the UI over WebSocket.
 * Modules call `update(path, patch)`; listeners get a debounced 'change'.
 */
export class Store extends EventEmitter {
  constructor(initial) {
    super();
    this.state = initial;
    this.pending = null;
  }

  get() {
    return this.state;
  }

  /** Shallow-merges `patch` into the object at `key` (dot path), e.g. 'cast.spotify'. */
  update(key, patch) {
    const parts = key ? key.split('.') : [];
    let obj = this.state;
    for (const p of parts.slice(0, -1)) obj = obj[p];
    const last = parts.at(-1);
    if (last === undefined) Object.assign(this.state, patch);
    else if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) obj[last] = patch;
    else obj[last] = { ...(obj[last] ?? {}), ...patch };
    this.schedule();
  }

  set(key, value) {
    const parts = key.split('.');
    let obj = this.state;
    for (const p of parts.slice(0, -1)) obj = obj[p];
    obj[parts.at(-1)] = value;
    this.schedule();
  }

  schedule() {
    if (this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = null;
      this.emit('change', this.state);
    }, 50);
  }
}

export function initialState(cfg) {
  return {
    version: cfg.version,
    deviceName: cfg.deviceName,
    ui: cfg.ui,
    network: { online: false, name: null, kind: null, ip: null, saved: [] },
    playback: null,
    focus: null,
    toast: null,
    message: null,
    cast: {
      spotify: { available: false, active: false, playing: false, track: null },
      youtube: { available: false, senders: [], playing: false, pairingCode: null, title: null },
      airplay: { available: false, playing: false },
      bluetooth: { available: false, devices: [], playing: false },
    },
  };
}
