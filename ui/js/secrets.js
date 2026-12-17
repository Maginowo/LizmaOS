// Hidden things. Spoilers below – the README only lists them under a fold.
//  - achievements (saved in the browser profile on the Pi)
//  - a secret remote code (↑ ↑ ↓ ↓ ← → ← → OK) → disco
//  - flip the useless switch long enough and a UFO takes it away
//  - shooting stars at night; OK on the sky while one flies = a wish
//  - holidays: Christmas tree, New Year countdown + fireworks, Halloween,
//    Liżma OS's birthday (17 December)
//  - in Settings, press ← seven times for the secret menu
import { Sfx, note } from './sfx.js';

const $ = (id) => document.getElementById(id);
const KEY = 'lizma.achievements';
const CODE = ['up', 'up', 'down', 'down', 'left', 'right', 'left', 'right', 'ok'];
const BIRTH_YEAR = 2026;

export const ACHIEVEMENTS = [
  ['moon', 'Księżycobójca', 'Wysadź księżyc'],
  ['dyson', 'Inżynier Dysona', 'Zbuduj sferę Dysona wokół słońca'],
  ['switch', 'Uparciuch', 'Klikaj przełącznik bez funkcji, aż ktoś go zabierze'],
  ['disco', 'Król parkietu', 'Wpisz pilotem tajny kod'],
  ['wish', 'Życzenie', 'Złap spadającą gwiazdę'],
  ['owl', 'Nocny marek', 'Używaj Liżma OS między 2:00 a 4:00'],
  ['cinema', 'Kinoman', 'Obejrzyj wszystkie intra'],
  ['holiday', 'Od święta', 'Włącz Liżma OS w święto'],
  ['hacker', 'Haker', 'Znajdź tajne menu'],
];

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* ignore */ }
}

const plYears = (n) => (n === 1 ? 'rok' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'lata' : 'lat');

export class Secrets {
  constructor(ctx) {
    this.ctx = ctx;
    this.got = load(KEY, {});
    this.buffer = [];
    this.disco = null;
    this.star = null;
    this.holiday = null;
    this.fireworks = null;
    this.ufoBusy = false;
    this.celebrated = {};
    this.starTimer = setInterval(() => this.maybeShootingStar(), 7000);
  }

  // ---- achievements ------------------------------------------------------------
  has(id) {
    return !!this.got[id];
  }

  unlock(id) {
    if (this.got[id]) return;
    const a = ACHIEVEMENTS.find(([k]) => k === id);
    if (!a) return;
    this.got[id] = Date.now();
    save(KEY, this.got);
    const el = $('achievement');
    el.innerHTML = `<div class="ach-icon">${this.ctx.icon.trophy(34)}</div><div><div class="ach-label">Osiągnięcie odblokowane · ${Object.keys(this.got).length}/${ACHIEVEMENTS.length}</div><div class="ach-name">${a[1]}</div></div>`;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this.achTimer);
    this.achTimer = setTimeout(() => { el.hidden = true; }, 4800);
    const sfx = this.sfx();
    if (sfx) {
      [['E5', 0], ['G5', 0.1], ['C6', 0.2], ['E6', 0.32]].forEach(([n, at]) => sfx.tone(note(n), { at, dur: 0.3, type: 'triangle', gain: 0.18 }));
      sfx.close(1.5);
    }
  }

  /** Sound only when nothing else is playing (never over a film or a cast). */
  sfx() {
    const s = this.ctx.state;
    if (!s || s.ui.introSound === false) return null;
    const c = s.cast;
    if (s.playback || c.spotify.playing || c.airplay.playing || c.bluetooth.playing || c.youtube.playing) return null;
    return new Sfx({ volume: 0.18 });
  }

  /** Every remote key passes here first. Returns true if it was used up. */
  onKey(key, current) {
    const h = this.ctx.clock().getHours();
    if (h >= 2 && h < 4) this.unlock('owl');
    if (this.disco && key === 'back') {
      this.stopDisco();
      return true;
    }
    this.buffer = [...this.buffer, key].slice(-CODE.length);
    if (current === 'home' && this.buffer.join() === CODE.join()) {
      this.buffer = [];
      this.startDisco();
      return true;
    }
    return false;
  }

  // ---- disco --------------------------------------------------------------------
  startDisco() {
    if (this.disco) return;
    this.unlock('disco');
    document.body.classList.add('disco');
    const el = document.createElement('div');
    el.id = 'disco';
    el.innerHTML = `<div class="disco-string"></div><div class="disco-ball"></div>${[0, 1, 2, 3, 4, 5].map((i) => `<div class="disco-light" style="--i:${i}"></div>`).join('')}`;
    $('stage').appendChild(el);
    const sfx = this.sfx();
    if (sfx) {
      const beat = 0.5;
      const bass = ['A2', 'A2', 'C3', 'C3', 'D3', 'D3', 'E3', 'G3'];
      for (let b = 0; b < 36; b++) {
        const at = 0.3 + b * beat;
        sfx.kick(at, 0.5);
        sfx.hiss({ at: at + beat / 2, dur: 0.06, gain: 0.12, type: 'highpass', freq: 7000 });
        sfx.tone(note(bass[b % 8]), { at: at + beat / 2, dur: 0.22, type: 'sawtooth', gain: 0.08, filter: ['lowpass', 900] });
        if (b % 4 === 2) sfx.hiss({ at, dur: 0.12, gain: 0.1, freq: 1800, q: 0.8 });
      }
    }
    this.disco = { el, sfx, timer: setTimeout(() => this.stopDisco(), 18500) };
  }

  stopDisco() {
    if (!this.disco) return;
    const { el, sfx, timer } = this.disco;
    clearTimeout(timer);
    sfx?.fadeOut(0.6);
    sfx?.close(1);
    el.classList.add('out');
    document.body.classList.remove('disco');
    setTimeout(() => el.remove(), 800);
    this.disco = null;
  }

  // ---- shooting stars ----------------------------------------------------------
  maybeShootingStar(force = false) {
    const scene = this.ctx.scene;
    if (!scene || this.star || document.getElementById('intro')) return;
    if (!force && (scene.L > 0.25 || this.ctx.current !== 'home' || Math.random() > 0.22)) return;
    const el = document.createElement('div');
    el.className = 'shooting-star';
    const x = 300 + Math.random() * 1200;
    const y = 40 + Math.random() * 260;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty('--a', `${(18 + Math.random() * 20).toFixed(0)}deg`);
    el.addEventListener('click', () => this.wish());
    scene.root.querySelector('.stars').after(el);
    this.star = el;
    setTimeout(() => {
      el.remove();
      if (this.star === el) this.star = null;
    }, 2600);
  }

  /** OK on the sky (or a click on the star) while a star is falling. */
  wish() {
    if (!this.star) return false;
    this.star.classList.add('caught');
    this.star = null;
    this.ctx.notice('✨ Życzenie przyjęte. Nie mów nikomu.');
    this.unlock('wish');
    const sfx = this.sfx();
    if (sfx) {
      ['C6', 'G6', 'E7'].forEach((n, i) => sfx.bell(note(n), { at: i * 0.12, dur: 1.4, gain: 0.12 }));
      sfx.close(2);
    }
    return true;
  }

  // ---- the UFO that takes the useless switch ------------------------------------
  abductSwitch() {
    if (this.ufoBusy) return;
    this.ufoBusy = true;
    this.unlock('switch');
    const panel = $('useless');
    const ufo = document.createElement('div');
    ufo.id = 'ufo';
    ufo.innerHTML = '<div class="ufo-beam"></div><div class="ufo-dome"></div><div class="ufo-body"><i></i><i></i><i></i><i></i><i></i></div>';
    $('stage').appendChild(ufo);
    const sfx = this.sfx();
    if (sfx) {
      sfx.tone(600, { at: 0, dur: 2, type: 'sine', gain: 0.08, vibrato: [7, 120], attack: 0.4 });
      sfx.tone(300, { at: 2, dur: 2.6, type: 'sine', gain: 0.1, to: 1800, vibrato: [11, 60] });
      sfx.tone(600, { at: 4.4, dur: 1.6, type: 'sine', gain: 0.08, vibrato: [7, 120], release: 1 });
      sfx.close(7);
    }
    ufo.classList.add('arrive');
    setTimeout(() => ufo.classList.add('beam'), 1900);
    setTimeout(() => panel.classList.add('abducted'), 2100);
    setTimeout(() => ufo.classList.add('leave'), 4400);
    setTimeout(() => {
      ufo.remove();
      $('useless-quip').textContent = '';
    }, 6400);
    // …and brings it back a bit later.
    setTimeout(() => {
      ufo.className = '';
      $('stage').appendChild(ufo);
      ufo.classList.add('arrive', 'beam');
      panel.classList.remove('abducted');
      panel.classList.add('returned');
      const label = document.querySelector('#useless label');
      label.textContent = 'Przełącznik (nadal) bez funkcji';
      label.classList.add('long');
      $('useless-quip').textContent = 'Wrócił. Podobno widział rzeczy.';
      setTimeout(() => ufo.classList.add('leave'), 2200);
      setTimeout(() => {
        ufo.remove();
        panel.classList.remove('returned');
        this.ufoBusy = false;
      }, 4300);
    }, 16000);
  }

  // ---- holidays -----------------------------------------------------------------
  /** Which holiday it is (or null), from the TV's clock. */
  holidayFor(now) {
    const m = now.getMonth() + 1, d = now.getDate(), h = now.getHours();
    if (m === 12 && d === 31 && h >= 20) return 'newyear-eve';
    if (m === 1 && d === 1) return 'newyear';
    if (m === 12 && d >= 24 && d <= 26) return 'christmas';
    if (m === 12 && d === 17) return 'birthday';
    if (m === 10 && d === 31) return 'halloween';
    return null;
  }

  greeting(now) {
    switch (this.holiday) {
      case 'christmas': return 'Wesołych Świąt, kółko 🎄';
      case 'newyear': return 'Szczęśliwego Nowego Roku, kółko! 🎆';
      case 'newyear-eve': return 'Sylwester! Odliczamy 🥂';
      case 'halloween': return 'Straszny dzień, kółko 🎃';
      case 'birthday': {
        const n = now.getFullYear() - BIRTH_YEAR;
        return n <= 0 ? 'Dziś urodził się Liżma OS 🎂' : `Liżma OS kończy dziś ${n} ${plYears(n)} 🎂`;
      }
      default: return null;
    }
  }

  /** Called every second by the UI. */
  tick(now) {
    const hol = this.holidayFor(now);
    if (hol !== this.holiday) {
      this.holiday = hol;
      this.decorate(hol);
      if (hol) this.unlock('holiday');
    }
    // New Year countdown under the clock, fireworks at midnight.
    const cd = $('countdown');
    if (hol === 'newyear-eve' && now.getHours() >= 23) {
      const left = Math.max(0, Math.ceil((new Date(now.getFullYear() + 1, 0, 1) - now) / 1000));
      cd.hidden = false;
      cd.textContent = left > 60 ? `Do Nowego Roku: ${Math.floor(left / 60)} min` : `${left}`;
      cd.classList.toggle('final', left <= 60);
    } else {
      cd.hidden = true;
    }
    if (hol === 'newyear' && now.getHours() === 0 && now.getMinutes() < 15 && !this.celebrated.ny) {
      this.celebrated.ny = true;
      this.startFireworks(15 * 60 * 1000 - (now.getMinutes() * 60 + now.getSeconds()) * 1000);
    }
    if (hol === 'birthday' && !this.celebrated.bday) {
      this.celebrated.bday = true;
      setTimeout(() => this.confetti(), 1200);
    }
  }

  decorate(hol) {
    const root = this.ctx.scene?.root;
    if (!root) return;
    root.querySelector('.holiday')?.remove();
    document.body.dataset.holiday = hol ?? '';
    if (hol === 'christmas' || hol === 'newyear-eve') {
      const lights = Array.from({ length: 22 }, (_, i) => {
        const row = Math.floor(Math.sqrt(i * 2));
        const y = 30 + row * 40 + (i % 3) * 6;
        const x = 150 + (((i * 37) % 100) / 100 - 0.5) * (40 + row * 36);
        return `<i style="left:${x.toFixed(0)}px;top:${y}px;--c:${['#ff4d6d', '#ffd23f', '#5ab8ff', '#5ee0a0'][i % 4]};animation-delay:-${(i * 0.37).toFixed(2)}s"></i>`;
      }).join('');
      root.insertAdjacentHTML('beforeend', `<div class="holiday tree"><div class="tree-star"></div><div class="tree-body"></div><div class="tree-trunk"></div>${lights}</div>`);
    } else if (hol === 'halloween') {
      root.insertAdjacentHTML('beforeend', `<div class="holiday pumpkins">${[0, 1, 2].map((i) => `<div class="pumpkin" style="left:${1180 + i * 150}px;scale:${1 - i * 0.18}"><i></i><i></i><b></b></div>`).join('')}</div>`);
    }
  }

  confetti() {
    const box = document.createElement('div');
    box.className = 'confetti';
    const cols = ['#ffb86b', '#ff5fa2', '#5ab8ff', '#5ee0a0', '#ffd23f', '#b28dff'];
    box.innerHTML = Array.from({ length: 90 }, (_, i) => `<i style="left:${(Math.random() * 1920).toFixed(0)}px;background:${cols[i % cols.length]};animation-delay:${(Math.random() * 1.5).toFixed(2)}s;animation-duration:${(3 + Math.random() * 2.5).toFixed(2)}s;--r:${Math.round(Math.random() * 900)}deg;--x:${Math.round((Math.random() - 0.5) * 300)}px"></i>`).join('');
    $('stage').appendChild(box);
    setTimeout(() => box.remove(), 7000);
  }

  startFireworks(ms = 60000) {
    if (this.fireworks) return;
    const c = document.createElement('canvas');
    c.className = 'fireworks';
    c.width = 960;
    c.height = 540;
    this.ctx.scene.root.querySelector('.stars').after(c);
    const g = c.getContext('2d');
    const sparks = [];
    let lastLaunch = 0;
    const end = performance.now() + ms;
    const cols = ['#ffb86b', '#ff5fa2', '#5ab8ff', '#5ee0a0', '#ffd23f', '#ffffff'];
    const loop = (now) => {
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(0, 0, 960, 540);
      g.globalCompositeOperation = 'lighter';
      if (now < end && now - lastLaunch > 450 + Math.random() * 500) {
        lastLaunch = now;
        const x = 120 + Math.random() * 720, y = 60 + Math.random() * 180;
        const col = cols[Math.floor(Math.random() * cols.length)];
        for (let i = 0; i < 70; i++) {
          const a = (i / 70) * Math.PI * 2, v = 1.2 + Math.random() * 2.4;
          sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col });
        }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.035;
        s.vx *= 0.985;
        s.life -= 0.012;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        g.globalAlpha = s.life;
        g.fillStyle = s.col;
        g.fillRect(s.x, s.y, 2, 2);
      }
      g.globalAlpha = 1;
      if (now < end || sparks.length) this.fireworks = requestAnimationFrame(loop);
      else {
        c.remove();
        this.fireworks = null;
      }
    };
    this.fireworks = requestAnimationFrame(loop);
  }
}
