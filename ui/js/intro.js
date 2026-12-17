// Startup intros: one is picked at random each time Liżma OS starts.
// All eight are original – no brand's intro is imitated. Any key skips.
import { Sfx, note } from './sfx.js';

export const INTRO_NAMES = {
  particles: 'Cząsteczki',
  terminal: 'Terminal',
  ink: 'Atrament',
  vhs: 'Kaseta VHS',
  neon: 'Neon',
  arcade: 'Automat',
  space: 'Kosmos',
  cube: 'Kostka',
};

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeIn = (t) => t * t * t;
function bounce(t) {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}
const DISPLAY = '"Space Grotesk", "Inter", sans-serif';
const MONO = '"DejaVu Sans Mono", "Liberation Mono", monospace';

const logoHtml = (cls = '') => `<div class="intro-logo ${cls}"><span class="w">Liżma</span><span class="os">OS</span></div>`;

/** Pixels of the logo, as points for particle effects (canvas coordinates). */
function logoPoints(w, h, step, max) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const size = Math.round(h * 0.25);
  g.font = `700 ${size}px ${DISPLAY}`;
  g.textBaseline = 'middle';
  const wordW = g.measureText('Liżma').width;
  g.font = `700 ${Math.round(size * 0.38)}px ${DISPLAY}`;
  const osW = g.measureText('OS').width + size * 0.2;
  const total = wordW + size * 0.15 + osW;
  const x0 = (w - total) / 2;
  g.fillStyle = '#fff';
  g.font = `700 ${size}px ${DISPLAY}`;
  g.fillText('Liżma', x0, h / 2);
  const bx = x0 + wordW + size * 0.15;
  const bh = size * 0.5;
  g.fillRect(bx, h / 2 - bh / 2 + size * 0.08, osW, bh);
  g.globalCompositeOperation = 'destination-out';
  g.font = `700 ${Math.round(size * 0.38)}px ${DISPLAY}`;
  g.fillText('OS', bx + size * 0.1, h / 2 + size * 0.09);
  const data = g.getImageData(0, 0, w, h).data;
  const pts = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 128) pts.push({ x, y, os: x >= bx });
  }
  for (let i = pts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }
  return pts.slice(0, max);
}

/** Text as crisp blocks (for the pixel-art intro). */
function pixelText(text, px, font = MONO) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `700 ${px}px ${font}`;
  const w = Math.ceil(g.measureText(text).width) + 2;
  const pad = Math.ceil(px * 0.35); // room for accents above capitals (Ż, Ę…)
  const h = Math.ceil(px * 1.3) + pad;
  c.width = w;
  c.height = h;
  g.font = `700 ${px}px ${font}`;
  g.textBaseline = 'top';
  g.fillStyle = '#fff';
  g.fillText(text, 1, 1 + pad);
  const d = g.getImageData(0, 0, w, h).data;
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 110) cells.push(x, y);
  return { w, h, cells };
}

function drawCells(g, t, x, y, color) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < t.cells.length; i += 2) g.rect(x + t.cells[i], y + t.cells[i + 1], 1, 1);
  g.fill();
}

// ---------------------------------------------------------------------------
// The intros. Each gets the api and returns { duration, frame?(t, dt) }.
// ---------------------------------------------------------------------------

const INTROS = {
  /** Thousands of sparks swirl in, form the logo, then burst into the sky. */
  particles(api) {
    const { g, w, h } = api.canvas(0.5);
    const pts = logoPoints(w, h, 3, 2600);
    const cx = w / 2, cy = h / 2;
    const cols = [api.accent, '#ff7aa8', '#9ec1ff', '#ffffff'];
    const parts = pts.map((p) => {
      const a = Math.random() * Math.PI * 2;
      const r = w * (0.55 + Math.random() * 0.5);
      return {
        tx: p.x, ty: p.y, sx: cx + Math.cos(a) * r, sy: cy + Math.sin(a) * r * 0.7,
        d: Math.random(), c: p.os ? 0 : 1 + Math.floor(Math.random() * 3),
        bx: Math.cos(a) * (0.4 + Math.random()), by: Math.sin(a) * (0.4 + Math.random()) - 0.3,
      };
    });
    const sfx = api.sfx;
    const scale = [note('C6'), note('D6'), note('E6'), note('G6'), note('A6'), note('C7')];
    for (let i = 0; i < 14; i++) sfx.tone(scale[i % 6] * (i % 2 ? 1 : 0.5), { at: 0.2 + i * 0.19, dur: 0.5, gain: 0.08 + i * 0.006 });
    sfx.chord([note('C4'), note('G4'), note('C5'), note('E5'), note('G5')], { at: 3.05, dur: 2.8, gain: 0.5, attack: 0.02, release: 2.2 });
    sfx.hiss({ at: 4.3, dur: 1.2, gain: 0.25, type: 'highpass', freq: 600, to: 6000 });
    g.fillStyle = '#05070f';
    g.fillRect(0, 0, w, h);
    return {
      duration: 5.8,
      frame(t) {
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = 'rgba(5,7,15,0.3)';
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'lighter';
        const burst = easeIn(clamp((t - 4.35) / 1.1));
        const paths = cols.map(() => new Path2D());
        for (const p of parts) {
          const k = easeInOut(clamp((t - 0.25 - p.d * 0.9) / 2.1));
          const ang = (1 - k) * 2.6;
          const dx = p.sx - cx, dy = p.sy - cy;
          const rx = cx + dx * Math.cos(ang) - dy * Math.sin(ang);
          const ry = cy + dx * Math.sin(ang) + dy * Math.cos(ang);
          let x = lerp(rx, p.tx, k), y = lerp(ry, p.ty, k);
          if (k >= 1) {
            x += Math.sin(t * 6 + p.d * 20) * 0.6;
            y += Math.cos(t * 5 + p.d * 30) * 0.6;
          }
          x += p.bx * burst * w * 0.7;
          y += (p.by * burst + burst * burst * 0.5) * h * 0.7;
          paths[p.c].rect(x, y, 1.7, 1.7);
        }
        g.globalAlpha = 1 - burst;
        cols.forEach((c, i) => {
          g.fillStyle = c;
          g.fill(paths[i]);
        });
        g.globalAlpha = 1;
      },
    };
  },

  /** A boot log typed on an amber terminal. */
  terminal(api) {
    const phase = api.info.phaseName ?? 'w porządku';
    const lines = [
      ['Liżma BIOS 2.0  ·  (c) kółko', 'h'],
      ['Procesor: 4 rdzenie ARM, wszystkie w dobrym humorze'],
      ['Pamięć: 4096 MB ....................... OK'],
      ['ok', 'Zamontowano /dev/kanapa'],
      ['ok', 'Uruchomiono popcorn.service'],
      ['ok', 'Rozgrzano piksele w telewizorze'],
      ['ok', `Skalibrowano księżyc (${phase})`],
      ['warn', 'Przełącznik bez funkcji nadal nie ma funkcji'],
      ['ok', 'Cast gotowy: Spotify · YouTube · AirPlay · Bluetooth'],
      ['ok', 'Wykryto kółko. Witamy!'],
    ];
    api.el.innerHTML = '<div class="term"><pre></pre></div><div class="crt"></div>';
    const pre = api.el.querySelector('pre');
    const step = 0.27;
    const sfx = api.sfx;
    lines.forEach((l, i) => {
      sfx.hiss({ at: 0.15 + i * step, dur: 0.03, gain: 0.25, type: 'highpass', freq: 4000 });
      if (l[0] === 'ok') sfx.tone(1760, { at: 0.17 + i * step, dur: 0.05, gain: 0.05, type: 'square' });
      if (l[0] === 'warn') sfx.tone(440, { at: 0.17 + i * step, dur: 0.12, gain: 0.06, type: 'square' });
    });
    const barAt = 0.2 + lines.length * step;
    sfx.tone(note('A5'), { at: barAt + 1.1, dur: 0.12, gain: 0.08, type: 'square' });
    sfx.tone(note('E6'), { at: barAt + 1.25, dur: 0.3, gain: 0.08, type: 'square' });
    const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const render = (l) => {
      if (l[0] === 'ok') return `<span class="ok">[  OK  ]</span> ${esc(l[1])}`;
      if (l[0] === 'warn') return `<span class="warn">[ UWAGA ]</span> ${esc(l[1])}`;
      return l[1] === 'h' ? `<b>${esc(l[0])}</b>` : esc(l[0]);
    };
    let shown = -1;
    let stage = 0;
    return {
      duration: 6.6,
      frame(t) {
        if (stage === 0) {
          const n = Math.min(lines.length, Math.floor((t - 0.15) / step) + 1);
          const bar = clamp((t - barAt) / 1.0);
          if (n !== shown || t > barAt) {
            shown = n;
            let txt = lines.slice(0, Math.max(0, n)).map(render).join('\n');
            if (t > barAt) {
              const k = Math.round(bar * 24);
              txt += `\n\nStart Liżma OS  [${'█'.repeat(k)}${'·'.repeat(24 - k)}] ${Math.round(bar * 100)}%`;
            }
            pre.innerHTML = txt + '<span class="cur">▌</span>';
          }
          if (t > barAt + 1.35) {
            stage = 1;
            api.el.querySelector('.term').innerHTML = logoHtml('amber') + '<div class="term-sub">gotowy_<span class="cur">▌</span></div>';
          }
        }
      },
    };
  },

  /** Coloured ink swirling in water, gathering into light. */
  ink(api) {
    const { g, w, h } = api.canvas(1 / 6);
    const cols = [api.accent, '#ff5fa2', '#8b5cff', '#2fd3c5', '#ffd25a', '#4f8bff', '#ff7a45'];
    const blobs = cols.map((c, i) => ({ c, a: i * 0.9, f1: 0.35 + i * 0.07, f2: 0.5 + ((i * 0.13) % 0.4), p: i * 1.7 }));
    api.el.insertAdjacentHTML('beforeend', logoHtml('ink-logo'));
    const sfx = api.sfx;
    if (sfx.ac) {
      [note('A2'), note('A2') * 1.006, note('E3'), note('C#4')].forEach((f, i) =>
        sfx.tone(f, { at: 0, dur: 5.8, type: 'sawtooth', gain: 0.07, attack: 2.2, release: 1.8, filter: ['lowpass', 250 + i * 50, 2400] }));
      sfx.bell(note('E5'), { at: 3.9, dur: 2.2, gain: 0.18 });
      sfx.bell(note('A5'), { at: 4.05, dur: 2.2, gain: 0.14 });
    }
    return {
      duration: 6,
      frame(t) {
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = 'rgba(5,7,15,0.35)';
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'lighter';
        const gather = easeInOut(clamp((t - 2.9) / 1.3));
        const spread = clamp(t / 1.5);
        for (const b of blobs) {
          const r0 = Math.min(w, h) * 0.42 * spread * (1 - gather * 0.6);
          const x = w / 2 + Math.sin(t * b.f1 + b.p) * w * 0.32 * (1 - gather);
          const y = h / 2 + Math.cos(t * b.f2 + b.p * 1.3) * h * 0.3 * (1 - gather);
          const rg = g.createRadialGradient(x, y, 0, x, y, Math.max(1, r0));
          rg.addColorStop(0, b.c);
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = rg;
          g.globalAlpha = 0.55 * (1 - clamp((t - 3.9) / 0.9) * 0.82);
          g.beginPath();
          g.arc(x, y, Math.max(1, r0), 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;
      },
    };
  },

  /** A tape being played: static, tracking errors, RGB-split logo. */
  vhs(api) {
    const { c, g, w, h } = api.canvas(0.25);
    const noise = [0, 1, 2, 3].map(() => {
      const img = g.createImageData(w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      return img;
    });
    const d = new Date();
    const date = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
    api.el.insertAdjacentHTML('beforeend', `<div class="vhs-osd"><span class="tl">▶ PLAY</span><span class="tr">CH 03</span><span class="bl">SP 0:00:00</span><span class="br">${date}</span></div><div class="scan"></div>`);
    const osd = api.el.querySelector('.vhs-osd');
    const counter = api.el.querySelector('.bl');
    const sfx = api.sfx;
    sfx.hiss({ at: 0, dur: 0.85, gain: 0.35, freq: 3000, q: 0.4 });
    sfx.tone(140, { at: 0.8, dur: 4.6, type: 'sawtooth', gain: 0.03, to: 150, filter: ['lowpass', 500] });
    sfx.tone(note('A3'), { at: 1.0, dur: 3.2, type: 'triangle', gain: 0.12, attack: 0.3, vibrato: [5, 3] });
    sfx.tone(note('E4'), { at: 1.0, dur: 3.2, type: 'triangle', gain: 0.08, attack: 0.3, vibrato: [5, 3] });
    sfx.tone(note('C#5'), { at: 1.4, dur: 3.0, type: 'triangle', gain: 0.06, attack: 0.3, vibrato: [5, 3] });
    sfx.hiss({ at: 4.9, dur: 0.6, gain: 0.3, freq: 3000, q: 0.4 });
    const size = Math.round(h * 0.25);
    let glitch = 0;
    return {
      duration: 5.6,
      frame(t) {
        osd.style.opacity = t > 0.8 && t < 5.0 ? '1' : '0';
        counter.textContent = `SP 0:00:${String(Math.floor(Math.max(0, t - 0.8))).padStart(2, '0')}`;
        if (t < 0.8 || t > 5.0) {
          g.putImageData(noise[Math.floor(t * 30) % 4], 0, 0);
          return;
        }
        if (Math.random() < 0.06) glitch = 0.25;
        glitch = Math.max(0, glitch - 0.016);
        g.fillStyle = t < 1.15 ? '#1d34b8' : '#07070c';
        g.fillRect(0, 0, w, h);
        if (t >= 1.15) {
          const k = easeOut(clamp((t - 1.15) / 0.5));
          const split = 1.2 + glitch * 14 + Math.sin(t * 9) * 0.6;
          g.font = `700 ${size}px ${DISPLAY}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = k;
          [['#ff2a4a', -split], ['#2aff7a', 0], ['#3a6bff', split]].forEach(([col, dx]) => {
            g.fillStyle = col;
            g.fillText('Liżma OS', w / 2 + dx, h / 2);
          });
          g.globalAlpha = 1;
          g.globalCompositeOperation = 'source-over';
        }
        // Tracking band crawling down the picture.
        const by = ((t * 0.35) % 1.3) * h - 20;
        g.putImageData(noise[Math.floor(t * 30) % 4], 0, 0, 0, Math.max(0, by), w, 3 + glitch * 30);
        // Horizontal tears.
        const tears = glitch > 0 ? 5 : 1;
        for (let i = 0; i < tears; i++) {
          const y = Math.floor(Math.random() * h);
          const bh = 2 + Math.floor(Math.random() * 8);
          g.drawImage(c, 0, y, w, bh, (Math.random() - 0.5) * (4 + glitch * 60), y, w, bh);
        }
        api.el.style.transform = glitch > 0.1 ? `translate(${(Math.random() - 0.5) * 8}px, ${(Math.random() - 0.5) * 4}px)` : '';
      },
    };
  },

  /** Neon tubes flickering on, letter by letter. */
  neon(api) {
    const word = [...'Liżma'];
    api.el.innerHTML = `<div class="neon-wall"></div><div class="neon">
      <div class="neon-row">${word.map((ch, i) => `<span class="nl" style="--d:${(0.5 + i * 0.32).toFixed(2)}s">${ch}</span>`).join('')}<span class="nos" style="--d:2.3s">OS</span></div>
      <div class="neon-sign" style="--d:3.3s">kółko · otwarte</div></div>`;
    const sfx = api.sfx;
    sfx.tone(55, { at: 0.4, dur: 5.4, type: 'sawtooth', gain: 0.035, attack: 0.6, filter: ['lowpass', 320] });
    sfx.tone(110, { at: 0.4, dur: 5.4, type: 'sine', gain: 0.03, attack: 0.6 });
    [...word.map((_, i) => 0.5 + i * 0.32), 2.3, 3.3].forEach((at, i) => {
      sfx.hiss({ at, dur: 0.04, gain: 0.3, type: 'highpass', freq: 3000 });
      sfx.hiss({ at: at + 0.09, dur: 0.03, gain: 0.2, type: 'highpass', freq: 3500 });
      sfx.tone(i > 4 ? note('E5') : note('A4') * 2 ** ((i * 2) / 12), { at: at + 0.12, dur: 0.35, gain: 0.06, type: 'triangle' });
    });
    return { duration: 5.9 };
  },

  /** An arcade cabinet: insert coin, letters drop in, a short tune. */
  arcade(api) {
    const { g, w, h } = api.canvas(0.25, { pixelated: true });
    const letters = [...'LIŻMA'].map((ch) => pixelText(ch, 54));
    const os = pixelText('OS', 22);
    const insert = pixelText('WRZUĆ MONETĘ', 11);
    const credit = pixelText('KREDYT 01', 11);
    const player = pixelText('GRACZ 1: KÓŁKO', 11);
    const hi = pixelText('REKORD 999 999', 9);
    const gap = 4;
    const totalW = letters.reduce((s, l) => s + l.w, 0) + gap * 4 + 6 + os.w + 8;
    const x0 = Math.round((w - totalW) / 2);
    const baseY = Math.round(h / 2 - 50);
    const xs = [];
    letters.reduce((x, l) => (xs.push(x), x + l.w + gap), x0);
    const osX = xs[4] + letters[4].w + 6;
    const stars = Array.from({ length: 50 }, () => ({ x: Math.random() * w, y: Math.random() * h, s: 0.3 + Math.random() }));
    const cols = ['#ff4d6d', '#ffb86b', '#ffe066', '#5ee0a0', '#5ab8ff'];
    const sfx = api.sfx;
    sfx.tone(note('B5'), { at: 1.25, dur: 0.08, type: 'square', gain: 0.09 });
    sfx.tone(note('E6'), { at: 1.33, dur: 0.3, type: 'square', gain: 0.09 });
    letters.forEach((_, i) => sfx.tone(note(['C5', 'E5', 'G5', 'A5', 'C6'][i]), { at: 1.75 + i * 0.28, dur: 0.12, type: 'square', gain: 0.08, to: note(['C5', 'E5', 'G5', 'A5', 'C6'][i]) * 1.5 }));
    const tune = [['G5', 0], ['C6', 0.12], ['E6', 0.24], ['D6', 0.48], ['C6', 0.6], ['D6', 0.72], ['E6', 0.84], ['G6', 1.08]];
    tune.forEach(([n, at]) => sfx.tone(note(n), { at: 3.55 + at, dur: 0.14, type: 'square', gain: 0.07 }));
    sfx.tone(note('C4'), { at: 3.55, dur: 1.4, type: 'triangle', gain: 0.12 });
    return {
      duration: 6.2,
      frame(t) {
        g.fillStyle = '#07061a';
        g.fillRect(0, 0, w, h);
        g.fillStyle = '#8a8fd8';
        for (const s of stars) {
          s.y = (s.y + s.s * 0.6) % h;
          g.fillRect(Math.floor(s.x), Math.floor(s.y), 1, 1);
        }
        const textY = baseY + 92;
        if (t < 1.25) {
          if (Math.floor(t * 3) % 2 === 0) drawCells(g, insert, Math.round((w - insert.w) / 2), textY, '#ffe066');
          const cy = t < 0.6 ? -10 : Math.min(textY - 14, -10 + easeIn(clamp((t - 0.6) / 0.6)) * (textY + 4));
          g.fillStyle = '#ffd23f';
          g.fillRect(w / 2 - 3, Math.floor(cy), 6, 6);
          g.fillStyle = '#b8860b';
          g.fillRect(w / 2 - 1, Math.floor(cy) + 1, 2, 4);
        } else if (t < 3.5) {
          drawCells(g, credit, Math.round((w - credit.w) / 2), textY, '#ffe066');
        } else if (Math.floor(t * 2.5) % 2 === 0) {
          drawCells(g, player, Math.round((w - player.w) / 2), textY, '#ffffff');
        }
        if (t > 3.5) drawCells(g, hi, Math.round((w - hi.w) / 2), 12, '#ff4d6d');
        letters.forEach((l, i) => {
          const s = 1.75 + i * 0.28;
          if (t < s) return;
          const y = Math.round(lerp(-50, baseY, bounce(clamp((t - s) / 0.55))));
          drawCells(g, l, xs[i] + 1, y + 2, '#1b1440');
          drawCells(g, l, xs[i], y, cols[i]);
        });
        if (t > 3.3) {
          const k = easeOut(clamp((t - 3.3) / 0.25));
          const bw = os.w + 6, bh = os.h - 5;
          const by = baseY + 40;
          g.fillStyle = api.accent;
          g.fillRect(osX, by + Math.round((1 - k) * 10), bw, Math.max(1, Math.round(bh * k)));
          if (k > 0.9) drawCells(g, os, osX + 3, by - 8, '#0a0e1a');
        }
      },
    };
  },

  /** Warp through the stars, arrive at a ringed planet. */
  space(api) {
    const { g, w, h } = api.canvas(0.5);
    const stars = Array.from({ length: 420 }, () => ({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: Math.random() }));
    const neb = document.createElement('canvas');
    neb.width = w;
    neb.height = h;
    const ng = neb.getContext('2d');
    [[0.25, 0.3, '#5b2a86'], [0.75, 0.65, '#1d4f91'], [0.55, 0.2, '#86304f']].forEach(([x, y, col]) => {
      const rg = ng.createRadialGradient(x * w, y * h, 0, x * w, y * h, w * 0.4);
      rg.addColorStop(0, col);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ng.fillStyle = rg;
      ng.fillRect(0, 0, w, h);
    });
    api.el.insertAdjacentHTML('beforeend', logoHtml('space-logo'));
    const sfx = api.sfx;
    sfx.hiss({ at: 0.1, dur: 2.9, gain: 0.3, freq: 200, to: 2600, q: 2, attack: 1.5, release: 0.6 });
    sfx.tone(55, { at: 0.3, dur: 2.8, type: 'sawtooth', gain: 0.05, to: 110, attack: 1.5, filter: ['lowpass', 200, 900] });
    sfx.tone(70, { at: 3.0, dur: 1.6, gain: 0.5, to: 35, attack: 0.01, release: 1.4 });
    sfx.hiss({ at: 3.0, dur: 1.2, gain: 0.25, type: 'lowpass', freq: 800, to: 120 });
    sfx.chord([note('D4'), note('A4'), note('E5'), note('F#5')], { at: 3.5, dur: 2.4, gain: 0.3, attack: 0.5, release: 1.6 });
    let last = 0;
    return {
      duration: 6,
      frame(t) {
        const dt = Math.min(0.05, t - last);
        last = t;
        const v = t < 2.3 ? lerp(0.08, 2.6, easeIn(clamp(t / 2.3))) : lerp(2.6, 0.02, easeOut(clamp((t - 2.3) / 1.4)));
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = `rgba(3,4,12,${v > 1 ? 0.45 : 0.9})`;
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.5 + clamp((t - 2.8) / 1.5) * 0.5;
        g.drawImage(neb, 0, 0);
        g.globalAlpha = 1;
        const cx = w / 2, cy = h / 2, f = w * 0.4;
        g.strokeStyle = '#dfe8ff';
        g.lineCap = 'round';
        for (const s of stars) {
          const z0 = s.z;
          s.z -= v * dt;
          if (s.z <= 0.02) {
            s.z += 1;
            s.x = (Math.random() - 0.5) * 2;
            s.y = (Math.random() - 0.5) * 2;
            continue;
          }
          const x1 = cx + (s.x / s.z) * f, y1 = cy + (s.y / s.z) * f;
          const x0 = cx + (s.x / z0) * f, y0 = cy + (s.y / z0) * f;
          g.globalAlpha = clamp(1.2 - s.z);
          g.lineWidth = clamp(1.6 - s.z, 0.6, 2);
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1 + 0.1, y1 + 0.1);
          g.stroke();
        }
        g.globalAlpha = 1;
        // Planet with a ring.
        const k = easeOut(clamp((t - 2.9) / 1.6));
        if (k > 0) {
          const px = lerp(w * 1.15, w * 0.85, k), py = lerp(h * 1.15, h * 0.86, k), r = h * 0.26;
          const ring = (front) => {
            g.save();
            g.translate(px, py);
            g.rotate(-0.35);
            g.scale(1, 0.28);
            g.lineWidth = r * 0.22;
            g.strokeStyle = 'rgba(255,214,170,0.55)';
            g.beginPath();
            g.arc(0, 0, r * 1.7, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
            g.stroke();
            g.restore();
          };
          ring(false);
          const pg = g.createRadialGradient(px - r * 0.4, py - r * 0.4, r * 0.1, px, py, r);
          pg.addColorStop(0, '#ffcf9a');
          pg.addColorStop(0.6, '#c2593e');
          pg.addColorStop(1, '#3a1830');
          g.fillStyle = pg;
          g.beginPath();
          g.arc(px, py, r, 0, Math.PI * 2);
          g.fill();
          ring(true);
        }
      },
    };
  },

  /** A spinning cube settles and becomes the OS badge. */
  cube(api) {
    api.el.innerHTML = `<div class="cube-scene">
      <div class="cube-wrap"><div class="cube">
        ${['front', 'back', 'right', 'left', 'top', 'bottom'].map((f) => `<div class="face ${f}">${f === 'front' ? 'OS' : ''}</div>`).join('')}
      </div></div>
      ${logoHtml('cube-logo')}
      <div class="cube-sub">LIŻMA · 64-BIT · WYDANIE KÓŁKOWE</div></div>`;
    const sfx = api.sfx;
    sfx.hiss({ at: 0, dur: 2.2, gain: 0.18, freq: 400, to: 1800, q: 3, attack: 0.8 });
    sfx.tone(note('C3'), { at: 0, dur: 2.3, type: 'sawtooth', gain: 0.04, to: note('C4'), attack: 1, filter: ['lowpass', 300, 1500] });
    [note('C5'), note('E5'), note('G5'), note('B5')].forEach((f, i) => sfx.bell(f, { at: 2.3 + i * 0.07, dur: 2.8, gain: 0.16 }));
    sfx.bell(note('C3'), { at: 2.3, dur: 2.6, gain: 0.2 });
    sfx.tone(note('E7'), { at: 4.1, dur: 0.6, gain: 0.03 });
    return { duration: 6 };
  },
};

// ---------------------------------------------------------------------------

export class IntroPlayer {
  constructor(stage, { sound = true } = {}) {
    this.stage = stage;
    this.sound = sound;
    this.running = false;
  }

  /** Random intro, never the same one twice in a row. */
  pick() {
    const names = Object.keys(INTROS);
    let last = null;
    try {
      last = localStorage.getItem('lizma.lastIntro');
    } catch { /* private mode */ }
    const pool = names.filter((n) => n !== last);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  async play(name, info = {}) {
    if (this.running) return;
    if (!INTROS[name]) name = this.pick();
    this.running = true;
    try {
      localStorage.setItem('lizma.lastIntro', name);
    } catch { /* ignore */ }
    await Promise.race([
      Promise.all([`700 100px ${DISPLAY}`, `700 40px ${MONO}`].map((f) => document.fonts.load(f).catch(() => {}))),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
    const el = document.createElement('div');
    el.id = 'intro';
    el.className = `intro intro-${name}`;
    el.style.setProperty('--accent', info.accent ?? '#ffb86b');
    this.stage.appendChild(el);
    const sfx = new Sfx({ enabled: this.sound && !info.mute });
    const api = {
      el, sfx, info, accent: info.accent ?? '#ffb86b',
      canvas(scale = 0.5, { pixelated = false } = {}) {
        const c = document.createElement('canvas');
        c.width = Math.round(1920 * scale);
        c.height = Math.round(1080 * scale);
        c.className = 'intro-canvas' + (pixelated ? ' pixelated' : '');
        el.appendChild(c);
        return { c, g: c.getContext('2d'), w: c.width, h: c.height };
      },
    };
    let inst;
    try {
      inst = INTROS[name](api);
    } catch (err) {
      console.error('intro failed', err);
      el.remove();
      this.running = false;
      return name;
    }
    this.onStart?.(name);
    await new Promise((resolve) => {
      const start = performance.now();
      let done = false;
      const finish = (fast) => {
        if (done) return;
        done = true;
        cancelAnimationFrame(this.raf);
        const ms = fast ? 350 : 900;
        el.style.transition = `opacity ${ms}ms ease`;
        el.classList.add('out');
        sfx.fadeOut(ms / 1000);
        setTimeout(() => {
          el.remove();
          sfx.close(0.1);
          this.running = false;
          resolve();
        }, ms);
      };
      this.finish = finish;
      const loop = (now) => {
        const t = Math.max(0, (now - start) / 1000);
        try {
          inst.frame?.(t);
        } catch (err) {
          console.error('intro frame failed', err);
          finish(true);
          return;
        }
        if (t >= inst.duration) finish(false);
        else this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    });
    return name;
  }

  skip() {
    this.finish?.(true);
  }
}
