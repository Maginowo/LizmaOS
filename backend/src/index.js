import fs from 'node:fs';
import { loadConfig } from './config.js';
import { Store, initialState } from './state.js';
import { Audio } from './audio.js';
import { Playback } from './playback.js';
import { Focus } from './focus.js';
import { CastHooks } from './cast/hooks.js';
import { YouTube } from './cast/youtube.js';
import { Media } from './media.js';
import { Network } from './network.js';
import { Bluetooth } from './bluetooth.js';
import { Services } from './services.js';
import { Cec } from './cec.js';
import { createServer } from './server.js';
import { run } from './lib/exec.js';
import { logger, setLogLevel } from './lib/log.js';

const cfg = loadConfig();
setLogLevel(process.env.LIZMAOS_LOG_LEVEL || cfg.logLevel);
const log = logger('main');

fs.mkdirSync(cfg.dataDir, { recursive: true });
fs.mkdirSync(cfg.runtimeDir, { recursive: true });
// yt-cast-receiver keeps its pairing data in the working directory.
process.chdir(cfg.dataDir);

const store = new Store(initialState(cfg));
const audio = new Audio({ cfg });
const playback = new Playback({ cfg, store });
const focus = new Focus({ store, audio, playback });
const hooks = new CastHooks({ store, focus, audio });
const youtube = new YouTube({ cfg, store, playback, focus });
const media = new Media({ cfg });
const network = new Network({ store });
const bluetooth = new Bluetooth({ store });
const services = new Services({ store });
const cec = new Cec({ cfg });

function notify(text) {
  store.set('message', { text, at: Date.now() });
}

async function onCommand(msg) {
  switch (msg.type) {
    case 'play': {
      const { type, files, index } = media.playlist(msg.root, msg.path);
      if (type === 'image') return;
      try {
        await playback.playLocal(files, index, type);
      } catch (err) {
        log.error(`cannot play: ${err.message}`);
        notify('Nie udało się uruchomić odtwarzacza');
      }
      return;
    }
    case 'control':
      await playback.control(msg.action, msg.value);
      return;
    case 'toast':
      await focus.choose(msg.choice === 'switch' ? 'switch' : 'ignore');
      return;
    case 'pairing':
      if (msg.on) youtube.startPairing();
      else youtube.stopPairing();
      return;
    case 'system':
      return system(msg.action);
    default:
      log.debug('unknown command', msg);
  }
}

async function system(action) {
  if (action === 'restart-cast') {
    notify('Restartuję usługi cast…');
    await services.restart();
    await youtube.restart();
    return;
  }
  if (action === 'reboot' || action === 'poweroff') {
    await playback.stop();
    const r = await run('sudo', ['-n', '/usr/bin/systemctl', action]);
    if (r.code !== 0) notify('Brak uprawnień do ' + (action === 'reboot' ? 'restartu' : 'wyłączenia'));
  }
}

const { broadcast } = createServer({ cfg, store, media, onCommand, hooks });

/**
 * One place for remote keys (CEC from the TV remote, or keys pressed while
 * mpv has the screen). With a video on screen the backend handles them;
 * otherwise they go to the UI.
 */
function routeKey(key) {
  if (playback.videoOnScreen) {
    if (store.get().toast) focus.handleToastKey(key);
    else playback.handleVideoKey(key);
    return;
  }
  broadcast({ type: 'key', key });
}

cec.on('key', routeKey);
playback.on('key', routeKey);
network.once('ready', () => youtube.start());
network.on('changed', () => {
  log.info('network changed – re-announcing cast receivers');
  youtube.restart();
  setTimeout(() => services.poll(), 5000);
});

audio.start();
network.start();
bluetooth.start();
services.start();
cec.start();

async function shutdown() {
  log.info('shutting down');
  await playback.stop().catch(() => {});
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('unhandledRejection', (err) => log.error('unhandled', err));
