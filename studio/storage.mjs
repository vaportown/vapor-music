// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// The first release used positions 0–2 for the demos and 3 for opened files.
// Read the original positions, but give the new history its own keys so
// opening the previous version cannot replace edits or delete drafts.
export const legacyKey = 'vapor-music.projects.1';
export const sessionKey = 'vapor-music.projects.2';

// Keep the active project and its history in one transaction. A completed
// request alone does not mean the transaction committed.
export async function openStorage() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('vapor-music', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(new Error('Project storage is busy.'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  db.onversionchange = () => db.close();

  function transaction(mode, run) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('projects', mode, {durability: 'strict'});
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('The save was interrupted.'));
      run(tx.objectStore('projects'));
    });
  }

  const records = new Map();
  await transaction('readonly', (store) => {
    const scan = store.openCursor();
    scan.onsuccess = () => {
      const cursor = scan.result;
      if (!cursor) return;
      records.set(cursor.key, cursor.value);
      cursor.continue();
    };
  });
  async function write(key, expected, raw, id) {
    let matched = false;
    await transaction('readwrite', (store) => {
      const request = store.get(key);
      request.onsuccess = () => {
        if (request.result !== expected) return;
        matched = true;
        if (raw !== expected) store.put(raw, key);
        store.put(id, sessionKey);
      };
    });
    return matched;
  }
  return {records, write};
}
