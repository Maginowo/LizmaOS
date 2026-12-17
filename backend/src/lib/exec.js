import { spawn } from 'node:child_process';

/**
 * Runs a command and collects its output. Never throws: a missing program
 * resolves with code -1, so callers can treat optional tools (nmcli, pactl…)
 * as simply "not available" on a dev machine.
 */
export function run(cmd, args = [], { timeout = 8000, input } = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let done = false;
    let child;
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    };
    try {
      child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch {
      resolve({ code: -1, stdout: '', stderr: 'spawn failed' });
      return;
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(-2);
    }, timeout);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', () => finish(-1));
    child.on('close', (code) => finish(code ?? -1));
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

/** Splits one `nmcli -t` line on unescaped colons and unescapes `\:` and `\\`. */
export function splitTerse(line) {
  const out = [];
  let cur = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '\\' && i + 1 < line.length) {
      cur += line[++i];
    } else if (c === ':') {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
