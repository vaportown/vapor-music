// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {
  app,
  autoUpdater,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  session,
  shell,
} = require('electron');
const {readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {connectUpdates, guardExit} = require('./updates.cjs');
const {createAgentBridge} = require('./agent.cjs');
const {canOpenLink, projectLimit, readText, saveText, saveName, scoreExtension, scoreExtensions} = require('./files.cjs');

const origin = 'studio://local/';
const page = origin + 'index.html';
const assets = new Map([
  ['index.html', 'text/html'],
  ['app.js', 'text/javascript'],
  ['studio.css', 'text/css'],
  ['OpenMono.woff2', 'font/woff2'],
  ['OpenMono-Bold.woff2', 'font/woff2'],
]);
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "worker-src 'self' blob:",
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

app.enableSandbox();
const primary = !app.isPackaged || app.requestSingleInstanceLock();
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
    filters: [{name: 'Vapor Music', extensions: scoreExtensions}],
  });
  if (canceled) return null;
  try {
    return await readText(filePaths[0], projectLimit);
  } catch {
    throw new Error('Choose a regular UTF-8 score or project up to 128 KiB.');
  }
}

async function saveScore(win, text, name) {
  const ext = scoreExtension(text);
  const {canceled, filePath} = await dialog.showSaveDialog(win, {
    title: 'Save ' + (ext === 'vmusic' ? 'project' : 'score'),
    defaultPath: saveName(name, ext),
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
      'Vapor starts a session in a temporary folder using your subscription. Your client can send the request to its provider and use its own tools and permissions. Review prompts in the session.',
    buttons: ['Cancel', 'Start session'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response === 1;
}

function connectEditor(win) {
  const contents = win.webContents;
  const agent = createAgentBridge({
    confirm: (label) => confirmLaunch(win, label),
    helper: app.isPackaged ? join(process.resourcesPath, 'pty') : undefined,
  });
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
  handle('availability', agent.availability);
  handle('launch', agent.launch);
  handle('input', agent.input);
  handle('resize', agent.resize);
  handle('output', agent.readOutput);
  handle('take', agent.readTake);
  handle('selection', agent.selection);
  handle('deck', agent.deck);
  handle('cancel', agent.cancel);
  handle('open', () => openScore(win));
  handle('save', (text, name) => saveScore(win, text, name));

  // A refreshed or crashed editor cannot reclaim its previous terminal.
  contents.on('did-start-navigation', ({isMainFrame, isSameDocument}) => {
    if (isMainFrame && !isSameDocument) void agent.reset();
  });
  contents.on('render-process-gone', () => void agent.reset());
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({url}) => {
    if (canOpenLink(url)) {
      shell
        .openExternal(url)
        .catch(() => dialog.showErrorBox('Cannot open the link', 'Copy the link into your browser.'));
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

  return agent.close;
}

let quitting = false;
app.on('before-quit', () => { quitting = true; });
if (!primary) app.quit();
else app.on('window-all-closed', () => app.quit());
app
  .whenReady()
  .then(async () => {
    if (!primary) return;
    serveEditor();
    const win = new BrowserWindow({
      width: 1410,
      height: 900,
      minWidth: 390,
      minHeight: 480,
      backgroundColor: '#101010',
      icon: join(__dirname, 'AppIcon.png'),
      title: 'Vapor Music',
      // Match the Vapor and Vapor Browser windows: the window buttons sit
      // inside the editor's 38 point top bar.
      ...(process.platform === 'darwin' && {titleBarStyle: 'hidden', trafficLightPosition: {x: 13, y: 12}}),
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        devTools: !app.isPackaged,
      },
    });
    const requestRestart = guardExit({app, win, dialog, closeSession: connectEditor(win)});
    const updates = connectUpdates({app, autoUpdater, dialog, shell, win, refreshMenu, requestRestart});
    function refreshMenu() {
      const update = {label: updates.label(), click: () => void updates.check()};
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          ...(process.platform === 'darwin'
            ? [
                {
                  role: 'appMenu',
                  submenu: [
                    {role: 'about'},
                    ...(updates.enabled ? [update] : []),
                    {type: 'separator'},
                    {role: 'services'},
                    {type: 'separator'},
                    {role: 'hide'},
                    {role: 'hideOthers'},
                    {role: 'unhide'},
                    {type: 'separator'},
                    {role: 'quit'},
                  ],
                },
              ]
            : []),
          {role: 'editMenu'},
          {role: 'windowMenu'},
          ...(updates.enabled && process.platform === 'linux' ? [{label: 'Help', submenu: [update]}] : []),
        ]),
      );
    }
    refreshMenu();
    app.on('second-instance', () => {
      if (win.isMinimized()) win.restore();
      win.focus();
    });
    win.on('page-title-updated', (event) => event.preventDefault());
    for (const [name, on] of [['enter-full-screen', true], ['leave-full-screen', false]])
      win.on(name, () => win.webContents.send('studio:fullscreen', on));
    // A page that loads in full screen has seen no event.
    win.webContents.on('did-finish-load', () => win.webContents.send('studio:fullscreen', win.isFullScreen()));
    updates.start();
    await win.loadURL(page);
  })
  .catch((error) => {
    // Quitting while the editor loads cancels the load. Stay silent then.
    if (!quitting) dialog.showErrorBox('Cannot load the editor', app.isPackaged
      ? 'Vapor Music could not open its editor. Install the app again. ' + (error?.message ?? '')
      : 'Build the studio assets before running Vapor Music.');
    app.exit(quitting ? 0 : 1);
  });
