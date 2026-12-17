import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Focus } from '../src/focus.js';
import { Store, initialState } from '../src/state.js';

function setup() {
  const cfg = { deviceName: 'Test', version: '0', ui: {} };
  const store = new Store(initialState(cfg));
  const muted = new Map();
  const audio = { setMuted: (s, f) => muted.set(s, f) };
  const playback = Object.assign(new EventEmitter(), {
    isLocal: false,
    async stop() {},
    showToastOsd() {},
    clearToastOsd() {},
  });
  return { store, muted, playback, focus: new Focus({ store, audio, playback }) };
}

test('a cast waits for the user while a local file plays', () => {
  const { store, muted, playback, focus } = setup();
  playback.isLocal = true;
  let accepted = false;
  assert.equal(focus.request('youtube', { onAccept: () => { accepted = true; } }), false);
  assert.equal(store.get().toast.source, 'youtube');
  assert.equal(muted.get('youtube'), true);
  assert.equal(accepted, false);
});

test('switching to the next local file does not let a waiting cast in', () => {
  const { playback, focus } = setup();
  playback.isLocal = true;
  let accepted = false;
  focus.request('youtube', { onAccept: () => { accepted = true; } });
  playback.emit('ended', { owner: 'local' }, { replacedBy: 'local' });
  assert.equal(accepted, false);
  playback.emit('ended', { owner: 'local' }, { replacedBy: null });
  assert.equal(accepted, true);
});

test('ignored casts stay muted until local playback really ends', () => {
  const { muted, playback, focus } = setup();
  playback.isLocal = true;
  focus.request('spotify');
  focus.choose('ignore');
  assert.equal(muted.get('spotify'), true);
  playback.emit('ended', { owner: 'local' }, { replacedBy: 'local' });
  assert.equal(muted.get('spotify'), true);
  playback.emit('ended', { owner: 'local' }, {});
  assert.equal(muted.get('spotify'), false);
});
