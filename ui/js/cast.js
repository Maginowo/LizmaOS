// Cast screen: what each receiver is doing and how to connect a phone.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class CastScreen {
  constructor(ctx) {
    this.ctx = ctx;
    this.focusCode = true;
  }

  show() {
    this.visible = true;
    this.ctx.setHints([['OK', 'kod do YouTube'], ['Wstecz', 'ekran główny']]);
    this.render();
  }

  hide() {
    this.visible = false;
    if (this.pairing) this.ctx.send({ type: 'pairing', on: false });
    this.pairing = false;
  }

  onState() {
    if (this.visible) this.render();
  }

  badge(c, extra) {
    if (c.playing) return `<span class="badge"><span class="dot live"></span>Gra</span>`;
    if (extra) return `<span class="badge"><span class="dot on"></span>${extra}</span>`;
    if (c.available) return `<span class="badge"><span class="dot on"></span>Gotowy</span>`;
    return `<span class="badge"><span class="dot"></span>Niedostępny</span>`;
  }

  render() {
    const s = this.ctx.state;
    const ic = this.ctx.icon;
    const net = s.network;
    $('cast-net').innerHTML = net.online
      ? `Sieć: <b>${esc(net.name)}</b> · telefon musi być w tej samej sieci`
      : 'Brak sieci – włącz hotspot, a Pi połączy się samo (Bluetooth działa bez sieci)';
    const { spotify, youtube, airplay, bluetooth } = s.cast;
    const sp = spotify.track
      ? `<p class="now">${esc(spotify.track.title)} – ${esc(spotify.track.artists)}</p>`
      : '<p>Spotify → ikona urządzeń → <b>' + esc(s.deviceName) + '</b>. Potrzebne Spotify Premium.</p>';
    const yt = youtube.pairingCode
      ? `<p>W aplikacji YouTube: Ustawienia → Oglądaj na telewizorze → Połącz za pomocą kodu:</p><div class="code">${esc(youtube.pairingCode)}</div>`
      : `<p>Ikona przesyłania w YouTube → <b>${esc(s.deviceName)}</b>.${youtube.senders.length ? ` Połączeni: ${esc(youtube.senders.join(', '))}.` : ''}</p>
         <p>Nie widzisz telewizora (np. to twój hotspot)? Użyj kodu.</p>
         ${youtube.available ? `<div><span class="btn primary${this.focusCode ? ' is-focused' : ''}" id="yt-code">Pokaż kod do połączenia</span></div>` : ''}`;
    const bt = bluetooth.devices.length
      ? `<p class="now">Połączony: ${esc(bluetooth.devices.join(', '))}</p>`
      : `<p>Ustawienia Bluetooth w telefonie → sparuj z <b>${esc(s.deviceName)}</b>. Działa też bez Wi‑Fi.</p>`;
    $('cast-grid').innerHTML = `
      <div class="card"><div class="card-head">${ic.spotify(36)}<h3>Spotify</h3>${this.badge(spotify, spotify.active && !spotify.playing ? 'Połączony' : null)}</div>${sp}</div>
      <div class="card"><div class="card-head">${ic.youtube(36)}<h3>YouTube</h3>${this.badge(youtube, youtube.senders.length && !youtube.playing ? 'Połączony' : null)}</div>${yt}</div>
      <div class="card"><div class="card-head">${ic.airplay(36)}<h3>AirPlay</h3>${this.badge(airplay)}</div><p>iPhone: Centrum sterowania → AirPlay → <b>${esc(s.deviceName)}</b>. Tylko dźwięk.</p></div>
      <div class="card"><div class="card-head">${ic.bluetooth(36)}<h3>Bluetooth</h3>${this.badge(bluetooth, bluetooth.devices.length && !bluetooth.playing ? 'Połączony' : null)}</div>${bt}</div>`;
    $('yt-code')?.addEventListener('click', () => this.requestCode());
  }

  requestCode() {
    this.pairing = true;
    this.ctx.send({ type: 'pairing', on: true });
  }

  onKey(key) {
    if (key === 'back') {
      this.ctx.go('home');
      return true;
    }
    if (key === 'ok') {
      if (this.ctx.state.cast.youtube.available) this.requestCode();
      return true;
    }
    if (key === 'menu') {
      this.ctx.go('settings');
      return true;
    }
    return ['up', 'down', 'left', 'right'].includes(key);
  }
}
