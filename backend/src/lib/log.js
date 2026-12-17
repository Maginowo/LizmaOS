const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
let level = LEVELS[process.env.LIZMAOS_LOG_LEVEL] ?? LEVELS.info;

function out(lvl, tag, args) {
  if (LEVELS[lvl] > level) return;
  const fn = lvl === 'error' ? console.error : lvl === 'warn' ? console.warn : console.log;
  fn(`[${lvl}] [${tag}]`, ...args);
}

/** Small tagged logger; output goes to the systemd journal. */
export function logger(tag) {
  return {
    error: (...a) => out('error', tag, a),
    warn: (...a) => out('warn', tag, a),
    info: (...a) => out('info', tag, a),
    debug: (...a) => out('debug', tag, a),
  };
}

export function setLogLevel(name) {
  if (name in LEVELS) level = LEVELS[name];
}
