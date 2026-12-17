// The secret menu (Settings → press ← seven times): achievements and a
// "show me again" list of intros and effects.
import { ACHIEVEMENTS } from './secrets.js';
import { INTRO_NAMES } from './intro.js';

const $ = (id) => document.getElementById(id);

export class SecretsScreen {
  constructor(ctx) {
    this.ctx = ctx;
    this.idx = 0;
    this.items = [
      ...Object.entries(INTRO_NAMES).map(([id, label]) => ({ id, label: `Intro: ${label}`, run: () => ctx.playIntro(id) })),
      { id: 'disco', label: 'Disco', run: () => ctx.secrets.startDisco() },
      { id: 'fireworks', label: 'Fajerwerki', run: () => { ctx.go('home'); ctx.secrets.startFireworks(20000); } },
      { id: 'star', label: 'Spadająca gwiazda', run: () => { ctx.go('home'); ctx.secrets.maybeShootingStar(true); } },
      { id: 'confetti', label: 'Konfetti', run: () => ctx.secrets.confetti() },
    ];
    $('secrets-list').addEventListener('click', (e) => {
      const row = e.target.closest('.row');
      if (!row) return;
      this.idx = Number(row.dataset.i);
      this.highlight();
      this.items[this.idx].run();
    });
  }

  show() {
    this.ctx.secrets.unlock('hacker');
    this.ctx.setHints([['↑ ↓', 'wybierz'], ['OK', 'pokaż'], ['Wstecz', 'ustawienia']]);
    this.render();
  }

  render() {
    const sec = this.ctx.secrets;
    const ic = this.ctx.icon;
    const got = ACHIEVEMENTS.filter(([id]) => sec.has(id)).length;
    $('secrets-count').textContent = `${got}/${ACHIEVEMENTS.length} osiągnięć`;
    $('secrets-ach').innerHTML = ACHIEVEMENTS.map(([id, name, desc]) => {
      const ok = sec.has(id);
      return `<div class="ach${ok ? ' got' : ''}"><span class="ach-ic">${ok ? ic.trophy(26) : ic.lock(22)}</span>
        <span><b>${ok ? name : '???'}</b><small>${ok ? desc : 'Jeszcze nie odkryte'}</small></span></div>`;
    }).join('');
    $('secrets-list').innerHTML = this.items.map((it, i) => `
      <div class="row${i === this.idx ? ' is-focused' : ''}" data-i="${i}" style="--i:${i}">
        <span class="row-icon">${ic.sparkle(26)}</span><span class="row-name">${it.label}</span></div>`).join('');
    this.highlight();
  }

  highlight() {
    $('secrets-list').querySelectorAll('.row').forEach((r) => r.classList.toggle('is-focused', Number(r.dataset.i) === this.idx));
    $('secrets-list').querySelector('.is-focused')?.scrollIntoView({ block: 'nearest' });
  }

  onKey(key) {
    if (key === 'up' || key === 'down') {
      this.idx = (this.idx + (key === 'up' ? -1 : 1) + this.items.length) % this.items.length;
      this.highlight();
    } else if (key === 'ok') {
      this.items[this.idx].run();
    } else if (key === 'back' || key === 'menu') {
      this.ctx.go('settings');
    } else {
      return key === 'left' || key === 'right';
    }
    return true;
  }
}
