// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell} = require('electron');
const {readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {createAgentBridge} = require('./agent.cjs');
const {projectLimit, readText, saveText, scoreExtension} = require('./files.cjs');

const origin = 'studio://local/';
const page = origin + 'index.html';
const assets = new Map([
  ['index.html', 'text/html'],
  ['app.js', 'text/javascript'],
  ['studio.css', 'text/css'],
]);
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

app.enableSandbox();
protocol.registerSchemesAsPrivileged([{scheme: 'studio', privileges: {standard: true, secure: true}}]);

function serveEditor() {
  const dir = app.isPackaged ? join(__dirname, 'studio') : join(__dirname, '../studio/dist');
  protocol.handle('studio', async (request) => {
    const name = request.url.slice(origin.length);
    if (request.method !== 'GET' || !request.url.startsWith(origin) || !assets.has(name)) {
      return new Response(null, {status: 404});
    }
    const data = await readFile(join(dir, name));
    return new Response(data, {
      headers: {
        'Content-Type': assets.get(name) + '; charset=utf-8',
        'Content-Security-Policy': policy,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}

async function openScore(win) {
  const {canceled, filePaths} = await dialog.showOpenDialog(win, {
    title: 'Open a score or project',
    properties: ['openFile'],
    filters: [{name: 'Vapor Music', extensions: ['v19', 'vmusic']}],
  });
  if (canceled) return null;
  try {
    return await readText(filePaths[0], projectLimit);
  } catch {
    throw new Error('Choose a regular UTF-8 score or project up to 128 KiB.');
  }
}

async function saveScore(win, text) {
  const ext = scoreExtension(text);
  const {canceled, filePath} = await dialog.showSaveDialog(win, {
    title: 'Save ' + (ext === 'vmusic' ? 'project' : 'score'),
    defaultPath: 'Vapor Music.' + ext,
    filters: [{name: 'Vapor Music', extensions: [ext]}],
  });
  if (canceled) return false;
  try {
    await saveText(filePath, text);
    return true;
  } catch {
    throw new Error('Could not save this file. Choose another location.');
  }
}

async function confirmLaunch(win, label) {
  const {response} = await dialog.showMessageBox(win, {
    type: 'question',
    message: 'Start ' + label + ' through Vapor?',
    detail:
      'The agent can send your request and selection to its provider using your subscription. It starts in a temporary folder with its own tools and permissions. Review prompts in the terminal.',
    buttons: ['Cancel', 'Start session'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response === 1;
}

function connectEditor(win) {
  const contents = win.webContents;
  const agent = createAgentBridge({confirm: (label) => confirmLaunch(win, label)});
  function handle(name, callback) {
    ipcMain.handle('studio:' + name, (event, ...args) => {
      if (
        event.sender !== contents ||
        event.senderFrame !== contents.mainFrame ||
        event.senderFrame.url !== page
      ) {
        throw new Error('Only the local editor can do that.');
      }
      return callback(...args);
    });
  }
  handle('launch', agent.launch);
  handle('take', agent.readTake);
  handle('cancel', agent.cancel);
  handle('open', () => openScore(win));
  handle('save', (text) => saveScore(win, text));

  contents.on('will-navigate', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({url}) => {
    const score = /^https:\/\/vapor\.town\/music\/v19[./]/.test(url) && url.length < 32768;
    const demo = /^https:\/\/vapor\.town\/music\/s\/[a-f0-9]{64}$/.test(url);
    if (score || demo) {
      shell
        .openExternal(url)
        .catch(() => dialog.showErrorBox('Cannot open the player', 'Copy the link into your browser.'));
    }
    return {action: 'deny'};
  });
  const ses = session.defaultSession;
  const allowed = (sender, permission) => sender === contents && permission === 'clipboard-sanitized-write';
  ses.setPermissionCheckHandler(allowed);
  ses.setPermissionRequestHandler((sender, permission, callback) => callback(allowed(sender, permission)));
  ses.on('will-download', (event, item, sender) => {
    if (
      sender !== contents ||
      !item.getURL().startsWith('blob:' + origin) ||
      !/\.(mid|midi|wav)$/i.test(item.getFilename())
    ) {
      event.preventDefault();
      return;
    }
    item.setSaveDialogOptions({title: 'Export music'});
  });

  // Finish removing the temporary request before the process exits.
  app.once('before-quit', (event) => {
    event.preventDefault();
    agent.close().finally(() => app.quit());
  });
}

app.on('window-all-closed', () => app.quit());
app
  .whenReady()
  .then(async () => {
    serveEditor();
    const win = new BrowserWindow({
      width: 1280,
      height: 920,
      minWidth: 390,
      minHeight: 440,
      backgroundColor: '#111315',
      icon: join(__dirname, 'AppIcon.png'),
      title: 'Vapor Music',
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        devTools: !app.isPackaged,
      },
    });
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        ...(process.platform === 'darwin' ? [{role: 'appMenu'}] : []),
        {role: 'editMenu'},
        {role: 'windowMenu'},
      ]),
    );
    connectEditor(win);
    await win.loadURL(page);
  })
  .catch(() => {
    dialog.showErrorBox('Cannot load the editor', 'Build the studio assets before running Vapor Music.');
    app.quit();
  });
