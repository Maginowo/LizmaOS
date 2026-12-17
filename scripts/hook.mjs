#!/usr/bin/env node
// Forwards librespot (--onevent) and shairport-sync (session hooks) events to
// the Liżma OS backend. Usage: hook.mjs spotify | hook.mjs airplay start|stop
const [, , source, event] = process.argv;
const port = process.env.LIZMAOS_PORT || 8080;
const SPOTIFY_KEYS = ['PLAYER_EVENT', 'TRACK_ID', 'URI', 'NAME', 'ARTISTS', 'ALBUM', 'COVERS', 'DURATION_MS', 'POSITION_MS', 'SINK_STATUS', 'USER_NAME', 'ITEM_TYPE'];

let path;
let body = '';
if (source === 'spotify') {
  path = '/api/hook/spotify';
  body = JSON.stringify(Object.fromEntries(SPOTIFY_KEYS.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]])));
} else if (source === 'airplay') {
  path = `/api/hook/airplay?event=${encodeURIComponent(event || '')}`;
} else {
  process.exit(0);
}
try {
  await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(3000),
  });
} catch {
  // Backend not running – nothing to do.
}
