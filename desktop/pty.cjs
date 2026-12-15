// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {homedir} = require('node:os');
const {isAbsolute, join} = require('node:path');

// Finder starts apps with a short PATH. Vapor must also find the provider CLI.
function searchPath() {
  return [
    ...new Set([
      ...(process.env.PATH || '').split(':').filter(isAbsolute),
      join(homedir(), '.local/bin'),
      join(homedir(), '.cargo/bin'),
      join(homedir(), '.bun/bin'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
    ]),
  ];
}

// Inherit the desktop, locale, and configuration paths. Launch a new session
// without carrying another session's credentials, permissions, or task ID.
function environment() {
  const env = {PATH: searchPath().join(':'), TERM: 'xterm-256color', COLORTERM: 'truecolor'};
  for (const key of [
    'USER',
    'HOME',
    'LOGNAME',
    'SHELL',
    'TMPDIR',
    'LANG',
    'LC_ALL',
    'LC_CTYPE',
    'XDG_CACHE_HOME',
    'XDG_STATE_HOME',
    'XDG_CONFIG_HOME',
    'XDG_DATA_HOME',
    'XDG_RUNTIME_DIR',
    'WAYLAND_DISPLAY',
    'DISPLAY',
    'DBUS_SESSION_BUS_ADDRESS',
    'XAUTHORITY',
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

const blockLimit = 64 * 1024;

async function startTerminal(file, args, cwd, helper = join(__dirname, 'out/pty')) {
  const child = spawn(helper, [file, ...args], {
    cwd,
    env: environment(),
    stdio: ['pipe', 'pipe', 'ignore', 'pipe'],
  });
  const {
    stdin,
    stdout,
    stdio: {3: control},
  } = child;
  let exited = false,
    code = null,
    stopped = false;
  let buffer = '',
    notify;

  function finish(status) {
    exited = true;
    code = status;
    notify?.();
  }
  // A client can quit while input or a resize is in flight.
  const closed = new Promise((resolve) =>
    child.once('close', (status) => {
      finish(status);
      resolve();
    }),
  );
  for (const stream of [stdin, stdout, control]) stream.on('error', () => child.kill());
  child.on('error', () => finish(null));
  stdout.setEncoding('utf8');
  stdout.on('data', (chunk) => {
    if (stopped) return;
    buffer += chunk;
    if (buffer.length >= blockLimit) stdout.pause();
    notify?.();
  });
  await once(child, 'spawn');

  async function readOutput() {
    if (!buffer && !exited && !stopped && !notify) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => notify(), 200);
        notify = () => {
          clearTimeout(timer);
          notify = null;
          resolve();
        };
      });
    }
    if (buffer) {
      const data = buffer;
      buffer = '';
      stdout.resume();
      return {data, exited: false};
    }
    return {data: '', exited: exited || stopped, code};
  }

  function send(stream, data) {
    if (stopped || exited || !stream.writable || stream.writableLength >= blockLimit) return false;
    stream.write(data);
    return true;
  }

  function input(data) {
    return (
      typeof data === 'string' &&
      data.length > 0 &&
      Buffer.byteLength(data) <= blockLimit &&
      send(stdin, data)
    );
  }

  function resize(cols, rows) {
    if (![cols, rows].every((n) => Number.isInteger(n) && n >= 1 && n <= 1000)) return false;
    const frame = Buffer.alloc(4);
    frame.writeUInt16LE(cols, 0);
    frame.writeUInt16LE(rows, 2);
    return send(control, frame);
  }

  async function stop() {
    stopped = true;
    buffer = '';
    notify?.();
    stdout.resume();
    if (!exited) {
      control.end();
      child.kill();
    }
    await closed;
  }

  return {readOutput, input, resize, stop};
}

module.exports = {searchPath, startTerminal};
