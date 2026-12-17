// Home screen: two tiles, the useless switch, the sky bodies (via remote ↑).

const QUIPS = ['', 'Nic się nie stało. Zgodnie z planem.', 'Nadal nic. Ale jak ładnie klika.', 'Telewizor docenia twoje zaangażowanie.', 'Może za siódmym razem.', 'Dobra, to naprawdę nic nie robi.'];
const $ = (id) => document.getElementById(id);

export class HomeScreen {
  constructor(ctx) {
    this.ctx = ctx;
    this.focus = 'files';
    this.lastTile = 'files';
    this.useless = false;
    this.quip = 0;
    $('icon-files').innerHTML = ctx.icon.folderPlay(38);
    $('icon-cast').innerHTML = ctx.icon.cast(38);
    $('tile-files').addEventListener('click', () => ctx.go('files'));
    $('tile-cast').addEventListener('click', () => ctx.go('cast'));
    $('tile-files').addEventListener('mouseenter', () => this.setFocus('files'));
    $('tile-cast').addEventListener('mouseenter', () => this.setFocus('cast'));
    $('useless-switch').addEventListener('click', () => this.toggleUseless());
  }

  show() {
    this.ctx.setHints([['← →', 'wybierz'], ['OK', 'otwórz'], [this.ctx.icon.menu(18), 'ustawienia']]);
    this.render();
  }

  hide() {
    this.ctx.scene?.setFocus(null);
  }

  tick(now) {
    const R = this.ctx.state?.ui.sunrise ?? 10;
    const S = this.ctx.state?.ui.sunset ?? 18;
    const h = now.getHours() + now.getMinutes() / 60;
    $('greeting').textContent = this.ctx.secrets.greeting(now)
      ?? (h < 5 ? 'Dobranoc, kółko' : h < R ? 'Jeszcze przed wschodem, kółko' : h < S ? 'Dzień dobry, kółko' : 'Dobry wieczór, kółko');
    if (this.focus === 'sky' && !this.ctx.scene.focusTarget()) this.setFocus(this.lastTile);
  }

  onState(s) {
    const online = s.network.online;
    $('cast-sub').textContent = online ? `Połączono z: ${s.network.name} · wyślij z telefonu` : 'Włącz hotspot, a Pi połączy się samo';
    for (const src of ['spotify', 'youtube', 'airplay', 'bluetooth']) {
      const c = s.cast[src];
      const playing = c.playing;
      $(`dot-${src}`).className = 'dot' + (playing ? ' live' : c.available ? ' on' : '');
    }
    $('tile-cast').classList.toggle('dim', !online && !s.cast.bluetooth.available);
  }

  toggleUseless() {
    if ($('useless').classList.contains('abducted')) return;
    this.useless = !this.useless;
    this.toggles = (this.toggles ?? 0) + 1;
    $('useless-switch').setAttribute('aria-pressed', String(this.useless));
    if (this.toggles === 15) {
      $('useless-quip').textContent = 'Dobra, wystarczy. Ktoś tu leci…';
      this.setFocus(this.lastTile);
      setTimeout(() => this.ctx.secrets.abductSwitch(), 900);
      return;
    }
    this.quip = (this.quip % (QUIPS.length - 1)) + 1;
    $('useless-quip').textContent = QUIPS[this.quip];
  }

  setFocus(f) {
    this.focus = f;
    if (f === 'files' || f === 'cast') this.lastTile = f;
    this.render();
  }

  render() {
    $('tile-files').classList.toggle('is-focused', this.focus === 'files');
    $('tile-cast').classList.toggle('is-focused', this.focus === 'cast');
    $('useless-switch').classList.toggle('is-focused', this.focus === 'switch');
    this.ctx.scene?.setFocus(this.focus === 'sky' ? this.ctx.scene.focusTarget() : null);
  }

  onKey(key) {
    const f = this.focus;
    if (key === 'menu') {
      this.ctx.go('settings');
      return true;
    }
    if (f === 'files' || f === 'cast') {
      if (key === 'left') this.setFocus('files');
      else if (key === 'right') this.setFocus('cast');
      else if (key === 'down' && !$('useless').classList.contains('abducted')) this.setFocus('switch');
      else if (key === 'up' && this.ctx.scene.focusTarget()) this.setFocus('sky');
      else if (key === 'ok') this.ctx.go(f);
      else return false;
      return true;
    }
    if (f === 'switch') {
      if (key === 'up' || key === 'left' || key === 'back') this.setFocus(this.lastTile);
      else if (key === 'ok') this.toggleUseless();
      else return false;
      return true;
    }
    if (f === 'sky') {
      if (key === 'down' || key === 'back') this.setFocus(this.lastTile);
      else if (key === 'ok') {
        if (this.ctx.secrets.wish()) return true;
        this.ctx.scene.activateFocused();
        this.render();
      } else return false;
      return true;
    }
    return false;
  }
}
