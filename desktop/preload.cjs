// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('vaporStudio', {
  openScore: () => ipcRenderer.invoke('studio:open'),
  saveScore: (text, name) => ipcRenderer.invoke('studio:save', text, name),
  availability: () => ipcRenderer.invoke('studio:availability'),
  input: (id, data) => ipcRenderer.invoke('studio:input', id, data),
  resize: (id, cols, rows) => ipcRenderer.invoke('studio:resize', id, cols, rows),
  readOutput: (id) => ipcRenderer.invoke('studio:output', id),
  launch: (provider, brief) => ipcRenderer.invoke('studio:launch', provider, brief),
  selection: (id, brief) => ipcRenderer.invoke('studio:selection', id, brief),
  deck: (id, state) => ipcRenderer.invoke('studio:deck', id, state),
  readTake: (id) => ipcRenderer.invoke('studio:take', id),
  cancel: (id) => ipcRenderer.invoke('studio:cancel', id),
  // On Mac the editor's top bar is the window's title bar.
  chrome: process.platform === 'darwin' ? 'mac' : '',
  onFullScreen: (listener) => {
    ipcRenderer.on('studio:fullscreen', (_event, on) => listener(on === true));
  },
});
