const { contextBridge, ipcRenderer } = require('electron');

// The bridge is only exposed to VNN's own vnn:// pages. Regular web pages
// loaded in the same WebContentsView receive no privileged API at all.
if (location.protocol === 'vnn:') {
  contextBridge.exposeInMainWorld('vnnInternal', {
    getState: () => ipcRenderer.invoke('internal:get-state'),
    updateSettings: (patch) => ipcRenderer.invoke('internal:update-settings', patch),
    navigate: (input) => ipcRenderer.send('internal:navigate', String(input ?? '')),
    onState: (callback) => ipcRenderer.on('internal:state-changed', (_event, snapshot) => callback(snapshot)),
  });
}
