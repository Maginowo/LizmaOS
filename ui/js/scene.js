// Living background: sky through the day, sun & moon on an arc, real moon
// phase, seasonal landscape – plus the two easter eggs (Dyson sphere on the
// 7th sun click, moon explosion after 10 quick clicks).

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => {
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
function seeded(seed) {
  return () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
}

export const PHASE_NAMES = ['nów', 'przybywający sierp', 'pierwsza kwadra', 'przybywający garb', 'pełnia', 'ubywający garb', 'ostatnia kwadra', 'ubywający sierp'];
const HILLS = {
  zima: ['#dfe7f2', '#cdd8e8', '#b8c6db'],
  wiosna: ['#9fd385', '#7dbb6c', '#5e9e55'],
  lato: ['#79b860', '#5b9d4b', '#447f3b'],
  'jesień': ['#d8a45a', '#bd7c3f', '#965a2f'],
};
const NIGHT_HILLS = ['#141c36', '#101830', '#0c1324'];
const DYSON_MS = 40000; // dark for ~40 s, as agreed
const DYSON_IN = 4000;
const DYSON_OUT = 4000;

/** Moon phase 0..1 (0 = new, 0.5 = full) from a reference new moon. */
export function moonPhase(date = new Date()) {
  const syn = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14);
  const days = (date.getTime() - ref) / 86400000;
  return (((days % syn) + syn) % syn) / syn;
}

export function seasonFor(date) {
  const m = date.getMonth();
  return [0, 1, 11].includes(m) ? 'zima' : m < 5 ? 'wiosna' : m < 8 ? 'lato' : 'jesień';
}

const MOON_SVG = (id, size, lit, crater, shadow, glow) => `
  <svg width="${size}" height="${size}" viewBox="0 0 150 150" aria-hidden="true">
    <defs><clipPath id="${id}"><circle cx="75" cy="75" r="56"/></clipPath></defs>
    ${glow ? '<circle cx="75" cy="75" r="72" fill="#ffe9c4" opacity="0.10"/>' : ''}
    <circle cx="75" cy="75" r="56" fill="${lit}"/>
    <circle cx="58" cy="62" r="8" fill="${crater}"/>
    <circle cx="92" cy="96" r="11" fill="${crater}"/>
    <circle cx="96" cy="55" r="5" fill="${crater}"/>
    <g clip-path="url(#${id})"><circle class="moon-shadow" cx="75" cy="75" r="58" fill="${shadow}"/></g>
  </svg>`;

export class Scene {
  /**
   * @param root   #scene element
   * @param opts   { sunrise, sunset, season, clock: () => Date, onBoom }
   */
  constructor(root, opts) {
    this.root = root;
    this.opts = opts;
    this.R = clamp(Number(opts.sunrise ?? 10), 2, 12);
    this.S = clamp(Number(opts.sunset ?? 18), this.R + 4, 22);
    this.sunClicks = 0;
    this.dysonAt = null;
    this.moonExtra = 0;
    this.moonClicks = [];
    this.exploded = false;
    this.focused = null;
    this.season = null;
    this.L = 1;
    this.build();
  }

  build() {
    const rnd = seeded(7);
    this.root.innerHTML = `
      <div class="sky"></div>
      <div class="dyson-dark"></div>
      <div class="stars"></div>
      <button class="body-btn sun-btn" aria-label="Słońce">
        <div class="sun-rays"></div>
        <div class="sun-disc"></div>
        <div class="dyson">
          <div class="dyson-shell"></div>
          <div class="dyson-ring" style="left:0;top:0;width:236px;height:236px;border:2px solid #ffae5c"></div>
          <div class="dyson-ring" style="left:60px;top:0;width:116px;height:236px;border:1.5px solid rgba(255,174,92,.7)"></div>
          <div class="dyson-ring" style="left:0;top:70px;width:236px;height:96px;border:1.5px solid rgba(255,174,92,.7)"></div>
        </div>
      </button>
      <div class="clouds"></div>
      <button class="body-btn moon-btn night"><div class="moon-inner">${MOON_SVG('lzMoonN', 150, '#f6ead2', '#e6d6b8', '#0a0e1a', true)}</div></button>
      <button class="body-btn moon-btn day"><div class="moon-inner">${MOON_SVG('lzMoonD', 110, '#ffffff', '#e3e9f3', '#8fb6e8', false)}</div></button>
      <div class="boom"></div>
      <svg class="hills" width="1920" height="520" viewBox="0 0 1920 520" aria-hidden="true">
        <path d="M0 260 C 220 170 420 230 640 190 C 860 150 1040 250 1280 210 C 1500 175 1700 120 1920 170 L1920 520 L0 520 Z"/>
        <path d="M0 350 C 260 290 480 360 760 320 C 1020 285 1240 360 1500 330 C 1700 308 1820 280 1920 290 L1920 520 L0 520 Z"/>
        <path d="M0 440 C 300 400 560 450 900 425 C 1240 400 1560 455 1920 420 L1920 520 L0 520 Z"/>
      </svg>
      <div class="particles"></div>`;
    const $ = (s) => this.root.querySelector(s);
    this.el = {
      sky: $('.sky'), dark: $('.dyson-dark'), stars: $('.stars'), sun: $('.sun-btn'), sunDisc: $('.sun-disc'), rays: $('.sun-rays'),
      dyson: $('.dyson'), clouds: $('.clouds'), moonN: $('.moon-btn.night'), moonD: $('.moon-btn.day'),
      boom: $('.boom'), hills: [...this.root.querySelectorAll('.hills path')], particles: $('.particles'),
    };

    const stars = [];
    for (let i = 0; i < 70; i++) {
      const size = 1 + Math.round(rnd() * 2);
      stars.push(`<div class="star" style="left:${Math.round(rnd() * 1920)}px;top:${Math.round(rnd() * 640)}px;width:${size}px;height:${size}px;animation-delay:-${(rnd() * 4).toFixed(2)}s"></div>`);
    }
    this.el.stars.innerHTML = stars.join('');
    this.el.clouds.innerHTML = [[130, 0.9, 30, ''], [190, 0.65, 110, ''], [80, 0.5, 60, 'far'], [250, 0.42, 190, 'far']].map(([top, sc, delay, cls]) => `
      <div class="cloud ${cls}" style="top:${top}px;animation-delay:-${delay}s;scale:${sc}">
        <div style="left:0;top:30px;width:200px;height:56px;border-radius:999px"></div>
        <div style="left:40px;top:0;width:90px;height:90px;border-radius:50%"></div>
        <div style="left:100px;top:14px;width:70px;height:70px;border-radius:50%"></div>
      </div>`).join('');

    // Dyson sphere panels (appear one by one as it closes).
    const panels = [];
    let n = 0;
    [-55, -28, 0, 28, 55].forEach((lat) => {
      [-70, -42, -14, 14, 42, 70].forEach((lon) => {
        const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
        const cx = 120 + 104 * Math.cos(la) * Math.sin(lo), cy = 120 - 104 * Math.sin(la);
        const w = Math.max(8, 34 * Math.cos(lo)), h = Math.max(8, 30 * Math.cos(la));
        const thr = (((n * 7) % 30) / 30) * 0.85;
        panels.push(`<div class="dyson-panel" data-thr="${thr}" style="left:${(cx - w / 2).toFixed(1)}px;top:${(cy - h / 2).toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"></div>`);
        n++;
      });
    });
    this.el.dyson.insertAdjacentHTML('beforeend', panels.join(''));
    this.el.panels = [...this.el.dyson.querySelectorAll('.dyson-panel')];

    this.pBase = Array.from({ length: 26 }, () => ({ x: rnd(), y: rnd(), s: rnd(), d: rnd() }));

    this.el.sun.addEventListener('click', () => this.clickSun());
    this.el.moonN.addEventListener('click', () => this.clickMoon());
    this.el.moonD.addEventListener('click', () => this.clickMoon());
  }

  hour(now) {
    return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  }

  sky(h) {
    const { R, S } = this;
    const K = [
      [0, '#060914', '#101833', 0], [R - 1.4, '#070b1c', '#141c3d', 0], [R - 0.6, '#1d2458', '#7a4a7a', 0.15],
      [R, '#3d5aa8', '#f29a5c', 0.5], [R + 0.8, '#5a8fd8', '#f3d3a8', 0.85], [R + 1.5, '#5c9be3', '#b9def6', 1],
      [S - 1.5, '#5c9be3', '#b9def6', 1], [S - 0.8, '#5f8fd2', '#f2cf98', 0.85], [S, '#3a3f8a', '#f2774a', 0.5],
      [S + 0.6, '#22235a', '#8a3f63', 0.15], [S + 1.4, '#0a0f26', '#1a1f3d', 0], [24, '#060914', '#101833', 0],
    ];
    let i = 0;
    while (i < K.length - 2 && h > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]));
    return { top: mix(a[1], b[1], t), bottom: mix(a[2], b[2], t), light: a[3] + (b[3] - a[3]) * t };
  }

  /** Point on the sky arc for t in 0..1 (left horizon → right horizon). */
  arc(t, w) {
    const x = 160 + t * 1600, y = 760 - Math.sin(Math.PI * t) * 620;
    return { x: x - w / 2, y: y - w / 2 };
  }

  /** Called every second (and right after clicks). */
  update(now = this.opts.clock()) {
    const h = this.hour(now);
    const sk = this.sky(h);
    const ms = Date.now();

    // Dyson sphere darkness 0..1
    let dk = 0;
    if (this.dysonAt) {
      const e = ms - this.dysonAt;
      dk = clamp(e / DYSON_IN) * (1 - clamp((e - (DYSON_MS - DYSON_OUT)) / DYSON_OUT));
      if (e > DYSON_MS + 500) this.dysonAt = null;
    }
    const L = sk.light * (1 - dk * 0.93);
    const night = 1 - L;
    this.L = L;

    this.el.sky.style.background = `linear-gradient(180deg, ${sk.top} 0%, ${sk.bottom} 78%)`;
    this.el.dark.style.opacity = (dk * 0.93).toFixed(3);
    this.el.stars.style.opacity = clamp(night * 1.2 - 0.2).toFixed(2);
    this.el.clouds.style.opacity = (L * 0.8).toFixed(2);

    // Season & hills
    const pref = this.opts.season ?? 'auto';
    const season = pref === 'auto' || !HILLS[pref] ? seasonFor(now) : pref;
    if (season !== this.season) {
      this.season = season;
      this.buildParticles(season);
    }
    this.seasonLabel = season + (pref === 'auto' ? ' (auto)' : '');
    const hillT = Math.min(1, night * 1.05);
    this.el.hills.forEach((p, i) => { p.style.fill = mix(HILLS[season][i], NIGHT_HILLS[i], hillT); });
    if (season === 'lato') this.el.particles.style.opacity = (night * 0.9).toFixed(2);
    else this.el.particles.style.opacity = '1';

    // Sun
    const sunT = (h - this.R) / (this.S - this.R);
    const sunVisible = sunT > -0.08 && sunT < 1.08;
    const sp = this.arc(clamp(sunT, -0.08, 1.08), 140);
    const warm = Math.max(0, 1 - Math.min(Math.abs(h - this.R), Math.abs(h - this.S)) / 1.5);
    const glow = (0.35 + warm * 0.3) * (1 - dk * 0.85);
    this.el.sun.style.transform = `translate(${sp.x}px, ${sp.y}px)`;
    this.el.sun.style.opacity = sunVisible ? '1' : '0';
    this.el.sun.classList.toggle('no-pointer', !sunVisible);
    this.el.sunDisc.style.background = mix('#fff6d8', '#ff9a4a', warm);
    this.el.sunDisc.style.boxShadow = `0 0 80px 30px rgba(255,200,120,${glow.toFixed(2)})`;
    this.el.rays.style.opacity = (clamp((L - 0.4) * 2) * (1 - dk)).toFixed(2);
    this.el.dyson.style.opacity = Math.min(1, dk * 3).toFixed(2);
    this.el.panels.forEach((p) => p.classList.toggle('on', dk > Number(p.dataset.thr)));
    this.sunVisible = sunVisible;

    // Moon
    const nightLen = 24 - (this.S - this.R);
    const nT = ((((h - this.S) % 24) + 24) % 24) / nightLen;
    const mp = this.arc(Math.min(1.08, nT), 150);
    const phase = (moonPhase(now) + this.moonExtra) % 1;
    const shift = phase < 0.5 ? -phase * 2 * 118 : (1 - phase) * 2 * 118;
    this.phaseName = PHASE_NAMES[Math.round(phase * 8) % 8];
    const nightOp = clamp(night * 1.4 - 0.2);
    const dayOp = Math.max(0, L - 0.3) * 0.75;
    const present = !this.exploded;
    this.el.moonN.style.transform = `translate(${mp.x}px, ${mp.y}px)`;
    this.el.moonN.style.opacity = present ? nightOp.toFixed(2) : '0';
    this.el.moonN.classList.toggle('no-pointer', !present || nightOp <= 0.3);
    this.el.moonD.style.transform = 'translate(1620px, 220px)';
    this.el.moonD.style.opacity = present ? dayOp.toFixed(2) : '0';
    this.el.moonD.classList.toggle('no-pointer', !present || dayOp <= 0.2);
    this.root.querySelectorAll('.moon-shadow').forEach((c) => { c.style.transform = `translateX(${shift.toFixed(1)}px)`; });
    const label = `Księżyc: ${this.phaseName}. Kliknij, żeby zmienić fazę.`;
    this.el.moonN.setAttribute('aria-label', label);
    this.el.moonD.setAttribute('aria-label', label);
    this.moonPos = dayOp > nightOp ? { x: 1675, y: 275, el: this.el.moonD } : { x: mp.x + 75, y: mp.y + 75, el: this.el.moonN };
    this.moonVisible = present && (nightOp > 0.3 || dayOp > 0.2);

    const recent = this.moonClicks.filter((c) => ms - c < 5000).length;
    const shake = recent >= 5 && !this.exploded;
    this.root.querySelectorAll('.moon-inner').forEach((m) => {
      if (!m.classList.contains('lz-regrow')) m.classList.toggle('lz-shake', shake);
    });
    this.updateFocusRing();
  }

  buildParticles(season) {
    const p = this.el.particles;
    p.className = 'particles' + (season === 'lato' ? ' fireflies' : '');
    p.innerHTML = this.pBase.map((b, i) => {
      const x = (b.x * 1920).toFixed(0);
      const y = (b.y * 1040).toFixed(0);
      if (season === 'zima') {
        const s = (4 + b.s * 5).toFixed(0);
        return `<div class="lz-fall" style="--y:${y}px;left:${x}px;width:${s}px;height:${s}px;border-radius:50%;background:#fff;opacity:.85;animation-duration:${(12 + b.d * 14).toFixed(1)}s;animation-delay:-${(b.y * 26).toFixed(1)}s"></div>`;
      }
      if (season === 'jesień') {
        return `<div class="lz-fall" style="--y:${y}px;left:${x}px;width:${(10 + b.s * 8).toFixed(0)}px;height:${(6 + b.s * 4).toFixed(0)}px;border-radius:70% 0;background:${i % 2 ? '#e08a3c' : '#c95f2c'};animation-duration:${(14 + b.d * 12).toFixed(1)}s;animation-delay:-${(b.y * 26).toFixed(1)}s"></div>`;
      }
      if (season === 'wiosna') {
        return `<div class="lz-fall" style="--y:${y}px;left:${x}px;width:${(8 + b.s * 6).toFixed(0)}px;height:${(6 + b.s * 4).toFixed(0)}px;border-radius:50% 0 50% 0;background:#ffc4dc;animation-duration:${(16 + b.d * 12).toFixed(1)}s;animation-delay:-${(b.y * 28).toFixed(1)}s"></div>`;
      }
      return `<div class="lz-fly" style="left:${x}px;top:${(640 + b.y * 380).toFixed(0)}px;width:5px;height:5px;animation-duration:${(3 + b.d * 4).toFixed(1)}s;animation-delay:-${(b.s * 5).toFixed(1)}s"></div>`;
    }).join('');
  }

  clickSun() {
    if (this.dysonAt) return;
    this.sunClicks++;
    if (this.sunClicks >= 7) {
      this.sunClicks = 0;
      this.dysonAt = Date.now();
      this.opts.onDyson?.();
    }
    this.update();
  }

  clickMoon() {
    if (this.exploded) return;
    const t = Date.now();
    this.moonClicks = this.moonClicks.filter((c) => t - c < 5000).concat([t]);
    if (this.moonClicks.length >= 10) {
      this.moonClicks = [];
      this.explode(this.moonPos);
    } else {
      this.moonExtra = (this.moonExtra + 0.125) % 1;
    }
    this.update();
  }

  explode(pos) {
    this.exploded = true;
    const stage = document.getElementById('stage');
    const flash = document.getElementById('flash');
    stage.classList.remove('lz-quake');
    void stage.offsetWidth;
    stage.classList.add('lz-quake');
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');

    let sd = (Date.now() % 997) + 1;
    const r = () => {
      sd = (sd * 9301 + 49297) % 233280;
      return sd / 233280;
    };
    const cols = ['#f6ead2', '#e6d6b8', '#d9c7a4', '#fff3d6', '#ffb86b', '#ff7a45'];
    const parts = [];
    for (let i = 0; i < 12; i++) {
      const a = r() * Math.PI * 2, d = 60 + r() * 170, sz = 70 + r() * 90;
      parts.push(`<div class="lz-smoke" style="--sx:${Math.round(Math.cos(a) * d)}px;--sy:${Math.round(Math.sin(a) * d - 40)}px;left:${(-sz / 2).toFixed(0)}px;top:${(-sz / 2).toFixed(0)}px;width:${sz.toFixed(0)}px;height:${sz.toFixed(0)}px;animation-delay:${(0.1 + r() * 0.3).toFixed(2)}s"></div>`);
    }
    parts.push('<div class="lz-core" style="left:-130px;top:-130px;width:260px;height:260px"></div>');
    parts.push('<div class="lz-ring" style="left:-120px;top:-120px;width:240px;height:240px;border:8px solid #fff6dc"></div>');
    parts.push('<div class="lz-ring" style="left:-120px;top:-120px;width:240px;height:240px;border:5px solid #ffab5e;animation-delay:.12s"></div>');
    parts.push('<div class="lz-ring" style="left:-120px;top:-120px;width:240px;height:240px;border:3px solid rgba(200,220,255,.8);animation-delay:.3s"></div>');
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * 360 + r() * 10;
      parts.push(`<div style="position:absolute;left:0;top:0;width:0;height:0;transform:rotate(${ang.toFixed(1)}deg)"><div class="lz-spark" style="--d:${Math.round(260 + r() * 260)}px;animation-delay:${(r() * 0.08).toFixed(2)}s"></div></div>`);
    }
    for (let i = 0; i < 44; i++) {
      const a = r() * Math.PI * 2;
      const speed = 120 + r() * 520;
      const s0 = i < 6 ? 26 + r() * 22 : 6 + r() * 18;
      const dx = Math.round(Math.cos(a) * speed);
      const up = Math.round(Math.sin(a) * speed * 0.6 - 60 - r() * 120);
      const dy = Math.round(700 + r() * 300);
      const col = cols[Math.floor(r() * cols.length)];
      const hot = col === '#ffb86b' || col === '#ff7a45';
      const shape = i % 3 === 0 ? '50%' : i % 3 === 1 ? '35% 60% 40% 55%' : '20%';
      const dur = (1.8 + r() * 0.9).toFixed(2);
      parts.push(`<div class="lz-bx" style="--dx:${dx}px;left:${(-s0 / 2).toFixed(0)}px;top:${(-s0 / 2).toFixed(0)}px;animation-duration:${dur}s"><div class="lz-by" style="--up:${up}px;--dy:${dy}px;--r:${Math.round((r() - 0.5) * 900)}deg;width:${s0.toFixed(0)}px;height:${(s0 * (0.7 + r() * 0.5)).toFixed(0)}px;border-radius:${shape};background:${col};${hot ? 'box-shadow:0 0 12px 3px rgba(255,140,60,.8)' : 'box-shadow:inset -3px -3px 0 rgba(0,0,0,.12)'};animation-duration:${dur}s"></div></div>`);
    }
    this.el.boom.style.left = `${pos.x}px`;
    this.el.boom.style.top = `${pos.y}px`;
    this.el.boom.innerHTML = parts.join('');
    this.opts.onBoom?.();

    clearTimeout(this.respawn);
    this.respawn = setTimeout(() => {
      this.exploded = false;
      this.moonExtra = 0;
      this.el.boom.innerHTML = '';
      this.root.querySelectorAll('.moon-inner').forEach((m) => {
        m.classList.remove('lz-shake');
        m.classList.add('lz-regrow');
        setTimeout(() => m.classList.remove('lz-regrow'), 1500);
      });
      this.update();
    }, 7000);
  }

  /** Remote control: which sky body can be focused (sun by day, moon by night). */
  focusTarget() {
    if (this.sunVisible && this.L > 0.3) return 'sun';
    if (this.moonVisible) return 'moon';
    if (this.sunVisible) return 'sun';
    return null;
  }

  setFocus(target) {
    this.focused = target;
    this.updateFocusRing();
  }

  updateFocusRing() {
    this.el.sun.classList.toggle('is-focused', this.focused === 'sun');
    const moonEl = this.moonPos?.el;
    this.el.moonN.classList.toggle('is-focused', this.focused === 'moon' && moonEl === this.el.moonN);
    this.el.moonD.classList.toggle('is-focused', this.focused === 'moon' && moonEl === this.el.moonD);
  }

  activateFocused() {
    if (this.focused === 'sun') this.clickSun();
    else if (this.focused === 'moon') this.clickMoon();
  }
}
