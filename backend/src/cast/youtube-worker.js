/**
 * Runs yt-cast-receiver in its own process. The library can spin in a tight
 * retry loop when YouTube's servers are unreachable; isolated like this, the
 * backend can simply kill and restart it. All playback is delegated to the
 * parent (mpv) over IPC.
 */
import fs from 'node:fs';
import path from 'node:path';
import YouTubeCastReceiver, { DataStore, Player, PLAYER_STATUSES } from 'yt-cast-receiver';

const opts = JSON.parse(process.env.LIZMAOS_YT_OPTIONS || '{}');
const send = (msg) => process.connected && process.send(msg);

// ---- logging with flood detection ------------------------------------------
const recentErrors = [];
let lastLine = '';
let repeats = 0;
function out(level, args) {
  const line = args.map((a) => (a instanceof Error ? a.message : typeof a === 'object' ? JSON.stringify(a)?.slice(0, 300) : String(a))).join(' ');
  if (line === lastLine) {
    repeats++;
    return;
  }
  if (repeats) console.log(`[youtube] (previous message repeated ${repeats}×)`);
  lastLine = line;
  repeats = 0;
  console.log(`[${level}] [youtube] ${line.slice(0, 600)}`);
}
function error(...args) {
  const now = Date.now();
  recentErrors.push(now);
  while (recentErrors.length && now - recentErrors[0] > 5000) recentErrors.shift();
  if (recentErrors.length > 30) send({ type: 'unhealthy' });
  out('error', args);
}
const logger = {
  error,
  warn: (...a) => out('warn', a),
  info: (...a) => opts.debug && out('info', a),
  debug: () => {},
  setLevel: () => {},
};

// ---- IPC calls to the parent -------------------------------------------------
let seq = 0;
const waiting = new Map();
function call(method, ...args) {
  return new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve);
    send({ type: 'call', id, method, args });
  });
}

class JsonDataStore extends DataStore {
  constructor(file) {
    super();
    this.file = file;
    try {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      this.data = {};
    }
  }

  async set(key, value) {
    this.data[key] = value;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch {
      /* not fatal */
    }
  }

  async get(key) {
    return this.data[key] ?? null;
  }
}

class IpcPlayer extends Player {
  doPlay(video, position) { return call('play', { id: video.id }, position); }
  doPause() { return call('pause'); }
  doResume() { return call('resume'); }
  doStop() { return call('stop'); }
  doSeek(position) { return call('seek', position); }
  doSetVolume(volume) { return call('setVolume', volume); }
  doGetVolume() { return call('getVolume'); }
  doGetPosition() { return call('getPosition'); }
  doGetDuration() { return call('getDuration'); }
}

const player = new IpcPlayer();
const receiver = new YouTubeCastReceiver(player, {
  device: { name: opts.name, screenName: `YouTube na ${opts.name}`, brand: 'Liżma', model: 'Liżma OS' },
  dial: { port: opts.port ?? 8099 },
  app: { enableAutoplayOnConnect: true },
  dataStore: new JsonDataStore(opts.dataFile),
  logger,
});

const senders = () => receiver.getConnectedSenders().map((s) => s.user?.name || s.name);
receiver.on('senderConnect', () => send({ type: 'senders', senders: senders() }));
receiver.on('senderDisconnect', () => send({ type: 'senders', senders: senders() }));
receiver.on('error', (err) => error('receiver error:', err));
receiver.on('terminate', (err) => {
  error('receiver terminated:', err);
  send({ type: 'unhealthy' });
});

let pairing = null;
async function control(action, value) {
  switch (action) {
    case 'toggle': return player.status === PLAYER_STATUSES.PLAYING ? player.pause() : player.resume();
    case 'pause': return player.pause();
    case 'resume': return player.resume();
    case 'seek-to': return player.seek(Math.max(0, Number(value) || 0));
    case 'next': return player.next();
    case 'prev': return player.previous();
    case 'stop': return player.stop();
    default: return false;
  }
}

process.on('message', async (msg) => {
  try {
    if (msg.type === 'result') {
      waiting.get(msg.id)?.(msg.value);
      waiting.delete(msg.id);
    } else if (msg.type === 'control') {
      await control(msg.action, msg.value);
    } else if (msg.type === 'external') {
      // Playback stopped outside the receiver (local file took over, mpv closed…)
      if (player.status !== PLAYER_STATUSES.STOPPED && player.status !== PLAYER_STATUSES.IDLE) {
        await player.notifyExternalStateChange(PLAYER_STATUSES.STOPPED);
      }
    } else if (msg.type === 'ended') {
      await player.pause();
      if (!(await player.next())) await player.stop();
    } else if (msg.type === 'pairing') {
      if (msg.on && !pairing) {
        pairing = receiver.getPairingCodeRequestService();
        pairing.on('response', (code) => send({ type: 'pairingCode', code: String(code) }));
        pairing.on('error', (err) => {
          logger.warn('pairing code error:', err);
          send({ type: 'pairingCode', code: null });
          pairing = null;
        });
        pairing.start();
      } else if (!msg.on && pairing) {
        pairing.stop();
        pairing = null;
        send({ type: 'pairingCode', code: null });
      }
    } else if (msg.type === 'shutdown') {
      await receiver.stop().catch(() => {});
      process.exit(0);
    }
  } catch (err) {
    error(`handling ${msg.type}:`, err);
  }
});
process.on('disconnect', () => process.exit(0));

try {
  await receiver.start();
  send({ type: 'started' });
} catch (err) {
  send({ type: 'failed', message: `${err.message}${err.cause ? ` (${err.cause.message})` : ''}` });
  setTimeout(() => process.exit(1), 200);
}
