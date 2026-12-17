// Liżma OS kiosk UI: connection to the backend, key handling, screens.
import { Scene, PHASE_NAMES } from './scene.js';
import { icon } from './icons.js';
import { HomeScreen } from './home.js';
import { FilesScreen } from './files.js';
import { CastScreen } from './cast.js';
import { SettingsScreen } from './settings.js';
import { SecretsScreen } from './secretscreen.js';
import { Secrets } from './secrets.js';
import { IntroPlayer, INTRO_NAMES } from './intro.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---- clock (URL ?hour=21.5, ?speed=600 or ?date=2026-12-24 for previews) ------
const startedAt = Date.now();
function clock() {
  const now = new Date();
  if (params.has('date')) {
    const [y, m, d] = params.get('date').split('-').map(Number);
    if (y && m && d) now.setFullYear(y, m - 1, d);
  }
  if (params.has('hour')) {
    const h = Number(params.get('hour'));
    now.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0);
  } else if (params.has('speed')) {
    const d = new Date(now);
    d.setHours(params.has('from') ? Number(params.get('from')) : 8, 0, 0, 0);
    return new Date(d.getTime() + (Date.now() - startedAt) * Number(params.get('speed')));
  }
  return now;
}

// ---- keys --------------------------------------------------------------------
const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Select: 'ok',
  Escape: 'back', Backspace: 'back', BrowserBack: 'back', GoBack: 'back',
  ContextMenu: 'menu', m: 'menu', M: 'menu', Home: 'menu', BrowserHome: 'menu',
  MediaPlayPause: 'playpause', ' ': 'playpause', MediaPlay: 'play', MediaPause: 'pause', MediaStop: 'stop',
  MediaTrackNext: 'next', MediaTrackPrevious: 'prev', MediaFastForward: 'ffwd', MediaRewind: 'rew',
};

// ---- shared context for screens ------------------------------------------------
const ctx = {
  state: null,
  icon,
  send(msg) {
    if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
  },
  go(name, arg) {
    showScreen(name, arg);
  },
  setHints(list) {
    $('hints').innerHTML = list.map(([cap, label]) => `<span class="hint"><span class="cap">${cap}</span>${label}</span>`).join('');
  },
  notice(text) {
    const n = $('notice');
    n.textContent = text;
    n.hidden = false;
    clearTimeout(ctx.noticeTimer);
    ctx.noticeTimer = setTimeout(() => { n.hidden = true; }, 4000);
  },
  clock,
  get current() {
    return current;
  },
  playIntro(name) {
    return playIntro(name);
  },
};
ctx.secrets = new Secrets(ctx);

// ---- scene ---------------------------------------------------------------------
let scene;
function startScene(ui) {
  scene = new Scene($('scene'), {
    sunrise: ui.sunrise,
    sunset: ui.sunset,
    season: params.get('season') || ui.season,
    clock,
    onBoom: () => ctx.secrets.unlock('moon'),
    onDyson: () => ctx.secrets.unlock('dyson'),
  });
  ctx.scene = scene;
  tick();
  setInterval(tick, 1000);
}

function tick() {
  const now = clock();
  scene.update(now);
  const ink = scene.L > 0.55 ? '#0d1430' : '#eef2ff';
  document.documentElement.style.setProperty('--ink', ink);
  const hhmm = now.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }).split(':');
  $('clock-time').innerHTML = `${hhmm[0]}<span class="colon">:</span>${hhmm[1]}`;
  $('clock-date').textContent = now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  $('moon-phase').textContent = scene.phaseName ?? PHASE_NAMES[0];
  $('season-name').textContent = scene.seasonLabel ?? '';
  ctx.secrets.tick(now);
  screens.home.tick(now);
}

// ---- screens -------------------------------------------------------------------
const screens = {
  home: new HomeScreen(ctx),
  files: new FilesScreen(ctx),
  cast: new CastScreen(ctx),
  settings: new SettingsScreen(ctx),
  secrets: new SecretsScreen(ctx),
};
let current = 'home';

function showScreen(name, arg) {
  if (!screens[name]) return;
  screens[current].hide?.();
  current = name;
  for (const n of Object.keys(screens)) $(`screen-${n}`).hidden = n !== name;
  $('useless').hidden = name !== 'home';
  const panel = $(`screen-${name}`);
  panel.classList.remove('enter');
  void panel.offsetWidth;
  panel.classList.add('enter');
  document.body.className = document.body.className.replace(/\bscreen-\w+/g, '').trim() + ` screen-${name}`;
  screens[name].show(arg);
}

// ---- toast (cast wants to take over) ------------------------------------------
let toastSel = 0;
let toastId = null;
function renderToast(t) {
  const el = $('toast');
  if (!t) {
    el.hidden = true;
    toastId = null;
    return;
  }
  if (t.id !== toastId) {
    toastId = t.id;
    toastSel = 0;
  }
  $('toast-icon').innerHTML = icon.phone(28);
  $('toast-icon').style.color = 'var(--accent)';
  $('toast-sub').textContent = `${t.label} · nic nie przerwę, dopóki nie zdecydujesz`;
  $('toast-switch').classList.toggle('is-focused', toastSel === 0);
  $('toast-ignore').classList.toggle('is-focused', toastSel === 1);
  el.hidden = false;
}
function toastKey(key) {
  if (key === 'left' || key === 'right') {
    toastSel = key === 'left' ? 0 : 1;
    renderToast(ctx.state.toast);
  } else if (key === 'ok') {
    ctx.send({ type: 'toast', choice: toastSel === 0 ? 'switch' : 'ignore' });
  } else if (key === 'back') {
    ctx.send({ type: 'toast', choice: 'ignore' });
  } else {
    return false;
  }
  return true;
}
$('toast-switch').addEventListener('click', () => ctx.send({ type: 'toast', choice: 'switch' }));
$('toast-ignore').addEventListener('click', () => ctx.send({ type: 'toast', choice: 'ignore' }));

// ---- header, now playing -------------------------------------------------------
function renderHeader(s) {
  const n = s.network;
  $('net-icon').innerHTML = n.online ? icon.wifi(24) : icon.wifiOff(24);
  $('net-label').textContent = n.online ? n.name : 'Brak sieci';
  $('net-pill').classList.toggle('offline', !n.online);
}

function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const EQ = '<span class="eq"><i></i><i></i><i></i><i></i></span>';
function renderNowPlaying(s) {
  const el = $('nowplaying');
  const p = s.playback;
  const c = s.cast;
  let info = null;
  if (p && p.kind === 'audio') {
    info = {
      icon: p.paused ? icon.pause(28) : EQ,
      title: p.title || 'Muzyka',
      sub: [p.artist, `${p.index + 1}/${p.count}`, `${fmtTime(p.position)} / ${fmtTime(p.duration)}`, p.paused ? 'pauza' : null].filter(Boolean).join(' · '),
      progress: p.duration ? p.position / p.duration : 0,
    };
  } else if (c.spotify.playing && c.spotify.track) {
    info = { icon: icon.spotify(28), art: c.spotify.track.cover, title: c.spotify.track.title, sub: `${c.spotify.track.artists ?? ''} · Spotify` };
  } else if (c.spotify.playing) {
    info = { icon: EQ, title: 'Spotify', sub: 'Gra z telefonu' };
  } else if (c.airplay.playing) {
    info = { icon: EQ, title: 'AirPlay', sub: 'Gra z iPhone’a / Maca' };
  } else if (c.bluetooth.playing) {
    info = { icon: EQ, title: c.bluetooth.devices[0] ?? 'Bluetooth', sub: 'Gra przez Bluetooth' };
  }
  if (!info) {
    el.hidden = true;
    return;
  }
  const art = $('np-art');
  art.style.backgroundImage = info.art && s.network.online ? `url("${info.art}")` : '';
  art.innerHTML = info.art && s.network.online ? '' : info.icon;
  art.style.color = 'var(--accent)';
  $('np-title').textContent = info.title;
  $('np-sub').textContent = info.sub;
  $('np-progress').parentElement.hidden = info.progress === undefined;
  $('np-progress').style.width = `${Math.round((info.progress ?? 0) * 100)}%`;
  el.hidden = false;
}

let lastMessageAt = 0;
function onState(s) {
  const first = !ctx.state;
  ctx.state = s;
  if (first) {
    document.documentElement.style.setProperty('--accent', s.ui.accent || '#ffb86b');
    document.body.classList.toggle('fx-blur', !!s.ui.blur);
    startScene(s.ui);
    showScreen('home');
    bootIntro(s);
  }
  renderHeader(s);
  renderNowPlaying(s);
  renderToast(s.toast);
  if (s.message && s.message.at !== lastMessageAt) {
    lastMessageAt = s.message.at;
    if (!first) ctx.notice(s.message.text);
  }
  for (const scr of Object.values(screens)) scr.onState?.(s);
}

// ---- key dispatch ----------------------------------------------------------------
function handleKey(key) {
  if (!ctx.state) return;
  if (intro.running) {
    intro.skip();
    return;
  }
  if (ctx.secrets.onKey(key, current)) return;
  if (ctx.state.toast && toastKey(key)) return;
  if (screens[current].onKey(key)) return;
  const p = ctx.state.playback;
  if (p) {
    const map = { playpause: 'toggle', play: 'resume', pause: 'pause', stop: 'stop', next: 'next', prev: 'prev', ffwd: ['seek', 10], rew: ['seek', -10] };
    const m = map[key];
    if (m) ctx.send({ type: 'control', action: Array.isArray(m) ? m[0] : m, value: Array.isArray(m) ? m[1] : undefined });
  }
}

document.addEventListener('keydown', (e) => {
  const key = KEYS[e.key];
  if (!key) return;
  e.preventDefault();
  handleKey(key);
});

// A click anywhere skips the intro too.
document.addEventListener('click', (e) => {
  if (!intro.running) return;
  e.stopPropagation();
  intro.skip();
}, true);

// Air mouse: hide the pointer when it is idle.
let cursorTimer;
document.addEventListener('mousemove', () => {
  document.body.classList.remove('hide-cursor');
  clearTimeout(cursorTimer);
  cursorTimer = setTimeout(() => document.body.classList.add('hide-cursor'), 3000);
});
document.body.classList.add('hide-cursor');

// ---- scale the 1920×1080 stage to the screen -------------------------------------
function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  document.documentElement.style.setProperty('--scale', String(s));
  $('stage').style.left = `${(innerWidth - 1920 * s) / 2}px`;
  $('stage').style.top = `${(innerHeight - 1080 * s) / 2}px`;
}
addEventListener('resize', fit);
fit();

// ---- intros ------------------------------------------------------------------------
const intro = new IntroPlayer($('stage'));
intro.onStart = (name) => {
  let seen = [];
  try {
    seen = JSON.parse(localStorage.getItem('lizma.introsSeen')) ?? [];
  } catch { /* ignore */ }
  if (!seen.includes(name)) seen.push(name);
  try {
    localStorage.setItem('lizma.introsSeen', JSON.stringify(seen));
  } catch { /* ignore */ }
  if (Object.keys(INTRO_NAMES).every((n) => seen.includes(n))) setTimeout(() => ctx.secrets.unlock('cinema'), 6500);
};

function playIntro(name) {
  const s = ctx.state;
  const c = s.cast;
  intro.sound = s.ui.introSound !== false;
  return intro.play(name, {
    accent: s.ui.accent || '#ffb86b',
    phaseName: scene?.phaseName,
    // Never talk over something that is already playing.
    mute: !!(s.playback || c.spotify.playing || c.airplay.playing || c.bluetooth.playing || c.youtube.playing),
  });
}

/** Once per start of the kiosk browser (= once per boot), unless turned off. */
function bootIntro(s) {
  const want = params.get('intro') ?? s.ui.intro ?? 'random';
  if (want === 'off' || want === 'none') return;
  if (!params.has('intro')) {
    try {
      if (sessionStorage.getItem('lizma.introShown')) return;
      sessionStorage.setItem('lizma.introShown', '1');
    } catch { /* ignore */ }
  }
  playIntro(INTRO_NAMES[want] ? want : null);
}

// ---- backend connection ------------------------------------------------------------
let ws;
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { $('disconnected').hidden = true; };
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'state') onState(msg.state);
    else if (msg.type === 'key') handleKey(msg.key);
  };
  ws.onclose = () => {
    $('disconnected').hidden = false;
    setTimeout(connect, 1000);
  };
}
connect();
