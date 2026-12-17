import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const DEFAULTS = {
  deviceName: 'Liżma OS',
  mediaDirs: [{ id: 'sd', label: 'Karta SD', path: path.join(os.homedir(), 'Media') }],
  usbRoot: '/media/lizmaos',
  ui: {
    accent: '#ffb86b',
    season: 'auto',
    sunrise: 10,
    sunset: 18,
    blur: false,
    intro: 'random',
    introSound: true,
  },
  youtube: { enabled: true, port: 8099 },
  audio: { sink: 'hdmi' },
  cec: { enabled: true, osdName: 'Lizma OS', device: 'auto' },
  logLevel: 'info',
};

function merge(base, extra) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return extra ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(extra ?? {})) {
    out[k] = typeof v === 'object' && v !== null && !Array.isArray(v) ? merge(base[k] ?? {}, v) : v;
  }
  return out;
}

/**
 * Reads /etc/lizmaos/config.json (or $LIZMAOS_CONFIG) over the defaults.
 * Port and bind address come from the environment so that shell scripts
 * (kiosk session, hooks) can share them without parsing JSON.
 */
export function loadConfig() {
  const file = process.env.LIZMAOS_CONFIG || '/etc/lizmaos/config.json';
  let user = {};
  try {
    user = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`[warn] [config] cannot read ${file}: ${err.message}`);
  }
  const cfg = merge(DEFAULTS, user);
  if (process.env.LIZMAOS_NAME) cfg.deviceName = process.env.LIZMAOS_NAME;
  cfg.port = Number(process.env.LIZMAOS_PORT || 8080);
  cfg.host = process.env.LIZMAOS_HOST || '127.0.0.1';
  cfg.dataDir = process.env.LIZMAOS_DATA_DIR || path.join(os.homedir(), '.local/share/lizmaos');
  cfg.runtimeDir = path.join(process.env.XDG_RUNTIME_DIR || os.tmpdir(), 'lizmaos');
  cfg.mpvConfigDir = path.join(ROOT_DIR, 'config/mpv');
  cfg.uiDir = path.join(ROOT_DIR, 'ui');
  cfg.version = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'backend/package.json'), 'utf8')).version;
  return cfg;
}
