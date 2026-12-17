// Local files: SD card folder + USB drives. Videos/music go to mpv (backend),
// pictures open in the built-in viewer.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fmtSize(bytes) {
  if (!bytes) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('pl-PL', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

const stripExt = (name) => name.replace(/\.[^.]+$/, '');

export class FilesScreen {
  constructor(ctx) {
    this.ctx = ctx;
    this.loc = null; // null = list of sources; else { root, label, path }
    this.items = [];
    this.idx = 0;
    this.playerBtn = 0;
    this.viewer = null;
    this.memory = new Map(); // remembered focus per folder
    const list = $('files-list');
    list.addEventListener('mouseover', (e) => {
      const row = e.target.closest('.row');
      if (!row) return;
      const i = Number(row.dataset.i);
      if (i === this.idx || this.items[i]?.type === 'empty') return;
      this.idx = i;
      this.highlight();
    });
    list.addEventListener('click', (e) => {
      const row = e.target.closest('.row');
      if (!row) return;
      const b = e.target.closest('[data-btn]');
      this.idx = Number(row.dataset.i);
      if (b) this.playerBtn = Number(b.dataset.btn);
      this.activate();
    });
  }

  key() {
    return this.loc ? `${this.loc.root}:${this.loc.path}` : '';
  }

  show() {
    this.hints();
    this.load();
  }

  hide() {
    this.closeViewer();
  }

  hints() {
    const i = this.ctx.icon;
    this.ctx.setHints([['↑ ↓', 'wybierz'], ['OK', 'otwórz / odtwórz'], ['Wstecz', this.loc ? 'w górę' : 'ekran główny'], [i.play(14) + i.pause(14), 'pauza']]);
  }

  async load() {
    const list = $('files-list');
    this.loading = true;
    try {
      if (!this.loc) {
        const roots = await (await fetch('/api/roots')).json();
        this.entries = roots.map((r) => ({ type: 'root', name: r.label, root: r.id, kind: r.kind }));
        if (!roots.some((r) => r.kind === 'usb')) this.entries.push({ type: 'empty', name: 'Włóż pendrive’a – pojawi się tutaj' });
        $('files-crumbs').textContent = '';
      } else {
        const res = await fetch(`/api/list?root=${encodeURIComponent(this.loc.root)}&path=${encodeURIComponent(this.loc.path)}`);
        if (!res.ok) throw new Error((await res.json()).error);
        const data = await res.json();
        this.entries = data.entries.map((e) => ({ ...e, root: this.loc.root, dir: this.loc.path }));
        if (!this.entries.length) this.entries.push({ type: 'empty', name: 'Pusto tutaj' });
        $('files-crumbs').textContent = [this.loc.label, ...this.loc.path.split('/').filter(Boolean)].join('  ›  ');
      }
    } catch (err) {
      this.entries = [{ type: 'empty', name: `Nie mogę otworzyć: ${err.message}` }];
      if (this.loc) {
        // The drive was probably pulled out – back to the list of sources.
        this.loc = null;
        setTimeout(() => this.load(), 1500);
      }
    }
    this.loading = false;
    this.idx = 0;
    this.build();
    const remembered = this.memory.get(this.key());
    const at = remembered ? this.items.findIndex((it) => it.name === remembered) : -1;
    if (at >= 0) this.idx = at;
    list.scrollTop = 0;
    this.render();
  }

  /** Rows = optional "now playing" row + folder entries. */
  build() {
    const p = this.ctx.state?.playback;
    this.items = [];
    if (p && p.owner === 'local' && p.kind === 'audio') this.items.push({ type: 'player' });
    this.items.push(...this.entries);
    this.idx = Math.max(0, Math.min(this.idx, this.items.length - 1));
    if (this.items[this.idx]?.type === 'empty') {
      const firstReal = this.items.findIndex((it) => it.type !== 'empty');
      this.idx = firstReal >= 0 ? firstReal : 0;
    }
  }

  rowHtml(it, i) {
    const ic = this.ctx.icon;
    const focused = i === this.idx ? ' is-focused' : '';
    if (it.type === 'player') {
      const p = this.ctx.state.playback;
      const btn = (n, html) => `<span class="btn${i === this.idx && this.playerBtn === n ? ' is-focused' : ''}" data-btn="${n}">${html}</span>`;
      return `<div class="row player${focused}" data-i="${i}">
        <span class="row-icon">${p.paused ? ic.pause(30) : ic.music(30)}</span>
        <span class="row-name">Teraz gra: ${esc(p.title ?? '')}${p.artist ? ' – ' + esc(p.artist) : ''}</span>
        <span class="row-actions">${btn(0, p.paused ? 'Wznów' : 'Pauza')}${btn(1, 'Dalej')}${btn(2, 'Stop')}</span>
      </div>`;
    }
    if (it.type === 'empty') return `<div class="row empty" data-i="${i}">${esc(it.name)}</div>`;
    const icons = { root: it.kind === 'usb' ? ic.usb(30) : ic.sd(30), dir: ic.folder(30), video: ic.film(30), audio: ic.music(30), image: ic.image(30) };
    const meta = it.type === 'root' ? (it.kind === 'usb' ? 'USB' : 'karta SD') : it.type === 'dir' ? '' : fmtSize(it.size);
    const name = it.type === 'dir' || it.type === 'root' ? it.name : stripExt(it.name);
    return `<div class="row${focused}" data-i="${i}" style="--i:${i}">
      <span class="row-icon t-${it.type}">${icons[it.type]}</span>
      <span class="row-name">${esc(name)}</span>
      <span class="row-meta">${meta}</span>
    </div>`;
  }

  render() {
    $('files-list').innerHTML = this.items.map((it, i) => this.rowHtml(it, i)).join('');
    this.highlight();
  }

  highlight() {
    const list = $('files-list');
    list.querySelectorAll('.row').forEach((row) => row.classList.toggle('is-focused', Number(row.dataset.i) === this.idx));
    list.querySelectorAll('[data-btn]').forEach((b) => {
      const inRow = Number(b.closest('.row').dataset.i) === this.idx;
      b.classList.toggle('is-focused', inRow && Number(b.dataset.btn) === this.playerBtn);
    });
    const el = list.querySelector(`.row[data-i="${this.idx}"]`);
    if (el) {
      const top = el.offsetTop - list.offsetTop;
      if (top < list.scrollTop) list.scrollTop = top - 8;
      else if (top + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + el.offsetHeight - list.clientHeight + 8;
    }
    const it = this.items[this.idx];
    if (this.loc && it?.name) this.memory.set(this.key(), it.name);
  }

  onState(s) {
    if ($('screen-files').hidden) return;
    const hasPlayer = this.items[0]?.type === 'player';
    const wantPlayer = !!(s.playback && s.playback.owner === 'local' && s.playback.kind === 'audio');
    if (hasPlayer !== wantPlayer) {
      const cur = this.items[this.idx];
      this.build();
      const found = this.items.indexOf(cur);
      this.idx = found >= 0 ? found : 0;
      this.render();
    } else if (wantPlayer) {
      // Refresh just the "now playing" row (position, pause state).
      const row = $('files-list').querySelector('.row.player');
      if (row) row.outerHTML = this.rowHtml(this.items[0], 0);
    }
  }

  move(d) {
    let i = this.idx;
    do {
      i += d;
    } while (i >= 0 && i < this.items.length && this.items[i].type === 'empty');
    if (i < 0 || i >= this.items.length) return;
    this.idx = i;
    this.highlight();
  }

  activate() {
    const it = this.items[this.idx];
    if (!it) return;
    if (it.type === 'player') {
      const action = ['toggle', 'next', 'stop'][this.playerBtn];
      this.ctx.send({ type: 'control', action });
      return;
    }
    if (it.type === 'root') {
      this.loc = { root: it.root, label: it.name, path: '' };
      this.hints();
      this.load();
    } else if (it.type === 'dir') {
      this.loc = { ...this.loc, path: [it.dir, it.name].filter(Boolean).join('/') };
      this.load();
    } else if (it.type === 'video' || it.type === 'audio') {
      this.ctx.send({ type: 'play', root: it.root, path: [it.dir, it.name].filter(Boolean).join('/') });
    } else if (it.type === 'image') {
      this.openViewer(it.name);
    }
  }

  up() {
    if (!this.loc) {
      this.ctx.go('home');
      return;
    }
    if (!this.loc.path) {
      this.loc = null;
      this.hints();
    } else {
      this.loc = { ...this.loc, path: this.loc.path.split('/').slice(0, -1).join('/') };
    }
    this.load();
  }

  // ---- picture viewer -------------------------------------------------------
  openViewer(name) {
    const images = this.entries.filter((e) => e.type === 'image').map((e) => e.name);
    this.viewer = { images, i: Math.max(0, images.indexOf(name)), root: this.loc.root, dir: this.loc.path };
    $('viewer').hidden = false;
    this.showImage();
  }

  showImage() {
    const v = this.viewer;
    const name = v.images[v.i];
    const path = [v.dir, name].filter(Boolean).join('/');
    $('viewer-img').src = `/api/file?root=${encodeURIComponent(v.root)}&path=${encodeURIComponent(path)}`;
    $('viewer-caption').textContent = `${stripExt(name)}  ·  ${v.i + 1}/${v.images.length}  ·  ← → poprzednie / następne  ·  Wstecz zamknij`;
  }

  closeViewer() {
    this.viewer = null;
    $('viewer').hidden = true;
    $('viewer-img').removeAttribute('src');
  }

  onKey(key) {
    if (this.viewer) {
      const v = this.viewer;
      if (key === 'left' || key === 'prev') v.i = (v.i - 1 + v.images.length) % v.images.length;
      else if (key === 'right' || key === 'next' || key === 'ok') v.i = (v.i + 1) % v.images.length;
      else if (key === 'back' || key === 'stop') {
        this.closeViewer();
        return true;
      } else return key !== 'menu';
      this.showImage();
      return true;
    }
    if (this.loading) return true;
    const it = this.items[this.idx];
    switch (key) {
      case 'up': this.move(-1); return true;
      case 'down': this.move(1); return true;
      case 'left':
      case 'right':
        if (it?.type === 'player') {
          this.playerBtn = Math.max(0, Math.min(2, this.playerBtn + (key === 'left' ? -1 : 1)));
          this.highlight();
        }
        return true;
      case 'ok': this.activate(); return true;
      case 'back': this.up(); return true;
      case 'menu': this.ctx.go('settings'); return true;
      default: return false;
    }
  }
}
