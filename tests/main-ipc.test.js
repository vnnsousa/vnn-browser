import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

// Redirect the bare "electron" import to our minimal in-memory mock before
// importing the real main process module. Only this test file uses the hook.
const mockUrl = pathToFileURL(path.resolve('tests/helpers/electron-mock.mjs')).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'electron') return { url: mockUrl, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const electron = await import(mockUrl);
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vnn-main-test-'));
process.env.VNN_USER_DATA = path.join(tempRoot, 'profile');
process.env.VNN_DOWNLOAD_DIR = path.join(tempRoot, 'downloads');
process.env.VNN_HIDE_WINDOW = '1';

const importHome = path.join(tempRoot, 'import-home');
process.env.VNN_IMPORT_HOME = importHome;
process.env.VNN_IMPORT_PLATFORM = 'linux';
const importProfile = path.join(importHome, '.config', 'vivaldi', 'Default');
fs.mkdirSync(importProfile, { recursive: true });
fs.writeFileSync(path.join(importProfile, 'Bookmarks'), JSON.stringify({
  roots: {
    bookmark_bar: {
      children: [
        { type: 'url', name: 'Importado', url: 'https://vnn-imported.example/', date_added: '13380000000000000' },
        { type: 'url', name: 'Duplicado existente', url: 'https://example.com/artigo' },
        { type: 'url', name: 'Perigoso', url: 'javascript:alert(1)' },
      ],
    },
  },
}));
{
  const db = new DatabaseSync(path.join(importProfile, 'History'));
  db.exec('CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_time INTEGER)');
  const insert = db.prepare('INSERT INTO urls (url, title, last_visit_time) VALUES (?, ?, ?)');
  const offset = 11644473600000000n;
  insert.run('https://history-imported.example/', 'Histórico importado', offset + BigInt(Date.parse('2030-01-01T00:00:00.000Z')) * 1000n);
  insert.run('https://history-imported.example/', 'Histórico importado mais novo', offset + BigInt(Date.parse('2030-02-01T00:00:00.000Z')) * 1000n);
  insert.run('chrome://history/', 'Interna', offset + BigInt(Date.parse('2030-03-01T00:00:00.000Z')) * 1000n);
  db.close();
}
const importHtmlPath = path.join(tempRoot, 'favoritos.html');
fs.writeFileSync(importHtmlPath, '<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><A HREF="https://html-imported.example/" ADD_DATE="1700000000">Do HTML &amp; cia</A></DL>');
process.env.VNN_IMPORT_HOME = importHome;
process.env.VNN_IMPORT_PLATFORM = 'linux';
await import('../src/main/main.js');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const activeTabOf = (state) => state.tabs.find((tab) => tab.id === state.activeTabId);

function invokeUi(window, type, payload = {}) {
  const handler = electron.ipcHandlers.get('ui:command');
  return handler({ sender: window.webContents }, { type, payload });
}

function callUiListener(window, channel, ...args) {
  for (const listener of electron.ipcListeners.get(channel) ?? []) listener({ sender: window.webContents }, ...args);
}

test('processo principal registra IPC, cria views e executa comandos essenciais', async () => {
  for (let attempt = 0; attempt < 100 && electron.BrowserWindow.instances.length === 0; attempt += 1) await sleep(10);
  const window = electron.BrowserWindow.instances[0];
  assert.ok(window, 'janela principal deve ser criada');
  assert.equal(electron.app.name, 'VNN Browser');
  assert.ok(electron.protocol.schemes.some((scheme) => scheme.scheme === 'vnn'));
  assert.ok(electron.protocolHandlers.has('vnn'));
  assert.ok(electron.ipcHandlers.has('ui:get-state'));
  assert.ok(electron.ipcHandlers.has('ui:command'));
  assert.ok(electron.ipcHandlers.has('internal:get-state'));
  assert.equal(typeof electron.session.defaultSession.permissionRequestHandler, 'function');

  window.emit('ready-to-show');
  callUiListener(window, 'ui:set-content-bounds', { x: 326, y: 122, width: 1114, height: 778 });
  const getState = () => electron.ipcHandlers.get('ui:get-state')({ sender: window.webContents });
  let state = await getState();
  assert.equal(state.tabs.length, 1);
  assert.equal(state.tabs[0].url, 'vnn://start/');
  assert.equal(state.app.version, '0.1.1');
  assert.equal(state.navigation.loaded, true);
  const startView = electron.WebContentsView.instances.find((view) => view.webContents.getURL() === 'vnn://start/');
  assert.ok(startView, 'view da página inicial carregada');
  assert.equal(startView.getVisible(), true);
  assert.deepEqual(startView.getBounds(), { x: 326, y: 122, width: 1114, height: 778 });
  assert.equal(startView.options.webPreferences.sandbox, true);
  assert.equal(startView.options.webPreferences.nodeIntegration, false);
  assert.equal(startView.options.webPreferences.contextIsolation, true);

  // The internal protocol serves allowed files directly from the filesystem.
  const protocolHandler = electron.protocolHandlers.get('vnn');
  const startResponse = await protocolHandler(new Request('vnn://start/'));
  assert.equal(startResponse.status, 200);
  assert.match(startResponse.headers.get('content-type'), /text\/html/);
  assert.match(await startResponse.text(), /VNN Browser/);
  assert.equal((await protocolHandler(new Request('vnn://start/internal.css'))).status, 200);
  assert.equal((await protocolHandler(new Request('vnn://start/start.js'))).status, 200);
  assert.equal((await protocolHandler(new Request('vnn://start/settings.js'))).status, 404);
  assert.equal((await protocolHandler(new Request('vnn://evil/'))).status, 404);
  assert.equal((await protocolHandler(new Request('vnn://start/../renderer/app.js'))).status, 404);

  // Simulate the page finishing its initial load.
  startView.webContents.emit('page-title-updated', { preventDefault() {} }, 'Nova guia');
  startView.webContents._loading = false;
  startView.webContents.emit('did-finish-load');
  state = await getState();
  assert.equal(state.tabs[0].title, 'Nova guia');
  assert.equal(state.tabs[0].loading, false);

  // New tab + omnibox navigation + title/favicon/history updates.
  await invokeUi(window, 'new-tab');
  assert.equal((await getState()).tabs.length, 2);
  const navResult = await invokeUi(window, 'navigate', { input: 'example.com/artigo' });
  assert.deepEqual(navResult, { url: 'https://example.com/artigo' });
  assert.equal(activeTabOf(await getState()).url, 'https://example.com/artigo');
  const activeId = (await getState()).activeTabId;
  const articleView = electron.WebContentsView.instances.find((view) => view.webContents.id && view.webContents.getURL() === 'https://example.com/artigo');
  assert.ok(articleView);
  articleView.webContents._title = 'Artigo de exemplo';
  articleView.webContents._loading = false;
  articleView.webContents.emit('page-title-updated', { preventDefault() {} }, 'Artigo de exemplo');
  articleView.webContents.emit('page-favicon-updated', {}, ['https://example.com/favicon.ico']);
  articleView.webContents.emit('did-finish-load');
  state = await getState();
  assert.equal(activeTabOf(state).title, 'Artigo de exemplo');
  assert.equal(activeTabOf(state).favicon, 'https://example.com/favicon.ico');
  assert.ok(state.history.some((entry) => entry.url === 'https://example.com/artigo'));
  assert.equal(state.navigation.canGoBack, false);
  articleView.webContents.navigationHistory.set(true, false);

  // Bookmark, stack, workspace, settings and split commands mutate shared state.
  const bookmarkResult = await invokeUi(window, 'toggle-bookmark');
  assert.equal(bookmarkResult.added, true);
  assert.equal((await getState()).bookmarks.length, 1);
  const stack = await invokeUi(window, 'create-stack', { tabId: activeId, name: 'Estudos' });
  assert.equal(stack.name, 'Estudos');
  assert.equal(activeTabOf(await getState()).stackId, stack.id);
  const workspace = await invokeUi(window, 'create-workspace', { name: 'Trabalho' });
  assert.equal(workspace.name, 'Trabalho');
  assert.equal((await getState()).workspaces.length, 2);
  assert.equal((await getState()).activeWorkspaceId, workspace.id);
  // Switching workspaces tears down old views (only active workspace stays warm).
  assert.equal(window.contentView.children.length, 1);
  assert.equal(window.contentView.children[0].webContents.getURL(), 'vnn://start/');
  const originalWorkspace = (await getState()).workspaces.find((item) => item.id !== workspace.id);
  await invokeUi(window, 'switch-workspace', { id: originalWorkspace.id });
  assert.equal((await getState()).tabs.filter((tab) => tab.workspaceId === originalWorkspace.id).length, 2);

  const settingsResult = await invokeUi(window, 'update-settings', { patch: { theme: 'light', accent: '#6da9ff' } });
  assert.equal(settingsResult.theme, 'light');
  assert.equal(window._titleBarOverlay.symbolColor, '#2b2024');
  assert.equal((await getState()).app.resolvedTheme, 'light');
  await invokeUi(window, 'open-settings');
  const settingsState = await getState();
  assert.equal(activeTabOf(settingsState).url, 'vnn://settings/');
  const settingsView = window.contentView.children.find((view) => view.webContents.getURL() === 'vnn://settings/');
  assert.ok(settingsView);
  settingsView.webContents._loading = false;
  settingsView.webContents.emit('did-finish-load');
  // Internal bridge accepts its own trusted sender and broadcasts updates.
  const internalEventAboutSettings = { sender: { id: settingsView.webContents.id, getURL: () => 'vnn://settings/' } };
  const internalState = await electron.ipcHandlers.get('internal:get-state')(internalEventAboutSettings);
  assert.equal(internalState.settings.accent, '#6da9ff');
  assert.equal(internalState.version, '0.1.1');
  const changed = await electron.ipcHandlers.get('internal:update-settings')(internalEventAboutSettings, { reduceMotion: true });
  assert.equal(changed.reduceMotion, true);
  assert.ok(settingsView.webContents.sent.some((message) => message.channel === 'internal:state-changed'));
  await assert.rejects(async () => electron.ipcHandlers.get('internal:get-state')({ sender: { getURL: () => 'https://evil.example/' } }), /não autorizada/);
  await assert.rejects(async () => electron.ipcHandlers.get('ui:command')({ sender: settingsView.webContents }, { type: 'new-tab', payload: {} }), /não autorizada/);

  // Split view with another tab in this workspace.
  const splitResult = await invokeUi(window, 'toggle-split');
  assert.equal(splitResult.split, true);
  assert.equal(window.contentView.children.filter((view) => view.getVisible()).length, 2);
  const visible = window.contentView.children.filter((view) => view.getVisible());
  assert.equal(visible[0].getBounds().width + visible[1].getBounds().width + 6, 1114);
  assert.equal(visible[0].getBounds().y, 122);
  assert.equal(visible[0].getBounds().height, 778);

  // Overlays hide native views and restore them afterwards.
  callUiListener(window, 'ui:set-overlay', true);
  assert.equal(window.contentView.children.every((view) => !view.getVisible()), true);
  callUiListener(window, 'ui:set-overlay', false);
  assert.equal(window.contentView.children.filter((view) => view.getVisible()).length, 2);

  // Permission handler is conservative.
  let granted = null;
  electron.session.defaultSession.permissionRequestHandler(null, 'geolocation', (value) => { granted = value; });
  assert.equal(granted, false);
  electron.session.defaultSession.permissionRequestHandler(null, 'fullscreen', (value) => { granted = value; });
  assert.equal(granted, true);
  assert.equal(electron.session.defaultSession.permissionCheckHandler(null, 'media'), false);

  // Notes, reading list, history, downloads and aborts.
  const note = await invokeUi(window, 'add-note', { title: 'Lembrete', body: 'Testar depois', url: 'https://example.com/artigo' });
  assert.equal(note.title, 'Lembrete');
  // add-reading only accepts web pages, so it should fail for an internal tab.
  await assert.rejects(async () => invokeUi(window, 'add-reading'), /páginas da web/i);
  // Switch to the article tab, then add it.
  const articleTab = (await getState()).tabs.find((tab) => tab.url === 'https://example.com/artigo');
  await invokeUi(window, 'activate-tab', { tabId: articleTab.id, focus: false });
  const readingWeb = await invokeUi(window, 'add-reading');
  assert.equal(readingWeb.url, 'https://example.com/artigo');
  const historyId = (await getState()).history[0].id;
  await invokeUi(window, 'remove-history', { id: historyId });
  await invokeUi(window, 'clear-downloads');

  // Download event wiring.
  const { EventEmitter } = await import('node:events');
  const fakeItem = new EventEmitter();
  fakeItem.getFilename = () => 'exemplo.txt';
  fakeItem.getURL = () => 'https://example.com/exemplo.txt';
  fakeItem.getTotalBytes = () => 100;
  fakeItem.getReceivedBytes = () => 0;
  fakeItem.setSavePath = (savePath) => { fakeItem.savePath = savePath; };
  electron.session.defaultSession.emit('will-download', {}, fakeItem);
  state = await getState();
  assert.equal(state.downloads.length, 1);
  assert.match(state.downloads[0].path, /exemplo\.txt$/);
  fakeItem.getReceivedBytes = () => 100;
  fakeItem.emit('done', {}, 'completed');
  state = await getState();
  assert.equal(state.downloads[0].state, 'completed');
  await invokeUi(window, 'clear-downloads');
  assert.equal((await getState()).downloads.length, 0);

  // Wait for debounced persistence, then force a final flush on quit.
  await sleep(260);
  const statePath = path.join(process.env.VNN_USER_DATA, 'vnn-state.json');
  assert.equal(fs.existsSync(statePath), true);
  const persisted = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(persisted.bookmarks.length, 1);
  assert.equal(persisted.stacks[0].name, 'Estudos');
  assert.equal(persisted.settings.accent, '#6da9ff');

  // Importador: descoberta, importação de perfil Chromium e HTML, validação de origem.
  const importSender = { sender: { id: settingsView.webContents.id, getURL: () => 'vnn://settings/' } };
  const catalog = await electron.ipcHandlers.get('internal:import-scan')(importSender);
  assert.equal(catalog.sources.length, 1);
  assert.equal(catalog.sources[0].browserName, 'Vivaldi');
  assert.equal(catalog.sources[0].profileName, 'Padrão');
  assert.equal(catalog.sources[0].hasBookmarks, true);
  assert.equal(catalog.sources[0].hasHistory, true);
  assert.equal(catalog.sources[0].profilePath, undefined);
  const imported = await electron.ipcHandlers.get('internal:import-run')(importSender, {
    sourceIds: [catalog.sources[0].id], includeBookmarks: true, includeHistory: true,
  });
  assert.equal(imported.ok, true);
  assert.equal(imported.totals.bookmarksAdded, 1);
  assert.equal(imported.totals.bookmarksSkipped, 1);
  assert.equal(imported.totals.historyAdded, 1);
  assert.deepEqual(imported.results[0].warnings, []);
  state = await getState();
  assert.equal(state.bookmarks.length, 2);
  assert.equal(state.bookmarks.some((bookmark) => bookmark.url === 'https://vnn-imported.example/'), true);
  assert.equal(state.history.some((entry) => entry.url === 'https://history-imported.example/'), true);
  assert.ok(settingsView.webContents.sent.some((message) => message.channel === 'internal:state-changed'), 'importação transmite estado interno atualizado');
  await assert.rejects(async () => electron.ipcHandlers.get('internal:import-run')(importSender, { sourceIds: [], includeBookmarks: true, includeHistory: true }), /pelo menos um perfil/i);
  await assert.rejects(async () => electron.ipcHandlers.get('internal:import-scan')({ sender: { id: 1, getURL: () => 'https://evil.example/' } }), /não autorizada/);

  electron.dialog.openDialogResult = { canceled: false, filePaths: [importHtmlPath] };
  const htmlResult = await electron.ipcHandlers.get('internal:import-html')(importSender);
  assert.equal(htmlResult.ok, true);
  assert.equal(htmlResult.totals.bookmarksAdded, 1);
  state = await getState();
  assert.equal(state.bookmarks.length, 3);
  assert.equal(state.bookmarks.some((bookmark) => bookmark.url === 'https://html-imported.example/'), true);
  electron.dialog.openDialogResult = { canceled: true, filePaths: [] };
  assert.deepEqual(await electron.ipcHandlers.get('internal:import-html')(importSender), { ok: false, cancelled: true });

  // O comando da paleta reutiliza a aba de configurações e sinaliza a seção de importação.
  await invokeUi(window, 'open-import');
  assert.ok(settingsView.webContents.sent.some((message) => message.channel === 'internal:open-importer'));

  electron.app.emit('before-quit');

  window._closed = true;
  window.emit('closed');
  electron.app.emit('window-all-closed');
  fs.rmSync(tempRoot, { recursive: true, force: true });
});
