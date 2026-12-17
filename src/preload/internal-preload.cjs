const { contextBridge, ipcRenderer } = require('electron');

// The bridge is only exposed to VNN's own vnn:// pages. Regular web pages
// loaded in the same WebContentsView receive no privileged API at all.
if (location.protocol === 'vnn:') {
  contextBridge.exposeInMainWorld('vnnInternal', {
    getState: () => ipcRenderer.invoke('internal:get-state'),
    updateSettings: (patch) => ipcRenderer.invoke('internal:update-settings', patch),
    navigate: (input) => ipcRenderer.send('internal:navigate', String(input ?? '')),
    scanImportSources: () => ipcRenderer.invoke('internal:import-scan'),
    runImport: (payload) => ipcRenderer.invoke('internal:import-run', payload),
    importHtml: () => ipcRenderer.invoke('internal:import-html'),
    onOpenImporter: (callback) => ipcRenderer.on('internal:open-importer', () => callback()),
    onState: (callback) => ipcRenderer.on('internal:state-changed', (_event, snapshot) => callback(snapshot)),
  });
}
