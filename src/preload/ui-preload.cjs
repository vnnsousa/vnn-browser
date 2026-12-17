const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vnnUI', {
  getState: () => ipcRenderer.invoke('ui:get-state'),
  command: (type, payload = {}) => ipcRenderer.invoke('ui:command', { type, payload }),
  setContentBounds: (bounds) => ipcRenderer.send('ui:set-content-bounds', bounds),
  setOverlay: (active) => ipcRenderer.send('ui:set-overlay', Boolean(active)),
  openExternal: (url) => ipcRenderer.send('ui:open-external', url),
  onState: (callback) => ipcRenderer.on('state:changed', (_event, state) => callback(state)),
  onFocusOmnibox: (callback) => ipcRenderer.on('ui:focus-omnibox', () => callback()),
  onOpenCommandPalette: (callback) => ipcRenderer.on('ui:open-command-palette', () => callback()),
  onTogglePanel: (callback) => ipcRenderer.on('ui:toggle-panel', (_event, name) => callback(name)),
  onToast: (callback) => ipcRenderer.on('ui:toast', (_event, toast) => callback(toast)),
});
