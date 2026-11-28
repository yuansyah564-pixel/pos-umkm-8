'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invoke = channel => (...args) => ipcRenderer.invoke(channel, ...args);
const listeners = new Map();
const desktop = {
  available: async () => true,
  start: invoke('posmini-server:start'),
  startLocal: invoke('posmini-server:start-local'),
  stop: invoke('posmini-server:stop'),
  status: invoke('posmini-server:status'),
  createPairingCode: invoke('posmini-server:create-pairing-code'),
  serverTerminalCredentials: invoke('posmini-server:terminal-credentials'),
  setEmployees: invoke('posmini-server:set-employees'),
  setMasterData: invoke('posmini-server:set-master-data'),
  getServerSnapshot: invoke('posmini-server:get-snapshot'),
  restoreServerBackupSnapshot: invoke('posmini-server:restore-backup-snapshot'),
  forceUnlockCashier: invoke('posmini-server:force-unlock'),
  httpRequest: invoke('posmini-server:http-request'),
  exitApp: invoke('posmini-server:exit-app'),
  resetData: invoke('posmini-server:reset-data'),
  saveToDownloads: invoke('posmini-file:save-download'),
  printHtml: (content, title = 'UMKM POS - Print') => ipcRenderer.invoke('posmini-print:html', typeof content === 'object' && content !== null ? content : { html: String(content ?? ''), title }),
  addListener(eventName, callback) {
    const channel = `posmini-server:event:${eventName}`;
    const wrapped = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, wrapped);
    const entry = { channel, wrapped };
    const list = listeners.get(eventName) || [];
    list.push(entry); listeners.set(eventName, list);
    return Promise.resolve({ remove: () => {
      ipcRenderer.removeListener(channel, wrapped);
      const current = listeners.get(eventName) || [];
      listeners.set(eventName, current.filter(x => x !== entry));
    } });
  }
};
contextBridge.exposeInMainWorld('PosMiniDesktop', desktop);
