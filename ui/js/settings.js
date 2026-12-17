// Settings: network info and a few system actions.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class SettingsScreen {
  constructor(ctx) {
    this.ctx = ctx;
    this.idx = 0;
    this.confirm = null;
    this.actions = [
      { id: 'intro', label: 'Pokaż intro', icon: 'sparkle' },
      { id: 'reload', label: 'Odśwież interfejs', icon: 'refresh' },
      { id: 'restart-cast', label: 'Restart usług cast', icon: 'cast' },
      { id: 'reboot', label: 'Uruchom ponownie Pi', icon: 'refresh', confirm: true },
      { id: 'poweroff', label: 'Wyłącz Pi', icon: 'power', confirm: true, danger: true },
    ];
  }

  show() {
    this.visible = true;
    this.confirm = null;
    this.ctx.setHints([['↑ ↓', 'wybierz'], ['OK', 'wykonaj'], ['Wstecz', 'ekran główny']]);
    this.render();
  }

  hide() {
    this.visible = false;
  }

  onState() {
    if (this.visible) this.renderInfo();
  }

  renderInfo() {
    const s = this.ctx.state;
    const n = s.network;
    const rows = [
      ['Sieć', n.online ? n.name : 'brak'],
      ['Adres IP', n.ip ?? '–'],
      ['Zapisane hotspoty', n.saved.length ? n.saved.join(', ') : 'brak'],
      ['Nazwa urządzenia', s.deviceName],
      ['Bluetooth', s.cast.bluetooth.available ? 'włączony' : 'niedostępny'],
      ['Wersja', `Liżma OS ${s.version}`],
    ];
    $('settings-info').innerHTML = rows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')
      + '<div><span>Nowy hotspot</span><b>sudo lizmaos-wifi add "nazwa" "hasło"</b></div>';
  }

  render() {
    this.renderInfo();
    const ic = this.ctx.icon;
    $('settings-actions').innerHTML = this.actions.map((a, i) => `
      <button class="row${a.danger ? ' danger' : ''}${i === this.idx ? ' is-focused' : ''}" data-i="${i}">
        <span class="row-icon">${ic[a.icon](28)}</span>
        <span class="row-name">${this.confirm === a.id ? 'Na pewno? Naciśnij OK jeszcze raz' : esc(a.label)}</span>
      </button>`).join('');
    $('settings-actions').querySelectorAll('.row').forEach((row) => {
      row.addEventListener('click', () => {
        this.idx = Number(row.dataset.i);
        this.run();
      });
    });
  }

  run() {
    const a = this.actions[this.idx];
    if (a.confirm && this.confirm !== a.id) {
      this.confirm = a.id;
      this.render();
      return;
    }
    this.confirm = null;
    if (a.id === 'reload') location.reload();
    else if (a.id === 'intro') this.ctx.playIntro();
    else this.ctx.send({ type: 'system', action: a.id });
    this.render();
  }

  onKey(key) {
    // Seven times ← opens the secret menu (and the TV counts down from four).
    if (key === 'left') {
      this.lefts = (this.lefts ?? 0) + 1;
      const left = 7 - this.lefts;
      if (left <= 0) {
        this.lefts = 0;
        this.ctx.go('secrets');
      } else if (left <= 3) {
        this.ctx.notice(left === 1 ? 'Jeszcze raz…' : `Jeszcze ${left} razy…`);
      }
      return true;
    }
    this.lefts = 0;
    if (key === 'up' || key === 'down') {
      this.idx = Math.max(0, Math.min(this.actions.length - 1, this.idx + (key === 'up' ? -1 : 1)));
      this.confirm = null;
      this.render();
    } else if (key === 'ok') this.run();
    else if (key === 'back' || key === 'menu') this.ctx.go('home');
    else return key === 'right';
    return true;
  }
}
