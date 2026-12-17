import fs from 'node:fs';
import path from 'node:path';

const EXT = {
  video: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'm4v', 'ts', 'm2ts', 'mpg', 'mpeg', 'wmv', 'flv', '3gp', 'ogv'],
  audio: ['mp3', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'wav', 'wma', 'aiff', 'aif', 'alac', 'mka'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'avif'],
};
const TYPE_BY_EXT = Object.fromEntries(Object.entries(EXT).flatMap(([t, list]) => list.map((e) => [e, t])));

export const IMAGE_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif',
};

export function fileType(name) {
  return TYPE_BY_EXT[path.extname(name).slice(1).toLowerCase()] ?? null;
}

const collator = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' });

/** Decodes the \xNN escapes used in /proc/mounts and /dev/disk/by-label. */
function unescapeOctal(s) {
  return s.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))
    .replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

/** Labels of filesystems, keyed by device node (e.g. /dev/sda1 → "PENDRIVE"). */
function labelsByDevice() {
  const out = {};
  try {
    for (const entry of fs.readdirSync('/dev/disk/by-label')) {
      const dev = fs.realpathSync(path.join('/dev/disk/by-label', entry));
      out[dev] = Buffer.from(unescapeOctal(entry), 'latin1').toString('utf8');
    }
  } catch {
    /* no labels */
  }
  return out;
}

/**
 * Media sources: the folder(s) on the SD card plus every USB drive mounted
 * (read-only, by the udev rule) under cfg.usbRoot.
 */
export class Media {
  constructor({ cfg }) {
    this.cfg = cfg;
  }

  roots() {
    const roots = this.cfg.mediaDirs.map((d) => ({ id: d.id, label: d.label, path: d.path, kind: 'sd' }));
    let mounts = '';
    try {
      mounts = fs.readFileSync('/proc/mounts', 'utf8');
    } catch {
      return roots;
    }
    const labels = labelsByDevice();
    const usbRoot = this.cfg.usbRoot.replace(/\/$/, '');
    const seen = new Set();
    for (const line of mounts.split('\n')) {
      const [dev, mnt] = line.split(' ');
      if (!mnt) continue;
      const mountPoint = unescapeOctal(mnt);
      if (!mountPoint.startsWith(usbRoot + '/') || seen.has(mountPoint)) continue;
      seen.add(mountPoint);
      const kname = path.basename(mountPoint);
      const devNode = dev.startsWith('/dev/') ? dev : `/dev/${kname}`;
      roots.push({ id: `usb-${kname}`, label: labels[devNode] || `Pendrive (${kname})`, path: mountPoint, kind: 'usb' });
    }
    return roots;
  }

  /** Resolves root id + relative path to an absolute path inside that root (or throws). */
  resolve(rootId, rel = '') {
    const root = this.roots().find((r) => r.id === rootId);
    if (!root) throw Object.assign(new Error('Nie ma takiego źródła'), { status: 404 });
    const base = path.resolve(root.path);
    const target = path.resolve(base, '.' + path.sep + rel);
    let real;
    try {
      real = fs.realpathSync(target);
    } catch {
      throw Object.assign(new Error('Nie znaleziono'), { status: 404 });
    }
    const realBase = fs.realpathSync(base);
    if (real !== realBase && !real.startsWith(realBase + path.sep)) {
      throw Object.assign(new Error('Poza dozwolonym katalogiem'), { status: 403 });
    }
    return { root, abs: real };
  }

  list(rootId, rel = '') {
    const { root, abs } = this.resolve(rootId, rel);
    const entries = [];
    for (const d of fs.readdirSync(abs, { withFileTypes: true })) {
      if (d.name.startsWith('.') || d.name === 'System Volume Information' || d.name === '$RECYCLE.BIN') continue;
      let isDir = d.isDirectory();
      let size = 0;
      if (d.isSymbolicLink() || d.isFile()) {
        try {
          const st = fs.statSync(path.join(abs, d.name));
          isDir = st.isDirectory();
          size = st.size;
        } catch {
          continue;
        }
      }
      const type = isDir ? 'dir' : fileType(d.name);
      if (!type) continue;
      entries.push({ name: d.name, type, size });
    }
    entries.sort((a, b) => (a.type === 'dir') !== (b.type === 'dir') ? (a.type === 'dir' ? -1 : 1) : collator.compare(a.name, b.name));
    return { root: { id: root.id, label: root.label }, path: rel.replace(/^\/+|\/+$/g, ''), entries };
  }

  /** Files of the same type in the folder of `rel`, plus the index of `rel` in that list. */
  playlist(rootId, rel) {
    const { abs } = this.resolve(rootId, rel);
    const type = fileType(abs);
    if (!type) throw Object.assign(new Error('Nieobsługiwany plik'), { status: 400 });
    const dir = path.dirname(abs);
    const files = fs.readdirSync(dir)
      .filter((n) => !n.startsWith('.') && fileType(n) === type)
      .sort(collator.compare)
      .map((n) => path.join(dir, n));
    return { type, files, index: Math.max(0, files.indexOf(abs)) };
  }
}
