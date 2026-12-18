// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {constants} = require('node:fs');
const {access, realpath} = require('node:fs/promises');
const {dirname, join} = require('node:path');
const {feed, release, linuxUpdate} = require('./update-release.cjs');
const {linuxRoot, managedInstallation, stageLinuxUpdate} = require('./linux-update.cjs');

async function macCanUpdate(exe) {
  const path = await realpath(exe);
  const bundle = dirname(dirname(dirname(path)));
  if (!bundle.endsWith('.app') || bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/'))
    return false;
  try {
    await access(dirname(bundle), constants.W_OK);
    await access(bundle, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// Closing a window, quitting, and restarting for an update must all honor
// the editor's unsaved changes. Do not end a live session on a canceled quit.
function guardExit({app, win, dialog, closeSession}) {
  let afterClose;
  win.webContents.on('will-prevent-unload', (event) => {
    const response = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: 'Leave with unsaved work?',
      detail:
        'Wait for saves and exports to finish. Choose Review saves for failed writes. Try or skip a waiting reply before closing.',
      buttons: ['Keep editing', 'Discard unsaved changes'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    // Electron treats preventDefault here as permission to ignore beforeunload.
    if (response === 1) event.preventDefault();
    else afterClose = undefined;
  });
  app.once('will-quit', (event) => {
    event.preventDefault();
    // After a terminate signal a second quit request does nothing, so
    // leave directly once the session has closed.
    const finish = afterClose ?? (() => app.exit(0));
    closeSession().then(finish, finish);
  });
  return (restart) => {
    afterClose = restart;
    app.quit();
  };
}

// Keep network requests and installation in the main process. The editor's
// local renderer has no update feed, file, or restart permissions.
function connectUpdates({app, autoUpdater, dialog, shell, win, refreshMenu, requestRestart}) {
  const mac = process.platform === 'darwin' && process.arch === 'arm64';
  const linux = process.platform === 'linux' && process.arch === 'x64';
  const enabled = app.isPackaged && (mac || linux);
  const installed = app.getVersion();
  let pending = false;
  let requested = false;
  let ready = false;
  let offered;
  let root;
  let timer;
  const message = (options) => dialog.showMessageBox(win, {noLink: true, ...options});
  function label() {
    if (ready) return 'Restart to update…';
    if (offered) return 'Download update…';
    return 'Check for updates…';
  }

  async function restart() {
    const {response} = await message({
      type: 'question',
      message: 'Restart Vapor Music to update?',
      detail: 'Restarting ends the agent session. Saved projects, drafts, and takes stay on this computer.',
      buttons: ['Later', 'Restart'],
      defaultId: 0,
      cancelId: 0,
    });
    if (response !== 1 || win.isDestroyed()) return;
    requestRestart(() => {
      if (mac) return autoUpdater.quitAndInstall();
      app.relaunch({execPath: join(root, 'current', 'Vapor Music')});
      app.quit();
    });
  }

  function complete(next, error) {
    const tell = requested;
    requested = pending = false;
    if (win.isDestroyed()) return;
    if (next) ready = next;
    refreshMenu();
    if (!tell) return;
    if (error) void message({message: 'Could not check or prepare the update', detail: error.message});
    else if (ready) void restart();
    else if (offered) void showDownload();
    else void message({message: 'Vapor Music is up to date', detail: 'Version ' + installed});
  }

  async function showDownload() {
    const {response} = await message({
      message: 'Vapor Music ' + offered + ' is available',
      detail: 'Run install.sh from the extracted archive to enable automatic updates on Linux.',
      buttons: ['Later', 'Open release'],
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 1) await shell.openExternal(release + 'tag/desktop-v' + offered);
  }

  async function check(interactive = false) {
    if (!enabled || win.isDestroyed()) return;
    if (ready) {
      if (interactive) await restart();
      return;
    }
    requested ||= interactive;
    if (pending) return;
    pending = true;
    try {
      if (mac) {
        if (!(await macCanUpdate(app.getPath('exe')))) {
          requested = pending = false;
          if (interactive)
            await message({
              message: 'Move Vapor Music to an Applications folder you can write to',
              detail: 'Open the installed copy to check for updates.',
            });
          return;
        }
        autoUpdater.checkForUpdates();
        return;
      }
      offered = null;
      const response = await fetch(feed, {redirect: 'error', signal: AbortSignal.timeout(15_000)});
      if (!response.ok) throw new Error('The Music release feed is unavailable.');
      const length = Number(response.headers.get('content-length'));
      if (length > 16384) throw new Error('Invalid Music release feed.');
      const reader = response.body.getReader();
      const chunks = [];
      let bytes = 0;
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 16384) {
          await reader.cancel();
          throw new Error('Invalid Music release feed.');
        }
        chunks.push(value);
      }
      const update = linuxUpdate(JSON.parse(Buffer.concat(chunks).toString('utf8')), installed);
      if (!update) return complete();
      root = linuxRoot(app.getPath('home'), process.env.XDG_DATA_HOME);
      if (!(await managedInstallation(root, app.getPath('exe'), installed))) {
        offered = update.version;
        return complete();
      }
      if (await stageLinuxUpdate(root, installed, update)) complete(true);
      else complete();
    } catch (error) {
      complete(null, error);
    }
  }

  function start() {
    if (!enabled) return;
    if (mac) {
      autoUpdater.on('error', (error) => complete(null, error));
      autoUpdater.on('update-not-available', () => complete());
      autoUpdater.on('update-downloaded', () => complete(true));
      autoUpdater.setFeedURL({url: feed, serverType: 'json'});
    }
    const first = setTimeout(() => void check(), 25_000);
    timer = setInterval(() => void check(), 6 * 60 * 60_000);
    first.unref();
    timer.unref();
    win.once('closed', () => {
      clearTimeout(first);
      clearInterval(timer);
    });
  }

  return {enabled, label, start, check: () => check(true)};
}

module.exports = {connectUpdates, guardExit};
